import type { Graph, SearchHit, Note } from "./types";
import { words, keywords, excerpt, isBlank, plain } from "./text";

/** The raw diary of what the user typed (journal.ts). Kept word for word, so it ranks below the facts drawn from it. */
export const isJournal = (n: { id: string }) => n.id.startsWith("Journal/");
const ORBIT = { core: 1.3, planet: 1.15, moon: 1, asteroid: 0.9 };

export interface Scored { n: Note; score: number }
/** How rare each query word is across the vault: rare words decide, common ones barely count. */
export function rarity(g: Graph, q: string[]): Map<string, number> {
  const N = g.notes.length || 1, docs = g.notes.map(n => new Set(words(`${n.title} ${n.id} ${n.tags.join(" ")} ${n.body}`)));
  return new Map(q.map(w => { const df = docs.filter(d => d.has(w)).length; return [w, Math.log(1 + (N - df + 0.5) / (df + 0.5))]; }));
}

/** BM25 plus title and tag boosts, then a little activation flows along links, the way one memory brings back its neighbours. */
export function rank(g: Graph, query: string): Scored[] {
  const q = keywords(query); if (!q.length) return [];
  const idf = rarity(g, q), docs = g.notes.map(n => ({ n, t: words(n.title + " " + n.id), g: words(n.tags.join(" ")), b: words(n.summary + " " + n.body) }));
  const avg = docs.reduce((a, d) => a + d.b.length + 1, 0) / (docs.length || 1) || 1, base = new Map<string, number>();
  for (const d of docs) {
    let score = 0, met = 0;
    for (const w of q) {
      let tf = 0; for (const x of d.b) if (x === w) tf++;
      const inT = d.t.includes(w), inG = d.g.includes(w); if (tf || inT || inG) met++;
      score += idf.get(w)! * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (d.b.length + 1) / avg)) + (inT ? 3 : 0) + (inG ? 1.5 : 0));
    }
    if (score > 0) base.set(d.n.id, score * (0.6 + 0.4 * met / q.length) * ORBIT[d.n.orbit] * (isJournal(d.n) ? 0.4 : 1));
  }
  const flow = new Map(base), deg = new Map<string, number>();
  for (const e of g.edges) { deg.set(e.source, (deg.get(e.source) || 0) + 1); deg.set(e.target, (deg.get(e.target) || 0) + 1); }
  // only notes that already match gain from their neighbours: links re-rank, they never bring in noise
  for (const e of g.edges) for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) if (base.has(a) && base.has(b)) flow.set(b, flow.get(b)! + 0.18 * base.get(a)! / Math.sqrt(deg.get(a)!));
  return g.notes.filter(n => flow.has(n.id)).map(n => ({ n, score: flow.get(n.id)! })).sort((a, b) => b.score - a.score || a.n.id.localeCompare(b.n.id));
}

export function search(g: Graph, query: string, limit = 8): SearchHit[] {
  const q = keywords(query);
  return rank(g, query).slice(0, limit).map(({ n, score }) => ({ id: n.id, title: n.title, orbit: n.orbit, score: +score.toFixed(3), snippet: excerpt(bestLine(n, q), q, 140) }));
}
function bestLine(n: Note, q: string[]): string {
  let best = n.summary, top = 0;
  for (const l of n.body.split("\n")) { if (!l.trim() || l.startsWith("#") || isBlank(l)) continue; const w = new Set(words(l)); const s = q.filter(x => w.has(x)).length; if (s > top) { top = s; best = plain(l); } }
  return best.replace(/\s+/g, " ");
}
