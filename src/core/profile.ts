/**
 * How the user works: the way they talk, what they expect, what makes a task go better or faster.
 * One small note, read in full at the start of every conversation, so each line has to earn its place.
 */
import fs from "node:fs";
import path from "node:path";
import { safeNotePath } from "./vault";
import { norm } from "./ingest";
import { overlap, plain } from "./text";

export const PROFILE_ID = "Core/How I Work";
export const PROFILE = { talk: "How I talk", want: "What I expect", work: "Doing it better and faster" } as const;
export type ProfileKey = keyof typeof PROFILE;

/** Adds a line under its heading. A line that says almost the same thing is replaced, so habits get sharper instead of piling up. */
export function learn(root: string, key: ProfileKey, text: string): "saved" | "updated" | "known" {
  const f = safeNotePath(root, PROFILE_ID), head = `## ${PROFILE[key]}`, entry = `- ${text.trim().replace(/\s+/g, " ")}`;
  let raw: string;
  try { raw = fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n"); }
  catch { fs.mkdirSync(path.dirname(f), { recursive: true }); raw = `---\nsummary: How I talk, what I expect, and what makes work with me go better and faster\n---\n# How I Work\n\nPart of [[Core/Me]].\n`; }
  const lines = raw.split("\n");
  if (lines.some(l => norm(plain(l)) === norm(text))) return "known";
  let at = lines.findIndex(l => l.trim() === head);
  if (at < 0) { fs.writeFileSync(f, raw.trimEnd() + `\n\n${head}\n${entry}\n`); return "saved"; }
  let end = at + 1; while (end < lines.length && !lines[end].startsWith("## ")) end++;
  for (let i = at + 1; i < end; i++) if (lines[i].startsWith("- ") && overlap(lines[i], text) >= 0.6) { lines[i] = entry; fs.writeFileSync(f, lines.join("\n")); return "updated"; }
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, entry); fs.writeFileSync(f, lines.join("\n")); return "saved";
}
