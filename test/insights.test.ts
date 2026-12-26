import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { tensionsOf, saveInsight, settledIds, insightsOf, pullsOf, tensionText, portraitData, savePortrait } from "../src/core/insights";
import { loadVault } from "../src/core/vault";
import { buildBrief } from "../src/core/brief";

let root = ""; const now = new Date("2026-03-10T12:00:00");
const write = (id: string, t: string) => { const f = path.join(root, id + ".md"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const read = (id: string) => fs.readFileSync(path.join(root, id + ".md"), "utf8");
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "orr-insight-")); write("Projects/School", "# School"); write("Projects/Game", "# Game"); });
const habits = () => write("Core/How I Work", "# How\n- 2026-01-02: plans every school week in advance [[School]]\n- 2026-02-02: starts without a plan and improvises [[Game]]\n- 2026-02-03: likes tea\n");

describe("facts that disagree", () => {
  it("finds opposite habits and says which notes they are about", () => {
    habits(); const [t, ...more] = tensionsOf(loadVault(root)); expect(more).toEqual([]); expect(t).toMatchObject({ why: "planning", a: { about: "Projects/School", day: "2026-01-02" }, b: { about: "Projects/Game", day: "2026-02-02" } });
  });
  it("finds another number for the same thing, not for other things", () => {
    write("Projects/Room", "# Room\n- 2026-01-01: desk budget is 120 euros\n- 2026-02-01: small desk after all, budget 80 euros\n- 2026-02-02: lamp costs 30 euros\n- 2026-02-03: walk of 5 km\n"); const ts = tensionsOf(loadVault(root)); expect(ts.map(t => t.why)).toEqual(["another number"]); expect(ts[0].b.line).toContain("80 euros");
  });
  it("finds two homes, and ignores the diary, struck-out lines and calm notes", () => {
    write("Core/Me", "- I live in Oslo\n"); write("Inbox/2026-02-01", "- I moved to Bergen\n- likes maths\n"); write("Journal/2026-02-02", "- 10:00 I live in Paris\n"); expect(tensionsOf(loadVault(root)).map(t => t.why)).toEqual(["lives in"]);
  });
  it("opposite tastes only count for the same thing", () => { write("Core/Observations", "- likes sailing\n- hates cooking\n- hates sailing in winter\n"); const ts = tensionsOf(loadVault(root)); expect(ts).toHaveLength(1); expect(ts[0].a.line + ts[0].b.line).not.toContain("cooking"); });
});

describe("insights", () => {
  it("settles a pair once, with evidence, and never asks", () => {
    habits(); const id = tensionsOf(loadVault(root))[0].id; expect(tensionText(root)).toContain("Do not ask the user"); expect(pullsOf(root, loadVault(root))).toEqual([expect.objectContaining({ a: "Projects/School", b: "Projects/Game", settled: "" })]);
    expect(saveInsight(root, id, "For school, plans ahead; on own projects, improvises.", "likely", now)).toBe("saved in Core/Insights"); expect(read("Core/Insights")).toMatch(/- 2026-03-10: \[likely\] For school.*\(from "2026-01-02: plans.*\[\[Projects\/School\]\].*\[\[Projects\/Game\]\]\)/);
    const g = loadVault(root); expect(insightsOf(g)).toEqual([{ day: "2026-03-10", sure: "likely", text: "For school, plans ahead; on own projects, improvises.", notes: ["Projects/School", "Projects/Game"] }]); expect(insightsOf(g, "2026-03-09")).toEqual([]);
    expect(pullsOf(root, g)).toEqual([expect.objectContaining({ settled: "2026-03-10", a: "Projects/School", b: "Projects/Game" })]); expect(tensionText(root)).toBe("Nothing disagrees."); expect(() => saveInsight(root, id, "again")).toThrow(/already settled/);
  });
  it("drops a false pair without writing a note, and refuses labels", () => {
    habits(); const id = tensionsOf(loadVault(root))[0].id; expect(() => saveInsight(root, id, "Shows signs of ADHD.")).toThrow(/labels/); expect(settledIds(root).size).toBe(0); expect(saveInsight(root, id)).toBe("dropped"); expect(fs.existsSync(path.join(root, "Core/Insights.md"))).toBe(false); expect(tensionsOf(loadVault(root), settledIds(root))).toEqual([]);
  });
});

describe("portrait", () => {
  const text = "Builds fast and asks for little. Almost everything is about one game, and the messages are short. School comes second.";
  it("gives Claude both months, the insights and the last portrait in few words", () => {
    write("Journal/2026-01-20", "- 10:00 (game) make a jump button\n"); write("Journal/2026-03-01", "- 10:00 (game) explain gravity please to me\n"); savePortrait(root, text, new Date("2026-02-01T12:00:00")); const d = portraitData(root, now);
    expect(d).toContain("2026-02-09 to 2026-03-10: 1 messages"); expect(d).toContain("2026-01-10 to 2026-02-08: 1 messages"); expect(d).toContain("last portrait (2026-02-01): Builds fast"); expect(d).not.toContain("jump button"); expect(d.length).toBeLessThan(3000);
  });
  it("says when there is nothing to compare with", () => { write("Journal/2026-03-01", "- 10:00 hello there\n"); expect(portraitData(root, now)).toContain("the diary starts on 2026-03-01"); });
  it("keeps one section per day and every older one", () => {
    savePortrait(root, text, new Date("2026-02-01T12:00:00")); savePortrait(root, text + " First.", now); savePortrait(root, "## Title\n" + text + " Second.", now); const n = read("Core/Portrait"); expect(n.match(/^## .+$/gm)).toEqual(["## 2026-02-01", "## 2026-03-10"]); expect(n).toContain("Second."); expect(n).not.toContain("First.");
    expect(() => savePortrait(root, "short")).toThrow(); expect(() => savePortrait(root, text + " Clearly depressed.")).toThrow(/labels/);
  });
  it("does not make every conversation longer: the brief shows one line, not the text", () => { savePortrait(root, text, now); expect(buildBrief(loadVault(root))).not.toContain("Almost everything is about one game"); });
});
