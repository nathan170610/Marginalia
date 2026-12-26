/**
 * The diary: what the user typed, word for word, one note per day. A Claude Code hook writes it straight to disk,
 * so it costs no tokens at all. recall can still find it when a detail was never saved as a fact.
 */
import fs from "node:fs";
import path from "node:path";
import { safeNotePath } from "./vault";

const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[private key hidden]"],
  [/\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bxox[abprs]-[\w-]{10,}|\bAKIA[A-Z0-9]{16}\b|\bAIza[\w-]{30,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}|\btskey-[\w-]{10,}/g, "[key hidden]"],
  [/((?:password|passwd|passcode|mot de passe|mdp|code pin|pin code|token|secret|api[ _-]?key|clé api)\s*(?:is|est|c'est|:|=)+\s*)\S+/gi, "$1[hidden]"],
  [/(--?(?:api[_-]?key|key|token|secret|password)\s+)(?!-)\S+/gi, "$1[hidden]"], // pasted commands: -ApiKey xxx
  [/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "[key hidden]"], // many services use a bare UUID as key
  [/\b(?:\d[ -]?){13,19}\b/g, "[number hidden]"], [/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}\b/g, "[account hidden]"],
];
export const hideSecrets = (s: string) => SECRETS.reduce((t, [re, to]) => t.replace(re, to), s);

/** What is worth keeping of a prompt: the user's own words, not app messages or long pastes. "" = nothing. */
export function ownWords(prompt: string): string {
  let s = prompt.replace(/<(system-reminder|task-notification|pasted_content|local-command-[a-z]+|command-[a-z]+|ci-monitor-event|side-sessions-event)\b[^>]*>[\s\S]*?<\/\1>/g, m => /^<pasted/.test(m) ? "[pasted text]" : "").replace(/```[\s\S]*?```/g, m => m.length > 400 ? "[code]" : m).trim();
  if (!s || /^Project folder: ~\/Claude\//.test(s) /* opened by new-project: already logged where the user wrote it */ || /^(tool loaded\.?|continue|\[request interrupted.*)$/i.test(s) || /^\/\w[\w-]*$/.test(s)) return "";
  s = hideSecrets(s).replace(/\s*\n\s*/g, " / ").replace(/\[\[|\]\]/g, "");
  return s.length > 4000 ? s.slice(0, 4000) + "…" : s;
}

export function journal(root: string, prompt: string, where = "", now = new Date()): string | null {
  const s = ownWords(prompt); if (!s) return null;
  const p = (n: number) => String(n).padStart(2, "0"), day = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`, id = `Journal/${day}${process.env.ORRERY_DEVICE ? ` ${process.env.ORRERY_DEVICE}` : ""}`, // one diary per computer: they never write to the same file
    f = safeNotePath(root, id);
  const line = `- ${p(now.getHours())}:${p(now.getMinutes())} ${where ? `(${where}) ` : ""}${s}\n`;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (!fs.existsSync(f)) fs.writeFileSync(f, `---\nsummary: What I said to Claude on ${day}, word for word\norbit: asteroid\n---\n# ${day} (journal)\n\n${line}`); else fs.appendFileSync(f, line);
  return id;
}

/** Entry point for Claude Code's UserPromptSubmit hook: JSON on stdin. Prints nothing and never blocks a prompt. */
export function journalFromHook(root: string, stdin: string): void {
  try { const j = JSON.parse(stdin); if (typeof j.prompt === "string") journal(root, j.prompt, path.basename(String(j.cwd || "")).slice(0, 30)); } catch { /* a diary must never get in the way */ }
}
