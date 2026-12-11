import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app, protocol } from "electron";

/**
 * cimg://i/<encoded https url> — item and gem icons from the PoE2 wiki.
 * The wiki refuses images asked for by a local page, so the main process
 * downloads each icon once and keeps it on disk.
 */
const ALLOWED = /^https:\/\/((www\.)?poe2wiki\.net\/|raw\.githubusercontent\.com\/PathOfBuildingCommunity\/PathOfBuilding-PoE2\/|cdn\.poe2db\.tw\/image\/)/i;
let done = false;

export function enableImageCache() {
  if (done) return;
  done = true;
  const dir = path.join(app.getPath("userData"), "img-cache");
  fs.mkdirSync(dir, { recursive: true });
  protocol.handle("cimg", async (req) => {
    const remote = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ""));
    if (!ALLOWED.test(remote)) return new Response(null, { status: 403 });
    const ext = /\.webp$/i.test(remote) ? "webp" : "png";
    const type = `image/${ext}`;
    const file = path.join(dir, crypto.createHash("sha1").update(remote).digest("hex") + "." + ext);
    try {
      return new Response(await fs.promises.readFile(file), { headers: { "content-type": type } });
    } catch {
      /* not cached yet */
    }
    try {
      const r = await fetch(remote, { headers: { "user-agent": "CentralPoE2 (+https://github.com/hqscoltt/central-poe2)" } });
      if (!r.ok) return new Response(null, { status: r.status });
      const buf = Buffer.from(await r.arrayBuffer());
      fs.promises.writeFile(file, buf).catch(() => {});
      return new Response(buf, { headers: { "content-type": type } });
    } catch {
      return new Response(null, { status: 502 });
    }
  });
}

/** Turns a wiki icon address into one the Central page can show. */
export const localIcon = (url?: string) => (url && ALLOWED.test(url) ? `cimg://i/${encodeURIComponent(url)}` : url);
