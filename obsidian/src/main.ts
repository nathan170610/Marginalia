import { App, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile, debounce } from "obsidian";
import { VaultBackend, idOf } from "./backend";
import { Action, SkyView, VIEW } from "./view";

const THEMES: Record<string, string> = { space: "Deep space", aurora: "Aurora", solar: "Solar", ink: "Midnight ink", paper: "Paper" };
interface Settings { theme: string; skin: boolean; startup: boolean; follow: boolean }
const DEFAULTS: Settings = { theme: "space", skin: true, startup: true, follow: true };

const ACTIONS: [Action, string][] = [
  ["orbit", "Orbit view"], ["constellation", "Constellation view"], ["timeline", "Timeline view"], ["list", "List view"],
  ["palette", "Command palette of the sky"], ["newNote", "New note in the sky"], ["random", "Random note"], ["tour", "Take a tour"], ["zen", "Zen mode"], ["health", "Memory health"],
];

export default class OrrerySky extends Plugin {
  settings: Settings = { ...DEFAULTS }; backend!: VaultBackend;

  async onload() {
    this.settings = { ...DEFAULTS, ...(await this.loadData()) }; if (!THEMES[this.settings.theme]) this.settings.theme = "space";
    this.backend = new VaultBackend(this.app);
    this.registerView(VIEW, leaf => new SkyView(leaf, this));
    this.addRibbonIcon("orbit", "Open the sky", () => { this.openSky(); });
    this.addRibbonIcon("sparkles", "Capture a memory", () => new CaptureModal(this).open());
    this.addCommand({ id: "open", name: "Open the sky", callback: () => { this.openSky(); } });
    this.addCommand({ id: "capture", name: "Capture a memory", callback: () => new CaptureModal(this).open() });
    this.addCommand({ id: "next-theme", name: "Next theme", callback: () => { const k = Object.keys(THEMES); this.setTheme(k[(k.indexOf(this.settings.theme) + 1) % k.length]); } });
    this.addCommand({ id: "show-active", name: "Show the current note in the sky", checkCallback: checking => {
      const f = this.app.workspace.getActiveFile(); if (f?.extension !== "md") return false;
      if (!checking) this.openSky().then(v => v?.select(idOf(f))); return true;
    } });
    for (const [a, name] of ACTIONS) this.addCommand({ id: a, name, callback: () => { this.openSky().then(v => v?.act(a)); } });
    this.addSettingTab(new SkySettings(this.app, this));

    const changed = debounce(() => { for (const v of this.skies()) v.changed(); }, 400, true);
    const touch = (f: unknown) => { if (f instanceof TFile && f.extension !== "md") return; this.backend.invalidate(); changed(); };
    this.app.workspace.onLayoutReady(() => {
      const { vault, workspace: ws } = this.app;
      this.registerEvent(vault.on("create", touch)); this.registerEvent(vault.on("modify", touch)); this.registerEvent(vault.on("delete", touch)); this.registerEvent(vault.on("rename", touch));
      this.registerEvent(ws.on("file-open", f => { if (this.settings.follow && f?.extension === "md") for (const v of this.skies()) v.select(idOf(f)); }));
      if (this.settings.startup && !ws.getLeavesOfType(VIEW).length) this.openSky();
    });
    this.applySkin();
  }
  onunload() { document.body.classList.remove("orrery-skin"); delete document.body.dataset.orrery; }

  /** Loaded skies only: Obsidian defers background tabs, and those have no SkyView yet. */
  private skies() { return this.app.workspace.getLeavesOfType(VIEW).map(l => l.view).filter((v): v is SkyView => v instanceof SkyView); }
  async openSky(): Promise<SkyView | null> {
    const ws = this.app.workspace; let leaf = ws.getLeavesOfType(VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf("tab"); await leaf.setViewState({ type: VIEW, active: true }); }
    await ws.revealLeaf(leaf); return leaf.view instanceof SkyView ? leaf.view : null;
  }
  async openNote(id: string) {
    const f = this.backend.file(id); if (!f) { new Notice("That note no longer exists"); return; }
    const ws = this.app.workspace, open = ws.getLeavesOfType("markdown").find(l => (l.view as MarkdownView).file?.path === f.path);
    if (open) await ws.revealLeaf(open); else await ws.getLeaf("tab").openFile(f);
  }
  async setTheme(k: string, from?: SkyView) {
    if (!THEMES[k] || k === this.settings.theme) return;
    this.settings.theme = k; this.applySkin(); for (const v of this.skies()) if (v !== from) v.theme(k);
    await this.saveData(this.settings);
  }
  async save() { this.applySkin(); await this.saveData(this.settings); }
  /** Colours all of Obsidian (sidebars, tabs, editor) like the sky; styles.css does the work. */
  applySkin() { document.body.classList.toggle("orrery-skin", this.settings.skin); document.body.dataset.orrery = this.settings.theme; }
}

class CaptureModal extends Modal {
  constructor(private plugin: OrrerySky) { super(plugin.app); }
  onOpen() {
    this.titleEl.setText("Capture a memory"); this.modalEl.addClass("orrery-capture");
    const input = this.contentEl.createEl("textarea", { attr: { rows: "3", placeholder: "Goes to today's Inbox. Link notes with [[Note]]. Enter to save." } });
    const save = async () => {
      const t = input.value.trim(); if (!t) return;
      try { await this.plugin.backend.remember(t); this.close(); new Notice("Saved to today's Inbox"); } catch (e) { new Notice("Not saved: " + (e as Error).message); }
    };
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); } });
    new Setting(this.contentEl).addButton(b => b.setButtonText("Save").setCta().onClick(save)); input.focus();
  }
  onClose() { this.contentEl.empty(); }
}

class SkySettings extends PluginSettingTab {
  constructor(app: App, private plugin: OrrerySky) { super(app, plugin); }
  display() {
    const { containerEl: el, plugin: p } = this, s = p.settings; el.empty();
    new Setting(el).setName("Theme").setDesc("Colours of the sky. Same as pressing T in it.").addDropdown(d => d.addOptions(THEMES).setValue(s.theme).onChange(k => { p.setTheme(k); }));
    const toggle = (name: string, desc: string, k: "skin" | "startup" | "follow") =>
      new Setting(el).setName(name).setDesc(desc).addToggle(t => t.setValue(s[k]).onChange(async v => { s[k] = v; await p.save(); }));
    toggle("Colour all of Obsidian", "Sidebars, tabs and the editor use the same theme as the sky.", "skin");
    toggle("Open the sky at startup", "Show it when Obsidian starts.", "startup");
    toggle("Follow the open note", "When you open a note in Obsidian, the sky flies to it.", "follow");
    new Setting(el).setName("Textures, motion, depth of field, text size").setDesc("Press Ctrl+K in the sky, or ? to see every key.").addButton(b => b.setButtonText("Open the sky").onClick(() => { p.openSky(); }));
  }
}
