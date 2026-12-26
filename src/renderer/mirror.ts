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

const at = (s: string) => { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967295; };
const RING: Record<string, [number, number, number]> = { core: [0, 34, 5.5], planet: [80, 150, 6.5], moon: [160, 215, 3.6], asteroid: [225, 285, 2.2] };
/** The sky of one day, small: you in the middle, every note at its own fixed place. Notes that just appeared grow in. */
function skyOf(d: MirrorData, look: TopicLook, before: Set<string> | null): string {
  const rings = [80, 115, 150, 190, 255].map(r => `<ellipse class="mr" cx="300" cy="100" rx="${r}" ry="${r * 0.32}"/>`).join("");
  const place = (id: string) => { const s = d.sky.find(x => x.id === id); if (!s) return null; const [a, b] = RING[s.orbit], q = a + (b - a) * at(id + "r"), t = at(id) * 6.283; return [300 + Math.cos(t) * q, 100 + Math.sin(t) * q * 0.32]; };
  const ties = d.insights.map(i => { const [p, q] = i.notes.map(place).filter((x): x is number[] => !!x); if (!p || !q) return ""; const x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2 - 14; return `<path class="mtie" d="M${p.map(v => v.toFixed(1)).join(" ")} Q${x.toFixed(1)} ${y.toFixed(1)} ${q.map(v => v.toFixed(1)).join(" ")}"/><circle class="mgold" cx="${x.toFixed(1)}" cy="${(y + 7).toFixed(1)}" r="3.4" data-tip="${esc("Insight: " + i.text)}"/>`; }).join("");
  return `<svg viewBox="0 0 600 200" role="img" aria-label="${s1(d.sky.length, "note")} in the sky on ${date(d.to)}">${rings}${ties}<circle class="msun" cx="300" cy="100" r="11"/>${d.sky.map(s => { const [a, b, r] = RING[s.orbit], q = a + (b - a) * at(s.id + "r"), t = at(s.id) * 6.283, fresh = !!before && !before.has(s.id);
    return `<circle class="mstar${fresh ? " new" : ""}" cx="${(300 + Math.cos(t) * q).toFixed(1)}" cy="${(100 + Math.sin(t) * q * 0.32).toFixed(1)}" r="${r}" style="--c:${look.color(s.topic)}" data-open="${esc(s.id)}" data-tip="${esc(`${s.title}: since ${date(s.born)}`)}"/>`; }).join("")}</svg>`;
}
const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function createMirror(root: HTMLElement, backend: Backend, look: TopicLook, open: (id: string) => void, tipEl: HTMLElement) {
  let range = 0, data: MirrorData | null = null, token = 0;
  /** the day shown; "" = today */ let to = "", today = "", timer = 0; const cache = new Map<string, MirrorData>();
  const el = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  tipsFor(root, tipEl);

  function html(d: MirrorData): string {
    const n = d.messages, maxH = Math.max(1, ...d.hours.flat());
    if (!n) return empty("No message in the diary for this period.");
    const guessed = d.labelled < n ? ` ${d.labelled ? `Claude has read ${full(d.labelled)} of ${full(n)}; the others are guessed` : "Guessed"} from your words for now.` : " Sorted by Claude.";
    return `<div class="sgridall">
      <section class="scard wide sbig">${portraitLines(d, look).map(l => `<p>${l}</p>`).join("")}</section>
      ${d.portrait ? card("Portrait", `Written by Claude on ${date(d.portrait.day, { day: "numeric", month: "long" })}, from these numbers and your notes.`, d.portrait.text.split(/\n+/).map(p => `<p class="mport">${esc(p.replace(/\[\[|\]\]/g, ""))}</p>`).join(""), true) : ""}
      ${d.insights.length ? card("What seemed to disagree", "Two facts about you didn't match. Claude looked at the context and found the pattern.", `<ul class="mins">${d.insights.slice(0, 6).map(i => `<li><p>${esc(i.text)}</p><small>${date(i.day)} · ${i.sure === "sure" ? "sure" : i.sure === "likely" ? "likely" : "still to check"} · ${[...new Set(i.notes)].map(n => `<button class="slink" data-open="${esc(n)}">${esc(n.split("/").pop()!)}</button>`).join("")}</small></li>`).join("")}</ul>`, true) : ""}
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
  const shell = () => `<div class="stop"><div><h2>Mirror</h2><p class="swhat">How you use AI, seen from outside. You don't have to do anything: it fills itself while you talk to Claude.</p></div>
      <span class="sseg" role="group" aria-label="Period">${RANGE.map(([r, t]) => `<button data-range="${r}" aria-pressed="${r === range}">${t}</button>`).join("")}</span></div>
      <section class="scard mreplay"><div class="msky"></div><div class="mbar"><button data-play aria-label="Replay from the first day">▶</button><input type="range" min="0" value="0" step="1" aria-label="Day" /><b class="mday"></b></div></section><div class="mbody"></div>`;
  let shown: Set<string> | null = null;
  const draw = () => {
    if (!data) return; if (!root.querySelector(".mbody")) root.innerHTML = shell();
    const d = data, slider = el<HTMLInputElement>(".mbar input"), days = between(d.first, today); slider.max = String(days); slider.value = String(between(d.first, d.to)); slider.setAttribute("aria-valuetext", date(d.to, { day: "numeric", month: "long", year: "numeric" }));
    el(".mreplay").hidden = days < 1; el(".msky").innerHTML = skyOf(d, look, shown); shown = new Set(d.sky.map(s => s.id));
    el(".mday").textContent = `${d.to === today ? "Today" : date(d.to, { day: "numeric", month: "short", year: "numeric" })} · ${s1(d.sky.length, "note")}`; el(".mbody").innerHTML = html(d);
  };
  const get = async (r: number, day: string) => { const k = r + "|" + day, old = day && cache.get(k); if (old) return old; const d = { ...await backend.mirror!(r, day || undefined), range: r }; if (day) cache.set(k, d); return d; };
  async function load() {
    const t = ++token; if (!data) root.innerHTML = empty("Reading your diary…");
    try { const d = await get(range, to); if (t !== token) return; if (!to) today = d.to; data = d; draw(); } catch (e) { if (t === token) { stop(); root.innerHTML = empty(`The mirror could not be drawn: ${esc((e as Error).message)}`); data = null; } }
  }
  const stop = () => { clearTimeout(timer); timer = 0; const b = root.querySelector("[data-play]"); if (b) { b.textContent = "▶"; b.setAttribute("aria-label", "Replay from the first day"); } };
  /** One day after the other, about 12 seconds in all, never faster than the page can follow. */
  async function step() {
    if (!data || !timer || root.hidden) return stop(); const n = between(data.first, today), jump = Math.max(1, Math.round(n / 80)), next = addDays(data.to, jump);
    to = next >= today ? "" : next; const t0 = performance.now(); await load(); if (!to || !timer) return stop(); timer = window.setTimeout(step, Math.max(30, Math.min(420, 12000 / Math.min(n, 80)) - (performance.now() - t0)));
  }
  async function play() { if (timer) return stop(); if (!data) return; if (data.to === today) { to = data.first; shown = null; await load(); } timer = window.setTimeout(step, 250); const b = el("[data-play]"); b.textContent = "❚❚"; b.setAttribute("aria-label", "Pause"); }
  root.addEventListener("input", e => { const s = e.target as HTMLInputElement; if (s.type !== "range" || !data) return; stop(); const day = addDays(data.first, +s.value); to = day >= today ? "" : day; load(); });
  root.addEventListener("click", e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-range],[data-open],[data-play]"); if (!t) return;
    if (t.dataset.play !== undefined) play(); else if (t.dataset.range) { range = +t.dataset.range; root.querySelectorAll<HTMLElement>("[data-range]").forEach(b => b.setAttribute("aria-pressed", String(b === t))); load(); } else { stop(); open(t.dataset.open!); }
  });
  return { show: () => { stop(); to = ""; return load(); }, redraw: draw };
}
