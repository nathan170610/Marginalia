// Builds the Obsidian plugin into dist/obsidian: main.js, manifest.json, styles.css.
// Usage: node scripts/build-obsidian.mjs [vault folder to install into]
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const out = "dist/obsidian", files = ["main.js", "manifest.json", "styles.css"];
const sky = await build({ entryPoints: ["src/renderer/main.ts"], bundle: true, write: false, format: "iife", target: "es2021", minify: true, legalComments: "none" });
const page = fs.readFileSync("src/renderer/index.html", "utf8")
  .replace(/\s*<script type="module"[^>]*><\/script>/, "").replace(/\s*<link rel="stylesheet"[^>]*>/, "")
  .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, ""); // the view injects styles and script itself
const assets = { html: page, css: fs.readFileSync("src/renderer/style.css", "utf8"), js: sky.outputFiles[0].text };
await build({
  entryPoints: ["obsidian/src/main.ts"], outfile: `${out}/main.js`, bundle: true, format: "cjs", target: "es2021", minify: true, legalComments: "none", logLevel: "info",
  external: ["obsidian"], alias: { "node:fs": path.resolve("obsidian/shims/fs.ts"), "node:path": path.resolve("obsidian/shims/path.ts") },
  plugins: [{ name: "sky-assets", setup(b) {
    b.onResolve({ filter: /^sky-assets$/ }, () => ({ path: "sky-assets", namespace: "sky" }));
    b.onLoad({ filter: /.*/, namespace: "sky" }, () => ({ contents: Object.entries(assets).map(([k, v]) => `export const ${k} = ${JSON.stringify(v)};`).join("\n"), loader: "js" }));
  } }],
});
for (const f of files.slice(1)) fs.copyFileSync(`obsidian/${f}`, `${out}/${f}`);

const vault = process.argv[2];
if (vault) {
  if (!fs.existsSync(vault)) throw new Error(`no such vault: ${vault}`);
  const to = path.join(vault, ".obsidian", "plugins", "orrery-sky"); fs.mkdirSync(to, { recursive: true });
  for (const f of files) fs.copyFileSync(`${out}/${f}`, path.join(to, f));
  console.log("installed in " + to);
}
