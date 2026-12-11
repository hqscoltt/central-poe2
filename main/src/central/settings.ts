import fs from "node:fs";
import path from "node:path";
import { app } from "electron";

/** Small JSON files in the user's data folder. They survive updates and restarts. */
export function jsonStore<T extends object>(name: string, defaults: T) {
  const file = () => path.join(app.getPath("userData"), name);
  let cache: T | undefined;
  return {
    read(): T {
      if (cache) return cache;
      try {
        cache = { ...defaults, ...JSON.parse(fs.readFileSync(file(), "utf8")) };
      } catch {
        cache = { ...defaults };
      }
      return cache!;
    },
    write(next: T) {
      cache = next;
      try {
        fs.mkdirSync(path.dirname(file()), { recursive: true });
        // write to a temp file first so a crash never leaves a broken file
        fs.writeFileSync(file() + ".tmp", JSON.stringify(next, null, 2));
        fs.renameSync(file() + ".tmp", file());
      } catch {
        /* disk full or locked: keep working with the in-memory copy */
      }
    },
    update(patch: Partial<T>) {
      this.write({ ...this.read(), ...patch });
    },
  };
}

export interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
}

export const centralSettings = jsonStore<{
  pobPath?: string;
  window?: WindowState;
}>("central-settings.json", {});
