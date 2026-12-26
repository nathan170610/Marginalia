// Writes the vault of Alex, 16, a person who does not exist: node demo/make-alex.mjs <folder> [last day, default 2027-01-10]
// Six weeks of diary, projects and a few facts that disagree. Always the same output for the same last day.
import fs from "node:fs"; import path from "node:path";
const [dir, lastDay = "2027-01-10"] = process.argv.slice(2); if (!dir) { console.error("usage: make-alex.mjs <folder> [YYYY-MM-DD]"); process.exit(1); }
if (fs.existsSync(dir) && fs.readdirSync(dir).length) { console.error("the folder is not empty: " + dir); process.exit(1); }
let seed = 41; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)], p2 = n => String(n).padStart(2, "0");
const end = new Date(lastDay + "T12:00:00Z"), day = back => new Date(end.getTime() - back * 864e5).toISOString().slice(0, 10), DAYS = 42;
const put = (id, text, back) => { const f = path.join(dir, id + ".md"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); const t = new Date(day(back) + "T18:00:00Z"); fs.utimesSync(f, t, t); };

// ---------- the diary ----------
/** [folder, from day, to day (days before the end), weight, messages] */
const TALK = [
  ["tidepool", 41, 9, 5, ["make the crab walk sideways when the player presses left or right", "the game crashes when I pick up the third shell, can you fix it", "add a leaderboard so players see the best score of the day", "ok so I want the water to move like a slow wave and also the light should come from the top and when the crab goes under a rock it gets darker you know like in a real tide pool and maybe some bubbles too", "make the shells blue, no wait, orange", "never mind the shop, forget it, just the shells", "can you explain why the players fall through the floor", "yes", "nice, continue", "add sound when a shell is picked up", "is it done?", "change the crab colour, actually no, keep it red"]],
  ["bird-counter", 24, 0, 4, ["I want an app where I tap a bird and it counts it, simple, one screen", "plan the next steps for the bird app before you write any code", "make the buttons bigger so it works with gloves", "compare the best free bird databases for Europe", "on second thought no accounts, everything stays on the phone", "the app doesn't work anymore after the update", "add a map with a dot for each bird", "write the description for the app page", "ok go", "ouais du coup je voudrais que la liste soit triée par date et puis en gros quand on appuie longtemps ça efface l'oiseau mais avec une confirmation parce que sinon je vais tout perdre", "mets le bouton à gauche, enfin non, à droite"]],
  ["school", 41, 0, 4, ["explain quadratic functions with one simple example", "quiz me on cell biology, ten questions", "explique moi la photosynthèse simplement", "I don't understand this chemistry exercise, can you show the first step only", "make revision cards for the history exam on Friday", "pourquoi le signe change quand on divise par un négatif ?", "check my English essay and only point at the mistakes", "what is the difference between speed and velocity", "summarise chapter four of the physics course", "fais moi un planning de révision pour la semaine, un peu chaque jour"]],
  ["room", 30, 14, 2, ["find a desk lamp under 40 euros with warm light", "compare these two desks for a small room", "finalement laisse tomber le grand bureau", "where should the bed go if the window is on the left"]],
  ["", 41, 0, 2, ["thanks", "what is the capital of Mongolia", "I'm so tired of group projects, it's so annoying when nobody answers", "recipe for pancakes without milk", "how long does it take to learn the guitar", "non", "which film should we watch tonight"]],
];
const rate = i => i === 0 || i === 6 ? 9 : 5; // more at the weekend
for (let back = DAYS - 1; back >= 0; back--) {
  const d = day(back), wd = new Date(d + "T12:00:00Z").getUTCDay(), files = { "": [], " Laptop": [] }; if (back !== 0 && rnd() < 0.1) continue; // a few days without Claude
  const open = TALK.filter(t => back <= t[1] && back >= t[2]), bag = open.flatMap(t => Array(t[3]).fill(t)); let left = Math.round(rate(wd) * (0.6 + rnd() * 0.9)), min = (wd === 0 || wd === 6 ? 10 : 16) * 60 + Math.floor(rnd() * 90);
  while (left > 0 && min < 23 * 60 + 40) {
    const t = pick(bag), n = Math.min(left, 1 + Math.floor(rnd() * 4)), where = rnd() < 0.3 ? " Laptop" : "";
    for (let k = 0; k < n && min < 23 * 60 + 58; k++) { files[where].push(`- ${p2(Math.floor(min / 60))}:${p2(min % 60)} ${t[0] ? `(${t[0]}) ` : ""}${pick(t[4])}\n`); min += 2 + Math.floor(rnd() * 14); }
    left -= n; min += 25 + Math.floor(rnd() * 120);
  }
  for (const [w, ls] of Object.entries(files)) if (ls.length) put(`Journal/${d}${w}`, `---\nsummary: What I said to Claude on ${d}, word for word\norbit: asteroid\n---\n# ${d} (journal)\n\n${ls.join("")}`, back);
}

// ---------- the notes ----------
const N = (id, back, meta, body) => put(id, `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${body.replace(/@(\d+)/g, (_, b) => day(+b))}`, back);
N("Core/Me", 40, { summary: "Alex, 16, builds small games and apps, likes birds and the sea." }, `# Me\n- Name: Alex\n- Age: 16\n- Builds things with Claude: [[Tidepool]], [[Bird Counter]]\n- What matters: [[Values]]. How I work: [[How I Work]]\n`);
N("Core/Values", 38, { summary: "Curiosity, kindness, finishing what I start." }, `# Values\n1. Curiosity: ask why until it makes sense\n2. Kindness first\n3. Finish what I start, even small\n\nThis is why [[Bird Counter]] stays tiny.\n`);
N("Core/How I Work", 3, { summary: "Short tasks, pictures over text, changes course fast on own projects." }, `# How I Work\n- @36: plans every school week in advance [[School]]\n- @20: starts projects without a plan and changes direction on the way [[Tidepool]]\n- @3: prefers one simple screen over many options [[Bird Counter]]\n`);
N("Core/Observations", 2, { summary: "What Claude notices about Alex." }, `# Observations\n- @30: [likely] asks better questions in the evening than in the morning\n- @12: [sure] loses interest when a project needs accounts or payments\n- @2: [likely] finishes small projects, abandons big ones\n`);
N("Projects/Tidepool", 9, { summary: "A small game where a crab collects shells before the tide comes back." }, `# Tidepool\nA crab, some shells, a rising tide. Part of what [[Me]] builds.\n\n## Log\n- @41: started, the crab walks\n- @33: shells and score\n- @25: budget for sounds: 0 euros, only free ones\n- @18: leaderboard added, thanks to [[Sam]]\n- @9: finished and released to friends\n\n## Ideas\n- a night level\n- a second crab for two players\n`);
N("Projects/Bird Counter", 1, { summary: "One-screen app that counts birds by tapping, works offline." }, `# Bird Counter\nTap a bird, it counts. For walks with [[Mum]].\n\n## Decisions\n- @24: idea after a walk\n- @17: no accounts, everything stays on the phone\n- @11: map with one dot per bird\n- @1: long press deletes, with a confirmation\n\n## Next\n- test with gloves\n- 20 most common birds first\n`);
N("Projects/School", 2, { summary: "Exams and revision, last year of the lower cycle." }, `# School\n- @40: history exam planned three weeks ahead\n- @21: maths, quadratic functions are the weak point\n- @2: biology test went well\n\nSee [[Quadratic functions]], [[Cells]]. Goal: [[This Winter]].\n`);
N("Projects/Room", 16, { summary: "Making a small bedroom work: desk, lamp, light." }, `# Room\n- @30: wants a big desk\n- @22: desk budget is 120 euros\n- @16: small desk after all, budget 80 euros\n`);
N("Projects/Synth Lamp", 35, { summary: "A lamp that reacts to music. Paused." }, `# Synth Lamp\n- @41: idea, a lamp that follows the bass\n- @35: waiting for parts\n`);
N("People/Sam", 18, { summary: "Best friend, tests every game." }, `# Sam\nTests [[Tidepool]] and finds every bug. Plays the guitar.\n`);
N("People/Mum", 24, { summary: "Knows every bird by its song." }, `# Mum\nThe reason [[Bird Counter]] exists.\n`);
N("Goals/This Winter", 14, { summary: "Pass the exams, ship two small things." }, `# This Winter\n- @38: finish [[Tidepool]]\n- @14: put [[Bird Counter]] on three phones\n- pass maths, see [[School]]\n`);
N("Notes/Quadratic functions", 21, { summary: "Parabolas, and why the sign matters." }, `# Quadratic functions\nThe sign of a says which way it opens. For [[School]].\n`);
N("Notes/Cells", 5, { summary: "What each part of a cell does." }, `# Cells\nMembrane, nucleus, mitochondria. For [[School]].\n`);
N("Notes/Tides", 37, { summary: "Why the sea comes back twice a day." }, `# Tides\nThe moon pulls the water. Used in [[Tidepool]].\n`);
N("Notes/Bird songs", 13, { summary: "Songs to recognise first." }, `# Bird songs\nBlackbird, robin, great tit. For [[Bird Counter]], from [[Mum]].\n`);
N(`Inbox/${day(1)}`, 1, { summary: `Memories captured on ${day(1)}`, orbit: "asteroid" }, `# ${day(1)}\n- 17:40 Sam wants to learn how to draw sprites [[Sam]]\n- 18:05 try the bird app in the rain [[Bird Counter]]\n`);
console.log(`Alex is ready in ${dir}`);
