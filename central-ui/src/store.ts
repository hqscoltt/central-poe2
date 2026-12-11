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
    if (value === undefined || value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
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
};

export function useNotifyState() {
  const [state, setState] = useState<NotifyState>(emptyState);
  useEffect(() => {
    bridge.getState().then(setState);
    return bridge.onState(setState);
  }, []);
  return state;
}
