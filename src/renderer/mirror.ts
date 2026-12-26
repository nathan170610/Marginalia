// The Mirror tab: how you use AI, seen from outside. Same drawing rules as the Stats tab. Nothing to click, confirm or sort.
import { esc } from "./reader";
import { bars, card, columns, date, empty, full, heat, LONG, DAYS, month, s1, table, tip, tipsFor, type TopicLook } from "./stats";
import type { Backend, MirrorData } from "./api";

const TYPE: Record<string, [string, string]> = { quick: ["Quick question", "a short question or a yes"], task: ["Task", "do this for me"], research: ["Research", "look deeply, compare"], venting: ["Venting", "getting something off your chest"], planning: ["Planning", "what comes next"], learning: ["Learning", "explain it to me"] };
const MANY: Record<string, string> = { quick: "quick questions", task: "tasks to do", research: "things to research", venting: "things to get off your chest", planning: "plans to make", learning: "things to understand" };
const LANG: Record<string, string> = { fr: "French", en: "English", mixed: "Both in one message", unknown: "Too short to tell" };
const STATE: Record<string, string> = { active: "active", quiet: "quiet for over two weeks", finished: "finished" };
const RANGE: [number, string][] = [[7, "7 days"], [30, "30 days"], [365, "12 months"], [0, "Everything"]];
const pct = (n: number, of: number) => of ? Math.round(n / of * 100) : 0;

/** A few plain sentences. Each one needs enough messages behind it, else it is left out. */
function portraitLines(d: MirrorData, look: TopicLook): string[] {
  const n = d.messages, out = [`${d.range ? `In these ${d.range === 365 ? "12 months" : d.range + " days"}` : `Since ${date(d.since, { day: "numeric", month: "long" })}`}, you wrote to Claude <b>${s1(n, "time")}</b> on <b>${s1(d.days, "day")}</b>.`];
  if (n < 20) return [...out, "That is too little to say who you are. The mirror gets sharper with every conversation, by itself."];
  const slot = [["at night", 0, 6], ["in the morning", 6, 12], ["in the afternoon", 12, 18], ["in the evening", 18, 24]].map(([name, a, b]) => ({ name, n: d.hours.reduce((x, r) => x + r.slice(a as number, b as number).reduce((p, q) => p + q, 0), 0) })).sort((a, b) => b.n - a.n)[0];
  if (pct(slot.n, n) >= 40) out.push(`You mostly talk to Claude <b>${slot.name}</b> (${pct(slot.n, n)}% of your messages).`);
  if (d.types[0]) out.push(`What you bring most: <b>${MANY[d.types[0].type]}</b>${d.topics[0] && d.topics[0].topic !== "other" ? `, and most often about <b>${esc(look.name(d.topics[0].topic))}</b>` : ""}.`);
  if (pct(d.dictated, n) >= 25) out.push(`You seem to <b>speak</b> rather than type: ${pct(d.dictated, n)}% of your messages sound dictated.`);
  const change = d.fixes.messages + d.turns.messages; if (change >= 4) out.push(`You correct yourself or change your mind in about <b>1 message out of ${Math.max(1, Math.round(n / change))}</b>.`);
  const live = d.projects.filter(p => p.state === "active").length, over = d.projects.filter(p => p.state === "finished").length; if (live + over >= 3) out.push(`<b>${s1(live, "project")}</b> moving right now, <b>${over}</b> finished.`);
  return out;
}

export function createMirror(root: HTMLElement, backend: Backend, look: TopicLook, open: (id: string) => void, tipEl: HTMLElement) {
  let range = 0, data: MirrorData | null = null, token = 0;
  tipsFor(root, tipEl);

  function html(d: MirrorData): string {
    const n = d.messages, maxH = Math.max(1, ...d.hours.flat()), head = `<div class="stop"><div><h2>Mirror</h2><p class="swhat">How you use AI, seen from outside. You don't have to do anything: it fills itself while you talk to Claude.</p></div>
      <span class="sseg" role="group" aria-label="Period">${RANGE.map(([r, t]) => `<button data-range="${r}" aria-pressed="${r === range}">${t}</button>`).join("")}</span></div>`;
    if (!n) return head + empty("No message in the diary for this period.");
    const guessed = d.labelled < n ? ` ${d.labelled ? `Claude has read ${full(d.labelled)} of ${full(n)}; the others are guessed` : "Guessed"} from your words for now.` : " Sorted by Claude.";
    return `${head}<div class="sgridall">
      <section class="scard wide sbig">${portraitLines(d, look).map(l => `<p>${l}</p>`).join("")}</section>
      <div class="stiles wide">${([["Messages", full(n), `${s1(d.days, "active day")}`], ["Days in a row", full(d.streak), `best: ${d.best}`], ["Sessions a day", String(d.sessions.perDay), `${s1(d.sessions.count, "session")} in all`], ["Messages a session", String(d.sessions.messages), `about ${d.sessions.minutes} min long`], ["Usual length", s1(d.length.median, "word"), `longest: ${full(d.length.longest)}`], ["Sound dictated", pct(d.dictated, n) + "%", "a guess from the style"]] as [string, string, string][]).map(([t, v, s]) => `<div><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join("")}</div>
      ${card("What you come for", `The kind of message.${guessed}`, bars(d.types.map(t => ({ label: TYPE[t.type][0], now: t.n, before: null, tip: `${TYPE[t.type][0]} (${TYPE[t.type][1]}): ${s1(t.n, "message")}, ${pct(t.n, n)}%` }))))}
      ${card("What it is about", "Your messages by subject, with the colour of the planets.", bars(d.topics.slice(0, 9).map(t => ({ label: look.name(t.topic), dot: look.color(t.topic), now: t.n, before: null, tip: `${look.name(t.topic)}: ${s1(t.n, "message")}, ${pct(t.n, n)}%` }))))}
      ${d.daily.length > 1 ? card("Day by day", "Each column is one day. An empty day is a day without Claude.", columns(d.daily.map(x => ({ key: x.day, v: x.n, label: date(x.day), tip: `${date(x.day)}: ${s1(x.n, "message")}` }))), true) : ""}
      ${card("Your rhythm", "Every square is one hour of the week. The stronger the colour, the more messages.", `<div class="sscroll"><div class="sheat">${DAYS.map((w, i) => `<span>${w}</span>${d.hours[i].map((v, h) => `<i ${heat(v, maxH)}${v ? tip(`${LONG[i]} ${h}:00 to ${h + 1}:00: ${s1(v, "message")}`) : ""}></i>`).join("")}`).join("")}<span></span>${Array.from({ length: 24 }, (_, h) => `<em>${h % 3 === 0 ? h + "h" : ""}</em>`).join("")}</div></div>`)}
      ${card("How you talk", "Your language, and how long your messages are.", `${bars(d.langs.map(l => ({ label: LANG[l.lang], now: l.n, before: null, tip: `${LANG[l.lang]}: ${s1(l.n, "message")}, ${pct(l.n, n)}%` })))}<h4>Length</h4>${bars(d.length.buckets.map(b => ({ label: b.name, now: b.n, before: null, tip: `${b.name} words: ${s1(b.n, "message")}` })))}`)}
      ${card("Changing course", "Correcting a word while you speak is one thing. Changing your mind is another.", `<div class="squal"><div><span>Corrects a word</span><b>${pct(d.fixes.messages, n)}%</b><div class="st"><b style="width:${pct(d.fixes.messages, n)}%"></b></div><small>of your messages (“no, sorry”, “enfin non”)</small></div><div><span>Changes your mind</span><b>${pct(d.turns.messages, n)}%</b><div class="st"><b style="width:${pct(d.turns.messages, n)}%"></b></div><small>of your messages (“never mind”, “finalement”)</small></div></div>${d.course.length > 1 ? `<h4>Where it happens most</h4>${bars(d.course.slice(0, 5).map(c => ({ label: look.name(c.topic), dot: look.color(c.topic), now: c.rate, before: null, tip: `${look.name(c.topic)}: in ${c.rate} of 100 messages, from ${s1(c.messages, "message")}` })))}<p class="dim">Per 100 messages.</p>` : `<p class="dim">Where it happens most appears once two subjects have at least 8 messages.</p>`}`)}
      ${card("Which computer", "Where you write from.", bars(d.devices.map(x => ({ label: x.name, now: x.n, before: null, tip: `${x.name}: ${s1(x.n, "message")}, ${pct(x.n, n)}%` }))))}
      ${d.projects.length ? card("Your projects", "From the dates in your notes. The last column counts the messages that name the project.", `<div class="sscroll"><table class="mproj"><thead><tr><th>Project</th><th>Started</th><th>Last touched</th><th>State</th><th>Messages</th></tr></thead><tbody>${d.projects.slice(0, 12).map(p => `<tr><td><button class="slink" data-open="${esc(p.id)}">${esc(p.title)}</button></td><td>${date(p.started)}</td><td>${date(p.last)}</td><td><i class="ms ${p.state}"></i>${STATE[p.state]}</td><td>${full(p.messages)}</td></tr>`).join("")}</tbody></table></div>${d.opened.length > 1 ? table(["Month", "Started", "Finished"], d.opened.map(o => [month(o.month), o.started, o.finished])) : ""}`, true) : ""}
      </div><p class="sfoot">From the diary, since ${date(d.since, { day: "numeric", month: "long", year: "numeric" })}: your messages in Claude Code on your own computers. Chats in the normal Claude app are not included. Your sentences are never shown here.</p>`;
  }
  const draw = () => { if (!data) return; const y = root.scrollTop; root.innerHTML = html(data); root.scrollTop = y; };
  async function load() {
    const t = ++token; if (!data) root.innerHTML = empty("Reading your diary…"); else root.classList.add("wait");
    try { const d = await backend.mirror!(range); if (t !== token) return; data = { ...d, range }; draw(); } catch (e) { if (t === token) root.innerHTML = empty(`The mirror could not be drawn: ${esc((e as Error).message)}`); } finally { if (t === token) root.classList.remove("wait"); }
  }
  root.addEventListener("click", e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-range],[data-open]"); if (!t) return;
    if (t.dataset.range) { range = +t.dataset.range; root.querySelectorAll<HTMLElement>("[data-range]").forEach(b => b.setAttribute("aria-pressed", String(b === t))); load(); } else open(t.dataset.open!);
  });
  return { show: load, redraw: draw };
}
