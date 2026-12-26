# Prompt: the Stats tab of Orrery

The full brief the Stats tab is built from. Paste it into Claude Code, in this repository, to rebuild or extend the tab.

---

You are adding a **Stats** tab to Orrery, my personal memory app (Electron + TypeScript, no UI framework, notes stored as markdown files). The tab analyses everything that goes into the other tabs and everything I ask Claude, and shows me how I work, what I care about, and how that changes. I am a student, not a data analyst: every chart must be understood in five seconds.

## What I want to be able to answer

1. How many times did I talk to Claude about each subject this month (maths, apps, games, school...), and is that more or less than before?
2. What do I ask for: building something, fixing something, explaining, searching?
3. Did I use Claude or fill my memory faster than last month? By how much?
4. When do I work: which days, which hours?
5. Which words do I use the most? Which appear in every subject? Which are new, and which am I dropping?
6. For any word I type: how often I said it, when, about what, and in which notes it is.
7. What is in my memory: how much, of what type, of what quality, growing how fast?
8. How have I changed over the year: my subjects month by month, and what was added to or removed from the notes about me?

## Data

- **Conversations**: the Claude Code files in `~/.claude/projects/**/*.jsonl` on each computer. Count only messages I typed. Leave out automatic messages, tool results, summaries, sub-agents and pasted text.
- **Notes**: the vault. A "fact" is one bullet. Its date is the one written in the line, or the day of the daily note it is in.
- **Old versions**: once a day, keep a copy of each changed note in Core, Values and Goals, in `.history/`. Never delete a copy.

Rules for the data:

- Claude Code deletes old conversations. Store the counts in `.stats/<computer>.json` so they survive, and sync them with the vault so the phone shows all computers.
- Read only the new end of each file. Opening the tab must feel instant after the first time.
- Never store the text of a conversation in the statistics, only counts. Hide passwords and keys before counting words.
- A message that appears in two files (a copied or continued conversation) counts once.
- Zero tokens: nothing is sent to an AI.

## Honesty

- Compare with the previous period only when the data covers all of it. Otherwise say since when it has been counting.
- Never estimate a missing number or fill a gap. An empty day is zero, an unknown day is not shown.
- Subjects and kinds of request are guessed from words. Say so on the page.
- "Tokens written" means what Claude wrote. Do not turn it into money.

## Layout, top to bottom

One row of periods (7 days, 30 days, 12 months, everything) that changes the whole page. Then:

1. **In short**: three to five plain sentences with the biggest changes.
2. **Six numbers**: conversations, messages, words I typed, active days, tokens Claude wrote, facts saved. Each with its change.
3. **Subjects**: ranked bars, with a mark for the previous period.
4. **Over time**: columns, one measure at a time (messages, my words, tokens, facts).
5. **When**: a grid of weekdays and hours.
6. **What I ask for**, and **the biggest conversations**.
7. **Words**: the most used, rising, fading, a grid of words by subject, and a search box for one word.
8. **My memory**: what it holds, its quality in four percentages, what needs fixing, its growth.
9. **How I change**: subjects month by month, then what was added and removed in the notes about me.

Under every title, one short sentence says what the chart shows and how to read it.

## Drawing

- One colour for the data, grey for "before". A subject keeps its planet colour, only as a dot next to its name.
- Thin bars with rounded ends, almost invisible grid lines, numbers in the text colour. Never two scales on one chart, never a pie.
- Pointing at any bar or square shows its exact value. Every chart also opens as a table.
- It must work in all five themes, on a phone, and with the keyboard.

## Done means

- Tests cover: what counts as my message, counting twice, reading only new lines, the comparison rule, words, versions.
- The numbers were checked against an independent count of the same files.
- The page was opened on a computer and on a phone size, in a dark and a light theme, and looked at.
- Opening the tab a second time takes less than a second.
