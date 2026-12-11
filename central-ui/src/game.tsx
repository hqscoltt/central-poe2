import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Crosshair, Gem, MapPinned, Minus, Network, Plus, Search, Sparkles, X, XCircle } from "lucide-react";
import { CLASSES, classTrailerEmbed, type ClassInfo } from "./data";
import { bridge, useStored, type BuildItem, type BuildStage, type GameState, type ImportedBuild, type PassiveTree, type TreeNode } from "./store";

/* ================================================================ shared state */

/** Wiki icons go through the Central's own image cache (the wiki refuses local pages). */
export const icon = (u?: string) => (u && /^https:\/\/(www\.)?poe2wiki\.net\//i.test(u) ? `cimg://i/${encodeURIComponent(u)}` : u);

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
  const needs = !build || (build.auto && build.classId !== classId);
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

const Modal = ({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) => {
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
    if (!r.ok) {
      treeCache = undefined;
      throw new Error(r.error);
    }
    return r.data;
  });
  return treeCache;
}

const R: Record<string, number> = { s: 60, k: 46, n: 30, j: 30, a: 15, o: 17 };

/**
 * The whole tree drawn as SVG. Drag to move, wheel to zoom. Build points are lit:
 * gold = should already have at this level, green = next ones, outline = later.
 */
function TreeCanvas({
  tree, cls, ascendancy, path, have, onHover,
}: {
  tree: PassiveTree; cls?: ClassInfo; ascendancy?: string; path: number[]; have: number; onHover: (n: TreeNode | null, x: number, y: number) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const g = useRef<SVGGElement>(null);
  const view = useRef({ x: 0, y: 0, k: 0.05 });
  const byId = useMemo(() => new Map(tree.nodes.map((n) => [n[0], n])), [tree]);
  const nodes = useMemo(() => tree.nodes.filter((n) => !n[6] || n[6] === ascendancy), [tree, ascendancy]);
  const shown = useMemo(() => new Set(nodes.map((n) => n[0])), [nodes]);
  const done = useMemo(() => new Set(path.slice(0, have)), [path, have]);
  const next = useMemo(() => new Set(path.slice(have, have + 6)), [path, have]);
  const later = useMemo(() => new Set(path.slice(have + 6)), [path, have]);
  const start = cls ? tree.starts[cls.name] : undefined;

  const apply = () => {
    const v = view.current;
    g.current?.setAttribute("transform", `translate(${v.x} ${v.y}) scale(${v.k})`);
  };
  const focus = useCallback(
    (ids: number[], k?: number) => {
      const el = svg.current;
      if (!el) return;
      const pts = ids.map((id) => byId.get(id)).filter(Boolean) as TreeNode[];
      if (!pts.length) return;
      const xs = pts.map((p) => p[1]);
      const ys = pts.map((p) => p[2]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const w = el.clientWidth;
      const h = el.clientHeight;
      const kk = k ?? Math.min(0.35, Math.max(0.04, Math.min(w / (x1 - x0 + 2500), h / (y1 - y0 + 2500))));
      view.current = { k: kk, x: w / 2 - ((x0 + x1) / 2) * kk, y: h / 2 - ((y0 + y1) / 2) * kk };
      apply();
    },
    [byId],
  );

  useEffect(() => {
    const ids = path.length ? path.slice(0, Math.max(have + 6, 12)) : start ? [start] : [];
    if (ids.length) focus(start && path.length ? [start, ...ids] : ids, path.length ? undefined : 0.12);
    else focus(tree.nodes.map((n) => n[0]));
  }, [focus, path, have, start, tree]);

  useEffect(() => {
    const el = svg.current!;
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (drag) {
        view.current.x += e.clientX - drag.x;
        view.current.y += e.clientY - drag.y;
        drag = { x: e.clientX, y: e.clientY };
        apply();
        onHover(null, 0, 0);
        return;
      }
      const id = (e.target as Element).getAttribute?.("data-id");
      const n = id ? byId.get(+id) : undefined;
      onHover(n ?? null, e.clientX, e.clientY);
    };
    const up = () => (drag = null);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const v = view.current;
      const k = Math.min(1.2, Math.max(0.015, v.k * (e.deltaY < 0 ? 1.18 : 1 / 1.18)));
      v.x = mx - ((mx - v.x) * k) / v.k;
      v.y = my - ((my - v.y) * k) / v.k;
      v.k = k;
      apply();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", () => onHover(null, 0, 0));
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [byId, onHover]);

  const zoom = (f: number) => {
    const el = svg.current!;
    const v = view.current;
    const mx = el.clientWidth / 2;
    const my = el.clientHeight / 2;
    const k = Math.min(1.2, Math.max(0.015, v.k * f));
    v.x = mx - ((mx - v.x) * k) / v.k;
    v.y = my - ((my - v.y) * k) / v.k;
    v.k = k;
    apply();
  };

  // static layers (drawn once)
  const base = useMemo(
    () => (
      <>
        <g className="t-edges">
          {tree.edges.map(([a, b], i) => {
            if (!shown.has(a) || !shown.has(b)) return null;
            const p = byId.get(a)!;
            const q = byId.get(b)!;
            return <line key={i} x1={p[1]} y1={p[2]} x2={q[1]} y2={q[2]} />;
          })}
        </g>
        <g className="t-nodes">
          {nodes.map((n) => (
            <circle key={n[0]} data-id={n[0]} cx={n[1]} cy={n[2]} r={R[n[3]] ?? 16} className={"k-" + n[3]} />
          ))}
        </g>
      </>
    ),
    [tree, nodes, shown, byId],
  );

  const lit = (set: Set<number>, cl: string) => (
    <>
      <g className={"t-path " + cl}>
        {tree.edges.map(([a, b], i) => {
          if (!(set.has(a) || set.has(b)) || !((done.has(a) || set.has(a) || a === start) && (done.has(b) || set.has(b) || b === start))) return null;
          const p = byId.get(a);
          const q = byId.get(b);
          return p && q ? <line key={i} x1={p[1]} y1={p[2]} x2={q[1]} y2={q[2]} /> : null;
        })}
      </g>
      <g className={"t-lit " + cl}>
        {[...set].map((id) => {
          const n = byId.get(id);
          return n ? <circle key={id} data-id={id} cx={n[1]} cy={n[2]} r={(R[n[3]] ?? 16) + 6} /> : null;
        })}
      </g>
    </>
  );

  return (
    <div className="tree-wrap">
      <svg ref={svg} className="tree-svg">
        <g ref={g}>
          {base}
          {lit(later, "later")}
          {lit(done, "done")}
          {lit(next, "next")}
          {start && byId.get(start) && (
            <circle className="t-start" cx={byId.get(start)![1]} cy={byId.get(start)![2]} r={90} />
          )}
        </g>
      </svg>
      <div className="tree-tools">
        <button className="icon-btn" title="Aproximar" onClick={() => zoom(1.4)}><Plus size={16} /></button>
        <button className="icon-btn" title="Afastar" onClick={() => zoom(1 / 1.4)}><Minus size={16} /></button>
        <button className="icon-btn" title="Ir para os próximos pontos" onClick={() => focus(path.slice(Math.max(0, have - 4), have + 6).concat(start ? [] : []))}><Crosshair size={16} /></button>
      </div>
    </div>
  );
}

export function TreeModal({
  cls, ascendancy, path = [], level, onClose,
}: { cls?: ClassInfo; ascendancy?: string; path?: number[]; level?: number; onClose: () => void }) {
  const [tree, setTree] = useState<PassiveTree>();
  const [err, setErr] = useState<string>();
  const [hover, setHover] = useState<{ n: TreeNode; x: number; y: number } | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    loadTree().then(setTree, (e: Error) => setErr(e.message));
  }, []);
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
            <span><i className="dot later" /> depois</span>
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
              <p className="hint">Importe ou deixe a Central buscar uma build para ver o caminho aceso.</p>
            </>
          )}
        </aside>
      </div>
      {hover && (
        <div className="tree-tip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          <b>{hover.n[4] || "Ponto"}</b>
          {hover.n[5].map((s, i) => <span key={i}>{s}</span>)}
        </div>
      )}
    </Modal>
  );
}

/* ================================================================ equipment */

const SLOT_PT: Record<string, string> = {
  "Weapon 1": "Arma", "Weapon 2": "Mão secundária", Helmet: "Elmo", "Body Armour": "Peitoral", Gloves: "Luvas", Boots: "Botas",
  Amulet: "Amuleto", "Ring 1": "Anel", "Ring 2": "Anel", Belt: "Cinto", "Flask 1": "Frasco de vida", "Flask 2": "Frasco de mana",
  "Charm 1": "Talismã", "Charm 2": "Talismã", "Charm 3": "Talismã",
};
const AREA: Record<string, string> = {
  "Weapon 1": "w1", "Weapon 2": "w2", Helmet: "helm", Amulet: "amu", "Ring 1": "r1", "Body Armour": "body", "Ring 2": "r2",
  Gloves: "glo", Belt: "belt", Boots: "bts", "Flask 1": "f1", "Charm 1": "c1", "Charm 2": "c2", "Charm 3": "c3", "Flask 2": "f2",
};
const RARITY_PT: Record<string, string> = { UNIQUE: "Único", RARE: "Raro", MAGIC: "Mágico", NORMAL: "Normal", RELIC: "Relíquia" };
const itemKey = (it: BuildItem) => `${it.slot}|${it.name}|${it.base}`;

export function GearDoll({ stage, prev, areaLevel, openUrl }: { stage: BuildStage; prev?: BuildStage; areaLevel?: number; openUrl?: (t: string, u: string) => void }) {
  const [sel, setSel] = useState<string>("Weapon 1");
  const bySlot = new Map(stage.items.map((it) => [it.slot, it]));
  const old = new Set(prev?.items.map(itemKey) ?? []);
  const it = bySlot.get(sel) ?? stage.items[0];
  const drop = it?.dropLevel ?? it?.levelReq;
  const here = drop !== undefined && areaLevel !== undefined ? areaLevel >= drop : undefined;

  return (
    <div className="gear">
      <div className="doll">
        {Object.keys(AREA).map((slot) => {
          const x = bySlot.get(slot);
          const isNew = !!x && !!prev && !old.has(itemKey(x));
          return (
            <button
              key={slot}
              className={"slot " + AREA[slot] + (x ? " r-" + x.rarity.toLowerCase() : " empty") + (sel === slot ? " sel" : "") + (isNew ? " new" : "")}
              style={{ gridArea: AREA[slot] }}
              onClick={() => x && setSel(slot)}
              title={x ? `${SLOT_PT[slot]}: ${x.name}` : `${SLOT_PT[slot]}: livre`}
            >
              {x?.icon ? <img src={icon(x.icon)} alt="" loading="lazy" draggable={false} /> : <span className="slot-name">{SLOT_PT[slot]}</span>}
              {isNew && <em>novo</em>}
            </button>
          );
        })}
      </div>
      {it ? (
        <div className={"gear-info r-" + it.rarity.toLowerCase()}>
          <small>{SLOT_PT[it.slot] ?? it.slot}</small>
          <b>{it.name}</b>
          <span className="rar">
            {RARITY_PT[it.rarity] ?? it.rarity}
            {it.name !== it.base ? ` · ${it.base}` : ""}
            {it.levelReq ? ` · requer nível ${it.levelReq}` : ""}
          </span>
          {it.note && <p className="tip"><Sparkles size={13} /> {it.note}</p>}
          <h5><MapPinned size={13} /> Onde conseguir</h5>
          <p className="farm">
            {it.dropText ? (
              <>{it.dropText}</>
            ) : (
              <>
                {it.rarity === "UNIQUE" ? "Único: " : it.rarity === "RARE" ? `Um ${it.base} raro: ` : `Base ${it.base}: `}
                cai a partir de <b>{actOf(drop)}</b>{drop ? ` (área nível ${drop}+)` : ""}
                {it.rarity === "RARE" ? ", ou faça com Orbs de Regal/Exaltação numa base mágica." : "."}
              </>
            )}
            {here === true && <span className="ok"> <CheckCircle2 size={13} /> Já pode cair onde você está.</span>}
            {here === false && <span className="no"> <XCircle size={13} /> Ainda não cai na sua área.</span>}
          </p>
          {it.mods.length > 0 && (
            <>
              <h5><Search size={13} /> Procure estes atributos</h5>
              <ul className="mods">{it.mods.slice(0, 6).map((m, j) => <li key={j}>{m}</li>)}</ul>
            </>
          )}
          {!!it.runes?.length && (
            <>
              <h5><Gem size={13} /> Como equipar</h5>
              <p className="farm">Coloque nos encaixes: <b>{it.runes.join(", ")}</b>.</p>
            </>
          )}
          {openUrl && (
            <div className="row">
              <button className="link" onClick={() => openUrl(`Mercado: ${it.name}`, tradeUrl(it))}>Comprar no mercado</button>
            </div>
          )}
        </div>
      ) : (
        <p className="hint">Esta etapa não traz itens.</p>
      )}
    </div>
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

/* ================================================================ gems */

export function GemList({ stage, prev }: { stage: BuildStage; prev?: BuildStage }) {
  const old = new Set(prev?.groups.flatMap((g) => g.gems.map((x) => x.name)) ?? []);
  let unknown = 0;
  const groups = stage.groups
    .map((g) => {
      const gems = g.gems.filter((x) => {
        if (!x.name) unknown++;
        return !!x.name;
      });
      return { ...g, gems };
    })
    .filter((g) => g.gems.length);
  return (
    <div className="gem-groups">
      {groups.map((grp, i) => (
        <div key={i} className="gem-group">
          {grp.label && <small>{grp.label}</small>}
          {grp.gems.map((gem, j) => {
            const isNew = !!prev && !old.has(gem.name);
            return (
              <span key={j} className={"gem" + (j === 0 ? " main" : "") + (isNew ? " new" : "")}>
                {gem.icon && <img src={icon(gem.icon)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} />}
                {gem.name}
                {isNew && <em>novo</em>}
              </span>
            );
          })}
        </div>
      ))}
      {!groups.length && <p className="hint">Esta etapa não tem gemas.</p>}
      {unknown > 0 && <p className="hint">+{unknown} gemas novas da versão 1.0 que o guia ainda não nomeia.</p>}
    </div>
  );
}
