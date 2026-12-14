import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  Download,
  ExternalLink,
  Newspaper,
  RefreshCw,
  RotateCw,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { bridge, useNotifyState, type CentralNotification, type UpdateState } from "./store";

const KIND_ICON = { app: Download, tool: Wrench, news: Newspaper };
const KIND_LABEL = { app: "Central PoE2", tool: "Ferramentas", news: "Notícias do jogo" };

function when(ts: number) {
  const d = Math.round((Date.now() - ts) / 60000);
  if (d < 1) return "agora";
  if (d < 60) return `há ${d} min`;
  if (d < 60 * 24) return `há ${Math.round(d / 60)} h`;
  return new Date(ts).toLocaleDateString("pt-BR");
}

function UpdateBox({ update, version }: { update: UpdateState; version: string }) {
  let text = "";
  let action: React.ReactNode = null;
  switch (update.state) {
    case "checking":
      text = "Procurando atualização…";
      break;
    case "none":
      text = "Você está na versão mais nova.";
      break;
    case "available":
    case "downloading":
      text = `Baixando a versão ${update.version}${"percent" in update && update.percent ? ` (${Math.round(update.percent)}%)` : ""}…`;
      break;
    case "ready":
      text = `Versão ${update.version} pronta para instalar.`;
      action = (
        <button className="btn gold small" onClick={() => bridge.installUpdate()}>
          <RotateCw size={14} /> Atualizar agora
        </button>
      );
      break;
    case "error":
      text = "Não deu para procurar atualização agora.";
      break;
    case "disabled":
      text = "Atualização automática desligada nesta cópia.";
      break;
    default:
      text = "";
  }
  return (
    <div className={"update-box" + (update.state === "ready" ? " ready" : "")}>
      <div>
        <b>Central PoE2 v{version}</b>
        <small className="legal-small">This product isn&apos;t affiliated with or endorsed by Grinding Gear Games in any way.</small>
        <small>{text}</small>
      </div>
      {action ?? (
        <button
          className="icon-btn"
          title="Procurar atualização"
          disabled={update.state === "checking" || update.state === "disabled"}
          onClick={() => bridge.checkForUpdates()}
        >
          <RefreshCw size={15} className={update.state === "checking" ? "spin" : ""} />
        </button>
      )}
    </div>
  );
}

function Item({ n, fresh }: { n: CentralNotification; fresh: boolean }) {
  const Icon = KIND_ICON[n.kind];
  return (
    <div className={"notif" + (fresh ? " unread" : "")}>
      <span className="notif-ico"><Icon size={16} strokeWidth={1.5} /></span>
      <div className="notif-body">
        <small>{KIND_LABEL[n.kind]} · {when(n.date)}</small>
        <b>{n.title}</b>
        {n.body && <p>{n.body}</p>}
        {n.url && (
          <button className="link" onClick={() => bridge.openExternal(n.url!)}>
            <ExternalLink size={13} /> Ver detalhes
          </button>
        )}
      </div>
    </div>
  );
}

export function NotificationBell() {
  const state = useNotifyState();
  const [open, setOpen] = useState(false);
  // what was new when the panel opened keeps its mark until it closes
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(260);
  const unread = state.items.filter((n) => !n.read).length + (state.update.state === "ready" ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current && !ref.current.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const toggle = () => {
    if (!open) {
      // right next to the side menu as it is now (open or just the icon rail)
      const side = ref.current?.closest(".sidebar");
      setLeft((side?.classList.contains("expanded") ? 252 : 68) + 8);
      setFresh(new Set(state.items.filter((n) => !n.read).map((n) => n.id)));
      bridge.markAllRead();
    }
    setOpen(!open);
  };

  return (
    <div className="bell" ref={ref}>
      <button className={"nav bell-btn" + (unread ? " has" : "") + (open ? " active" : "")} title="Notificações" onClick={toggle}>
        <span className="ico">
          {unread ? <BellRing size={18} strokeWidth={1.5} /> : <Bell size={18} strokeWidth={1.5} />}
          {unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
        </span>
        <span className="txt">
          <b>Novidades</b>
          <small>{unread ? `${unread} nova${unread > 1 ? "s" : ""}` : "Nada novo"}</small>
        </span>
      </button>
      {/* drawn on the page body: the side menu clips anything outside its edge */}
      {open && createPortal(
        <div className="bell-pop" ref={popRef} style={{ left }}>
          <header>
            <b>Notificações</b>
            <button className="icon-btn" title="Fechar" onClick={toggle}><X size={15} /></button>
          </header>
          <UpdateBox update={state.update} version={state.version} />
          <div className="notif-list">
            {state.items.length === 0 && <p className="empty">Nada novo por enquanto.</p>}
            {state.items.map((n) => <Item key={n.id} n={n} fresh={fresh.has(n.id)} />)}
          </div>
          <footer>
            <label className="switch">
              <input
                type="checkbox"
                checked={state.windowsNotifications}
                onChange={(e) => bridge.setWindowsNotifications(e.target.checked)}
              />
              <span className="track"><i /></span>
              Avisar também no Windows
            </label>
            {state.items.length > 0 && (
              <button className="icon-btn" title="Limpar tudo" onClick={() => bridge.clearNotifications()}>
                <Trash2 size={15} />
              </button>
            )}
          </footer>
        </div>,
        document.body,
      )}
    </div>
  );
}
