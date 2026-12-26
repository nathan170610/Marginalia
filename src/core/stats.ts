/**
 * Numbers about how the user works with Claude and what the vault holds. Two halves:
 *  - refreshStats: reads this computer's Claude Code conversations (only the new end of each file) and keeps COUNTS in .stats/<computer>.json.
 *    Claude Code deletes old conversations after a while; the counts stay. The files sync with the vault, so every device sees all computers.
 *  - statsView: turns the counts of all computers plus the notes into what the Stats tab shows, for one period and the period before it.
 * No sentence of a conversation is stored: only its title and how often each single word was used. Nothing here ever costs a token.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadVault } from "./vault";
import { healthView } from "./graphview";
import { ownWords } from "./journal";
import { scoreText, topicOf, TOPICS, type Topic } from "./topics";
import { isJournal } from "./search";
import { isBlank } from "./text";
import { changesOf, historyInfo, keepVersions, localDay } from "./history";

const VERSION = 1;
export const KINDS = ["build", "fix", "change", "learn", "find", "check", "talk"] as const;
type Kind = typeof KINDS[number];
/** time (s), words, topic, kind */
type Prompt = [number, number, number, number];
interface Conv { size: number; off: number; title: string; cwd: string; prompts: Prompt[]; /** day -> tokens written, read new, read again, tools used */ days: Record<string, [number, number, number, number]>; /** day -> topic -> word -> times */ words: Record<string, Record<string, Record<string, number>>>; mid?: string; mu?: [number, number, number]; md?: string }
interface Vault { day: string; notes: number; words: number; links: number; facts: number }
interface Store { v: number; device: string; updated: number; files: Record<string, Conv>; vault: Vault[] }

// ---------- words ----------
const FILLER = new Set(("a an and are as at be been but by can could did do does for from had has have having he her him his how i if in into is it its me my no nor not of off on or our out over own she should so some such than that the their them then there these they this those through to too under until up us very was we were what when where which while who whom why will with would you your yours yourself " +
  "about above after again all also am any because before being below between both cannot down during each few further here itself just let more most much must myself now once only other same shall since still though upon via within without yet " +
  "yeah yes okay like really actually literally basically maybe kind sort stuff thing things something anything everything nothing someone want wants wanted need needs get gets getting got give gave gives given going gonna goes come comes coming make makes making made take takes taking took put puts say says said tell tells told know knows think thinks thought see sees look looks looking use uses used using way ways lot lots bit good better best great nice cool sure right well even ever never always one two three first last next new old big small little time times day days every many another don doesn didn isn aren wasn won can couldn shouldn wouldn ain ll ve re im ive id dont doesnt didnt cant wont thats whats theres lets please thanks thank hey hello hi oh ok blah etc able else enough instead already around back able try tries trying tried keep keeps kept start stop done work works working worked mean means example especially probably usually pretty quite rather whole whatever whichever anyway " +
  "au aux avec ce ces cet cette ça ca dans de des du elle elles en est et été etait était être etre eu il ils je j' l' d' c' qu' n' m' s' t' la le les leur leurs lui ma mais me mes moi mon ne nos notre nous on ont ou où par pas plus pour qu que quel quelle quels quelles qui sa sans se ses son sont sur ta te tes toi ton tu un une vos votre vous y " +
  "ai as a avait avoir avais avons avez aussi alors après avant bah ben bien bon bonne car cela celle celui ceux chaque chose choses comme comment d'accord depuis donc encore entre euh fait faire fais faites faut fois genre hein ici jamais juste là lequel laquelle lors même meme mieux moins non oui ouais parce pendant peu peut peux pourquoi pouvoir pouvais presque prends prendre puis quand quoi rien sais savoir sera serait si sinon soit sous suis tant tellement toujours tous tout toute toutes très trop truc trucs va vais vas vers veut veux veulent vois voir voilà vraiment coup quelque quelques autre autres petit petite grand grande dire dis dit mets mettre mis ainsi afin tandis aujourd'hui aujourd hui met enfin bref voila quoi bcp stp").split(" "));
/** Words that say something, as typed (accents kept, plural s dropped). Addresses, paths, codes and numbers are not words. */
export function tellingWords(s: string): string[] {
  const t = s.normalize("NFC").toLowerCase().replace(/https?:\S+|\S+@\S+|\S*[\\/]\S*[\\/]\S*|\[(?:pasted text|code|key hidden|private key hidden|number hidden|account hidden|hidden)\]/g, " ").replace(/[’`]/g, "'").replace(/\b(?:[ldjmtscn]|qu)'/g, " ");
  return (t.match(/[\p{L}\p{N}_]+(?:-[\p{L}]+)*/gu) || []).filter(w => w.length > 2 && w.length < 25 && !/[\d_]/.test(w)).map(w => w.length > 4 && /[^sui]s$/.test(w) ? w.slice(0, -1) : w).filter(w => !FILLER.has(w) && !FILLER.has(w + "s"));
}
const wordCount = (s: string) => (s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;

const ASK: [Kind, RegExp][] = [
  ["fix", /\b(bugs?|fix|fixed|broken|crash\w*|errors?|doesn'?t work|not working|isn'?t working|won'?t|problem|erreurs?|probl[eè]mes?|r[eé]pare\w*|corrige\w*)\b|marche (?:pas|plus)|fonctionne (?:pas|plus)/i],
  ["learn", /\b(explain|why|what (?:is|are|does)|how (?:does|do|come)|teach|understand|summar\w+|explique\w*|pourquoi|comprends?|comprendre|r[eé]sum\w+|r[eé]vis\w+|exercices?|apprendre)\b|c'est quoi|qu'est-ce/i],
  ["find", /\b(find|search|look up|look for|where|which one|compare|prices?|cheap\w*|cherche\w*|trouve\w*|recherche\w*|compare\w*|prix|horaires?)\b/i],
  ["build", /\b(build|create|make|develop|code|write|generate|design|install|set ?up|add|cr[eé]e\w*|fais|faire|construi\w*|[eé]cri[st]?|g[eé]n[eè]re\w*|ajoute\w*|installe\w*|d[eé]veloppe\w*)\b/i],
  ["change", /\b(change|modify|improve|better|polish|update|move|remove|replace|rename|bigger|smaller|modifie\w*|am[eé]liore\w*|enl[eè]ve\w*|retire\w*|remplace\w*|d[eé]place\w*|mets|plus (?:grand|petit|beau))\b/i],
];
const STATUS = /\b(done|finished|ready|working|normal|good|happening|fini|pr[eê]t|bon|termin[eé])\b.*\?|\?.*\b(done|good)\b/i;
export function kindOf(text: string, n: number): Kind { if (n < 16 && STATUS.test(text)) return "check"; if (n < 4) return "talk"; for (const [k, re] of ASK) if (re.test(text)) return k; return "talk"; }
/** What one message is about: its own words, else what the conversation was already about. */
function topicOfPrompt(text: string, c: Conv): Topic {
  const own = scoreText("", text.replace(/\bclaude\b(?! (?:code|api|app))/gi, " ")); if (own.score >= 2) return own.topic;
  if (c.prompts.length) return TOPICS[c.prompts[c.prompts.length - 1][2]] ?? "other";
  const first = scoreText(`${/^scratch-/.test(c.cwd) ? "" : c.cwd} ${c.title}`, text); return first.score >= 1 ? first.topic : "other";
}

// ---------- reading conversations ----------
const claudeDir = () => process.env.ORRERY_CLAUDE_DIR || path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects");
const storeFile = (root: string, device = os.hostname()) => path.join(root, ".stats", device.replace(/[^\w.-]/g, "_") + ".json");
const readStore = (f: string): Store | null => { try { const s = JSON.parse(fs.readFileSync(f, "utf8")); return s.v === VERSION ? s : null; } catch { return null; } };

export function takeLine(c: Conv, line: string): void {
  let j: any; try { j = JSON.parse(line); } catch { return; }
  if (j.type === "custom-title" && j.customTitle) { c.title = String(j.customTitle).slice(0, 80); return; }
  if (j.type !== "user" && j.type !== "assistant" || j.isSidechain || !j.timestamp) return;
  const at = new Date(j.timestamp), day = localDay(at);
  if (j.type === "user") {
    if (j.isMeta || j.isCompactSummary || j.toolUseResult || j.origin && j.origin.kind !== "human") return;
    const m = j.message?.content, raw = typeof m === "string" ? m : Array.isArray(m) && !m.some((b: any) => b.type === "tool_result") ? m.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n") : ""; if (!raw || /^Caveat: |^This session is being continued/.test(raw)) return;
    const text = ownWords(raw); if (!text) return; if (j.cwd) c.cwd = path.basename(String(j.cwd).replace(/\\/g, "/"));
    const n = wordCount(text), topic = TOPICS.indexOf(topicOfPrompt(text, c)); c.prompts.push([Math.floor(at.getTime() / 1000), n, topic, KINDS.indexOf(kindOf(text, n))]);
    const bag = ((c.words[day] ??= {})[topic] ??= {}); for (const w of tellingWords(text)) bag[w] = (Object.hasOwn(bag, w) ? bag[w] : 0) + 1; return;
  }
  const u = j.message?.usage, d = (c.days[day] ??= [0, 0, 0, 0]);
  for (const b of Array.isArray(j.message?.content) ? j.message.content : []) if (b.type === "tool_use") d[3]++;
  if (!u) return; const now: [number, number, number] = [u.output_tokens || 0, (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.cache_read_input_tokens || 0];
  // one answer is written as several lines that each repeat its total: only the difference counts
  const before = c.mid === j.message.id && c.md === day && c.mu ? c.mu : [0, 0, 0]; for (let i = 0; i < 3; i++) d[i] += now[i] - before[i]; c.mid = j.message.id; c.mu = now; c.md = day;
}

async function readNew(f: string, c: Conv, size: number): Promise<void> {
  const h = await fs.promises.open(f, "r");
  try {
    let rest: Buffer = Buffer.alloc(0), at = c.off; const chunk = Buffer.allocUnsafe(4 << 20);
    while (at < size) {
      const { bytesRead } = await h.read(chunk, 0, Math.min(chunk.length, size - at), at); if (!bytesRead) break; at += bytesRead;
      const buf = rest.length ? Buffer.concat([rest, chunk.subarray(0, bytesRead)]) : Buffer.from(chunk.subarray(0, bytesRead)); let from = 0, nl: number;
      while ((nl = buf.indexOf(10, from)) >= 0) { if (nl > from) takeLine(c, buf.toString("utf8", from, nl)); from = nl + 1; }
      rest = buf.subarray(from); c.off = at - rest.length; // an unfinished last line is read again next time
    }
    c.size = size;
  } finally { await h.close(); }
}

let busy: Promise<void> | null = null;
/** Brings this computer's counts up to date. Skips the work when they are younger than `maxAge` seconds. */
export function refreshStats(root: string, maxAge = 20): Promise<void> {
  return busy ??= (async () => {
    const f = storeFile(root); try { if (Date.now() - fs.statSync(f).mtimeMs < maxAge * 1000) return; } catch { /* first time */ }
    const old = readStore(f), s: Store = old ?? { v: VERSION, device: os.hostname(), updated: 0, files: {}, vault: [] }; s.updated = Date.now();
    if (!old) { try { s.vault = JSON.parse(fs.readFileSync(f, "utf8")).vault ?? []; } catch { /* nothing to carry over */ } } // a new counting method never loses the growth curve
    let dirs: string[] = []; const base = claudeDir(); try { dirs = await fs.promises.readdir(base); } catch { /* Claude Code is not used here */ }
    for (const d of dirs) {
      let names: string[] = []; try { names = (await fs.promises.readdir(path.join(base, d))).filter(n => n.endsWith(".jsonl")); } catch { continue; }
      for (const n of names) try {
        const p = path.join(base, d, n), size = (await fs.promises.stat(p)).size, key = n.slice(0, -6); let c = s.files[key]; if (c && c.size === size) continue;
        if (!c || size < c.off) c = s.files[key] = { size: 0, off: 0, title: "", cwd: "", prompts: [], days: {}, words: {} };
        await readNew(p, c, size);
      } catch { /* a file being moved: next time */ }
    }
    const h = healthView(loadVault(root)), today: Vault = { day: localDay(), notes: h.notes, words: h.words, links: h.links, facts: factsOf(root).length };
    s.vault = [...s.vault.filter(v => v.day !== today.day), today];
    fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, f);
  })().finally(() => { busy = null; });
}

// ---------- the notes ----------
interface Fact { day: string; id: string; topic: Topic }
/** Every bullet of the vault (diary apart), with the day it was written when it says so. */
function factsOf(root: string): Fact[] {
  const out: Fact[] = [];
  for (const n of loadVault(root).notes) { if (isJournal(n)) continue; const own = /(\d{4}-\d\d-\d\d)/.exec(n.id)?.[1] ?? "", topic = topicOf(n);
    for (const l of n.body.split("\n")) if (/^\s*[-*]\s+\S/.test(l) && !isBlank(l)) out.push({ day: /\b(20\d\d-[01]\d-[0-3]\d)\b/.exec(l)?.[1] ?? own, id: n.id, topic }); }
  return out;
}

// ---------- the view ----------
export interface Pair { now: number; before: number | null }
export interface StatsView {
  range: number; from: string; to: string; since: string; comparable: boolean; devices: { name: string; updated: number }[];
  tiles: { conversations: Pair; messages: Pair; words: Pair; activeDays: Pair; written: Pair; facts: Pair }; streak: number;
  topics: { topic: string; messages: Pair; conversations: number; words: number }[]; kinds: { kind: string; n: Pair }[];
  unit: "day" | "week" | "month"; time: { key: string; messages: number; words: number; written: number; facts: number }[]; hours: number[][];
  talks: { title: string; topic: string; messages: number; words: number; last: string }[];
  words: { w: string; n: number; before: number | null; topics: number; notes: number }[]; rising: { w: string; n: number; before: number }[]; fading: { w: string; n: number; before: number }[];
  grid: { topics: string[]; rows: { w: string; n: number[] }[] }; months: { months: string[]; rows: { topic: string; n: number[] }[]; totals: number[] };
  memory: { notes: number; words: number; links: number; facts: number; types: { name: string; notes: number; words: number }[]; growth: Vault[]; quality: { name: string; pct: number; what: string }[]; orphans: number; broken: number; contradictions: number };
  changes: ReturnType<typeof changesOf>; history: ReturnType<typeof historyInfo>;
}
const DAY = 864e5;
function gather(root: string) {
  let names: string[] = []; try { names = fs.readdirSync(path.join(root, ".stats")).filter(f => f.endsWith(".json") && !f.includes(".sync-conflict-")); } catch { /* none yet */ }
  const stores = names.map(n => readStore(path.join(root, ".stats", n))).filter((s): s is Store => !!s);
  // a conversation that was copied or continued elsewhere repeats its messages: each message counts once
  const seen = new Set<string>(), convs = stores.flatMap(s => Object.entries(s.files)).map(([key, c]) => ({ key, c })).sort((a, b) => (a.c.prompts[0]?.[0] ?? 1e12) - (b.c.prompts[0]?.[0] ?? 1e12) || b.c.prompts.length - a.c.prompts.length);
  const talks = convs.map(({ key, c }) => { const fresh = c.prompts.filter(p => { const k = p[0] + ":" + p[1]; if (seen.has(k)) return false; seen.add(k); return true; }); return { key, c, prompts: fresh, share: c.prompts.length ? fresh.length / c.prompts.length : 0 }; }).filter(t => t.prompts.length);
  return { stores, talks };
}
const weekOf = (d: string) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return localDay(x); };
const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return localDay(x); };
const secDay = (s: number) => localDay(new Date(s * 1000));

/** `range` in days; 0 = everything. */
export function statsView(root: string, range = 30, now = new Date()): StatsView {
  const { stores, talks } = gather(root), g = loadVault(root), facts = factsOf(root), to = localDay(now);
  const all = talks.flatMap(t => t.prompts.map(p => ({ p, t, day: secDay(p[0]) }))), since = all.reduce((a, x) => x.day < a ? x.day : a, to);
  const from = range ? addDays(to, 1 - range) : since, prevFrom = range ? addDays(from, -range) : "", comparable = !!range && since <= prevFrom;
  const cur = (d: string) => d >= from && d <= to, prev = (d: string) => d >= prevFrom && d < from, pair = (f: (inside: (d: string) => boolean) => number): Pair => ({ now: f(cur), before: comparable ? f(prev) : null });
  const mine = all.filter(x => cur(x.day)), old = comparable ? all.filter(x => prev(x.day)) : [];
  const written = (inside: (d: string) => boolean) => Math.round(talks.reduce((a, t) => a + t.share * Object.entries(t.c.days).reduce((b, [d, v]) => b + (inside(d) ? v[0] : 0), 0), 0));
  const active = new Set(all.map(x => x.day)); let streak = 0; for (let d = active.has(to) ? to : addDays(to, -1); active.has(d); d = addDays(d, -1)) streak++;

  const topics = TOPICS.map((topic, i) => ({ topic: topic as string, messages: { now: mine.filter(x => x.p[2] === i).length, before: comparable ? old.filter(x => x.p[2] === i).length : null }, conversations: new Set(mine.filter(x => x.p[2] === i).map(x => x.t.key)).size, words: mine.reduce((a, x) => a + (x.p[2] === i ? x.p[1] : 0), 0) })).filter(t => t.messages.now || t.messages.before).sort((a, b) => b.messages.now - a.messages.now);
  const kinds = KINDS.map((kind, i) => ({ kind: kind as string, n: { now: mine.filter(x => x.p[3] === i).length, before: comparable ? old.filter(x => x.p[3] === i).length : null } })).filter(k => k.n.now || k.n.before).sort((a, b) => b.n.now - a.n.now);

  const span = Math.round((new Date(to + "T12:00:00").getTime() - new Date(from + "T12:00:00").getTime()) / DAY) + 1, unit = span <= 45 ? "day" : span <= 200 ? "week" : "month";
  const keyOf = (d: string) => unit === "day" ? d : unit === "week" ? weekOf(d) : d.slice(0, 7), slots = new Map<string, StatsView["time"][number]>();
  for (let d = from; d <= to; d = addDays(d, 1)) { const k = keyOf(d); if (!slots.has(k)) slots.set(k, { key: k, messages: 0, words: 0, written: 0, facts: 0 }); }
  for (const x of mine) { const s = slots.get(keyOf(x.day))!; s.messages++; s.words += x.p[1]; } for (const f of facts) if (f.day && cur(f.day)) slots.get(keyOf(f.day))!.facts++;
  for (const t of talks) for (const [d, v] of Object.entries(t.c.days)) if (cur(d)) slots.get(keyOf(d))!.written += Math.round(v[0] * t.share);
  const hours = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]); for (const x of mine) { const d = new Date(x.p[0] * 1000); hours[(d.getDay() + 6) % 7][d.getHours()]++; }
  const big = new Map<string, typeof mine>(); for (const x of mine) (big.get(x.t.key) ?? big.set(x.t.key, []).get(x.t.key)!).push(x);
  const most = (xs: typeof mine) => { const n = new Map<number, number>(); for (const x of xs) n.set(x.p[2], (n.get(x.p[2]) || 0) + 1); return TOPICS[[...n].sort((a, b) => b[1] - a[1])[0][0]] ?? "other"; };
  const list = [...big.values()].map(xs => ({ title: xs[0].t.c.title || (/^scratch-/.test(xs[0].t.c.cwd) ? "Untitled conversation" : xs[0].t.c.cwd) || "Untitled conversation", topic: most(xs) as string, messages: xs.length, words: xs.reduce((a, x) => a + x.p[1], 0), last: xs.reduce((a, x) => x.day > a ? x.day : a, "") })).sort((a, b) => b.messages - a.messages).slice(0, 8);

  // words
  const bagOf = (inside: (d: string) => boolean) => { const m = new Map<string, number[]>(); let total = 0; for (const t of talks) for (const [d, by] of Object.entries(t.c.words)) if (inside(d)) for (const [k, ws] of Object.entries(by)) for (const [w, n] of Object.entries(ws)) { if (FILLER.has(w)) continue; /* the list can grow without counting again */ const c = n * t.share; (m.get(w) ?? m.set(w, Array(TOPICS.length).fill(0)).get(w)!)[+k] += c; total += c; } return { m, total }; };
  const sum = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0)), A = bagOf(cur), B = comparable ? bagOf(prev) : null, inNotes = new Map<string, number>();
  for (const n of g.notes) if (!isJournal(n)) for (const w of new Set(tellingWords(n.title + " " + n.body))) inNotes.set(w, (inNotes.get(w) || 0) + 1);
  const ranked = [...A.m].map(([w, v]) => ({ w, v, n: sum(v), before: B ? sum(B.m.get(w) ?? []) : null, topics: v.filter(x => x > 0.5).length, notes: inNotes.get(w) || 0 })).sort((a, b) => b.n - a.n || a.w.localeCompare(b.w));
  const rate = (n: number, total: number) => (n + 0.5) / (total + 1), rising = B ? ranked.filter(x => x.n >= 4 && rate(x.n, A.total) > 1.8 * rate(x.before!, B.total)).sort((a, b) => rate(b.n, A.total) / rate(b.before!, B.total) * Math.sqrt(b.n) - rate(a.n, A.total) / rate(a.before!, B.total) * Math.sqrt(a.n)).slice(0, 10).map(x => ({ w: x.w, n: x.n, before: x.before! })) : [];
  const fading = B ? [...B.m].map(([w, v]) => ({ w, before: sum(v), n: sum(A.m.get(w) ?? []) })).filter(x => x.before >= 4 && rate(x.before, B.total) > 1.8 * rate(x.n, A.total)).sort((a, b) => (b.before - b.n) - (a.before - a.n)).slice(0, 10) : [];
  const shown = topics.filter(t => t.messages.now).slice(0, 8).map(t => t.topic), at = shown.map(t => (TOPICS as readonly string[]).indexOf(t));
  const grid = { topics: shown, rows: ranked.filter(x => x.n >= 3).sort((a, b) => b.topics - a.topics || b.n - a.n).slice(0, 14).map(x => ({ w: x.w, n: at.map(i => Math.round(x.v[i])) })) };
  // month by month, always over the whole history: this is what shows change over a year
  const months: string[] = []; for (let m = since.slice(0, 7); m <= to.slice(0, 7); m = localDay(new Date(+m.slice(0, 4), +m.slice(5, 7), 1, 12)).slice(0, 7)) months.push(m); months.splice(0, Math.max(0, months.length - 12));
  const totals = months.map(m => all.filter(x => x.day.startsWith(m)).length), rows = TOPICS.map((topic, i) => ({ topic: topic as string, n: months.map(m => all.filter(x => x.p[2] === i && x.day.startsWith(m)).length) })).filter(r => sum(r.n)).sort((a, b) => sum(b.n) - sum(a.n));

  // the vault
  const h = healthView(g), kindName = (n: typeof g.notes[number]) => isJournal(n) ? "Diary" : /^(core|values|goals)$/i.test(n.folder) ? "About you" : /^projects$/i.test(n.folder) ? "Projects" : /^people$/i.test(n.folder) ? "People" : /^inbox$/i.test(n.folder) ? "Daily notes" : "Other", types = new Map<string, { notes: number; words: number }>();
  for (const n of g.notes) { const t = types.get(kindName(n)) ?? types.set(kindName(n), { notes: 0, words: 0 }).get(kindName(n))!; t.notes++; t.words += wordCount(n.body); }
  const real = g.notes.filter(n => !isJournal(n)), pct = (k: number, n: number) => n ? Math.round(k / n * 100) : 0, orphan = new Set(h.orphans);
  const quality = [
    { name: "Linked", pct: pct(real.filter(n => !orphan.has(n.id)).length, real.length), what: "notes connected to at least one other note" },
    { name: "Summed up", pct: pct(real.filter(n => n.meta.summary && !/^Memories captured on/i.test(n.meta.summary)).length, real.length), what: "notes that start with a one-line summary, which is what Claude reads first" },
    { name: "Dated", pct: pct(facts.filter(f => f.day).length, facts.length), what: "facts that say when they were true" },
    { name: "Up to date", pct: pct(real.filter(n => now.getTime() - n.mtime < 90 * DAY).length, real.length), what: "notes touched in the last 90 days" },
  ];
  const growth = [...new Map(stores.flatMap(s => s.vault).sort((a, b) => a.words - b.words).map(v => [v.day, v])).values()].sort((a, b) => a.day.localeCompare(b.day));
  return {
    range, from, to, since, comparable, devices: stores.map(s => ({ name: s.device, updated: s.updated })),
    tiles: { conversations: pair(f => new Set(all.filter(x => f(x.day)).map(x => x.t.key)).size), messages: { now: mine.length, before: comparable ? old.length : null }, words: pair(f => all.reduce((a, x) => a + (f(x.day) ? x.p[1] : 0), 0)), activeDays: pair(f => [...active].filter(f).length), written: pair(written), facts: pair(f => facts.filter(x => x.day && f(x.day)).length) }, streak,
    topics, kinds, unit, time: [...slots.values()], hours, talks: list, words: ranked.slice(0, 24).map(({ v, ...x }) => x), rising, fading, grid, months: { months, rows, totals },
    memory: { notes: h.notes, words: h.words, links: h.links, facts: facts.length, types: [...types].map(([name, t]) => ({ name, ...t })).sort((a, b) => b.words - a.words), growth, quality, orphans: h.orphans.length, broken: h.unresolved.length, contradictions: h.contradictions.length },
    changes: changesOf(root).slice(0, 40), history: historyInfo(root),
  };
}

export interface WordView { w: string; said: number; topics: { topic: string; n: number }[]; months: { month: string; n: number }[]; notes: { id: string; title: string; n: number }[]; inNotes: number }
/** One word: how often it was said, when, about what, and which notes contain it. */
export function wordView(root: string, q: string): WordView {
  const { talks } = gather(root), w = tellingWords(q)[0] ?? q.trim().toLowerCase().split(/\s+/)[0] ?? "", by = new Map<string, number>(), mo = new Map<string, number>(); let said = 0;
  if (w) for (const t of talks) for (const [d, bags] of Object.entries(t.c.words)) for (const [k, ws] of Object.entries(bags)) { const n = Object.hasOwn(ws, w) ? ws[w] * t.share : 0; if (!n) continue; said += n; by.set(TOPICS[+k] ?? "other", (by.get(TOPICS[+k] ?? "other") || 0) + n); mo.set(d.slice(0, 7), (mo.get(d.slice(0, 7)) || 0) + n); }
  const notes = w ? loadVault(root).notes.filter(n => !isJournal(n)).map(n => ({ id: n.id, title: n.title, n: tellingWords(n.title + " " + n.body).filter(x => x === w).length })).filter(n => n.n).sort((a, b) => b.n - a.n) : [];
  return { w, said: Math.round(said), topics: [...by].map(([topic, n]) => ({ topic, n: Math.round(n) })).filter(t => t.n).sort((a, b) => b.n - a.n), months: [...mo].map(([month, n]) => ({ month, n: Math.round(n) })).sort((a, b) => a.month.localeCompare(b.month)), notes: notes.slice(0, 12), inNotes: notes.length };
}

/** For the app: counts refreshed, versions kept, then the view. */
export async function stats(root: string, range = 30): Promise<StatsView> { try { keepVersions(root); await refreshStats(root); } catch (e) { console.error("stats:", (e as Error).message); } return statsView(root, range); }

/** The same for Claude, as short text: how the user changed between two periods. */
export function changeText(root: string, range = 30): string {
  const s = statsView(root, range), p = (x: Pair) => x.before === null ? `${x.now}` : `${x.now} (before: ${x.before})`, L = [`# ${s.from} to ${s.to}${s.comparable ? `, compared with the ${range} days before` : ` (nothing earlier to compare: counting since ${s.since})`}`,
    `conversations ${p(s.tiles.conversations)}, messages ${p(s.tiles.messages)}, facts saved ${p(s.tiles.facts)}`, `subjects by messages: ${s.topics.slice(0, 8).map(t => `${t.topic} ${p(t.messages)}`).join(", ")}`, `asks for: ${s.kinds.map(k => `${k.kind} ${p(k.n)}`).join(", ")}`];
  if (s.rising.length) L.push(`words rising: ${s.rising.map(x => x.w).join(", ")}; fading: ${s.fading.map(x => x.w).join(", ") || "none"}`);
  const ch = changesOf(root, s.from, s.to); L.push(ch.length ? "## What changed in the notes about the user" : `No change in the notes about the user in this period (versions kept since ${s.history.since || "today"}).`);
  for (const c of ch.slice(0, 12)) { L.push(`${c.day} ${c.id}`); for (const l of c.added.slice(0, 6)) L.push(`  + ${l.slice(0, 180)}`); for (const l of c.removed.slice(0, 6)) L.push(`  - ${l.slice(0, 180)}`); } return L.join("\n");
}
