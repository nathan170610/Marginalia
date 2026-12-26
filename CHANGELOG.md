# Changelog
Semantic versioning. Dates are YYYY-MM-DD.

## 0.6.0 — 2026-12-26 (prerelease)

- Mirror view: how you use AI, read from the diary. Kind of message, subjects, rhythm, language, length, dictation, changes of mind, sessions, projects started and finished. Counted locally.
- Replay: a slider and a play button take the Mirror back to the first day; planets, numbers, insights and portrait follow.
- Facts that disagree become insights: `mirror_tensions` finds them, Claude explains them by context in `Core/Insights`, and the user is never asked. In the sky, a trembling line settles into a golden star.
- Portrait: `mirror_portrait_data` and `mirror_save_portrait`, one dated section per run in `Core/Portrait`, compared with the last one.
- `mirror_label_batch` and `mirror_save_labels`: Claude sorts each message once, in small batches. Only ids and labels are kept, in `.orrery/mirror-cache.json`.
- `demo/`: Alex, an invented person, to try the app without anyone's real notes (`node demo/serve.mjs`).

## 0.5.0 — unreleased

- Stats view: conversations by subject, kinds of request, activity, words, memory quality and change over time, compared with the period before. Counted locally in `.stats/`, zero tokens. The brief is in `docs/STATS_PROMPT.md`.
- Old versions of Core, Values and Goals notes are kept once a day in `.history/`; `how_i_changed` tells Claude what changed.
- Families: small notes turn around the big note they belong to (`parent:` in the frontmatter overrides it).
- Small planets and tiny cells are clickable: motion slows under the mouse, and a tiny cell opens its exact line.
- Neurons view: every note is a real branching cell. Main branches are its sections, tiny cells at the tips are its lines, and links are fibres that thin out and split around the next note. Zoom up to 12x; section names appear on the branches.
- Planet types: a note's subject (school, games, apps, machines...) decides its colour and one of eight surfaces. Click a type to see only those. `topic:` in the frontmatter overrides it.
- 3D: a WebGL2 sky (nebula, sun, planets lit from the sun, rings, a black hole for the most linked note, bloom). Falls back to the 2D drawing; X switches.
- Neurons view: the vault as a slowly turning brain whose notes fire along their links.
- Simpler menus: look settings in one place, a guide behind `?`, every view fits phones.
- Memory: brief about 3x smaller, `recall` ranks single lines and prefers newer decisions, French and English word matching, plain-string facts in `remember`.
- `Core/How I Work`: how the user talks, what they expect, what makes work go better (`remember` with `me`, `orrery learn`).
- `orrery journal`: optional Claude Code hook that keeps the user's own messages for zero tokens, secrets hidden (also keys inside pasted commands and bare UUID keys).
- `serve` only answers to localhost and Tailscale names, and accepts writes over HTTPS.

## 0.4.0 — 2026-11-19
- Look: procedural sun-lit planet textures, rings on hub notes, nebula noise, new themes `solar` and `midnight ink`, theme cross-fade.
- 3D: right/Shift-drag tilt and spin, double-click reset, depth of field (D), fly-to camera, follow mode (F).
- Views (V): orbit, constellation, timeline, list.
- Reader: text size, serif, panel width (W), focus dimming, table of contents, reading time, link hover previews, richer markdown.
- Ctrl+K command palette, new note (N), pins, random note (R), tour (P), zen (Z), PNG export, back/forward, tier and last-7-days filters, memory health in Settings.

## 0.3.0 — 2026-11-19
- Memory hygiene: `review_memory` / `orrery review` flag contradictions; `orrery consolidate` files Inbox items into notes.
- Topic-focused brief (`get_brief topic=`); notes rise or sink by usage; parse cache for big vaults.
- `orrery import-obsidian`. Security policy, contributing guide and issue templates.

## 0.2.0 — 2026-11-19
- Desktop app: vault picker, live file watching, tray, quick-capture hotkey, Settings with one-click Claude setup, CSP, auto-update, Linux installers.
- Token-lean MCP: `recall`, `explore`, `edit_note`, batched `remember`, plain-text output, server instructions.
- Visuals: themes, reduced motion, clusters, depth, comet trails, time-lapse, minimap, keyboard navigation, editor with `[[` autocomplete; 2k notes at ≥ 50 fps.

## 0.1.0
- Vault, orbit view, search, brief, MCP server, Claude export import, `setup-claude`.
