import { describe, it, expect } from "vitest";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import http from "node:http";
import { loadVault } from "../src/core/vault";
import { buildBrief, estimateTokens } from "../src/core/brief";
import { recall, rememberMany } from "../src/core/memory";
import { learn, PROFILE_ID } from "../src/core/profile";
import { journal, journalFromHook, ownWords } from "../src/core/journal";
import { search } from "../src/core/search";
import { gist } from "../src/core/text";
import { neurons, brainRadius } from "../src/renderer/views";
import { serve } from "../src/server";
import { mergeConflicts } from "../src/core/conflicts";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "orrery-brain-"));
const w = (r: string, id: string, body: string) => { const f = path.join(r, id + ".md"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
const read = (r: string, id: string) => fs.readFileSync(path.join(r, id + ".md"), "utf8");

describe("profile", () => {
  it("files habits under their heading, sharpens near-repeats and shows them first in the brief", () => {
    const r = tmp(); w(r, "Core/Me", "# Me\n- Name: Sam\n- 5 years: (…)\n"); w(r, "Projects/A", "# A\n- 2026-01-01 started\n");
    expect(learn(r, "want", "Wants simple menus")).toBe("saved"); expect(learn(r, "talk", "Dictates long messages in French")).toBe("saved");
    expect(learn(r, "want", "wants simple menus.")).toBe("known"); expect(learn(r, "want", "Wants simple menus everywhere")).toBe("updated");
    const raw = read(r, PROFILE_ID); expect(raw.match(/simple menus/g)).toHaveLength(1); expect(raw).toMatch(/## How I talk\n- Dictates/);
    const b = buildBrief(loadVault(r)); expect(b).toContain("Wants simple menus everywhere"); expect(b.indexOf("Dictates")).toBeLessThan(b.indexOf("Name: Sam")); expect(b).not.toContain("(…)");
  });
  it("remember routes me facts to the profile", () => {
    const r = tmp(); expect(rememberMany(r, loadVault(r), [{ text: "Prefers short answers", me: "want" }])).toBe(`saved 1 → ${PROFILE_ID}`);
  });
});

describe("recall", () => {
  it("meets accents, plurals and filler words, and prefers the newest decision", () => {
    const r = tmp();
    w(r, "Projects/Trip", "# Trip\n- 2026-01-01 decided: hotel in Lyon for the trip\n- 2026-02-01 booked nothing yet\n- 2026-03-01 FINAL decided: hotel in Nice for the trip\n");
    w(r, "Projects/Cake", "# Cake\n- Les gâteaux préférés sont au chocolat\n");
    expect(recall(loadVault(r), "quel est le gateau préféré ?")).toContain("chocolat");
    const out = recall(loadVault(r), "trip hotel decided"); expect(out.indexOf("Nice")).toBeGreaterThan(-1); const l = out.indexOf("Lyon"); if (l >= 0) expect(out.indexOf("Nice")).toBeLessThan(l);
  });
  it("keeps to the budget and leaves out lines that only share a common word", () => {
    const r = tmp(); for (let i = 0; i < 40; i++) w(r, `Projects/P${i}`, `# P${i}\n- the project number ${i} has a budget\n`);
    w(r, "Projects/Mouse", "# Mouse\n- mouse budget is 65 euros\n"); const out = recall(loadVault(r), "mouse budget", 200);
    expect(estimateTokens(out)).toBeLessThanOrEqual(200); expect(out).toContain("65 euros"); expect(out).not.toContain("project number");
  });
  it("auto-made notes are described by their newest fact", () => { expect(gist({ summary: "Memories captured on 2026-01-01", body: "# X\n- 10:00 first\n- 11:00 2026: second" })).toBe("2026: second"); });
});

describe("remember", () => {
  it("skips rewordings in the same note but keeps a changed number", () => {
    const r = tmp(); rememberMany(r, loadVault(r), [{ text: "The mouse budget is 65 euros now", note: "Projects/M" }]);
    expect(rememberMany(r, loadVault(r), [{ text: "Mouse budget: 65 euros now", note: "Projects/M" }])).toMatch(/saved 0/);
    expect(rememberMany(r, loadVault(r), [{ text: "The mouse budget is 80 euros now", note: "Projects/M" }])).toMatch(/saved 1/);
  });
});

describe("journal", () => {
  it("keeps the user's words, hides secrets, ignores app messages", () => {
    const r = tmp(), at = new Date(2026, 0, 2, 9, 5);
    expect(journal(r, "J'aime les menus simples\nvraiment", "orrery", at)).toBe("Journal/2026-01-02");
    journal(r, "mon mot de passe est hunter2 et sk-ant-REDACTED", "", at);
    const t = read(r, "Journal/2026-01-02"); expect(t).toContain("- 09:05 (orrery) J'aime les menus simples / vraiment"); expect(t).not.toMatch(/hunter2|abcdefghij/);
    for (const s of ["Tool loaded.", "/clear", "<task-notification>x</task-notification>", "  "]) expect(ownWords(s)).toBe("");
    expect(ownWords("regarde <pasted_content id=1>long</pasted_content>")).toBe("regarde [pasted text]");
    expect(() => journalFromHook(r, "not json")).not.toThrow();
  });
  it("hides keys in pasted commands and bare UUID keys", () => {
    expect(ownWords("install.ps1 -ApiKey abc123xyz and go")).toBe("install.ps1 -ApiKey [hidden] and go");
    expect(ownWords("tool --token abc123 --verbose")).toBe("tool --token [hidden] --verbose");
    expect(ownWords("voici 01234567-89ab-cdef-0123-456789abcdef merci")).toBe("voici [key hidden] merci");
    expect(ownWords("the key idea is a token budget")).toBe("the key idea is a token budget");
  });
  it("is searchable, ranks below facts, and stays out of the brief", () => {
    const r = tmp(); w(r, "Projects/Sea", "# Sea\n- likes sailing in Ostend\n"); journal(r, "sailing sailing sailing in Ostend");
    const g = loadVault(r); expect(search(g, "sailing Ostend")[0].id).toBe("Projects/Sea"); expect(search(g, "sailing").some(h => h.id.startsWith("Journal/"))).toBe(true); expect(buildBrief(g)).not.toContain("sailing sailing");
    expect(recall(g, "sailing Ostend")).not.toContain("Journal/"); // a real note answers: the diary stays closed
    for (let i = 0; i < 9; i++) journal(r, `zeppelin number ${i} over the ${"abcdefghi"[i]} coast`);
    const only = recall(loadVault(r), "zeppelin"); expect(only).toContain("Journal/"); expect(only.match(/^- /gm)!.length).toBeLessThanOrEqual(2);
  });
});

describe("sync conflicts", () => {
  it("puts back what only the other computer wrote, once, and keeps its version aside", () => {
    const r = tmp(), c = "Inbox/D.sync-conflict-20261225-230000-ABCDEFG";
    w(r, "Inbox/D", "# D\n\n- 10:00 shared fact\n- 11:00 from the PC\n\n## Plan\n- step one\n\n## Log\n- old\n");
    w(r, c, "# D\n\n- 10:00 shared fact\n- 11:05 from the Mac\n\n## Plan\n- step one\n- step two\n\n## Log\n- old\n");
    expect(loadVault(r).notes.map(n => n.id)).toEqual(["Inbox/D"]);
    expect(mergeConflicts(r)).toBe(1); expect(mergeConflicts(r)).toBe(0);
    const t = read(r, "Inbox/D"); expect(t).toContain("from the PC"); expect(t).toContain("from the Mac"); expect(t.match(/shared fact/g)).toHaveLength(1);
    expect(t.indexOf("step two")).toBeGreaterThan(t.indexOf("## Plan")); expect(t.indexOf("step two")).toBeLessThan(t.indexOf("## Log"));
    expect(fs.existsSync(path.join(r, c + ".md"))).toBe(false); expect(fs.readdirSync(path.join(r, ".orrery/merged"))).toHaveLength(1);
  });
});

describe("neurons view", () => {
  it("places every note inside the brain", () => {
    const n = Array.from({ length: 60 }, (_, i) => ({ id: "n" + i, folder: "f" + i % 5, mtime: 1, deg: 1, title: "", orbit: i ? "planet" : "core", summary: "" }));
    const p = neurons(n, [{ s: "n1", t: "n2" }]); expect(p.size).toBe(60);
    for (const [x, y, z] of p.values()) { const d = Math.hypot(x, y, z); expect(d).toBeLessThanOrEqual(brainRadius(x / d, y / d, z / d) * 0.85); }
  });
});

describe("server", () => {
  it("accepts the private https address, refuses other sites", async () => {
    const r = tmp(); w(r, "A", "a"); const s = serve(r, r, 0); await new Promise(ok => s.once("listening", ok)); const port = (s.address() as any).port;
    const call = (method: string, p: string, headers: Record<string, string>) => new Promise<number>(ok => { const q = http.request({ port, host: "127.0.0.1", method, path: p, headers }, x => { x.resume(); ok(x.statusCode!); }); q.end(method === "POST" ? '{"text":"hi"}' : undefined); });
    expect(await call("GET", "/api/graph", { host: "mint.example.ts.net" })).toBe(200); expect(await call("GET", "/api/graph", { host: "evil.com" })).toBe(403);
    expect(await call("POST", "/api/remember", { host: "mint.example.ts.net", origin: "https://mint.example.ts.net" })).toBe(200);
    expect(await call("POST", "/api/remember", { host: `localhost:${port}`, origin: "https://evil.com" })).toBe(403); s.close();
  });
});
