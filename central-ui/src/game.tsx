import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ChevronDown, Crosshair, Gem, Info, MapPinned, Minus, Network, Plus, Search, ShieldCheck, Sparkles, UserRound, X, XCircle, CheckCircle2 } from "lucide-react";
import { CLASSES, classTrailerEmbed, type ClassInfo } from "./data";
import {
  bridge, useStored,
  type AccountChar, type AccountGem, type AccountStatus, type BuildItem, type BuildStage, type GameChar, type GameState, type GemInfo, type ImportedBuild, type PassiveTree, type Rotation, type TreeNode,
} from "./store";

/* ================================================================ shared state */

/** Wiki and Path of Building art goes through the Central's own image cache. */
export const icon = (u?: string) =>
  u && /^https:\/\/((www\.)?poe2wiki\.net\/|raw\.githubusercontent\.com\/PathOfBuildingCommunity\/|cdn\.poe2db\.tw\/image\/)/i.test(u) ? `cimg://i/${encodeURIComponent(u)}` : u;

/** What the game log says right now (area, character, level). */
export function useGame() {
  const [g, setG] = useState<GameState>({ found: false });
  useEffect(() => {
    bridge.gameState().then((r) => r.ok && setG(r.data));
    return bridge.onGame(setG);
  }, []);
  return g;
}

/** Character class from the game log ("Druid", or an ascendancy like "Shaman"). */
export function classFromGame(name?: string): ClassInfo | undefined {
  if (!name) return undefined;
  const n = name.toLowerCase();
  return CLASSES.find((c) => c.name.toLowerCase() === n || c.ascendancies.some((a) => a.name.toLowerCase() === n));
}

/**
 * The character the Central follows: the one playing now, or one the player picked
 * from every character found in the game log.
 */
export function useChar(g: GameState) {
  const [picked, setPicked] = useStored<string | null>("char", null);
  const chars: GameChar[] = g.characters?.length
    ? g.characters
    : g.charName
      ? [{ name: g.charName, cls: g.charClass ?? "", level: g.charLevel ?? 1, at: Date.now() }]
      : [];
  const live = g.charName;
  const name = picked && chars.some((c) => c.name === picked) ? picked : live ?? chars[0]?.name;
  const cur = chars.find((c) => c.name === name);
  const isLive = !!cur && cur.name === live;
  const level = isLive ? g.charLevel ?? cur.level : cur?.level;
  return { chars, cur, level, isLive, pick: (n: string | null) => setPicked(n === live ? null : n), cls: classFromGame(cur?.cls) };
}

/**
 * The build the Central follows. When the player has not imported one, the
 * recommended leveling build for the class is pulled from Maxroll automatically.
 */
export function useBuild(classId: string) {
  const [build, setBuild] = useStored<ImportedBuild | null>("build", null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const refresh = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(undefined);
      const r = await bridge.classPlan(classId, force);
      setLoading(false);
      if (r.ok) setBuild(r.data);
      else setError(r.error);
    },
    [classId, setBuild],
  );
  // auto builds saved before the rotations existed are fetched again
  const stale = !!build?.auto && (build.rotations === undefined || !!build.stages?.[0]?.items?.length && build.stages[0].items[0].implicit === undefined || !!build.rotEnglish || !!build.partial || !!build.stages?.some((s) => s.passives?.length && !s.attrs) || (!!build.rotations[0] && build.rotations[0].title === build.rotations[0].titleEn));
  const needs = !build || (build.auto && build.classId !== classId);
  useEffect(() => {
    if (!stale || needs) return;
    if (!loading) refresh(true);
    // the translator was busy: try again every 10 minutes while the text is still English
    const t = setInterval(() => refresh(true), 10 * 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);
  useEffect(() => {
    if (needs && !loading) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needs, classId]);
  return { build: needs ? null : build, setBuild, loading, error, refresh };
}

/** Stage the character should follow at this level: the last one that already started. */
export function stageIndex(stages: BuildStage[], level: number) {
  let idx = 0;
  stages.forEach((s, i) => {
    if ((s.minLevel ?? 1) <= level) idx = i;
  });
  return idx;
}

/** Passive points a character has around this level (1 per level + quest points, approximate). */
export const pointsAt = (level: number) => Math.max(0, level - 1) + Math.min(24, Math.floor(level / 2.5));

/** Campaign part where an area level is found (approximate). */
export function actOf(level?: number) {
  if (!level || level <= 1) return "desde o começo";
  if (level <= 15) return "Ato 1";
  if (level <= 28) return "Ato 2";
  if (level <= 40) return "Ato 3";
  if (level <= 52) return "Ato 4";
  if (level <= 64) return "Interlúdios";
  return "Mapas (endgame)";
}

export const Modal = ({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) => {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={"modal" + (wide ? " wide" : "")} role="dialog" aria-modal="true">
        <header>
          <span>{title}</span>
          <button className="icon-btn" onClick={onClose} title="Fechar (Esc)"><X size={16} /></button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
};

/** Floating box that follows the mouse (item, gem and tree tooltips). */
function Tip({ x, y, children, className = "" }: { x: number; y: number; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x + 16, top: y + 16 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    setPos({
      left: x + 16 + w > window.innerWidth - 8 ? Math.max(8, x - w - 16) : x + 16,
      top: y + 16 + h > window.innerHeight - 8 ? Math.max(8, window.innerHeight - h - 8) : y + 16,
    });
  }, [x, y]);
  return createPortal(<div ref={ref} className={"tip " + className} style={pos}>{children}</div>, document.body);
}

/* ================================================================ character picker */

export function CharPicker({ g }: { g: GameState }) {
  const c = useChar(g);
  if (!c.chars.length) return <span className="hint">Abra o jogo e suba um nível para eu reconhecer seu personagem.</span>;
  return (
    <label className="char-pick" title="Seus personagens encontrados no registro do jogo">
      <select value={c.cur?.name ?? ""} onChange={(e) => c.pick(e.target.value)}>
        {c.chars.map((ch) => (
          <option key={ch.name} value={ch.name}>
            {ch.name} · {classFromGame(ch.cls)?.namePt ?? ch.cls} nv {ch.name === g.charName ? g.charLevel ?? ch.level : ch.level}
            {ch.name === g.charName ? " (jogando)" : ""}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  );
}

/* ================================================================ trailer */

export function TrailerModal({ cls, onClose }: { cls: ClassInfo; onClose: () => void }) {
  return (
    <Modal title={`Trailer · ${cls.namePt} (${cls.name})`} onClose={onClose}>
      <webview className="video" src={classTrailerEmbed(cls)} partition="persist:central-sites" httpreferrer="https://github.com/hqscoltt/central-poe2" allowpopups={"false" as never} />
    </Modal>
  );
}

/* ================================================================ passive tree */

let treeCache: Promise<PassiveTree> | undefined;
function loadTree() {
  treeCache ??= bridge.passiveTree().then((r) => {
    if (!r.ok || !r.data.art) {
      treeCache = undefined;
      throw new Error(r.ok ? "árvore sem arte" : r.error);
    }
    return r.data;
  });
  return treeCache;
}

const imgCache = new Map<string, HTMLImageElement>();
function sheet(url: string, onLoad: () => void) {
  let im = imgCache.get(url);
  if (!im) {
    im = new Image();
    im.src = icon(url)!;
    imgCache.set(url, im);
  }
  if (!im.complete) im.addEventListener("load", onLoad, { once: true });
  return im;
}

/** half sizes, same as Path of Building: [icon, frame] */
function sizes(n: TreeNode): [number, number] {
  const asc = !!n[6];
  switch (n[3]) {
    case "k": return [82, 120];
    case "n": return asc ? [54, 100] : [54, 80];
    case "j": return [76, 76];
    case "s": return [0, 0];
    default: return asc ? [37, 80] : [37, 54];
  }
}
function frameName(n: TreeNode, st: "alloc" | "path" | "unalloc") {
  const asc = !!n[6];
  const word = st === "alloc" ? "Allocated" : st === "path" ? "CanAllocate" : "Unallocated";
  if (asc && n[3] === "n") return `AscendancyFrameNotable${word}`;
  if (asc) return `AscendancyFrameNormal${word}`;
  if (n[3] === "k") return `KeystoneFrame${word}`;
  if (n[3] === "n") return `NotableFrame${word}`;
  if (n[3] === "j") return `JewelFrame${word}`;
  return st === "alloc" ? "PSSkillFrameActive" : st === "path" ? "PSSkillFrameHighlighted" : "PSSkillFrame";
}

/**
 * The tree with the game's own art (from Path of Building), drawn on a canvas.
 * Drag to move, wheel to zoom. The mouse snaps to the nearest point.
 */
function TreeCanvas({
  tree, cls, ascendancy, path, have, onHover,
}: {
  tree: PassiveTree; cls?: ClassInfo; ascendancy?: string; path: number[]; have: number; onHover: (n: TreeNode | null, x: number, y: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef({ x: 0, y: 0, k: 0.05 });
  const hoverId = useRef<number | null>(null);
  const frame = useRef(0);
  const drawRef = useRef<() => void>(() => undefined);
  const byId = useMemo(() => new Map(tree.nodes.map((n) => [n[0], n])), [tree]);
  const nodes = useMemo(() => tree.nodes.filter((n) => !n[6] || n[6] === ascendancy), [tree, ascendancy]);
  const shown = useMemo(() => new Set(nodes.map((n) => n[0])), [nodes]);
  const done = useMemo(() => new Set(path.slice(0, have)), [path, have]);
  const next = useMemo(() => new Set(path.slice(have, have + 6)), [path, have]);
  const later = useMemo(() => new Set(path.slice(have + 6)), [path, have]);
  const start = cls ? tree.starts[cls.name] : undefined;
  const art = tree.art;

  const schedule = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(() => drawRef.current());
  }, []);

  drawRef.current = () => {
    frame.current = 0;
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const W = el.clientWidth;
    const H = el.clientHeight;
    if (el.width !== Math.round(W * dpr) || el.height !== Math.round(H * dpr)) {
      el.width = Math.round(W * dpr);
      el.height = Math.round(H * dpr);
    }
    const { x, y, k } = view.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0a0806";
    ctx.fillRect(0, 0, W, H);
    const tile = sheet(art.base + "background.webp", schedule);
    if (tile.complete && tile.naturalWidth) {
      const pat = ctx.createPattern(tile, "repeat");
      if (pat) {
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    const vx0 = -x / k;
    const vy0 = -y / k;
    const vx1 = (W - x) / k;
    const vy1 = (H - y) / k;

    // class and ascendancy art
    const paint = (name?: string) => {
      const c = name ? art.classes[name] : undefined;
      if (!c) return;
      const im = sheet(art.base + c.file, schedule);
      if (im.complete && im.naturalWidth) ctx.drawImage(im, c.sprite[0], c.sprite[1], c.sprite[2], c.sprite[3], c.x - c.half, c.y - c.half, c.half * 2, c.half * 2);
    };
    paint(cls?.name);
    const center = sheet(art.base + "group-background.webp", schedule);
    if (center.complete && center.naturalWidth) {
      const [sx, sy, sw, sh] = art.center;
      ctx.drawImage(center, sx, sy, sw, sh, -2000, -2000, 4000, 4000);
    }
    paint(ascendancy);

    // connections
    const line = (e: number[]) => {
      const p = byId.get(e[0])!;
      const q = byId.get(e[1])!;
      ctx.moveTo(p[1], p[2]);
      if (e.length > 2) {
        const a1 = Math.atan2(p[2] - e[3], p[1] - e[2]);
        const a2 = Math.atan2(q[2] - e[3], q[1] - e[2]);
        ctx.arc(e[2], e[3], e[4], a1, a2, !!e[5]);
      } else ctx.lineTo(q[1], q[2]);
    };
    const inView = (p: TreeNode, q: TreeNode) =>
      !(Math.max(p[1], q[1]) < vx0 - 1500 || Math.min(p[1], q[1]) > vx1 + 1500 || Math.max(p[2], q[2]) < vy0 - 1500 || Math.min(p[2], q[2]) > vy1 + 1500);
    const base: number[][] = [];
    const lit: Record<"done" | "next" | "later", number[][]> = { done: [], next: [], later: [] };
    const has = (s: Set<number>, id: number) => s.has(id) || id === start;
    for (const e of tree.edges) {
      if (!shown.has(e[0]) || !shown.has(e[1])) continue;
      const p = byId.get(e[0])!;
      const q = byId.get(e[1])!;
      if (!inView(p, q)) continue;
      const [a, b] = e;
      if (has(done, a) && has(done, b)) lit.done.push(e);
      else if ((has(done, a) || next.has(a)) && (has(done, b) || next.has(b))) lit.next.push(e);
      else if ((has(done, a) || next.has(a) || later.has(a)) && (has(done, b) || next.has(b) || later.has(b)) && (later.has(a) || later.has(b))) lit.later.push(e);
      else base.push(e);
    }
    ctx.lineCap = "round";
    const stroke = (list: number[][], color: string, w: number) => {
      if (!list.length) return;
      ctx.beginPath();
      for (const e of list) line(e);
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    };
    const lw = Math.max(9, 1.4 / k);
    stroke(base, "rgba(92,78,58,.85)", lw);
    stroke(lit.later, "rgba(214,170,92,.85)", lw * 1.6);
    stroke(lit.done, "#e7c37a", lw * 1.8);
    stroke(lit.next, "#86dd6f", lw * 1.8);

    // points
    const skills = sheet(art.base + "skills.webp", schedule);
    const frames = sheet(art.base + "frame.webp", schedule);
    const iconsOk = skills.complete && !!skills.naturalWidth && k > 0.035;
    const framesOk = frames.complete && !!frames.naturalWidth && k > 0.035;
    for (const n of nodes) {
      const [, nx, ny, kind] = n;
      if (kind === "s" || nx < vx0 - 150 || nx > vx1 + 150 || ny < vy0 - 150 || ny > vy1 + 150) continue;
      const [ih, fh] = sizes(n);
      const st = done.has(n[0]) ? "alloc" : next.has(n[0]) ? "path" : "unalloc";
      if (!iconsOk) {
        ctx.beginPath();
        ctx.arc(nx, ny, (st !== "unalloc" || later.has(n[0]) ? 1.25 : 0.75) * fh, 0, Math.PI * 2);
        ctx.fillStyle = st === "alloc" ? "#e7c37a" : st === "path" ? "#86dd6f" : later.has(n[0]) ? "#d6aa5c" : kind === "k" || kind === "n" ? "#6e5a3e" : "#3e3428";
        ctx.fill();
        continue;
      }
      const sp = n[7] >= 0 ? art.icons[n[7]] : undefined;
      if (sp) ctx.drawImage(skills, sp[0], sp[1], sp[2], sp[3], nx - ih, ny - ih, ih * 2, ih * 2);
      if (st === "unalloc") {
        ctx.beginPath();
        ctx.arc(nx, ny, ih * 0.95, 0, Math.PI * 2);
        ctx.fillStyle = later.has(n[0]) ? "rgba(0,0,0,.12)" : "rgba(0,0,0,.6)";
        ctx.fill();
      }
      const fr = framesOk ? art.frames[frameName(n, st)] : undefined;
      if (fr) ctx.drawImage(frames, fr[0], fr[1], fr[2], fr[3], nx - fh, ny - fh, fh * 2, fh * 2);
      if (st === "path" || later.has(n[0])) {
        ctx.beginPath();
        ctx.arc(nx, ny, fh * 1.05, 0, Math.PI * 2);
        ctx.strokeStyle = st === "path" ? "rgba(134,221,111,.95)" : "rgba(240,205,130,.9)";
        ctx.lineWidth = Math.max(st === "path" ? 10 : 7, (st === "path" ? 2.5 : 1.8) / k);
        ctx.stroke();
      }
    }
    // the one under the mouse
    const h = hoverId.current !== null ? byId.get(hoverId.current) : undefined;
    if (h) {
      ctx.beginPath();
      ctx.arc(h[1], h[2], sizes(h)[1] * 1.15 + 4 / k, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff3d0";
      ctx.lineWidth = 2.5 / k;
      ctx.stroke();
    }
  };

  const focus = useCallback(
    (ids: number[], kk?: number) => {
      const el = canvas.current;
      if (!el) return;
      // ascendancy points sit far away, in their own circle: leave them out of the frame
      let pts = ids.map((id) => byId.get(id)).filter(Boolean) as TreeNode[];
      if (pts.some((p) => !p[6])) pts = pts.filter((p) => !p[6]);
      if (!pts.length) return;
      const xs = pts.map((p) => p[1]);
      const ys = pts.map((p) => p[2]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const w = el.clientWidth;
      const h = el.clientHeight;
      const k = kk ?? Math.min(0.3, Math.max(0.04, Math.min(w / (x1 - x0 + 1200), h / (y1 - y0 + 1200))));
      view.current = { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k };
      schedule();
    },
    [byId, schedule],
  );

  // first view: centre the next points once the canvas has its real size
  const initial = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    initial.current = () => {
      // the whole build path, so the player sees everything still to take
      const ids = path.length ? path : start ? [start] : [];
      if (ids.length) focus(start && path.length ? [start, ...ids] : ids, path.length ? undefined : 0.12);
      else focus(tree.nodes.map((n) => n[0]), 0.03);
    };
    if (canvas.current?.clientWidth) {
      initial.current();
      initial.current = undefined;
    }
  }, [focus, path, have, start, tree]);

  useEffect(() => schedule());

  useEffect(() => {
    const el = canvas.current!;
    const ro = new ResizeObserver(() => {
      if (initial.current && el.clientWidth) {
        initial.current();
        initial.current = undefined;
      }
      schedule();
    });
    ro.observe(el);
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const nearest = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      const { x, y, k } = view.current;
      const wx = (cx - r.left - x) / k;
      const wy = (cy - r.top - y) / k;
      let best: TreeNode | null = null;
      let bestD = Infinity;
      for (const n of nodes) {
        if (n[3] === "s") continue;
        const reach = Math.max(sizes(n)[1] * 1.1, 16 / k);
        const d = Math.hypot(n[1] - wx, n[2] - wy);
        if (d < reach && d < bestD) {
          best = n;
          bestD = d;
        }
      }
      return best;
    };
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, moved: false };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (drag) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        view.current.x += dx;
        view.current.y += dy;
        drag.x = e.clientX;
        drag.y = e.clientY;
        if (drag.moved && hoverId.current !== null) {
          hoverId.current = null;
          onHover(null, 0, 0);
        }
        schedule();
        return;
      }
      const n = nearest(e.clientX, e.clientY);
      const id = n ? n[0] : null;
      if (id !== hoverId.current) {
        hoverId.current = id;
        schedule();
      }
      el.style.cursor = n ? "pointer" : "grab";
      onHover(n, e.clientX, e.clientY);
    };
    const up = () => (drag = null);
    const leave = () => {
      hoverId.current = null;
      onHover(null, 0, 0);
      schedule();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const v = view.current;
      const k = Math.min(1.2, Math.max(0.015, v.k * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      v.x = mx - ((mx - v.x) * k) / v.k;
      v.y = my - ((my - v.y) * k) / v.k;
      v.k = k;
      schedule();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
    };
  }, [nodes, onHover, schedule]);

  const zoom = (f: number) => {
    const el = canvas.current!;
    const v = view.current;
    const mx = el.clientWidth / 2;
    const my = el.clientHeight / 2;
    const k = Math.min(1.2, Math.max(0.015, v.k * f));
    v.x = mx - ((mx - v.x) * k) / v.k;
    v.y = my - ((my - v.y) * k) / v.k;
    v.k = k;
    schedule();
  };

  return (
    <div className="tree-wrap">
      <canvas ref={canvas} className="tree-canvas" />
      <div className="tree-tools">
        <button className="icon-btn" title="Aproximar" onClick={() => zoom(1.4)}><Plus size={16} /></button>
        <button className="icon-btn" title="Afastar" onClick={() => zoom(1 / 1.4)}><Minus size={16} /></button>
        <button className="icon-btn" title="Mostrar o caminho todo" onClick={() => focus(start ? [start, ...path] : path)}><Network size={16} /></button>
        <button className="icon-btn" title="Ir para os próximos pontos" onClick={() => focus(path.slice(Math.max(0, have - 3), have + 6), 0.22)}><Crosshair size={16} /></button>
      </div>
    </div>
  );
}

/**
 * Two classes share each start (Shadow and Monk…), and some nodes near it are
 * different for each: show the chosen class's own version of them.
 */
function treeForClass(t: PassiveTree, cls?: string, asc?: string): { tree: PassiveTree; alias: Map<number, number> } {
  const alias = new Map<number, number>();
  if (!cls || !t.variants) return { tree: t, alias };
  const nodes = t.nodes.map((n): TreeNode => {
    const v = (asc && t.variants![n[0]]?.[asc]) || t.variants![n[0]]?.[cls];
    if (!v) return n;
    if (v[3]) alias.set(v[3], n[0]);
    return [n[0], n[1], n[2], n[3], v[0], v[1], n[6], v[2] >= 0 ? v[2] : n[7]];
  });
  return { tree: { ...t, nodes }, alias };
}

const ATTR_PICK: [string, string, string][] = [
  ["Strength", "+5 to Strength", "Força"],
  ["Dexterity", "+5 to Dexterity", "Destreza"],
  ["Intelligence", "+5 to Intelligence", "Inteligência"],
];

export function TreeModal({
  cls, ascendancy, path: rawPath = [], attrs, level, onClose,
}: { cls?: ClassInfo; ascendancy?: string; path?: number[]; attrs?: Record<number, number>; level?: number; onClose: () => void }) {
  const [base, setBase] = useState<PassiveTree>();
  const [err, setErr] = useState<string>();
  const [hover, setHover] = useState<{ n: TreeNode; x: number; y: number } | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    loadTree().then(setBase, (e: Error) => setErr(e.message));
  }, []);
  const { tree, alias } = useMemo(() => {
    if (!base) return { tree: undefined, alias: new Map<number, number>() };
    const r = treeForClass(base, cls?.name, ascendancy);
    if (!attrs || !Object.keys(attrs).length) return r;
    // "+5 to any Attribute": say which one the guide picks
    const nodes = r.tree.nodes.map((n): TreeNode => {
      const a = attrs[n[0]];
      if (a === undefined || !ATTR_PICK[a]) return n;
      return [n[0], n[1], n[2], n[3], `Attribute → ${ATTR_PICK[a][0]} (${ATTR_PICK[a][2]})`, [`${ATTR_PICK[a][1]}`, "Select One: escolha esta opção no jogo"], n[6], n[7]];
    });
    return { tree: { ...r.tree, nodes }, alias: r.alias };
  }, [base, cls, ascendancy, attrs]);
  // a guide may name the class's own node id: point it at the node on the tree
  // points of an older tree that the game removed are skipped, so the count of points stays right
  const path = useMemo(() => {
    if (!tree) return rawPath;
    const ids = new Set(tree.nodes.map((n) => n[0]));
    return rawPath.map((id) => alias.get(id) ?? id).filter((id) => ids.has(id));
  }, [rawPath, alias, tree]);
  const onHover = useCallback((n: TreeNode | null, x: number, y: number) => setHover(n ? { n, x, y } : null), []);
  const byId = useMemo(() => new Map(tree?.nodes.map((n) => [n[0], n]) ?? []), [tree]);
  const have = level ? Math.min(path.length, pointsAt(level)) : 0;
  const nextNodes = path.slice(have, have + 6).map((id) => byId.get(id)).filter(Boolean) as TreeNode[];
  const bigOnes = path
    .map((id, i) => ({ n: byId.get(id), i }))
    .filter((x) => x.n && (x.n[3] === "n" || x.n[3] === "k")) as { n: TreeNode; i: number }[];
  const found = q.length > 2 && tree ? tree.nodes.filter((n) => (n[3] === "n" || n[3] === "k") && (n[4] + " " + n[5].join(" ")).toLowerCase().includes(q.toLowerCase())).slice(0, 12) : [];
  const levelFor = (i: number) => {
    for (let l = 1; l <= 100; l++) if (pointsAt(l) > i) return l;
    return 100;
  };
  const kindPt = (n: TreeNode) => (n[3] === "k" ? "Keystone" : n[3] === "n" ? "Notável" : n[3] === "j" ? "Encaixe de joia" : n[3] === "a" ? "Atributo" : "Ponto pequeno");

  return (
    <Modal wide title={<><Network size={15} /> Árvore de passivas {cls ? `· ${cls.namePt}` : ""}{ascendancy ? ` · ${ascendancy}` : ""}</>} onClose={onClose}>
      <div className="tree-body">
        <div className="tree-main">
          {!tree && !err && <p className="hint center">Carregando a árvore…</p>}
          {err && <p className="err center"><XCircle size={14} /> Não consegui carregar a árvore: {err}</p>}
          {tree && <TreeCanvas tree={tree} cls={cls} ascendancy={ascendancy} path={path} have={have} onHover={onHover} />}
          <div className="tree-legend">
            <span><i className="dot done" /> já deveria ter</span>
            <span><i className="dot next" /> próximos pontos</span>
            <span><i className="dot later" /> depois (o resto da build)</span>
          </div>
        </div>
        <aside className="tree-side">
          {path.length ? (
            <>
              <h4><Sparkles size={14} /> Próximos pontos {level ? `(nível ${level})` : ""}</h4>
              <p className="hint">Você deve ter uns <b>{have}</b> pontos neste nível (aprox.).</p>
              <ol className="node-list">
                {nextNodes.map((n) => (
                  <li key={n[0]} className={"k-" + n[3]}><b>{n[4]}</b>{n[5].length > 0 && <small>{n[5].join(" · ")}</small>}</li>
                ))}
                {!nextNodes.length && <li>Você já pegou todos os pontos da build.</li>}
              </ol>
              <h4><Gem size={14} /> Pontos importantes da build</h4>
              <ol className="node-list big">
                {bigOnes.map(({ n, i }) => (
                  <li key={n[0]} className={(i < have ? "got " : "") + "k-" + n[3]}>
                    <b>{n[4]}</b> <em>nv ~{levelFor(i)}</em>
                    {n[5].length > 0 && <small>{n[5].join(" · ")}</small>}
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <h4><Search size={14} /> Procurar na árvore</h4>
              <input className="tree-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex.: life, critical, evasion" />
              <ol className="node-list">
                {found.map((n) => <li key={n[0]} className={"k-" + n[3]}><b>{n[4]}</b><small>{n[5].join(" · ")}</small></li>)}
              </ol>
              <p className="hint">Deixe a Central buscar a build da sua classe (Leveling) para ver o caminho aceso.</p>
            </>
          )}
        </aside>
      </div>
      {hover && (
        <Tip x={hover.x} y={hover.y} className={"node-tip k-" + hover.n[3]}>
          <b>{hover.n[4] || "Ponto"}</b>
          <small>{kindPt(hover.n)}{hover.n[6] ? ` · ${hover.n[6]}` : ""}{path.includes(hover.n[0]) ? ` · na build (ponto ${path.indexOf(hover.n[0]) + 1})` : ""}</small>
          {hover.n[5].map((s, i) => <span key={i}>{s}</span>)}
        </Tip>
      )}
    </Modal>
  );
}


/* ================================================================ language */

export type Lang = "pt" | "en";
/** Portuguese, or English as the wiki and the guides show it. */
export const useLang = () => useStored<Lang>("lang", "pt");

export function LangToggle() {
  const [lang, setLang] = useLang();
  return (
    <div className="lang-toggle" title="Mostrar skills, gemas e itens em português ou em inglês (como nos guias)">
      <button className={lang === "pt" ? "on" : ""} onClick={() => setLang("pt")}>PT</button>
      <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button>
    </div>
  );
}

/* ================================================================ equipment */

const SLOT_PT: Record<string, string> = {
  "Weapon 1": "Arma", "Weapon 2": "Mão secundária", Helmet: "Elmo", "Body Armour": "Peitoral", Gloves: "Luvas", Boots: "Botas",
  Amulet: "Amuleto", "Ring 1": "Anel", "Ring 2": "Anel", Belt: "Cinto", "Flask 1": "Frasco de vida", "Flask 2": "Frasco de mana",
  "Charm 1": "Talismã", "Charm 2": "Talismã", "Charm 3": "Talismã",
};
const SLOT_EN: Record<string, string> = {
  "Weapon 1": "Main Hand", "Weapon 2": "Off Hand", "Flask 1": "Life Flask", "Flask 2": "Mana Flask", "Ring 1": "Ring", "Ring 2": "Ring",
  "Charm 1": "Charm", "Charm 2": "Charm", "Charm 3": "Charm",
};
const slotName = (slot: string, lang: Lang) => (lang === "en" ? SLOT_EN[slot] ?? slot : SLOT_PT[slot] ?? slot);
const AREA: Record<string, string> = {
  "Weapon 1": "w1", "Weapon 2": "w2", Helmet: "helm", Amulet: "amu", "Ring 1": "r1", "Body Armour": "body", "Ring 2": "r2",
  Gloves: "glo", Belt: "belt", Boots: "bts", "Flask 1": "f1", "Charm 1": "c1", "Charm 2": "c2", "Charm 3": "c3", "Flask 2": "f2",
};
const RARITY_PT: Record<string, string> = { UNIQUE: "Único", RARE: "Raro", MAGIC: "Mágico", NORMAL: "Normal", RELIC: "Relíquia" };
const rarityName = (r: string, lang: Lang) => (lang === "en" ? r.charAt(0) + r.slice(1).toLowerCase() : RARITY_PT[r] ?? r);
const ACT_EN: Record<string, string> = {
  "desde o começo": "the start", "Interlúdios": "Interludes", "Mapas (endgame)": "Maps (endgame)",
};
const actName = (lv: number | undefined, lang: Lang) => {
  const pt = actOf(lv);
  return lang === "en" ? ACT_EN[pt] ?? pt.replace("Ato", "Act") : pt;
};
const itemKey = (it: BuildItem) => `${it.slot}|${it.name}|${it.base}`;

/** The item card in the game's style (used on hover). */
/** "Evasão 53 · Escudo de energia 25": what the armour base gives. */
function defenceText(it: BuildItem, lang: Lang) {
  const d = it.defence;
  if (!d) return "";
  const en = lang === "en";
  const parts = [
    d.ar ? `${en ? "Armour" : "Armadura"} ${d.ar}` : "",
    d.ev ? `${en ? "Evasion" : "Evasão"} ${d.ev}` : "",
    d.es ? `${en ? "Energy Shield" : "Escudo de energia"} ${d.es}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

/** "Dano físico 3–10 · 1.55 ataques/s · Crítico 15%": what the weapon base gives. */
function weaponText(it: BuildItem, lang: Lang) {
  const w = it.weapon;
  if (!w) return "";
  const en = lang === "en";
  return [
    `${en ? "Physical Damage" : "Dano físico"} ${w.min}–${w.max}`,
    w.speed ? `${w.speed} ${en ? "attacks/s" : "ataques/s"}` : "",
    w.crit ? `${en ? "Critical" : "Crítico"} ${w.crit}%` : "",
  ].filter(Boolean).join(" · ");
}

/** Which defence the build's armour pieces are, from their bases (not from one mod). */
function buildDefence(items: BuildItem[], lang: Lang) {
  const en = lang === "en";
  const armour = items.filter((i) => i.defence && /Helmet|Body Armour|Gloves|Boots|Shield/.test(i.slot));
  if (!armour.length) return null;
  const sum = { ar: 0, ev: 0, es: 0 };
  for (const i of armour) { sum.ar += i.defence!.ar; sum.ev += i.defence!.ev; sum.es += i.defence!.es; }
  const names: [number, string][] = [
    [sum.ar, en ? "Armour" : "Armadura"],
    [sum.ev, en ? "Evasion" : "Evasão"],
    [sum.es, en ? "Energy Shield" : "Escudo de energia"],
  ];
  const used = names.filter(([v]) => v > 0).sort((a, b) => b[0] - a[0]);
  if (!used.length) return null;
  if (used.length === 1) return en ? `${used[0][1]} — pick armour pieces of this type.` : `${used[0][1]} — escolha peças de armadura desse tipo.`;
  const list = used.map(([, n]) => n).join(" + ");
  return en
    ? `${list} — hybrid pieces (they give both, more ${used[0][1]}). Pick helmet, body, gloves and boots of this mixed type.`
    : `${list} — peças híbridas (dão as duas coisas, mais ${used[0][1]}). Procure elmo, peitoral, luvas e botas desse tipo misto.`;
}

function ItemCard({ it, lang }: { it: BuildItem; lang: Lang }) {
  const en = lang === "en";
  const note = en ? it.noteEn ?? it.note : it.note;
  return (
    <div className={"poe-item r-" + it.rarity.toLowerCase()}>
      <header>
        <b>{it.name}</b>
        {it.name !== it.base && <b>{it.base}</b>}
      </header>
      <div className="poe-body">
        <span className="dim">{slotName(it.slot, lang)} · {rarityName(it.rarity, lang)}</span>
        {it.levelReq ? <span className="dim">{en ? "Requires Level" : "Requer nível"} <b>{it.levelReq}</b></span> : null}
        {defenceText(it, lang) && <span className="def-line">{defenceText(it, lang)}</span>}
        {weaponText(it, lang) && <span className="def-line">{weaponText(it, lang)}</span>}
        {!!it.implicit?.length && <><hr />{it.implicit.map((m, j) => <span key={"i" + j} className="mod implicit">{m}</span>)}</>}
        {!!it.runes?.length && <><hr /><span className="rune">{en ? "Runes" : "Runas"}: {it.runes.join(", ")}</span></>}
        {it.mods.length > 0 && <><hr />{it.mods.map((m, j) => <span key={j} className="mod">{m}</span>)}</>}
        {note && <><hr /><span className="note">{note}</span></>}
        <hr />
        <span className="dim">{en ? "Drops from" : "Cai a partir de"}: <b>{actName(it.dropLevel ?? it.levelReq, lang)}</b> · {en ? "click for more" : "clique para mais"}</span>
      </div>
    </div>
  );
}

function ItemDetail({ it, areaLevel, openUrl, lang }: { it: BuildItem; areaLevel?: number; openUrl?: (t: string, u: string) => void; lang: Lang }) {
  const drop = it.dropLevel ?? it.levelReq;
  const here = drop !== undefined && areaLevel !== undefined ? areaLevel >= drop : undefined;
  const en = lang === "en";
  return (
    <div className="item-detail">
      <div className={"item-pic r-" + it.rarity.toLowerCase()}>{it.icon && <img src={icon(it.icon)} alt="" />}</div>
      <div className="gear-info">
        <ItemCard it={it} lang={lang} />
        <h5><MapPinned size={13} /> {en ? "Where to get it" : "Onde conseguir"}</h5>
        <p className="farm">
          {it.dropText ? (
            <>{it.dropText}</>
          ) : en ? (
            <>
              {it.rarity === "UNIQUE" ? "Unique: " : it.rarity === "RARE" ? `A rare ${it.base}: ` : `${it.base} base: `}
              drops from <b>{actName(drop, lang)}</b>{drop ? ` (area level ${drop}+)` : ""}
              {it.rarity === "RARE" ? ", or craft it with Regal/Exalted Orbs on a magic base." : "."}
            </>
          ) : (
            <>
              {it.rarity === "UNIQUE" ? "Único: " : it.rarity === "RARE" ? `Um ${it.base} raro: ` : `Base ${it.base}: `}
              cai a partir de <b>{actOf(drop)}</b>{drop ? ` (área nível ${drop}+)` : ""}
              {it.rarity === "RARE" ? ", ou faça com Orbs de Regal/Exaltação numa base mágica." : "."}
            </>
          )}
          {here === true && <span className="ok"> <CheckCircle2 size={13} /> {en ? "It can drop where you are." : "Já pode cair onde você está."}</span>}
          {here === false && <span className="no"> <XCircle size={13} /> {en ? "It does not drop in your area yet." : "Ainda não cai na sua área."}</span>}
        </p>
        <h5><Gem size={13} /> {en ? "How to equip" : "Como equipar"}</h5>
        <p className="farm">
          {en ? "Equip it in the " : "Equipe no espaço de "}<b>{slotName(it.slot, lang)}</b>{en ? " slot" : ""}
          {it.levelReq ? (en ? ` (needs level ${it.levelReq})` : ` (precisa nível ${it.levelReq})`) : ""}
          {it.runes?.length ? <>{en ? ", and socket: " : ", e coloque nos encaixes: "}<b>{it.runes.join(", ")}</b>.</> : "."}
        </p>
        {openUrl && (
          <div className="row">
            <button className="btn ghost small" onClick={() => openUrl(`Mercado: ${it.name}`, tradeUrl(it))}>{en ? "Buy on the trade site" : "Comprar no mercado"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function GearDoll({ stage, prev, areaLevel, openUrl }: { stage: BuildStage; prev?: BuildStage; areaLevel?: number; openUrl?: (t: string, u: string) => void }) {
  const [lang] = useLang();
  const [tip, setTip] = useState<{ it: BuildItem; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<BuildItem | null>(null);
  const bySlot = new Map(stage.items.map((it) => [it.slot, it]));
  const old = new Set(prev?.items.map(itemKey) ?? []);
  const en = lang === "en";

  return (
    <>
      <div className="doll">
        {Object.keys(AREA).map((slot) => {
          const x = bySlot.get(slot);
          const isNew = !!x && !!prev && !old.has(itemKey(x));
          return (
            <button
              key={slot}
              className={"slot " + AREA[slot] + (x ? " r-" + x.rarity.toLowerCase() : " empty") + (isNew ? " new" : "")}
              style={{ gridArea: AREA[slot] }}
              onClick={() => {
                if (!x) return;
                setTip(null);
                setOpen(x);
              }}
              onMouseMove={(e) => x && setTip({ it: x, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => setTip(null)}
            >
              {x?.icon ? <img src={icon(x.icon)} alt="" loading="lazy" draggable={false} /> : <span className="slot-name">{slotName(slot, lang)}</span>}
              {isNew && <em>{en ? "new" : "novo"}</em>}
            </button>
          );
        })}
      </div>
      <p className="hint small center-text">{en ? "Hover an item to see it; click to learn where to get it." : "Passe o mouse num item para ver; clique para saber onde conseguir."}</p>
      {tip && !open && <Tip x={tip.x} y={tip.y}><ItemCard it={tip.it} lang={lang} /></Tip>}
      {open && (
        <Modal title={`${slotName(open.slot, lang)} · ${open.name}`} onClose={() => setOpen(null)}>
          <ItemDetail it={open} areaLevel={areaLevel} openUrl={openUrl} lang={lang} />
        </Modal>
      )}
    </>
  );
}

const tradeLeague = () => {
  try {
    return JSON.parse(localStorage.getItem("central.tool.league") ?? "null") || "Standard";
  } catch {
    return "Standard";
  }
};
export const tradeUrl = (it: BuildItem) => {
  const query: Record<string, unknown> = { status: { option: "online" }, type: it.base };
  if (it.rarity === "UNIQUE") query.name = it.name;
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(tradeLeague())}?q=${encodeURIComponent(JSON.stringify({ query }))}`;
};

/* ================================================================ skills (gems) */

const gemCache = new Map<string, GemInfo | null>();
function useGemInfo(names: string[]) {
  const [, bump] = useState(0);
  const [retry, setRetry] = useState(0);
  const key = names.join("|");
  useEffect(() => {
    const missing = names.filter((n) => n && !gemCache.has(n));
    if (!missing.length) return;
    missing.forEach((n) => (gemCache.set(n, null), pending.add(n)));
    bridge.gems(missing).then((r) => {
      missing.forEach((n) => pending.delete(n));
      if (r.ok) for (const n of missing) gemCache.set(n, r.data[n] ?? null);
      else {
        missing.forEach((n) => gemCache.delete(n));
        setTimeout(() => setRetry((x) => x + 1), 30000); // the wiki was busy: ask again soon
      }
      bump((x) => x + 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retry]);
  const get = (n: string) => gemCache.get(n) ?? undefined;
  /** true once the Central asked and the wiki had nothing */
  get.none = (n: string) => gemCache.has(n) && gemCache.get(n) === null && !pending.has(n);
  return get;
}
const pending = new Set<string>();

/** Gem picture; if it fails, a plain gem dot instead of an empty gap. */
function GemPic({ src, alt, small }: { src?: string; alt: string; small?: boolean }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (!src || bad) return <span className={"gem-dot" + (small ? " small" : "")} title={alt} />;
  return <img src={icon(src)} alt="" title={alt} className={small ? "small" : ""} onError={() => setBad(true)} />;
}

/** The gem text in the chosen language. */
function gemText(g: GemInfo, lang: Lang) {
  if (lang === "en" && g.en) {
    return { desc: g.en.desc, stats: g.en.stats, levels: g.levels.map((l, i) => ({ ...l, stats: g.en!.levels[i] ?? l.stats })) };
  }
  return { desc: g.desc, stats: g.stats, levels: g.levels };
}

/** Highest gem level the character can use, and the next one. */
function gemLevels(levels: GemInfo["levels"], level: number) {
  let cur = levels[0];
  for (const l of levels) if (l.req <= level) cur = l;
  const nxt = cur ? levels.find((l) => l.lv === cur.lv + 1) : undefined;
  return { cur, nxt };
}

const TAG_PT: Record<string, string> = {
  Attack: "Ataque", Spell: "Magia", Melee: "Corpo a corpo", Projectile: "Projétil", AoE: "Área", Duration: "Duração", Minion: "Lacaio",
  Fire: "Fogo", Cold: "Gelo", Lightning: "Raio", Chaos: "Caos", Physical: "Físico", Shapeshift: "Transformação", Bear: "Urso", Wolf: "Lobo",
  Channelling: "Canalizar", Totem: "Totem", Trap: "Armadilha", Aura: "Aura", Buff: "Buff", Movement: "Movimento",
  Travel: "Movimento", Slam: "Golpe no chão", Strike: "Golpe", Warcry: "Grito de guerra", Grenade: "Granada", Bow: "Arco", Crossbow: "Besta",
  Persistent: "Contínua", Sustained: "Sustentada", Barrage: "Rajada", Herald: "Arauto", Curse: "Maldição", Mark: "Marca", Nova: "Nova",
  Remnant: "Remanescente", Storm: "Tempestade", Plant: "Planta", Hazard: "Perigo", Payoff: "Finalizador", Meta: "Meta", Invocation: "Invocação",
};
const tagName = (t: string, lang: Lang) => (lang === "en" ? t : TAG_PT[t] ?? t);

const ATTR_NAME = {
  pt: { str: "Força", dex: "Destreza", int: "Inteligência" },
  en: { str: "Strength", dex: "Dexterity", int: "Intelligence" },
} as const;
const ATTR_SHORT = { pt: { str: "For", dex: "Des", int: "Int" }, en: { str: "Str", dex: "Dex", int: "Int" } } as const;

/**
 * Skills first (the gems that give a skill for the skill bar), then the support
 * gems on their own, each saying which skill it goes into.
 */
/** "5 min ago" */
function ago(t: number, en: boolean) {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return en ? "just now" : "agora";
  if (m < 60) return en ? `${m} min ago` : `há ${m} min`;
  const h = Math.round(m / 60);
  return en ? `${h} h ago` : `há ${h} h`;
}

export function SkillList({ stage, prev, level }: { stage: BuildStage; prev?: BuildStage; level: number }) {
  const [lang] = useLang();
  const en = lang === "en";
  const names = useMemo(() => stage.groups.flatMap((g) => g.gems.map((x) => x.name)).filter(Boolean), [stage]);
  const info = useGemInfo(names);
  const old = new Set(prev?.groups.flatMap((g) => g.gems.map((x) => x.name)) ?? []);
  const [open, setOpen] = useState<string | null>(null);
  const [tip, setTip] = useState<{ name: string; x: number; y: number } | null>(null);
  /** hover handlers that show the gem card next to the mouse */
  const hover = (name: string) => ({
    onMouseMove: (e: React.MouseEvent) => setTip({ name, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setTip(null),
  });
  let unknown = 0;
  const groups = stage.groups
    .map((g) => ({ ...g, gems: g.gems.filter((x) => (x.name ? true : (unknown++, false))) }))
    .filter((g) => g.gems.length);
  const isNew = (n: string) => !!prev && !old.has(n);
  const newTag = (n: string) => isNew(n) && <em className="new-tag">{en ? "new" : "novo"}</em>;

  // every support gem once, with the skills it goes into
  const supports = new Map<string, { icon?: string; into: string[] }>();
  for (const g of groups) {
    for (const s of g.gems.slice(1)) {
      const x = supports.get(s.name) ?? { icon: s.icon, into: [] };
      if (!x.into.includes(g.gems[0].name)) x.into.push(g.gems[0].name);
      supports.set(s.name, x);
    }
  }

  // attributes the supports ask: each socketed support asks its attribute, and they add up
  const need = { str: 0, dex: 0, int: 0 };
  for (const g of groups) for (const s of g.gems.slice(1)) { const r = info(s.name)?.req; if (r) need[r.attr] += r.n; }
  const [mine, setMine] = useStored<{ str?: number; dex?: number; int?: number }>("charAttrs", {});
  const short = (["str", "dex", "int"] as const).filter((a) => need[a] && mine[a] !== undefined && mine[a]! < need[a]);

  // which skill to level first: the build's main skills carry the most supports;
  // ties keep the guide's order (it lists the main skill first)
  // the gems the character has, read from the account (Ler da conta)
  const [acct, setAcct] = useStored<{ char: string; at: number; gems: AccountGem[] } | null>("acctGems", null);
  const [reading, setReading] = useState(false);
  const reread = async () => {
    if (!acct || reading) return;
    setReading(true);
    const r = await bridge.accountChar(acct.char);
    setReading(false);
    if (r.ok) setAcct({ char: acct.char, at: Date.now(), gems: r.data.gems });
  };
  useEffect(() => {
    if (acct && Date.now() - acct.at > 5 * 60_000) void reread();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const low = (s: string) => s.toLowerCase();
  const hasSkill = (n: string) => acct?.gems.find((g) => !g.support && low(g.name) === low(n));
  const hasSup = (sup: string, skill: string) => acct?.gems.some((g) => g.support && low(g.name) === low(sup) && (!g.in || low(g.in) === low(skill)));
  const maxLv = (n: string) => { const m = info(n); return m ? gemLevels(gemText(m, lang).levels, level).cur?.lv : undefined; };
  /** already at the best level for now: an Uncut does nothing to it */
  const maxed = (n: string) => { const h = hasSkill(n), m = maxLv(n); return !!h?.level && !!m && h.level >= m; };

  const order = groups
    .map((g, i) => ({ name: g.gems[0].name, sup: g.gems.length - 1, i }))
    .sort((a, b) => b.sup - a.sup || a.i - b.i)
    .map((x) => x.name)
    .filter((n) => !maxed(n));
  const rank = new Map(order.map((n, i) => [n, i]));

  return (
    <div className="skills">
      <p className="hint small">
        <Info size={13} />{" "}
        {en ? (
          <>In PoE2 <b>every skill is a gem</b>: a skill gem gives the skill (it goes on your skill bar) and <b>support gems</b> go into it and change how it works. The gem level you can use grows with your level.</>
        ) : (
          <>No PoE2 <b>cada skill é uma gema</b>: a gema de skill dá a habilidade (vai na sua barra) e as <b>gemas de suporte</b> entram nela e mudam como ela funciona. O nível da gema que você pode usar sobe junto com o seu.</>
        )}
      </p>

      {order.length > 1 && (
        <p className="hint small up-hint">
          <Gem size={13} />{" "}
          {en ? (
            <>Got an <b>Uncut Skill Gem</b>? Level in this order: <b>{order.slice(0, 3).join(" → ")}</b>. At the Gemcutting screen, only gems showing “Level X › Level Y” can go up; the others are already at the top for your level.</>
          ) : (
            <>Caiu uma <b>Uncut Skill Gem</b>? Suba nesta ordem: <b>{order.slice(0, 3).join(" → ")}</b>. Na tela de Gemcutting, só sobem as gemas que mostram “Level X › Level Y”; as outras já estão no máximo para o seu nível.</>
          )}
        </p>
      )}

      {(need.str || need.dex || need.int) > 0 && (
        <div className={"attr-need" + (short.length ? " short" : "")}>
          <div className="attr-row">
            <span className="attr-title">
              {en ? "The supports of this step ask:" : "Os suportes desta etapa pedem:"}
            </span>
            {(["str", "dex", "int"] as const).filter((a) => need[a]).map((a) => (
              <label key={a} className={"attr-box " + a + (short.includes(a) ? " low" : "")}
                title={en ? `Your ${ATTR_NAME.en[a]} (in game: press C). Leave empty if you don't know.` : `Sua ${ATTR_NAME.pt[a]} (no jogo: tecla C). Deixe vazio se não souber.`}>
                <b>{need[a]}</b> {ATTR_NAME[lang][a]}
                <span className="attr-mine">
                  {en ? "you:" : "você:"}
                  <input type="number" min={0} max={999} value={mine[a] ?? ""} placeholder="?"
                    onChange={(e) => setMine({ ...mine, [a]: e.target.value === "" ? undefined : Math.max(0, +e.target.value) })} />
                </span>
              </label>
            ))}
          </div>
          {short.length > 0 ? (
            <p className="attr-warn">
              <AlertTriangle size={13} />{" "}
              {short.map((a) => `${en ? "Missing" : need[a] - mine[a]! === 1 ? "Falta" : "Faltam"} ${need[a] - mine[a]!} ${en ? "of" : "de"} ${ATTR_NAME[lang][a]}`).join(" · ")}.{" "}
              {en
                ? "Take it on the tree's “+5 to any Attribute” points or from items; until then, socket the most important supports first."
                : "Pegue nos pontos “+5 to any Attribute” da árvore ou em itens; até lá, coloque primeiro os suportes mais importantes."}
            </p>
          ) : (
            <p className="hint small">
              {en
                ? "Each socketed support asks +5 of its attribute, and they add up. In the game the Skills window shows it as “Support Gem Capacity”."
                : "Cada suporte equipado pede +5 do atributo dele, e eles somam. No jogo, a janela Skills mostra isso como “Support Gem Capacity”."}
            </p>
          )}
        </div>
      )}

      <h4 className="sk-title"><Sparkles size={14} /> {en ? "Skills" : "Skills (gemas de skill)"} <small>{groups.length}</small></h4>
      {acct ? (
        <p className="acct-line">
          <CheckCircle2 size={13} />
          {en ? <>Marked with ✓ what <b>{acct.char}</b> already has equipped (read from the account {ago(acct.at, en)}).</> : <>Marcado com ✓ o que <b>{acct.char}</b> já tem equipado (lido da conta {ago(acct.at, en)}).</>}
          <button className="btn ghost small" disabled={reading} onClick={reread}>{reading ? (en ? "Reading…" : "Lendo…") : en ? "Read again" : "Ler de novo"}</button>
        </p>
      ) : (
        <p className="acct-line dim"><Info size={13} /> {en ? "Tip: “Read from account” marks with ✓ the gems you already have equipped." : "Dica: “Ler da conta” marca com ✓ as gemas que você já tem equipadas."}</p>
      )}
      {groups.map((grp, i) => {
        const main = grp.gems[0];
        const mi = info(main.name);
        const tx = mi ? gemText(mi, lang) : undefined;
        const { cur, nxt } = gemLevels(tx?.levels ?? [], level);
        const isOpen = open === main.name;
        const have = hasSkill(main.name);
        return (
          <div key={i} className={"skill" + (isOpen ? " open" : "") + (have ? " owned" : "")}>
            <button className="skill-head" onClick={() => setOpen(isOpen ? null : main.name)}>
              <span className="tip-zone" {...hover(main.name)}><GemPic src={mi?.icon ?? main.icon} alt={main.name} /></span>
              <span className="skill-name">
                <b className="tip-zone" {...hover(main.name)}>{main.name}</b> {newTag(main.name)}
                <small className="tags">{mi?.tags.filter((t) => t !== "Support").slice(0, 4).map((t) => tagName(t, lang)).join(" · ")}</small>
              </span>
              {acct && (have ? (
                <span className={"own-tag" + (maxed(main.name) ? " max" : "")} title={maxed(main.name) ? (en ? "Equipped and already at the best level for now: an Uncut does nothing to it" : "Equipada e já no nível máximo por enquanto: uma Uncut não sobe ela") : (en ? "Equipped; an Uncut Skill Gem can raise it" : "Equipada; uma Uncut Skill Gem pode subir ela")}>
                  ✓ {en ? "equipped" : "equipada"}{have.level ? ` · ${en ? "lv" : "nv"} ${have.level}` : ""}{maxed(main.name) ? (en ? " (max)" : " (máx.)") : ""}
                </span>
              ) : (
                <span className="own-tag no">{en ? "not equipped" : "não equipada"}</span>
              ))}
              {rank.get(main.name) !== undefined && rank.get(main.name)! < 3 && groups.length > 1 && (
                <span className="up-rank" title={en ? "Order to level up with an Uncut Skill Gem: the build's main skills first" : "Ordem para subir com uma Uncut Skill Gem: as skills principais da build primeiro"}>
                  {en ? `#${rank.get(main.name)! + 1} to level` : `${rank.get(main.name)! + 1}º a subir`}
                </span>
              )}
              {cur && (tx?.levels.length ?? 0) > 1 && (
                <span
                  className="gem-lv"
                  title={
                    en
                      ? `At level ${level} your character can use this gem up to level ${cur.lv}. If yours is lower, an Uncut Skill Gem of level ${cur.lv} raises it.${nxt ? ` Gem level ${nxt.lv} unlocks at character level ${nxt.req}.` : ""}`
                      : `No nível ${level}, seu personagem pode usar esta gema até o nível ${cur.lv}. Se a sua estiver abaixo disso, uma Uncut Skill Gem nível ${cur.lv} sobe ela.${nxt ? ` A gema nível ${nxt.lv} libera no nível ${nxt.req} do personagem.` : ""}`
                  }
                >
                  {en ? "usable up to lv" : "pode usar até nv"} <b>{cur.lv}</b>
                </span>
              )}
              <ChevronDown size={15} className="chev" />
            </button>
            {tx ? (tx.desc ? <p className="skill-desc">{tx.desc}</p> : <p className="skill-desc dim">{en ? "The wiki does not describe this skill yet (new in 1.0)." : "A wiki ainda não tem a descrição desta skill (nova da versão 1.0)."}</p>) : <p className="skill-desc dim">{info.none(main.name) ? (en ? "No description of this skill yet (new in 1.0)." : "Ainda não há descrição desta skill (nova da versão 1.0).") : en ? "Looking up what this skill does…" : "Buscando o que esta skill faz…"}</p>}
            {cur && cur.stats.length > 0 && (
              <p className="skill-now">
                <b>{en ? "At your level:" : "No seu nível:"}</b> {cur.stats.join(" · ")}
                {nxt && <span className="dim"> → {en ? "at level" : "no nível"} {nxt.req}: {nxt.stats.join(" · ")}</span>}
              </p>
            )}
            {grp.gems.length > 1 && (
              <div className="supports">
                <small>{en ? "Supports:" : "Suportes:"}</small>
                {grp.gems.slice(1).map((s, j) => (
                  <span key={j} className={"gem" + (isNew(s.name) ? " new" : "") + (acct ? (hasSup(s.name, main.name) ? " owned" : " missing") : "")} {...hover(s.name)}>
                    {acct && hasSup(s.name, main.name) && <b className="own-check">✓</b>}
                    <GemPic small src={info(s.name)?.icon ?? s.icon} alt={s.name} />
                    {s.name}
                    {info(s.name)?.req && <i className={"attr-tag " + info(s.name)!.req!.attr}>+{info(s.name)!.req!.n} {ATTR_SHORT[lang][info(s.name)!.req!.attr]}</i>}
                  </span>
                ))}
              </div>
            )}
            {isOpen && tx && (
              <div className="skill-more">
                {tx.stats.length > 0 && <ul className="mods">{tx.stats.map((s, j) => <li key={j}>{s}</li>)}</ul>}
                {tx.levels.some((l) => l.stats.length) && (
                  <table className="lv-table">
                    <thead><tr><th>{en ? "Gem" : "Gema"}</th><th>{en ? "Your level" : "Seu nível"}</th><th>{en ? "What it does" : "O que faz"}</th></tr></thead>
                    <tbody>
                      {tx.levels.filter((l) => l.stats.length).map((l) => (
                        <tr key={l.lv} className={cur && l.lv === cur.lv ? "on" : l.req > level ? "later" : ""}>
                          <td>{l.lv}</td><td>{l.req || 1}+</td><td>{l.stats.join(" · ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!groups.length && <p className="hint">{en ? "This step has no gems." : "Esta etapa não tem gemas."}</p>}

      {supports.size > 0 && (
        <>
          <h4 className="sk-title"><Gem size={14} /> {en ? "Support gems" : "Gemas de suporte"} <small>{supports.size}</small></h4>
          <div className="support-grid">
            {[...supports.entries()].map(([name, s]) => {
              const si = info(name);
              const tx = si ? gemText(si, lang) : undefined;
              return (
                <div key={name} className="support-card">
                  <div className="support-head tip-zone" {...hover(name)}>
                    <GemPic src={si?.icon ?? s.icon} alt={name} />
                    <span>
                      <b>{name}</b> {newTag(name)}
                      <small>{en ? "goes into" : "vai em"}: {s.into.join(", ")}</small>
                      {si?.req && (
                        <small className={"attr-need-line " + si.req.attr}>
                          {en ? `Asks +${si.req.n} ${ATTR_NAME.en[si.req.attr]} for each skill it goes into` : `Pede +${si.req.n} de ${ATTR_NAME.pt[si.req.attr]} em cada skill em que for colocado`}
                        </small>
                      )}
                    </span>
                  </div>
                  {tx ? (
                    <>
                      {tx.desc && <p>{tx.desc}</p>}
                      {tx.stats.map((x, j) => <span key={j} className="mod">{x}</span>)}
                    </>
                  ) : (
                    <p className="dim">{en ? "Looking it up…" : "Buscando…"}</p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {tip && (() => {
        const gi = info(tip.name);
        const tx = gi ? gemText(gi, lang) : undefined;
        const isSup = gi?.support ?? supports.has(tip.name);
        const { cur } = gemLevels(tx?.levels ?? [], level);
        const into = supports.get(tip.name)?.into;
        const sups = groups.find((g) => g.gems[0].name === tip.name)?.gems.slice(1).map((x) => x.name);
        return (
          <Tip x={tip.x} y={tip.y} className="gem-tip">
            <div className="gem-tip-head">
              <GemPic src={gi?.icon} alt={tip.name} />
              <span>
                <b>{tip.name}</b>
                <small>
                  {isSup ? (en ? "Support gem" : "Gema de suporte") : (en ? "Skill gem" : "Gema de skill")}
                  {gi?.tags.length ? " · " + gi.tags.filter((x) => x !== "Support").slice(0, 4).map((x) => tagName(x, lang)).join(", ") : ""}
                </small>
              </span>
            </div>
            <span>{tx?.desc || (en ? "No description yet (new in 1.0)." : "Ainda sem descrição (nova da versão 1.0).")}</span>
            {(cur?.stats.length ? cur.stats : tx?.stats ?? []).slice(0, 6).map((s, i) => <span key={i} className="mod">{s}</span>)}
            {cur && !isSup && <small>{en ? `Gem level ${cur.lv} at your level` : `Gema nível ${cur.lv} no seu nível`}</small>}
            {into && <small>{en ? "Goes into" : "Vai em"}: {into.join(", ")}</small>}
            {sups?.length ? <small>{en ? "Supports" : "Suportes"}: {sups.join(", ")}</small> : null}
            {!isSup && <small className="dim">{en ? "Click the skill to see every level." : "Clique na skill para ver todos os níveis."}</small>}
          </Tip>
        );
      })()}
      {unknown > 0 && <p className="hint">{en ? `+${unknown} new 1.0 gems the guide does not name yet.` : `+${unknown} gemas novas da versão 1.0 que o guia ainda não nomeia.`}</p>}
    </div>
  );
}

/* ================================================================ skill rotation */

/**
 * The guide's skill rotations: which skill to press first, then next, and so on.
 * Steps with the same number are alternatives ("this or that").
 */
export function RotationView({ build, stage, level }: { build: ImportedBuild; stage: BuildStage; level: number }) {
  const [lang] = useLang();
  const en = lang === "en";
  const rots = build.rotations ?? [];
  const phases = [...new Set(rots.map((r) => r.fromLevel))].sort((a, b) => a - b);
  const auto = [...phases].filter((p) => p <= level).pop() ?? phases[0];
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [auto]);
  const phase = picked ?? auto;
  const shown = rots.filter((r) => r.fromLevel === phase);
  const intro = build.rotIntros?.find((i) => i.fromLevel === phase);
  const names = useMemo(() => [...new Set(rots.flatMap((r) => r.steps.map((s) => s.name)))], [rots]);
  const info = useGemInfo(names);
  const have = new Set(stage.groups.flatMap((g) => g.gems.map((x) => x.name)));
  const [openTips, setOpenTips] = useState<string | null>(null);

  if (!rots.length && !build.auto)
    return <p className="hint">{en ? "Imported builds bring no rotation. Use “Usar a recomendada” to see the guide's rotation." : "Builds importadas não trazem rotação. Clique em “Usar a recomendada” para ver a rotação do guia."}</p>;
  if (!rots.length)
    return <p className="hint">{en ? "This guide has no skill rotation. Use the skills in the “Skills and gems” tab: the ones that set up the fight (marks, curses, summons) first, then your main damage skill." : "Este guia não traz rotação de skills. Use as skills da aba “Skills e gemas”: as que preparam o combate (marcas, maldições, invocações) primeiro e depois a skill de dano principal."}</p>;

  // two phases: early / late; more (one per act): "from level X"
  const phaseName = (p: number) =>
    p <= 1
      ? en ? "Early campaign" : "Começo da campanha"
      : phases.length > 2
        ? en ? `From level ${p}` : `A partir do nv ${p}`
        : en ? `Late campaign (lv ${p}+)` : `Fim da campanha (nv ${p}+)`;

  return (
    <div className="rot">
      <div className="rot-phases">
        {phases.map((p) => (
          <button key={p} className={"chip" + (p === phase ? " on" : "")} onClick={() => setPicked(p)}>
            {phaseName(p)}{p === auto && <small> · {en ? "your level" : "seu nível"}</small>}
          </button>
        ))}
      </div>
      <p className="rot-how"><Info size={13} /> {en
        ? "Press the skills in number order, then start again (↻). Same number = pick one of them."
        : "Aperte as skills na ordem dos números e depois recomece (↻). Mesmo número = escolha uma delas. Passe o mouse ou clique em “Dicas” para entender cada passo."}</p>
      {intro && intro.text.length > 0 && (
        <details className="rot-intro">
          <summary>{en ? "What the guide says" : "O que o guia explica"}</summary>
          <ul>{(en ? intro.textEn : intro.text).map((t, k) => <li key={k}>{t}</li>)}</ul>
        </details>
      )}
      {shown.map((r, ri) => {
        const groups: Rotation["steps"][] = [];
        for (const s of r.steps) {
          const last = groups[groups.length - 1];
          if (last && last[0].n === s.n) last.push(s);
          else groups.push([s]);
        }
        const key = `${phase}-${ri}`;
        return (
          <div key={key} className="rot-card">
            <h4>{en ? r.titleEn : r.title}</h4>
            <div className="rot-flow">
              {groups.map((g, gi) => (
                <div key={gi} className="rot-slot">
                  {gi > 0 && <span className="rot-arrow">›</span>}
                  <div className="rot-alts">
                    {g.map((s, si) => {
                      const gi2 = info(s.name);
                      const missing = have.size > 0 && s.name !== "—" && !have.has(s.name);
                      return (
                        <div key={si} className={"rot-step" + (missing ? " missing" : "") + (s.phase.toLowerCase() === "opener" ? " opener" : "")}
                          title={(en ? s.tipsEn : s.tips).join("\n") || undefined}>
                          {si > 0 && <span className="rot-or">{en ? "or" : "ou"}</span>}
                          <span className="rot-n">{s.n}</span>
                          <GemPic src={gi2?.icon} alt={s.name} />
                          <div className="rot-txt">
                            <b>{s.name}</b>
                            <small>{en ? s.noteEn : s.note}</small>
                            {s.phase.toLowerCase() === "opener" && <em>{en ? "start with this" : "comece por esta"}</em>}
                            {missing && <em>{en ? "not in your build yet" : "você ainda não tem"}</em>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              <span className="rot-loop" title={en ? "Repeat" : "Repita"}>↻</span>
            </div>
            {r.steps.some((s) => s.tips.length) && (
              <>
                <button className="link rot-tips-btn" onClick={() => setOpenTips(openTips === key ? null : key)}>
                  <ChevronDown size={13} className={openTips === key ? "flip" : ""} /> {en ? "Tips for each step" : "Dicas de cada passo"}
                </button>
                {openTips === key && (
                  <ol className="rot-tips">
                    {r.steps.filter((s) => s.tips.length).map((s, k) => (
                      <li key={k}>
                        <b>{s.n}. {s.name}</b>{(s.branch || s.branchEn) && <small> · {en ? s.branchEn : s.branch}</small>}
                        <ul>{(en ? s.tipsEn : s.tips).map((t, j) => <li key={j}>{t}</li>)}</ul>
                      </li>
                    ))}
                  </ol>
                )}
              </>
            )}
          </div>
        );
      })}
      {build.source?.url && <p className="hint">{en ? "Source:" : "Fonte:"} {build.source.title}</p>}
    </div>
  );
}

/** Same list, kept for the build plan screen. */
export const GemList = ({ stage, prev, level = 1 }: { stage: BuildStage; prev?: BuildStage; level?: number }) => <SkillList stage={stage} prev={prev} level={level} />;

/* ================================================================ official account (optional) */

export function AccountButton({ charName, stage }: { charName?: string; stage?: BuildStage }) {
  const [st, setSt] = useState<AccountStatus>();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    bridge.account().then((r) => r.ok && setSt(r.data));
  }, []);
  return (
    <>
      <button className={"btn small " + (st?.linked ? "ghost linked" : "ghost")} onClick={() => setOpen(true)}
        title={st?.linked ? `Conta ligada${st.name ? `: ${st.name}` : ""}` : "Ler seus itens e gemas reais da conta oficial (opcional)"}>
        <UserRound size={14} /> {st?.linked ? "Meu personagem real" : "Ler da conta"}
      </button>
      {open && <AccountModal st={st} setSt={setSt} charName={charName} stage={stage} onClose={() => setOpen(false)} />}
    </>
  );
}

function AccountModal({ st, setSt, charName, stage, onClose }: {
  st?: AccountStatus; setSt: (s: AccountStatus) => void; charName?: string; stage?: BuildStage; onClose: () => void;
}) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [chars, setChars] = useState<AccountChar[]>([]);
  const [pick, setPick] = useState<string>();
  const [data, setData] = useState<{ items: BuildItem[]; gems: AccountGem[] }>();
  const [, setAcct] = useStored<{ char: string; at: number; gems: AccountGem[] } | null>("acctGems", null);
  useEffect(() => { if (data && pick) setAcct({ char: pick, at: Date.now(), gems: data.gems }); }, [data, pick, setAcct]);

  useEffect(() => {
    if (!st?.linked) return;
    bridge.accountChars().then((r) => {
      if (!r.ok) return /expirada/.test(r.error) ? setSt({ linked: false, expired: true }) : setErr(r.error);
      setChars(r.data);
      const want = r.data.find((c) => c.name === charName) ?? r.data.find((c) => c.current) ?? r.data[0];
      setPick(want?.name);
    });
  }, [st?.linked, charName]);
  useEffect(() => {
    if (!pick) return;
    setData(undefined);
    setErr(undefined);
    bridge.accountChar(pick).then((r) => (r.ok ? setData(r.data) : /expirada/.test(r.error) ? setSt({ linked: false, expired: true }) : setErr(r.error)));
  }, [pick]);

  const login = async () => {
    setBusy(true);
    setErr(undefined);
    const r = await bridge.accountLogin();
    setBusy(false);
    if (r.ok) {
      setSt(r.data);
      if (r.data.refused) setErr("Você entrou no site, mas ele não liberou a lista de personagens. Me avise (com um print) para eu ver o que mudou no site.");
      else if (!r.data.linked) setErr("Não entrou na conta (a janela foi fechada antes de terminar o login).");
    } else setErr(r.error);
  };
  const logout = async () => {
    const r = await bridge.accountLogout();
    if (r.ok) setSt(r.data);
    setChars([]);
    setData(undefined);
  };

  const want = stage?.groups.flatMap((g) => g.gems.map((x) => x.name)).filter(Boolean) ?? [];
  const have = new Set(data?.gems.map((g) => g.name.toLowerCase()) ?? []);
  const missing = want.filter((n) => !have.has(n.toLowerCase()));

  return (
    <Modal title={<><UserRound size={15} /> Conta oficial do Path of Exile</>} onClose={onClose}>
      <div className="account">
        {!st?.linked ? (
          <>
            {st?.expired && !err && <p className="err"><XCircle size={14} /> A sessão do site não está ativa (ela vence depois de um tempo). Entre de novo abaixo.</p>}
            <div className="verdict warn"><AlertTriangle size={16} /> <b>Leia antes de entrar</b></div>
            <ul className="account-warn">
              <li><b>O que faz:</b> lê do site oficial os seus personagens, os itens que estão equipados e as gemas, para comparar com a build.</li>
              <li><b>Sua senha fica com você:</b> você entra no próprio site <b>pathofexile.com</b>, numa janela da Central. A Central não vê nem guarda a senha; guarda só a sessão do site neste computador, como um navegador.</li>
              <li><b>Só leitura:</b> não compra, não vende, não mexe em nada da conta nem do jogo.</li>
              <li><b>Atenção:</b> a GGG ainda não tem um jeito oficial para programas como este pedirem esses dados; a Central usa a mesma página que o seu navegador usa. É opcional: use se quiser, por sua conta.</li>
              <li><b>Para sair:</b> clique em “Sair da conta” aqui; a sessão é apagada deste computador.</li>
            </ul>
            <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> Entendi e quero ligar minha conta</label>
            <div className="row">
              <button className="btn gold" disabled={!agree || busy} onClick={login}>{busy ? "Esperando você entrar…" : "Entrar no site oficial"}</button>
            </div>
          </>
        ) : (
          <>
            <div className="row account-top">
              <span className="pill good"><CheckCircle2 size={13} /> Conta ligada{st.name ? `: ${st.name}` : ""}</span>
              {chars.length > 0 && (
                <label className="char-pick">
                  <select value={pick ?? ""} onChange={(e) => setPick(e.target.value)}>
                    {chars.map((c) => <option key={c.name} value={c.name}>{c.name} · {classFromGame(c.cls)?.namePt ?? c.cls} nv {c.level}{c.league ? ` · ${c.league}` : ""}</option>)}
                  </select>
                  <ChevronDown size={14} />
                </label>
              )}
              <button className="btn ghost small" onClick={logout}>Sair da conta</button>
            </div>
            {!data && !err && <p className="hint">Lendo o personagem…</p>}
            {data && (
              <div className="account-body">
                <section>
                  <h4><ShieldCheck size={14} /> Equipado agora</h4>
                  {data.items.length ? <GearDoll stage={{ title: "", groups: [], items: data.items }} /> : <p className="hint">Nenhum item equipado.</p>}
                </section>
                <section>
                  <h4><Gem size={14} /> Suas gemas ({data.gems.length})</h4>
                  {data.gems.length ? (
                    <div className="supports">
                      {data.gems.map((g, i) => (
                        <span key={i} className={"gem" + (g.support ? " sup" : "")}>
                          {g.icon && <img src={g.icon} alt="" />}{g.name}{g.level ? ` · nv ${g.level}` : ""}
                        </span>
                      ))}
                    </div>
                  ) : <p className="hint">O site não mostrou gemas para este personagem.</p>}
                  {stage && data.gems.length > 0 && (
                    missing.length ? (
                      <p className="farm no"><XCircle size={13} /> Faltam para esta etapa da build: <b>{missing.join(", ")}</b></p>
                    ) : (
                      <p className="farm ok"><CheckCircle2 size={13} /> Você tem todas as gemas desta etapa.</p>
                    )
                  )}
                </section>
              </div>
            )}
          </>
        )}
        {err && <p className="err"><XCircle size={14} /> {err}</p>}
      </div>
    </Modal>
  );
}
/* ================================================================ what to look for on items */

const STAT_RULES: { re: RegExp; pt: string; en: string; kind: "def" | "dmg" | "util" }[] = [
  { re: /maximum Life/i, pt: "Vida", en: "Life", kind: "def" },
  { re: /Energy Shield/i, pt: "Escudo de energia", en: "Energy Shield", kind: "def" },
  { re: /Evasion/i, pt: "Evasão", en: "Evasion", kind: "def" },
  { re: /Armour/i, pt: "Armadura", en: "Armour", kind: "def" },
  { re: /Resistance/i, pt: "Resistências", en: "Resistances", kind: "def" },
  { re: /Movement Speed/i, pt: "Velocidade de movimento", en: "Movement Speed", kind: "util" },
  { re: /Level of all .*Skills/i, pt: "+ nível das skills", en: "+ skill levels", kind: "dmg" },
  { re: /Physical Damage/i, pt: "Dano físico", en: "Physical Damage", kind: "dmg" },
  { re: /(Fire|Cold|Lightning) Damage/i, pt: "Dano elemental", en: "Elemental Damage", kind: "dmg" },
  { re: /Chaos Damage/i, pt: "Dano de caos", en: "Chaos Damage", kind: "dmg" },
  { re: /Attack Speed/i, pt: "Velocidade de ataque", en: "Attack Speed", kind: "dmg" },
  { re: /Cast Speed/i, pt: "Velocidade de conjuração", en: "Cast Speed", kind: "dmg" },
  { re: /Critical/i, pt: "Crítico", en: "Critical", kind: "dmg" },
  { re: /Accuracy/i, pt: "Precisão", en: "Accuracy", kind: "dmg" },
  { re: /Spirit/i, pt: "Espírito", en: "Spirit", kind: "util" },
  { re: /maximum Mana|Mana Regeneration/i, pt: "Mana", en: "Mana", kind: "util" },
  { re: /Dexterity/i, pt: "Destreza", en: "Dexterity", kind: "util" },
  { re: /Strength/i, pt: "Força", en: "Strength", kind: "util" },
  { re: /Intelligence/i, pt: "Inteligência", en: "Intelligence", kind: "util" },
  { re: /Rarity of Items/i, pt: "Raridade de itens", en: "Item Rarity", kind: "util" },
];

/** Stats the build asks for on its items, most wanted first. */
function wantedStats(items: BuildItem[]) {
  const count = new Map<(typeof STAT_RULES)[number], number>();
  for (const it of items) {
    for (const r of STAT_RULES) if (it.mods.some((m) => r.re.test(m))) count.set(r, (count.get(r) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([r, n]) => ({ ...r, n }));
}

export function GearFocus({ stage, cls }: { stage: BuildStage; cls?: ClassInfo }) {
  const [lang] = useLang();
  const en = lang === "en";
  const stats = wantedStats(stage.items);
  const defs = stats.filter((s) => s.kind === "def" && s.pt !== "Vida" && s.pt !== "Resistências");
  const weapon = stage.items.find((i) => i.slot === "Weapon 1");
  const off = stage.items.find((i) => i.slot === "Weapon 2");
  const name = (s: (typeof stats)[number]) => (en ? s.en : s.pt);
  return (
    <div className="gear-focus">
      <h4><Crosshair size={14} /> {en ? "What to look for on items" : "O que procurar nos itens"}</h4>
      {stats.length ? (
        <div className="focus-row">
          {stats.slice(0, 8).map((s, i) => (
            <span key={s.pt} className={"focus k-" + s.kind + (i < 3 ? " top" : "")} title={en ? `on ${s.n} items of the build` : `em ${s.n} itens da build`}>{name(s)}</span>
          ))}
        </div>
      ) : (
        <p className="hint small">{en ? "The guide does not list stats for this step." : "O guia não lista atributos para esta etapa."}</p>
      )}
      <ul className="focus-list">
        <li>
          <b>{en ? "Defence:" : "Defesa:"}</b>{" "}
          {buildDefence(stage.items, lang) ?? (
            <>
              {defs.length ? defs.map((d) => name(d)).join(" + ") : cls?.defense ?? "—"}
              {en ? " — pick armour pieces (helmet, body, gloves, boots) of this type." : " — escolha peças de armadura (elmo, peitoral, luvas, botas) desse tipo."}
            </>
          )}
        </li>
        {weapon && (
          <li><b>{en ? "Weapon:" : "Arma:"}</b> {weapon.base}{off ? ` + ${off.base}` : ""}{en ? " — upgrade it often; the weapon is most of your damage." : " — troque sempre que achar uma melhor; a arma é quase todo o seu dano."}</li>
        )}
        <li><b>{en ? "Always good:" : "Sempre bom:"}</b> {en ? "Life, Resistances (up to 75% in later acts) and Movement Speed on boots." : "Vida, Resistências (até 75% nos atos finais) e Velocidade de movimento nas botas."}</li>
        <li>
          <b>{en ? "Where to get:" : "Onde conseguir:"}</b>{" "}
          {en
            ? "monsters drop every item type, better bases in higher-level areas. Every time you are in town, check the equipment vendor (Act 1: Renly, the blacksmith in Clearfell Encampment) for magic items with the stats above. Uniques: drop anywhere from their level, or buy them on the trade site."
            : "os monstros derrubam todo tipo de item, e as bases melhoram nas áreas de nível maior. Toda vez que voltar à cidade, olhe o vendedor de equipamentos (Ato 1: Renly, o ferreiro de Clearfell Encampment) e procure itens mágicos com os atributos acima. Únicos: caem em qualquer lugar a partir do nível deles, ou compre no mercado."}
        </li>
      </ul>
    </div>
  );
}