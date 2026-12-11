// Runs in the Central window (sandboxed). Exposes a small, fixed API.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("central", {
  launchPob: () => ipcRenderer.invoke("central:pob"),
  choosePob: () => ipcRenderer.invoke("central:pob-choose"),
  openExternal: (url: string) => ipcRenderer.invoke("central:open-external", url),
  getState: () => ipcRenderer.invoke("central:get-state"),
  onState: (cb: (s: unknown) => void) => {
    const listener = (_: unknown, s: unknown) => cb(s);
    ipcRenderer.on("central:state", listener);
    return () => ipcRenderer.removeListener("central:state", listener);
  },
  markAllRead: () => ipcRenderer.invoke("central:mark-read"),
  clearNotifications: () => ipcRenderer.invoke("central:clear"),
  setWindowsNotifications: (on: boolean) => ipcRenderer.invoke("central:set-win-notify", on),
  checkForUpdates: () => ipcRenderer.invoke("central:check-update"),
  installUpdate: () => ipcRenderer.invoke("central:install-update"),
  // tools: each returns { ok: true, data } or { ok: false, error }
  readClipboard: () => ipcRenderer.invoke("central:clipboard"),
  gameState: () => ipcRenderer.invoke("central:game-state"),
  chooseGameLog: () => ipcRenderer.invoke("central:game-choose-log"),
  onGame: (cb: (s: unknown) => void) => {
    const listener = (_: unknown, s: unknown) => cb(s);
    ipcRenderer.on("central:game", listener);
    return () => ipcRenderer.removeListener("central:game", listener);
  },
  filterStatus: () => ipcRenderer.invoke("central:filter-status"),
  installFilter: (file: string, auto: boolean) => ipcRenderer.invoke("central:filter-install", file, auto),
  setFilterAuto: (auto: boolean) => ipcRenderer.invoke("central:filter-auto", auto),
  economy: (league?: string) => ipcRenderer.invoke("central:economy", league),
  importBuild: (text: string) => ipcRenderer.invoke("central:build-import", text),
  classPlan: (classId: string, force?: boolean) => ipcRenderer.invoke("central:class-plan", classId, force),
  passiveTree: () => ipcRenderer.invoke("central:tree"),
  gems: (names: string[]) => ipcRenderer.invoke("central:gems", names),
  account: () => ipcRenderer.invoke("central:account"),
  accountLogin: () => ipcRenderer.invoke("central:account-login"),
  accountLogout: () => ipcRenderer.invoke("central:account-logout"),
  accountChars: () => ipcRenderer.invoke("central:account-chars"),
  accountChar: (name: string) => ipcRenderer.invoke("central:account-char", name),
});
