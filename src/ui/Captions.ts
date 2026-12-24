/** One line of what is being said, low in the middle of the picture. */
import { reading, type Line, type Speaker } from '../player/dialogue';

const NAMES: Record<Speaker, string> = { you: 'You', her: 'Her', them: 'Survivor' };
const CSS = `
#cap{position:fixed;left:50%;bottom:9vh;transform:translateX(-50%);z-index:20;max-width:min(86vw,820px);text-align:center;pointer-events:none;opacity:0;transition:opacity .35s;font:400 clamp(15px,1.45vw,21px)/1.45 "Bahnschrift","Segoe UI",system-ui,sans-serif;color:#ece9df;text-shadow:0 1px 2px #000,0 0 10px rgba(0,0,0,.85);letter-spacing:.02em}
#cap.on{opacity:1}
#cap b{font-weight:400;font-size:.66em;letter-spacing:.34em;text-transform:uppercase;color:#a5a398;margin-right:1.1em;vertical-align:.12em}
#cap.her{color:#e9cdc8;font-style:italic}#cap.her b{color:#c4584c;font-style:normal}
`;

export class Captions {
  private readonly el: HTMLDivElement; private readonly who: HTMLElement; private readonly text: HTMLElement;
  private left = 0;

  constructor() {
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    const el = (this.el = document.createElement('div')); el.id = 'cap'; el.setAttribute('aria-live', 'polite');
    this.who = document.createElement('b'); this.text = document.createElement('span'); el.append(this.who, this.text); document.body.appendChild(el);
  }

  say(line: Line): void { this.who.textContent = NAMES[line.who]; this.text.textContent = line.text; this.el.classList.toggle('her', line.who === 'her'); this.left = reading(line.text); }
  /** `visible` false hides it without using up its time (the pause card) */
  update(dt: number, visible: boolean): void {
    if (visible && this.left > 0) this.left -= dt;
    this.el.classList.toggle('on', visible && this.left > 0);
  }
  clear(): void { this.left = 0; this.el.classList.remove('on'); }
}
