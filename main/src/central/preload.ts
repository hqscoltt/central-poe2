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
});
