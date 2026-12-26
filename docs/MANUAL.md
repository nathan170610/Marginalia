# Orrery manual

The details behind the [README](../README.md).

**Your mind as a living solar system, and a memory Claude can actually use.**

Orrery is a local-first, Obsidian-compatible markdown vault with a glowing orbit view and a tiny
MCP server. The centre is *you* (identity, values, vision). Projects, people and goals orbit as
planets, supporting notes as moons, loose thoughts as an asteroid belt. Links between notes are
glowing arcs with light pulsing along them. When Claude learns something durable, it writes it
back, and a new star ignites.

![Orrery](overview.png)

## Why it's cheap on tokens
Claude never reads your whole vault. It calls `get_brief` and gets a **token-budgeted digest** (default ≈1,800 tokens):

| Orbit | What the AI sees |
|---|---|
| core (identity, values, vision) | full text, capped |
| planets (projects, people, goals) | one-line summary + neighbours |
| moons | titles only |
| asteroids | a count; reachable via `search` |

Then `search` (snippets only) and `read_note` (one note + links/backlinks) fetch detail on demand.
`remember` appends new facts, wikilinked into the graph. A 10,000-note vault costs the same ~1.8k tokens to start a conversation.

## Quick start
Requires Node 20+.
```bash
git clone <this repo> && cd orrery
npm install --legacy-peer-deps      # works around an npm peer-dependency bug
npm run build
node dist/cli.cjs init              # creates ~/Orrery from the starter template
node dist/cli.cjs serve             # open http://localhost:4747
```
Desktop app: `npm run app` (launch verified under Xvfb: first-run vault creation, IPC, graph render). Installers: `npm run dist` (Windows .exe, macOS .dmg, Linux AppImage/.deb); tagging `v*` builds all three via GitHub Actions. Installer packaging itself is untested.

Use another vault (even an existing Obsidian vault): `ORRERY_VAULT=/path/to/vault` or `--vault`.

## Connect Claude (MCP)
**Desktop app:** ⚙ Settings → **Connect automatically**, then restart Claude Desktop. No Node install is needed.

**From source:**
```bash
node dist/cli.cjs mcp-config        # prints the JSON snippet
```
Or let Orrery do it: `node dist/cli.cjs setup-claude` shows the change, `--yes` writes it into Claude Desktop's config (other servers kept, old file backed up). For Claude Code: `claude mcp add orrery -- node /abs/path/dist/mcp.cjs` with `ORRERY_VAULT` set.
Tools, cheapest first:
- `get_brief`: once per conversation.
- `recall`: one-call answer within a token budget.
- `search`
- `read_note`: can read just one `section=`.
- `explore`: neighbours, plus unlinked notes that share neighbours, so Claude can connect the dots.
- `remember`: batched, skips duplicates.
- `edit_note`: append, or replace one passage.
- `link_notes`
- `update_note`
- `mirror_label_batch`, `mirror_save_labels`: Claude sorts your diary messages by type and topic, once each.
- `mirror_tensions`, `mirror_save_insight`: facts that disagree, explained by context.
- `mirror_portrait_data`, `mirror_save_portrait`: the dated portrait.

The server also tells Claude how to use them sparingly. A typical lookup costs about half the tokens of search plus read.

### Bring in your Obsidian vault
Either open it directly (desktop app → first run → **Open existing folder**), or copy it into your Orrery vault:
```bash
node dist/cli.cjs import-obsidian ~/path/to/ObsidianVault --dry-run   # preview
node dist/cli.cjs import-obsidian ~/path/to/ObsidianVault             # copies notes and attachments; never overwrites
```

### Keep memory tidy
`orrery review` lists contradictions (e.g. two different cities you "live in") and Inbox items ready to file. `orrery consolidate --yes` files them. Claude can do the same with `review_memory`. For facts about you that disagree, `mirror_tensions` lets it explain them by context instead of asking.

### Import your past Claude conversations
Export your data from Claude (Settings → Privacy → Export data), then:
```bash
node dist/cli.cjs import-claude ~/Downloads/claude-export.zip --dry-run   # preview
node dist/cli.cjs import-claude ~/Downloads/claude-export.zip             # write
```
Each conversation with durable first-person facts ("I live in…", "I decided…", "My best friend…") becomes a small note in `Conversations/` with those facts, provenance (`source_id`), and links to notes it mentions. Requests, questions and Claude's own replies are ignored; facts already in your vault are dropped; re-running only adds new conversations. Extraction is rule-based (no API key, nothing leaves your machine), so expect to prune a little. Use `--all` to also keep conversations with no facts as asteroids.

To make Claude use it every time, add this to your Claude custom instructions / project instructions / `CLAUDE.md`:
> At the start of every conversation call `orrery.get_brief`. Use `search` before asking me things you may already know. When I share a durable fact, decision or preference, call `remember` with a one-line note and `[[wikilinks]]` to related notes. Never dump transcripts.

## Vault format
Plain `.md` files. Optional frontmatter: `summary:` (one-liner used in the brief), `orbit: core|planet|moon|asteroid`, `tags: [a, b]`.
Without `orbit:`, folders decide (`Core/` → core; `Values/ Projects/ People/ Goals/` → planet); everything else is placed by link count. `[[wikilinks]]` become edges.

## Controls
- **Mouse:** click a body to open it, hover to light up its connections, scroll to zoom, and drag to pan and tilt. Click or drag the minimap to jump.
- **Keyboard:** `/` search, `Tab` next note, arrow keys go to the nearest note in that direction, `+`/`-` zoom, `0` reset, `?` shows all keys.
- **Themes:** `T` cycles deep space, aurora and paper. `M` toggles reduced motion, which follows your OS setting by default.
- **Time-lapse:** `L` or ▶ replays your vault growing. Notes edited in the last 3 days leave comet trails.
- **Editing:** **Edit** in a note panel opens the editor. Typing `[[` suggests notes to link, and `Ctrl+S` saves to the markdown file.
- **Capture:** the capture box adds to today's Inbox.

## Status & roadmap
Phases 0-5 are working; see SECURITY.md, CONTRIBUTING.md, CHANGELOG.md (desktop installers for Linux verified; Windows/macOS built by CI) (2,000 notes run at ≥50 fps) (see [BUILD_PROMPT.md](BUILD_PROMPT.md) for the phased plan and ready-to-paste prompts). Not yet done: LLM-quality fact distillation (import is rule-based), packaged-installer testing, embeddings.

> This repo was previously a placeholder for an Android reading app ("Marginalia"); it now hosts Orrery.

## Privacy
Your notes are files on your machine. No accounts, no telemetry. The server binds to `127.0.0.1`. The installed app contacts GitHub to look for updates. What Claude reads through the MCP tools goes to Claude, like anything you write to it.

MIT licensed.
