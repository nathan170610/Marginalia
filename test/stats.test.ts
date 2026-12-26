import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { refreshStats, statsView, wordView, tellingWords, kindOf, changeText } from "../src/core/stats";
import { keepVersions, changesOf, versionsOf } from "../src/core/history";
import { familyOf } from "../src/core/family";
import { loadVault } from "../src/core/vault";
import { linesOf, partsOf } from "../src/core/topics";
import { api } from "../src/core/api";
import { growArbor } from "../src/renderer/arbor";

let root = "", claude = ""; const now = new Date("2026-12-26T12:00:00");
const write = (id: string, t: string) => { const f = path.join(root, id + ".md"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const user = (at: string, text: string, more: object = {}) => JSON.stringify({ type: "user", timestamp: new Date(at).toISOString(), cwd: "C:\\code\\demo", message: { role: "user", content: text }, origin: { kind: "human" }, ...more }) + "\n";
const claudeSays = (at: string, id: string, out: number, tool = false) => JSON.stringify({ type: "assistant", timestamp: new Date(at).toISOString(), message: { id, content: tool ? [{ type: "tool_use" }] : [], usage: { output_tokens: out, input_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 100 } } }) + "\n";
const talk = (name: string, t: string, add = false) => { const d = path.join(claude, "C--code-demo"); fs.mkdirSync(d, { recursive: true }); (add ? fs.appendFileSync : fs.writeFileSync)(path.join(d, name + ".jsonl"), t); };
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "orr-stats-")); claude = path.join(root, "..", path.basename(root) + "-claude"); process.env.ORRERY_CLAUDE_DIR = claude; });

describe("stats: what counts", () => {
  it("counts only what the user typed, and each answer once", async () => {
    talk("a", user("2026-12-25T10:00", "Can you build a Roblox game with a leaderboard for players?") + user("2026-12-25T10:01", "<system-reminder>x</system-reminder>") + user("2026-12-25T10:02", "auto", { isMeta: true }) + user("2026-12-25T10:03", "sub", { isSidechain: true })
      + user("2026-12-25T10:04", "done", { origin: { kind: "task-notification" } }) + user("2026-12-25T10:05", "out", { toolUseResult: {} }) + claudeSays("2026-12-25T10:06", "m1", 40) + claudeSays("2026-12-25T10:06", "m1", 100, true) + claudeSays("2026-12-25T10:07", "m2", 7));
    await refreshStats(root, 0); const s = statsView(root, 30, now);
    expect(s.tiles.messages.now).toBe(1); expect(s.tiles.written.now).toBe(107); expect(s.topics[0].topic).toBe("game"); expect(s.kinds[0].kind).toBe("build");
  });
  it("reads only new lines, waits for an unfinished one, and keeps counts of deleted conversations", async () => {
    const second = user("2026-12-25T11:00", "Explain the maths exercise please"); talk("a", user("2026-12-25T10:00", "Fix the broken server network") + second.slice(0, 60)); await refreshStats(root, 0); expect(statsView(root, 30, now).tiles.messages.now).toBe(1);
    talk("a", second.slice(60), true); await refreshStats(root, 0); expect(statsView(root, 30, now).tiles.messages.now).toBe(2); await refreshStats(root, 0); expect(statsView(root, 30, now).tiles.messages.now).toBe(2);
    fs.rmSync(claude, { recursive: true }); await refreshStats(root, 0); expect(statsView(root, 30, now).tiles.messages.now).toBe(2);
  });
  it("a copied conversation does not count twice", async () => { const t = user("2026-12-25T10:00", "Explain the maths exercise") + claudeSays("2026-12-25T10:01", "m1", 50); talk("a", t); talk("b", t); await refreshStats(root, 0); const s = statsView(root, 30, now); expect(s.tiles.messages.now).toBe(1); expect(s.tiles.conversations.now).toBe(1); expect(s.tiles.written.now).toBe(50); });
  it("compares only when the data covers the whole period before", async () => {
    talk("a", user("2026-12-20T10:00", "maths homework") + user("2026-12-25T10:00", "maths homework again")); await refreshStats(root, 0); expect(statsView(root, 30, now).comparable).toBe(false); expect(statsView(root, 30, now).tiles.messages.before).toBeNull();
    talk("b", user("2026-10-01T10:00", "roblox game players") + user("2026-11-10T10:00", "roblox game players")); await refreshStats(root, 0); const s = statsView(root, 30, now); expect(s.comparable).toBe(true); expect(s.tiles.messages).toEqual({ now: 2, before: 1 }); expect(statsView(root, 0, now).tiles.messages.now).toBe(4);
  });
  it("stores counts, never sentences or secrets", async () => { talk("a", user("2026-12-25T10:00", "My password is hunter2secret and the zebra sleeps under the bridge")); await refreshStats(root, 0); const raw = fs.readdirSync(path.join(root, ".stats")).map(f => fs.readFileSync(path.join(root, ".stats", f), "utf8")).join(""); expect(raw).not.toContain("hunter"); expect(raw).not.toContain("sleeps under"); expect(raw).toContain("zebra"); });
  it("counts facts with their day and leaves the diary out", async () => { write("Projects/A", "# A\n- 2026-12-25: works\n- no date\n"); write("Inbox/2026-12-24", "- 10:00 bought a lamp\n"); write("Journal/2026-12-25", "- 10:00 hello\n"); await refreshStats(root, 0); const s = statsView(root, 30, now); expect(s.memory.facts).toBe(3); expect(s.tiles.facts.now).toBe(2); });
});
describe("stats: words", () => {
  it("keeps telling words in both languages", () => { expect(tellingWords("I want the maths, l'école et les projets! C:\\Users\\x\\y https://a.b 42 abc123")).toEqual(["math", "école", "projet"]); });
  it("is safe with words like constructor", async () => { talk("a", user("2026-12-25T10:00", "constructor constructor prototype")); await refreshStats(root, 0); expect(wordView(root, "constructor").said).toBe(2); });
  it("finds one word in conversations and notes", async () => { talk("a", user("2026-12-25T10:00", "maths maths and politics")); write("Projects/M", "Maths plan"); await refreshStats(root, 0); const w = wordView(root, "Maths"); expect(w.said).toBe(2); expect(w.notes.map(n => n.id)).toEqual(["Projects/M"]); expect(w.months).toEqual([{ month: "2026-12", n: 2 }]); expect(wordView(root, "").said).toBe(0); });
  it("guesses the kind of request", () => { expect(kindOf("is it done?", 3)).toBe("check"); expect(kindOf("the app doesn't work anymore on my phone", 8)).toBe("fix"); expect(kindOf("explique moi les fonctions du second degré", 7)).toBe("learn"); expect(kindOf("ok", 1)).toBe("talk"); });
});
describe("old versions of the notes about the user", () => {
  it("keeps one a day, shows what changed, and stays out of the vault", () => {
    write("Core/Observations", "# O\n- likes maths\n"); expect(keepVersions(root, new Date("2026-12-01T10:00"))).toBe(1); expect(keepVersions(root, new Date("2026-12-02T10:00"))).toBe(0);
    write("Core/Observations", "# O\n- likes maths\n- likes music\n"); keepVersions(root, new Date("2026-12-03T10:00")); write("Core/Observations", "# O\n- likes music\n"); keepVersions(root, new Date("2026-12-03T18:00"));
    expect(versionsOf(root, "Core/Observations")).toEqual(["2026-12-01", "2026-12-03"]); expect(changesOf(root)).toEqual([{ day: "2026-12-03", id: "Core/Observations", added: ["likes music"], removed: ["likes maths"] }]); expect(loadVault(root).notes.length).toBe(1); expect(changeText(root, 30)).toContain("messages 0");
  });
});
describe("families and tiny cells", () => {
  it("small notes turn around the big one they belong to", () => {
    write("Projects/Game", "Roblox game. " + "Players and leaderboard. ".repeat(60) + "[[Family]]"); write("Projects/Game Map", "The map of the roblox game, see [[Game]]"); write("Projects/Trading", "stocks broker"); write("Core/Me", "[[Game]]"); write("Projects/Free", "---\nparent: none\n---\nroblox game [[Game]]"); write("Projects/Odd", "---\nparent: Trading\n---\nx"); write("People/Family", "x");
    const f = familyOf(loadVault(root)); expect([...f].sort()).toEqual([["Projects/Game Map", "Projects/Game"], ["Projects/Odd", "Projects/Trading"]]);
    api.parent(root, "Projects/Game Map", "none"); expect(familyOf(loadVault(root)).has("Projects/Game Map")).toBe(false); expect(fs.readFileSync(path.join(root, "Projects/Game Map.md"), "utf8")).toContain("The map of the roblox game"); api.parent(root, "Projects/Game Map", ""); expect(fs.readFileSync(path.join(root, "Projects/Game Map.md"), "utf8")).toBe("The map of the roblox game, see [[Game]]"); expect(() => api.parent(root, "Projects/Game", "Projects/Game")).toThrow();
  });
  it("cell k of a neuron is line k of the note", () => {
    for (const body of ["# T\nintro\n## A\n- one\n- two\n### B\nthree\n", "- a\n- b\n- c\n- d\n- e\n- f\n- g\n"]) { const parts = partsOf(body), lines = linesOf(body); expect(lines.length).toBe(parts.reduce((a, p) => a + p.n, 0));
      const c = growArbor([{ id: "n", p: [0, 0, 0], r: 0.05, parts }], []).cells.filter(q => q.line >= 0).map(q => q.line).sort((a, b) => a - b); expect(c).toEqual(lines.map((_, i) => i)); }
  });
});
