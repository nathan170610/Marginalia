// The Stats tab. Plain HTML bars and grids: one colour for the data, grey for the period before, exact values on hover and in a table.
import { esc } from "./reader";
import type { Backend, StatsData, StatsPair, WordData } from "./api";

export interface TopicLook { name(t: string): string; color(t: string): string }
const KIND: Record<string, [string, string]> = { build: ["Build something", "create an app, write code, add a feature"], fix: ["Fix something", "a bug, an error, something that doesn't work"], change: ["Improve or change", "make it nicer, move it, remove it"], learn: ["Explain or teach", "why, how does it work, exercises"], find: ["Find or compare", "search, prices, timetables"], check: ["Check progress", "is it done, is it good"], talk: ["Short answers and talk", "yes, go on, opinions, choices"] };
const METRIC = { messages: "Messages", words: "Words you typed", written: "Tokens Claude wrote", facts: "Facts saved" } as const;
type Metric = keyof typeof METRIC;
const RANGE: [number, string][] = [[7, "7 days"], [30, "30 days"], [365, "12 months"], [0, "Everything"]];
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const full = (n: number) => n.toLocaleString("en-US"), short = (n: number) => n < 1e4 ? full(n) : n < 1e6 ? `${+(n / 1e3).toFixed(n < 1e5 ? 1 : 0)}K` : `${+(n / 1e6).toFixed(1)}M`;
export const s1 = (n: number, w: string) => `${full(n)} ${w}${n === 1 ? "" : "s"}`;
export const date = (d: string, o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => new Date((d.length === 7 ? d + "-01" : d) + "T12:00:00").toLocaleDateString("en-GB", o);
export const month = (m: string) => date(m, { month: "short", year: "2-digit" });
/** "2.1x more", "35% less", "same". Small numbers get the difference, not a percentage that means nothing. */
function delta(p: StatsPair): { t: string; dir: number } | null {
  if (p.before === null) return null; const { now: a, before: b } = p; if (a === b) return { t: "same as before", dir: 0 }; if (!b) return { t: "none before", dir: 1 };
  if (Math.max(a, b) < 10) return { t: `${a > b ? "+" : "−"}${Math.abs(a - b)}`, dir: a > b ? 1 : -1 }; const r = a / b; if (Math.abs(r - 1) < 0.02) return { t: "about the same", dir: 0 }; return { t: r >= 2 ? `${r.toFixed(1)}× more` : `${Math.abs(Math.round((r - 1) * 100))}% ${r > 1 ? "more" : "less"}`, dir: r > 1 ? 1 : -1 };
}
export const tip = (s: string) => ` tabindex="0" data-tip="${esc(s)}" aria-label="${esc(s)}"`;
export const table = (head: string[], rows: (string | number)[][]) => `<details class="snum"><summary>Numbers</summary><div class="sscroll"><table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${typeof c === "number" ? full(c) : esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
export const card = (title: string, what: string, body: string, wide = false, extra = "") => `<section class="scard${wide ? " wide" : ""}"><div class="shead"><h3>${title}</h3>${extra}</div><p class="swhat">${what}</p>${body}</section>`;
export const empty = (t: string) => `<p class="sempty">${t}</p>`;

export function bars(rows: { label: string; dot?: string; now: number; before: number | null; tip: string }[]): string {
  const max = Math.max(1, ...rows.flatMap(r => [r.now, r.before ?? 0]));
  return `<div class="sbars">${rows.map(r => `<div class="sbar"${tip(r.tip)}><span class="sl">${r.dot ? `<i style="--c:${r.dot}"></i>` : ""}${esc(r.label)}</span><span class="st"><b style="width:${r.now / max * 100}%"></b>${r.before === null ? "" : `<u style="left:${r.before / max * 100}%"></u>`}</span><span class="sv">${short(r.now)}</span></div>`).join("")}</div>`;
}
function nice(max: number): number { if (max <= 4) return 4; const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 4, 5, 10].map(k => k * p).find(k => k >= max)!; }
export function columns(vals: { key: string; v: number; tip: string; label: string }[]): string {
  const top = nice(Math.max(...vals.map(v => v.v))), every = Math.ceil(vals.length / 8);
  return `<div class="scols"><div class="sgrid">${[1, 0.5, 0].map(k => `<span style="bottom:${k * 100}%">${short(top * k)}</span>`).join("")}</div><div class="scol">${vals.map((v, i) => `<div class="sc"${tip(v.tip)}><b style="height:${v.v / top * 100}%"></b>${(vals.length - 1 - i) % every === 0 ? `<em>${esc(v.label)}</em>` : ""}</div>`).join("")}</div></div>`;
}
export const heat = (n: number, max: number) => `style="--h:${n ? Math.round(14 + 86 * Math.sqrt(n / max)) : 0}%"`;

/** Exact values next to the pointer, or under the focused bar. Returns a way to hide them. */
export function tipsFor(root: HTMLElement, tipEl: HTMLElement): () => void {
  const hide = () => { tipEl.style.display = "none"; };
  const say = (el: HTMLElement, x: number, y: number) => { tipEl.textContent = el.dataset.tip!; tipEl.style.display = "block"; const r = tipEl.getBoundingClientRect(); tipEl.style.left = Math.max(8, Math.min(x + 14, innerWidth - r.width - 8)) + "px"; tipEl.style.top = (y + 18 + r.height > innerHeight ? y - r.height - 10 : y + 18) + "px"; };
  root.addEventListener("pointermove", e => { const el = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]"); if (el) say(el, e.clientX, e.clientY); else hide(); });
  root.addEventListener("pointerleave", hide); root.addEventListener("scroll", hide);
  root.addEventListener("focusin", e => { const el = e.target as HTMLElement; if (el.dataset.tip && el.matches(":focus-visible")) { const r = el.getBoundingClientRect(); say(el, r.left, r.bottom - 12); } }); root.addEventListener("focusout", hide);
  return hide;
}

/** Three to five plain sentences: only what the numbers really say. */
function headline(d: StatsData, look: TopicLook): string[] {
  const out: string[] = [], T = d.tiles, top = d.topics[0], total = T.messages.now; if (!total) return ["No message to Claude in this period."];
  const period = d.range === 7 ? "These 7 days" : d.range === 30 ? "These 30 days" : d.range ? "These 12 months" : `Since ${date(d.since, { day: "numeric", month: "long" })}`;
  out.push(`${period}, you sent <b>${full(total)}</b> messages in <b>${s1(T.conversations.now, "conversation")}</b>, on ${s1(T.activeDays.now, "day")}.`);
  if (top) { const x = delta(top.messages); out.push(`Your main subject is <b>${esc(look.name(top.topic))}</b>: ${full(top.messages.now)} messages, ${Math.round(top.messages.now / total * 100)}% of everything${x && x.dir ? ` (${x.t} than the period before)` : ""}.`.replace("(none before than the period before)", "(new)")); }
  if (d.comparable) {
    const move = d.topics.filter(t => t !== top && Math.max(t.messages.now, t.messages.before!) >= 8).map(t => ({ t, r: Math.log((t.messages.now + 1) / (t.messages.before! + 1)) })).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0];
    if (move && Math.abs(move.r) > 0.4) out.push(`Biggest change: <b>${esc(look.name(move.t.topic))}</b> went from ${full(move.t.messages.before!)} to ${full(move.t.messages.now)} messages.`);
    const w = delta(T.facts); if (w && w.dir) out.push(`Your memory got ${full(T.facts.now)} new facts, against ${full(T.facts.before!)} before (${w.t}).`);
  } else if (d.range) out.push(`I can't compare with the period before yet: I have counted since ${date(d.since, { day: "numeric", month: "long" })}.`);
  let best = [0, 0, 0]; d.hours.forEach((r, i) => r.forEach((n, h) => { if (n > best[2]) best = [i, h, n]; })); if (best[2] > 2) out.push(`Your busiest moment is <b>${LONG[best[0]]} around ${best[1]}:00</b>.`);
  if (d.rising.length > 1) out.push(`Words you use more than before: ${d.rising.slice(0, 4).map(x => `<b>${esc(x.w)}</b>`).join(", ")}.`);
  return out.slice(0, 6);
}

export function createStats(root: HTMLElement, backend: Backend, look: TopicLook, open: (id: string) => void, tipEl: HTMLElement) {
  let range = 30, metric: Metric = "messages", data: StatsData | null = null, token = 0, word: WordData | null = null;
  const timeCard = (d: StatsData) => card("Over time", `Each column is one ${d.unit}. Tall columns are the busy ones.`, columns(d.time.map(t => { const name = d.unit === "month" ? month(t.key) : (d.unit === "week" ? "Week of " : "") + date(t.key); return { key: t.key, v: t[metric], label: d.unit === "month" ? month(t.key) : date(t.key), tip: `${name}: ${full(t[metric])} ${METRIC[metric].toLowerCase()}` }; }))
    + table([d.unit, ...Object.values(METRIC)], d.time.map(t => [d.unit === "month" ? month(t.key) : date(t.key), t.messages, t.words, t.written, t.facts])), true, `<span class="sseg" role="group" aria-label="What to count">${(Object.keys(METRIC) as Metric[]).map(m => `<button data-metric="${m}" aria-pressed="${m === metric}">${METRIC[m]}</button>`).join("")}</span>`);
  const wordCard = () => { if (!word) return ""; const w = word; if (!w.said && !w.inNotes) return empty(`“${esc(w.w)}” never came up.`); const mm = w.months;
    return `<p class="sword"><b>${esc(w.w)}</b>: you said it <b>${full(w.said)}</b> times, and it is in <b>${s1(w.inNotes, "note")}</b>.</p>` + (w.topics.length ? `<div class="stwo"><div><h4>When you talk about</h4>${bars(w.topics.slice(0, 6).map(t => ({ label: look.name(t.topic), dot: look.color(t.topic), now: t.n, before: null, tip: `${look.name(t.topic)}: ${full(t.n)} times` })))}</div><div><h4>Month by month</h4>${bars(mm.slice(-6).map(m => ({ label: month(m.month), now: m.n, before: null, tip: `${month(m.month)}: ${full(m.n)} times` })))}</div></div>` : "")
      + (w.notes.length ? `<h4>In these notes</h4><p>${w.notes.map(n => `<button class="slink" data-open="${esc(n.id)}">${esc(n.title)} <small>${n.n}</small></button>`).join(" ")}</p>` : ""); };

  function html(d: StatsData): string {
    const T = d.tiles, tiles: [string, StatsPair, string][] = [["Conversations", T.conversations, "Conversations with at least one message from you"], ["Messages", T.messages, "What you typed or dictated. Automatic messages don't count"], ["Words you typed", T.words, "All words in your messages"], ["Active days", T.activeDays, "Days with at least one message"], ["Tokens Claude wrote", T.written, "Everything Claude produced for you: answers, code, thinking. About 3 words for 4 tokens"], ["Facts saved", T.facts, "Lines with a date added to your memory"]];
    const maxH = Math.max(1, ...d.hours.flat()), M = d.memory, K = d.kinds, note = d.comparable ? "The small line on a bar is the period before." : "";
    const maxG = Math.max(1, ...d.grid.rows.flatMap(r => r.n)), few = d.tiles.messages.now === 0;
    const chips = (xs: { w: string; n: number; before: number }[]) => xs.length ? xs.map(x => `<button class="chip" data-word="${esc(x.w)}"${tip(`${x.w}: ${x.before} times before, ${x.n} now`)}>${esc(x.w)}</button>`).join(" ") : `<span class="dim">${d.comparable ? "Nothing clear." : "Needs an earlier period to compare with."}</span>`;
    return `<div class="stop"><div><h2>Stats</h2><p class="swhat">Everything you ask Claude and everything in your memory, in numbers. Counted on your own computers, for zero tokens.</p></div>
      <span class="sseg" role="group" aria-label="Period">${RANGE.map(([n, t]) => `<button data-range="${n}" aria-pressed="${n === range}">${t}</button>`).join("")}</span></div>
      <div class="sgridall">
      <section class="scard wide sbig">${headline(d, look).map(l => `<p>${l}</p>`).join("")}</section>
      <div class="stiles wide">${tiles.map(([n, p, w]) => { const x = delta(p); return `<div${tip(`${n}: ${full(p.now)}${p.before === null ? "" : `, before: ${full(p.before)}`}. ${w}.`)}><span>${n}</span><b>${short(p.now)}</b><small>${x ? `${x.dir > 0 ? "▲" : x.dir < 0 ? "▼" : "="} ${x.t}` : n === "Active days" && d.streak > 1 ? `${d.streak} days in a row` : "&nbsp;"}</small></div>`; }).join("")}</div>
      ${few ? "" : card("What you talk about", `Your messages, sorted by subject. ${note}`, bars(d.topics.slice(0, 11).map(t => ({ label: look.name(t.topic), dot: look.color(t.topic), now: t.messages.now, before: t.messages.before, tip: `${look.name(t.topic)}: ${s1(t.messages.now, "message")} in ${s1(t.conversations, "conversation")}, ${full(t.words)} words${t.messages.before === null ? "" : `. Before: ${full(t.messages.before)}`}` }))) + table(["Subject", "Messages", "Before", "Conversations", "Words"], d.topics.map(t => [look.name(t.topic), t.messages.now, t.messages.before ?? "–", t.conversations, t.words])))
      + card("What you ask for", `The kind of request, guessed from your words. ${note}`, bars(K.map(k => ({ label: KIND[k.kind][0], now: k.n.now, before: k.n.before, tip: `${KIND[k.kind][0]} (${KIND[k.kind][1]}): ${full(k.n.now)}${k.n.before === null ? "" : `. Before: ${full(k.n.before)}`}` }))) + table(["Request", "Messages", "Before"], K.map(k => [KIND[k.kind][0], k.n.now, k.n.before ?? "–"])))}
      ${timeCard(d)}
      ${few ? "" : card("When you work", "Every square is one hour of the week. The stronger the colour, the more messages.", `<div class="sscroll"><div class="sheat">${DAYS.map((n, i) => `<span>${n}</span>${d.hours[i].map((v, h) => `<i ${heat(v, maxH)}${v ? tip(`${LONG[i]} ${h}:00 to ${h + 1}:00: ${s1(v, "message")}`) : ""}></i>`).join("")}`).join("")}<span></span>${Array.from({ length: 24 }, (_, h) => `<em>${h % 3 === 0 ? h + "h" : ""}</em>`).join("")}</div></div>` + table(["Day", "Night 0-6", "Morning 6-12", "Afternoon 12-18", "Evening 18-24"], DAYS.map((n, i) => [n, ...[0, 6, 12, 18].map(a => d.hours[i].slice(a, a + 6).reduce((x, y) => x + y, 0))])))
      + card("Biggest conversations", "The ones with the most messages from you.", `<ol class="stalk">${d.talks.map(t => `<li${tip(`${t.title}: ${s1(t.messages, "message")}, ${full(t.words)} words, last on ${date(t.last)}`)}><i style="--c:${look.color(t.topic)}"></i><span>${esc(t.title)}</span><b>${full(t.messages)}</b></li>`).join("")}</ol>`)}
      ${card("Your words", "The words you use most. Small words like “the” or “je” are left out. Click one to see where it appears.", d.words.length ? bars(d.words.slice(0, 12).map(x => ({ label: x.w, now: x.n, before: x.before, tip: `${x.w}: said ${full(x.n)} times, in ${s1(x.topics, "subject")}, and in ${s1(x.notes, "note")}` }))).replace(/<div class="sbar" /g, `<div class="sbar click" data-w `) + table(["Word", "Said", "Before", "Subjects", "Notes"], d.words.map(x => [x.w, x.n, x.before ?? "–", x.topics, x.notes])) : empty("No words yet."))}
      ${card("Look up a word", "Type any word: how often you said it, when, about what, and in which notes.", `<form class="sfind"><input placeholder="maths, code, politics…" aria-label="Word" value="${esc(word?.w ?? "")}" autocomplete="off" spellcheck="false" /><button>Look up</button></form><div class="sres">${wordCard()}</div><h4>Rising</h4><p>${chips(d.rising)}</p><h4>Fading</h4><p>${chips(d.fading)}</p>`)}
      ${d.grid.rows.length > 2 && d.grid.topics.length > 1 ? card("Words that are everywhere", "The words that appear in the most subjects come first. The stronger the colour, the more you said the word in that subject.", `<div class="sscroll"><table class="smat"><thead><tr><th></th>${d.grid.topics.map(t => `<th>${esc(look.name(t))}</th>`).join("")}</tr></thead><tbody>${d.grid.rows.map(r => `<tr><th>${esc(r.w)}</th>${r.n.map((n, i) => `<td ${heat(n, maxG)}${n ? tip(`${r.w} in ${look.name(d.grid.topics[i])}: ${full(n)} times`) : ""}>${n || ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`, true) : ""}
      ${card("What your memory holds", `${full(M.notes)} notes, ${full(M.words)} words, ${full(M.facts)} facts, ${full(M.links)} links. The bars compare how many words each type has.`, bars(M.types.map(t => ({ label: t.name, now: t.words, before: null, tip: `${t.name}: ${s1(t.notes, "note")}, ${full(t.words)} words` }))) + table(["Type", "Notes", "Words"], M.types.map(t => [t.name, t.notes, t.words])) + (M.growth.length > 2 ? `<h4>Growth, in words</h4>${columns(M.growth.slice(-60).map(v => ({ key: v.day, v: v.words, label: date(v.day), tip: `${date(v.day)}: ${full(v.words)} words, ${full(v.notes)} notes, ${full(v.facts)} facts` })))}` : `<p class="dim">Growth is measured since ${date(M.growth[0]?.day ?? d.to)}. The curve appears after a few days.</p>`))}
      ${card("How good your memory is", "Four checks. Closer to 100% means Claude finds things faster and with fewer tokens.", `<div class="squal">${M.quality.map(q => `<div${tip(`${q.pct}% of ${q.what}`)}><span>${q.name}</span><b>${q.pct}%</b><div class="st"><b style="width:${q.pct}%"></b></div><small>${esc(q.what)}</small></div>`).join("")}</div><p class="dim">To tidy: ${s1(M.orphans, "note")} linked to nothing, ${s1(M.broken, "broken link")}, ${s1(M.contradictions, "possible contradiction")}. Ask Claude to “review my memory” to fix them.</p>`)}
      ${card("How you change", "Each square is the share of that month's messages. Read a line from left to right to see an interest grow or fade.", d.months.months.length ? `<div class="sscroll"><table class="smat"><thead><tr><th></th>${d.months.months.map(m => `<th>${month(m)}</th>`).join("")}</tr></thead><tbody>${d.months.rows.map(r => `<tr><th><i style="--c:${look.color(r.topic)}"></i>${esc(look.name(r.topic))}</th>${r.n.map((n, i) => { const p = d.months.totals[i] ? n / d.months.totals[i] : 0; return `<td ${heat(p, 1)}${n ? tip(`${look.name(r.topic)}, ${month(d.months.months[i])}: ${full(n)} of ${full(d.months.totals[i])} messages`) : ""}>${n ? (p < 0.01 ? "<1" : Math.round(p * 100)) + "%" : ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>` : empty("Nothing counted yet."), true)}
      ${card("What Claude learned about you, and what changed", d.history.since ? `Old versions of the notes about you are kept since ${date(d.history.since, { day: "numeric", month: "long", year: "numeric" })}: one a day, never deleted.` : "Old versions are kept from today.", d.changes.length ? `<div class="schg">${d.changes.map(c => `<div><time>${date(c.day)}</time><div><button class="slink" data-open="${esc(c.id)}">${esc(c.id.split("/").pop()!)}</button>${c.added.slice(0, 5).map(l => `<p class="add"><span>added</span>${esc(l)}</p>`).join("")}${c.removed.slice(0, 5).map(l => `<p class="rem"><span>removed</span>${esc(l)}</p>`).join("")}${c.added.length + c.removed.length > 10 ? `<p class="dim">and more</p>` : ""}</div></div>`).join("")}</div>` : `<p class="dim">Nothing has changed since then. Every new or corrected observation will appear here with its date. You can also ask Claude: “how did I change this year?”</p>`, true)}
      </div><p class="sfoot">Counted since ${date(d.since, { day: "numeric", month: "long", year: "numeric" })} in Claude Code on ${esc(d.devices.map(x => x.name.replace(/_/g, " ")).join(", ") || "this computer")}: chats in the normal Claude app are not included. Subjects and kinds of request are guessed from your words, so they can be wrong now and then. Only counts, single words and conversation titles are stored, never your sentences.</p>`;
  }
  const draw = () => { if (!data) return; const y = root.scrollTop; root.innerHTML = html(data); root.scrollTop = y; };
  async function load(fresh = false) {
    const t = ++token; if (!data) root.innerHTML = `<p class="sempty">Counting your conversations… The first time takes a few seconds.</p>`; else if (!fresh) root.classList.add("wait");
    try { const d = await backend.stats!(range); if (t !== token) return; data = d; if (!word && d.words[0]) { try { word = await backend.word!(d.words[0].w); } catch { /* the box stays empty */ } if (t !== token) return; } draw(); } catch (e) { if (t === token) root.innerHTML = `<p class="sempty">The statistics could not be counted: ${esc((e as Error).message)}</p>`; } finally { if (t === token) root.classList.remove("wait"); }
  }
  async function lookUp(w: string) { if (!w.trim()) return; try { word = await backend.word!(w); } catch { word = null; } const box = root.querySelector(".sres"), i = root.querySelector<HTMLInputElement>(".sfind input"); if (box) box.innerHTML = wordCard(); if (i && word) i.value = word.w; box?.closest("section")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  const hide = tipsFor(root, tipEl);
  root.addEventListener("submit", e => { e.preventDefault(); lookUp((e.target as HTMLFormElement).querySelector("input")!.value); });
  root.addEventListener("click", e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-range],[data-metric],[data-open],[data-word],[data-w]"); if (!t) return; hide();
    if (t.dataset.range) { range = +t.dataset.range; root.querySelectorAll<HTMLElement>("[data-range]").forEach(b => b.setAttribute("aria-pressed", String(b === t))); load(); }
    else if (t.dataset.metric) { metric = t.dataset.metric as Metric; draw(); } else if (t.dataset.open) open(t.dataset.open); else if (t.dataset.word) lookUp(t.dataset.word); else lookUp(t.querySelector(".sl")!.textContent!);
  });
  root.addEventListener("keydown", e => { if (e.key === "Enter" && (e.target as HTMLElement).matches("[data-w]")) (e.target as HTMLElement).click(); });
  return { show: () => load(true), redraw: draw, lookUp };
}
