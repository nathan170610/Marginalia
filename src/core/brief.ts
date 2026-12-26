import type { Graph, Note } from "./types";
import { isJournal, rank, rarity } from "./search";
import { excerpt, gist, isBlank, keywords, plain, words } from "./text";
import { PROFILE_ID } from "./profile";

/** Rough token estimate (~4 chars/token). Good enough for budgeting. */
export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

export interface BriefOptions { budget?: number; recent?: number; topic?: string }
export const BRIEF_BUDGET = 700;

/** Links as plain ids, no unfilled template lines, no blank lines: same facts, fewer tokens. */
const tight = (body: string) => body.replace(/^\s*# .*\n/, "").split("\n").map(l => l.trimEnd()).filter(l => l.trim() && !isBlank(l)).join("\n").replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, "$1");

/**
 * The brief is what an AI reads at the start of every conversation, so it holds only what changes how it acts:
 *   how the user works -> in full
 *   core               -> what is filled in
 *   the topic          -> the lines that match it
 *   planets            -> the latest few in one line, the rest by name (recall gets the detail)
 */
export function buildBrief(g: Graph, opts: BriefOptions = {}): string {
  const budget = opts.budget ?? BRIEF_BUDGET, out: string[] = [];
  let used = 0; const push = (s: string, max = budget) => { const t = estimateTokens(s + "\n"); if (used + t > max) return false; out.push(s); used += t; return true; };
  const short = (n: Note) => n.id.replace(/^Projects\//, "");

  push("# Memory brief (Orrery). More: recall(query).");
  const me = g.notes.find(n => n.id === PROFILE_ID);
  if (me) { let head = ""; push("## Core: how to work with me"); for (const l of tight(me.body).split("\n")) { if (l.startsWith("#")) { head = l.replace(/^#+\s*/, ""); continue; } if (!l.startsWith("- ")) continue; if (head) { if (!push(head + ":", budget * 0.55)) break; head = ""; } if (!push(l, budget * 0.55)) break; } }
  const core = g.notes.filter(n => n.orbit === "core" && n !== me).sort((a, b) => b.links.length - a.links.length || a.id.localeCompare(b.id));
  // a core note that is only template text and pointers says nothing yet: skip it
  const filled = core.map(n => ({ n, text: tight(n.body).split("\n").filter(l => !/^(#|Anchored in|These shape)/.test(l)).join("\n") })).filter(c => c.text);
  if (filled.length) {
    push("\n## Core"); const cap = Math.max(90, Math.floor(budget * 0.3 / filled.length)) * 4;
    for (const { n, text } of filled) push(`${n.title}:\n${text.length > cap ? text.slice(0, cap).replace(/\n[^\n]*$/, "") + `\n…(read_note ${n.id})` : text}`);
  }
  const seen = new Set<string>();
  if (opts.topic) {
    const q = keywords(opts.topic), hits = rank(g, opts.topic).filter(h => h.n.orbit !== "core").slice(0, 3).filter((h, i, a) => h.score > a[0].score * 0.35), idf = rarity(g, q);
    if (hits.length) push(`\n## Relevant to "${opts.topic.slice(0, 60)}"`);
    for (const { n } of hits) {
      const lines = n.body.split("\n").filter(l => l.trim() && !l.startsWith("#") && !isBlank(l)).map(plain);
      const best = lines.map((l, i) => { const w = new Set(words(l)); return { l, s: q.reduce((a, x) => a + (w.has(x) ? idf.get(x)! : 0), 0) * (0.7 + 0.6 * (i + 1) / lines.length) }; }).sort((a, b) => b.s - a.s)[0]; // newer lines win close calls
      if (!push(`- ${n.id}: ${excerpt(best?.l || gist(n), q, 200)}`)) break; seen.add(n.id);
      const last = lines[lines.length - 1]; if (n === hits[0].n && last && last !== best?.l) push(`  latest: ${excerpt(last, q, 220)}`);
    }
  }
  const planets = g.notes.filter(n => n.orbit === "planet" && !/^(Inbox|Journal)\//.test(n.id)).sort((a, b) => b.mtime - a.mtime || a.id.localeCompare(b.id));
  if (planets.length) {
    push("\n## Planets, newest first"); const rest: string[] = []; let full = 0;
    for (const n of planets) { if (seen.has(n.id)) continue; if (full < (opts.recent ?? 5) && push(`- ${short(n)}: ${gist(n, 90)}`, budget - 60)) full++; else rest.push(short(n)); }
    let line = "Also: ", first = true; for (const r of rest) { const next = line + (first ? "" : ", ") + r; if (used + estimateTokens(next + ", …\n") > budget - 15) { line += ", …"; break; } line = next; first = false; }
    if (!first) push(line);
  }
  push(`(${g.notes.filter(n => !isJournal(n)).length} notes)`);
  return out.join("\n");
}
