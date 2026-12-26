// The public demo: one read-only page with Alex's invented vault inside. npm run build && node demo/build-web.mjs [out folder, default demo-dist]
// It is built from demo/make-alex.mjs only. This script never opens a real vault: it makes its own in a temporary folder.
import { build } from "esbuild"; import { execFileSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.join(here, ".."), out = path.resolve(process.argv[2] || path.join(repo, "demo-dist")), LAST = "2026-12-26";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "orrery-demo-")), vault = path.join(tmp, "alex"), none = path.join(tmp, "none"); fs.mkdirSync(none);
execFileSync(process.execPath, [path.join(here, "make-alex.mjs"), vault, LAST], { stdio: "inherit" });
await build({ bundle: true, platform: "node", format: "cjs", outfile: path.join(tmp, "dump.cjs"), logLevel: "error", stdin: { resolveDir: repo, contents: `
  import { api } from "./src/core/api"; const [v, last] = process.argv.slice(2), graph = api.graph(v), notes = {}, mirror = {}; for (const n of graph.nodes) notes[n.id] = api.note(v, n.id);
  const first = api.mirror(v, 0, last).first; for (let d = new Date(first + "T12:00:00Z"); ; d.setUTCDate(d.getUTCDate() + 1)) { const day = d.toISOString().slice(0, 10); for (const r of [0, 7, 30]) mirror[r + "|" + day] = api.mirror(v, r, day); if (day >= last) break; }
  process.stdout.write(JSON.stringify({ graph, notes, mirror, readonly: true }));` } });
const data = execFileSync(process.execPath, [path.join(tmp, "dump.cjs"), vault, LAST], { env: { ...process.env, TZ: "UTC", ORRERY_VAULT: vault, ORRERY_CLAUDE_DIR: none }, maxBuffer: 1 << 28 }).toString();
const ui = path.join(repo, "dist/renderer"), read = f => fs.readFileSync(path.join(ui, f), "utf8"); let html = read("index.html"), did = 0; const swap = (re, f) => { html = html.replace(re, (...m) => { did++; return f(...m); }); };
swap(/<meta http-equiv="Content-Security-Policy"[^>]*>/, () => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'" />\n<meta name="description" content="Orrery Mirror: an AI that watches how you use AI and tells you who you are. Demo with an invented person." />`);
swap(/<title>[^<]*<\/title>/, () => "<title>Orrery Mirror: demo</title>");
swap(/<link rel="stylesheet"[^>]*href="\.?\/?([^"]+)"[^>]*>/, (_, f) => `<style>${read(f)}</style>`);
swap(/<script type="module" crossorigin src="\.?\/?([^"]+)"><\/script>/, (_, f) => `<script>window.__ORRERY_DEMO__=${data.replace(/</g, "\\u003c")}</script><script type="module">${read(f).replace(/<\/script/g, "<\\/script")}</script>`);
if (did !== 4) throw new Error(`the page changed shape: ${did} of 4 replacements`);
fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, "index.html"), html); fs.writeFileSync(path.join(out, ".nojekyll"), ""); fs.rmSync(tmp, { recursive: true, force: true });
console.log(`demo ready: ${path.join(out, "index.html")} (${(html.length / 1024).toFixed(0)} KB)`);
