import { app } from "electron";
import fs from "fs";
import path from "path";

/**
 * The PoE2 passive tree, drawn by the Central itself (no website).
 * Data: Path of Building's tree.lua for the current game version. It is
 * downloaded once, turned into a small JSON with node positions and cached.
 */

const TREE_VERSION = "1_0";
const TREE_URL = `https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/TreeData/${TREE_VERSION}/tree.lua`;

/** [id, x, y, kind, name, stats, ascendancy] — kind: s start, k keystone, n notable, j jewel, a attribute, o normal */
export type TreeNode = [number, number, number, string, string, string[], string?];
export interface PassiveTree {
  version: string;
  nodes: TreeNode[];
  edges: [number, number][];
  starts: Record<string, number>;
  bounds: [number, number, number, number];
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
  connections?: LuaList<{ id: number }>; ascendancyName?: string; classesStart?: LuaList<string>;
  isNotable?: boolean; isKeystone?: boolean; isJewelSocket?: boolean; isAttribute?: boolean; isOnlyImage?: boolean;
  isMultipleChoiceOption?: boolean;
}
interface LuaTree {
  nodes: LuaList<LuaNode>;
  groups: LuaList<{ x: number; y: number }>;
  constants: { orbitRadii: LuaList<number>; orbitAnglesByOrbit: LuaList<LuaList<number>> };
  min_x: number; max_x: number; min_y: number; max_y: number;
}

function compact(t: LuaTree): PassiveTree {
  const nodes: TreeNode[] = [];
  const pos = new Map<number, [number, number]>();
  const starts: Record<string, number> = {};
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
    nodes.push([id, x, y, kind, n.name ?? "", Object.values(n.stats ?? {}), n.ascendancyName]);
  }
  const edges: [number, number][] = [];
  const seen = new Set<string>();
  for (const [key, n] of Object.entries(t.nodes)) {
    const a = +key;
    if (!pos.has(a)) continue;
    for (const c of Object.values(n?.connections ?? {})) {
      const b = c.id;
      if (!pos.has(b) || a === b) continue;
      // no lines from the class starts into the ascendancy area
      if (!!n.ascendancyName !== !!t.nodes[String(b)]?.ascendancyName) continue;
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push([a, b]);
    }
  }
  return { version: TREE_VERSION, nodes, edges, starts, bounds: [t.min_x, t.min_y, t.max_x, t.max_y] };
}

let memo: PassiveTree | undefined;

export async function passiveTree(): Promise<PassiveTree> {
  if (memo) return memo;
  const file = path.join(app.getPath("userData"), `passive-tree-${TREE_VERSION}.json`);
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
