// Grows the neurons: every note becomes a cell whose main dendrites are its sections and whose tips are its lines; every link becomes an axon
// that is thick at the cell, thin on the way, and splits into fine terminals near the other cell. Branches lose width at each fork
// (Rall's 3/2 rule: two equal children each keep 0.63 of the parent). Runs once per vault change; the graphics card does the rest.
type V3 = [number, number, number];
export interface ArborNode { id: string; p: V3; /** cell radius, brain units */ r: number; parts: { h: string; n: number }[] }
export interface Arbor {
  /** x0 y0 z0 r0 · x1 y1 z1 r1 · owner u0 u1 0 */ seg: Float32Array; segs: number;
  /** x y z r · owner u level 0 */ bead: Float32Array; beads: number;
  labels: { node: number; h: string; p: V3 }[];
  /** what can be clicked: the end of a section (line -1) and each line of the note */ cells: { node: number; p: V3; r: number; h: string; line: number }[];
}
export const SEG_STRIDE = 12, BEAD_STRIDE = 8;

const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (a: number) => () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function growArbor(nodes: ArborNode[], edges: { s: number; t: number }[]): Arbor {
  const seg: number[] = [], bead: number[] = [], labels: Arbor["labels"] = [], cells: Arbor["cells"] = [];
  const budget = nodes.length ? 90000 / nodes.length : 0, rich = Math.min(1, budget / 700); // very big vaults get plainer cells
  interface Pt { p: V3; u: number; r: number; d: V3 }
  const put = (o: number, a: Pt, b: Pt) => { seg.push(...a.p, a.r, ...b.p, b.r, o, a.u, b.u, 0); };
  /** Draws a chain of points as one smooth curve (Catmull-Rom), `sub` pieces between two points. */
  const strand = (o: number, q: Pt[], sub: number) => {
    let prev = q[0]; if (rich < 0.5) sub = 1;
    for (let i = 0; i + 1 < q.length; i++) { const a = q[Math.max(0, i - 1)].p, b = q[i].p, c = q[i + 1].p, d = q[Math.min(q.length - 1, i + 2)].p;
      for (let k = 1; k <= sub; k++) { const t = k / sub, f = (j: number) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
        const next: Pt = { p: [f(0), f(1), f(2)], u: q[i].u + (q[i + 1].u - q[i].u) * t, r: q[i].r + (q[i + 1].r - q[i].r) * t, d: q[i].d }; put(o, prev, next); prev = next; } }
  };
  const dot = (o: number, q: Pt, r: number, level: number) => { bead.push(...q.p, r, o, q.u, level, 0); };

  nodes.forEach((n, o) => {
    const rnd = rng(hash(n.id)), jit = (): V3 => [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], R = n.r;
    const total = n.parts.reduce((a, p) => a + p.n, 0), reach = Math.min(0.36, R * 3.4 + 0.012 * Math.sqrt(total)), full = reach * 1.75;
    /** A wandering branch that keeps roughly to its direction, tapering from r0 to r1. */
    const branch = (from: Pt, dir: V3, length: number, r0: number, r1: number): Pt[] => {
      const steps = Math.max(3, Math.round(length / 0.017)), h = length / steps, out: Pt[] = [{ ...from, r: r0 }]; let d = unit(dir); const curl = jit();
      for (let i = 1; i <= steps; i++) { d = unit(add(add(d, jit(), 0.44), curl, 0.2)); const q: Pt = { p: add(out[i - 1].p, d, h), u: Math.min(1, out[i - 1].u + h / full), r: r0 + (r1 - r0) * Math.pow(i / steps, 0.7), d }; out.push(q); }
      strand(o, out, r0 > R * 0.2 ? 4 : r0 > R * 0.06 ? 3 : 2); return out;
    };
    // sections; a note without headings is split into groups of lines, and even an empty note is a small star
    let at0 = 0, parts = n.parts.map(p => { const q = { ...p, from: at0 }; at0 += p.n; return q; });
    if (parts.length < 3) { const whole = parts.filter(p => !p.h), named = parts.filter(p => p.h), lines = whole.reduce((a, p) => a + p.n, 0), k = Math.max(3 - named.length, Math.min(6, Math.ceil(lines / 5))); let from = 0; parts = [...named, ...Array.from({ length: k }, (_, i) => { const q = { h: "", n: Math.floor((lines + i) / k), from }; from += q.n; return q; })]; }
    const twist = rnd() * 6.283;
    parts.forEach((part, i) => {
      const y = 1 - 2 * (i + 0.5) / parts.length, rr = Math.sqrt(1 - y * y), a = i * 2.39996 + twist, dir = unit(add([Math.cos(a) * rr, y, Math.sin(a) * rr], jit(), 0.5));
      const L = reach * (0.5 + 0.35 * rnd() + 0.15 * Math.min(1, part.n / 8)), trunk = branch({ p: add(n.p, dir, R * 0.55), u: 0, r: 0, d: dir }, dir, L, R * 0.46, R * 0.15), end = trunk[trunk.length - 1];
      dot(o, end, R * (0.2 + 0.03 * Math.min(5, part.n)), 1); if (part.h) { labels.push({ node: o, h: part.h, p: end.p }); cells.push({ node: o, p: end.p, r: R * (0.2 + 0.03 * Math.min(5, part.n)), h: part.h, line: -1 }); }
      const tips = Math.max(rich > 0.5 ? 2 : 0, Math.round(Math.min(18, part.n) * rich));
      for (let j = 0; j < tips; j++) {
        const at = rnd() < 0.5 ? end : trunk[Math.floor(trunk.length * (0.35 + 0.6 * rnd()))], twig = branch(at, add(at.d, jit(), 2.1), reach * (0.2 + 0.3 * rnd()), Math.min(at.r, R * 0.13), R * 0.035), tip = twig[twig.length - 1];
        if (j < part.n) { // a line of the note: a tiny cell of its own, with its own hairs
          dot(o, tip, R * 0.115, 2); cells.push({ node: o, p: tip.p, r: R * 0.115, h: part.h, line: part.from + j });
          if (rich > 0.6) for (let k = 0; k < 4; k++) { const hair = branch(tip, add(mix(tip.d, unit(jit()), 0.75), jit(), 0.6), reach * (0.05 + 0.08 * rnd()), R * 0.045, R * 0.012); if (k < 2) dot(o, hair[hair.length - 1], R * 0.032, 3); }
        }
        for (let k = 0; k < 2 && rich > 0.6; k++) if (rnd() < 0.7) { const m = twig[1 + Math.floor((twig.length - 1) * rnd() * 0.8)], hair = branch(m, add(m.d, jit(), 2.4), reach * (0.08 + 0.12 * rnd()), m.r * 0.63, R * 0.018); if (rnd() < 0.5) dot(o, hair[hair.length - 1], R * 0.045, 3); }
      }
    });
  });

  edges.forEach((e, j) => {
    const A = nodes[e.s], B = nodes[e.t], o = nodes.length + j, rnd = rng(hash(A.id + ">" + B.id)), jit = (): V3 => [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
    const D = len(add(B.p, A.p, -1)) || 0.01, c1 = add(mix(A.p, B.p, 0.3), jit(), D * 0.5), c2 = add(mix(A.p, B.p, 0.7), jit(), D * 0.5), N = Math.max(8, Math.min(40, Math.round(D / 0.022 * Math.max(0.4, rich)))), thin = 0.0032;
    const at = (t: number): V3 => mix(mix(mix(A.p, c1, t), mix(c1, c2, t), t), mix(mix(c1, c2, t), mix(c2, B.p, t), t), t);
    const pts: Pt[] = Array.from({ length: N + 1 }, (_, i) => { const t = i / N; return { p: add(at(t), jit(), 0.012 * Math.sin(t * Math.PI)), u: t, d: unit(add(at(Math.min(1, t + 0.02)), at(Math.max(0, t - 0.02)), -1)), r: thin + (A.r * 0.3 - thin) * Math.exp(-t * D / A.r * 0.55) + (B.r * 0.22 - thin) * Math.exp(-(1 - t) * D / B.r * 0.55) }; });
    strand(o, pts, 3); for (let i = 0; i < N; i++) { if (i > 2 && i < N - 2 && rnd() < 0.16) dot(o, pts[i], thin * 1.7, 3); }
    const fork = (cell: ArborNode, from: number, dirU: number) => { // fine terminals that reach around the cell and end in a button
      const start = pts[Math.round(from * N)], goal = add(cell.p, unit(jit()), cell.r * (1.5 + 1.6 * rnd())), steps = 6, line: Pt[] = [{ ...start, r: thin * 0.8 }];
      for (let i = 1; i <= steps; i++) { const t = i / steps, q: Pt = { p: add(mix(start.p, goal, t), jit(), 0.02 * Math.sin(t * Math.PI)), u: start.u + (dirU - start.u) * t, r: thin * (0.8 - 0.35 * t), d: start.d }; line.push(q); }
      strand(o, line, 3); dot(o, line[steps], thin * 1.35, 3);
    };
    if (rich > 0.4) { for (let i = 0; i < 4; i++) fork(B, 0.6 + 0.09 * i, 1); for (let i = 0; i < 2; i++) fork(A, 0.32 - 0.1 * i, 0); }
  });
  return { seg: new Float32Array(seg), segs: seg.length / SEG_STRIDE, bead: new Float32Array(bead), beads: bead.length / BEAD_STRIDE, labels, cells };
}
