// Takes the README pictures from the public demo page (invented data only), with a headless Chrome or Edge.
// node demo/build-web.mjs && node demo/shots.mjs <path to chrome or msedge>     (the GIF also needs ffmpeg)
import { execFileSync, spawn } from "node:child_process"; import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), docs = path.join(repo, "docs"), page = fs.readFileSync(path.join(repo, "demo-dist/index.html")), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "orrery-shots-")), wait = ms => new Promise(r => setTimeout(r, ms));
if (!process.argv[2]) throw new Error("give the path of chrome or msedge");
const web = http.createServer((q, r) => { if (q.url !== "/") { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(page); }); await new Promise(r => web.listen(0, "127.0.0.1", r));
const chrome = spawn(process.argv[2], ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run", "--hide-scrollbars", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "about:blank"], { stdio: "ignore" });
let ws;
try {
  const portFile = path.join(tmp, "profile/DevToolsActivePort"); for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await wait(100);
  const port = fs.readFileSync(portFile, "utf8").split("\n")[0], tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page"); ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; });
  let id = 0; const open = new Map(); ws.onmessage = m => { const j = JSON.parse(m.data); if (open.has(j.id)) { const [ok, no] = open.get(j.id); open.delete(j.id); j.error ? no(new Error(j.error.message)) : ok(j.result); } };
  const cdp = (method, params = {}) => new Promise((ok, no) => { open.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  const js = async expression => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "page error"); return r.result.value; };
  const shot = async (file, clip) => fs.writeFileSync(file, Buffer.from((await cdp("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data, "base64"));
  const size = (width, height, mobile = false) => cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await cdp("Page.enable"); await size(1280, 860); await cdp("Page.navigate", { url: `http://127.0.0.1:${web.address().port}/` }); await wait(2500);
  await shot(path.join(docs, "mirror.png"));
  // the replay, one picture per day
  const days = Number(await js(`document.querySelector(".mbar input").max`)), n = d => String(d).padStart(3, "0");
  for (let d = 0; d <= days; d++) { await js(`(async()=>{const s=document.querySelector(".mbar input");s.value=${d};s.dispatchEvent(new Event("input",{bubbles:true}));await new Promise(r=>setTimeout(r,60))})()`); await shot(path.join(tmp, `r${n(d)}.png`), { x: 40, y: 80, width: 1200, height: 720 }); }
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "5", "-i", path.join(tmp, "r%03d.png"), "-vf", "tpad=stop_mode=clone:stop_duration=2,scale=840:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", path.join(docs, "replay.gif")]);
  // the sky, once the two settled facts have let go
  await js(`document.querySelector("[data-v=orbit]").click()`); await wait(12000); await shot(path.join(docs, "tension.png"));
  await size(390, 844, true); await cdp("Page.reload"); await wait(2500); await shot(path.join(docs, "phone.png"));
  console.log(["mirror.png", "replay.gif", "tension.png", "phone.png"].map(f => `${f} ${(fs.statSync(path.join(docs, f)).size / 1024).toFixed(0)} KB`).join("\n"));
} finally { ws?.close(); chrome.kill(); web.close(); web.closeAllConnections(); await wait(800); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* the browser still holds a file */ } }
