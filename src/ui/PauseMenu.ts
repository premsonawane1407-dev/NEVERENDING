import type { AccessibilitySettings, CameraSettings, MotionSettings } from '../core/Settings';
import type { SoundName } from '../audio/synth';

/**
 * Pause overlay + camera-comfort controls (vanilla DOM, no framework). Shown whenever pointer lock is lost (Esc / alt-tab); "Resume" needs a click, which is the
 * user gesture the browser requires to re-lock the mouse.
 *
 * Look: the main menu's (src/menu/MenuUI.ts): the same type (Bahnschrift, the serif title), the same dull red accent (#a8433a), the item that slides right with a
 * red line drawing in, hairline section rules, thin sliders, switches and segmented choices. The street stays visible behind a soft dark scrim (the same single
 * exception to DECISIONS Q16 "no gradients" as the main menu's). Left: what you are doing (Resume, and Back to main menu in a game started from the menu or Back to the lab otherwise) and the keys. Right: the settings.
 * Every control keeps its id (`pm-*`) and its behaviour from before, so the tools that drive the card (tools/city/timeofday-e2e, perf/play-e2e, menu/handover-e2e) still work.
 *
 * Sound: `sound` is a hook; the play mode points it at the menu's UI sound set (the same hover tick, select, toggles and slider notches as the main menu) once the
 * sound has started. With no sound engine (the plain lab) it does nothing.
 */
const ACCENT = '#a8433a';
const CSS = `
#pause{position:fixed;inset:0;display:none;z-index:50;color:#cfcfc6;font:400 15px/1.4 "Bahnschrift","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased;opacity:0;transition:opacity .32s ease;overflow:auto}
#pause.pm-in{opacity:1}
#pause .pm-scrim{position:fixed;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(90deg,rgba(2,2,2,.94) 0%,rgba(2,2,2,.86) 36%,rgba(2,2,2,.74) 100%)}
#pause .pm-wrap{min-height:100%;display:flex;align-items:center;gap:clamp(28px,5vw,96px);padding:5vh clamp(28px,6vw,130px)}
#pause .pm-col{flex:0 0 min(40vw,480px);min-width:0;display:flex;flex-direction:column}
#pause .pm-side{flex:1 1 0;min-width:0;max-width:640px;max-height:90vh;overflow:auto;padding:0 18px 0 0;scrollbar-width:thin;scrollbar-color:#4a4a44 transparent}
#pause .pm-eyebrow{font-size:clamp(9.5px,.78vw,12px);letter-spacing:.46em;text-transform:uppercase;color:#85857c}
#pause h1{margin:2.4vh 0 0;font:400 clamp(24px,2.7vw,46px)/1.08 "Iowan Old Style","Palatino Linotype","Book Antiqua",Georgia,serif;letter-spacing:.13em;text-transform:uppercase;color:#ece8dc;overflow-wrap:anywhere}
#pause .pm-sub{margin:2vh 0 0;font-size:clamp(10px,.84vw,13px);letter-spacing:.2em;text-transform:uppercase;color:#85857c;line-height:1.7}
#pause .notice{display:none;margin:2.4vh 0 0;padding:.9em 1.2em;border-left:2px solid ${ACCENT};background:rgba(168,67,58,.09);color:#d8c8c2;font-size:clamp(11px,.9vw,14px);letter-spacing:.06em;line-height:1.55}
#pause .pm-list{margin:5vh 0 0;display:flex;flex-direction:column;gap:clamp(2px,.8vh,10px)}
#pause .pm-item{position:relative;width:max-content;max-width:100%;padding:.6em 0;border:0;background:none;text-align:left;font:inherit;font-size:clamp(13px,1.2vw,19px);letter-spacing:.38em;text-transform:uppercase;color:#b1b0a6;cursor:pointer;outline:none}
#pause .pm-item .t{display:inline-block;transition:transform .5s cubic-bezier(.2,.7,.2,1),color .35s}
#pause .pm-item::before{content:"";position:absolute;left:0;top:50%;width:0;height:1px;background:${ACCENT};transition:width .5s cubic-bezier(.2,.7,.2,1)}
#pause .pm-item:hover .t,#pause .pm-item:focus-visible .t{transform:translateX(36px);color:#f3f0e6}
#pause .pm-item:hover::before,#pause .pm-item:focus-visible::before{width:22px}
#pause .pm-sec{margin:3.6vh 0 .8vh;padding-top:1.7vh;border-top:1px solid rgba(255,255,255,.075);font-size:clamp(9.5px,.75vw,11px);letter-spacing:.44em;text-transform:uppercase;color:#6d6d65}
#pause .pm-side .pm-sec:first-child{margin-top:0;border-top:0;padding-top:0}
#pause .keys{display:grid;grid-template-columns:auto 1fr;gap:.55em 2.2em;font-size:clamp(10.5px,.84vw,13px);letter-spacing:.2em;text-transform:uppercase;color:#85857c}
#pause .keys b{font-weight:400;color:#cfcdc2;letter-spacing:.28em}
#pause .pm-note{margin:.3em 0 1em;font-size:clamp(10.5px,.84vw,13px);line-height:1.6;letter-spacing:.05em;color:#7d7d74}
#pause .row{display:grid;grid-template-columns:minmax(120px,1fr) minmax(110px,230px) 3.4em;gap:14px;align-items:center;min-height:2.3em;font-size:clamp(11px,.92vw,14px);letter-spacing:.24em;text-transform:uppercase;color:#b1b0a6}
#pause .row .val{text-align:right;color:#85857c;font-variant-numeric:tabular-nums;letter-spacing:.1em}
#pause .row.wide{grid-template-columns:minmax(120px,1fr) auto;padding:.2em 0}
#pause .row small{display:block;margin-top:.35em;font-size:.78em;letter-spacing:.14em;text-transform:none;color:#6d6d65}
#pause input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:22px;margin:0;background:transparent;cursor:pointer;--p:50%}
#pause input[type=range]:focus{outline:none}
#pause input[type=range]::-webkit-slider-runnable-track{height:1px;background:linear-gradient(90deg,#a9a79c var(--p),#4a4a44 var(--p))}
#pause input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:9px;height:9px;margin-top:-4px;border:0;border-radius:50%;background:#cfcfc6;transition:transform .25s,background .25s}
#pause input[type=range]:hover::-webkit-slider-thumb,#pause input[type=range]:focus-visible::-webkit-slider-thumb{background:#fff;transform:scale(1.5)}
#pause input.pm-sw{-webkit-appearance:none;appearance:none;position:relative;width:40px;height:17px;margin:0;border:1px solid #5a5a53;border-radius:9px;background:transparent;cursor:pointer;transition:border-color .35s,background .35s}
#pause input.pm-sw::after{content:"";position:absolute;left:3px;top:3px;width:9px;height:9px;border-radius:50%;background:#85857c;transition:transform .4s cubic-bezier(.2,.7,.2,1),background .35s}
#pause input.pm-sw:checked{border-color:${ACCENT};background:rgba(168,67,58,.14)}#pause input.pm-sw:checked::after{transform:translateX(23px);background:#e8d4cd}
#pause input.pm-sw:hover,#pause input.pm-sw:focus-visible{border-color:#9a9a90;outline:none}#pause input.pm-sw:checked:hover,#pause input.pm-sw:checked:focus-visible{border-color:#c4584c}
#pause .pm-seg{display:flex;flex-wrap:wrap;gap:.4em 1.7em;justify-content:flex-end}
#pause .pm-seg button{position:relative;padding:.35em 0;border:0;background:none;color:#7d7d74;font:inherit;letter-spacing:.3em;text-transform:uppercase;cursor:pointer;transition:color .3s}
#pause .pm-seg button::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:${ACCENT};transform:scaleX(0);transform-origin:left;transition:transform .45s cubic-bezier(.2,.7,.2,1)}
#pause .pm-seg button:hover,#pause .pm-seg button:focus-visible{color:#e6e3d8;outline:none}#pause .pm-seg button[aria-pressed=true]{color:#f3f0e6}#pause .pm-seg button[aria-pressed=true]::after{transform:scaleX(1)}
#pause select{-webkit-appearance:none;appearance:none;max-width:100%;padding:.4em 1.7em .4em 0;border:0;border-bottom:1px solid #4a4a44;border-radius:0;background:transparent url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6'><path d='M1 1l4 4 4-4' fill='none' stroke='%2385857c'/></svg>") no-repeat right .2em center;color:#cfcfc6;font:inherit;font-size:.92em;letter-spacing:.14em;text-transform:uppercase;cursor:pointer;transition:border-color .3s,color .3s}
#pause select:hover,#pause select:focus-visible{border-bottom-color:${ACCENT};color:#fff;outline:none}
#pause select option{background:#0b0b0a;color:#cfcfc6;letter-spacing:.06em;text-transform:none}
#pause .pm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;opacity:0;pointer-events:none}
#pause.pm-calm,#pause.pm-calm .pm-item .t,#pause.pm-calm .pm-item::before,#pause.pm-calm input.pm-sw::after{transition-duration:.01s}
@media (max-width:820px),(max-aspect-ratio:1/1){
  #pause .pm-wrap{flex-direction:column;align-items:stretch;justify-content:flex-start;gap:4vh;padding:6vh 8vw}
  #pause .pm-col{flex:none}#pause .pm-side{max-height:none;max-width:none;overflow:visible;padding:0}
  #pause .pm-scrim{background:rgba(2,2,2,.92)}
  #pause .row{grid-template-columns:1fr minmax(90px,150px) 3em}
}
@media (prefers-reduced-motion:reduce){#pause,#pause .pm-item .t,#pause .pm-item::before,#pause input.pm-sw::after{transition-duration:.01s}}
`;
const SLIDERS: Array<[keyof Omit<MotionSettings, 'reduceMotion'>, string]> = [['master', 'Camera motion (master)'], ['bob', 'Head bob'], ['sway', 'Sway and lean'], ['roll', 'Roll tilt'], ['breathing', 'Breathing'], ['impacts', 'Impacts and landings']];
/** What reacts to the pointer with a hover tick (the same little tick as the main menu's list). */
const HOT = '.pm-item,.pm-seg button,input.pm-sw,select';

export class PauseMenu {
  readonly el: HTMLDivElement;
  onResume: (() => void) | null = null;
  onChange: (() => void) | null = null;
  onExit: (() => void) | null = null;
  /** BACK TO MAIN MENU (offered only in a game started from the main menu: `setMainMenu`). */
  onMainMenu: (() => void) | null = null;
  /** The player chose a time of day in the menu (`dusk`, `night`, `blackout`); the app applies it. `timeOfDay` is what the menu shows. */
  onTimeOfDay: ((name: string) => void) | null = null;
  timeOfDay = 'dusk';
  /** The day / night cycle: `off`, `fast`, `normal`, `slow`; `cycleText` is what it is doing now (shown beside the switch while it runs). */
  onCycle: ((mode: string) => void) | null = null;
  cycleMode = 'off'; cycleText = '';
  /** A sound the card wants played (hover, select, toggle, slider notch...); the play mode sets it once the menu's sound exists. `value` 0..1 for sounds that depend on one. */
  sound: ((name: SoundName, value?: number) => void) | null = null;
  private title: HTMLElement; private resumeBtn: HTMLButtonElement; private shown = false; private raf = 0;
  private readonly controls = new Map<string, HTMLInputElement>();

  constructor(private readonly motion: MotionSettings, private readonly camera: CameraSettings, private readonly access: AccessibilitySettings) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'pause'; this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', 'Pause menu');
    const seg = (id: string, label: string, items: Array<[string, string]>): string => `<div class="pm-seg" id="${id}-seg" role="group" aria-label="${label}">${items.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="false">${t}</button>`).join('')}</div>`;
    const sw = (id: string, label: string, hint: string): string => `<div class="row wide"><label for="${id}">${label}<small>${hint}</small></label><input id="${id}" type="checkbox" class="pm-sw" role="switch"></div>`;
    this.el.innerHTML = `<div class="pm-scrim"></div><div class="pm-wrap">
      <div class="pm-col">
        <div class="pm-eyebrow" id="pm-eyebrow">The Neverending</div>
        <h1 id="pm-title">Paused</h1><p class="pm-sub" id="pm-sub">The mouse is released. Click Resume to continue.</p>
        <p id="pm-notice" class="notice" role="alert"></p>
        <div class="pm-list"><button type="button" class="pm-item" id="pm-resume"><span class="t">Resume</span></button><button type="button" class="pm-item" id="pm-lab"><span class="t">Back to the lab</span></button><button type="button" class="pm-item" id="pm-menu" style="display:none"><span class="t">Back to main menu</span></button></div>
        <div class="pm-sec">Controls</div>
        <div class="keys"><b>W A S D</b><span>move</span><b>Mouse</b><span>look</span><b>Shift</b><span>sprint (no stamina)</span><b>F</b><span>flashlight</span><b>Esc</b><span>pause</span></div>
      </div>
      <div class="pm-side">
        <div class="pm-sec">Time of day</div>
        <p class="pm-note">Dusk is the default overcast evening. Night is almost dark: a little cold moonlight, a few street lights and windows, and your flashlight. Blackout has no light at all.</p>
        <div class="row wide"><label for="pm-tod">Light</label>${seg('pm-tod', 'Time of day', [['dusk', 'Dusk'], ['night', 'Night'], ['blackout', 'Blackout']])}<select id="pm-tod" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="dusk">Overcast dusk</option><option value="night">Night, moonlight</option><option value="blackout">Blackout, no light</option></select></div>
        <div class="row wide"><label for="pm-cyc">Day / night cycle<small id="pm-cyc-v"></small></label>${seg('pm-cyc', 'Day / night cycle', [['off', 'Off'], ['fast', 'Fast'], ['normal', 'Normal'], ['slow', 'Slow']])}<select id="pm-cyc" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="off">Off (stay in this time of day)</option><option value="fast">On, fast (2 min loop)</option><option value="normal">On, normal (8 min loop)</option><option value="slow">On, slow (20 min loop)</option></select></div>
        <p class="pm-note">With the cycle on, the evening darkens into moonlit night and back as you play (it pauses with the game): fast is a 2 minute loop, normal 8, slow 20. Picking a light above turns it off.</p>
        <div class="pm-sec">View</div>
        <div class="row wide"><label for="pm-view">You see<small>over the shoulder, or through their eyes</small></label>${seg('pm-view', 'View', [['first', 'First person'], ['third', 'Third person']])}<select id="pm-view" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="first">First person</option><option value="third">Third person</option></select></div>
        <div class="pm-sec">Camera look</div>
        <p class="pm-note">Documentary is a clean film camera. Bodycam is a wide, shaky body-worn lens: fisheye, glow, soft corners.</p>
        <div class="row wide"><label for="pm-cam">Camera</label>${seg('pm-cam', 'Camera', [['documentary', 'Documentary'], ['bodycam', 'Bodycam']])}<select id="pm-cam" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="documentary">Documentary</option><option value="bodycam">Bodycam</option></select></div>
        <div class="row"><label for="pm-int">Effect strength</label><input id="pm-int" type="range" min="0" max="100" step="1"><span class="val" id="pm-int-v"></span></div>
        ${sw('pm-mask', 'Lens mask', 'round lens edge (Bodycam)')}${sw('pm-lb', 'Letterbox', 'cinema bars (Bodycam)')}
        ${sw('pm-captions', 'Captions', 'what is said, as text')}
        <div class="pm-sec">Camera comfort</div>
        <p class="pm-note">How much the camera moves with your body. Every source can be set to zero.</p>
        <div id="pm-sliders"></div>
        ${sw('pm-reduce', 'Reduce motion', 'calmer bob, no sway, tiny roll, no sprint lens effects')}
      </div></div>`;
    document.body.appendChild(this.el);
    this.title = this.el.querySelector('#pm-title') as HTMLElement; this.resumeBtn = this.el.querySelector('#pm-resume') as HTMLButtonElement;
    const host = this.el.querySelector('#pm-sliders') as HTMLElement;
    for (const [k, label] of SLIDERS) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<label for="pm-${k}">${label}</label><input id="pm-${k}" type="range" min="0" max="100" step="1"><span class="val"></span>`;
      const input = row.querySelector('input') as HTMLInputElement, val = row.querySelector('.val') as HTMLElement;
      input.value = String(this.motion[k]); val.textContent = input.value + '%'; input.style.setProperty('--p', input.value + '%');
      input.addEventListener('input', () => { this.motion[k] = Number(input.value); val.textContent = input.value + '%'; input.style.setProperty('--p', input.value + '%'); this.snd('detent', Number(input.value) / 100); this.onChange?.(); });
      this.controls.set(k, input); host.appendChild(row);
    }
    const reduce = this.el.querySelector('#pm-reduce') as HTMLInputElement; reduce.checked = this.motion.reduceMotion;
    reduce.addEventListener('change', () => { this.motion.reduceMotion = reduce.checked; this.snd(reduce.checked ? 'toggleOn' : 'toggleOff'); this.calm(); this.onChange?.(); }); this.controls.set('reduceMotion', reduce);
    const captions = this.el.querySelector('#pm-captions') as HTMLInputElement; captions.checked = this.access.captions;
    captions.addEventListener('change', () => { this.access.captions = captions.checked; this.snd(captions.checked ? 'toggleOn' : 'toggleOff'); this.onChange?.(); }); this.controls.set('captions', captions);
    const sel = this.el.querySelector('#pm-cam') as HTMLSelectElement, inten = this.el.querySelector('#pm-int') as HTMLInputElement, iv = this.el.querySelector('#pm-int-v') as HTMLElement;
    const mask = this.el.querySelector('#pm-mask') as HTMLInputElement, lb = this.el.querySelector('#pm-lb') as HTMLInputElement;
    const view = this.el.querySelector('#pm-view') as HTMLSelectElement;
    view.addEventListener('change', () => { this.camera.view = view.value === 'third' ? 'third' : 'first'; this.sync(); this.onChange?.(); });
    const tod = this.el.querySelector('#pm-tod') as HTMLSelectElement, cyc = this.el.querySelector('#pm-cyc') as HTMLSelectElement;
    tod.addEventListener('change', () => { this.timeOfDay = tod.value; this.onTimeOfDay?.(tod.value); this.cycleMode = 'off'; this.cycleText = ''; this.sync(); });        // a fixed time of day ends the cycle
    cyc.addEventListener('change', () => { this.cycleMode = cyc.value; this.onCycle?.(cyc.value); this.sync(); });
    sel.addEventListener('change', () => { this.camera.preset = sel.value === 'bodycam' ? 'bodycam' : 'documentary'; if (this.camera.preset === 'bodycam' && this.camera.intensity < 60) this.camera.intensity = 100; if (this.camera.preset === 'bodycam') this.camera.circularMask = true; this.sync(); this.onChange?.(); });
    // the visible segmented choices drive the (hidden) selects above, so there is one path for a change whoever makes it (a click here, the select from a test)
    for (const [sid, el] of [['pm-tod', tod], ['pm-cyc', cyc], ['pm-cam', sel], ['pm-view', view]] as const) {
      this.el.querySelectorAll<HTMLButtonElement>(`#${sid}-seg button`).forEach((b) => b.addEventListener('click', () => { if (el.value === b.dataset['v']) return; this.snd('select'); el.value = b.dataset['v']!; el.dispatchEvent(new Event('change')); }));
    }
    inten.addEventListener('input', () => { this.camera.intensity = Number(inten.value); iv.textContent = inten.value + '%'; inten.style.setProperty('--p', inten.value + '%'); this.snd('detent', Number(inten.value) / 100); this.onChange?.(); });
    mask.addEventListener('change', () => { this.camera.circularMask = mask.checked; this.snd(mask.checked ? 'toggleOn' : 'toggleOff'); this.onChange?.(); });
    lb.addEventListener('change', () => { this.camera.letterbox = lb.checked; this.snd(lb.checked ? 'toggleOn' : 'toggleOff'); this.onChange?.(); });
    this.sync();
    this.resumeBtn.addEventListener('click', () => { this.snd('confirm'); this.onResume?.(); });
    (this.el.querySelector('#pm-lab') as HTMLElement).addEventListener('click', () => { this.snd('back'); this.onExit?.(); });
    (this.el.querySelector('#pm-menu') as HTMLElement).addEventListener('click', () => { this.snd('back'); this.onMainMenu?.(); });
    // the same little tick as the main menu when the pointer reaches something you can use, and the arrow keys move between Resume and Back to the lab
    this.el.addEventListener('pointerover', (e) => { const t = (e.target as Element).closest(HOT); if (t && t !== (e.relatedTarget as Element | null)?.closest?.(HOT)) this.snd('hover'); });
    this.el.addEventListener('keydown', (e) => {
      if (e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return; const items = [...this.el.querySelectorAll<HTMLElement>('.pm-item')].filter((b) => b.style.display !== 'none'); if (!items.length) return;
      const at = items.indexOf(document.activeElement as HTMLElement); if (at < 0 && document.activeElement !== document.body) return;          // arrows on a slider or a select keep their own job
      e.preventDefault(); items[at < 0 ? 0 : (at + (e.code === 'ArrowDown' ? 1 : items.length - 1)) % items.length]!.focus(); this.snd('hover');
    });
  }
  private snd(name: SoundName, value?: number): void { this.sound?.(name, value); }
  /** A game started from the main menu offers BACK TO MAIN MENU in place of the developer's BACK TO THE LAB (which stays in the page, hidden, for the tools). */
  setMainMenu(on: boolean): void { (this.el.querySelector('#pm-menu') as HTMLElement).style.display = on ? '' : 'none'; (this.el.querySelector('#pm-lab') as HTMLElement).style.display = on ? 'none' : ''; }
  /** The card's own animation follows the reduce-motion setting. */
  private calm(): void { this.el.classList.toggle('pm-calm', this.motion.reduceMotion); }
  /** `first` = true before the player has ever resumed (wording only). */
  show(first = false): void {
    this.title.textContent = first ? 'The Neverending' : 'Paused'; (this.el.querySelector('#pm-eyebrow') as HTMLElement).textContent = first ? 'Ready when you are' : 'The Neverending';
    (this.el.querySelector('#pm-sub') as HTMLElement).textContent = first ? 'Click Play to take control. Esc pauses.' : 'The mouse is released. Click Resume to continue.';
    (this.resumeBtn.querySelector('.t') as HTMLElement).textContent = first ? 'Play' : 'Resume'; this.calm();
    const wasOn = this.shown; this.shown = true; this.el.style.display = 'flex';
    if (!wasOn) { this.el.classList.remove('pm-in'); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => { void this.el.offsetWidth; this.el.classList.add('pm-in'); }); this.snd('open'); }
    this.resumeBtn.focus({ preventScroll: true });
  }
  /** A visible explanation (e.g. "this window cannot capture the mouse"); null clears it. */
  setNotice(text: string | null): void { const n = this.el.querySelector('#pm-notice') as HTMLElement; n.textContent = text ?? ''; n.style.display = text ? 'block' : 'none'; }
  get notice(): string { return (this.el.querySelector('#pm-notice') as HTMLElement).textContent ?? ''; }
  hide(): void { this.shown = false; cancelAnimationFrame(this.raf); this.el.classList.remove('pm-in'); this.el.style.display = 'none'; void this.el.offsetWidth; }   // the flush makes a show in the same task start from nothing, not fade out from the old state
  get visible(): boolean { return this.el.style.display === 'flex'; }
  /** Re-sync the controls from settings (e.g. after loading). */
  sync(): void {
    const q = (id: string): HTMLInputElement => this.el.querySelector('#' + id) as HTMLInputElement;
    (this.el.querySelector('#pm-tod') as HTMLSelectElement).value = this.timeOfDay; (this.el.querySelector('#pm-cyc') as HTMLSelectElement).value = this.cycleMode; (this.el.querySelector('#pm-cyc-v') as HTMLElement).textContent = this.cycleMode === 'off' ? '' : this.cycleText;
    (this.el.querySelector('#pm-cam') as HTMLSelectElement).value = this.camera.preset; q('pm-int').value = String(this.camera.intensity); (this.el.querySelector('#pm-int-v') as HTMLElement).textContent = this.camera.intensity + '%'; q('pm-int').style.setProperty('--p', this.camera.intensity + '%'); q('pm-mask').checked = this.camera.circularMask; q('pm-lb').checked = this.camera.letterbox;
    (this.el.querySelector('#pm-view') as HTMLSelectElement).value = this.camera.view;
    for (const [sid, v] of [['pm-tod', this.timeOfDay], ['pm-cyc', this.cycleMode], ['pm-cam', this.camera.preset], ['pm-view', this.camera.view]] as const) this.el.querySelectorAll<HTMLButtonElement>(`#${sid}-seg button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset['v'] === v)));
    for (const [k] of SLIDERS) { const i = this.controls.get(k); if (i) { i.value = String(this.motion[k]); i.style.setProperty('--p', i.value + '%'); (i.nextElementSibling as HTMLElement).textContent = i.value + '%'; } } (this.controls.get('reduceMotion') as HTMLInputElement).checked = this.motion.reduceMotion; (this.controls.get('captions') as HTMLInputElement).checked = this.access.captions; this.calm();
  }
}
