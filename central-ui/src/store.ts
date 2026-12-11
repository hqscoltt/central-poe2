import { useCallback, useEffect, useState } from "react";

export interface Profile {
  classId: string;
  ascendancyId?: string;
  charName?: string;
}

const KEY_PROFILE = "central.profile";
const KEY_CHECKS = "central.checks";
export const KEY_LAYOUT = "central.layout.v1";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function usePersisted<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => read(key, fallback));
  useEffect(() => {
    const json = value === undefined || value === null ? null : JSON.stringify(value);
    if (json === localStorage.getItem(key)) return;
    if (json === null) localStorage.removeItem(key);
    else localStorage.setItem(key, json);
    // let other windows of the app that use the same key follow along
    window.dispatchEvent(new CustomEvent("central-store", { detail: key }));
  }, [key, value]);
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent).detail === key) setValue(read(key, fallback));
    };
    window.addEventListener("central-store", on);
    return () => window.removeEventListener("central-store", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [value, setValue] as const;
}

export function useProfile() {
  return usePersisted<Profile | null>(KEY_PROFILE, null);
}

/** true = side menu stays open; false (default) = opens when the mouse gets near. */
export function useSidebarPinned() {
  return usePersisted<boolean>("central.sidebarPinned", false);
}

export function useChecks() {
  const [checks, setChecks] = usePersisted<boolean[]>(KEY_CHECKS, []);
  const toggle = useCallback(
    (i: number) =>
      setChecks((prev) => {
        const next = [...prev];
        next[i] = !next[i];
        return next;
      }),
    [setChecks],
  );
  return [checks, toggle] as const;
}

export function readLayout(): unknown {
  return read<unknown>(KEY_LAYOUT, null);
}

export function saveLayout(layout: unknown) {
  localStorage.setItem(KEY_LAYOUT, JSON.stringify(layout));
}

export function clearLayout() {
  localStorage.removeItem(KEY_LAYOUT);
}

// ---- bridge to the Electron main process (see main/src/central/preload.ts)
export interface CentralNotification {
  id: string;
  kind: "app" | "tool" | "news";
  title: string;
  body?: string;
  url?: string;
  date: number;
  read: boolean;
}

export type UpdateState =
  | { state: "idle" | "checking" | "none" | "error" | "disabled"; message?: string }
  | { state: "available" | "downloading"; version: string; percent?: number }
  | { state: "ready"; version: string };

export interface NotifyState {
  items: CentralNotification[];
  windowsNotifications: boolean;
  version: string;
  update: UpdateState;
}

interface CentralBridge {
  launchPob(): Promise<void>;
  choosePob(): Promise<void>;
  openExternal(url: string): Promise<void>;
  getState(): Promise<NotifyState>;
  onState(cb: (s: NotifyState) => void): () => void;
  markAllRead(): Promise<void>;
  clearNotifications(): Promise<void>;
  setWindowsNotifications(on: boolean): Promise<void>;
  checkForUpdates(): Promise<void>;
  installUpdate(): Promise<void>;
  readClipboard(): Promise<Result<string>>;
  gameState(): Promise<Result<GameState>>;
  chooseGameLog(): Promise<Result<GameState>>;
  onGame(cb: (s: GameState) => void): () => void;
  filterStatus(): Promise<Result<FilterStatus>>;
  installFilter(file: string, auto: boolean): Promise<Result<FilterStatus>>;
  setFilterAuto(auto: boolean): Promise<Result<FilterStatus>>;
  economy(league?: string): Promise<Result<Economy>>;
  importBuild(text: string): Promise<Result<ImportedBuild>>;
  classPlan(classId: string, force?: boolean): Promise<Result<ImportedBuild>>;
  passiveTree(): Promise<Result<PassiveTree>>;
}

/** [id, x, y, kind, name, stats, ascendancy]: kind s start, k keystone, n notable, j jewel, a attribute, o normal */
export type TreeNode = [number, number, number, string, string, string[], string?];
export interface PassiveTree { version: string; nodes: TreeNode[]; edges: [number, number][]; starts: Record<string, number>; bounds: [number, number, number, number] }

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface GameState {
  logPath?: string;
  found: boolean;
  zone?: string;
  areaLevel?: number;
  charName?: string;
  charClass?: string;
  charLevel?: number;
  updatedAt?: number;
}

export interface FilterStatus {
  dir: string;
  gameFolderFound: boolean;
  levels: { file: string; name: string; hint: string }[];
  installed?: { file: string; tag: string; installedAt: number; auto: boolean };
}

export interface Economy {
  leagues: { id: string; name: string }[];
  league?: string;
  primary?: string;
  rows: { id: string; name: string; icon?: string; value?: number; change?: number }[];
}

export interface ImportedBuild {
  className?: string;
  ascendancy?: string;
  level?: string;
  groups: GemGroup[];
  /** leveling stages (skill set + item set pairs); missing on builds imported by 1.0 */
  stages?: BuildStage[];
  /** recommended build pulled automatically for the class */
  auto?: boolean;
  classId?: string;
  source?: { title: string; url: string };
}
export interface GemGroup { label: string; gems: { name: string; level?: string; icon?: string }[] }
export interface BuildItem {
  slot: string; rarity: string; name: string; base: string; levelReq?: number; mods: string[];
  icon?: string; dropLevel?: number; dropText?: string; note?: string; runes?: string[];
}
export interface BuildStage { title: string; minLevel?: number; guessed?: boolean; groups: GemGroup[]; items: BuildItem[]; passives?: number[] }

const offline = <T,>(): Promise<Result<T>> =>
  Promise.resolve({ ok: false, error: "disponível só no programa instalado" });

/** small persisted value for tool panels (last build, chosen league…) */
export function useStored<T>(key: string, fallback: T) {
  return usePersisted<T>("central.tool." + key, fallback);
}

declare global {
  interface Window {
    central?: CentralBridge;
  }
}

const emptyState: NotifyState = {
  items: [],
  windowsNotifications: false,
  version: "dev",
  update: { state: "disabled" },
};

export const bridge: CentralBridge = {
  launchPob: () => window.central?.launchPob() ?? Promise.resolve(),
  choosePob: () => window.central?.choosePob() ?? Promise.resolve(),
  openExternal: (url) =>
    window.central?.openExternal(url) ?? Promise.resolve(void window.open(url, "_blank")),
  getState: () => window.central?.getState() ?? Promise.resolve(emptyState),
  onState: (cb) => window.central?.onState(cb) ?? (() => {}),
  markAllRead: () => window.central?.markAllRead() ?? Promise.resolve(),
  clearNotifications: () => window.central?.clearNotifications() ?? Promise.resolve(),
  setWindowsNotifications: (on) => window.central?.setWindowsNotifications(on) ?? Promise.resolve(),
  checkForUpdates: () => window.central?.checkForUpdates() ?? Promise.resolve(),
  installUpdate: () => window.central?.installUpdate() ?? Promise.resolve(),
  readClipboard: () => window.central?.readClipboard() ?? offline(),
  gameState: () => window.central?.gameState() ?? offline(),
  chooseGameLog: () => window.central?.chooseGameLog() ?? offline(),
  onGame: (cb) => window.central?.onGame(cb) ?? (() => {}),
  filterStatus: () => window.central?.filterStatus() ?? offline(),
  installFilter: (f, a) => window.central?.installFilter(f, a) ?? offline(),
  setFilterAuto: (a) => window.central?.setFilterAuto(a) ?? offline(),
  economy: (l) => window.central?.economy(l) ?? offline(),
  importBuild: (t) => window.central?.importBuild(t) ?? offline(),
  classPlan: (c, f) => window.central?.classPlan(c, f) ?? offline(),
  passiveTree: () => window.central?.passiveTree() ?? offline(),
};

export function useNotifyState() {
  const [state, setState] = useState<NotifyState>(emptyState);
  useEffect(() => {
    bridge.getState().then(setState);
    return bridge.onState(setState);
  }, []);
  return state;
}
