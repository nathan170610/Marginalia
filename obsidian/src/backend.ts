// The renderer's Backend, on top of Obsidian's vault API: works the same on Windows, Linux, iPhone and Android.
import { App, TFile, normalizePath } from "obsidian";
import type { Backend } from "../../src/renderer/api";
import { buildGraph, parseFrontmatter, type ParsedFile } from "../../src/core/vault";
import { graphView, noteView, healthView, cleanId } from "../../src/core/graphview";
import { search } from "../../src/core/search";
import type { Graph } from "../../src/core/types";

export const idOf = (f: TFile) => f.path.replace(/\.md$/i, "");

export class VaultBackend {
  private cache = new Map<string, { k: string; p: ParsedFile }>();
  private graph: Promise<Graph> | null = null;
  constructor(private app: App) {}

  /** Call when a file changed; the next read rebuilds from the parse cache. */
  invalidate() { this.graph = null; }
  load(): Promise<Graph> {
    if (this.graph) return this.graph;
    const g = this.build(); this.graph = g;
    g.catch(() => { if (this.graph === g) this.graph = null; }); return g;
  }

  private async build(): Promise<Graph> {
    const files = this.app.vault.getMarkdownFiles(); const live = new Set<string>();
    const parsed = await Promise.all(files.map(async f => {
      const id = idOf(f), k = `${f.stat.mtime}:${f.stat.size}`; live.add(id);
      const hit = this.cache.get(id); if (hit?.k === k) return hit.p;
      const p: ParsedFile = { id, mtime: f.stat.mtime, ...parseFrontmatter(await this.app.vault.cachedRead(f)) };
      this.cache.set(id, { k, p }); return p;
    }));
    for (const id of [...this.cache.keys()]) if (!live.has(id)) this.cache.delete(id);
    parsed.sort((a, b) => a.id.localeCompare(b.id));
    return buildGraph(parsed, await this.usage());
  }
  /** Written by the Orrery MCP server when Claude reads a note; decides which notes are promoted. */
  private async usage() { try { return JSON.parse(await this.app.vault.adapter.read(".orrery/usage.json")); } catch { return {}; } }

  file(id: string): TFile | null { const f = this.app.vault.getAbstractFileByPath(id + ".md"); return f instanceof TFile ? f : null; }
  private async folder(id: string) {
    let p = "";
    for (const x of id.split("/").slice(0, -1)) { p = p ? `${p}/${x}` : x; if (!this.app.vault.getAbstractFileByPath(p)) await this.app.vault.createFolder(p); }
  }

  async write(id: string, body: string) {
    const f = this.file(id); if (!f) throw new Error("note does not exist");
    await this.app.vault.process(f, raw => (/^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw)?.[0] ?? "") + body); // keep the frontmatter
    this.invalidate(); return { id };
  }
  async create(name: string, body = "") {
    const id = normalizePath(cleanId(name));
    if (await this.app.vault.adapter.exists(id + ".md")) throw new Error("a note with that name already exists");
    await this.folder(id); await this.app.vault.create(id + ".md", body || `# ${id.split("/").pop()}\n\n`);
    this.invalidate(); return { id };
  }
  /** One line in today's Inbox note, in the same format as the MCP server's `remember` (UTC day and time). */
  async remember(text: string) {
    const iso = new Date().toISOString(), day = iso.slice(0, 10), id = `Inbox/${day}`;
    const line = `- ${iso.slice(11, 16)} ${text.trim().replace(/\s*\n\s*/g, " ")}\n`; const f = this.file(id);
    if (f) await this.app.vault.process(f, raw => raw + (raw && !raw.endsWith("\n") ? "\n" : "") + line);
    else { await this.folder(id); await this.app.vault.create(id + ".md", `---\nsummary: Memories captured on ${day}\n---\n# ${day}\n\n${line}`); }
    this.invalidate(); return { id };
  }

  /** What the sky needs. `extra` adds the parts that depend on the view that hosts it. */
  api(extra: Partial<Backend>): Backend {
    return {
      embedded: true,
      graph: async () => graphView(await this.load()), note: async id => noteView(await this.load(), id), health: async () => healthView(await this.load()),
      search: async q => search(await this.load(), q), write: (id, b) => this.write(id, b), create: (id, b) => this.create(id, b), remember: t => this.remember(t),
      settings: async () => ({ vault: this.app.vault.getName(), snippet: "", claudeConfig: "" }), ...extra,
    };
  }
}
