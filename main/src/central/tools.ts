import readline from "node:readline";
// Central PoE2 tools that need Node or the network: game log, loot filter,
// prices, build import. Everything here only reads public data or the game's
// own log file; nothing touches the game process.
import { classPlan } from "./plans";
import { passiveTree } from "./tree";
import { gemInfo } from "./gems";
import { accountCharacter, accountCharacters, accountLogin, accountLogout, accountStatus } from "./account";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { EventEmitter } from "node:events";
import { app, clipboard, dialog, ipcMain, net, type BrowserWindow } from "electron";
import { jsonStore } from "./settings";

const UA = { "User-Agent": "central-poe2" };

async function getJson<T>(url: string): Promise<T> {
  const res = await net.fetch(url, { headers: { ...UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}
async function getText(url: string): Promise<string> {
  const res = await net.fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const store = jsonStore<{
  logPath?: string;
  chars?: Record<string, GameChar>;
  filter?: { file: string; tag: string; installedAt: number; auto: boolean };
}>("central-tools.json", {});

/* ================================================================ game log */

export interface GameState {
  logPath?: string;
  found: boolean;
  zone?: string;
  areaLevel?: number;
  charName?: string;
  charClass?: string;
  charLevel?: number;
  updatedAt?: number;
  /** every character seen leveling in the log, most recent first */
  characters?: GameChar[];
}
export interface GameChar { name: string; cls: string; level: number; at: number }

function steamLibraries(): string[] {
  const roots = ["C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"];
  const out = new Set<string>();
  for (const r of roots) {
    out.add(r);
    try {
      const vdf = fs.readFileSync(path.join(r, "steamapps", "libraryfolders.vdf"), "utf8");
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) out.add(m[1].replace(/\\\\/g, "\\"));
    } catch {
      /* no steam here */
    }
  }
  return [...out];
}

function findClientLog(): string | undefined {
  const saved = store.read().logPath;
  if (saved && fs.existsSync(saved)) return saved;
  const candidates = [
    ...steamLibraries().map((l) => path.join(l, "steamapps", "common", "Path of Exile 2", "logs", "Client.txt")),
    "C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt",
    "C:\\Program Files\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt",
  ];
  return candidates.find((c) => fs.existsSync(c));
}

export class GameLog extends EventEmitter {
  state: GameState = { found: false };
  private file?: string;
  private pos = 0;
  private timer?: NodeJS.Timeout;

  start() {
    this.attach(findClientLog());
    // the log only appears after the game runs once: look again from time to time
    this.timer = setInterval(() => this.tick(), 1000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  private searchCountdown = 0;
  private tick() {
    if (!this.file) {
      if (--this.searchCountdown > 0) return;
      this.searchCountdown = 30;
      const f = findClientLog();
      if (f) this.attach(f);
      return;
    }
    let st: fs.Stats;
    try {
      st = fs.statSync(this.file);
    } catch {
      return;
    }
    // log cleared or made again by the game: read it from the start
    if (st.size < this.pos || (this.birth && st.birthtimeMs !== this.birth)) this.pos = 0;
    this.birth = st.birthtimeMs;
    if (st.size === this.pos) return;
    try {
      this.pos = this.readRange(this.pos, st.size);
    } catch {
      this.pos = st.size; // never get stuck on a bad piece of the log
    }
  }
  private birth = 0;

  private chars: Record<string, GameChar> = { ...(store.read().chars ?? {}) };
  private charsDirty = false;
  private noteChar(name: string, cls: string, level: number, at: number) {
    const old = this.chars[name];
    if (old && old.at > at) return;
    this.chars[name] = { name, cls, level, at };
    this.charsDirty = true;
    this.state.characters = Object.values(this.chars).sort((a, b) => b.at - a.at);
  }
  private saveChars() {
    if (!this.charsDirty) return;
    this.charsDirty = false;
    store.update({ chars: this.chars });
  }

  /** Finds every character in the whole log (only level-up lines), without blocking. */
  private scanAll(file: string) {
    const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
    rl.on("line", (line) => {
      if (line.includes(" is now level ")) this.parse(line);
    });
    rl.on("close", () => {
      this.saveChars();
      this.emit("change", this.state);
    });
    rl.on("error", () => undefined);
  }

  attach(file: string | undefined) {
    this.file = file;
    this.state = { found: !!file, logPath: file, characters: Object.values(this.chars).sort((a, b) => b.at - a.at) };
    if (file) {
      try {
        const size = fs.statSync(file).size;
        // the last part of the log is enough to know where the player is now
        this.pos = this.readRange(Math.max(0, size - 512 * 1024), size);
        this.birth = fs.statSync(file).birthtimeMs;
        this.scanAll(file);
      } catch {
        this.state.found = false;
      }
    }
    this.emit("change", this.state);
  }

  /** Reads whole lines only; returns where the next read starts (a half-written last line waits). */
  private readRange(from: number, to: number): number {
    const fd = fs.openSync(this.file!, "r");
    try {
      const buf = Buffer.alloc(to - from);
      fs.readSync(fd, buf, 0, buf.length, from);
      const end = buf.lastIndexOf(10);
      if (end < 0) return from;
      let changed = false;
      for (const line of buf.subarray(0, end).toString("utf8").split(/\r?\n/)) {
        try {
          changed = this.parse(line) || changed;
        } catch {
          /* skip a strange line */
        }
      }
      if (changed) {
        this.saveChars();
        this.state.updatedAt = Date.now();
        this.emit("change", this.state);
      }
      return from + end + 1;
    } finally {
      fs.closeSync(fd);
    }
  }

  private parse(line: string): boolean {
    let m = line.match(/Generating level (\d+) area "([^"]+)"/);
    if (m) {
      this.state.areaLevel = Number(m[1]);
      return true;
    }
    m = line.match(/\] : You have entered (.+?)\.?\s*$/) ?? line.match(/\[SCENE\] Set Source \[(.+?)\]/);
    if (m && m[1] !== "(null)" && m[1] !== "(unknown)") {
      this.state.zone = m[1];
      return true;
    }
    m = line.match(/^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d).*\] : (\S+) \(([^)]+)\) is now level (\d+)/);
    if (m) {
      const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
      this.noteChar(m[7], m[8], Number(m[9]), at);
      const latest = this.state.characters?.[0];
      // older lines (from the full scan) only fill the character list
      if (this.chars[m[7]]?.at !== at || (latest && latest.name !== m[7])) return true;
      m = [m[0], m[7], m[8], m[9]] as unknown as RegExpMatchArray;
      this.state.charName = m[1];
      this.state.charClass = m[2];
      this.state.charLevel = Number(m[3]);
      return true;
    }
    return false;
  }
}

/* ================================================================ loot filter */

const FILTER_REPO = "NeverSinkDev/NeverSink-Filter-for-PoE2";
export const FILTER_LEVELS = [
  { file: "NeverSink's filter 2 - 0-SOFT.filter", name: "Suave", hint: "Mostra quase tudo. Bom nas primeiras horas." },
  { file: "NeverSink's filter 2 - 1-REGULAR.filter", name: "Normal", hint: "Recomendado para quem está começando." },
  { file: "NeverSink's filter 2 - 2-SEMI-STRICT.filter", name: "Semi-rígido", hint: "Esconde mais lixo. Bom no fim dos atos." },
  { file: "NeverSink's filter 2 - 3-STRICT.filter", name: "Rígido", hint: "Para o endgame (mapas)." },
  { file: "NeverSink's filter 2 - 4-VERY-STRICT.filter", name: "Muito rígido", hint: "Endgame avançado: só o que vale dinheiro." },
];

const filterDir = () => path.join(app.getPath("documents"), "My Games", "Path of Exile 2");

async function latestFilterTag(): Promise<string> {
  const r = await getJson<{ tag_name: string }>(`https://api.github.com/repos/${FILTER_REPO}/releases/latest`);
  return r.tag_name;
}

async function installFilter(file: string, auto: boolean) {
  if (!FILTER_LEVELS.some((l) => l.file === file)) throw new Error("filtro desconhecido");
  const [text, tag] = await Promise.all([
    getText(`https://raw.githubusercontent.com/${FILTER_REPO}/main/${encodeURIComponent(file)}`),
    latestFilterTag().catch(() => "?"),
  ]);
  if (!/^\s*(#|Show|Hide)/m.test(text)) throw new Error("o arquivo baixado não parece um filtro");
  fs.mkdirSync(filterDir(), { recursive: true });
  fs.writeFileSync(path.join(filterDir(), file), text, "utf8");
  store.update({ filter: { file, tag, installedAt: Date.now(), auto } });
}

function filterStatus() {
  const f = store.read().filter;
  const dir = filterDir();
  return {
    dir,
    gameFolderFound: fs.existsSync(dir),
    levels: FILTER_LEVELS,
    installed: f && fs.existsSync(path.join(dir, f.file)) ? f : undefined,
  };
}

async function autoUpdateFilter(onUpdated: (tag: string) => void) {
  const f = store.read().filter;
  if (!f?.auto) return;
  try {
    const tag = await latestFilterTag();
    if (tag !== f.tag) {
      await installFilter(f.file, true);
      onUpdated(tag);
    }
  } catch {
    /* offline: try again later */
  }
}

/* ================================================================ prices */

interface NinjaOverview {
  core?: { items?: NinjaItem[]; rates?: Record<string, number>; primary?: string; secondary?: string };
  items?: NinjaItem[];
  lines?: Record<string, unknown>[];
}
interface NinjaItem {
  id: string;
  name?: string;
  image?: string;
}

async function economy(league?: string) {
  const leagues = await getJson<{ id: string; name: string }[]>("https://poe.ninja/poe2/api/economy/leagues");
  const lg = league && leagues.some((l) => l.id === league) ? league : leagues[0]?.id;
  if (!lg) return { leagues, league: lg, rows: [] };
  const data = await getJson<NinjaOverview>(
    `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(lg)}&type=Currency`,
  );
  const items = [...(data.core?.items ?? []), ...(data.items ?? [])];
  const icon = (u?: string) => (!u ? undefined : u.startsWith("http") ? u : `https://web.poecdn.com${u.startsWith("/") ? "" : "/"}${u}`);
  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : undefined);
  const rows = (data.lines ?? [])
    .map((l) => {
      const id = String(l.id ?? l.itemId ?? "");
      const it = items.find((i) => i.id === id);
      const spark = (l.sparkline ?? l.sparkLine) as { totalChange?: number } | undefined;
      return {
        id,
        name: it?.name ?? String(l.name ?? id),
        icon: icon(it?.image ?? (l.icon as string | undefined)),
        value: num(l.primaryValue) ?? num(l.chaosValue) ?? num(l.value),
        change: num(spark?.totalChange),
      };
    })
    .filter((r) => r.value !== undefined)
    .sort((a, b) => b.value! - a.value!);
  return { leagues, league: lg, primary: data.core?.primary ?? "chaos", rows };
}

/* ================================================================ build import */

const unxml = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");

interface GemGroup { label: string; gems: { name: string; level?: string }[] }
interface BuildItem { slot: string; rarity: string; name: string; base: string; levelReq?: number; mods: string[] }
interface Stage { title: string; minLevel?: number; guessed?: boolean; groups: GemGroup[]; items: BuildItem[]; passives?: number[] }

const ACT_LEVEL: Record<string, number> = { "1": 1, "2": 15, "3": 28, "4": 40, "5": 50, "6": 55 };

/** Level a stage starts at, read from titles like "Level 12-30", "Lvl 40", "Act 2", "Early", "Endgame". */
function stageLevel(title: string): number | undefined {
  const t = title.toLowerCase();
  let m = t.match(/(?:lv?l|level|n[ií]vel)\.?\s*(\d{1,3})/) ?? t.match(/^\s*(\d{1,3})\s*(?:-|–|\+|a\s)/) ?? t.match(/\b(\d{1,3})\s*(?:-|–)\s*\d{1,3}\b/);
  if (m) return Math.min(100, +m[1]);
  if ((m = t.match(/\b(?:act|ato)\s*(\d)/))) return ACT_LEVEL[m[1]];
  if (/interlude|interl[uú]dio/.test(t)) return 50;
  if (/end\s*game|mapping|maps?\b|atlas|final/.test(t)) return 65;
  if (/early|start|in[ií]cio|campaign|campanha|leveling/.test(t)) return 1;
  if (/mid|meio/.test(t)) return 30;
  return undefined;
}

const SLOT_ORDER = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt", "Flask 1", "Flask 2", "Charm 1", "Charm 2", "Charm 3"];

function parseItem(raw: string, slot: string): BuildItem | undefined {
  const lines = unxml(raw.replace(/<[^>]+>/g, "")).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rar = (lines[0] ?? "").match(/^Rarity:\s*(\w+)/i);
  if (!rar) return undefined;
  const rarity = rar[1].toUpperCase();
  const two = rarity === "UNIQUE" || rarity === "RARE" || rarity === "RELIC";
  const name = lines[1] ?? "?";
  const base = two ? lines[2] ?? name : name;
  let levelReq: number | undefined;
  const mods: string[] = [];
  let inMods = false;
  for (const l of lines.slice(two ? 3 : 2)) {
    const lr = l.match(/^(?:LevelReq|Requires Level|Level Requirement):?\s*(\d+)/i) ?? l.match(/^Requires:?\s*Level\s*(\d+)/i);
    if (lr) { levelReq = +lr[1]; continue; }
    if (/^Implicits:/i.test(l)) { inMods = true; continue; }
    if (!inMods || /^[\w ]+:\s/.test(l) && !/^\+|^\d/.test(l)) continue;
    const mod = l.replace(/\{[^}]*\}/g, "").trim();
    if (mod) mods.push(mod);
  }
  return { slot, rarity, name, base, levelReq, mods: mods.slice(0, 8) };
}

function decodePob(code: string) {
  const clean = code.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const xml = zlib.inflateSync(Buffer.from(clean, "base64")).toString("utf8");
  const attr = (tag: string, name: string) => {
    const v = (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) ?? [])[1];
    return v === undefined ? undefined : unxml(v);
  };
  const buildTag = (xml.match(/<Build\b[^>]*>/) ?? [""])[0];

  const readGroups = (body: string) => {
    const groups: GemGroup[] = [];
    for (const m of body.matchAll(/<Skill\b([^>]*)>([\s\S]*?)<\/Skill>/g)) {
      if (attr(m[1], "enabled") === "false") continue;
      const gems = [...m[2].matchAll(/<Gem\b([^>]*?)\/?>/g)]
        .filter((g) => attr(g[1], "enabled") !== "false")
        .map((g) => ({ name: attr(g[1], "nameSpec") || attr(g[1], "skillId") || "?", level: attr(g[1], "level") }));
      if (gems.length) groups.push({ label: attr(m[1], "label") ?? "", gems });
    }
    return groups;
  };

  // skill sets (old builds have <Skill> straight under <Skills>)
  const skillSets = [...xml.matchAll(/<SkillSet\b([^>]*)>([\s\S]*?)<\/SkillSet>/g)].map((m) => ({ title: attr(m[1], "title") ?? "", groups: readGroups(m[2]) }));
  if (!skillSets.length) skillSets.push({ title: "", groups: readGroups(xml) });

  // items and item sets
  const items = new Map<string, string>();
  for (const m of xml.matchAll(/<Item\b([^>]*)>([\s\S]*?)<\/Item>/g)) items.set(attr(m[1], "id") ?? "", m[2]);
  const readSlots = (body: string) => {
    const out: BuildItem[] = [];
    for (const s of body.matchAll(/<Slot\b([^>]*?)\/?>/g)) {
      const slot = attr(s[1], "name") ?? "";
      const id = attr(s[1], "itemId") ?? "0";
      if (id === "0" || !SLOT_ORDER.includes(slot)) continue;
      const raw = items.get(id);
      const it = raw && parseItem(raw, slot);
      if (it) out.push(it);
    }
    return out.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  };
  const itemSets = [...xml.matchAll(/<ItemSet\b([^>]*)>([\s\S]*?)<\/ItemSet>/g)].map((m) => ({ title: attr(m[1], "title") ?? "", items: readSlots(m[2]) }));
  if (!itemSets.length) itemSets.push({ title: "", items: readSlots(xml) });
  const specTags = [...xml.matchAll(/<Spec\b([^>]*)>/g)].map((m) => m[1]);
  const specs = specTags.map((s) => attr(s, "title") ?? "");
  const specNodes = specTags.map((s) => (attr(s, "nodes") ?? "").split(",").map(Number).filter((n) => n > 0));

  const n = Math.max(skillSets.length, itemSets.length);
  const stages: Stage[] = [];
  for (let i = 0; i < n; i++) {
    const sk = skillSets[Math.min(i, skillSets.length - 1)];
    const it = itemSets[Math.min(i, itemSets.length - 1)];
    const title = (skillSets[i]?.title || itemSets[i]?.title || specs[i] || "").trim();
    const passives = specNodes.length ? specNodes[Math.min(i, specNodes.length - 1)] : undefined;
    stages.push({ title: title || (n > 1 ? `Etapa ${i + 1}` : "Build"), minLevel: stageLevel(title), groups: sk.groups, items: it.items, passives });
  }
  // stages without a level in the title: spread them between their neighbours
  const top = Math.max(+(attr(buildTag, "level") ?? 0) || 70, 2);
  stages.forEach((s, i) => {
    if (s.minLevel !== undefined) return;
    const prev = [...stages.slice(0, i)].reverse().find((x) => x.minLevel !== undefined)?.minLevel ?? 1;
    const nextIdx = stages.findIndex((x, j) => j > i && x.minLevel !== undefined);
    const next = nextIdx >= 0 ? stages[nextIdx].minLevel! : top;
    const gaps = (nextIdx >= 0 ? nextIdx : stages.length) - i + 1;
    s.minLevel = i === 0 ? 1 : Math.round(prev + (next - prev) / gaps);
    s.guessed = true;
  });

  const activeSkill = +(xml.match(/<Skills\b[^>]*\bactiveSkillSet="(\d+)"/)?.[1] ?? 1);
  return {
    className: attr(buildTag, "className"),
    ascendancy: attr(buildTag, "ascendClassName"),
    level: attr(buildTag, "level"),
    groups: (skillSets[activeSkill - 1] ?? skillSets[0]).groups,
    stages,
  };
}
async function importBuild(input: string) {
  const s = input.trim();
  let code = s;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/pobb\.in\/([\w-]+)/))) code = await getText(`https://pobb.in/${m[1]}/raw`);
  else if ((m = s.match(/pastebin\.com\/(?:raw\/)?(\w+)/))) code = await getText(`https://pastebin.com/raw/${m[1]}`);
  else if (/^https?:\/\//.test(s)) throw new Error("link não suportado: use um link do pobb.in, do pastebin ou o código do Path of Building");
  try {
    return decodePob(code);
  } catch {
    throw new Error("não consegui ler esse código de build");
  }
}

/* ================================================================ wiring */

export class CentralTools {
  readonly gameLog = new GameLog();
  private win?: () => BrowserWindow | undefined;
  onFilterUpdated?: (tag: string) => void;

  constructor() {
    const handle = (ch: string, fn: (...a: never[]) => unknown) =>
      ipcMain.handle(ch, async (_e, ...args) => {
        try {
          return { ok: true, data: await (fn as (...a: unknown[]) => unknown)(...args) };
        } catch (e) {
          return { ok: false, error: (e as Error).message };
        }
      });

    handle("central:clipboard", () => clipboard.readText());
    handle("central:game-state", () => this.gameLog.state);
    handle("central:game-choose-log", async () => {
      const r = await dialog.showOpenDialog(this.win?.()!, {
        title: "Onde está o Client.txt do Path of Exile 2? (pasta do jogo → logs)",
        filters: [{ name: "Client.txt", extensions: ["txt"] }],
        properties: ["openFile"],
      });
      if (r.canceled || !r.filePaths[0]) return this.gameLog.state;
      store.update({ logPath: r.filePaths[0] });
      this.gameLog.attach(r.filePaths[0]);
      return this.gameLog.state;
    });
    handle("central:filter-status", () => filterStatus());
    handle("central:filter-install", async (file: string, auto: boolean) => {
      await installFilter(file, auto);
      return filterStatus();
    });
    handle("central:filter-auto", (auto: boolean) => {
      const f = store.read().filter;
      if (f) store.update({ filter: { ...f, auto } });
      return filterStatus();
    });
    handle("central:economy", (league?: string) => economy(league));
    handle("central:gems", (names: string[]) => gemInfo(Array.isArray(names) ? names.slice(0, 200).map(String) : []));
    handle("central:build-import", (text: string) => importBuild(text));
    handle("central:class-plan", (classId: string, force?: boolean) => classPlan(classId, !!force));
    handle("central:tree", () => passiveTree());
    handle("central:account", () => accountStatus());
    handle("central:account-login", () => accountLogin(this.win?.()));
    handle("central:account-logout", () => accountLogout());
    handle("central:account-chars", () => accountCharacters());
    handle("central:account-char", (name: string) => accountCharacter(String(name)));
  }

  attach(getWin: () => BrowserWindow | undefined) {
    this.win = getWin;
    this.gameLog.on("change", (s: GameState) => {
      const w = getWin();
      if (w && !w.isDestroyed()) w.webContents.send("central:game", s);
    });
  }

  start() {
    this.gameLog.start();
    const check = () => autoUpdateFilter((tag) => this.onFilterUpdated?.(tag));
    setTimeout(check, 20_000);
    setInterval(check, 6 * 60 * 60 * 1000);
  }
}
