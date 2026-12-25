/**
 * The one piece of interface for using things: a small key and verb low in the middle of the screen while something is in reach and faced
 * ("F  Open"), and a short note when it answers ("Locked"). No markers, no outlines (the directive: no quest markers or intrusive UI).
 */
export class InteractPrompt {
  private readonly el: HTMLDivElement; private readonly note: HTMLDivElement; private shown = ''; private noteT = 0;
  constructor(parent: HTMLElement = document.body) {
    const style = 'position:fixed;left:50%;transform:translateX(-50%);pointer-events:none;font:500 14px/1.2 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.04em;color:rgba(235,230,220,0.82);text-shadow:0 1px 3px rgba(0,0,0,0.9);transition:opacity 160ms ease;opacity:0;z-index:20;';
    this.el = document.createElement('div'); this.el.style.cssText = style + 'bottom:17%;'; this.el.dataset['role'] = 'interact';
    this.note = document.createElement('div'); this.note.style.cssText = style + 'bottom:21%;font-style:italic;color:rgba(220,215,205,0.78);'; this.note.dataset['role'] = 'interact-note';
    parent.append(this.el, this.note);
  }
  /** what to show this frame: the key and the verb, or null for nothing */
  set(key: string | null, verb: string | null): void {
    const t = key && verb ? `${key}\u2002${verb}` : '';
    if (t !== this.shown) { this.shown = t; if (t) { this.el.innerHTML = `<span style="display:inline-block;min-width:1.4em;padding:1px 5px;margin-right:2px;border:1px solid rgba(235,230,220,0.5);border-radius:3px;font-size:12px;text-align:center">${key}</span> ${verb}`; } this.el.style.opacity = t ? '1' : '0'; }
  }
  say(text: string): void { this.note.textContent = text; this.note.style.opacity = '1'; this.noteT = 1.6; }
  frame(dt: number): void { if (this.noteT > 0) { this.noteT -= dt; if (this.noteT <= 0) this.note.style.opacity = '0'; } }
  hide(): void { this.set(null, null); this.note.style.opacity = '0'; this.noteT = 0; }
}
