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
  /** damage the weapon base gives */
  weapon?: { min: number; max: number; speed: number; crit: number } | null;
  /** the base's own line (rings, amulets, belts...) */
  implicit?: string[];
}
export interface PlanStage { title: string; minLevel?: number; guessed?: boolean; groups: { label: string; gems: PlanGem[] }[]; items: PlanItem[]; passives?: number[];
  /** "+5 to any Attribute" points: what the guide picks (0 Strength, 1 Dexterity, 2 Intelligence) */
  attrs?: Record<number, number> }
export interface RotStep { n: number; name: string; phase: string; branch?: string; branchEn?: string; note: string; noteEn: string; tips: string[]; tipsEn: string[] }
export interface Rotation { title: string; titleEn: string; fromLevel: number; steps: RotStep[] }
export interface RotIntro { fromLevel: number; title: string; titleEn: string; text: string[]; textEn: string[] }
export interface ClassPlan {
  className?: string; ascendancy?: string; level?: string;
  rotations?: Rotation[]; rotIntros?: RotIntro[]; rotEnglish?: boolean;
  /** the wiki was busy while building: some names or numbers are missing, built again later */
  partial?: boolean;
  groups: { label: string; gems: PlanGem[] }[];
  stages: PlanStage[];
  source: { title: string; url: string };
  auto: true; classId: string; fetched: number;
}

/* ------------------------------------------------------------------ helpers */

/** Wiki answers that failed since the counter was reset (a plan built with them is incomplete). */
export const wikiFailures = { n: 0 };
let wikiChain: Promise<unknown> = Promise.resolve();

/**
 * JSON from a site. The wiki is asked one request at a time, and when it says
 * "too many requests" (or is down for a moment) it is asked again a bit later.
 */
export const getJson = async <T>(url: string): Promise<T> => {
  const wiki = url.includes("poe2wiki.net");
  const once = async (): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch(url, { headers: UA });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = (await r.json()) as T & { error?: { code?: string; info?: string } };
        if (wiki && j?.error && /ratelimit|maxlag|readonly/i.test(j.error.code ?? "")) throw new Error(`HTTP 429 ${j.error.code}`);
        return j;
      } catch (e) {
        const again = wiki && attempt < 4 && /429|50\d|fetch failed|ECONN|ETIMEDOUT/i.test(String((e as Error)?.message ?? e));
        if (!again) {
          if (wiki) wikiFailures.n++;
          throw e;
        }
        await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      }
    }
  };
  if (!wiki) return once();
  const run = wikiChain.then(once, once);
  wikiChain = run.then(
    () => new Promise((r) => setTimeout(r, 150)),
    () => new Promise((r) => setTimeout(r, 150)),
  );
  return run;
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

export interface BaseStats {
  defence: { ar: number; ev: number; es: number } | null;
  weapon: { min: number; max: number; speed: number; crit: number } | null;
  /** what every item of this base has (the line above the mods in game) */
  implicit: string[];
}

/** What the base itself gives: defence on armour, damage on weapons, the implicit on rings, amulets and belts. */
async function baseStats(metaIds: string[]): Promise<Map<string, BaseStats>> {
  const out = new Map<string, BaseStats>();
  const uniq = [...new Set(metaIds)].filter(Boolean);
  const num = (s?: string | null) => +(String(s ?? "0").match(/\d+(?:\.\d+)?/)?.[0] ?? 0);
  const fields = [
    "items.metadata_id=id", "items.implicit_stat_text=imp",
    "armours.armour_range_text=ar", "armours.evasion_range_text=ev", "armours.energy_shield_range_text=es",
    "weapons.physical_damage_min=a", "weapons.physical_damage_max=b", "weapons.attack_speed=s", "weapons.critical_strike_chance=c",
  ].join(",");
  for (let i = 0; i < uniq.length; i += 40) {
    const list = uniq.slice(i, i + 40).map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",");
    const url = `https://www.poe2wiki.net/w/api.php?action=cargoquery&format=json&limit=500&tables=items,armours,weapons&join_on=${encodeURIComponent("items._pageID=armours._pageID,items._pageID=weapons._pageID")}&fields=${encodeURIComponent(fields)}&where=${encodeURIComponent(`items.metadata_id IN (${list})`)}`;
    try {
      const j = await getJson<{ cargoquery?: { title: Row }[] }>(url);
      for (const { title: r } of j.cargoquery ?? []) {
        if (!r.id || out.has(r.id)) continue;
        const hasDef = r.ar != null || r.ev != null || r.es != null;
        const hasWeapon = num(r.b) > 0;
        const imp = r.imp ? cleanWiki(r.imp.replace(/&lt;/g, "<").replace(/&gt;/g, ">")).split("\n").map((x) => x.trim()).filter(Boolean) : [];
        out.set(r.id, {
          defence: hasDef ? { ar: num(r.ar), ev: num(r.ev), es: num(r.es) } : null,
          weapon: hasWeapon ? { min: num(r.a), max: num(r.b), speed: num(r.s), crit: num(r.c) } : null,
          implicit: imp,
        });
      }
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
  passives?: { variants: { name: string; history?: (number | { id?: number; add?: number[]; remove?: number[] })[]; attributes?: Record<string, number>; buildMetadata?: { minLevel?: number } }[] };
  skills: { steps?: { name: string; skills: { gems: { id: string; level?: number }[] }[]; buildMetadata?: { minLevel?: number } }[] };
  /** rotations kept in the build itself */
  skillRotations?: { name?: string; groups?: { gems?: { id: string }[]; text?: string }[] }[];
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
  return { url, title, html, data: normalizePlanner(p.name, JSON.parse(p.data)) };
}

type MxEmbed = { type: string; name?: string; items?: Record<string, number>; steps?: unknown[]; variants?: unknown[]; ascendancy?: string; charClass?: string; entries?: { id?: string; label?: string }[] };

/**
 * Maxroll keeps builds in three shapes: a list of profiles (older guides), one
 * "planner" profile, or loose "embeds" (equipment, skills, tree). All become a list of profiles.
 */
function normalizePlanner(name: string, raw: {
  profiles?: MxProfile[]; items?: Record<string, MxItem>; planner?: MxProfile & { class?: string }; embeds?: MxEmbed[];
}): { profiles: MxProfile[]; items: Record<string, MxItem> } {
  const items = raw.items ?? {};
  if (Array.isArray(raw.profiles) && raw.profiles.length) return { profiles: raw.profiles, items };
  if (raw.planner?.equipment) return { profiles: [{ ...raw.planner, name: raw.planner.name ?? name }], items };
  const embeds = raw.embeds ?? [];
  const eq = embeds.filter((e) => e.type === "equipment" && e.items);
  const sk = embeds.filter((e) => e.type === "skills" && Array.isArray(e.steps));
  const pa = embeds.find((e) => e.type === "passives" && Array.isArray(e.variants));
  const asc = embeds.find((e) => e.type === "ascendancy" || e.ascendancy);
  if (!eq.length && !sk.length) throw new Error("guia sem build");
  // the last skills block is the current one ("UPDATED Skills")
  const skills = sk[sk.length - 1];
  return {
    items,
    profiles: [{
      name,
      ascendancy: asc?.ascendancy ?? pa?.ascendancy,
      equipment: { variants: eq.map((e, i) => ({ name: eq.length > 1 ? e.name ?? `Equipment ${i + 1}` : "Leveling", items: e.items! })) },
      passives: pa ? { variants: pa.variants as NonNullable<MxProfile["passives"]>["variants"] } : undefined,
      skills: { steps: (skills?.steps ?? []) as NonNullable<MxProfile["skills"]["steps"]> },
      // rotation blocks ("Skill Gem Cutting Order" is not a rotation)
      skillRotations: embeds
        .filter((e) => e.type === "rotation" && e.entries?.length && !/order|priorit|cutting|engrav/i.test(e.name ?? ""))
        .map((e) => ({ name: e.name, groups: e.entries!.filter((x) => x.id).map((x) => ({ gems: [{ id: x.id! }], text: x.label ?? "" })) })),
    }],
  };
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

interface RawRotation { title: string; fromLevel: number; text?: boolean; steps: { n: number; name: string; id?: string; phase: string; branch?: string; note: string; tips: string[] }[] }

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
    // the skill of each step, in order (some guides only show "…" as the step name)
    const ids = [...block.matchAll(/data-rotation-step="[^"]*"[\s\S]*?data-poe2-id="([^"]+)"/g)].map((x) => x[1]);
    const steps: RawRotation["steps"] = [];
    for (const c of cards) {
      const t = htmlText(c.match(/_Details__title_[^"]*">([\s\S]*?)<\/div>/)?.[1] ?? "");
      const m = t.match(/^(\d+)\.\s*(.+)$/);
      if (!m) continue;
      const meta = htmlText(c.match(/_Details__meta_[^"]*">([\s\S]*?)<\/div>/)?.[1] ?? "").split(" · ");
      const after = c.slice(c.search(/_Details__description_/));
      const tips = [...after.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => htmlText(x[1])).filter(Boolean);
      const branch = meta.find((x) => /^Branch:/i.test(x))?.replace(/^Branch:\s*/i, "");
      const id = ids[steps.length];
      steps.push({ n: +m[1], name: /^[….\s]*$/.test(m[2]) ? "" : m[2], id, phase: meta[0] ?? "", branch, note: meta.filter((x, i) => i > 0 && !/^Branch:/i.test(x)).join(" · "), tips });
    }
    if (title && steps.length) rotations.push({ title, fromLevel, steps });
  }
  return { rotations, intros };
}

/** Top-level items of a list (<ul>/<ol>), each with its own text and the texts of its sub-items. */
function listItems(list: string): { text: string; sub: string[]; html: string }[] {
  const out: { text: string; sub: string[]; html: string }[] = [];
  let depth = 0;
  let start = -1;
  for (const m of list.matchAll(/<(\/?)(ul|ol|li)\b[^>]*>/g)) {
    const close = m[1] === "/";
    const at = m.index ?? 0;
    if (m[2] === "li" && !close && depth === 1) start = at + m[0].length;
    if (m[2] === "li" && close && depth === 1 && start >= 0) {
      const body = list.slice(start, at);
      const own = body.replace(/<(ul|ol)\b[\s\S]*$/, "");
      const sub = [...body.slice(own.length).matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => htmlText(x[1].replace(/<(ul|ol)\b[\s\S]*$/, ""))).filter(Boolean);
      out.push({ text: htmlText(own), sub, html: own });
      start = -1;
    }
    if (m[2] !== "li") depth += close ? -1 : 1;
  }
  return out;
}

/**
 * Guides that write the rotation as text ("Skill Rotation" with lists under
 * "Early Clear", "L22+ Single Target"...): each list is a rotation, each item a step.
 */
export function parseTextRotations(html: string, skillNames: string[]): RawRotation[] {
  const sec = html.match(/<h([23])[^>]*>(?:<[^>]+>)*\s*(?:Skill )?Rotations?\s*(?:<[^>]+>)*<\/h\1>([\s\S]*?)(?=<h[23][ >])/i)?.[2];
  if (!sec) return [];
  // tab names shown above the lists ("Single Target", "Clear"), used when a list has no caption
  const firstFig = sec.search(/<figure/);
  const tabs = [...sec.slice(0, firstFig < 0 ? 0 : firstFig).matchAll(/<mark[^>]*>([^<]{2,40})<\/mark>/g)].map((m) => m[1].trim());
  const names = [...new Set(skillNames)].filter((n) => n.length > 2).sort((a, b) => b.length - a.length);
  // the skill the step talks about: the first one named in it
  const nameIn = (h: string, t: string) => {
    const marked = [
      ...[...h.matchAll(/data-poe2-text="([^"]+)"/g)].map((m) => m[1]),
      ...[...h.matchAll(/class="poe2-[a-z-]+"[^>]*>([^<]{2,60})</g)].map((m) => m[1]),
      ...[...h.matchAll(/<span data-poe2-id="[^"]+">([^<]{2,60})</g)].map((m) => m[1]),
    ].map((n) => n.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").trim());
    // "Explosive Grenade's", "Ice Strikes", "Fireballs": the skill itself
    const known = new Set(names);
    const base = (n: string) => {
      const s = n.replace(/['’]s$/, "");
      if (known.has(s)) return s;
      if (/s$/.test(s) && known.has(s.slice(0, -1))) return s.slice(0, -1);
      return s;
    };
    const all = [...new Set([...marked, ...names.filter((n) => t.includes(n))].map(base))];
    return all.map((n) => [t.indexOf(n), n] as const).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0] || b[1].length - a[1].length)[0]?.[1] ?? marked[0] ?? "";
  };
  const out: RawRotation[] = [];
  // no pictures: one list under the heading
  const parts = /<figure/.test(sec) ? sec.split(/<figure[^>]*>/).slice(1) : [sec];
  const heading = htmlText(html.match(/<h[23][^>]*>(?:<[^>]+>)*\s*((?:Skill )?Rotations?)\s*(?:<[^>]+>)*<\/h[23]>/i)?.[1] ?? "Skill Rotation");
  parts.forEach((part, k) => {
    const caption = htmlText(part.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/)?.[1] ?? "") || tabs[k] || (parts.length === 1 ? heading : "");
    const list = part.match(/<(ul|ol)\b[\s\S]*<\/\1>/)?.[0];
    if (!caption || !list) return;
    const items = listItems(list);
    const steps = items
      .map((it, i) => ({ n: i + 1, name: nameIn(it.html, it.text), phase: "", note: it.text, tips: it.sub }))
      .filter((s) => s.note);
    if (steps.some((s) => s.name)) out.push({ title: caption, fromLevel: 1, text: true, steps: steps.map((s) => ({ ...s, name: s.name || "—" })) });
  });
  return out;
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

/**
 * Name of a gem the wiki does not know yet (new in this patch): the guide page names it
 * ("Fury of the Mountain"), and the id spells it ("SkillGemBearFuryOfTheMountain").
 */
/** A base as RePoE exports it from the game files. */
interface RepoeBase {
  name?: string;
  drop_level?: number;
  requirements?: { level?: number };
  properties?: Record<string, number | { min?: number; max?: number }>;
}
let repoeCache: Record<string, RepoeBase> | undefined;

/**
 * Bases from the game files (RePoE), for items the wiki has not added yet.
 * Kept on disk for a week; without it the plan still works.
 */
async function repoeBases(): Promise<Record<string, RepoeBase>> {
  if (repoeCache) return repoeCache;
  const file = path.join(app.getPath("userData"), "repoe-bases.json");
  try {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < 7 * 24 * 3600_000) return (repoeCache = JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    /* not saved yet */
  }
  try {
    const all = await getJson<Record<string, RepoeBase & Record<string, unknown>>>("https://repoe-fork.github.io/poe2/base_items.min.json");
    const slim: Record<string, RepoeBase> = {};
    for (const [id, b] of Object.entries(all)) slim[id] = { name: b.name, drop_level: b.drop_level, requirements: { level: b.requirements?.level }, properties: b.properties };
    fs.writeFileSync(file, JSON.stringify(slim));
    return (repoeCache = slim);
  } catch {
    try {
      return (repoeCache = JSON.parse(fs.readFileSync(file, "utf8")));
    } catch {
      return {};
    }
  }
}

/** Defence and weapon numbers of a RePoE base. */
function repoeStats(b?: RepoeBase): Pick<BaseStats, "defence" | "weapon"> {
  const pr = b?.properties ?? {};
  const val = (k: string) => {
    const v = pr[k];
    return typeof v === "number" ? v : v?.max ?? v?.min ?? 0;
  };
  const ar = val("armour"), ev = val("evasion"), es = val("energy_shield");
  const max = val("physical_damage_max");
  return {
    defence: ar || ev || es ? { ar, ev, es } : null,
    weapon: max ? { min: val("physical_damage_min"), max, speed: val("attack_time") ? Math.round(100000 / val("attack_time")) / 100 : 0, crit: val("critical_strike_chance") / 100 } : null,
  };
}

/** The picture of an item from poe2db, by its name. */
async function poe2dbPicture(name: string): Promise<string | undefined> {
  try {
    const r = await fetch(`https://poe2db.tw/us/${encodeURIComponent(name.replace(/ /g, "_"))}`, { headers: UA });
    if (!r.ok) return undefined;
    return (await r.text()).match(/og:image" content="(https:\/\/cdn\.poe2db\.tw\/image\/[^"]+)"/)?.[1];
  } catch {
    return undefined;
  }
}

/**
 * A base the wiki does not know yet ("FourHelmetStr11", new in this patch):
 * "Helmet (Armour)" instead of the code, from its kind and attribute.
 */
function readableBase(id: string) {
  const tail = id.split("/").pop() ?? id;
  const m = tail.match(/^Four([A-Z][a-z]+)((?:Str|Dex|Int)*)/);
  if (!m) return tail;
  const kinds: Record<string, string> = { Body: "Body Armour", Helmet: "Helmet", Gloves: "Gloves", Boots: "Boots", Shield: "Shield", Focus: "Focus", Ring: "Ring", Amulet: "Amulet", Belt: "Belt" };
  const def: Record<string, string> = { Str: "Armour", Dex: "Evasion", Int: "Energy Shield" };
  const attrs = (m[2].match(/Str|Dex|Int/g) ?? []).map((a) => def[a]);
  const kind = kinds[m[1]] ?? m[1];
  return attrs.length && !/Focus|Ring|Amulet|Belt/.test(kind) ? `${kind} (${attrs.join("/")})` : kind;
}

/** "Player Default Spear Off Hand" is the attack every spear has. */
function friendlyGem(name: string) {
  const m = name.match(/^Player Default (\w+)/);
  return (m ? `${m[1]} Attack` : name).replace(/^[12]H(?=[A-Z])/, "");
}

function guessGemName(id: string, pageNames: string[]): string {
  const tail = id.split("/").pop() ?? "";
  if (!/Gem/.test(tail)) return "";
  const core = tail.replace(/^(Skill|Support)Gem/, "");
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const want = norm(core);
  const hit = pageNames
    .filter((n) => norm(n) && (want === norm(n) || want.endsWith(norm(n))))
    .sort((a, b) => norm(b).length - norm(a).length)[0];
  if (hit) return hit;
  return core.replace(/^(Bear|Wolf|Wyvern|Ascendancy)(?=[A-Z])/, "").replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/\bOf\b/g, "of").replace(/\bThe\b/g, "the").replace(/ One$/, " I").replace(/ Two$/, " II").replace(/ Three$/, " III");
}

/** A plan from one given Maxroll guide (any build, not only the class default). */
export const planFromGuide = (classId: string, slug: string) => buildPlan(classId, [slug]);

async function buildPlan(classId: string, only?: string[]): Promise<ClassPlan> {
  const failsBefore = wikiFailures.n;
  const slugs = only ?? GUIDES[classId];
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
  const pageNames = [...new Set([
    ...[...pl.html.matchAll(/data-poe2-text="([^"]+)"/g)].map((m) => m[1]),
    ...[...pl.html.matchAll(/class="poe2-[a-z-]+"[^>]*>([^<]{2,60})</g)].map((m) => m[1]),
    ...[...pl.html.matchAll(/<span data-poe2-id="[^"]+">([^<]{2,60})</g)].map((m) => m[1]),
  ].map((n) => n.replace(/&#x27;/g, "'").replace(/&amp;/g, "&")))];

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
  const armour = await baseStats([...usedItems].map((id) => data.items[String(id)]?.base).filter(Boolean) as string[]);
  // bases the wiki has not added yet: name, level and numbers from the game files, picture from poe2db
  const unknownBases = [...new Set([...usedItems].map((id) => data.items[String(id)]?.base).filter((b): b is string => !!b && !byMeta.has(b)))];
  const repoe = unknownBases.length ? await repoeBases() : {};
  const pictures = new Map<string, string>();
  await Promise.all(unknownBases.map(async (b) => {
    const n = repoe[b]?.name;
    const pic = n ? await poe2dbPicture(n) : undefined;
    if (pic) pictures.set(b, pic);
  }));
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
    const rb = base ? undefined : repoe[it.base];
    const baseName = base?.name ?? rb?.name ?? readableBase(it.base);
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
    const req = +(uq?.["required level"] ?? base?.["required level"] ?? rb?.requirements?.level ?? 0) || undefined;
    return {
      slot,
      rarity,
      name: uq?.name ? cleanWiki(uq.name) : baseName,
      base: baseName,
      levelReq: req,
      mods: mods.slice(0, 8),
      icon: iconUrl(uq?.["inventory icon"] ?? base?.["inventory icon"]) ?? pictures.get(it.base),
      dropLevel: +(uq?.["drop level"] ?? base?.["drop level"] ?? rb?.drop_level ?? 0) || req,
      dropText: uq?.["drop text"] ? cleanWiki(uq["drop text"]!) : undefined,
      note: noteRef,
      runes: ((it.sockets ?? []).filter(Boolean) as string[]).map((s) => byMeta.get(s)?.name ?? s.split("/").pop() ?? s),
      defence: armour.get(it.base)?.defence ?? repoeStats(rb).defence,
      weapon: armour.get(it.base)?.weapon ?? repoeStats(rb).weapon,
      implicit: armour.get(it.base)?.implicit ?? [],
    };
  };

  const stages: PlanStage[] = [];
  for (const pr of data.profiles) {
    const own: PlanStage[] = [];
    const variants = pr.equipment.variants.map((v) => ({ v, min: v.buildMetadata?.minLevel ?? levelFromName(v.name) ?? 0 }));
    const steps = pr.skills.steps?.length ? pr.skills.steps : [{ name: pr.name, skills: [], buildMetadata: pr.buildMetadata }];
    const profMin = pr.buildMetadata?.minLevel ?? levelFromName(pr.name);
    for (const st of steps) {
      const min = st.buildMetadata?.minLevel || levelFromName(st.name) || profMin || (own.length || stages.length ? undefined : 1);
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
            return { name: friendlyGem(row?.name ?? embeds.get(g.id) ?? guessGemName(g.id, pageNames)), level: g.level ? String(g.level) : undefined, icon: iconUrl(row?.["inventory icon"]) };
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
          // a point may come as { id, set }: a weapon-set point, still that node
          const idOf = (x: unknown) => (typeof x === "number" ? x : (x as { id?: number })?.id);
          for (const r of h.remove ?? []) { const k = order.indexOf(idOf(r)!); if (k >= 0) order.splice(k, 1); }
          for (const x of h.add ?? []) { const a = idOf(x); if (typeof a === "number" && !order.includes(a)) order.push(a); }
        }
      }
      const passives = order;
      const attrs: Record<number, number> = {};
      for (const [k, v] of Object.entries(pv?.v.attributes ?? {})) if (v === 0 || v === 1 || v === 2) attrs[+k] = v;
      const title = data.profiles.length > 1 && steps.length > 1 ? `${pr.name} · ${st.name}` : st.name;
      own.push({ title, minLevel: min, guessed: min === undefined, groups, items, passives, attrs });
    }
    // numbered steps ("1. Spark", "2. Add Frost Bomb"): the guide's order
    const num = (s: PlanStage) => +(s.title.match(/(?:^|· )(\d{1,2})\.\s/)?.[1] ?? NaN);
    const numbered = own.length > 1 && own.every((s) => !isNaN(num(s)));
    if (numbered) own.sort((a, b) => num(a) - num(b));
    // steps without a level: between the steps around them (an estimate, shown as such)
    for (let i = 0; i < own.length; i++) {
      if (own[i].minLevel !== undefined) continue;
      let j = i;
      while (j < own.length && own[j].minLevel === undefined) j++;
      const from = i > 0 ? own[i - 1].minLevel! : 1;
      const to = j < own.length ? Math.max(own[j].minLevel!, from) : Math.max(65, from);
      const gap = j - i + 1;
      for (let k = i; k < j; k++) own[k].minLevel = Math.round(from + ((to - from) * (k - i + 1)) / gap);
    }
    // numbered guides: never go back in level
    if (numbered) for (let i = 1; i < own.length; i++) if (own[i].minLevel! < own[i - 1].minLevel!) { own[i].minLevel = own[i - 1].minLevel; own[i].guessed = true; }
    stages.push(...own);
  }
  stages.sort((a, b) => (a.minLevel ?? 0) - (b.minLevel ?? 0));

  // slot tips in Portuguese
  const pt = await translate(notes);
  const ptOf = new Map(notes.map((n, i) => [n, pt[i] ?? n]));
  for (const s of stages) for (const it of s.items) if (it.note) { it.noteEn = it.note; it.note = ptOf.get(it.note) ?? it.note; }

  // skill rotations from the guide page, in Portuguese with the skill names kept
  const raw = parseRotations(pl.html);
  for (const r of raw.rotations) for (const s of r.steps) {
    if (s.name || !s.id) continue;
    s.name = friendlyGem(byMeta.get(s.id)?.name ?? byMeta.get(gemKey(s.id))?.name ?? embeds.get(s.id) ?? guessGemName(s.id, pageNames));
  }
  for (const r of raw.rotations) r.steps = r.steps.filter((s) => s.name);
  if (!raw.rotations.length) {
    const known = [...pageNames, ...stages.flatMap((s) => s.groups.flatMap((g) => g.gems.map((x) => x.name)))];
    raw.rotations = parseTextRotations(pl.html, known);
  }
  // last: the rotations saved in the build itself
  if (!raw.rotations.length) {
    const gemName = (id: string) => friendlyGem(byMeta.get(gemKey(id))?.name ?? byMeta.get(id)?.name ?? embeds.get(id) ?? guessGemName(id, pageNames));
    for (const pr of data.profiles)
      for (const r of pr.skillRotations ?? []) {
        const steps: RawRotation["steps"] = [];
        (r.groups ?? []).forEach((g, i) => {
          for (const gem of g.gems ?? []) {
            const name = gemName(gem.id);
            if (name) steps.push({ n: i + 1, name, phase: "", note: htmlText(g.text ?? ""), tips: [] });
          }
        });
        const generic = !r.name || /^rotation embed\s*\d*$/i.test(r.name);
        if (steps.length) raw.rotations.push({ title: generic ? `Skill Rotation ${raw.rotations.length + 1}` : r.name!, fromLevel: 1, steps });
      }
  }
  const keep = [...pageNames];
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
  // "Act 2 Bossing" starts where the guide's Act 2 step starts
  const levelOfRotation = (r: RawRotation) => {
    const lv = r.title.match(/\bL(?:evel|v)?\s*(\d{1,2})\s*(?:\+|to\b|-|–)/i)?.[1];
    if (lv) return +lv;
    const act = r.title.match(/\bA(?:ct)?\s*(\d)\b/i)?.[1];
    if (act) return stages.find((s) => new RegExp(`\\bAct\\s*${act}\\b`, "i").test(s.title))?.minLevel ?? ACT_LEVEL[act] ?? r.fromLevel;
    if (/endgame|maps?\b|atlas/i.test(r.title)) return 65;
    const words = (s: string): string[] => s.toLowerCase().match(/[a-z]{4,}/g) ?? [];
    const named = stages.find((s) => {
      const w = words(s.title).filter((x) => !/endgame|budget|higher|campaign|leveling/.test(x));
      return w.length >= 2 && w.every((x) => words(r.title).includes(x));
    });
    if (named?.minLevel !== undefined) return named.minLevel;
    // otherwise: the first step of the guide where you have every skill this rotation uses
    // skills the build gets at some point (names the guide only mentions do not count)
    const everywhere = new Set(stages.flatMap((s) => s.groups.flatMap((g) => g.gems.map((x) => x.name.toLowerCase()))));
    const names = [...new Set(r.steps.map((s) => s.name.toLowerCase()))].filter((n) => everywhere.has(n));
    const has = (s: PlanStage) => {
      const own = new Set(s.groups.flatMap((g) => g.gems.map((x) => x.name.toLowerCase())));
      return names.every((n) => own.has(n));
    };
    const first = stages.find(has);
    // "Early Clear": early, whatever section of the guide it is in
    const from = /\bearly\b/i.test(r.title) ? 1 : r.fromLevel;
    return Math.max(from, first?.minLevel ?? from);
  };
  // guide steps with the same name ("General Mapping" x3): number them
  const seenTitle = new Map<string, number>();
  for (const s of stages) {
    const n = (seenTitle.get(s.title) ?? 0) + 1;
    seenTitle.set(s.title, n);
    if (n > 1) s.title = `${s.title} (${n})`;
  }
  // "Ice Strikes", "Fireballs", "Explosive Grenade's": the gem the build has
  const gemNames = new Set(stages.flatMap((s) => s.groups.flatMap((g) => g.gems.map((x) => x.name))));
  for (const r of raw.rotations)
    for (const s of r.steps) {
      if (gemNames.has(s.name)) continue;
      const one = s.name.replace(/['’]s$/, "");
      if (gemNames.has(one)) s.name = one;
      else if (/s$/.test(one) && gemNames.has(one.slice(0, -1))) s.name = one.slice(0, -1);
    }
  // the same rotation shown in several tabs of the guide: keep it once
  const seenRot = new Set<string>();
  raw.rotations = raw.rotations.filter((r) => {
    const k = r.title + "|" + r.steps.map((s) => s.n + s.name).join(",");
    return !seenRot.has(k) && !!seenRot.add(k);
  });
  const rotations: Rotation[] = raw.rotations.map((r) => ({
    title: tr(r.title), titleEn: r.title, fromLevel: levelOfRotation(r),
    steps: r.steps.map((s) => ({ n: s.n, name: s.name, phase: s.phase, branch: s.branch ? tr(s.branch) : undefined, branchEn: s.branch, note: tr(s.note), noteEn: s.note, tips: s.tips.map(tr), tipsEn: s.tips })),
  }));
  const rotIntros: RotIntro[] = raw.intros.map((i) => ({ fromLevel: i.fromLevel, title: tr(i.title), titleEn: i.title, text: i.text.map(tr), textEn: i.text }));

  const first = data.profiles[0];
  return {
    rotations,
    rotIntros,
    rotEnglish,
    partial: wikiFailures.n > failsBefore || undefined,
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
  const complete = (p: ClassPlan) =>
    !!p.rotations && !p.partial && p.stages?.[0]?.items?.[0]?.implicit !== undefined && !p.rotEnglish && p.stages.every((s) => !s.passives?.length || s.attrs) &&
    (!p.rotations.length || p.rotations[0].title !== p.rotations[0].titleEn);
  if (cached && !force && complete(cached) && Date.now() - cached.fetched < 24 * 3600_000) return cached;
  try {
    const plan = await buildPlan(classId);
    // the wiki was busy: a complete older plan is better than a new one with holes
    if (plan.partial && cached && !cached.partial && cached.stages?.[0]?.items?.[0]?.implicit !== undefined) return cached;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(plan));
    return plan;
  } catch (e) {
    if (cached) return cached;
    throw e;
  }
}
