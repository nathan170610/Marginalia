// What a note is about (its planet type) and how it is divided (the branches of its neuron). Pure and cheap: runs on every graph load.
export type Topic = "study" | "game" | "app" | "ai" | "tech" | "money" | "life" | "design" | "people" | "self" | "log" | "other";
const WORDS: [Topic, RegExp][] = [
  ["study", /\b(school|ecole|maths?|exams?|examens?|homework|devoirs?|revisions?|fonctions?|chemistry|chimie|physics|physique|biology|biologie|student|eleve|cartes mentales|study|studies|teacher|prof)\b/g],
  ["game", /\b(roblox|games?|gameplay|jeux?|luau|steam|players?|npcs?|leaderboard)\b/g],
  ["money", /\b(trad(?:e|ing|ebot|er)|stocks?|invest\w*|portfolio|crypto|broker|alpaca|donations?)\b/g],
  ["design", /\b(rooms?|chambre|3d|blender|furniture|meubles?|decor\w*|clips?|videos?|photos?|music|animation)\b/g],
  ["life", /\b(bus|trains?|shopping|courses|delhaize|groceries|recipes?|recettes?|health|sport|travel|timetables?|horaires?|weather|meteo)\b/g],
  ["tech", /\b(pc|servers?|serveur|network|reseau|wi-?fi|routers?|macbook|linux|hdd|ssd|drives?|hardware|gpu|sensors?|raspberry|cleanup|launcher)\b/g],
  ["ai", /\b(claude|mcp|llm|agents?|agentic|obsidian|orrery|marginalia|prompts?|tokens?|anthropic|ai|memory)\b/g],
  ["app", /\b(apps?|website|site|android|electron|frontend|extension|plugin|widgets?|software|suite|notes app|pdf|writing)\b/g],
];
const FOLDER: Record<string, Topic> = { people: "people", core: "self", values: "self", goals: "self", inbox: "log", journal: "log", claude_memory: "ai" };
export const TOPICS = ["study", "game", "app", "ai", "tech", "money", "life", "design", "people", "self", "log", "other"] as const;
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[_-]+/g, " ").replace(/([a-z])(\d+[a-z]*)\b/g, "$1 $2");

/** The best subject for a text, and how sure: 1 = one telling word, 7 = one in the title. */
export function scoreText(title: string, text: string): { topic: Topic; score: number } {
  const t = fold(title.replace(/([a-z])([A-Z])/g, "$1 $2")), b = fold(text.slice(0, 4000)); let topic: Topic = "other", score = 0;
  for (const [k, re] of WORDS) { const s = (t.match(re)?.length || 0) * 7 + Math.min(6, (b.match(re)?.length || 0)); if (s > score) { score = s; topic = k; } } return { topic, score };
}
/** `topic:` in the frontmatter wins, then the folder, then the words of the title (heavily) and of the first lines. */
export function topicOf(n: { title: string; folder: string; body: string; meta: Record<string, string> }): Topic {
  const own = (n.meta.topic || "").toLowerCase() as Topic; if ((TOPICS as readonly string[]).includes(own)) return own;
  const f = FOLDER[n.folder.toLowerCase()]; if (f) return f;
  const r = scoreText(n.title, n.body.slice(0, 1800)); return r.score > 1.5 ? r.topic : "other";
}

/** The lines of a note in the order partsOf counts them: line k of the note is tiny cell k of its neuron. */
export function linesOf(body: string): string[] {
  const out: string[] = []; let code = false;
  for (const l of body.split("\n")) { const t = l.trim(); if (t.startsWith("```")) { code = !code; continue; } if (!t || code || /^#{2,4}\s+(.+)$/.test(t) || t.startsWith("# ") || t === "---") continue; out.push(t); }
  return out;
}
export interface Part { h: string; n: number }
/** A note as sections and lines: one main branch per heading, one tip per line. At most 8 sections. */
export function partsOf(body: string): Part[] {
  const out: Part[] = [{ h: "", n: 0 }]; let code = false;
  for (const l of body.split("\n")) {
    const t = l.trim(); if (t.startsWith("```")) { code = !code; continue; } if (!t || code) continue;
    const m = /^#{2,4}\s+(.+)$/.exec(t); if (m) { out.push({ h: m[1].replace(/\[\[|\]\]|[*_`]/g, "").slice(0, 40), n: 0 }); continue; }
    if (!t.startsWith("# ") && t !== "---") out[out.length - 1].n++;
  }
  const real = out.filter(p => p.h || p.n); while (real.length > 8) { const last = real.pop()!; real[7].n += last.n; }
  return real;
}
