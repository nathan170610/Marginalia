import { describe, it, expect } from "vitest";
import { buildGraph, parseFrontmatter } from "../src/core/vault";
import { graphView, noteView, healthView, cleanId } from "../src/core/graphview";

const file = (id: string, raw: string, mtime = Date.now()) => ({ id, mtime, ...parseFrontmatter(raw) });
const files = [file("Core/Me", "I like [[Idea]] and [[Nowhere]]"), file("Projects/Idea", "---\ntitle: Big idea\n---\ntext"), file("Loose", "alone")];

describe("graph without a file system (Obsidian plugin)", () => {
  const g = buildGraph(files);
  it("links by file name and by title, and assigns orbits", () => {
    expect(graphView(g).edges).toEqual([{ source: "Core/Me", target: "Projects/Idea" }]);
    expect(g.notes.map(n => n.orbit)).toEqual(["core", "planet", "asteroid"]);
    expect(noteView(g, "Projects/Idea")).toMatchObject({ title: "Big idea", body: "text", backlinks: ["Core/Me"] });
  });
  it("reports orphans and broken links", () => {
    expect(healthView(g)).toMatchObject({ orphans: ["Loose"], unresolved: [{ from: "Core/Me", to: "Nowhere" }] });
  });
  it("cleans typed names and refuses unsafe ones", () => {
    expect(cleanId(" /Projects\\New.md ")).toBe("Projects/New");
    for (const bad of ["", "a:b", "../x", ".obsidian/x", "a//b"]) expect(() => cleanId(bad)).toThrow();
  });
});
