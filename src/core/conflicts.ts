/**
 * Two computers wrote to the same note while apart: Syncthing keeps both versions, the second as "X.sync-conflict-….md".
 * The always-on server folds the bullets that only the second one has back into the note, and keeps the other version aside.
 */
import fs from "node:fs";
import path from "node:path";
import { norm } from "./ingest";
import { overlap, plain } from "./text";

const CONFLICT = /^(.*)\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]+\.md$/i;
export const isConflict = (file: string) => CONFLICT.test(path.basename(file));

function find(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue; const p = path.join(dir, e.name);
    if (e.isDirectory()) find(p, out); else if (isConflict(e.name)) out.push(p);
  }
  return out;
}

/** Returns how many conflict files were folded in. Safe to run again and again. */
export function mergeConflicts(root: string): number {
  let done = 0;
  for (const f of find(root)) {
    const main = path.join(path.dirname(f), CONFLICT.exec(path.basename(f))![1] + ".md"), theirs = fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
    if (!fs.existsSync(main)) { fs.renameSync(f, main); done++; continue; }
    const ours = fs.readFileSync(main, "utf8").replace(/\r\n/g, "\n"), mine = ours.split("\n").map(plain).filter(Boolean), known = new Set(mine.map(norm)), nums = (s: string) => (s.match(/\d+/g) || []).join();
    // each missing bullet goes back under the heading it came from
    let head = ""; const extra = new Map<string, string[]>();
    for (const l of theirs.split("\n")) {
      if (l.startsWith("#")) { head = l.trim(); continue; }
      const p = plain(l); if (!/^[-*]\s/.test(l) || !p || known.has(norm(p)) || mine.some(m => overlap(m, p) > 0.85 && nums(m) === nums(p))) continue;
      (extra.get(head) ?? extra.set(head, []).get(head)!).push(l.trimEnd());
    }
    if (extra.size) {
      const lines = ours.trimEnd().split("\n");
      for (const [h, add] of extra) {
        const at = h ? lines.findIndex(l => l.trim() === h) : -1; if (at < 0) { lines.push(...add); continue; }
        let end = at + 1; while (end < lines.length && !lines[end].startsWith("#")) end++; while (end > at + 1 && !lines[end - 1].trim()) end--;
        lines.splice(end, 0, ...add);
      }
      const tmp = main + ".tmp"; fs.writeFileSync(tmp, lines.join("\n") + "\n"); fs.renameSync(tmp, main);
    }
    const keep = path.join(root, ".orrery", "merged"); fs.mkdirSync(keep, { recursive: true }); fs.renameSync(f, path.join(keep, path.basename(f))); done++;
  }
  return done;
}
