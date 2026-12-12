import { app } from "electron";
import fs from "fs";
import path from "path";

/**
 * The PoE2 passive tree, drawn by the Central itself (no website).
 * Data: Path of Building's tree.lua for the current game version. It is
 * downloaded once, turned into a small JSON with node positions and cached.
 */

const TREE_VERSION = "1_0";
const TREE_DIR = `https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/TreeData/${TREE_VERSION}/`;
const TREE_URL = TREE_DIR + "tree.lua";

/** [id, x, y, kind, name, stats, ascendancy, icon] — kind: s start, k keystone, n notable, j jewel, a attribute, o normal */
export type TreeNode = [number, number, number, string, string, string[], string | null, number];
/** straight [a, b] or arc [a, b, cx, cy, r, ccw] */
export type TreeEdge = [number, number] | [number, number, number, number, number, number];
export type Sprite = [number, number, number, number];
export interface TreeArt {
  base: string;
  icons: Sprite[]; // skills.webp, by node icon index
  frames: Record<string, Sprite>; // frame.webp
  center: Sprite; // group-background.webp BGTree (half size 2000)
  tile: Sprite; // background.webp
  classes: Record<string, { file: string; sprite: Sprite; x: number; y: number; half: number }>;
}
export interface PassiveTree {
  version: string;
  nodes: TreeNode[];
  edges: TreeEdge[];
  starts: Record<string, number>;
  /** node id -> class -> [name, stats, icon, the class's own node id] (Shadow and Monk share a start, etc.) */
  variants: Record<number, Record<string, [string, string[], number, number]>>;
  bounds: [number, number, number, number];
  art: TreeArt;
}
/* small Lua table reader (only what tree.lua uses: tables, strings, numbers, booleans) */
function parseLua(s: string): unknown {
  let i = s.indexOf("{");
  const ws = () => {
    for (;;) {
      while (/\s/.test(s[i])) i++;
      if (s[i] === "-" && s[i + 1] === "-") while (i < s.length && s[i] !== "\n") i++;
      else break;
    }
  };
  const val = (): unknown => {
    ws();
    const c = s[i];
    if (c === "{") return tbl();
    if (c === '"' || c === "'") {
      i++;
      let o = "";
      while (s[i] !== c) {
        if (s[i] === "\\") {
          i++;
          const e = s[i];
          o += e === "n" ? "\n" : e === "t" ? "\t" : e;
        } else o += s[i];
        i++;
      }
      i++;
      return o;
    }
    const m = /^(-?[0-9.eE+x-]+|true|false|nil)/.exec(s.slice(i, i + 40));
    if (!m) throw new Error(`tree.lua: unexpected "${s.slice(i, i + 20)}"`);
    i += m[0].length;
    return m[0] === "true" ? true : m[0] === "false" ? false : m[0] === "nil" ? null : Number(m[0]);
  };
  const tbl = (): unknown => {
    i++;
    const arr: unknown[] = [];
    const obj: Record<string, unknown> = {};
    let keyed = false;
    for (;;) {
      ws();
      if (s[i] === "}") {
        i++;
        break;
      }
      let k: string | undefined;
      if (s[i] === "[") {
        i++;
        k = String(val());
        ws();
        i++; // ]
        ws();
        i++; // =
        keyed = true;
      } else {
        const m = /^[A-Za-z_]\w*\s*=(?!=)/.exec(s.slice(i, i + 80));
        if (m) {
          k = m[0].replace(/\s*=$/, "");
          i += m[0].length;
          keyed = true;
        }
      }
      const v = val();
      if (k === undefined) arr.push(v);
      else obj[k] = v;
      ws();
      if (s[i] === "," || s[i] === ";") i++;
    }
    if (!keyed) return arr;
    arr.forEach((v, j) => (obj[j + 1] = v));
    return obj;
  };
  return val();
}

type LuaList<T> = Record<string, T>;
interface LuaNode {
  group?: number; orbit?: number; orbitIndex?: number; name?: string; stats?: LuaList<string>;
  connections?: LuaList<{ id: number; orbit?: number }>; ascendancyName?: string; classesStart?: LuaList<string>; icon?: string;
  isNotable?: boolean; isKeystone?: boolean; isJewelSocket?: boolean; isAttribute?: boolean; isOnlyImage?: boolean;
  isMultipleChoiceOption?: boolean;
  /** nodes near a start shared by two classes: what each class gets there instead */
  options?: Record<string, { id?: number; name?: string; icon?: string; stats?: LuaList<string> }>;
}
type LuaSprite = { x: number; y: number; w: number; h: number };
type LuaBg = { image: string; x: number; y: number; width: number };
interface LuaTree {
  spriteCoords: Record<string, Record<string, LuaSprite>>;
  classes: LuaList<{ name: string; background?: LuaBg; ascendancies?: LuaList<{ id: string; name: string; background?: LuaBg }> }>;
  nodes: LuaList<LuaNode>;
  groups: LuaList<{ x: number; y: number }>;
  constants: { orbitRadii: LuaList<number>; orbitAnglesByOrbit: LuaList<LuaList<number>> };
  min_x: number; max_x: number; min_y: number; max_y: number;
}

function compact(t: LuaTree): PassiveTree {
  const sp = (s?: LuaSprite): Sprite => (s ? [s.x, s.y, s.w, s.h] : [0, 0, 0, 0]);
  const skills = t.spriteCoords["skills.webp"] ?? {};
  const iconIdx = new Map<string, number>();
  const icons: Sprite[] = [];
  const iconOf = (name?: string) => {
    if (!name || !skills[name]) return -1;
    if (!iconIdx.has(name)) {
      iconIdx.set(name, icons.length);
      icons.push(sp(skills[name]));
    }
    return iconIdx.get(name)!;
  };

  const nodes: TreeNode[] = [];
  const pos = new Map<number, [number, number]>();
  const starts: Record<string, number> = {};
  const variants: PassiveTree["variants"] = {};
  for (const [key, n] of Object.entries(t.nodes)) {
    const id = +key;
    if (!n || n.group === undefined || n.isOnlyImage || n.isMultipleChoiceOption) continue;
    const g = t.groups[String(n.group)];
    if (!g) continue;
    const orbit = n.orbit ?? 0;
    const r = t.constants.orbitRadii[String(orbit + 1)] ?? 0;
    const angle = t.constants.orbitAnglesByOrbit[String(orbit + 1)]?.[String((n.orbitIndex ?? 0) + 1)] ?? 0;
    const x = Math.round(g.x + r * Math.sin(angle));
    const y = Math.round(g.y - r * Math.cos(angle));
    pos.set(id, [x, y]);
    const kind = n.classesStart ? "s" : n.isKeystone ? "k" : n.isNotable ? "n" : n.isJewelSocket ? "j" : n.isAttribute ? "a" : "o";
    if (n.classesStart) for (const c of Object.values(n.classesStart)) starts[c] = id;
    nodes.push([id, x, y, kind, n.name ?? "", Object.values(n.stats ?? {}), n.ascendancyName ?? null, iconOf(n.icon)]);
    for (const [cls, o] of Object.entries(n.options ?? {})) {
      (variants[id] ??= {})[cls] = [o.name ?? n.name ?? "", Object.values(o.stats ?? n.stats ?? {}), iconOf(o.icon ?? n.icon), o.id ?? 0];
    }
  }

  const radii = t.constants.orbitRadii;
  const edges: TreeEdge[] = [];
  const seen = new Set<string>();
  for (const [key, n] of Object.entries(t.nodes)) {
    const a = +key;
    const p1 = pos.get(a);
    if (!p1) continue;
    for (const c of Object.values(n?.connections ?? {})) {
      const b = c.id;
      const p2 = pos.get(b);
      if (!p2 || a === b) continue;
      if (!!n.ascendancyName !== !!t.nodes[String(b)]?.ascendancyName) continue;
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const m = t.nodes[String(b)];
      let center: [number, number, number] | undefined;
      if (c.orbit && radii[String(Math.abs(c.orbit) + 1)]) {
        // curved line with the radius of that orbit (same maths as Path of Building)
        const r = radii[String(Math.abs(c.orbit) + 1)];
        const dx = p2[0] - p1[0];
        const dy = p2[1] - p1[1];
        const dist = Math.hypot(dx, dy);
        if (dist < r * 2 && dist > 0) {
          const perp = Math.sqrt(r * r - (dist * dist) / 4) * (c.orbit > 0 ? 1 : -1);
          center = [p1[0] + dx / 2 + perp * (dy / dist), p1[1] + dy / 2 - perp * (dx / dist), r];
        }
      } else if (m && m.group === n.group && (m.orbit ?? 0) === (n.orbit ?? 0) && (n.orbit ?? 0) > 0) {
        const g = t.groups[String(n.group)];
        center = [g.x, g.y, radii[String((n.orbit ?? 0) + 1)]];
      }
      if (!center) {
        edges.push([a, b]);
        continue;
      }
      const [cx, cy, r] = center;
      let a1 = Math.atan2(p1[1] - cy, p1[0] - cx);
      const a2 = Math.atan2(p2[1] - cy, p2[0] - cx);
      let sweep = a2 - a1;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      a1 = 0;
      edges.push([a, b, Math.round(cx), Math.round(cy), Math.round(r), sweep < 0 ? 1 : 0]);
    }
  }

  const classes: TreeArt["classes"] = {};
  const bgSprite = (img: string) => {
    const [file, key] = img.split(":");
    const sheet = `background-${file.replace(/^class/, "").toLowerCase()}.webp`;
    return { file: sheet, sprite: sp(t.spriteCoords[sheet]?.[img] ?? t.spriteCoords[sheet]?.[`${file}:${key}`]) };
  };
  for (const c of Object.values(t.classes ?? {})) {
    if (c.background) classes[c.name] = { ...bgSprite(c.background.image), x: c.background.x, y: c.background.y, half: c.background.width };
    for (const asc of Object.values(c.ascendancies ?? {}))
      if (asc.background) classes[asc.name] = { ...bgSprite(asc.background.image), x: asc.background.x, y: asc.background.y, half: asc.background.width };
  }
  const frames: Record<string, Sprite> = {};
  for (const [k, v] of Object.entries(t.spriteCoords["frame.webp"] ?? {})) frames[k] = sp(v);

  return {
    version: TREE_VERSION,
    nodes,
    edges,
    starts,
    variants,
    bounds: [t.min_x, t.min_y, t.max_x, t.max_y],
    art: {
      base: TREE_DIR,
      icons,
      frames,
      center: sp(t.spriteCoords["group-background.webp"]?.BGTree),
      tile: sp(t.spriteCoords["background.webp"]?.Background2),
      classes,
    },
  };
}
let memo: PassiveTree | undefined;

export async function passiveTree(): Promise<PassiveTree> {
  if (memo) return memo;
  const file = path.join(app.getPath("userData"), `passive-tree-${TREE_VERSION}-v3.json`);
  try {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < 7 * 24 * 3600_000) return (memo = JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    /* not cached yet */
  }
  try {
    const r = await fetch(TREE_URL);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const tree = compact(parseLua(await r.text()) as LuaTree);
    fs.writeFileSync(file, JSON.stringify(tree));
    return (memo = tree);
  } catch (e) {
    if (fs.existsSync(file)) return (memo = JSON.parse(fs.readFileSync(file, "utf8")));
    throw e;
  }
}
