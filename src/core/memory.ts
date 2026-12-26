/**
 * Token-lean views of the vault for an AI. Everything here returns plain text, not JSON,
 * and is budgeted: Claude should be able to answer most questions in one or two calls.
 */
import fs from "node:fs";
import type { Graph, Note, SearchHit } from "./types";
import { isJournal, rank, rarity } from "./search";
import { excerpt, gist, isBlank, keywords, overlap, plain, words } from "./text";
import { learn, PROFILE_ID, type ProfileKey } from "./profile";
import { estimateTokens } from "./brief";
import { safeNotePath } from "./vault";
import { norm } from "./ingest";
import { remember } from "./capture";

const byId = (g: Graph) => new Map(g.notes.map(n => [n.id, n]));
const neighbours = (g: Graph, id: string) => {
  const out = new Set<string>();
  for (const e of g.edges) { if (e.source === id) out.add(e.target); if (e.target === id) out.add(e.source); }
  return out;
};

/** `id: snippet` one per line: ~3x fewer tokens than pretty JSON. */
export function fmtHits(hits: SearchHit[]): string {
  if (!hits.length) return "no matches";
  return hits.map(h => `${h.id}: ${h.snippet}`).join("\n");
}

/** A note as compact text. `section` returns only that heading's block; `maxChars` truncates. */
export function fmtNote(g: Graph, id: string, opts: { section?: string; maxChars?: number } = {}): string {
  const map = byId(g); const n = map.get(id);
  if (!n) throw new Error(`no such note: ${id}`);
  let body = n.body.replace(/^\s*# .*\n/, "").trim();
  if (opts.section) {
    const m = new RegExp(`^(#{1,6})\\s+${opts.section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "im").exec(body);
    if (!m) body = `(no section "${opts.section}"; headings: ${(body.match(/^#{1,6} .*/gm) || []).join(" | ") || "none"})`;
    else { const rest = body.slice(m.index + m[0].length); const end = new RegExp(`^#{1,${m[1].length}}\\s`, "m").exec(rest); body = rest.slice(0, end ? end.index : undefined).trim(); }
  }
  const max = opts.maxChars ?? 6000;
  if (body.length > max) body = body.slice(0, max).trimEnd() + `\n…(truncated at ${max} chars; pass section= or a larger max_chars)`;
  const back = g.notes.filter(x => x.links.includes(id)).map(x => x.id);
  return [`# ${n.title} [${n.id}] (${n.orbit}${n.tags.length ? ", #" + n.tags.join(" #") : ""})`, body,
    n.links.length ? `links: ${n.links.join(", ")}` : "", back.length ? `linked from: ${back.join(", ")}` : ""].filter(Boolean).join("\n");
}

/**
 * One-call answer. Every line of the vault competes: rare query words weigh most, then the note's own rank, then how
 * recent the line is. The best lines come back grouped by note, near-repeats dropped, inside `budget` tokens.
 */
export function recall(g: Graph, query: string, budget = 450): string {
  const q = keywords(query), found = rank(g, query); if (!found.length) return "no matches";
  // the diary is a last resort: opened only when no real note matches, and then for two lines at most
  const facts = found.filter(r => !isJournal(r.n)), diary = !facts.length, ranked = (diary ? found : facts).slice(0, 14);
  const idf = rarity(g, q), top = ranked[0].score, all: { n: Note; l: string; s: number }[] = [];
  for (const { n, score } of ranked) {
    const lines = n.body.split("\n").filter(l => l.trim() && !/^#/.test(l) && !isBlank(l)).map(plain);
    const title = new Set(words(n.title)); let any = false;
    lines.forEach((l, i) => {
      const w = new Set(words(l)); let s = 0; for (const x of q) if (w.has(x)) s += idf.get(x)!; if (!s) return; any = true;
      for (const x of q) if (!w.has(x) && title.has(x)) s += idf.get(x)! * 0.5; // the note is about it even when the line doesn't repeat it
      all.push({ n, l, s: s * (0.45 + 0.55 * score / top) * (0.7 + 0.6 * (i + 1) / lines.length) }); // later lines are newer: a new decision beats the one it replaced
    });
    if (!any) all.push({ n, l: gist(n, 200), s: 0.3 * score / top });
  }
  all.sort((a, b) => b.s - a.s); const floor = all[0].s * 0.42, kept: typeof all = []; let used = 0;
  for (const c of all) {
    if (c.s < floor || kept.length >= (diary ? 2 : 12)) break; const l = excerpt(c.l, q, 260);
    if (kept.some(k => overlap(k.l, l) > 0.6)) continue;
    const cost = estimateTokens(l + "\n- ") + (kept.some(k => k.n === c.n) ? 0 : estimateTokens(`## [${c.n.id}]\n`));
    if (used + cost > budget) { if (!kept.length) kept.push({ ...c, l: l.slice(0, budget * 4 - c.n.id.length - 12) }); continue; }
    kept.push({ ...c, l }); used += cost;
  }
  // where the main note stands today, in case the matching lines are older than that
  const main = all[0].n, now = isJournal(main) ? "" : plain(main.body.split("\n").filter(l => /^\s*[-*]\s/.test(l) && !isBlank(l)).pop() || ""), latest = "latest: " + excerpt(now, q, 200);
  if (now && !kept.some(k => k.l.slice(0, 60) === now.slice(0, 60) || overlap(k.l, now) > 0.6) && used + estimateTokens(latest + "\n- ") <= budget) kept.push({ n: main, l: latest, s: 0 });
  const order = [...new Set(kept.map(k => k.n))];
  return order.map(n => `## [${n.id}]\n` + kept.filter(k => k.n === n).map(k => "- " + k.l).join("\n")).join("\n");
}

/**
 * Connect the dots around a note: its neighbours as one-liners, plus "bridges" — notes that share
 * two or more neighbours with it but aren't linked yet (likely relationships worth confirming with link_notes).
 */
export function explore(g: Graph, id: string, budget = 600): string {
  const map = byId(g); const n = map.get(id);
  if (!n) throw new Error(`no such note: ${id}`);
  const nb = neighbours(g, id);
  const line = (x: Note) => `- ${x.title} [${x.id}] (${x.orbit})${": " + gist(x, 90)}`;
  const out = [`# ${n.id}: ${gist(n)}`, `## Connected (${nb.size})`];
  const ranked = [...nb].map(i => map.get(i)).filter((x): x is Note => !!x).sort((a, b) => ["core", "planet", "moon", "asteroid"].indexOf(a.orbit) - ["core", "planet", "moon", "asteroid"].indexOf(b.orbit));
  for (const x of ranked) { if (estimateTokens(out.join("\n")) > budget * 0.7) { out.push(`- …+${ranked.length - out.length + 2} more`); break; } out.push(line(x)); }
  const shared = new Map<string, number>();
  for (const x of nb) for (const y of neighbours(g, x)) if (y !== id && !nb.has(y)) shared.set(y, (shared.get(y) || 0) + 1);
  const bridges = [...shared].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (bridges.length) { out.push("## Possibly related (share neighbours, not linked)"); for (const [b, c] of bridges) out.push(`- ${map.get(b)?.title ?? b} [${b}] — ${c} shared`); }
  return out.join("\n");
}

/** Small edits without resending the whole note: append text, or replace one exact passage. */
export function editNote(root: string, id: string, op: { append?: string; replace?: { old: string; new: string } }): string {
  const f = safeNotePath(root, id);
  if (!fs.existsSync(f)) throw new Error(`no such note: ${id}`);
  let raw = fs.readFileSync(f, "utf8");
  if (op.replace) {
    const i = raw.indexOf(op.replace.old);
    if (i < 0) throw new Error("text to replace not found (copy it exactly from read_note)");
    if (raw.indexOf(op.replace.old, i + 1) >= 0) throw new Error("text to replace occurs more than once; include more context");
    raw = raw.slice(0, i) + op.replace.new + raw.slice(i + op.replace.old.length);
  }
  if (op.append) raw = raw.replace(/\s*$/, "\n") + op.append.trim() + "\n";
  fs.writeFileSync(f, raw);
  return `updated ${id}`;
}

export interface FactIn { text: string; links?: string[]; note?: string; me?: ProfileKey }
/** Save several facts in one call. Facts the vault already holds are skipped, also when worded slightly differently in the same note. */
export function rememberMany(root: string, g: Graph, facts: FactIn[]): string {
  const known = new Set<string>(), byNote = new Map<string, string[]>();
  for (const n of g.notes) { if (isJournal(n)) continue; const ls: string[] = []; for (const l of n.body.split("\n")) { const p = plain(l).replace(/\[\[[^\]]*\]\]/g, ""), t = norm(p); if (t) { known.add(t); ls.push(p); } } byNote.set(n.id, ls); }
  const saved: string[] = []; let skipped = 0;
  for (const f of facts) {
    if (f.me) { const r = learn(root, f.me, f.text); if (r === "known") skipped++; else saved.push(PROFILE_ID); continue; }
    const p = f.text.replace(/\[\[[^\]]*\]\]/g, ""), k = norm(p), nums = (s: string) => (s.match(/\d+/g) || []).join();
    // same words but another number or date is news, not a repeat
    const near = f.note ? (byNote.get(f.note) ?? []).some(l => overlap(l, p) > 0.85 && nums(l) === nums(p)) : false;
    if (!k || known.has(k) || near) { skipped++; continue; }
    known.add(k); saved.push(remember(root, f.text, { links: f.links, note: f.note }).id);
  }
  return `saved ${saved.length}${saved.length ? " → " + [...new Set(saved)].join(", ") : ""}${skipped ? `; ${skipped} already known` : ""}`;
}
