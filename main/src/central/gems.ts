import { app, net } from "electron";
import fs from "node:fs";
import path from "node:path";
import { cleanWiki, getJson, translate } from "./plans";

/**
 * What each gem does, from the PoE2 wiki, in Portuguese.
 * In PoE2 every skill is a gem: a skill gem gives the skill, support gems
 * go into it and change how it works. The gem level the character can use
 * grows with the character level.
 */
export interface GemLevel { lv: number; req: number; stats: string[] }
export interface GemInfo {
  name: string;
  support: boolean;
  tags: string[];
  desc: string;
  stats: string[];
  levels: GemLevel[];
  /** the same text in English, as the wiki and the guides show it */
  en?: { desc: string; stats: string[]; levels: string[][] };
  /** gem picture (poe2db), for gems the wiki has no picture of yet */
  icon?: string;
  /** the translator was busy: the text is still English, asked again later */
  ptPending?: boolean;
  /**
   * support gems: the attribute each one asks while socketed (they add up:
   * three Str supports ask 15 Str). null: not known.
   */
  req?: { attr: "str" | "dex" | "int"; n: number } | null;
}

const ATTR: Record<string, "str" | "dex" | "int"> = { Str: "str", Dex: "dex", Int: "int" };

/** "Support Requirements: +5 Str" from the gem's poe2db page. */
async function poe2dbReq(name: string): Promise<GemInfo["req"]> {
  try {
    const res = await net.fetch(`https://poe2db.tw/us/${encodeURIComponent(name.replace(/ /g, "_"))}`, { headers: { "User-Agent": "Mozilla/5.0 central-poe2" } });
    if (!res.ok) return null;
    const text = (await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const m = text.match(/Support Requirements\s*:\s*\+\s*(\d+)\s*(Str|Dex|Int)/);
    return m ? { attr: ATTR[m[2]], n: +m[1] } : null;
  } catch {
    return null;
  }
}

/** Attribute each support asks: the wiki says which one, poe2db says how much (and covers new gems). */
async function supportReqs(names: string[]): Promise<Record<string, GemInfo["req"]>> {
  const out: Record<string, GemInfo["req"]> = {};
  for (let i = 0; i < names.length; i += 30) {
    const part = names.slice(i, i + 30);
    const rows = await query(
      "items,skill_gems",
      "items._pageID=skill_gems._pageID",
      "items.name=name,skill_gems.strength_percent=s,skill_gems.dexterity_percent=d,skill_gems.intelligence_percent=i",
      `items.name IN (${inList(part)})`,
    );
    for (const r of rows) {
      if (!r.name) continue;
      const best = (["s", "d", "i"] as const).map((k) => [k, Number(r[k] ?? 0)] as const).sort((a, b) => b[1] - a[1])[0];
      if (best[1] > 0) out[r.name] = { attr: ({ s: "str", d: "dex", i: "int" } as const)[best[0]], n: 5 };
    }
  }
  // how much, and the gems the wiki does not have yet
  for (const n of names) {
    const db = await poe2dbReq(n);
    if (db) out[n] = db;
    else if (!(n in out)) out[n] = null;
  }
  return out;
}

/** What poe2db's page of a gem says: picture, short description and tags. */
interface DbGem { icon?: string; desc: string; tags: string[] }
const GEM_TYPES = "Attack|Spell|Support|Buff|Warcry|Minion|Aura|Herald|Mark|Curse|Persistent|Meta|Shapeshift|Invocation|Grenade";
async function poe2dbPage(name: string): Promise<DbGem | undefined> {
  try {
    const res = await net.fetch(`https://poe2db.tw/us/${encodeURIComponent(name.replace(/ /g, "_"))}`, { headers: { "User-Agent": "Mozilla/5.0 central-poe2" } });
    if (!res.ok) return undefined;
    const html = await res.text();
    const icon = html.match(/og:image" content="(https:\/\/cdn\.poe2db\.tw\/image\/[^"]+)"/)?.[1];
    if (!icon) return undefined;
    const desc = (html.match(/og:description" content="([^"]*)"/)?.[1] ?? "").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const m = text.match(new RegExp(`\\b(${GEM_TYPES})\\s+((?:[A-Z][A-Za-z]+, )*[A-Z][A-Za-z]+)\\s+Tier:`));
    const tags = m ? [m[1], ...m[2].split(", ")].filter((t, i, a) => a.indexOf(t) === i) : [];
    return { icon, desc: /^PoEDB provides/.test(desc) ? "" : desc, tags };
  } catch {
    return undefined;
  }
}
/**
 * The guides name some new supports without their tier ("Impaling Blade"),
 * while poe2db has one page per tier ("Impaling Blade I"): try that too.
 */
async function poe2dbGem(name: string): Promise<DbGem | undefined> {
  return (await poe2dbPage(name)) ?? (/ (I|II|III|IV|V)$/.test(name) ? undefined : poe2dbPage(name + " I"));
}
async function poe2dbIcon(name: string): Promise<string | undefined> {
  return (await poe2dbGem(name))?.icon;
}

type Row = Record<string, string | null>;
const API = "https://www.poe2wiki.net/w/api.php?action=cargoquery&format=json&limit=500";

async function query(tables: string, join: string, fields: string, where: string, order = ""): Promise<Row[]> {
  const url = `${API}&tables=${tables}&join_on=${encodeURIComponent(join)}&fields=${encodeURIComponent(fields)}&where=${encodeURIComponent(where)}${order ? `&order_by=${encodeURIComponent(order)}` : ""}`;
  // the wiki answers "too many requests" when asked a lot: wait and ask again
  for (let attempt = 0; ; attempt++) {
    try {
      const j = await getJson<{ cargoquery?: { title: Row }[] }>(url);
      return (j.cargoquery ?? []).map((r) => r.title);
    } catch (e) {
      if (attempt >= 4 || !/429|50\d/.test(String((e as Error).message))) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
    }
  }
}
const inList = (names: string[]) => names.map((n) => `"${n.replace(/"/g, '\\"')}"`).join(",");
const lines = (s?: string | null) => (s ? cleanWiki(s.replace(/&lt;/g, "<").replace(/&gt;/g, ">")).split("\n").map((x) => x.trim()).filter(Boolean) : []);

/** Translates text that has numbers by translating its shape ("Deals # to # Fire Damage") once. */
async function translateLines(all: string[]): Promise<Map<string, string>> {
  const shapes = new Map<string, string>();
  for (const l of all) shapes.set(l.replace(/\d+(?:\.\d+)?/g, "#"), "");
  const keys = [...shapes.keys()];
  for (let i = 0; i < keys.length; i += 20) {
    const part = keys.slice(i, i + 20);
    const pt = await translate(part, true);
    part.forEach((k, j) => shapes.set(k, pt[j]));
  }
  const out = new Map<string, string>();
  for (const l of all) {
    const nums = l.match(/\d+(?:\.\d+)?/g) ?? [];
    const pt = shapes.get(l.replace(/\d+(?:\.\d+)?/g, "#")) ?? "";
    const holes = (pt.match(/#/g) ?? []).length;
    let k = 0;
    out.set(l, pt && holes === nums.length ? pt.replace(/#/g, () => nums[k++]) : l);
  }
  return out;
}

async function fetchGems(names: string[]): Promise<GemInfo[]> {
  const info = new Map<string, GemInfo>();
  for (let i = 0; i < names.length; i += 30) {
    const part = names.slice(i, i + 30);
    const rows = await query(
      "items,skill_gems",
      "items._pageID=skill_gems._pageID",
      "items.name=name,skill_gems.gem_description=d,skill_gems.gem_tags=tags",
      `items.name IN (${inList(part)})`,
    );
    for (const r of rows) {
      if (!r.name || info.has(r.name)) continue;
      const tags = (r.tags ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      info.set(r.name, { name: r.name, support: tags.includes("Support"), tags, desc: lines(r.d).join(" "), stats: [], levels: [] });
    }
    const skills = await query("items,skill", "items._pageID=skill._pageID", "items.name=name,skill.stat_text=st", `items.name IN (${inList(part)})`);
    for (const r of skills) if (r.name && info.get(r.name) && !info.get(r.name)!.stats.length) info.get(r.name)!.stats = lines(r.st);
  }
  const actives = [...info.values()].filter((g) => !g.support).map((g) => g.name);
  for (let i = 0; i < actives.length; i += 12) {
    const part = actives.slice(i, i + 12);
    const rows = await query(
      "items,skill_levels",
      "items._pageID=skill_levels._pageID",
      "items.name=name,skill_levels.level=lv,skill_levels.level_requirement=req,skill_levels.stat_text=st",
      `items.name IN (${inList(part)}) AND skill_levels.level > 0`,
      "skill_levels.level",
    );
    for (const r of rows) {
      const g = r.name ? info.get(r.name) : undefined;
      if (g) g.levels.push({ lv: Number(r.lv), req: Number(r.req ?? 0), stats: lines(r.st) });
    }
  }

  // Portuguese; if the translator is busy the gem is shown in English now and translated later
  const gems = [...info.values()];
  let descPt: string[] = [];
  let tr = new Map<string, string>();
  let pending = false;
  try {
    for (let i = 0; i < gems.length; i += 6) descPt.push(...(await translate(gems.slice(i, i + 6).map((g) => g.desc || "-"), true)));
    tr = await translateLines(gems.flatMap((g) => [...g.stats, ...g.levels.flatMap((l) => l.stats)]));
  } catch {
    pending = true;
    descPt = [];
    tr = new Map();
  }
  gems.forEach((g, i) => {
    if (pending) g.ptPending = true;
    g.levels.sort((a, b) => a.lv - b.lv);
    g.en = { desc: g.desc, stats: [...g.stats], levels: g.levels.map((l) => [...l.stats]) };
    if (g.desc) g.desc = descPt[i] ?? g.desc;
    g.stats = g.stats.map((s) => tr.get(s) ?? s);
    for (const l of g.levels) l.stats = l.stats.map((s) => tr.get(s) ?? s);
    g.levels.sort((a, b) => a.lv - b.lv);
  });
  // pictures, a few at a time
  for (let i = 0; i < gems.length; i += 4) {
    const part = gems.slice(i, i + 4);
    const got = await Promise.all(part.map((g) => poe2dbIcon(g.name)));
    part.forEach((g, j) => (g.icon = got[j]));
  }
  return gems;
}

// v5: gems the wiki does not know yet take their description and tags from poe2db
const file = () => path.join(app.getPath("userData"), "gems-v5.json");
let cache: Record<string, GemInfo & { at: number }> | undefined;

export async function gemInfo(names: string[]): Promise<Record<string, GemInfo>> {
  if (!cache) {
    try {
      cache = JSON.parse(fs.readFileSync(file(), "utf8"));
    } catch {
      cache = {};
    }
  }
  const c = cache!;
  const fresh = (n: string) =>
    c[n] && (!c[n].name || c[n].en) && Date.now() - c[n].at < (c[n].ptPending ? 0.5 / 24 : c[n].name ? 7 : 1) * 24 * 3600_000;
  const missing = [...new Set(names.filter(Boolean))].filter((n) => !fresh(n));
  let failed = false;
  if (missing.length) {
    try {
      const got = await fetchGems(missing);
      const now = Date.now();
      for (const g of got) c[g.name] = { ...g, at: now };
      // remember the ones the wiki does not know yet, to not ask every time
      // gems the wiki does not know yet: keep at least the picture from poe2db
      for (const n of missing) {
        if (c[n]) continue;
        const db = await poe2dbGem(n);
        if (!db) {
          c[n] = { name: "", support: false, tags: [], desc: "", stats: [], levels: [], at: now };
          continue;
        }
        // the description in Portuguese; English for now if the translator is busy
        let pt = db.desc;
        let ptPending = false;
        if (db.desc) {
          try {
            pt = (await translate([db.desc], true))[0] || db.desc;
          } catch {
            ptPending = true;
          }
        }
        c[n] = {
          name: n, support: db.tags.includes("Support") || /support/i.test(n), tags: db.tags, desc: pt, stats: [], levels: [], icon: db.icon,
          en: { desc: db.desc, stats: [], levels: [] }, ...(ptPending ? { ptPending: true } : {}), at: now,
        };
      }
      fs.writeFileSync(file(), JSON.stringify(c));
    } catch (e) {
      failed = true;
      // show what we have; keep the reason for support
      try {
        fs.writeFileSync(path.join(app.getPath("userData"), "gems-error.txt"), `${new Date().toISOString()} ${(e as Error)?.stack ?? e}\n`);
      } catch {
        /* nothing */
      }
    }
  }
  // what each support asks of an attribute (once per gem; no translation needed)
  const noReq = [...new Set(names)].filter((n) => c[n]?.name && (c[n].support || !c[n].tags.length) && c[n].req === undefined);
  if (noReq.length) {
    try {
      const reqs = await supportReqs(noReq);
      for (const n of noReq) c[n].req = reqs[n] ?? null;
      fs.writeFileSync(file(), JSON.stringify(c));
    } catch {
      /* asked again next time */
    }
  }
  const out: Record<string, GemInfo> = {};
  for (const n of names) if (c[n]?.name) out[n] = c[n];
  // only when there is nothing at all to show: the screen asks again in a moment
  if (failed && !Object.keys(out).length && names.some((n) => n && !c[n])) throw new Error("a wiki está ocupada; tento de novo em instantes");
  return out;
}
