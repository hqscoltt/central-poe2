import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { IDockviewPanelProps } from "dockview-react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ExternalLink,
  Keyboard,
  ListChecks,
  RefreshCw,
  ScrollText,
  Shield,
  Sparkles,
} from "lucide-react";
import { CHECKLIST, CLASSES, GOLDEN_RULES, SITES, classBuildsUrl, classGuideUrl } from "./data";
import { Difficulty } from "./Onboarding";
import { bridge, useChecks, type Profile } from "./store";

export interface AppActions {
  profile: Profile;
  openSite: (id: string) => void;
  openGuide: () => void;
  openUrl: (title: string, url: string) => void;
  editProfile: () => void;
}

export const AppContext = createContext<AppActions | null>(null);
const useApp = () => useContext(AppContext)!;

/* ------------------------------------------------------------------ Home */

export function HomePanel() {
  const app = useApp();
  const [checks, toggle] = useChecks();
  const cls = CLASSES.find((c) => c.id === app.profile.classId) ?? CLASSES[0];
  const asc = cls.ascendancies.find((a) => a.id === app.profile.ascendancyId);
  const done = CHECKLIST.filter((_, i) => checks[i]).length;
  const Icon = cls.icon;

  return (
    <div className="home">
      <section className="hero card framed">
        <span className="hero-icon">
          <Icon size={40} strokeWidth={1.25} />
        </span>
        <div className="hero-text">
          <small className="eyebrow">Seu personagem</small>
          <h2>{app.profile.charName ?? `Meu ${cls.namePt}`}</h2>
          <p>
            {cls.namePt} ({cls.name}){asc ? ` · ${asc.name}` : " · ascendência a escolher"}
          </p>
          <Difficulty level={cls.difficulty} />
        </div>
        <div className="hero-actions">
          <button className="btn gold" onClick={app.openGuide}>
            <BookOpen size={16} /> Abrir guia da classe
          </button>
          <button className="btn ghost" onClick={app.editProfile}>
            Trocar classe
          </button>
        </div>
      </section>

      <div className="cards">
        <section className="card framed">
          <h3><Sparkles size={15} /> Como o {cls.namePt} joga</h3>
          <p>{cls.style}</p>
          <dl className="facts">
            <dt>Armas</dt><dd>{cls.weapons}</dd>
            <dt>Atributos</dt><dd>{cls.attributes}</dd>
            <dt>Defesa</dt><dd>{cls.defense}</dd>
          </dl>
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

  let host = "";
  try {
    host = new URL(currentUrl).host.replace(/^www\./, "");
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
        <span className="site-host" title={currentUrl}>{host}</span>
        <button className="icon-btn" title="Abrir no navegador" onClick={() => bridge.openExternal(currentUrl)}>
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
