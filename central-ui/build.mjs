// Bundles the Central UI into main/dist/central (loaded by the Electron main process).
import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("../main/dist/central");
fs.mkdirSync(out, { recursive: true });

const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: cimg:; script-src 'self'" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Central PoE2</title>
<link rel="stylesheet" href="./app.css" />
</head>
<body>
<div id="root"></div>
<script src="./app.js"></script>
</body>
</html>`;
fs.writeFileSync(path.join(out, "index.html"), html);

const ctx = await esbuild.context({
  entryPoints: { app: "src/main.tsx" },
  bundle: true,
  minify: !process.argv.includes("--watch"),
  format: "iife",
  target: "chrome130",
  outdir: out,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".svg": "dataurl", ".png": "file" },
  assetNames: "[name]",
  logLevel: "info",
});

if (process.argv.includes("--watch")) await ctx.watch();
else {
  await ctx.rebuild();
  await ctx.dispose();
}
