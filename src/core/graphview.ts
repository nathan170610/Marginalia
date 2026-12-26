// What the renderer needs from a graph. Pure, so the app (files) and the Obsidian plugin (vault API) share it.
import type { Graph } from "./types";
import { findContradictions } from "./consolidate";
import { topicOf, partsOf } from "./topics";
import { familyOf } from "./family";

/** Slim payload for the renderer: no bodies, so it stays small even for big vaults. */
export function graphView(g: Graph) {
  const family = familyOf(g);
  return {
    nodes: g.notes.map(n => ({ id: n.id, title: n.title, orbit: n.orbit, tags: n.tags, summary: n.summary, folder: n.folder, mtime: n.mtime, deg: n.links.length, topic: topicOf(n), parts: partsOf(n.body), parent: family.get(n.id) })),
    edges: g.edges,
    unresolved: g.notes.reduce((a, n) => a + n.unresolved.length, 0),
  };
}
export function noteView(g: Graph, id: string) {
  const n = g.notes.find(x => x.id === id);
  if (!n) throw new Error(`no such note: ${id}`);
  const backlinks = g.notes.filter(x => x.links.includes(id)).map(x => x.id);
  return { id: n.id, title: n.title, orbit: n.orbit, tags: n.tags, body: n.body, links: n.links, backlinks };
}
/** Memory health for the settings panel: orphans, broken links, contradictions, hubs. */
export function healthView(g: Graph) {
  const linked = new Set(g.edges.flatMap(e => [e.source, e.target]));
  const deg = new Map<string, number>(); for (const e of g.edges) for (const k of [e.source, e.target]) deg.set(k, (deg.get(k) || 0) + 1);
  const week = Date.now() - 7 * 864e5;
  return {
    notes: g.notes.length, links: g.edges.length,
    words: g.notes.reduce((a, n) => a + (n.body.match(/\S+/g)?.length || 0), 0),
    orphans: g.notes.filter(n => !linked.has(n.id)).map(n => n.id),
    unresolved: g.notes.flatMap(n => n.unresolved.map(u => ({ from: n.id, to: u }))),
    contradictions: findContradictions(g).map(c => ({ key: c.key, values: c.facts.map(f => f.value), notes: [...new Set(c.facts.map(f => f.note))] })),
    hubs: [...deg].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ id, n })),
    thisWeek: g.notes.filter(n => n.mtime >= week).length,
  };
}
/** Vault-relative id from what the user typed ("Projects/Idea"); throws on names Windows or Obsidian can't store. */
export function cleanId(id: string): string {
  const clean = id.trim().replace(/\\/g, "/").replace(/\.md$/i, "").replace(/^\/+|\/+$/g, "");
  if (!clean || /[<>:"|?*]/.test(clean) || clean.split("/").some(p => !p.trim() || p.startsWith("."))) throw new Error("invalid note name");
  return clean;
}