import { BrowserWindow, net, session } from "electron";

/**
 * Optional link to the player's account on pathofexile.com.
 * The player signs in on the official site, in a Central window; the Central
 * never sees the password. It keeps only the site's session cookie on this
 * computer (like a browser) and only READS characters, items and gems.
 * Signing out deletes that session.
 */
const PART = "persist:poe-account";
const SITE = "https://www.pathofexile.com";
const ses = () => session.fromPartition(PART);

export interface AccountItem {
  slot: string; rarity: string; name: string; base: string; levelReq?: number; mods: string[]; icon?: string;
}
export interface AccountGem { name: string; icon?: string; level?: number; support: boolean; in?: string }
export interface AccountChar { name: string; cls: string; level: number; league?: string; current?: boolean }

async function hasSession() {
  const c = await ses().cookies.get({ url: SITE, name: "POESESSID" });
  return c.length > 0;
}

async function get<T>(pathAndQuery: string): Promise<T> {
  const res = await net.fetch(SITE + pathAndQuery, {
    session: ses(),
    credentials: "include",
    headers: { Accept: "application/json", "User-Agent": "central-poe2" },
  } as RequestInit);
  if (res.status === 401 || res.status === 403) throw new Error("sessão expirada: entre de novo na sua conta");
  if (res.status === 429) throw new Error("o site pediu para esperar um pouco (muitos pedidos)");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

type Status = { linked: boolean; name?: string; expired?: boolean; refused?: boolean };

/** true: the site reads this account's characters with the saved session */
async function sessionWorks() {
  try {
    await get("/character-window/get-characters?realm=poe2");
    return true;
  } catch (e) {
    if (/expirada/.test((e as Error).message)) return false;
    throw e;
  }
}

export async function accountStatus(): Promise<Status> {
  if (!(await hasSession())) return { linked: false };
  try {
    // the site gives a session cookie to visitors too: only a working character list means signed in
    if (!(await sessionWorks())) return { linked: false, expired: true };
    const r = await get<{ accountName?: string }>("/character-window/get-account-name?realm=poe2").catch(() => ({ accountName: undefined }));
    return { linked: true, name: r.accountName };
  } catch {
    return { linked: true }; // the site is busy or offline: keep the session
  }
}

/** Opens the official login page; resolves when the site reads the characters (or the window was closed). */
export function accountLogin(parent?: BrowserWindow): Promise<Status> {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      parent,
      modal: !!parent,
      width: 520,
      height: 760,
      title: "Entrar na conta do Path of Exile (site oficial)",
      autoHideMenuBar: true,
      webPreferences: { partition: PART, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    let done = false;
    let leftLogin = false;
    let checking = false;
    const finish = async () => {
      if (done) return;
      done = true;
      clearInterval(timer);
      if (!win.isDestroyed()) win.close();
      resolve(await accountStatus());
    };
    // the page may leave /login before the person signs in (redirects, checks):
    // finish only when the site really reads the characters
    const timer = setInterval(async () => {
      if (win.isDestroyed() || checking) return;
      const url = win.webContents.getURL();
      if (url.startsWith(SITE) && !/\/login/i.test(url)) leftLogin = true;
      if (!(await hasSession())) return;
      checking = true;
      const ok = await sessionWorks().catch(() => false);
      checking = false;
      if (ok) finish();
    }, 2000);    win.on("closed", () => {
      if (!done) {
        done = true;
        clearInterval(timer);
        // signed in on the site, but it does not hand out the characters: say so
        accountStatus().then((s) => resolve(!s.linked && leftLogin && s.expired ? { linked: false, refused: true } : s));
      }
    });
    // links that open new windows stay in this one
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith(SITE)) win.loadURL(url);
      return { action: "deny" };
    });
    // an old session the site no longer accepts would look like a finished sign in: start clean
    ses().cookies.remove(SITE, "POESESSID").catch(() => undefined).finally(() => win.loadURL(`${SITE}/login`));
  });
}

export async function accountLogout() {
  await ses().clearStorageData();
  return { linked: false };
}

export async function accountCharacters(): Promise<AccountChar[]> {
  const list = await get<{ name: string; class: string; level: number; league?: string; realm?: string; current?: boolean }[]>(
    "/character-window/get-characters?realm=poe2",
  );
  return list
    .filter((c) => !c.realm || c.realm === "poe2")
    .map((c) => ({ name: c.name, cls: c.class, level: c.level, league: c.league, current: c.current }));
}

interface RawItem {
  inventoryId?: string; x?: number; name?: string; typeLine?: string; baseType?: string; icon?: string; frameType?: number;
  implicitMods?: string[]; explicitMods?: string[]; runeMods?: string[]; enchantMods?: string[]; craftedMods?: string[];
  requirements?: { name: string; values: [string, number][] }[];
  properties?: { name: string; values: [string, number][] }[];
  support?: boolean; socketedItems?: RawItem[];
}

const SLOT: Record<string, string> = {
  Weapon: "Weapon 1", Offhand: "Weapon 2", Weapon2: "Weapon 1", Offhand2: "Weapon 2", Helm: "Helmet", BodyArmour: "Body Armour",
  Gloves: "Gloves", Boots: "Boots", Amulet: "Amulet", Ring: "Ring 1", Ring2: "Ring 2", Belt: "Belt",
};
const RARITY = ["NORMAL", "MAGIC", "RARE", "UNIQUE"];
const clean = (s?: string) => (s ?? "").replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2").replace(/\[([^\]]+)\]/g, "$1");
const num = (props: RawItem["properties"], name: string) => {
  const p = props?.find((x) => x.name === name || x.name === `[${name}]`);
  const v = p?.values?.[0]?.[0];
  return v ? parseInt(v, 10) || undefined : undefined;
};

/** What the character is wearing and which gems it has, read from the account. */
export async function accountCharacter(name: string): Promise<{ items: AccountItem[]; gems: AccountGem[] }> {
  const r = await get<{ items?: RawItem[]; skills?: RawItem[]; character?: { skills?: RawItem[] } }>(
    `/character-window/get-items?character=${encodeURIComponent(name)}&realm=poe2`,
  );
  const items: AccountItem[] = [];
  const gems: AccountGem[] = [];
  const seenGem = new Set<string>();
  const addGem = (g: RawItem, into?: string) => {
    const n = clean(g.baseType ?? g.typeLine ?? g.name);
    if (!n) return;
    const key = n + "|" + (g.inventoryId ?? "") + "|" + (into ?? "");
    if (seenGem.has(key)) return;
    seenGem.add(key);
    gems.push({ name: n, icon: g.icon, level: num(g.properties, "Level"), support: !!g.support || /support/i.test(n), ...(into ? { in: into } : {}) });
  };
  for (const it of r.items ?? []) {
    for (const s of it.socketedItems ?? []) if (s.frameType === 4) addGem(s);
    if (it.frameType === 4) {
      addGem(it);
      continue;
    }
    let slot = it.inventoryId ? SLOT[it.inventoryId] : undefined;
    if (it.inventoryId === "Flask") slot = (it.x ?? 0) === 0 ? "Flask 1" : "Flask 2";
    if (it.inventoryId === "Charm" || it.inventoryId === "Charms") slot = `Charm ${(it.x ?? 0) + 1}`;
    if (!slot || items.some((x) => x.slot === slot)) continue;
    items.push({
      slot,
      rarity: RARITY[it.frameType ?? 0] ?? "NORMAL",
      name: clean(it.name) || clean(it.typeLine),
      base: clean(it.baseType ?? it.typeLine),
      levelReq: num(it.requirements, "Level"),
      mods: [...(it.enchantMods ?? []), ...(it.runeMods ?? []), ...(it.implicitMods ?? []), ...(it.explicitMods ?? []), ...(it.craftedMods ?? [])].map(clean),
      icon: it.icon,
    });
  }
  for (const g of [...(r.skills ?? []), ...(r.character?.skills ?? [])]) {
    addGem(g);
    const into = clean(g.baseType ?? g.typeLine ?? g.name);
    for (const s of g.socketedItems ?? []) addGem({ ...s, support: true }, into);
  }
  return { items, gems };
}
