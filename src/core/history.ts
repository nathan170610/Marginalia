/**
 * Old versions of the notes that say who the user is (Core, Values, Goals), so that a year later the change is visible.
 * One file per note and per day in .history/ (the last state of that day). Hidden from the graph, recall and the brief: it costs no tokens.
 */
import fs from "node:fs";
import path from "node:path";
import { plain } from "./text";

const TRACKED = ["Core", "Values", "Goals"], DAY = /^\d{4}-\d\d-\d\d\.md$/;
export const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function tracked(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => { let es: fs.Dirent[] = []; try { es = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return; }
    for (const e of es) { if (e.name.startsWith(".") || e.name.includes(".sync-conflict-")) continue; const p = `${dir}/${e.name}`; if (e.isDirectory()) walk(p); else if (e.name.endsWith(".md")) out.push(p.slice(0, -3)); } };
  TRACKED.forEach(walk); return out;
}
const dirOf = (root: string, id: string) => path.join(root, ".history", ...id.split("/"));
export function versionsOf(root: string, id: string): string[] { try { return fs.readdirSync(dirOf(root, id)).filter(f => DAY.test(f)).sort().map(f => f.slice(0, 10)); } catch { return []; } }
const readVersion = (root: string, id: string, day: string) => fs.readFileSync(path.join(dirOf(root, id), day + ".md"), "utf8");

/** Keeps today's state of every tracked note that changed. Safe to call often; never deletes anything. */
export function keepVersions(root: string, now = new Date()): number {
  let n = 0; const day = localDay(now);
  for (const id of tracked(root)) {
    try {
      const cur = fs.readFileSync(path.join(root, id + ".md"), "utf8"), last = versionsOf(root, id).pop();
      if (last && readVersion(root, id, last) === cur) continue;
      const dir = dirOf(root, id), tmp = path.join(dir, `${day}.${process.pid}.tmp`); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(tmp, cur); fs.renameSync(tmp, path.join(dir, day + ".md")); n++;
    } catch { /* a history must never block a save */ }
  }
  return n;
}

export interface Change { day: string; id: string; added: string[]; removed: string[] }
const lines = (raw: string) => raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").split("\n").filter(l => l.trim() && !/^#/.test(l.trim())).map(l => plain(l).replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, "$1"));
/** What was added to and taken out of those notes, newest first. The first version of a note is the starting point, not a change. */
export function changesOf(root: string, from = "", to = "9999"): Change[] {
  const out: Change[] = [];
  for (const id of tracked(root)) {
    const vs = versionsOf(root, id); let prev = vs.length ? lines(readVersion(root, id, vs[0])) : [];
    for (const day of vs.slice(1)) { const cur = lines(readVersion(root, id, day)), a = new Set(prev), b = new Set(cur), added = cur.filter(l => !a.has(l)), removed = prev.filter(l => !b.has(l)); prev = cur; if (day >= from && day <= to && (added.length || removed.length)) out.push({ day, id, added, removed }); }
  }
  return out.sort((x, y) => y.day.localeCompare(x.day) || x.id.localeCompare(y.id));
}
/** Since when the history exists, and how many versions it holds. */
export function historyInfo(root: string): { since: string; versions: number; notes: number } {
  let since = "", versions = 0, notes = 0; for (const id of tracked(root)) { const vs = versionsOf(root, id); if (!vs.length) continue; notes++; versions += vs.length; if (!since || vs[0] < since) since = vs[0]; } return { since, versions, notes };
}
