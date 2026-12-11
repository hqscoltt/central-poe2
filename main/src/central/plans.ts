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
}
export interface PlanStage { title: string; minLevel?: number; guessed?: boolean; groups: { label: string; gems: PlanGem[] }[]; items: PlanItem[]; passives?: number[] }
export interface ClassPlan {
  className?: string; ascendancy?: string; level?: string;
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
export async function translate(texts: string[], strict = false): Promise<string[]> {
  if (!texts.length) return texts;
  const SEP = "\n⁂\n";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await net.fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=pt&dt=t", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "central-poe2" },
        body: "q=" + encodeURIComponent(texts.join(SEP)),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as [[string, string][]];
      const out = j[0].map((p) => p[0]).join("").split(/\s*⁂\s*/);
      if (out.length === texts.length) return out.map((s) => s.trim());
      if (texts.length > 1) {
        // the separator got lost: translate one by one
        const one: string[] = [];
        for (const x of texts) one.push((await translate([x], strict))[0]);
        return one;
      }
      throw new Error("tradução incompleta");
    } catch (e) {
      if (attempt === 2) {
        if (strict) throw e;
        return texts;
      }
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  return texts;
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
  return { url, title, data: JSON.parse(p.data) as { profiles: MxProfile[]; items: Record<string, MxItem> } };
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

  const first = data.profiles[0];
  return {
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
  if (cached && !force && Date.now() - cached.fetched < 24 * 3600_000) return cached;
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
