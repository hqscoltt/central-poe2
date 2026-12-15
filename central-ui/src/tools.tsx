import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  Compass,
  FastForward,
  Map as MapIcon,
  Route,
  Star,
  Target,
  CheckCircle2,
  ClipboardPaste,
  Coins,
  Download,
  ExternalLink,
  FolderOpen,
  Funnel,
  Gem,
  Import,
  MapPinned,
  Minus,
  Network,
  Plus,
  RefreshCw,
  Repeat,
  Sparkles,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  XCircle,
  Signpost,
} from "lucide-react";
import { CLASSES, type ClassInfo, type Def, type Stat } from "./data";
import { CharPicker, GearDoll, GearFocus, GemList, LangToggle, icon, RotationView, SkillList, TreeModal, stageIndex, useBuild, useChar, useGame, useLang } from "./game";
import { ITEM_GUIDE } from "./itemsguide";
import { LAYOUT_URL, WALKTHROUGH_URL, ZONE_MAPS, ZONES, zoneTips, type Zone } from "./zones";
import {
  bridge,
  useStored,
  type Economy,
  type FilterStatus,
  type GameState,
  type BuildItem,
  type BuildStage,
  type ImportedBuild,
  type Profile,
} from "./store";

const Panel = ({ children }: { children: ReactNode }) => <div className="home tool">{children}</div>;

const Head = ({ icon: Icon, title, sub }: { icon: typeof Gem; title: string; sub: string }) => (
  <header className="tool-head">
    <span className="hero-icon small"><Icon size={26} strokeWidth={1.25} /></span>
    <div>
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  </header>
);

const Err = ({ msg }: { msg?: string }) => (msg ? <p className="err"><AlertTriangle size={14} /> {msg}</p> : null);

/* ================================================================ leveling */

/** PoE2: no XP penalty while the gap is at most 3 + level/16 */
const safeGap = (lvl: number) => 3 + Math.floor(lvl / 16);

export function LevelingPanel({ profile, openUrl, openPlan }: { profile: Profile; openUrl: (t: string, u: string) => void; openPlan: () => void }) {
  const g = useGame();
  const ch = useChar(g);
  // the character's own class wins over the one chosen in the Central
  const cls = ch.cls ?? CLASSES.find((c) => c.id === profile.classId);
  const { build, loading, error, refresh } = useBuild(cls?.id ?? profile.classId);
  const [manual, setManual] = useStored<number | null>("planLevel", null);
  const [showTree, setShowTree] = useState(false);
  const [skillTab, setSkillTab] = useStored<"gems" | "rot">("skillTab", "gems");
  const level = manual ?? ch.level ?? 1;
  const stages = build?.stages?.length ? build.stages : [];
  const i = stageIndex(stages, level);
  const st = stages[i];
  const prev = stages[i - 1];
  const next = stages[i + 1];

  let verdict: ReactNode = null;
  if (ch.isLive && g.areaLevel && g.charLevel) {
    const gap = safeGap(g.charLevel);
    const diff = g.charLevel - g.areaLevel;
    verdict =
      diff > gap ? (
        <span className="pill warn" title="Você ganha menos experiência aqui. Avance para a próxima área."><TrendingUp size={13} /> Área fácil demais</span>
      ) : -diff > gap ? (
        <span className="pill bad" title="Volte uma área ou suba de nível antes."><AlertTriangle size={13} /> Área perigosa para o seu nível</span>
      ) : (
        <span className="pill good"><CheckCircle2 size={13} /> Nível ideal para esta área</span>
      );
  }

  return (
    <div className="home tool leveling">
      <section className="lv-bar card framed">
        <div className="lv-who">
          <MapPinned size={18} className="gold" />
          {g.found ? <CharPicker g={g} /> : (
            <button className="btn ghost small" onClick={() => bridge.chooseGameLog()}><FolderOpen size={14} /> Escolher o Client.txt</button>
          )}
          {ch.isLive && g.zone && <span className="lv-zone">{g.zone}{g.areaLevel ? ` · área ${g.areaLevel}` : ""}</span>}
          {verdict}
        </div>
        <div className="lv-level">
          <div className={"lv-badge" + (manual !== null ? " manual" : "")}>
            <small>Nível</small>
            <b>{level}</b>
          </div>
          <div className="lv-track">
            <div className="lv-range">
              <button className="lv-step" title="Um nível a menos" onClick={() => setManual(Math.max(1, level - 1))}><Minus size={12} strokeWidth={2.5} /></button>
              <div className="lv-rail">
                <input type="range" min={1} max={100} value={level} style={{ ["--p" as string]: `${level - 1}%` } as React.CSSProperties}
                  onChange={(e) => setManual(+e.target.value)} aria-label="Nível" />
                {stages.map((s, k) => (s.minLevel ?? 1) > 1 && (
                  <i key={k} className={"lv-mark" + (k === i ? " on" : "")} style={{ left: `calc(${((s.minLevel ?? 1) - 1) / 99} * (100% - 14px) + 7px)` }}
                    title={`${s.title}: nível ${s.minLevel}`} onClick={() => setManual(s.minLevel ?? 1)} />
                ))}
              </div>
              <button className="lv-step" title="Um nível a mais" onClick={() => setManual(Math.min(100, level + 1))}><Plus size={12} strokeWidth={2.5} /></button>
            </div>
            <small className="lv-mode">
              {manual !== null ? (
                <>Vendo o nível {level} · <button className="link" onClick={() => setManual(null)}>voltar ao personagem{ch.level ? ` (nv ${ch.level})` : ""}</button></>
              ) : ch.cur ? "Seguindo seu personagem · arraste para ver outro nível" : "Arraste para escolher o nível"}
            </small>
          </div>
        </div>
        <div className="lv-build">
          {loading && <span className="hint"><RefreshCw size={13} className="spin" /> Buscando a build do {cls?.namePt}…</span>}
          {error && !build && <Err msg={error} />}
          {build && (
            <span className="lv-build-name" title={build.source?.title}>
              <b>{build.auto ? build.source?.title.replace(/ for Path of Exile 2.*$/i, "").replace(/ - Path of Exile 2.*$/i, "") : "Sua build importada"}</b>
              {st && <small>Etapa: <b>{st.title}</b>{next ? ` · próxima no nv ${next.guessed ? "~" : ""}${next.minLevel}` : ""}</small>}
            </span>
          )}
          <LangToggle />
          <button className="btn gold small" onClick={() => setShowTree(true)} disabled={!st}><Network size={14} /> Árvore</button>
          {build?.source?.url && (
            <button className="btn ghost small" title={build.source.url} onClick={() => openUrl(`Guia: ${guideName(build)}`, build.source!.url)}>
              <BookOpen size={14} /> Ver guia
            </button>
          )}
          <button className="btn ghost small" onClick={openPlan}><Import size={14} /> Trocar build</button>
          {build && !build.auto && <button className="btn ghost small" onClick={() => refresh(true)}><Sparkles size={14} /> Usar a recomendada</button>}
          {build?.auto && <button className="icon-btn" title="Atualizar a build" onClick={() => refresh(true)}><RefreshCw size={14} /></button>}
        </div>
      </section>
      {ch.isLive && g.zone && <ZoneCard zone={g.zone} openUrl={openUrl} />}
      {st ? (
        <div className="lv-grid">
          <section className="card framed lv-gear">
            <h3><ShieldCheck size={15} /> Equipamento · nível {level}</h3>
            <GearDoll stage={st} prev={prev} areaLevel={ch.isLive ? g.areaLevel : undefined} openUrl={openUrl} />
            <GearFocus stage={st} cls={cls} />
          </section>
          <section className="card framed lv-skills">
            <div className="lv-tabs">
              <button className={skillTab === "gems" ? "on" : ""} onClick={() => setSkillTab("gems")}><Gem size={14} /> Skills e gemas</button>
              <button className={skillTab === "rot" ? "on" : ""} onClick={() => setSkillTab("rot")}><Repeat size={14} /> Rotação</button>
              <small>{st.title}</small>
            </div>
            <div className="lv-scroll">
              {skillTab === "rot" && build ? <RotationView build={build} stage={st} level={level} /> : <SkillList stage={st} prev={prev} level={level} />}
            </div>
          </section>
        </div>
      ) : (
        !loading && <p className="hint">Sem build ainda. Use “Trocar build” para importar uma, ou aguarde a Central buscar a recomendada.</p>
      )}
      {showTree && (
        <TreeModal cls={cls} ascendancy={build?.ascendancy} path={st?.passives ?? []} attrs={st?.attrs} level={level} onClose={() => setShowTree(false)} />
      )}
    </div>
  );
}
/* ================================================================ item check */

const STAT_NAME: Record<Stat, string> = { str: "Força", dex: "Destreza", int: "Inteligência" };
const STAT_RE: Record<Stat, RegExp> = { str: /Strength|Str\b/i, dex: /Dexterity|Dex\b/i, int: /Intelligence|Int\b/i };
const DEF_NAME: Record<Def, string> = { armour: "Armadura", evasion: "Evasão", es: "Energy Shield" };
const DEF_RE: Record<Def, RegExp> = { armour: /^Armour:/im, evasion: /^Evasion Rating:/im, es: /^Energy Shield:/im };
const WEAPONS: Record<string, RegExp> = {
  shadow: /Dagger|Claw/i,
  duelist: /Sword/i,
  ranger: /Bow\b|Bows/i,
  huntress: /Spear|Buckler/i,
  mercenary: /Crossbow/i,
  monk: /Quarterstaff|Quarterstaves/i,
  sorceress: /Staff|Staves|Wand/i,
  witch: /Sceptre|Wand|Staff|Staves/i,
  warrior: /Mace/i,
  druid: /Talisman/i,
};
const WEAPON_CLASSES = /Sword|Axe|Mace|Dagger|Claw|Bow|Crossbow|Spear|Flail|Quarterstaff|Quarterstaves|Staff|Staves|Wand|Sceptre|Talisman/i;

interface Check {
  ok: boolean | null;
  text: string;
}

export function analyzeItem(text: string, cls: ClassInfo): { name: string; checks: Check[]; score: number } | null {
  if (!/Item Class:|Rarity:/i.test(text)) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const rarityIdx = lines.findIndex((l) => /^Rarity:/i.test(l));
  const name = [lines[rarityIdx + 1], lines[rarityIdx + 2]].filter((l) => l && !/^-+$/.test(l)).join(" ");
  const itemClass = (text.match(/Item Class:\s*(.+)/i) ?? [])[1] ?? "";
  const checks: Check[] = [];

  if (WEAPON_CLASSES.test(itemClass)) {
    const fits = WEAPONS[cls.id]?.test(itemClass);
    checks.push({ ok: !!fits, text: fits ? `${itemClass}: arma do ${cls.namePt}.` : `${itemClass}: o ${cls.namePt} normalmente não usa esta arma.` });
  }

  const defs = (Object.keys(DEF_RE) as Def[]).filter((d) => DEF_RE[d].test(text));
  if (defs.length) {
    const good = defs.filter((d) => cls.wants.defs.includes(d));
    checks.push({
      ok: good.length > 0,
      text: good.length
        ? `Defesa certa para você: ${good.map((d) => DEF_NAME[d]).join(" + ")}.`
        : `Defesa de outra classe (${defs.map((d) => DEF_NAME[d]).join(" + ")}). Você usa ${cls.wants.defs.map((d) => DEF_NAME[d]).join(" + ")}.`,
    });
  }

  const req = lines.find((l) => /^Requires?:/i.test(l)) ?? "";
  const reqStats = (Object.keys(STAT_RE) as Stat[]).filter((s) => STAT_RE[s].test(req.replace(/Level \d+/i, "")));
  if (reqStats.length) {
    const foreign = reqStats.filter((s) => !cls.wants.stats.includes(s));
    checks.push({
      ok: foreign.length === 0,
      text: foreign.length
        ? `Pede ${foreign.map((s) => STAT_NAME[s]).join(" e ")}, que não é atributo principal do ${cls.namePt}.`
        : `Os requisitos combinam com seus atributos.`,
    });
  }

  const mods = lines.filter((l) => /^[+-]?\d|increased|reduced|more|less|Adds|Gain/i.test(l) && !/^(Requires|Item Level|Level|Quality)/i.test(l));
  const has = (re: RegExp) => mods.some((m) => re.test(m));
  if (has(/maximum Life/i)) checks.push({ ok: true, text: "Tem vida máxima: sempre bom." });
  if (has(/Resistance/i)) checks.push({ ok: true, text: "Tem resistência: ajuda a chegar nos 75%." });
  if (has(/Movement Speed/i)) checks.push({ ok: true, text: "Velocidade de movimento: ótimo em botas." });
  for (const s of cls.wants.stats) if (has(new RegExp(`to (${STAT_RE[s].source.split("|")[0]}|all Attributes)`, "i"))) checks.push({ ok: true, text: `Dá ${STAT_NAME[s]}, que você usa.` });
  if (has(/Physical Damage|Attack Speed|Critical/i) && WEAPON_CLASSES.test(itemClass)) checks.push({ ok: true, text: "Mods de dano na arma." });
  if (/^Corrupted$/m.test(text)) checks.push({ ok: null, text: "Item corrompido: não dá para mudar mais com moedas." });
  if (/^Unidentified$/m.test(text)) checks.push({ ok: null, text: "Item não identificado: use um Scroll of Wisdom para ver os mods." });

  const score = checks.reduce((n, c) => n + (c.ok === true ? 1 : c.ok === false ? -2 : 0), 0);
  return { name: name || itemClass || "Item", checks, score };
}

export function ItemCheckPanel({ profile }: { profile: Profile }) {
  const cls = CLASSES.find((c) => c.id === profile.classId) ?? CLASSES[0];
  const [text, setText] = useStored("itemText", "");
  const [err, setErr] = useState<string>();
  const result = text ? analyzeItem(text, cls) : null;

  const paste = async () => {
    const r = await bridge.readClipboard();
    if (!r.ok) return setErr(r.error);
    setErr(r.data.trim() ? undefined : "A área de transferência está vazia.");
    setText(r.data);
  };

  return (
    <Panel>
      <Head icon={ShieldCheck} title="Esse item serve?" sub={`Dica rápida para o seu ${cls.namePt}. Para comparar de verdade, cole o item no Path of Building.`} />
      <div className="cards">
        <section className="card framed">
          <h3><ClipboardPaste size={15} /> Como usar</h3>
          <ol className="steps">
            <li>No jogo, passe o mouse no item e aperte <kbd>Ctrl</kbd> + <kbd>C</kbd>.</li>
            <li>Volte aqui e clique em <b>Colar item</b>.</li>
          </ol>
          <button className="btn gold" onClick={paste}><ClipboardPaste size={16} /> Colar item</button>
          <Err msg={err} />
          <textarea className="item-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="…ou cole o texto do item aqui" spellCheck={false} />
        </section>
        <section className="card framed">
          <h3><ShieldCheck size={15} /> Resultado</h3>
          {!text && <p className="hint">Nenhum item ainda.</p>}
          {text && !result && <p className="err"><AlertTriangle size={14} /> Isso não parece um item copiado do jogo.</p>}
          {result && (
            <>
              <p className={"verdict " + (result.score >= 2 ? "good" : result.score >= 0 ? "warn" : "bad")}>
                {result.score >= 2 ? <CheckCircle2 size={16} /> : result.score >= 0 ? <AlertTriangle size={16} /> : <XCircle size={16} />}
                <span><b>{result.name}</b> — {result.score >= 2 ? "bom para você" : result.score >= 0 ? "pode servir, confira" : "provavelmente não é para você"}</span>
              </p>
              <ul className="checks">
                {result.checks.map((c) => (
                  <li key={c.text} className={c.ok === true ? "good" : c.ok === false ? "bad" : "info"}>
                    {c.ok === true ? <CheckCircle2 size={14} /> : c.ok === false ? <XCircle size={14} /> : <AlertTriangle size={14} />} {c.text}
                  </li>
                ))}
                {!result.checks.length && <li className="info"><AlertTriangle size={14} /> Não achei nada para avaliar neste item.</li>}
              </ul>
            </>
          )}
        </section>
      </div>
    </Panel>
  );
}

/* ================================================================ campaign (side menu) */

/** Every campaign area, act by act; follows the area the character is in, any area can be opened */
export function CampaignPanel({ openUrl }: { openUrl: (t: string, u: string) => void }) {
  const g = useGame();
  const [lang] = useLang();
  const en = lang === "en";
  const here = zoneTips(g.zone);
  const [act, setAct] = useState<number>(here?.act ?? 1);
  const [pick, setPick] = useState<string>();
  useEffect(() => { if (here) { setAct(here.act); setPick(undefined); } }, [here?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const acts = [...new Set(ZONES.map((z) => z.act))];
  const list = ZONES.filter((z) => z.act === act);
  const shown = ZONES.find((z) => z.name === pick) ?? (here?.act === act ? here : list[0]);
  return (
    <Panel>
      <Head icon={Signpost} title={en ? "Campaign" : "Campanha"} sub={en ? "What to do in each area and the fastest way through. Follows the area you are in." : "O que fazer em cada área e o caminho mais rápido. Acompanha a área em que você está."} />
      <div className="camp">
        <div className="camp-acts">
          {acts.map((a) => (
            <button key={a} className={"chip" + (a === act ? " on" : "")} onClick={() => { setAct(a); setPick(undefined); }}>{en ? "Act" : "Ato"} {a}</button>
          ))}
          {LAYOUT_URL[act] && (
            <button className="btn" onClick={() => openUrl(en ? `Map: Act ${act}` : `Mapa: Ato ${act}`, LAYOUT_URL[act])}>
              <MapIcon size={15} /> {en ? "Open the map of this act" : "Abrir o mapa deste ato"}
            </button>
          )}
        </div>
        <div className="camp-body">
          <ol className="camp-list">
            {list.map((z) => (
              <li key={z.name}>
                <button className={(z === shown ? "on" : "") + (z === here ? " here" : "")} onClick={() => setPick(z.name)}>
                  {z.name}{z === here && <small> · {en ? "you are here" : "você está aqui"}</small>}
                </button>
              </li>
            ))}
          </ol>
          <div className="camp-right">
            {shown && <ZoneTips z={shown} en={en} />}
            {shown && <ZoneMap z={shown} en={en} openUrl={openUrl} />}
          </div>
        </div>
        <p className="hint">
          {en ? "The maps change a little every time, so the route is a tendency, not a fixed path." : "Os mapas mudam um pouco a cada vez, então o caminho é uma tendência, não um trajeto fixo."}{" "}
          <button className="link" onClick={() => openUrl(en ? "Campaign walkthrough" : "Passo a passo da campanha", WALKTHROUGH_URL)}>{en ? "Full walkthrough (Maxroll)" : "Passo a passo completo (Maxroll)"}</button>
        </p>
      </div>
    </Panel>
  );
}

/** names of the pictures when they are parts of the area, not versions of it: [pt, en] */
const MAP_PARTS: Record<string, [string[], string[]]> = {
  "Ogham Manor": [["1º andar", "2º andar", "3º andar"], ["First floor", "Second floor", "Third floor"]],
  "The Hunting Grounds": [["Área", "Chefe"], ["Area", "Boss"]],
};

/** The map over the whole window; a click or Esc closes it */
function MapLightbox({ src, alt, en, onClose }: { src: string; alt: string; en: boolean; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return createPortal(
    <div className="camp-lightbox" onClick={onClose} title={en ? "Click or Esc to close" : "Clique ou Esc para fechar"}>
      <img src={src} alt={alt} />
      <span>{en ? "Click or Esc to close" : "Clique ou Esc para fechar"}</span>
    </div>,
    document.body,
  );
}

/** The map picture(s) of the area, by the Campaign Codex community (Mobalytics) */
function ZoneMap({ z, en, openUrl }: { z: Zone; en: boolean; openUrl: (t: string, u: string) => void }) {
  const pics = ZONE_MAPS[z.name] ?? [];
  const [n, setN] = useState(0);
  const [big, setBig] = useState(false);
  useEffect(() => setN(0), [z.name]);
  if (!pics.length) return <p className="hint">{en ? "No map for this area: it is short or a straight path." : "Sem mapa para esta área: ela é curta ou um caminho reto."}</p>;
  const src = pics[Math.min(n, pics.length - 1)];
  return (
    <div className="camp-map">
      <p className="camp-map-head">
        <MapIcon size={14} /> {en ? "Map of this area" : "Mapa desta área"}
        {pics.length > 1 && pics.map((_, k) => (
          <button key={k} className={"chip" + (k === n ? " on" : "")} onClick={() => setN(k)}>{MAP_PARTS[z.name]?.[en ? 1 : 0][k] ?? `${en ? "Version" : "Versão"} ${k + 1}`}</button>
        ))}
      </p>
      <img key={src} className="camp-map-img" src={src} alt={z.name} title={en ? "Click to enlarge" : "Clique para ampliar"} onClick={() => setBig(true)} />
      {big && <MapLightbox src={src} alt={z.name} en={en} onClose={() => setBig(false)} />}
      <small className="dim">
        {en ? "Map by the Campaign Codex community, on Mobalytics. The area changes a little every time: it may be mirrored." : "Mapa da comunidade Campaign Codex, no Mobalytics. A área muda um pouco a cada vez: pode vir espelhada."}{" "}
        <button className="link" onClick={() => LAYOUT_URL[z.act] && openUrl(en ? `Map: Act ${z.act}` : `Mapa: Ato ${z.act}`, LAYOUT_URL[z.act])}>{en ? "See the guide" : "Ver o guia"}</button>
      </small>
    </div>
  );
}

function ZoneTips({ z, en }: { z: Zone; en: boolean }) {
  const t = en ? z.en : z.pt;
  return (
    <div className="zone-body camp-tips">
      <h3>{z.name} <small>· {en ? "Act" : "Ato"} {z.act}</small></h3>
      <p className="zone-do"><Target size={14} /> <span><b>{en ? "Do:" : "Fazer:"}</b> {t.f}</span></p>
      {t.b && <p className="zone-bonus"><Star size={14} /> <span><b>{en ? "Don’t miss:" : "Não perca:"}</b> {t.b}</span></p>}
      {t.c && <p className="zone-path"><Route size={14} /> <span><b>{en ? "Fast route:" : "Caminho rápido:"}</b> {t.c}</span></p>}
      {t.p && <p className="zone-skip"><FastForward size={14} /> <span><b>{en ? "Can skip:" : "Pode pular:"}</b> {t.p}</span></p>}
    </div>
  );
}

/* ================================================================ loot filter */

/** "Nesta área": what to do in the campaign area the character is in, and how to cross it fast */
function ZoneCard({ zone, openUrl }: { zone: string; openUrl: (t: string, u: string) => void }) {
  const [lang] = useLang();
  const en = lang === "en";
  const [open, setOpen] = useStored<boolean>("zoneCardOpen", true);
  const z = zoneTips(zone);
  if (!z) return null; // towns, hideouts, endgame maps
  const t = en ? z.en : z.pt;
  return (
    <section className={"card zone-card" + (open ? "" : " closed")}>
      <button className="zone-head" onClick={() => setOpen(!open)}>
        <Compass size={15} className="gold" />
        <b>{en ? "In this area" : "Nesta área"}</b>
        <span className="zone-name">{z.name} · {en ? "Act" : "Ato"} {z.act}</span>
        <ChevronDown size={15} className="chev" />
      </button>
      {open && (
        <div className="zone-body">
          <p className="zone-do"><Target size={14} /> <span><b>{en ? "Do:" : "Fazer:"}</b> {t.f}</span></p>
          {t.b && <p className="zone-bonus"><Star size={14} /> <span><b>{en ? "Don\u2019t miss:" : "Não perca:"}</b> {t.b}</span></p>}
          {t.c && <p className="zone-path"><Route size={14} /> <span><b>{en ? "Fast route:" : "Caminho rápido:"}</b> {t.c}</span></p>}
          {t.p && <p className="zone-skip"><FastForward size={14} /> <span><b>{en ? "Can skip:" : "Pode pular:"}</b> {t.p}</span></p>}
          <p className="zone-foot">
            {LAYOUT_URL[z.act] && <button className="link" onClick={() => openUrl(en ? `Layouts: Act ${z.act}` : `Layouts: Ato ${z.act}`, LAYOUT_URL[z.act])}><MapIcon size={13} /> {en ? "See the area layouts" : "Ver os layouts das áreas"}</button>}
            <button className="link" onClick={() => openUrl(en ? "Campaign walkthrough" : "Passo a passo da campanha", WALKTHROUGH_URL)}><BookOpen size={13} /> {en ? "Full walkthrough" : "Passo a passo completo"}</button>
            <small>{en ? "The map changes a little every time: the route is a tendency." : "O mapa muda um pouco a cada vez: o caminho é uma tendência."} {en ? "Sources:" : "Fontes:"} Maxroll (havoc616), Campaign Codex.</small>
          </p>
        </div>
      )}
    </section>
  );
}

export function FilterPanel({ openUrl }: { openUrl: (t: string, u: string) => void }) {
  const [st, setSt] = useState<FilterStatus>();
  const [busy, setBusy] = useState<string>();
  const [err, setErr] = useState<string>();
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    bridge.filterStatus().then((r) => {
      if (r.ok) {
        setSt(r.data);
        if (r.data.installed) setAuto(r.data.installed.auto);
      } else setErr(r.error);
    });
  }, []);

  const install = async (file: string) => {
    setBusy(file);
    setErr(undefined);
    const r = await bridge.installFilter(file, auto);
    setBusy(undefined);
    if (r.ok) setSt(r.data);
    else setErr(`Não deu para baixar: ${r.error}`);
  };

  const inst = st?.installed;
  return (
    <Panel>
      <Head icon={Funnel} title="Filtro de loot NeverSink" sub="Destaca no chão o que vale a pena e esconde o lixo. A Central baixa e mantém atualizado." />
      <div className="cards">
        <section className="card framed">
          <h3><Download size={15} /> Escolha o filtro</h3>
          {st && !st.gameFolderFound && <p className="err"><AlertTriangle size={14} /> Ainda não achei a pasta do jogo em Documentos. Abra o jogo uma vez; a Central cria a pasta se precisar.</p>}
          <div className="filter-list">
            {st?.levels.map((l) => (
              <button key={l.file} className={"asc-card" + (inst?.file === l.file ? " selected" : "")} disabled={!!busy} onClick={() => install(l.file)}>
                <b>{l.name} {busy === l.file && <RefreshCw size={13} className="spin" />}</b>
                <small>{l.hint}</small>
              </button>
            ))}
          </div>
          <label className="switch">
            <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); bridge.setFilterAuto(e.target.checked).then((r) => r.ok && setSt(r.data)); }} />
            <span className="track"><i /></span>
            Atualizar sozinho quando sair versão nova
          </label>
          <Err msg={err} />
        </section>
        <section className="card framed">
          <h3><CheckCircle2 size={15} /> Depois de baixar</h3>
          {inst ? (
            <p className="verdict good"><CheckCircle2 size={16} /> Instalado: {st!.levels.find((l) => l.file === inst.file)?.name} ({inst.tag}), em {new Date(inst.installedAt).toLocaleString("pt-BR")}.</p>
          ) : (
            <p className="hint">Nenhum filtro baixado pela Central ainda.</p>
          )}
          <ol className="steps">
            <li>No jogo: <b>Opções → Game → Item Filter</b>.</li>
            <li>Escolha <b>NeverSink's filter 2</b> com o nome do nível que você baixou.</li>
            <li>Quando a Central atualizar o filtro, clique no botão de recarregar ao lado dele.</li>
          </ol>
          <div className="link-row">
            <button className="link" onClick={() => openUrl("Filtro de Loot", "https://www.pathofexile.com/item-filter/ladder/follower/type/PoE2")}>
              <ExternalLink size={14} /> Outra opção: seguir o filtro pelo site oficial
            </button>
          </div>
          {st && <p className="hint">Pasta: {st.dir}</p>}
        </section>
      </div>
    </Panel>
  );
}

/* ================================================================ build import */

/** The live part: picks the stage for the character's level and lists what to get next. */
/** "The Dagger Shadow Leveling Guide" without the site's " for Path of Exile 2…" ending. */
function guideName(build: ImportedBuild) {
  return (build.source?.title ?? "guia").replace(/ for Path of Exile 2.*$/i, "").replace(/ - Path of Exile 2.*$/i, "").trim();
}

function BuildPlan({ build, openUrl }: { build: ImportedBuild; openUrl: (t: string, u: string) => void }) {
  const stages = build.stages?.length ? build.stages : [{ title: "Build", minLevel: 1, groups: build.groups, items: [] }];
  const g = useGame();
  const [manual, setManual] = useStored<number | null>("planLevel", null);
  const [showTree, setShowTree] = useState(false);
  const auto = manual === null;
  const level = manual ?? g.charLevel ?? 1;
  const idx = stageIndex(stages, level);
  const st = stages[idx];
  const prev = stages[idx - 1];
  const next = stages[idx + 1];
  const cls = CLASSES.find((c) => c.name.toLowerCase() === build.className?.toLowerCase() || c.id === build.classId);

  return (
    <>
      <section className="card framed wide">
        <h3><MapPinned size={15} /> Seu nível</h3>
        <div className="lvl-row">
          <span className="lvl-num">{level}</span>
          <input type="range" min={1} max={100} value={level} onChange={(e) => setManual(+e.target.value)} aria-label="Nível do personagem" />
          {auto ? (
            <span className="pill on"><CheckCircle2 size={13} /> {g.charLevel ? `Seguindo ${g.charName ?? "seu personagem"}` : "Abra o jogo para eu seguir seu nível"}</span>
          ) : (
            <button className="btn ghost small" onClick={() => setManual(null)}><RefreshCw size={13} /> Seguir meu personagem</button>
          )}
          <button className="btn gold small" onClick={() => setShowTree(true)}><Network size={14} /> Árvore</button>
          {build.source?.url && (
            <button className="btn ghost small" title={build.source.url} onClick={() => openUrl(`Guia: ${guideName(build)}`, build.source!.url)}>
              <BookOpen size={14} /> Ver guia
            </button>
          )}
        </div>
        {stages.length > 1 && (
          <div className="stage-chips">
            {stages.map((s, i) => (
              <button key={i} className={"chip" + (i === idx ? " on" : "")} onClick={() => setManual(s.minLevel ?? 1)} title={s.guessed ? "Nível estimado: o título da etapa não diz o nível" : undefined}>
                {s.title} <i>nv {s.guessed ? "~" : ""}{s.minLevel ?? 1}+</i>
              </button>
            ))}
          </div>
        )}
        {g.zone && <p className="hint">Você está em <b>{g.zone}</b>{g.areaLevel ? ` (área nível ${g.areaLevel})` : ""}.</p>}
        {next && <p className="hint">Próxima etapa: <b>{next.title}</b> no nível {next.guessed ? "~" : ""}{next.minLevel}.</p>}
      </section>

      <section className="card framed wide">
        <h3><ShieldCheck size={15} /> Equipamento · {st.title}</h3>
        <GearDoll stage={st} prev={prev} areaLevel={g.areaLevel} openUrl={openUrl} />
      </section>

      <section className="card framed wide">
        <h3><Gem size={15} /> Gemas · {st.title}</h3>
        <GemList stage={st} prev={prev} level={level} />
      </section>
      {showTree && <TreeModal cls={cls} ascendancy={build.ascendancy} path={st.passives ?? []} attrs={st.attrs} level={level} onClose={() => setShowTree(false)} />}
    </>
  );
}
export function BuildPanel({ profile, onUseClass, openUrl }: { profile: Profile; onUseClass: (id: string, asc?: string) => void; openUrl: (t: string, u: string) => void }) {
  const [input, setInput] = useState("");
  const [build, setBuild] = useStored<ImportedBuild | null>("build", null);
  const [, setManual] = useStored<number | null>("planLevel", null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  const load = async (text: string) => {
    if (!text.trim()) return;
    if (/maxroll\.gg|poe\.ninja|poe2db/.test(text) && !/pobb\.in|pastebin/.test(text)) {
      setErr("Esse link é de site: lá, use o botão de exportar para o Path of Building, copie o código e cole aqui.");
      openUrl("Build", text.trim());
      return;
    }
    setBusy(true);
    setErr(undefined);
    const r = await bridge.importBuild(text);
    setBusy(false);
    if (r.ok) {
      setBuild(r.data);
      setManual(null);
    } else setErr(r.error);
  };

  const match = CLASSES.find((c) => c.name.toLowerCase() === build?.className?.toLowerCase());
  const asc = match?.ascendancies.find((a) => a.name.toLowerCase() === build?.ascendancy?.toLowerCase());

  return (
    <Panel>
      <Head icon={Import} title="Plano da build" sub="Cole uma build do Path of Building. A Central segue o seu nível e mostra as gemas e os itens certos para cada etapa, e onde conseguir." />
      <div className="cards">
        <section className="card framed">
          <h3><Import size={15} /> {build ? "Trocar build" : "Colar build"}</h3>
          <textarea className="item-text short" value={input} onChange={(e) => setInput(e.target.value)} placeholder="https://pobb.in/…  ou o código do Path of Building" spellCheck={false} />
          <div className="row">
            <button className="btn gold" disabled={busy} onClick={() => load(input)}>
              {busy ? <RefreshCw size={16} className="spin" /> : <Import size={16} />} Importar
            </button>
            <button className="btn ghost" onClick={async () => { const r = await bridge.readClipboard(); if (r.ok) { setInput(r.data); load(r.data); } }}>
              <ClipboardPaste size={16} /> Colar e importar
            </button>
          </div>
          <Err msg={err} />
          <p className="hint">Nos guias do Maxroll e do Mobalytics, use o botão do <b>Path of Building</b> para copiar o código. Builds com várias etapas (nível 1, 12, 30…) viram um plano completo.</p>
        </section>
        {build && (
          <section className="card framed">
            <h3><Gem size={15} /> {build.className ?? "Build"}{build.ascendancy ? ` · ${build.ascendancy}` : ""}</h3>
            {build.auto && <p className="hint">Build recomendada pela Central: {build.source?.title.replace(/ for Path of Exile 2.*$/i, "")} (Maxroll).</p>}
            <dl className="facts">
              <dt>Etapas</dt><dd>{build.stages?.length ?? 1}</dd>
              <dt>Nível final</dt><dd>{build.level ?? "—"}</dd>
            </dl>
            {match && match.id !== profile.classId && (
              <p className="verdict warn"><AlertTriangle size={16} /> Esta build é de {match.namePt}, mas seu personagem na Central é outro.
                <button className="btn ghost small" onClick={() => onUseClass(match.id, asc?.id)}>Usar {match.namePt}</button></p>
            )}
            <button className="link" onClick={() => setBuild(null)}><XCircle size={13} /> Remover build</button>
          </section>
        )}
        {build && <BuildPlan build={build} openUrl={openUrl} />}
      </div>
    </Panel>
  );
}
/* ================================================================ economy */

export function EconomyPanel({ openUrl }: { openUrl: (t: string, u: string) => void }) {
  const [league, setLeague] = useStored<string | undefined>("league", undefined);
  const [eco, setEco] = useState<Economy>();
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (lg?: string) => {
    setBusy(true);
    const r = await bridge.economy(lg);
    setBusy(false);
    if (r.ok) {
      setEco(r.data);
      setErr(undefined);
    } else setErr(`Não deu para buscar preços: ${r.error}`);
  }, []);

  useEffect(() => {
    load(league);
  }, [league, load]);

  const fmt = (v?: number) => (v === undefined ? "—" : v >= 100 ? Math.round(v).toLocaleString("pt-BR") : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
  const slug = (eco?.league ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

  return (
    <Panel>
      <Head icon={TrendingUp} title="Economia" sub="Preço das moedas na liga, pelo poe.ninja. Atualiza quando você abre." />
      <section className="card framed">
        <div className="row spread">
          <select value={eco?.league ?? ""} onChange={(e) => setLeague(e.target.value)}>
            {eco?.leagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <button className="icon-btn" title="Atualizar" onClick={() => load(league)}>
            <RefreshCw size={15} className={busy ? "spin" : ""} />
          </button>
        </div>
        <Err msg={err} />
        {eco && !eco.rows.length && !busy && (
          <p className="hint">Ainda não há preços para esta liga (no começo da liga leva algumas horas).
            <button className="link" onClick={() => openUrl("poe.ninja", `https://poe.ninja/poe2/economy/${slug}/currency`)}><ExternalLink size={13} /> Ver no poe.ninja</button></p>
        )}
        {!!eco?.rows.length && (
          <table className="prices">
            <thead><tr><th>Moeda</th><th>Valor ({eco.primary === "chaos" ? "Chaos" : eco.primary})</th><th>7 dias</th></tr></thead>
            <tbody>
              {eco.rows.slice(0, 30).map((r) => (
                <tr key={r.id}>
                  <td><span className="cur">{r.icon && <img src={r.icon} alt="" />}{r.name}</span></td>
                  <td>{fmt(r.value)}</td>
                  <td className={r.change === undefined ? "" : r.change >= 0 ? "up" : "down"}>
                    {r.change === undefined ? "" : <>{r.change >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {Math.round(r.change)}%</>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </Panel>
  );
}

/* ================================================================ item guide */

/** Every orb and rune with its picture and what it does, so the player learns them by sight. */
export function ItemGuidePanel() {
  const [q, setQ] = useState("");
  const [tab, setTab] = useStored<string>("itemGuideTab", ITEM_GUIDE[0].id);
  const query = q.trim().toLowerCase();
  const groups = query
    ? ITEM_GUIDE.map((g) => ({ ...g, items: g.items.filter((i) => [i.name, i.pt, i.on, i.does, i.weapon ?? "", i.armour ?? ""].join(" ").toLowerCase().includes(query)) })).filter((g) => g.items.length)
    : ITEM_GUIDE.filter((g) => g.id === tab);
  return (
    <Panel>
      <Head icon={Coins} title="Itens do jogo" sub="Orbs, fragmentos e runas: o desenho de cada um e o que ele faz." />
      <div className="ig-bar">
        {ITEM_GUIDE.map((g) => (
          <button key={g.id} className={"chip" + (!query && g.id === tab ? " on" : "")} onClick={() => { setTab(g.id); setQ(""); }}>{g.title}</button>
        ))}
        <input className="ig-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar (ex.: exalted, vida, gelo)" />
      </div>
      {groups.map((g) => (
        <section key={g.id} className="ig-group">
          {(query || groups.length > 1) && <h3>{g.title}</h3>}
          <p className="hint">{g.intro}</p>
          <div className="ig-list">
            {g.items.map((i) => (
              <article key={i.name} className="ig-item card framed">
                <img className="ig-icon" src={icon(i.icon)} alt="" loading="lazy" />
                <div className="ig-text">
                  <h4>{i.name} <small>{i.pt}</small></h4>
                  {i.weapon ? (
                    <ul className="ig-rune">
                      <li><b>Na arma:</b> {i.weapon}</li>
                      <li><b>Na armadura:</b> {i.armour}</li>
                    </ul>
                  ) : (
                    <>
                      <p><b>Usa em:</b> {i.on}</p>
                      <p>{i.does}</p>
                    </>
                  )}
                  {i.tip && <p className="ig-tip">{i.tip}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && <p className="hint">Nada encontrado para “{q}”.</p>}
      <p className="legal-note">Imagens: poe2db.tw. Os efeitos podem mudar com atualizações do jogo: passe o mouse no item dentro do jogo para conferir.</p>
    </Panel>
  );
}
