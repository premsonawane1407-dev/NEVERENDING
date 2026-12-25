/**
 * The little the story puts on the screen (the directive: no quest markers, no intrusive interface):
 *   - while something is held up: one quiet line of keys under it ("Mouse turn · W S closer · E take · R put back");
 *   - a short line when it matters ("Something is written on the back", "Kept: Unfinished letter");
 *   - the journal (J): the notes the player has made, in the order found, on a dark page; the game keeps running behind it, as RE7's files do not.
 * Plain DOM, styled like the use prompt (ui/InteractPrompt.ts).
 */
const FONT = 'font:500 14px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.03em;color:rgba(235,230,220,0.85);text-shadow:0 1px 3px rgba(0,0,0,0.9);';
const KEY = (k: string): string => `<span style="display:inline-block;min-width:1.4em;padding:1px 5px;margin:0 3px;border:1px solid rgba(235,230,220,0.5);border-radius:3px;font-size:12px;text-align:center">${k}</span>`;

export interface JournalLine { title: string; note: string; back: string | null; taken: boolean }

export class StoryUI {
  private readonly hint: HTMLDivElement; private readonly toast: HTMLDivElement; private readonly book: HTMLDivElement; private readonly vignette: HTMLDivElement;
  private toastT = 0; private hintOn = ''; open = false;
  constructor(parent: HTMLElement = document.body) {
    const base = `position:fixed;left:50%;transform:translateX(-50%);pointer-events:none;${FONT}transition:opacity 200ms ease;opacity:0;z-index:21;text-align:center;`;
    this.hint = document.createElement('div'); this.hint.style.cssText = base + 'bottom:7%;font-size:13px;color:rgba(225,220,210,0.7);'; this.hint.dataset['role'] = 'examine-hint';
    this.toast = document.createElement('div'); this.toast.style.cssText = base + 'bottom:12%;font-style:italic;'; this.toast.dataset['role'] = 'story-note';
    // held up: the edges of the view fall a little darker, so the eye goes to the object (the world is still there and still moving)
    this.vignette = document.createElement('div'); this.vignette.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:19;opacity:0;transition:opacity 300ms ease;background:radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 38%, rgba(0,0,0,0.55) 100%);';
    this.book = document.createElement('div'); this.book.dataset['role'] = 'journal';
    this.book.style.cssText = `position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:min(560px,86vw);max-height:72vh;overflow:auto;padding:26px 30px;background:rgba(14,13,12,0.88);border:1px solid rgba(235,230,220,0.18);border-radius:4px;${FONT}z-index:22;display:none;pointer-events:none;`;
    parent.append(this.vignette, this.hint, this.toast, this.book);
  }
  /** keys to show while holding something (null hides them) */
  holding(on: boolean, use: string, takeable: boolean): void {
    const t = on ? `Mouse${KEY('↻')} turn &nbsp; ${KEY('W')}${KEY('S')} closer &nbsp; ${KEY(use)} ${takeable ? 'keep' : 'put back'} &nbsp; ${KEY('R')} put back` : '';
    if (t !== this.hintOn) { this.hintOn = t; if (t) this.hint.innerHTML = t; this.hint.style.opacity = t ? '1' : '0'; this.vignette.style.opacity = on ? '1' : '0'; }
  }
  say(text: string, seconds = 2.6): void { this.toast.textContent = text; this.toast.style.opacity = '1'; this.toastT = seconds; }
  frame(dt: number): void { if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toast.style.opacity = '0'; } }
  /** open or close the journal with what has been found */
  journal(open: boolean, lines: readonly JournalLine[], found: number, total: number): void {
    this.open = open; if (!open) { this.book.style.display = 'none'; return; }
    const esc = (s: string): string => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
    this.book.innerHTML = `<div style="font-size:12px;letter-spacing:0.18em;opacity:0.6;margin-bottom:14px">JOURNAL &middot; ${found} OF ${total} FOUND HERE &middot; ${KEY('J')} CLOSE</div>`
      + (lines.length ? lines.map((l) => `<div style="margin:0 0 14px"><div style="font-weight:600;margin-bottom:3px">${esc(l.title)}${l.taken ? ' <span style="opacity:0.5;font-weight:400">(kept)</span>' : ''}</div><div style="opacity:0.85">${esc(l.note)}</div>${l.back ? `<div style="opacity:0.7;font-style:italic;margin-top:3px">${esc(l.back)}</div>` : ''}</div>`).join('')
        : '<div style="opacity:0.7">Nothing yet. Things people leave behind say more than they meant to.</div>');
    this.book.style.display = 'block';
  }
}
