// Which small notes turn around which big one. Pure and cheap: runs on every graph load.
import type { Graph, Note } from "./types";
import { topicOf } from "./topics";
import { fold } from "./text";

const MAX_CHILDREN = 9;
const tokens = (s: string) => new Set(fold(s.replace(/([a-z])([A-Z])/g, "$1 $2")).split(/[^a-z0-9]+/).filter(w => w.length > 3 && !/^\d+$/.test(w) && !COMMON.has(w)));
const COMMON = new Set("project projects projet notes note studio tool tools apps desktop home bot claude index year instructions".split(" "));

/**
 * child id -> parent id, one level deep. `parent: Name` in the frontmatter always wins (`parent: none` keeps a note free), then a note filed
 * inside another ("Projects/Orrery/Neurons"), then the best mix of: a link, a mention, the same subject, a shared word in the title.
 * A parent must be clearly bigger than its child. Core notes are already the centre, and daily notes mention everything: neither takes part.
 */
export function familyOf(g: Graph): Map<string, string> {
  const byId = new Map(g.notes.map(n => [n.id, n])), byName = new Map(g.notes.map(n => [n.title.toLowerCase(), n.id]));
  const near = new Map<string, Set<string>>(); const tie = (a: string, b: string) => { (near.get(a) ?? near.set(a, new Set()).get(a)!).add(b); };
  for (const e of g.edges) { tie(e.source, e.target); tie(e.target, e.source); }
  const topic = new Map(g.notes.map(n => [n.id, topicOf(n)]));
  const free = (n: Note) => n.orbit !== "core" && topic.get(n.id) !== "log" && topic.get(n.id) !== "people" && topic.get(n.id) !== "self";
  const leads = (p: Note, c: Note) => p.folder === c.folder || p.folder !== "" && !/^claude_memory$/i.test(p.folder); // an index is not a project
  const mass = new Map(g.notes.map(n => [n.id, (near.get(n.id)?.size ?? 0) * 2 + Math.sqrt(n.body.length / 40)]));
  const out = new Map<string, string>(), kids = new Map<string, number>();
  const adopt = (c: string, p: string) => { out.set(c, p); kids.set(p, (kids.get(p) ?? 0) + 1); };

  for (const n of g.notes) { // said outright
    const want = (n.meta.parent || "").replace(/^\[\[|\]\]$/g, "").trim(); if (want) { const p = byId.has(want) ? want : byName.get(want.toLowerCase()); if (p && p !== n.id) adopt(n.id, p); continue; }
    const up = n.id.split("/").slice(0, -1).join("/"); if (up.includes("/") && byId.has(up)) adopt(n.id, up);
  }
  for (const [c, p] of [...out]) if (out.has(p)) { out.delete(c); kids.set(p, kids.get(p)! - 1); } // one level only

  const pool = g.notes.filter(free).sort((a, b) => mass.get(b.id)! - mass.get(a.id)! || a.id.localeCompare(b.id)).slice(0, 1500);
  const word = new Map(pool.map(n => [n.id, tokens(n.title)])), low = new Map(pool.map(n => [n.id, fold(n.body.slice(0, 6000))]));
  const roots: Note[] = [];
  for (const n of pool) {
    if (out.has(n.id) || n.meta.parent) { if (!out.has(n.id)) roots.push(n); continue; }
    let best = "", top = 2.9; // below this it is a coincidence, not a family
    if (!kids.get(n.id)) for (const p of roots.length > 200 ? roots.slice(0, 200) : roots) {
      if ((kids.get(p.id) ?? 0) >= MAX_CHILDREN || !leads(p, n) || mass.get(p.id)! < mass.get(n.id)! * 1.25) continue;
      const linked = near.get(n.id)?.has(p.id) ?? false, same = topic.get(n.id) === topic.get(p.id) && topic.get(n.id) !== "other";
      let shared = 0; for (const w of word.get(n.id)!) if (word.get(p.id)!.has(w)) shared++;
      const name = fold(p.title), mention = !linked && name.length > 4 && low.get(n.id)!.includes(name);
      const s = (linked ? 2 : 0) + (mention ? 1.5 : 0) + (same ? 1.5 : 0) + Math.min(2, shared) * 1.6 + mass.get(p.id)! / 200;
      if (s > top) { top = s; best = p.id; }
    }
    if (best) adopt(n.id, best); else roots.push(n);
  }
  return out;
}
