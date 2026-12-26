import fs from "node:fs";
import path from "node:path";
import { loadVault, safeNotePath } from "./vault";
import { graphView, noteView, healthView, cleanId } from "./graphview";
import { search } from "./search";
import { buildBrief } from "./brief";
import { remember } from "./capture";
import { stats, wordView } from "./stats";
import { mirrorData, pullsOf } from "./insights";

export const graphPayload = (root: string) => { const g = loadVault(root); return { ...graphView(g), pulls: pullsOf(root, g) }; };
export const readNote = (root: string, id: string) => noteView(loadVault(root), id);
export function writeNote(root: string, id: string, body: string) {
  const f = safeNotePath(root, id);
  if (!fs.existsSync(f)) throw new Error("note does not exist");
  const raw = fs.readFileSync(f, "utf8");
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw);
  fs.writeFileSync(f, (m ? m[0] : "") + body);
  return { id, saved: true };
}
export function linkNotes(root: string, a: string, b: string, reason = "") {
  const g = loadVault(root);
  if (!g.notes.some(n => n.id === a)) throw new Error(`no such note: ${a}`);
  if (!g.notes.some(n => n.id === b)) throw new Error(`no such note: ${b}`);
  if (a === b) throw new Error("cannot link a note to itself");
  if (g.notes.find(n => n.id === a)!.links.includes(b)) return { linked: false, reason: "already linked" };
  fs.appendFileSync(safeNotePath(root, a), `\n- related: [[${b}]]${reason ? " — " + reason.replace(/\n/g, " ") : ""}\n`);
  return { linked: true };
}
/** New note from the app. Ids are vault-relative ("Projects/Idea"); refuses to overwrite. */
export function createNote(root: string, id: string, body = "") {
  const clean = cleanId(id);
  const f = safeNotePath(root, clean);
  if (fs.existsSync(f)) throw new Error("a note with that name already exists");
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body || `# ${path.basename(clean)}\n\n`);
  return { id: clean };
}
/** Which bigger note this one turns around: a note id, "none" to keep it free, "" to let Orrery decide. Only touches the `parent:` line. */
export function setParent(root: string, id: string, parent: string) {
  const g = loadVault(root), f = safeNotePath(root, id); if (!g.notes.some(n => n.id === id)) throw new Error("no such note"); if (parent === id) throw new Error("a note cannot turn around itself");
  if (parent && parent !== "none" && !g.notes.some(n => n.id === parent)) throw new Error("no such note: " + parent);
  const raw = fs.readFileSync(f, "utf8"), nl = raw.includes("\r\n") ? "\r\n" : "\n", m = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(raw);
  const keep = m ? m[1].split(/\r?\n/).filter(l => !/^parent:/i.test(l)) : [], head = parent ? [...keep, "parent: " + parent] : keep, body = m ? raw.slice(m[0].length) : raw;
  fs.writeFileSync(f, head.length ? ["---", ...head, "---", ""].join(nl) + body : body); return { id, parent };
}
export const vaultHealth = (root: string) => healthView(loadVault(root));
export const api = {
  graph: graphPayload, note: readNote, write: writeNote, remember, link: linkNotes, create: createNote, health: vaultHealth, parent: setParent, stats, word: wordView, mirror: mirrorData,
  search: (root: string, q: string, limit?: number) => search(loadVault(root), q, limit),
  brief: (root: string, budget?: number, topic?: string) => buildBrief(loadVault(root), { budget, topic }),
};
