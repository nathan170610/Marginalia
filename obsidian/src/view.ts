import { ItemView, WorkspaceLeaf } from "obsidian";
import type OrrerySky from "./main";
// Built by scripts/build-obsidian.mjs: the renderer's markup, styles and bundled script as strings.
import { html, css, js } from "sky-assets";

export const VIEW = "orrery-sky";
export type Action = "orbit" | "constellation" | "timeline" | "list" | "palette" | "capture" | "newNote" | "random" | "tour" | "zen" | "health";

/** Hosts the Orrery renderer in an iframe, so its styles and keyboard shortcuts never leak into Obsidian. */
export class SkyView extends ItemView {
  navigation = false; icon = "orbit";
  private frame: HTMLIFrameElement | null = null;
  private queue: Action[] = []; private wanted: string | null = null;
  private onChange = () => {}; private onSelect: ((id: string) => void) | null = null; private onTheme = (_: string) => {};
  constructor(leaf: WorkspaceLeaf, private plugin: OrrerySky) { super(leaf); }
  getViewType() { return VIEW; }
  getDisplayText() { return "Orrery"; }

  async onOpen() {
    this.contentEl.empty(); this.contentEl.addClass("orrery-host");
    const f = this.frame = document.createElement("iframe"); f.className = "orrery-frame"; f.title = "Orrery";
    // moving a tab reloads its iframe, so the sky boots on every load
    f.addEventListener("load", () => this.boot(f)); f.srcdoc = html; this.contentEl.appendChild(f);
  }
  async onClose() { this.frame = null; this.onChange = () => {}; this.onSelect = null; this.onTheme = () => {}; }

  private boot(f: HTMLIFrameElement) {
    const win = f.contentWindow as any, doc = f.contentDocument; if (!doc?.getElementById("sky") || win.orrery) return;
    const p = this.plugin; this.onSelect = null;
    win.orrery = p.backend.api({
      theme: p.settings.theme, themeChanged: k => { p.setTheme(k, this); },
      openExternal: id => { p.openNote(id); },
      hotkey: e => this.forward(e),
      onChange: cb => { this.onChange = cb; }, onTheme: cb => { this.onTheme = cb; },
      onSelect: cb => { this.onSelect = cb; },
    });
    const style = doc.createElement("style"); style.textContent = css; doc.head.appendChild(style);
    const s = doc.createElement("script"); s.textContent = js; doc.body.appendChild(s);
    for (const a of this.queue.splice(0)) this.act(a);
    if (this.wanted) { const id = this.wanted; this.wanted = null; this.select(id); }
  }
  /** Obsidian listens on its own document; repeat the shortcut there. */
  private forward(e: KeyboardEvent) {
    const c = new KeyboardEvent("keydown", { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey, bubbles: true, cancelable: true });
    this.contentEl.dispatchEvent(c); if (c.defaultPrevented) e.preventDefault();
  }
  act(a: Action) {
    const run = (this.frame?.contentWindow as any)?.__orrery?.act; if (!run) { this.queue.push(a); return; }
    this.frame!.contentWindow!.focus(); run(a);
  }
  changed() { this.onChange(); }
  select(id: string) { if (this.onSelect) this.onSelect(id); else this.wanted = id; }
  theme(k: string) { this.onTheme(k); }
}
