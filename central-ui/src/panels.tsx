import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { IDockviewPanelProps } from "dockview-react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ExternalLink,
  Keyboard,
  Languages,
  ListChecks,
  MapPinned,
  Network,
  Play,
  RefreshCw,
  ScrollText,
  Shield,
  Sparkles,
} from "lucide-react";
import {
  CHECKLIST,
  CLASSES,
  GOLDEN_RULES,
  SITES,
  classArtUrl,
  classBuildsUrl,
  classDbUrl,
  classGuideUrl,
} from "./data";
import { Difficulty } from "./Onboarding";
import { bridge, useChecks, useStored, type ImportedBuild, type Profile } from "./store";
import { CharPicker, TrailerModal, TreeModal, stageIndex, useBuild, useChar, useGame } from "./game";

export interface AppActions {
  profile: Profile;
  openSite: (id: string) => void;
  openGuide: () => void;
  openUrl: (title: string, url: string) => void;
  editProfile: () => void;
  setClass: (classId: string, ascendancyId?: string) => void;
  openPlan: () => void;
  openLeveling: () => void;
}

export const AppContext = createContext<AppActions | null>(null);
const useApp = () => useContext(AppContext)!;

/* ------------------------------------------------------------------ Home */

export function HomePanel() {
  const app = useApp();
  const [checks, toggle] = useChecks();
  const profileCls = CLASSES.find((c) => c.id === app.profile.classId) ?? CLASSES[0];
  const done = CHECKLIST.filter((_, i) => checks[i]).length;
  const g = useGame();
  const ch = useChar(g);
  // the character in the game decides the class shown here; the profile is the fallback
  const cls = ch.cls ?? profileCls;
  const gameCls = ch.cls;
  const asc = cls.ascendancies.find((a) => a.id === app.profile.ascendancyId || a.name === ch.cur?.cls);
  const [media, setMedia] = useState<"trailer" | "tree" | null>(null);
  const { build } = useBuild(cls.id);
  const [manual] = useStored<number | null>("planLevel", null);
  const level = manual ?? ch.level ?? 1;
  const usable = build && (!build.auto || build.classId === cls.id) ? build : null;
  const stage = usable?.stages?.length ? usable.stages[stageIndex(usable.stages, level)] : undefined;

  return (
    <div className="home has-art">
      <div className="home-art" style={{ backgroundImage: `url("${classArtUrl(cls)}")` }} />
      <section className="hero card framed">
        <span className="hero-art" style={{ backgroundImage: `url("${classArtUrl(cls)}")` }} />
        <span className="portrait" style={{ backgroundImage: `url("${classArtUrl(cls)}")` }} title={cls.namePt} />
        <div className="hero-text">
          <small className="eyebrow">{ch.isLive ? "No jogo agora" : ch.cur ? "Personagem escolhido" : "Seu personagem"}</small>
          <h2>{ch.cur?.name ?? app.profile.charName ?? `Meu ${cls.namePt}`}</h2>
          {ch.chars.length > 1 && <CharPicker g={g} />}
          <p>
            {cls.namePt} ({cls.name}){asc ? ` · ${asc.name}` : " · ascendência a escolher"}
            {ch.level ? ` · nível ${ch.level}` : ""}
          </p>
          {ch.isLive && g.zone && <p className="hero-zone"><MapPinned size={13} /> {g.zone}{g.areaLevel ? ` (área ${g.areaLevel})` : ""}</p>}
          <Difficulty level={cls.difficulty} />
        </div>
        <div className="hero-actions">
          <button className="btn gold" onClick={app.openLeveling}>
            <MapPinned size={16} /> Meu leveling
          </button>
          <button className="btn ghost" onClick={() => setMedia("trailer")}>
            <Play size={15} fill="currentColor" /> Trailer
          </button>
          <button className="btn ghost" onClick={() => setMedia("tree")}>
            <Network size={15} /> Árvore
          </button>
          <button className="btn ghost" onClick={app.editProfile}>
            Trocar classe
          </button>
        </div>
      </section>
      {gameCls && gameCls.id !== profileCls.id && (
        <p className="verdict warn mismatch">
          <AlertTriangle size={16} /> Você está com {ch.cur?.name} ({gameCls.namePt}), mas os guias da Central estão em {profileCls.namePt}.
          <button className="btn ghost small" onClick={() => app.setClass(gameCls.id, gameCls.ascendancies.find((a) => a.name === ch.cur?.cls)?.id)}>
            Usar {gameCls.namePt}
          </button>
        </p>
      )}
      {media === "trailer" && <TrailerModal cls={cls} onClose={() => setMedia(null)} />}
      {media === "tree" && (
        <TreeModal cls={cls} ascendancy={usable?.ascendancy ?? asc?.name} path={stage?.passives ?? []} attrs={stage?.attrs} level={level} onClose={() => setMedia(null)} />
      )}
      <div className="cards">
        <section className="card framed">
          <h3><Sparkles size={15} /> Como o {cls.namePt} joga</h3>
          <p>{cls.style}</p>
          <dl className="facts">
            <dt>Armas</dt><dd>{cls.weapons}</dd>
            <dt>Atributos</dt><dd>{cls.attributes}</dd>
            <dt>Defesa</dt><dd>{cls.defense}</dd>
          </dl>
          <div className="link-row">
            <button className="link" onClick={() => app.openUrl(`${cls.name} no poe2db`, classDbUrl(cls))}>
              <Network size={14} /> Habilidades e ascendências do {cls.namePt} (poe2db)
            </button>
          </div>
        </section>

        <section className="card framed">
          <h3><Shield size={15} /> Recomendações</h3>
          <ul>
            {cls.tips.map((t) => <li key={t}>{t}</li>)}
            {asc && <li><b>{asc.name}:</b> {asc.summary}</li>}
          </ul>
          <div className="link-row">
            <button className="link" onClick={app.openGuide}>
              <BookOpen size={14} /> {cls.guide ? cls.guide.title : `Guias de ${cls.namePt} no Maxroll`}
            </button>
            {cls.guide && (
              <button className="link" onClick={() => app.openUrl(`Builds de ${cls.namePt}`, classBuildsUrl(cls))}>
                <ScrollText size={14} /> Todas as builds de {cls.namePt}
              </button>
            )}
          </div>
        </section>

        <section className="card framed">
          <h3><ListChecks size={15} /> Antes de jogar</h3>
          <div className="progress" aria-label={`${done} de ${CHECKLIST.length}`}>
            <i style={{ width: `${(100 * done) / CHECKLIST.length}%` }} />
          </div>
          {CHECKLIST.map((item, i) => (
            <button key={item} className={"check" + (checks[i] ? " done" : "")} onClick={() => toggle(i)}>
              <span className="box">{checks[i] && <Check size={12} strokeWidth={3} />}</span>
              <span className="label">{item}</span>
            </button>
          ))}
        </section>

        <section className="card framed">
          <h3><Keyboard size={15} /> Ver preço de item</h3>
          <ul>
            <li>No jogo, passe o mouse no item e aperte <kbd>Ctrl</kbd> + <kbd>D</kbd>.</li>
            <li><kbd>Shift</kbd> + <kbd>Espaço</kbd> abre o painel por cima do jogo. A engrenagem lá dentro escolhe a liga.</li>
            <li>O jogo precisa estar em <b>Tela cheia em janela</b>.</li>
            <li>Fechou esta janela? Dois cliques no ícone perto do relógio do Windows.</li>
          </ul>
        </section>

        <section className="card framed">
          <h3><Shield size={15} /> Regras de ouro</h3>
          <ul>{GOLDEN_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
        </section>

        <section className="card framed">
          <h3><ScrollText size={15} /> Sites</h3>
          <div className="site-list">
            {SITES.map((s) => {
              const SIcon = s.icon;
              return (
                <button key={s.id} className="site-btn" onClick={() => app.openSite(s.id)}>
                  <SIcon size={18} strokeWidth={1.5} />
                  <span><b>{s.title}</b><small>{s.hint}</small></span>
                </button>
              );
            })}
          </div>
          <p className="hint">Dica: arraste as abas das janelas para os lados para ver dois sites ao mesmo tempo.</p>
        </section>
      </div>
      <p className="legal-note">Central PoE2 é um projeto de fã, gratuito. This product isn't affiliated with or endorsed by Grinding Gear Games in any way. Path of Exile é marca da Grinding Gear Games.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ Site (webview) */

interface WebviewTag extends HTMLElement {
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  getURL(): string;
  loadURL(url: string): Promise<void>;
}

/* Google Translate proxy: https://www.site.com/a → https://www-site-com.translate.goog/a?_x_tr_… */
const TR_SUFFIX = ".translate.goog";
export function isTranslated(url: string) {
  try {
    return new URL(url).hostname.endsWith(TR_SUFFIX);
  } catch {
    return false;
  }
}
export function toTranslated(url: string) {
  const u = new URL(url);
  if (u.hostname.endsWith(TR_SUFFIX)) return url;
  u.hostname = u.hostname.replace(/-/g, "--").replace(/\./g, "-") + TR_SUFFIX;
  u.searchParams.set("_x_tr_sl", "auto");
  u.searchParams.set("_x_tr_tl", "pt");
  u.searchParams.set("_x_tr_hl", "pt-BR");
  u.searchParams.set("_x_tr_pto", "wapp");
  return u.toString();
}
export function toOriginal(url: string) {
  const u = new URL(url);
  if (!u.hostname.endsWith(TR_SUFFIX)) return url;
  const h = u.hostname.slice(0, -TR_SUFFIX.length);
  u.hostname = h.replace(/--/g, "\u0000").replace(/-/g, ".").replace(/\u0000/g, "-");
  for (const k of [...u.searchParams.keys()]) if (k.startsWith("_x_tr_")) u.searchParams.delete(k);
  return u.toString();
}

export function SitePanel({ params, api }: IDockviewPanelProps<{ url: string }>) {
  const ref = useRef<WebviewTag>(null);
  const [loading, setLoading] = useState(true);
  const [nav, setNav] = useState({ back: false, forward: false });
  // the first URL only: later pages are remembered in the panel params
  // (saved with the layout) without reloading the webview
  const [startUrl] = useState(params.url);
  const [currentUrl, setCurrentUrl] = useState(params.url);

  useEffect(() => {
    const wv = ref.current;
    if (!wv) return;
    const update = () => {
      try {
        setNav({ back: wv.canGoBack(), forward: wv.canGoForward() });
        const url = wv.getURL();
        setCurrentUrl(url);
        if (url && url.startsWith("http") && url !== params.url) api.updateParameters({ url });
      } catch {
        /* not ready yet */
      }
    };
    const start = () => setLoading(true);
    const stop = () => {
      setLoading(false);
      update();
    };
    wv.addEventListener("did-start-loading", start);
    wv.addEventListener("did-stop-loading", stop);
    wv.addEventListener("did-navigate-in-page", update);
    return () => {
      wv.removeEventListener("did-start-loading", start);
      wv.removeEventListener("did-stop-loading", stop);
      wv.removeEventListener("did-navigate-in-page", update);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const translated = isTranslated(currentUrl);
  const original = translated ? toOriginal(currentUrl) : currentUrl;
  let host = "";
  try {
    host = new URL(original).host.replace(/^www\./, "");
  } catch {
    /* ignore */
  }

  return (
    <div className="site">
      <div className="site-bar">
        <button className="icon-btn" title="Voltar" disabled={!nav.back} onClick={() => ref.current?.goBack()}>
          <ArrowLeft size={16} />
        </button>
        <button className="icon-btn" title="Avançar" disabled={!nav.forward} onClick={() => ref.current?.goForward()}>
          <ArrowRight size={16} />
        </button>
        <button className="icon-btn" title="Recarregar" onClick={() => ref.current?.reload()}>
          <RefreshCw size={15} className={loading ? "spin" : ""} />
        </button>
        <span className="site-host" title={original}>{host}{translated && <em> · traduzido</em>}</span>
        <button
          className={"tr-btn" + (translated ? " on" : "")}
          title={translated ? "Voltar ao site original (sem tradução)" : "Traduzir esta página para português (Google Tradutor). Login e compras funcionam melhor no original."}
          onClick={() => ref.current?.loadURL(translated ? toOriginal(currentUrl) : toTranslated(currentUrl))}
        >
          <Languages size={15} /> {translated ? "Original" : "Traduzir"}
        </button>
        <button className="icon-btn" title="Abrir no navegador" onClick={() => bridge.openExternal(original)}>
          <ExternalLink size={15} />
        </button>
      </div>
      <div className="site-view">
        <webview ref={ref as never} src={startUrl} partition="persist:central-sites" className="webview" />
        {/* a site page swallows mouse/drag events; this sheet covers it while windows are moved */}
        <div className="drag-shield" />
      </div>
    </div>
  );
}
