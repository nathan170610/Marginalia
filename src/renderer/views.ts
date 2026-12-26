// Alternative layouts for the same bodies. Each runs once per vault change, never per frame.
export type View = "orbit" | "neurons" | "constellation" | "timeline" | "list" | "stats" | "mirror";
export const VIEWS: { v: View; icon: string; name: string }[] = [
  { v: "orbit", icon: "◎", name: "Orbit" }, { v: "neurons", icon: "❋", name: "Neurons" }, { v: "constellation", icon: "✦", name: "Constellation" },
  { v: "timeline", icon: "⇢", name: "Timeline" }, { v: "list", icon: "☰", name: "List" }, { v: "stats", icon: "▥", name: "Stats" }, { v: "mirror", icon: "◐", name: "Mirror" },
];
interface N { id: string; folder: string; mtime: number; deg: number; title: string; orbit: string; summary: string }
type P = Map<string, [number, number]>;
const h = (s: string) => { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967295; };

/** Force-directed constellation: links pull, everything repels, folders seed the start angle. Budgeted by vault size. */
export function constellation(nodes: N[], edges: { s: string; t: string }[]): P {
  const n = nodes.length, idx = new Map(nodes.map((v, i) => [v.id, i]));
  const folders = [...new Set(nodes.map(v => v.folder))];
  const x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n);
  nodes.forEach((v, i) => { const a = folders.indexOf(v.folder) / Math.max(1, folders.length) * 6.283 + h(v.id) * 0.9, r = 120 + h(v.id + "r") * 260; x[i] = Math.cos(a) * r; y[i] = Math.sin(a) * r; });
  const E = edges.map(e => [idx.get(e.s), idx.get(e.t)]).filter((p): p is number[] => p[0] !== undefined && p[1] !== undefined);
  const iters = Math.max(30, Math.min(220, Math.floor(4e6 / Math.max(1, n * n))));
  for (let it = 0; it < iters; it++) {
    const cool = 1 - it / iters;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = x[i] - x[j], dy = y[i] - y[j], d2 = dx * dx + dy * dy + 25, f = 2600 / d2;
      vx[i] += dx * f / Math.sqrt(d2); vy[i] += dy * f / Math.sqrt(d2); vx[j] -= dx * f / Math.sqrt(d2); vy[j] -= dy * f / Math.sqrt(d2);
    }
    for (const [a, b] of E) { const dx = x[b] - x[a], dy = y[b] - y[a], d = Math.sqrt(dx * dx + dy * dy) + 0.01, f = (d - 90) * 0.02; vx[a] += dx / d * f; vy[a] += dy / d * f; vx[b] -= dx / d * f; vy[b] -= dy / d * f; }
    for (let i = 0; i < n; i++) { vx[i] -= x[i] * 0.004; vy[i] -= y[i] * 0.004; x[i] += Math.max(-30, Math.min(30, vx[i])) * cool; y[i] += Math.max(-30, Math.min(30, vy[i])) * cool; vx[i] *= 0.6; vy[i] *= 0.6; }
  }
  // fit into roughly ±560 so it frames like the orbit view
  let m = 1; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(x[i]), Math.abs(y[i]) * 1.35);
  const k = 560 / m; const out: P = new Map(); nodes.forEach((v, i) => out.set(v.id, [x[i] * k, y[i] * k])); return out;
}

/** Distance from the centre to the brain's surface in direction (x = front, y = down, z = side), for a unit vector. */
export function brainRadius(x: number, y: number, z: number): number {
  const groove = 1 - 0.17 * Math.exp(-((z / 0.13) ** 2)) * (y < 0.25 ? 1 : 0.3); // the split between the two halves
  const fold = 1 + 0.035 * Math.sin(9 * x + 4 * Math.sin(6 * y + 3 * z)) + 0.03 * Math.sin(11 * z + 5 * Math.sin(5 * x + y * 4));
  const flat = y > 0 ? 1 - 0.28 * y : 1; // flatter underneath
  return groove * fold * flat / Math.sqrt((x / 1.3) ** 2 + (y / 0.98) ** 2 + (z / 1.02) ** 2);
}
const fib = (i: number, n: number): [number, number, number] => { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996323; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
/** Points on the brain's surface, plus the cerebellum and the stem. */
export function brainShell(n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) { const [x, y, z] = fib(i, n), r = brainRadius(x, y, z); out.push([x * r, y * r, z * r]); }
  for (let i = 0; i < n * 0.16; i++) { const [x, y, z] = fib(i, n * 0.16); out.push([-0.82 + x * 0.34, 0.66 + y * 0.24, z * 0.5]); }
  for (let i = 0; i < n * 0.05; i++) { const a = i * 2.4, t = i / (n * 0.05); out.push([-0.34 - t * 0.12 + Math.cos(a) * 0.12, 0.72 + t * 0.5, Math.sin(a) * 0.12]); }
  return out;
}
/** Neurons: every folder gets its own region of the brain, links pull notes together, core notes sit in the middle. Unit = brain radius. */
export function neurons(nodes: (N & { parent?: string })[], edges: { s: string; t: string }[]): Map<string, [number, number, number]> {
  const n = nodes.length, idx = new Map(nodes.map((q, i) => [q.id, i])), folders = [...new Set(nodes.map(q => q.folder))].sort();
  const p = nodes.map(q => { const c = q.orbit === "core" ? [0, 0, 0] : fib(folders.indexOf(q.folder), folders.length).map(k => k * 0.62); return c.map((k, a) => k + (h(q.id + a) - 0.5) * 0.7); });
  const E = edges.map(e => [idx.get(e.s), idx.get(e.t)]).filter((q): q is number[] => q[0] !== undefined && q[1] !== undefined);
  const kin = nodes.map((q, i) => [i, idx.get(q.parent ?? "") ?? -1]).filter(q => q[1] >= 0); for (const [c, m] of kin) p[c] = p[m].map((k, a) => k + (h(nodes[c].id + a + "k") - 0.5) * 0.4);
  const iters = Math.max(20, Math.min(160, Math.floor(3e6 / Math.max(1, n * n)))), rest = 1.15 / Math.cbrt(Math.max(8, n));
  for (let it = 0; it < iters; it++) {
    const cool = 0.5 * (1 - it / iters) + 0.05;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1], dz = p[i][2] - p[j][2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4; if (d > rest * 2) continue;
      const f = (rest * 2 - d) / d * 0.12 * cool; p[i][0] += dx * f; p[i][1] += dy * f; p[i][2] += dz * f; p[j][0] -= dx * f; p[j][1] -= dy * f; p[j][2] -= dz * f;
    }
    for (const [a, b] of E) for (let k = 0; k < 3; k++) { const d = (p[b][k] - p[a][k]) * 0.02 * cool; p[a][k] += d; p[b][k] -= d; }
    for (const [c, m] of kin) { const v = [0, 1, 2].map(k => p[m][k] - p[c][k]), d = Math.hypot(...v) || 1e-4, f = (d - 0.3) / d * 0.3; for (let k = 0; k < 3; k++) { p[c][k] += v[k] * f; p[m][k] -= v[k] * f * 0.08; } }
    for (const q of p) { const d = Math.hypot(q[0], q[1], q[2]) || 1e-4, m = brainRadius(q[0] / d, q[1] / d, q[2] / d) * 0.84; if (d > m) for (let k = 0; k < 3; k++) q[k] *= m / d; }
  }
  return new Map(nodes.map((q, i) => [q.id, p[i] as [number, number, number]]));
}

/** Timeline: x = last edit date, one horizontal lane per folder. */
export function timeline(nodes: N[]): { pos: P; lanes: string[]; t0: number; t1: number } {
  const ts = nodes.map(v => v.mtime).filter(Boolean); const t0 = Math.min(...ts, Date.now()), t1 = Math.max(...ts, t0 + 864e5);
  const lanes = [...new Set(nodes.map(v => v.folder || "(root)"))].sort();
  const pos: P = new Map();
  // half date, half rank: notes edited on the same day still spread out instead of piling up
  const rank = new Map([...nodes].sort((a, b) => a.mtime - b.mtime).map((v, i) => [v.id, i / Math.max(1, nodes.length - 1)]));
  for (const v of nodes) { const li = lanes.indexOf(v.folder || "(root)"); pos.set(v.id, [-620 + 1240 * (0.5 * (v.mtime - t0) / (t1 - t0) + 0.5 * rank.get(v.id)!), (li - (lanes.length - 1) / 2) * 56 + (h(v.id) - 0.5) * 22]); }
  return { pos, lanes, t0, t1 };
}
export const laneY = (i: number, n: number) => (i - (n - 1) / 2) * 56;

const ago = (t: number) => { const d = (Date.now() - t) / 864e5; return d < 1 ? "today" : d < 2 ? "yesterday" : d < 30 ? `${Math.floor(d)} d ago` : new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" }); };
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Plain, fast list: filter text, sort, folder chips. Returns HTML; clicks are handled by the caller via data-id. */
export function listHTML(nodes: N[], q: string, sort: string, folder: string, color: (n: N) => string, pinned: Set<string>): { chips: string; items: string } {
  const folders = [...new Set(nodes.map(v => v.folder || "(root)"))].sort();
  const ql = q.trim().toLowerCase();
  let list = nodes.filter(v => (!folder || (v.folder || "(root)") === folder) && (!ql || (v.title + " " + v.summary + " " + v.id).toLowerCase().includes(ql)));
  list = list.sort(sort === "az" ? (a, b) => a.title.localeCompare(b.title) : sort === "links" ? (a, b) => b.deg - a.deg : (a, b) => b.mtime - a.mtime);
  list.sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)));
  const chips = [`<button class="chip${folder ? "" : " on"}" data-f="">All · ${nodes.length}</button>`, ...folders.map(f => `<button class="chip${f === folder ? " on" : ""}" data-f="${esc(f)}">${esc(f)}</button>`)].join("");
  const items = list.map(v => `<div class="li" data-id="${esc(v.id)}"><i style="--c:${color(v)}"></i><div><b>${pinned.has(v.id) ? "★ " : ""}${esc(v.title)}</b><small>${esc(v.summary || v.id)}</small></div><span>${esc(v.folder || "")}<br>${ago(v.mtime)} · ${v.deg}↔</span></div>`).join("")
    || `<p class="dim" style="padding:12px">No notes match.</p>`;
  return { chips, items };
}
