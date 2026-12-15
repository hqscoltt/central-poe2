import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type DockviewTheme,
  type IDockviewHeaderActionsProps,
} from "dockview-react";
import {
  BookOpen,
  Funnel,
  House,
  Import,
  MapPinned,
  ShieldCheck,
  TrendingUp,
  LayoutGrid,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PictureInPicture2,
  Play,
  UserCog,
  Signpost,
  Coins,
} from "lucide-react";
import { CLASSES, SITES, classGuideUrl } from "./data";
import { Onboarding } from "./Onboarding";
import poe2Icon from "./poe2-icon.png";
import { NotificationBell } from "./Bell";
import { AppContext, HomePanel, SitePanel, type AppActions } from "./panels";
import { BuildPanel, CampaignPanel, EconomyPanel, FilterPanel, ItemCheckPanel, ItemGuidePanel, LevelingPanel } from "./tools";
import { bridge, clearLayout, readLayout, saveLayout, useProfile, useSidebarPinned } from "./store";

const theme: DockviewTheme = { name: "central", className: "dockview-theme-central" };

const useA = () => useContext(AppContext)!;
const components = {
  home: HomePanel,
  site: SitePanel,
  "t-leveling": () => { const a = useA(); return <LevelingPanel profile={a.profile} openUrl={a.openUrl} openPlan={a.openPlan} />; },
  "t-campaign": () => <CampaignPanel openUrl={useA().openUrl} />,
  "t-item": () => <ItemCheckPanel profile={useA().profile} />,
  "t-items-guide": () => <ItemGuidePanel />,
  "t-filter": () => <FilterPanel openUrl={useA().openUrl} />,
  "t-build": () => { const a = useA(); return <BuildPanel profile={a.profile} openUrl={a.openUrl} onUseClass={a.setClass} />; },
  "t-economy": () => <EconomyPanel openUrl={useA().openUrl} />,
};

const TOOLS = [
  { id: "t-leveling", title: "Leveling", hint: "Onde você está no jogo", icon: MapPinned },
  { id: "t-campaign", title: "Campanha", hint: "O que fazer em cada área", icon: Signpost },
  { id: "t-item", title: "Esse item serve?", hint: "Confere para a sua classe", icon: ShieldCheck },
  { id: "t-items-guide", title: "Itens do jogo", hint: "Orbs e runas: o que cada um faz", icon: Coins },
  { id: "t-filter", title: "Filtro de Loot", hint: "Instalar o NeverSink", icon: Funnel },
  { id: "t-build", title: "Plano da build", hint: "O que buscar no seu nível", icon: Import },
  { id: "t-economy", title: "Economia", hint: "Preço das moedas", icon: TrendingUp },
];

function Watermark() {
  return (
    <div className="watermark">
      <LayoutGrid size={42} strokeWidth={1} />
      <p>Escolha algo no menu ao lado para abrir uma janela.</p>
    </div>
  );
}

function GroupActions({ containerApi, group, location }: IDockviewHeaderActionsProps) {
  const [maximized, setMaximized] = useState(group.api.isMaximized());
  useEffect(() => {
    const d = containerApi.onDidMaximizedGroupChange(() => setMaximized(group.api.isMaximized()));
    return () => d.dispose();
  }, [containerApi, group]);
  const inGrid = (location?.type ?? "grid") === "grid";
  return (
    <div className="group-actions">
      {inGrid && (
        <button
          className="icon-btn"
          title="Destacar (janela flutuante)"
          onClick={() => containerApi.addFloatingGroup(group, { width: 720, height: 480 })}
        >
          <PictureInPicture2 size={14} />
        </button>
      )}
      {inGrid && (
        <button
          className="icon-btn"
          title={maximized ? "Restaurar" : "Maximizar"}
          onClick={() => (maximized ? group.api.exitMaximized() : group.api.maximize())}
        >
          {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      )}
    </div>
  );
}

/** Webviews swallow the mouse, so while the user drags or resizes a window
 * we make them ignore pointer events (see .dv-busy in styles.css). */
function useBusyWhileDragging() {
  useEffect(() => {
    const on = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest(".dv-tabs-and-actions-container, .dv-sash, .dv-floating-titlebar, .dv-resize-handle, .dv-resize-container"))
        document.body.classList.add("dv-busy");
    };
    const off = () => document.body.classList.remove("dv-busy");
    document.addEventListener("pointerdown", on, true);
    document.addEventListener("dragstart", () => document.body.classList.add("dv-busy"), true);
    for (const ev of ["pointerup", "dragend", "drop"]) window.addEventListener(ev, off, true);
    return () => {
      document.removeEventListener("pointerdown", on, true);
      for (const ev of ["pointerup", "dragend", "drop"]) window.removeEventListener(ev, off, true);
    };
  }, []);
}

export function App() {
  const [profile, setProfile] = useProfile();
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState<string | undefined>("home");
  const apiRef = useRef<DockviewApi | null>(null);
  useBusyWhileDragging();

  // Side menu: closed (icons only) unless pinned; opens over the content while
  // the mouse is on it, closes shortly after the mouse leaves.
  const [pinned, setPinned] = useSidebarPinned();
  const [hoverOpen, setHoverOpen] = useState(false);
  const hoverTimer = useRef<number | undefined>(undefined);
  const hover = useCallback((inside: boolean) => {
    window.clearTimeout(hoverTimer.current);
    // never pop open while a window is being dragged
    if (inside && document.body.classList.contains("dv-busy")) return;
    hoverTimer.current = window.setTimeout(() => setHoverOpen(inside), inside ? 120 : 280);
  }, []);

  const cls = CLASSES.find((c) => c.id === profile?.classId);

  const open = useCallback((id: string, title: string, component: string, url?: string) => {
    const api = apiRef.current;
    if (!api) return;
    const existing = api.getPanel(id);
    if (existing) {
      existing.api.setActive();
      return;
    }
    api.addPanel({
      id,
      title,
      component,
      params: url ? { url } : {},
      renderer: "always",
    });
  }, []);

  const openHome = useCallback(() => open("home", "Início", "home"), [open]);
  const openGuide = useCallback(() => {
    if (!cls) return;
    open("guide", `Guia ${cls.namePt}`, "site", classGuideUrl(cls));
  }, [cls, open]);
  const openSite = useCallback(
    (id: string) => {
      const s = SITES.find((x) => x.id === id);
      if (s) open(s.id, s.title, "site", s.url);
    },
    [open],
  );
  const openUrl = useCallback(
    (title: string, url: string) => open("url:" + url, title, "site", url),
    [open],
  );

  const resetLayout = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    clearing.current = true;
    api.clear();
    clearing.current = false;
    clearLayout();
    openHome();
  }, [openHome]);

  const onReady = useCallback(
    (e: DockviewReadyEvent) => {
      apiRef.current = e.api;
      const saved = readLayout();
      let restored = false;
      if (saved) {
        try {
          e.api.fromJSON(saved as never);
          restored = e.api.panels.length > 0;
        } catch {
          clearLayout();
        }
      }
      // tabs saved by an older version keep their old names: use the current ones
      for (const tl of TOOLS) e.api.getPanel(tl.id)?.api.setTitle(tl.title);
      if (!restored) {
        e.api.addPanel({ id: "home", title: "Início", component: "home", renderer: "always" });
      }
      let timer: number | undefined;
      e.api.onDidLayoutChange(() => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => saveLayout(e.api.toJSON()), 400);
      });
      e.api.onDidActivePanelChange((ev) => setActive(ev.panel?.id));
      setActive(e.api.activePanel?.id);
      // remember closed tabs for Ctrl+Shift+T
      e.api.onDidRemovePanel((p) => {
        if (clearing.current) return;
        closed.current.push({ id: p.id, title: p.title ?? "", component: p.view.contentComponent, params: (p.params ?? {}) as Record<string, unknown> });
        if (closed.current.length > 20) closed.current.shift();
      });
    },
    [],
  );

  const closed = useRef<{ id: string; title: string; component: string; params: Record<string, unknown> }[]>([]);
  const clearing = useRef(false);
  const tabKey = useCallback((k: string) => {
    const api = apiRef.current;
    if (!api) return;
    if (k === "close") {
      const p = api.activePanel;
      if (p) api.removePanel(p);
    } else if (k === "reopen") {
      const c = closed.current.pop();
      if (!c) return;
      if (api.getPanel(c.id)) api.getPanel(c.id)?.api.setActive();
      else api.addPanel({ id: c.id, title: c.title, component: c.component, params: c.params, renderer: "always" });
    } else if (k === "next" || k === "prev") {
      const g = api.activeGroup;
      if (!g || g.panels.length < 2) return;
      const i = g.panels.findIndex((x) => x.id === g.activePanel?.id);
      g.panels[(i + (k === "next" ? 1 : g.panels.length - 1)) % g.panels.length].api.setActive();
    }
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      const key = k === "w" && !e.shiftKey ? "close" : k === "t" && e.shiftKey ? "reopen" : k === "tab" ? (e.shiftKey ? "prev" : "next") : undefined;
      if (!key) return;
      e.preventDefault();
      tabKey(key);
    };
    // middle click on a tab closes it
    const onAux = (e: MouseEvent) => {
      if (e.button !== 1) return;
      const tab = (e.target as HTMLElement).closest(".dv-tab");
      if (!tab) return;
      e.preventDefault();
      const api = apiRef.current;
      const group = api?.groups.find((g) => g.element.contains(tab));
      const tabs = group ? [...group.element.querySelectorAll(".dv-tab")] : [];
      const p = group?.panels[tabs.indexOf(tab)];
      if (api && p) api.removePanel(p);
    };
    const noScroll = (e: MouseEvent) => { if (e.button === 1 && (e.target as HTMLElement).closest(".dv-tab")) e.preventDefault(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("auxclick", onAux);
    window.addEventListener("mousedown", noScroll);
    const off = bridge.onTabKey(tabKey);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("auxclick", onAux); window.removeEventListener("mousedown", noScroll); off(); };
  }, [tabKey]);

  const actions: AppActions | null = useMemo(
    () =>
      profile
        ? {
            profile,
            openSite,
            openGuide,
            openUrl,
            editProfile: () => setEditing(true),
            openPlan: () => open("t-build", "Plano da build", "t-build"),
            openLeveling: () => open("t-leveling", "Leveling", "t-leveling"),
            setClass: (classId: string, ascendancyId?: string) => {
              setProfile({ ...profile, classId, ascendancyId });
              apiRef.current?.getPanel("guide")?.api.close();
            },
          }
        : null,
    [profile, openSite, openGuide, openUrl, setProfile],
  );

  if (!profile || editing || !actions) {
    return (
      <div className="app-onboarding">
        <Onboarding
          initial={profile}
          onCancel={profile ? () => setEditing(false) : undefined}
          onDone={(p) => {
            const changed = p.classId !== profile?.classId;
            setProfile(p);
            setEditing(false);
            // the class guide tab belongs to the old class: close it
            if (changed) apiRef.current?.getPanel("guide")?.api.close();
          }}
        />
      </div>
    );
  }

  const NavBtn = ({
    id,
    label,
    hint,
    icon: Icon,
    onClick,
  }: {
    id: string;
    label: string;
    hint: string;
    icon: typeof House;
    onClick: () => void;
  }) => (
    <button className={"nav" + (active === id ? " active" : "")} onClick={onClick} title={`${label}: ${hint}`}>
      <span className="ico"><Icon size={18} strokeWidth={1.5} /></span>
      <span className="txt"><b>{label}</b><small>{hint}</small></span>
    </button>
  );

  const expanded = pinned || hoverOpen;

  return (
    <AppContext.Provider value={actions}>
      <div className={"shell" + (pinned ? " pinned" : "")}>
        <div className="side-slot" />
        {/* Every row keeps its icon at the same x: closing the menu only clips the right side. */}
        <aside
          className={"sidebar" + (expanded ? " expanded" : " collapsed") + (!pinned && hoverOpen ? " floating" : "")}
          onMouseEnter={() => hover(true)}
          onMouseLeave={() => hover(false)}
        >
          <button
            className="pin-btn"
            onClick={() => {
              setPinned(!pinned);
              setHoverOpen(false);
            }}
            title={pinned ? "Recolher o menu (abre ao passar o mouse)" : "Deixar o menu sempre aberto"}
          >
            {pinned ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
          </button>
          <div className="crest">
            <img className="game-logo" src={poe2Icon} alt="Path of Exile 2" draggable={false} />
            <div className="crest-text">
              <h1>Central PoE2</h1>
              <p>{profile.charName ?? cls?.namePt}</p>
            </div>
          </div>
          <nav>
            <NotificationBell />
            <NavBtn id="home" label="Início" hint="Seu painel" icon={House} onClick={openHome} />
            <NavBtn id="guide" label={`Guia ${cls?.namePt ?? ""}`} hint="Passo a passo" icon={BookOpen} onClick={openGuide} />
            <div className="nav-sep" />
            {TOOLS.map((tl) => (
              <NavBtn key={tl.id} id={tl.id} label={tl.title} hint={tl.hint} icon={tl.icon} onClick={() => open(tl.id, tl.title, tl.id)} />
            ))}
            <div className="nav-sep" />
            {SITES.filter((s) => s.id !== "filtro").map((s) => (
              <NavBtn key={s.id} id={s.id} label={s.title} hint={s.hint} icon={s.icon} onClick={() => openSite(s.id)} />
            ))}
          </nav>
          <div className="side-foot">
            <NavBtn id="-layout" label="Organizar" hint="Fechar tudo e voltar ao Início" icon={LayoutGrid} onClick={resetLayout} />
            <NavBtn id="-class" label="Trocar classe" hint="Classe e personagem" icon={UserCog} onClick={() => setEditing(true)} />
            <button className="nav pob" onClick={() => bridge.launchPob()} title="Abrir o Path of Building">
              <span className="ico"><Play size={16} fill="currentColor" /></span>
              <span className="txt"><b>Path of Building</b><small>planejar a build</small></span>
            </button>
          </div>
        </aside>
        <main className="dock">
          <DockviewReact
            theme={theme}
            components={components}
            onReady={onReady}
            rightHeaderActionsComponent={GroupActions}
            watermarkComponent={Watermark}
            defaultRenderer="always"
            floatingGroupBounds="boundedWithinViewport"
          />
        </main>
      </div>
    </AppContext.Provider>
  );
}