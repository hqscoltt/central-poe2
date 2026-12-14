import { enableAdblock, hideAdBoxes } from "./adblock";
import { enableImageCache } from "./imgcache";
import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, screen, shell, Menu } from "electron";
import { autoUpdater } from "electron-updater";
import type { AppUpdater } from "../AppUpdater";
import type { UpdateInfo } from "../../../ipc/types";
import { centralSettings, type WindowState } from "./settings";
import { Notifications } from "./Notifications";
import { CentralTools } from "./tools";

const SITE_PARTITION = "persist:central-sites";
let adblockOn = false;

function isWeb(url: string) {
  return /^https:\/\//i.test(url);
}

export class CentralWindow {
  private window?: BrowserWindow;
  readonly notifications = new Notifications();
  readonly tools = new CentralTools();
  private updater?: AppUpdater;
  private notifiedReady?: string;

  constructor() {
    this.notifications.onClick = () => this.show();
    this.notifications.on("change", () => this.pushState());
    this.tools.attach(() => this.window);
    this.tools.onFilterUpdated = (tag) =>
      this.notifications.push({
        id: "filter-updated:" + tag,
        kind: "tool",
        title: `Filtro NeverSink atualizado (${tag})`,
        body: "No jogo, abra Opções → Game → Item Filter e clique no botão de recarregar ao lado do filtro.",
      });

    ipcMain.handle("central:pob", () => this.launchPob());
    ipcMain.handle("central:pob-choose", () => this.choosePob());
    ipcMain.handle("central:open-external", (_, url: string) => {
      if (typeof url === "string" && isWeb(url)) return shell.openExternal(url);
    });
    ipcMain.handle("central:get-state", () => this.state());
    ipcMain.handle("central:mark-read", () => this.notifications.markAllRead());
    ipcMain.handle("central:clear", () => this.notifications.clear());
    ipcMain.handle("central:set-win-notify", (_, on: boolean) =>
      this.notifications.setWindowsNotifications(Boolean(on)),
    );
    ipcMain.handle("central:check-update", () => this.updater?.check());
    ipcMain.handle("central:install-update", () => {
      if (this.updater?.info.state === "update-downloaded") autoUpdater.quitAndInstall(false, true);
    });
  }

  attachUpdater(updater: AppUpdater) {
    this.updater = updater;
    updater.central.on("change", (info: UpdateInfo) => {
      if (info.state === "update-downloaded" && this.notifiedReady !== info.version) {
        this.notifiedReady = info.version;
        this.notifications.push({
          id: "update-ready:" + info.version,
          kind: "app",
          title: `Central PoE2 ${info.version} pronta`,
          body: "Abra o sininho e clique em Atualizar agora. Seus ajustes continuam salvos.",
        });
      }
      this.pushState();
    });
  }

  startBackgroundWork() {
    this.notifications.start();
    this.tools.start();
  }

  private state() {
    const u = this.updater?.info;
    let update: Record<string, unknown>;
    if (!app.isPackaged || !u) update = { state: "disabled" };
    else if (u.state === "checking-for-update") update = { state: "checking" };
    else if (u.state === "update-not-available") update = { state: "none" };
    else if (u.state === "error") update = { state: "error" };
    else if (u.state === "update-available")
      update = { state: "downloading", version: u.version, percent: this.updater!.progress };
    else if (u.state === "update-downloaded") update = { state: "ready", version: u.version };
    else update = { state: "idle" };
    return { ...this.notifications.state, version: app.getVersion(), update };
  }

  private pushState() {
    if (this.window && !this.window.isDestroyed()) this.window.webContents.send("central:state", this.state());
  }

  show() {
    if (this.window && !this.window.isDestroyed()) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      this.window.focus();
      return;
    }
    this.create();
  }

  private restoreBounds(): WindowState {
    const saved = centralSettings.read().window;
    const def: WindowState = { width: 1400, height: 900, maximized: false };
    if (!saved) return def;
    // only reuse the old position if it is still on a connected screen
    const visible =
      saved.x === undefined ||
      screen.getAllDisplays().some((d) => {
        const a = d.workArea;
        return saved.x! < a.x + a.width - 100 && saved.x! + saved.width > a.x + 100 && saved.y! >= a.y - 20 && saved.y! < a.y + a.height - 100;
      });
    return visible ? saved : { ...def, maximized: saved.maximized };
  }

  private create() {
    const b = this.restoreBounds();
    const win = new BrowserWindow({
      title: "Central PoE2",
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      minWidth: 760,
      minHeight: 540,
      show: false,
      backgroundColor: "#0d0b09",
      icon: path.join(__dirname, process.env.STATIC!, "icon.png"),
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "central-preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: true,
        spellcheck: false,
      },
    });
    win.setMenu(
      Menu.buildFromTemplate([{ role: "editMenu" }, { role: "reload" }, { role: "toggleDevTools" }]),
    );
    this.window = win;
    if (b.maximized) win.maximize();
    win.once("ready-to-show", () => win.show());

    const saveBounds = () => {
      if (win.isDestroyed() || win.isMinimized()) return;
      const maximized = win.isMaximized();
      const nb = maximized ? centralSettings.read().window ?? win.getNormalBounds() : win.getBounds();
      centralSettings.update({
        window: { x: nb.x, y: nb.y, width: nb.width, height: nb.height, maximized },
      });
    };
    let t: NodeJS.Timeout | undefined;
    const saveSoon = () => {
      clearTimeout(t);
      t = setTimeout(saveBounds, 500);
    };
    win.on("resize", saveSoon);
    win.on("move", saveSoon);
    win.on("maximize", saveBounds);
    win.on("unmaximize", saveBounds);
    win.on("close", saveBounds);
    win.on("closed", () => {
      this.window = undefined;
    });

    // The Central page itself never navigates away; links go to the browser.
    win.webContents.on("will-navigate", (e, url) => {
      if (!url.startsWith("file://")) {
        e.preventDefault();
        if (isWeb(url)) shell.openExternal(url);
      }
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (isWeb(url)) shell.openExternal(url);
      return { action: "deny" };
    });

    enableImageCache();
    if (!adblockOn) {
      adblockOn = true;
      enableAdblock(SITE_PARTITION);
    }
    // Sites run inside <webview>: no Node, no preload, https only, own session.
    win.webContents.on("will-attach-webview", (e, prefs, params) => {
      delete (prefs as { preload?: string }).preload;
      prefs.nodeIntegration = false;
      prefs.contextIsolation = true;
      prefs.sandbox = true;
      params.partition = SITE_PARTITION;
      if (!isWeb(params.src)) e.preventDefault();
    });
    win.webContents.on("did-attach-webview", (_, wc) => {
      hideAdBoxes(wc);
      // browser-like tab keys also work while a site has the focus
      wc.on("before-input-event", (e, input) => {
        if (input.type !== "keyDown" || !(input.control || input.meta)) return;
        const k = input.key.toLowerCase();
        const key = k === "w" && !input.shift ? "close" : k === "t" && input.shift ? "reopen" : k === "tab" ? (input.shift ? "prev" : "next") : undefined;
        if (!key) return;
        e.preventDefault();
        if (!win.isDestroyed()) win.webContents.send("central:tab-key", key);
      });
      // "open in new tab" links stay inside the same panel
      wc.setWindowOpenHandler(({ url }) => {
        if (isWeb(url)) wc.loadURL(url);
        return { action: "deny" };
      });
      wc.on("will-navigate", (e, url) => {
        if (!isWeb(url) && !url.startsWith("http://")) e.preventDefault();
      });
    });

    win.loadFile(path.join(__dirname, "central", "index.html"));
  }

  private findPob(): string | undefined {
    const saved = centralSettings.read().pobPath;
    if (saved && fs.existsSync(saved)) return saved;
    const roots = [
      process.env.APPDATA,
      process.env.LOCALAPPDATA,
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs"),
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
    ].filter(Boolean) as string[];
    for (const root of roots) {
      let dirs: string[] = [];
      try {
        dirs = fs.readdirSync(root).filter((d) => /path of building/i.test(d) && /poe ?2/i.test(d));
      } catch {
        continue;
      }
      for (const d of dirs) {
        try {
          const exe = fs
            .readdirSync(path.join(root, d))
            .find((f) => /^path ?of ?building.*\.exe$/i.test(f) && !/uninstall/i.test(f));
          if (exe) return path.join(root, d, exe);
        } catch {
          /* ignore */
        }
      }
    }
    return undefined;
  }

  private async launchPob() {
    const exe = this.findPob();
    if (!exe) {
      const r = await dialog.showMessageBox(this.window!, {
        type: "question",
        title: "Path of Building",
        message: "Não encontrei o Path of Building PoE2 instalado.",
        detail:
          "Se já instalou, clique em Escolher e aponte para o arquivo .exe dele. Se ainda não, rode primeiro o instalador PathOfBuildingCommunity-PoE2-Setup.exe.",
        buttons: ["Escolher o .exe", "Baixar", "Cancelar"],
        cancelId: 2,
      });
      if (r.response === 0) await this.choosePob();
      if (r.response === 1)
        await shell.openExternal("https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/latest");
      return;
    }
    const err = await shell.openPath(exe);
    if (err) dialog.showErrorBox("Path of Building", err);
  }

  private async choosePob() {
    const r = await dialog.showOpenDialog(this.window!, {
      title: "Escolha o Path of Building PoE2",
      filters: [{ name: "Programa", extensions: ["exe"] }],
      properties: ["openFile"],
    });
    if (r.canceled || !r.filePaths[0]) return;
    centralSettings.update({ pobPath: r.filePaths[0] });
    await shell.openPath(r.filePaths[0]);
  }
}
