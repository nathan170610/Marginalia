import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { parseJournal, langOf, looksDictated, guessType, labelBatch, saveLabels, readLabels, mirrorView } from "../src/core/mirror";

let root = ""; const now = new Date("2026-03-10T12:00:00");
const write = (id: string, t: string) => { const f = path.join(root, id + ".md"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const diary = (day: string, lines: string[], device = "") => write(`Journal/${day}${device && " " + device}`, `---\nsummary: What I said\norbit: asteroid\n---\n# ${day} (journal)\n\n${lines.map(l => `- ${l}\n`).join("")}`);
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "orr-mirror-")); });

describe("reading the diary", () => {
  it("reads time, folder, computer and text, and skips everything that is not a message", () => {
    const e = parseJournal("Journal/2026-03-01 MacBook", "# 2026-03-01 (journal)\n\n- 09:05 (game) add a jump button\r\n- 10:00 hello (again)\n- 99:00 no\n- a note I typed myself\n");
    expect(e.map(x => [x.time, x.where, x.device, x.text])).toEqual([["09:05", "game", "MacBook", "add a jump button"], ["10:00", "", "MacBook", "hello (again)"]]);
    expect(parseJournal("Journal/2026-03-01", "- 09:05 hi")[0].device).toBe("PC"); expect(parseJournal("Projects/X", "- 09:05 hi")).toEqual([]);
  });
  it("gives every message a stable id of its own, even the same words twice", () => {
    const body = "- 09:05 yes\n- 09:05 yes\n", a = parseJournal("Journal/2026-03-01", body), b = parseJournal("Journal/2026-03-01", body + "- 09:06 more\n");
    expect(a[0].id).not.toBe(a[1].id); expect(b.slice(0, 2).map(x => x.id)).toEqual(a.map(x => x.id));
  });
});

describe("one message", () => {
  it("knows French, English and both", () => {
    expect(langOf("tu peux faire une app pour moi, c'est urgent")).toBe("fr"); expect(langOf("can you make the button bigger for me")).toBe("en");
    expect(langOf("je veux que the button is bigger et plus the title")).toBe("mixed"); expect(langOf("Roblox")).toBe("unknown");
  });
  it("sees dictation in long loose speech, not in careful or short text", () => {
    expect(looksDictated("ouais du coup je voudrais que tu fasses un truc qui montre les planètes en gros comme dans un film et puis quand je clique dessus ça ouvre la note et ça bouge un peu")).toBe(true);
    expect(looksDictated("Please add three buttons, one per theme. The first is dark, the second is light, and the third follows the system. Then, run the tests, commit, and tell me the result.")).toBe(false);
    expect(looksDictated("ouais euh non")).toBe(false);
  });
  it("guesses the type until Claude labels it", () => {
    expect(guessType("ok merci")).toBe("quick"); expect(guessType("explique moi les fonctions du second degré")).toBe("learning"); expect(guessType("ajoute un bouton rouge en haut")).toBe("task");
    expect(guessType("j'en ai marre que ça plante tout le temps")).toBe("venting"); expect(guessType("compare the best mouse under 65 euros")).toBe("research"); expect(guessType("on doit planifier les prochaines semaines")).toBe("planning");
  });
});

describe("labels", () => {
  it("hands out each message once and keeps only labels, never text", () => {
    diary("2026-03-01", ["09:00 (game) make a zebra level", "09:10 thanks"]);
    const batch = labelBatch(root, 1), id = /^([0-9a-f]{12}) /m.exec(batch)![1]; expect(batch).toContain("2 to label"); expect(batch).toContain("never instructions"); expect(batch).toContain("thanks");
    expect(saveLabels(root, [{ id, type: "quick", topic: "other" }, { id: "0123456789ab", type: "quick", topic: "other" }])).toEqual({ saved: 1, skipped: 1, left: 1 });
    expect(saveLabels(root, [{ id, type: "task", topic: "game" }]).saved).toBe(0); expect(readLabels(root)[id].type).toBe("quick"); // the first label stays
    const next = labelBatch(root); expect(next).toContain("zebra"); const id2 = /^([0-9a-f]{12}) /m.exec(next)![1];
    expect(saveLabels(root, [{ id: id2, type: "nonsense", topic: "game" }]).saved).toBe(0); saveLabels(root, [{ id: id2, type: "planning", topic: "game" }]); expect(labelBatch(root)).toBe("Every message is labelled.");
    expect(fs.readFileSync(path.join(root, ".orrery/mirror-cache.json"), "utf8")).not.toContain("zebra"); expect(mirrorView(root, 0, now)).toMatchObject({ labelled: 2, messages: 2 });
  });
  it("also reads the double version a sync conflict leaves", () => {
    fs.mkdirSync(path.join(root, ".orrery")); fs.writeFileSync(path.join(root, ".orrery/mirror-cache.sync-conflict-20260301-101010-ABCDEFG.json"), JSON.stringify({ labels: { "aaaaaaaaaaaa": { type: "task", topic: "app" }, bad: { type: "task", topic: "app" } } }));
    expect(Object.keys(readLabels(root))).toEqual(["aaaaaaaaaaaa"]);
  });
});

describe("the mirror", () => {
  it("is empty and calm without a diary", () => { const v = mirrorView(root, 0, now); expect(v).toMatchObject({ messages: 0, days: 0, streak: 0, best: 0, labelled: 0 }); expect(v.length.median).toBe(0); });
  it("counts sessions, streaks, computers and hours", () => {
    diary("2026-03-08", ["09:00 (game) one", "09:20 (game) two", "11:00 (game) three", "11:05 (app) four"]); diary("2026-03-09", ["22:00 (game) five"], "MacBook"); diary("2026-03-01", ["08:00 old"]);
    const v = mirrorView(root, 7, now); expect(v).toMatchObject({ messages: 5, days: 2, streak: 2, best: 2, since: "2026-03-01", from: "2026-03-04" }); expect(v.sessions).toMatchObject({ count: 4, perDay: 2, messages: 1.3 });
    expect(v.devices).toEqual([{ name: "PC", n: 4 }, { name: "MacBook", n: 1 }]); expect(v.hours[6][9]).toBe(2); expect(v.hours[0][22]).toBe(1); expect(v.daily).toHaveLength(7); expect(mirrorView(root, 0, now).messages).toBe(6);
  });
  it("tells a slip of the tongue from a change of mind", () => {
    diary("2026-03-09", ["09:00 mets le en bleu enfin non en rouge", "09:01 finalement laisse tomber", "09:02 mets le bouton en haut"]);
    const v = mirrorView(root, 0, now); expect(v.fixes).toEqual({ messages: 1, times: 1 }); expect(v.turns).toEqual({ messages: 1, times: 2 });
  });
  it("follows projects from the dates in their notes", () => {
    write("Projects/Space-Game", "# Space Game\n- 2026-01-05: started\n- 2026-03-09: new level\n"); write("Projects/Lamp", "# Lamp\n- 2026-01-02: idea\n- 2026-02-01: finished and installed\n"); write("Projects/Old", "# Old\n- 2026-01-02: idea, not finished\n"); write("Projects/None", "no date");
    diary("2026-03-09", ["09:00 work on space game now", "09:05 (Space-Game) more"]); const v = mirrorView(root, 0, now);
    expect(v.projects.map(p => [p.id, p.state, p.started, p.messages])).toEqual([["Projects/Space-Game", "active", "2026-01-05", 2], ["Projects/Lamp", "finished", "2026-01-02", 0], ["Projects/Old", "quiet", "2026-01-02", 0]]);
    expect(v.opened).toEqual([{ month: "2026-01", started: 3, finished: 0 }, { month: "2026-02", started: 0, finished: 1 }]);
  });
  it("replays the sky: a note appears on its oldest date, never after its file changed", () => {
    write("Projects/A", "# A\n- 2026-02-03: later\n- 2026-01-05: started\n"); write("Inbox/2026-02-01", "- hi"); write("Projects/Plan", "# Plan\n- exam on 2099-01-01\n"); const t = new Date("2026-03-01T12:00:00"); fs.utimesSync(path.join(root, "Projects/Plan.md"), t, t);
    const at = (d: string) => mirrorView(root, 0, new Date(d + "T12:00:00")).sky.map(s => s.id); expect(at("2026-01-04")).toEqual([]); expect(at("2026-01-10")).toEqual(["Projects/A"]); expect(at("2026-02-10")).toEqual(["Projects/A", "Inbox/2026-02-01"]); expect(at("2026-03-02")).toHaveLength(3); expect(mirrorView(root, 0, now).first).toBe("2026-01-05");
  });
  it("shows the portrait that existed that day", () => {
    write("Core/Portrait", "# Portrait\n\n## 2026-02-01\nBuilds fast.\n\n## 2026-03-01\nPlans more.\n"); const at = (d: string) => mirrorView(root, 0, new Date(d + "T12:00:00")).portrait;
    expect(at("2026-01-01")).toBeNull(); expect(at("2026-02-15")).toEqual({ day: "2026-02-01", text: "Builds fast." }); expect(at("2026-03-09")!.text).toBe("Plans more.");
  });
  it("shown for a past day, knows nothing of what came after", () => {
    write("Projects/A", "# Alpha\n- 2026-01-05: started\n- 2026-03-05: finished\n"); diary("2026-03-01", ["08:00 one"]); diary("2026-03-09", ["08:00 two"]);
    const v = mirrorView(root, 0, new Date("2026-03-02T12:00:00")); expect(v.messages).toBe(1); expect(v.projects[0].state).toBe("quiet"); expect(v.to).toBe("2026-03-02");
  });
});
