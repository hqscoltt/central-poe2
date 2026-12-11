import { EventEmitter } from "node:events";
import { Notification, net } from "electron";
import { jsonStore } from "./settings";
import { CENTRAL_REPO } from "./config";

export interface CentralNotification {
  id: string;
  kind: "app" | "tool" | "news";
  title: string;
  body?: string;
  url?: string;
  date: number;
  read: boolean;
}

interface Source {
  key: string;
  kind: CentralNotification["kind"];
  fetch: () => Promise<Omit<CentralNotification, "read">[]>;
}

const store = jsonStore<{
  items: CentralNotification[];
  seeded: Record<string, boolean>;
  /** every id ever shown or skipped, so old posts never come back as new */
  seen: string[];
  windowsNotifications: boolean;
}>("central-notifications.json", { items: [], seeded: {}, seen: [], windowsNotifications: false });

const MAX_ITEMS = 60;
const POLL_MS = 2 * 60 * 60 * 1000;

async function getText(url: string, accept: string) {
  const res = await net.fetch(url, {
    headers: { "User-Agent": "central-poe2", Accept: accept },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function plain(md: string, max = 220) {
  const s = md
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_`>[\]]/g, "")
    .replace(/\(https?:[^)]+\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function githubReleases(repo: string, label: string, kind: Source["kind"], body?: (notes: string) => string): Source {
  return {
    key: "gh:" + repo,
    kind,
    async fetch() {
      const list = JSON.parse(
        await getText(`https://api.github.com/repos/${repo}/releases?per_page=3`, "application/vnd.github+json"),
      ) as { id: number; tag_name: string; name?: string; body?: string; html_url: string; published_at: string; draft: boolean; prerelease: boolean }[];
      return list
        .filter((r) => !r.draft && !r.prerelease)
        .map((r) => ({
          id: `gh:${repo}:${r.id}`,
          kind,
          title: `${label} ${r.tag_name}`,
          body: body ? body(r.body ?? "") : plain(r.body ?? "") || undefined,
          url: r.html_url,
          date: Date.parse(r.published_at) || Date.now(),
        }));
    },
  };
}

const poeNews: Source = {
  key: "poe-news",
  kind: "news",
  async fetch() {
    const xml = await getText("https://www.pathofexile.com/news/rss", "application/rss+xml");
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6);
    const tag = (s: string, t: string) =>
      (s.match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)) ?? [])[1]?.trim() ?? "";
    return items.map(([, s]) => {
      const link = tag(s, "link");
      return {
        id: "news:" + (tag(s, "guid") || link),
        kind: "news" as const,
        title: plain(tag(s, "title"), 120),
        body: plain(tag(s, "description"), 180) || undefined,
        url: link.startsWith("https://") ? link : undefined,
        date: Date.parse(tag(s, "pubDate")) || Date.now(),
      };
    });
  },
};

const SOURCES: Source[] = [
  githubReleases(CENTRAL_REPO, "Central PoE2", "app"),
  githubReleases("PathOfBuildingCommunity/PathOfBuilding-PoE2", "Path of Building", "tool", () =>
    "Nova versão. Ao abrir o Path of Building ele pede para atualizar."),
  githubReleases("NeverSinkDev/NeverSink-Filter-for-PoE2", "Filtro NeverSink", "tool", () =>
    "Filtro novo. Quem segue pelo site recebe sozinho; no jogo, recarregue o filtro nas opções."),
  githubReleases("Kvan7/Exiled-Exchange-2", "Base de preços (Exiled Exchange 2)", "tool", () =>
    "Saiu uma base nova de preço de itens. Uma atualização da Central vai trazer essa base."),
  poeNews,
];

export class Notifications extends EventEmitter {
  private timer?: NodeJS.Timeout;
  onClick?: () => void;

  start() {
    setTimeout(() => this.poll(), 8000);
    this.timer = setInterval(() => this.poll(), POLL_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  get state() {
    const s = store.read();
    return { items: s.items, windowsNotifications: s.windowsNotifications };
  }

  setWindowsNotifications(on: boolean) {
    store.update({ windowsNotifications: on });
    if (on) this.toast("Notificações ligadas", "Você vai ser avisado aqui quando tiver novidade.");
    this.emit("change");
  }

  markAllRead() {
    const s = store.read();
    if (!s.items.some((n) => !n.read)) return;
    store.update({ items: s.items.map((n) => ({ ...n, read: true })) });
    this.emit("change");
  }

  clear() {
    store.update({ items: [] });
    this.emit("change");
  }

  /** Add a notification made inside the app (e.g. "update ready"). */
  push(n: Omit<CentralNotification, "read" | "date"> & { date?: number }) {
    const s = store.read();
    if (s.items.some((x) => x.id === n.id) || s.seen.includes(n.id)) return;
    const item = { ...n, date: n.date ?? Date.now(), read: false };
    store.update({ items: [item, ...s.items].slice(0, MAX_ITEMS), seen: [n.id, ...s.seen].slice(0, 400) });
    this.toast(item.title, item.body);
    this.emit("change");
  }

  async poll() {
    for (const src of SOURCES) {
      let found: Omit<CentralNotification, "read">[];
      try {
        found = await src.fetch();
      } catch {
        continue; // offline or the repository does not exist yet
      }
      const s = store.read();
      const known = new Set([...s.seen, ...s.items.map((n) => n.id)]);
      const fresh = found.filter((n) => !known.has(n.id));
      const seen = [...fresh.map((n) => n.id), ...s.seen].slice(0, 400);
      if (!fresh.length) {
        if (!s.seeded[src.key]) store.update({ seeded: { ...s.seeded, [src.key]: true } });
        continue;
      }
      // The first time a source is read, its current items are old news:
      // keep only the newest one, already marked as read, and do not alert.
      const firstTime = !s.seeded[src.key];
      const added = (firstTime ? fresh.slice(0, 1) : fresh).map((n) => ({ ...n, read: firstTime }));
      const items = [...added, ...s.items].sort((a, b) => b.date - a.date).slice(0, MAX_ITEMS);
      store.update({ items, seen, seeded: { ...s.seeded, [src.key]: true } });
      if (!firstTime) for (const n of added.slice(0, 3)) this.toast(n.title, n.body);
      this.emit("change");
    }
  }

  private toast(title: string, body?: string) {
    if (!store.read().windowsNotifications || !Notification.isSupported()) return;
    const n = new Notification({ title, body: body ?? "", silent: false });
    n.on("click", () => this.onClick?.());
    n.show();
  }
}
