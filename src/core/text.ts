/** Shared text helpers: one way to split words, so search, recall and duplicate checks agree (French and English). */
import type { Note } from "./types";

const STOP = new Set(("a an and are as at be been but by can did do does for from had has have he her his how i if in is it its me my no not of on or our she so that the their them then they this to up was we were what when where which who why will with you your user " +
  "au aux avec ce ces cet cette dans de des du elle en est et etait etre eu il ils je la le les leur lui ma mais me mes moi mon ne nos notre nous on ou par pas plus pour qu que quel quelle qui sa sans se ses son sont sur ta te tes toi ton tu un une vos votre vous y c d j l m n s t about get go make want need aller faire comment quoi veut veux faut").split(" "));

export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** "Gâteaux" and "gateau", "projects" and "project" meet at the same stem. Deliberately light: no wrong merges. */
const stem = (w: string) => w.length > 4 ? w.replace(/(?:ies)$/, "y").replace(/(?:s|x)$/, "") : w;
export const words = (s: string): string[] => (fold(s).match(/[\p{L}\p{N}]+/gu) || []).map(stem);
/** Query words without filler; falls back to everything when only filler was typed. */
export const keywords = (s: string): string[] => { const all = (fold(s).match(/[\p{L}\p{N}]+/gu) || []); const k = all.filter(w => !STOP.has(w)); return [...new Set((k.length ? k : all).map(stem))]; };

/** A bullet without its dash, clock time or repeated date: what the line actually says. */
export const plain = (l: string) => l.trim().replace(/^[-*]\s+/, "").replace(/^\d\d:\d\d\s+/, "").trim();
/** Template lines nobody filled in yet: "(…)", "(e.g. …)". They cost tokens and say nothing. */
export const isBlank = (l: string) => /^\s*(?:[-*]|\d+\.)?\s*(?:[^:()]{0,40}:)?\s*\((?:…|\.\.\.|e\.g\.)[^)]*\)\s*$/.test(l);
/** 0..1: how much two sentences share, ignoring filler. */
export function overlap(a: string, b: string): number {
  const A = new Set(keywords(a)), B = new Set(keywords(b)); if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++; return n / (A.size + B.size - n);
}
/** Cuts at a word, and centres on the first match when the line is long. */
export function excerpt(line: string, q: string[], max: number): string {
  if (line.length <= max) return line;
  let at = -1; for (const m of line.matchAll(/[\p{L}\p{N}]+/gu)) if (q.includes(stem(fold(m[0])))) { at = m.index!; break; }
  let from = at > max * 0.6 ? at - Math.floor(max * 0.3) : 0; if (from) { const sp = line.indexOf(" ", from); if (sp > 0 && sp < at) from = sp + 1; }
  let to = Math.min(line.length, from + max); if (to < line.length) { const sp = line.lastIndexOf(" ", to); if (sp > from + max * 0.6) to = sp; }
  return (from ? "…" : "") + line.slice(from, to) + (to < line.length ? "…" : "");
}
/** One line that says what a note is about. Auto-made notes ("Memories captured on…") use their newest fact instead. */
export function gist(n: Pick<Note, "summary" | "body">, max = 110): string {
  if (n.summary && !/^Memories captured on/i.test(n.summary)) return excerpt(n.summary, [], max);
  const lines = n.body.split("\n").filter(l => /^\s*[-*]\s/.test(l) && !isBlank(l)).map(plain);
  return lines.length ? excerpt(lines[lines.length - 1].replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, "$1"), [], max) : "";
}
