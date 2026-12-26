import { describe, it, expect } from "vitest";
import { topicOf, partsOf } from "../src/core/topics";
import { growArbor, SEG_STRIDE, BEAD_STRIDE } from "../src/renderer/arbor";
type P3 = [number, number, number];
const note = (title: string, body = "", folder = "Projects", meta: Record<string, string> = {}) => ({ title, body, folder, meta });

describe("planet types", () => {
  it("reads the subject from the title, the folder, or an explicit topic", () => {
    expect(topicOf(note("maths-4h-EF-fonctions"))).toBe("study");
    expect(topicOf(note("roblox-ai-toolchain"))).toBe("game");
    expect(topicOf(note("Home-Network"))).toBe("tech");
    expect(topicOf(note("Family", "", "People"))).toBe("people");
    expect(topicOf(note("2026-12-25", "roblox game", "Inbox"))).toBe("log");
    expect(topicOf(note("Home-Network", "", "Projects", { topic: "money" }))).toBe("money");
    expect(topicOf(note("Xyz", "nothing in particular"))).toBe("other");
  });
});

describe("branches", () => {
  it("splits a note into sections and lines, at most 8, ignoring code", () => {
    expect(partsOf("# T\nintro\n## One\n- a\n- b\n```\n## no\n```\n## [[Two]]\n")).toEqual([{ h: "", n: 1 }, { h: "One", n: 2 }, { h: "Two", n: 0 }]);
    const many = partsOf(Array.from({ length: 12 }, (_, i) => `## s${i}\nx`).join("\n"));
    expect(many.length).toBe(8); expect(many.reduce((a, p) => a + p.n, 0)).toBe(12);
  });
  const nodes = [{ id: "a", p: [0, 0, 0] as P3, r: 0.04, parts: [{ h: "One", n: 5 }, { h: "Two", n: 3 }] }, { id: "b", p: [0.6, 0.1, 0] as P3, r: 0.03, parts: [] }];
  it("grows the same finite, thinning tree every time and labels the sections", () => {
    const a = growArbor(nodes, [{ s: 0, t: 1 }]), b = growArbor(nodes, [{ s: 0, t: 1 }]);
    expect(a.seg).toEqual(b.seg); expect(a.segs).toBe(a.seg.length / SEG_STRIDE); expect(a.beads).toBe(a.bead.length / BEAD_STRIDE);
    expect(a.seg.every(Number.isFinite)).toBe(true); expect(a.labels.map(l => l.h)).toEqual(["One", "Two"]);
    const radii = [...a.seg].filter((_, i) => i % SEG_STRIDE === 3); expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(8);
    const owners = new Set([...a.seg].filter((_, i) => i % SEG_STRIDE === 8)); expect([...owners].sort()).toEqual([0, 1, 2]); // two cells and one link
  });
  it("stays affordable for a huge vault and survives an empty one", () => {
    const big = Array.from({ length: 3000 }, (_, i) => ({ id: "n" + i, p: [i % 7 / 7, i % 11 / 11, i % 13 / 13] as P3, r: 0.01, parts: [{ h: "", n: 30 }] }));
    expect(growArbor(big, []).segs).toBeLessThan(250000); expect(growArbor([], []).segs).toBe(0);
  });
});
