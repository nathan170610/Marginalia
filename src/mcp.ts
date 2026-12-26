import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { api } from "./core/api";
import { resolveVault } from "./core/config";
import { loadVault, touchUsage } from "./core/vault";
import { reviewText } from "./core/consolidate";
import { keepVersions } from "./core/history";
import { changeText, refreshStats } from "./core/stats";
import { labelBatch, saveLabels, TYPES } from "./core/mirror";
import { TOPICS } from "./core/topics";
import { portraitData, saveInsight, savePortrait, SURE, tensionText } from "./core/insights";
import { fmtHits, fmtNote, recall, explore, editNote, rememberMany, type FactIn } from "./core/memory";

const vault = resolveVault();

/** Sent to Claude once when it connects. Every word here is paid for in every conversation: keep it short. */
const INSTRUCTIONS = `Orrery is the user's long-term memory. Precise, and cheap in tokens.
Read: call get_brief once per conversation, with topic=. After that recall; read_note only for a whole note or section. Never re-read what is already in context.
Write with remember, without asking, in one batched call: every decision, preference, plan, person, event and result, with names, numbers, dates, reasons and next step, one self-contained sentence each, [[links]] to related notes. Project facts go to note "Projects/<name>".
Learn the user with me=: "talk" (how they phrase things and what they mean by it), "want" (what they expect, what annoys them), "work" (what makes a task go better or faster next time). Save one when they correct you, repeat themselves or are clearly pleased. General habits only, never one-off details.
Fix a note with edit_note. If two facts about the user disagree, don't ask: explain them by context (mirror_tensions). Never save passwords or keys.`;

const server = new McpServer({ name: "orrery", version: "0.5.0" }, { instructions: INSTRUCTIONS });
const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const int = (min: number, max: number) => z.number().int().min(min).max(max).optional();

server.tool("get_brief", "Once, at the start: how the user works, who they are, what matters for the topic, their projects.",
  { topic: z.string().optional(), budget: int(200, 8000).describe("tokens, default 700") },
  async ({ budget, topic }) => text(api.brief(vault, budget, topic)));

server.tool("recall", "Answers a question from memory: the best matching lines across all notes. Use specific words.",
  { query: z.string(), budget: int(100, 3000).describe("tokens, default 450") },
  async ({ query, budget }) => { const out = recall(loadVault(vault), query, budget); touchUsage(vault, [...out.matchAll(/^## \[([^\]]+)\]/gm)].map(m => m[1])); return text(out); });

server.tool("search", "Note ids with one matching line each.", { query: z.string(), limit: int(1, 20) },
  async ({ query, limit }) => text(fmtHits(api.search(vault, query, limit ?? 6))));

server.tool("read_note", "One note, or only the heading given in section.", { id: z.string(), section: z.string().optional(), max_chars: int(200, 40000) },
  async ({ id, section, max_chars }) => { const out = fmtNote(loadVault(vault), id, { section, maxChars: max_chars }); touchUsage(vault, [id]); return text(out); });

server.tool("explore", "A note's neighbours, and likely links that are missing.", { id: z.string(), budget: int(150, 3000) },
  async ({ id, budget }) => { const out = explore(loadVault(vault), id, budget); touchUsage(vault, [id]); return text(out); });

server.tool("review_memory", "Contradictions to ask about, and Inbox items to file. About once a week.", {}, async () => text(reviewText(loadVault(vault))));

server.tool("how_i_changed", "How the user changed: subjects, words, and the notes about them, for the last N days against the N before.", { days: int(1, 3650).describe("default 30") },
  async ({ days }) => { keepVersions(vault); await refreshStats(vault, 600); return text(changeText(vault, days ?? 30)); });

server.tool("mirror_label_batch", "The user's messages not yet sorted for the Mirror, a few at a time. Sort them, then mirror_save_labels. Never asks the user.", { limit: int(1, 60).describe("default 25") },
  async ({ limit }) => text(labelBatch(vault, limit)));
server.tool("mirror_save_labels", "Saves one type and one topic per message id. Each message once.", { labels: z.array(z.object({ id: z.string(), type: z.enum(TYPES), topic: z.enum(TOPICS) })).max(60) },
  async ({ labels }) => { const r = saveLabels(vault, labels); return text(`saved ${r.saved}, skipped ${r.skipped}, ${r.left} left`); });

server.tool("mirror_tensions", "Pairs of facts about the user that seem to disagree. Explain each by its context with mirror_save_insight, without asking the user.", { limit: int(1, 20).describe("default 6") },
  async ({ limit }) => text(tensionText(vault, limit)));
server.tool("mirror_save_insight", "Settles one pair: one sentence that explains both facts. No text = they don't really disagree, drop it.", { id: z.string(), text: z.string().optional(), sure: z.enum(SURE).optional() },
  async ({ id, text: t, sure }) => { const out = saveInsight(vault, id, t, sure); keepVersions(vault); return text(out); });
server.tool("mirror_portrait_data", "Everything needed to write the user's portrait: this month, the month before, insights, the last portrait.", {}, async () => text(portraitData(vault)));
server.tool("mirror_save_portrait", "Saves the portrait as today's section of Core/Portrait.", { text: z.string() }, async ({ text: t }) => { const out = savePortrait(vault, t); keepVersions(vault); return text(out); });

const me = z.enum(["talk", "want", "work"]).optional();
server.tool("remember", "Save facts, one sentence each. note or me applies to every plain string. Repeats are skipped.",
  { facts: z.array(z.union([z.string(), z.object({ text: z.string(), note: z.string().optional(), me, links: z.array(z.string()).optional() })])).optional(),
    note: z.string().optional().describe("default: today's Inbox"), me, text: z.string().optional(), links: z.array(z.string()).optional() },
  async ({ facts, text: t, links, note, me }) => {
    const all: FactIn[] = [...(facts ?? []).map(f => typeof f === "string" ? { text: f, note, me } : { ...f, note: f.note ?? note, me: f.me ?? (f.note ? undefined : me) }), ...(t ? [{ text: t, links, note, me }] : [])];
    if (!all.length) throw new Error("give facts[]");
    const out = rememberMany(vault, loadVault(vault), all); keepVersions(vault); return text(out);
  });

server.tool("edit_note", "Append text, or replace one exact passage.", { id: z.string(), append: z.string().optional(), old: z.string().optional(), new: z.string().optional() },
  async ({ id, append, old, new: nw }) => { const out = editNote(vault, id, { append, replace: old !== undefined ? { old, new: nw ?? "" } : undefined }); keepVersions(vault); return text(out); });

server.tool("update_note", "Rewrite a whole note. Prefer edit_note; never drop what the user wrote.", { id: z.string(), body: z.string() },
  async ({ id, body }) => { api.write(vault, id, body); keepVersions(vault); return text(`updated ${id}`); });

server.tool("link_notes", "Link two related notes.", { from: z.string(), to: z.string(), reason: z.string().optional() },
  async ({ from, to, reason }) => { const r = api.link(vault, from, to, reason); return text(r.linked ? `linked ${from} → ${to}` : `not linked: ${r.reason}`); });

keepVersions(vault); // today's starting point, before anything is changed
// Claude Code deletes old conversations: count them now and then, even if the app is never opened. Late and rare, so that it slows nothing down.
setTimeout(() => { refreshStats(vault, 3 * 3600).catch(() => { /* counted next time */ }); }, 45000).unref();
server.connect(new StdioServerTransport());
