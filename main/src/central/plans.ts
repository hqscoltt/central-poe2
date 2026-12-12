import { app, net } from "electron";
import fs from "fs";
import path from "path";

/**
 * Recommended leveling build for each class, read straight from the Maxroll
 * planner behind its leveling guide, with item names, icons and drop levels
 * taken from the PoE2 wiki. Nothing has to be opened by hand.
 * Results are cached on disk for a day (and the old copy is used if offline).
 */

const UA = { "user-agent": "CentralPoE2 (desktop app)" };

/** Maxroll leveling guides, best first. */
const GUIDES: Record<string, string[]> = {
  shadow: ["the-dagger-shadow-leveling-guide"],
  warrior: ["boneshatter-titan-leveling-guide", "boneshatter-warbringer-leveling-guide"],
  mercenary: ["grenade-mercenary-leveling-guide"],
  monk: ["storm-wave-monk-leveling-build-guide", "glacial-cascade-monk-leveling-build-guide"],
  ranger: ["lightning-arrow-deadeye-leveling-build-guide"],
  witch: ["essence-drain-lich-leveling-build-guide"],
  druid: ["the-shapeshift-druid-leveling-guide"],
  huntress: ["spear-huntress-leveling-guide"],
  sorceress: ["cold-snap-frostbolt-stormweaver-leveling-guide"],
};

const SLOT: Record<string, string> = {
  Weapon: "Weapon 1", Offhand: "Weapon 2", Helm: "Helmet", BodyArmour: "Body Armour", Gloves: "Gloves", Boots: "Boots",
  Amulet: "Amulet", Ring: "Ring 1", Ring2: "Ring 2", Belt: "Belt", Flask1: "Flask 1", Flask2: "Flask 2",
  Charm1: "Charm 1", Charm2: "Charm 2", Charm3: "Charm 3",
};

export interface PlanGem { name: string; level?: string; icon?: string }
export interface PlanItem {
  slot: string; rarity: string; name: string; base: string; levelReq?: number; mods: string[];
  icon?: string; dropLevel?: number; dropText?: string; note?: string; noteEn?: string; runes?: string[];
  /** defence the base gives (armour pieces only) */
  defence?: { ar: number; ev: number; es: number } | null;
}
export interface PlanStage { title: string; minLevel?: number; guessed?: boolean; groups: { label: string; gems: PlanGem[] }[]; items: PlanItem[]; passives?: number[] }
export interface RotStep { n: number; name: string; phase: string; branch?: string; branchEn?: string; note: string; noteEn: string; tips: string[]; tipsEn: string[] }
export interface Rotation { title: string; titleEn: string; fromLevel: number; steps: RotStep[] }
export interface RotIntro { fromLevel: number; title: string; titleEn: string; text: string[]; textEn: string[] }
export interface ClassPlan {
  className?: string; ascendancy?: string; level?: string;
  rotations?: Rotation[]; rotIntros?: RotIntro[]; rotEnglish?: boolean;
  groups: { label: string; gems: PlanGem[] }[];
  stages: PlanStage[];
  source: { title: string; url: string };
  auto: true; classId: string; fetched: number;
}

/* ------------------------------------------------------------------ helpers */

export const getJson = async <T>(url: string): Promise<T> => {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
};

export const cleanWiki = (s: string) =>
  s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&ndash;/g, "–")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .trim();

const iconUrl = (file?: string | null) =>
  file ? `https://www.poe2wiki.net/wiki/Special:FilePath/${encodeURIComponent(file.replace(/^File:/, "").replace(/ /g, "_"))}` : undefined;

type Row = Record<string, string | null>;

/** cargo query in chunks (the wiki limits the size of an IN list) */
async function cargo(table: string, fields: string, key: string, values: string[], extra = ""): Promise<Row[]> {
  const out: Row[] = [];
  const uniq = [...new Set(values)].filter(Boolean);
  for (let i = 0; i < uniq.length; i += 40) {
    const list = uniq.slice(i, i + 40).map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",");
    const where = `${table}.${key} IN (${list})${extra}`;
    const url = `https://www.poe2wiki.net/w/api.php?action=cargoquery&format=json&limit=500&tables=${table}&fields=${encodeURIComponent(fields)}&where=${encodeURIComponent(where)}`;
    try {
      const j = await getJson<{ cargoquery?: { title: Row }[] }>(url);
      for (const r of j.cargoquery ?? []) out.push(r.title);
    } catch {
      /* the plan still works without names for this chunk */
    }
  }
  return out;
}

/** Armour, evasion and energy shield of armour bases (what the base gives before mods). */
async function armourStats(metaIds: string[]): Promise<Map<string, { ar: number; ev: number; es: number }>> {
  const out = new Map<string, { ar: number; ev: number; es: number }>();
  const uniq = [...new Set(metaIds)].filter(Boolean);
  const num = (s?: string | null) => +(String(s ?? "0").match(/\d+/)?.[0] ?? 0);
  for (let i = 0; i < uniq.length; i += 40) {
    const list = uniq.slice(i, i + 40).map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",");
    const url = `https://www.poe2wiki.net/w/api.php?action=cargoquery&format=json&limit=500&tables=items,armours&join_on=${encodeURIComponent("items._pageID=armours._pageID")}&fields=${encodeURIComponent("items.metadata_id=id,armours.armour_range_text=ar,armours.evasion_range_text=ev,armours.energy_shield_range_text=es")}&where=${encodeURIComponent(`items.metadata_id IN (${list})`)}`;
    try {
      const j = await getJson<{ cargoquery?: { title: Row }[] }>(url);
      for (const { title: r } of j.cargoquery ?? []) if (r.id) out.set(r.id, { ar: num(r.ar), ev: num(r.ev), es: num(r.es) });
    } catch {
      /* the plan still works without it */
    }
  }
  return out;
}

/** Text of Maxroll's rich-text notes. */
function noteText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { text?: string; children?: unknown[]; type?: string };
  const inner = (n.text ?? "") + (n.children ?? []).map(noteText).join("");
  return n.type === "paragraph" ? inner + "\n" : inner;
}

/** All embedded names in the planner (gems added in 1.0 only have a temporary id). */
function embedNames(root: unknown, map = new Map<string, string>(), items = new Set<string>()) {
  if (Array.isArray(root)) root.forEach((x) => embedNames(x, map, items));
  else if (root && typeof root === "object") {
    const o = root as Record<string, unknown>;
    if (typeof o.embedType === "string" && typeof o.text === "string") {
      if (typeof o.id === "string") map.set(o.id, o.text);
      if (/item/.test(o.embedType)) items.add(o.text.trim());
    }
    for (const v of Object.values(o)) if (v && typeof v === "object") embedNames(v, map, items);
  }
  return { map, items };
}

/**
 * English to Portuguese. The text goes in the request body (long texts do not fit
 * in a link) and a busy answer is tried again. With strict, a failure throws
 * instead of quietly giving the English back, so it is not saved as Portuguese.
 */
/** One request at a time with a short pause: bursts make the translator refuse (HTTP 429). */
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined).then(() => new Promise((r) => setTimeout(r, 350)));
  return run;
}
async function post(body: string) {
  return oneAtATime(() =>
    fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=pt&dt=t", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "central-poe2" },
      body,
    }),
  );
}

/** After the translator refuses, wait 5 minutes before asking again (no long waits on screen). */
let blockedUntil = 0;

async function translateRemote(texts: string[], strict = false): Promise<string[]> {
  if (!texts.length) return texts;
  if (Date.now() < blockedUntil) {
    if (strict) throw new Error("tradutor ocupado (HTTP 429)");
    return texts;
  }
  const SEP = "\n⁂\n";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await post("q=" + encodeURIComponent(texts.join(SEP)));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as [[string, string][]];
      const out = j[0].map((p) => p[0]).join("").split(/\s*⁂\s*/);
      if (out.length === texts.length) return out.map((s) => s.trim());
      if (texts.length > 1) {
        // the separator got lost: translate one by one
        const one: string[] = [];
        for (const x of texts) one.push((await translateRemote([x], strict))[0]);
        return one;
      }
      throw new Error("tradução incompleta");
    } catch (e) {
      if (/429/.test(String(e)) && attempt >= 1) blockedUntil = Date.now() + 5 * 60_000;
      if (attempt === 2 || Date.now() < blockedUntil) {
        if (strict) throw e;
        return texts;
      }
      // refused: wait longer each time (3s, then 9s)
      await new Promise((r) => setTimeout(r, 3000 * Math.pow(3, attempt)));
    }
  }
  return texts;
}

/* Phrase dictionary: every sentence translated once is kept on disk, so only
   sentences never seen before go to the translator (a guide refresh usually sends none). */
let dict: Record<string, string> | undefined;
let dictTimer: NodeJS.Timeout | undefined;
const dictFile = () => path.join(app.getPath("userData"), "translations-pt.json");
function loadDict() {
  if (!dict) {
    try {
      dict = JSON.parse(fs.readFileSync(dictFile(), "utf8")) as Record<string, string>;
    } catch {
      dict = {};
    }
  }
  return dict;
}
function saveDict() {
  clearTimeout(dictTimer);
  dictTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(dictFile()), { recursive: true });
      fs.writeFileSync(dictFile(), JSON.stringify(dict));
    } catch { /* next time */ }
  }, 500);
}

/**
 * English to Portuguese, using the phrase dictionary first. Only new sentences
 * are sent; they are saved when the translator answered (not the English fallback).
 */
export async function translate(texts: string[], strict = false): Promise<string[]> {
  if (!texts.length) return texts;
  const d = loadDict();
  const missing = [...new Set(texts.filter((t) => t.trim() && d[t] === undefined))];
  if (missing.length) {
    let got: string[];
    try {
      got = await translateRemote(missing, true); // throws instead of giving English back
    } catch (e) {
      if (strict) throw e;
      return texts.map((t) => d[t] ?? t); // not saved: asked again next time
    }
    missing.forEach((t, i) => { if (got[i]) d[t] = got[i]; });
    saveDict();
  }
  return texts.map((t) => d[t] ?? t);
}
const ACT_LEVEL: Record<string, number> = { "1": 1, "2": 15, "3": 28, "4": 40 };
function levelFromName(name: string): number | undefined {
  const t = name.toLowerCase();
  let m = t.match(/(?:lv?l|level)\.?\s*(\d{1,3})/);
  if (m) return +m[1];
  if ((m = t.match(/act\s*(\d)/))) return ACT_LEVEL[m[1]];
  if (/interlude/.test(t)) return 52;
  if (/map|endgame|atlas/.test(t)) return 65;
  return undefined;
}

/* ------------------------------------------------------------------ planner */

interface MxItem {
  base: string; rarity: string; sockets?: string[];
  stats?: Record<string, Record<string, number>>;
  mods?: Record<string, Record<string, unknown>>;
}
interface MxProfile {
  name: string; class?: string; ascendancy?: string; level?: number;
  buildMetadata?: { minLevel?: number };
  equipment: { variants: { name: string; items: Record<string, number>; slotMetadata?: Record<string, { notes?: { root?: unknown } }>; buildMetadata?: { minLevel?: number } }[] };
  passives?: { variants: { name: string; history?: (number | { id?: number; add?: number[]; remove?: number[] })[]; buildMetadata?: { minLevel?: number } }[] };
  skills: { steps?: { name: string; skills: { gems: { id: string; level?: number }[] }[]; buildMetadata?: { minLevel?: number } }[] };
}

async function plannerFor(slug: string) {
  const url = `https://maxroll.gg/poe2/build-guides/${slug}`;
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!r.ok) throw new Error(`guia ${r.status}`);
  const html = await r.text();
  const id = html.match(/"plannerProfile":\{"id":"(\w+)"/)?.[1] ?? html.match(/maxroll\.gg\/poe2\/planner\/([a-z0-9]{8})\b/)?.[1] ?? html.match(/\/planner\/([a-z0-9]{8})\b/)?.[1];
  if (!id) throw new Error("guia sem planner");
  const title = (html.match(/<title>([^<|]+)/)?.[1] ?? slug).trim();
  const p = await getJson<{ name: string; data: string }>(`https://planners.maxroll.gg/profiles/poe2/${id}`);
  return { url, title, html, data: JSON.parse(p.data) as { profiles: MxProfile[]; items: Record<string, MxItem> } };
}

/* ------------------------------------------------------------------ rotations */

const htmlText = (s: string) =>
  s
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:;!?)])/g, "$1")
    .replace(/\( /g, "(")
    .trim();

interface RawRotation { title: string; fromLevel: number; steps: { n: number; name: string; phase: string; branch?: string; note: string; tips: string[] }[] }

/**
 * The guide's "skill rotation" widgets: each one is a numbered list of skills to
 * press in order, with a short note and tips. The heading above a widget says
 * if it is for the early or the late campaign.
 */
function parseRotations(html: string): { rotations: RawRotation[]; intros: { fromLevel: number; title: string; text: string[] }[] } {
  const heads = [...html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => ({ at: m.index ?? 0, end: (m.index ?? 0) + m[0].length, text: htmlText(m[1]) }));
  const levelOf = (headText: string, body: string) => {
    if (!/late|end ?game|maps|act [4-9]/i.test(headText)) return 1;
    return +(body.match(/level (\d{2})/i)?.[1] ?? 0) || 30;
  };
  const intros: { fromLevel: number; title: string; text: string[] }[] = [];
  const rotations: RawRotation[] = [];
  const starts = [...html.matchAll(/<div class="_Rotation_[^"]*">/g)].map((m) => m.index ?? 0);
  const introFor = new Map<number, number>();
  for (let k = 0; k < starts.length; k++) {
    const at = starts[k];
    const end = starts[k + 1] ?? at + 40000;
    const hi = heads.filter((h) => h.at < at).length - 1;
    const head = heads[hi];
    let fromLevel = 1;
    if (head) {
      if (!introFor.has(hi)) {
        const body = html.slice(head.end, at);
        const text = [...body.matchAll(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => htmlText(m[2])).filter((t) => t.length > 3 && !/^spirit skills:?$/i.test(t));
        introFor.set(hi, levelOf(head.text, htmlText(body)));
        intros.push({ fromLevel: introFor.get(hi)!, title: head.text, text: text.slice(0, 8) });
      }
      fromLevel = introFor.get(hi)!;
    }
    const block = html.slice(at, end);
    const title = htmlText(block.match(/_Header__name_[^"]*">([\s\S]*?)<\/span><\/div>/)?.[1] ?? "");
    const cards = block.split(/<div class="_Details_[a-z0-9]+_\d+"(?: data-active="true")?>/).slice(1);
    const steps: RawRotation["steps"] = [];
    for (const c of cards) {
      const t = htmlText(c.match(/_Details__title_[^"]*">([\s\S]*?)<\/div>/)?.[1] ?? "");
      const m = t.match(/^(\d+)\.\s*(.+)$/);
      if (!m) continue;
      const meta = htmlText(c.match(/_Details__meta_[^"]*">([\s\S]*?)<\/div>/)?.[1] ?? "").split(" · ");
      const after = c.slice(c.search(/_Details__description_/));
      const tips = [...after.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => htmlText(x[1])).filter(Boolean);
      const branch = meta.find((x) => /^Branch:/i.test(x))?.replace(/^Branch:\s*/i, "");
      steps.push({ n: +m[1], name: m[2], phase: meta[0] ?? "", branch, note: meta.filter((x, i) => i > 0 && !/^Branch:/i.test(x)).join(" · "), tips });
    }
    if (title && steps.length) rotations.push({ title, fromLevel, steps });
  }
  return { rotations, intros };
}

/** Translate guide text keeping skill names in English (they are the names in the game). */
async function translateKeeping(texts: string[], names: string[]): Promise<string[]> {
  const sorted = [...new Set(names)].filter((n) => n.length > 2).sort((a, b) => b.length - a.length);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = sorted.length ? new RegExp(`\\b(${sorted.map(esc).join("|")})\\b`, "g") : null;
  // tokens numbered inside each sentence, so the same sentence always gives the same key
  const own: string[][] = texts.map(() => []);
  const masked = texts.map((t, i) =>
    re ? t.replace(re, (n) => { let k = own[i].indexOf(n); if (k < 0) k = own[i].push(n) - 1; return `QX${k}Q`; }) : t,
  );
  // small batches, strict: a failure is reported instead of saving English as Portuguese
  const out: string[] = [];
  for (let k = 0; k < masked.length; k += 15) out.push(...(await translate(masked.slice(k, k + 15), true)));
  return out.map((t, i) =>
    (t ?? texts[i])
      .replace(/QX\s?(\d+)\s?Q/g, (_, d) => own[i][+d] ?? "")
      // game words the translator gets wrong
      .replace(/\bCLEARING\b/g, "LIMPAR GRUPOS").replace(/\bClearing\b/g, "Limpar grupos")
      .replace(/\bpacotes\b/gi, "grupos").replace(/\bpacote\b/gi, "grupo")
      .replace(/\bTecer\b/g, "Intercale").replace(/\btecendo\b/g, "intercalando"),
  );
}

const gemKey = (id: string) => id.replace("/Items/Gem/", "/Items/Gems/");

async function buildPlan(classId: string): Promise<ClassPlan> {
  const slugs = GUIDES[classId];
  if (!slugs) throw new Error("ainda não há guia de leveling para esta classe no Maxroll");
  let pl: Awaited<ReturnType<typeof plannerFor>> | undefined;
  let lastErr: unknown;
  for (const s of slugs) {
    try {
      pl = await plannerFor(s);
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!pl) throw lastErr instanceof Error ? lastErr : new Error("não consegui ler o guia");
  const { data } = pl;
  const { map: embeds, items: mentioned } = embedNames(data);

  // everything the wiki has to name
  const usedItems = new Set<number>();
  for (const pr of data.profiles) for (const v of pr.equipment.variants) for (const [slot, id] of Object.entries(v.items)) if (SLOT[slot]) usedItems.add(id);
  const metaIds: string[] = [];
  const modIds: string[] = [];
  for (const id of usedItems) {
    const it = data.items[String(id)];
    if (!it) continue;
    metaIds.push(it.base, ...(it.sockets ?? []));
    for (const group of Object.values(it.mods ?? {})) modIds.push(...Object.keys(group ?? {}));
  }
  for (const pr of data.profiles) for (const st of pr.skills.steps ?? []) for (const sk of st.skills) for (const g of sk.gems) if (g.id.startsWith("Metadata")) metaIds.push(gemKey(g.id));

  const [rows, modRows] = await Promise.all([
    cargo("items", "items.name,items.metadata_id,items.drop_level,items.inventory_icon,items.required_level", "metadata_id", metaIds),
    cargo("mods", "mods.id,mods.stat_text", "id", modIds),
  ]);
  const byMeta = new Map(rows.map((r) => [r["metadata id"] ?? "", r]));
  const armour = await armourStats([...usedItems].map((id) => data.items[String(id)]?.base).filter(Boolean) as string[]);
  const modText = new Map(modRows.map((r) => [r.id ?? "", cleanWiki(r["stat text"] ?? "")]));

  // unique items: the planner keeps only the base, the wiki lists the uniques on it
  const uniqueBases = [...usedItems].map((id) => data.items[String(id)]).filter((it) => it?.rarity === "unique").map((it) => it.base);
  const uniqueRows = await cargo("items", "items.name,items.base_item_id,items.drop_level,items.drop_text,items.drop_enabled,items.inventory_icon,items.required_level", "base_item_id", uniqueBases, ' AND items.rarity="Unique"');
  const uniqueFor = (base: string) => {
    const cands = uniqueRows.filter((r) => r["base item id"] === base);
    return cands.find((r) => mentioned.has(r.name ?? "")) ?? cands.find((r) => r["drop enabled"] === "1") ?? cands[0];
  };

  const notes: string[] = [];
  const noteIdx = new Map<string, number>();
  const makeItem = (slot: string, id: number, note?: string): PlanItem | undefined => {
    const it = data.items[String(id)];
    if (!it) return undefined;
    const base = byMeta.get(it.base);
    const baseName = base?.name ?? it.base.split("/").pop() ?? "?";
    const rarity = (it.rarity ?? "normal").toUpperCase();
    const uq = rarity === "UNIQUE" ? uniqueFor(it.base) : undefined;
    const mods: string[] = [];
    for (const kind of ["implicit", "explicit", "crafted", "enchant", "fractured"]) {
      for (const modId of Object.keys(it.mods?.[kind] ?? {})) {
        const t = modText.get(modId);
        if (t) mods.push(...t.split("\n"));
      }
    }
    if (!mods.length)
      for (const [stat, v] of Object.entries(it.stats?.explicit ?? {})) mods.push(`${stat.replace(/_/g, " ").replace(/\s*%$/, "%")}: ${v}`);
    let noteRef: string | undefined;
    if (note) {
      if (!noteIdx.has(note)) {
        noteIdx.set(note, notes.length);
        notes.push(note);
      }
      noteRef = note;
    }
    const req = +(uq?.["required level"] ?? base?.["required level"] ?? 0) || undefined;
    return {
      slot,
      rarity,
      name: uq?.name ?? baseName,
      base: baseName,
      levelReq: req,
      mods: mods.slice(0, 8),
      icon: iconUrl(uq?.["inventory icon"] ?? base?.["inventory icon"]),
      dropLevel: +(uq?.["drop level"] ?? base?.["drop level"] ?? 0) || req,
      dropText: uq?.["drop text"] ? cleanWiki(uq["drop text"]!) : undefined,
      note: noteRef,
      runes: ((it.sockets ?? []).filter(Boolean) as string[]).map((s) => byMeta.get(s)?.name ?? s.split("/").pop() ?? s),
      defence: armour.get(it.base) ?? null,
    };
  };

  const stages: PlanStage[] = [];
  for (const pr of data.profiles) {
    const variants = pr.equipment.variants.map((v) => ({ v, min: v.buildMetadata?.minLevel ?? levelFromName(v.name) ?? 0 }));
    const steps = pr.skills.steps?.length ? pr.skills.steps : [{ name: pr.name, skills: [], buildMetadata: pr.buildMetadata }];
    const profMin = pr.buildMetadata?.minLevel ?? levelFromName(pr.name);
    for (const st of steps) {
      const min = st.buildMetadata?.minLevel || levelFromName(st.name) || profMin || (stages.length ? undefined : 1);
      const eff = min ?? 65;
      const pick = [...variants].filter((x) => x.min <= eff).pop() ?? variants[0];
      const items: PlanItem[] = [];
      if (pick)
        for (const [slot, id] of Object.entries(pick.v.items)) {
          if (!SLOT[slot]) continue;
          const note = noteText(pick.v.slotMetadata?.[slot]?.notes?.root).trim() || undefined;
          const item = makeItem(SLOT[slot], id, note);
          if (item) items.push(item);
        }
      const groups = st.skills
        .map((sk) => ({
          label: "",
          gems: sk.gems.map((g) => {
            const row = g.id.startsWith("Metadata") ? byMeta.get(gemKey(g.id)) : undefined;
            return { name: row?.name ?? embeds.get(g.id) ?? "", level: g.level ? String(g.level) : undefined, icon: iconUrl(row?.["inventory icon"]) };
          }),
        }))
        .filter((g) => g.gems.length);
      const pvs = (pr.passives?.variants ?? []).map((v, i) => ({ v, min: v.buildMetadata?.minLevel ?? levelFromName(v.name) ?? (i === 0 ? 0 : 999) }));
      const pv = pvs.filter((x) => x.min <= eff).pop() ?? pvs[0];
      const order: number[] = [];
      for (const h of pv?.v.history ?? []) {
        if (typeof h === "number") order.push(h);
        else if (typeof h.id === "number") order.push(h.id);
        else {
          for (const r of h.remove ?? []) { const k = order.indexOf(r); if (k >= 0) order.splice(k, 1); }
          for (const a of h.add ?? []) if (!order.includes(a)) order.push(a);
        }
      }
      const passives = order;
      const title = data.profiles.length > 1 && steps.length > 1 ? `${pr.name} · ${st.name}` : st.name;
      stages.push({ title, minLevel: min ?? 65, guessed: min === undefined, groups, items, passives });
    }
  }
  stages.sort((a, b) => (a.minLevel ?? 0) - (b.minLevel ?? 0));

  // slot tips in Portuguese
  const pt = await translate(notes);
  const ptOf = new Map(notes.map((n, i) => [n, pt[i] ?? n]));
  for (const s of stages) for (const it of s.items) if (it.note) { it.noteEn = it.note; it.note = ptOf.get(it.note) ?? it.note; }

  // skill rotations from the guide page, in Portuguese with the skill names kept
  const raw = parseRotations(pl.html);
  const keep = [...new Set([...pl.html.matchAll(/data-poe2-text="([^"]+)"/g)].map((m) => m[1].replace(/&#x27;/g, "'")))];
  for (const r of raw.rotations) for (const s of r.steps) keep.push(s.name);
  const src: string[] = [];
  const add = (t?: string) => { if (t && !src.includes(t)) src.push(t); };
  for (const r of raw.rotations) { add(r.title); for (const s of r.steps) { add(s.note); add(s.branch); s.tips.forEach(add); } }
  for (const i of raw.intros) { add(i.title); i.text.forEach(add); }
  let rotEnglish = false;
  const ptText = src.length
    ? await translateKeeping(src, keep).catch((e) => {
        rotEnglish = true;
        try { fs.writeFileSync(path.join(app.getPath("userData"), "rotation-error.txt"), String(e?.stack ?? e)); } catch { /* ignore */ }
        return src;
      })
    : [];
  const tr = (t?: string) => (t ? ptText[src.indexOf(t)] ?? t : "");
  const rotations: Rotation[] = raw.rotations.map((r) => ({
    title: tr(r.title), titleEn: r.title, fromLevel: r.fromLevel,
    steps: r.steps.map((s) => ({ n: s.n, name: s.name, phase: s.phase, branch: s.branch ? tr(s.branch) : undefined, branchEn: s.branch, note: tr(s.note), noteEn: s.note, tips: s.tips.map(tr), tipsEn: s.tips })),
  }));
  const rotIntros: RotIntro[] = raw.intros.map((i) => ({ fromLevel: i.fromLevel, title: tr(i.title), titleEn: i.title, text: i.text.map(tr), textEn: i.text }));

  const first = data.profiles[0];
  return {
    rotations,
    rotIntros,
    rotEnglish,
    className: classId,
    ascendancy: first?.ascendancy?.replace(/\d+$/, ""),
    level: String(first?.level ?? ""),
    groups: stages[0]?.groups ?? [],
    stages,
    source: { title: pl.title, url: pl.url },
    auto: true,
    classId,
    fetched: Date.now(),
  };
}

/* ------------------------------------------------------------------ cache */

const cacheFile = (classId: string) => path.join(app.getPath("userData"), "central-plans", `${classId}.json`);

export async function classPlan(classId: string, force = false): Promise<ClassPlan> {
  const file = cacheFile(classId);
  let cached: ClassPlan | undefined;
  try {
    cached = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    /* none */
  }
  if (cached && !force && cached.rotations && cached.stages?.[0]?.items?.[0]?.defence !== undefined && !cached.rotEnglish && cached.rotations[0]?.title !== cached.rotations[0]?.titleEn && Date.now() - cached.fetched < 24 * 3600_000) return cached;
  try {
    const plan = await buildPlan(classId);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(plan));
    return plan;
  } catch (e) {
    if (cached) return cached;
    throw e;
  }
}
