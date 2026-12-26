import { FISHEYE_MAX, type AccessibilitySettings, type CameraSettings, type MotionSettings } from '../core/Settings';
import type { SoundName } from '../audio/synth';

/**
 * Pause overlay + camera-comfort controls (vanilla DOM, no framework). Shown whenever pointer lock is lost (Esc / alt-tab); "Resume" needs a click, which is the
 * user gesture the browser requires to re-lock the mouse.
 *
 * Layout (Dec 2026, owner: "too complicated to operate"): one column you scroll down, the most used things first, the rest folded away (progressive disclosure).
 *   1. a bar that stays at the top while you scroll: the title and Resume / Back to main menu (Back to the lab outside a menu game), so leaving the card is always one click;
 *   2. Camera: Documentary or Bodycam, each a picture of the same street through that camera (XAG 114: show what a setting does, in the game's own scene);
 *      "Adjust the camera look" folds away the strength, lens mask and letterbox;
 *   3. Light: Dusk, Night or Blackout, again as pictures; the day / night cycle under it;
 *   4. View: first or third person;  5. Comfort: captions, reduce motion, one camera-motion slider; "Adjust each movement" folds away the five others;  6. the keys.
 * Short plain words under every choice (XAG 114 asks for a lower-secondary reading level). The pictures are stills from the game (public/ui/previews, made by
 * tools/menu/previews.mjs); when one is missing the card still works, as a dark tile with its name.
 * Look: the main menu's (src/menu/MenuUI.ts): the same type, the same dull red accent (#a8433a), hairline rules, thin sliders and switches.
 * Every control keeps its id (`pm-*`) and its behaviour from before, so the tools that drive the card (tools/city/timeofday-e2e, perf/play-e2e, menu/handover-e2e) still work.
 *
 * Sound: `sound` is a hook; the play mode points it at the menu's UI sound set (the same hover tick, select, toggles and slider notches as the main menu) once the
 * sound has started. With no sound engine (the plain lab) it does nothing.
 */
const ACCENT = '#a8433a';
const CSS = `
#pause{position:fixed;inset:0;display:none;z-index:50;color:#cfcfc6;font:400 15px/1.4 "Bahnschrift","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased;opacity:0;transition:opacity .32s ease;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:#4a4a44 transparent;scroll-padding-top:150px}
#pause.pm-in{opacity:1}
#pause .pm-scrim{position:fixed;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(90deg,rgba(2,2,2,.95) 0%,rgba(2,2,2,.9) 55%,rgba(2,2,2,.8) 100%)}
#pause .pm-page{box-sizing:border-box;align-self:flex-start;flex:none;width:100%;max-width:820px;padding:0 clamp(22px,6vw,110px) 10vh}
#pause .pm-head{position:sticky;top:0;z-index:2;padding:4.2vh 0 1.6vh;background:linear-gradient(180deg,rgb(4,4,4) 86%,rgba(4,4,4,0))}
#pause .pm-eyebrow{font-size:clamp(9.5px,.78vw,12px);letter-spacing:.46em;text-transform:uppercase;color:#85857c}
#pause h1{margin:1.4vh 0 0;font:400 clamp(24px,2.6vw,44px)/1.08 "Iowan Old Style","Palatino Linotype","Book Antiqua",Georgia,serif;letter-spacing:.13em;text-transform:uppercase;color:#ece8dc;overflow-wrap:anywhere}
#pause .pm-sub{margin:1.2vh 0 0;font-size:clamp(10.5px,.84vw,13px);letter-spacing:.08em;color:#8f8f86;line-height:1.6}
#pause .pm-carry{display:none;margin:1.6vh 0 0;font-size:clamp(10.5px,.84vw,13px);letter-spacing:.2em;text-transform:uppercase;color:#b1b0a6;line-height:1.6}
#pause .pm-carry small{display:block;letter-spacing:.08em;text-transform:none;color:#8f8f86}
#pause .notice{display:none;margin:1.6vh 0 0;padding:.9em 1.2em;border-left:2px solid ${ACCENT};background:rgba(168,67,58,.09);color:#d8c8c2;font-size:clamp(11px,.9vw,14px);letter-spacing:.06em;line-height:1.55}
#pause .pm-list{margin:2vh 0 0;display:flex;flex-wrap:wrap;gap:.2em 2.6em}
#pause .pm-item{position:relative;max-width:100%;min-height:44px;padding:.6em 0;border:0;background:none;text-align:left;font:inherit;font-size:clamp(13px,1.15vw,18px);letter-spacing:.32em;text-transform:uppercase;color:#b1b0a6;cursor:pointer;outline:none}
#pause .pm-item .t{display:inline-block;transition:transform .5s cubic-bezier(.2,.7,.2,1),color .35s}
#pause .pm-item::before{content:"";position:absolute;left:0;top:50%;width:0;height:1px;background:${ACCENT};transition:width .5s cubic-bezier(.2,.7,.2,1)}
#pause .pm-item:hover .t,#pause .pm-item:focus-visible .t{transform:translateX(30px);color:#f3f0e6}
#pause .pm-item:hover::before,#pause .pm-item:focus-visible::before{width:18px}
#pause #pm-resume .t{color:#f3f0e6}
#pause .pm-sec{margin:4.4vh 0 .4vh;padding-top:2.2vh;border-top:1px solid rgba(255,255,255,.08);font-size:clamp(10.5px,.85vw,13px);letter-spacing:.44em;text-transform:uppercase;color:#a5a49a}
#pause .pm-what{margin:.5em 0 1.4em;font-size:clamp(11px,.88vw,13.5px);line-height:1.6;letter-spacing:.04em;color:#85857c}
#pause .keys{display:grid;grid-template-columns:auto 1fr;gap:.55em 2.2em;font-size:clamp(10.5px,.84vw,13px);letter-spacing:.2em;text-transform:uppercase;color:#85857c}
#pause .keys b{font-weight:400;color:#cfcdc2;letter-spacing:.28em}
#pause .pm-note{margin:.6em 0 0;font-size:clamp(10.5px,.82vw,12.5px);line-height:1.6;letter-spacing:.04em;color:#6d6d65}
#pause .pm-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:14px}
#pause .pm-card{display:flex;flex-direction:column;gap:.5em;padding:0 0 .7em;border:0;background:none;text-align:left;font:inherit;color:#9a9a91;cursor:pointer;outline:none}
#pause .pm-card .pic{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;border:1px solid #34342f;background:#0d0d0c;transition:border-color .3s}
#pause .pm-card .pic img{display:block;width:100%;height:100%;object-fit:cover;filter:saturate(.9) brightness(.85);transition:filter .35s}
#pause .pm-card .pic::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:${ACCENT};transform:scaleX(0);transform-origin:left;transition:transform .45s cubic-bezier(.2,.7,.2,1)}
#pause .pm-card .nm{display:flex;flex-wrap:wrap;align-items:center;gap:.2em .8em;font-size:clamp(11.5px,.95vw,14.5px);letter-spacing:.3em;text-transform:uppercase;color:#b1b0a6}
#pause .pm-card .nm i{font-style:normal;white-space:nowrap;font-size:.72em;letter-spacing:.24em;color:${ACCENT};opacity:0;transition:opacity .3s}
#pause .pm-card .ln{font-size:clamp(10.5px,.82vw,12.5px);line-height:1.5;letter-spacing:.04em;text-transform:none;color:#7d7d74}
#pause .pm-card:hover .pic,#pause .pm-card:focus-visible .pic{border-color:#8f8f86}#pause .pm-card:hover img,#pause .pm-card:focus-visible img{filter:none}
#pause .pm-card:focus-visible .nm{color:#fff}
#pause .pm-card[aria-pressed=true] .pic{border-color:${ACCENT}}#pause .pm-card[aria-pressed=true] .pic::after{transform:scaleX(1)}#pause .pm-card[aria-pressed=true] img{filter:none}
#pause .pm-card[aria-pressed=true] .nm{color:#f3f0e6}#pause .pm-card[aria-pressed=true] .nm i{opacity:1}
#pause .row{display:grid;grid-template-columns:minmax(120px,1fr) minmax(110px,230px) 4.8em;gap:14px;align-items:center;min-height:2.6em;font-size:clamp(11px,.92vw,14px);letter-spacing:.2em;text-transform:uppercase;color:#b1b0a6}
#pause .pm-fishrow{transition:opacity .3s}#pause .pm-fishrow.off{opacity:.45}
#pause .row .val{text-align:right;color:#85857c;font-variant-numeric:tabular-nums;letter-spacing:.06em;font-size:.9em}
#pause .row.wide{grid-template-columns:minmax(120px,1fr) auto;padding:.3em 0}
#pause .row small{display:block;margin-top:.35em;font-size:.8em;letter-spacing:.06em;text-transform:none;color:#6d6d65}
#pause input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:28px;margin:0;background:transparent;cursor:pointer;--p:50%}
#pause input[type=range]:focus{outline:none}
#pause input[type=range]::-webkit-slider-runnable-track{height:1px;background:linear-gradient(90deg,#a9a79c var(--p),#4a4a44 var(--p))}
#pause input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:11px;height:11px;margin-top:-5px;border:0;border-radius:50%;background:#cfcfc6;transition:transform .25s,background .25s}
#pause input[type=range]:hover::-webkit-slider-thumb,#pause input[type=range]:focus-visible::-webkit-slider-thumb{background:#fff;transform:scale(1.5)}
#pause input.pm-sw{-webkit-appearance:none;appearance:none;position:relative;width:40px;height:17px;margin:0;border:1px solid #5a5a53;border-radius:9px;background:transparent;cursor:pointer;transition:border-color .35s,background .35s}
#pause input.pm-sw::after{content:"";position:absolute;left:3px;top:3px;width:9px;height:9px;border-radius:50%;background:#85857c;transition:transform .4s cubic-bezier(.2,.7,.2,1),background .35s}
#pause input.pm-sw:checked{border-color:${ACCENT};background:rgba(168,67,58,.14)}#pause input.pm-sw:checked::after{transform:translateX(23px);background:#e8d4cd}
#pause input.pm-sw:hover,#pause input.pm-sw:focus-visible{border-color:#9a9a90;outline:none}#pause input.pm-sw:checked:hover,#pause input.pm-sw:checked:focus-visible{border-color:#c4584c}
#pause .pm-seg{display:flex;flex-wrap:wrap;gap:.4em 1.7em;justify-content:flex-end}
#pause .pm-seg button{position:relative;min-height:36px;padding:.35em 0;border:0;background:none;color:#7d7d74;font:inherit;letter-spacing:.26em;text-transform:uppercase;cursor:pointer;transition:color .3s}
#pause .pm-seg button::after{content:"";position:absolute;left:0;right:0;bottom:4px;height:1px;background:${ACCENT};transform:scaleX(0);transform-origin:left;transition:transform .45s cubic-bezier(.2,.7,.2,1)}
#pause .pm-seg button:hover,#pause .pm-seg button:focus-visible{color:#e6e3d8;outline:none}#pause .pm-seg button[aria-pressed=true]{color:#f3f0e6}#pause .pm-seg button[aria-pressed=true]::after{transform:scaleX(1)}
#pause details.pm-more{margin:1.2em 0 0;border-left:1px solid #2c2c28;padding-left:1.1em}
#pause details.pm-more>summary{list-style:none;display:flex;align-items:center;gap:.9em;min-height:40px;font-size:clamp(10.5px,.84vw,13px);letter-spacing:.3em;text-transform:uppercase;color:#8f8f86;cursor:pointer;outline:none}
#pause details.pm-more>summary::-webkit-details-marker{display:none}
#pause details.pm-more>summary::before{content:"+";display:inline-block;width:1em;text-align:center;color:${ACCENT};font-size:1.3em;letter-spacing:0}
#pause details.pm-more[open]>summary::before{content:"\\2212"}
#pause details.pm-more>summary:hover,#pause details.pm-more>summary:focus-visible{color:#e6e3d8}
#pause select{-webkit-appearance:none;appearance:none}
#pause .pm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;opacity:0;pointer-events:none}
#pause.pm-calm,#pause.pm-calm .pm-item .t,#pause.pm-calm .pm-item::before,#pause.pm-calm input.pm-sw::after,#pause.pm-calm .pm-card *{transition-duration:.01s}
@media (max-width:820px),(max-aspect-ratio:1/1){
  #pause .pm-page{padding:0 6vw 8vh}#pause .pm-scrim{background:rgba(2,2,2,.93)}
  #pause .row{grid-template-columns:1fr minmax(90px,150px) 4.6em}#pause .pm-cards{grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr))}
  #pause .pm-list{gap:0 1.8em}
}
@media (prefers-reduced-motion:reduce){#pause,#pause .pm-item .t,#pause .pm-item::before,#pause input.pm-sw::after,#pause .pm-card *{transition-duration:.01s}}
`;
const SLIDERS: Array<[keyof Omit<MotionSettings, 'reduceMotion'>, string]> = [['master', 'Camera motion'], ['bob', 'Head bob'], ['sway', 'Sway and lean'], ['roll', 'Roll tilt'], ['breathing', 'Breathing'], ['impacts', 'Impacts and landings']];
/** What reacts to the pointer with a hover tick (the same little tick as the main menu's list). */
const HOT = '.pm-item,.pm-seg button,.pm-card,input.pm-sw,select,summary';
/** The picture beside each camera look and time of day (public/ui/previews, base './' so it works from any sub-path). */
const PREVIEW = (name: string): string => `ui/previews/${name}.jpg`;
const CAMERAS: Array<[string, string, string]> = [['documentary', 'Documentary', 'Clean and steady, like a film camera.'], ['bodycam', 'Bodycam', 'A wide, shaky lens worn on the chest. Fisheye, glow, dark edges.']];
const TIMES: Array<[string, string, string]> = [['dusk', 'Dusk', 'Grey evening light. You can see the whole street.'], ['night', 'Night', 'Moonlight, a few lamps and windows, and your torch.'], ['blackout', 'Blackout', 'No light at all. Only your torch.']];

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
    const cards = (id: string, label: string, items: Array<[string, string, string]>): string => `<div class="pm-cards" id="${id}-seg" role="group" aria-label="${label}">${items.map(([v, t, line]) => `<button type="button" class="pm-card" data-v="${v}" aria-pressed="false"><span class="pic"><img src="${PREVIEW(v)}" alt="" loading="lazy" decoding="async" onerror="this.remove()"></span><span class="nm">${t}<i aria-hidden="true">In use</i></span><span class="ln">${line}</span></button>`).join('')}</div>`;
    this.el.innerHTML = `<div class="pm-scrim"></div><div class="pm-page">
      <div class="pm-head">
        <div class="pm-eyebrow" id="pm-eyebrow">The Neverending</div>
        <h1 id="pm-title">Paused</h1><p class="pm-sub" id="pm-sub">Click Resume to carry on. Scroll down for the camera, light and comfort.</p>
        <p id="pm-notice" class="notice" role="alert"></p>
        <p id="pm-carry" class="pm-carry"></p>
        <div class="pm-list"><button type="button" class="pm-item" id="pm-resume"><span class="t">Resume</span></button><button type="button" class="pm-item" id="pm-lab"><span class="t">Back to the lab</span></button><button type="button" class="pm-item" id="pm-menu" style="display:none"><span class="t">Back to main menu</span></button></div>
      </div>
      <div class="pm-side">
        <div class="pm-sec">Camera</div>
        <p class="pm-what">How the picture looks. Pick one.</p>
        ${cards('pm-cam', 'Camera', CAMERAS)}<select id="pm-cam" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="documentary">Documentary</option><option value="bodycam">Bodycam</option></select>
        <div class="row pm-fishrow" id="pm-fish-row" style="margin-top:1.2em"><label for="pm-fish">Fish-eye curve<small>Bodycam only. Left is a straighter lens, right bends the edges more.</small></label><input id="pm-fish" type="range" min="0" max="${FISHEYE_MAX}" step="5" list="pm-fish-ticks"><span class="val" id="pm-fish-v"></span></div>
        <datalist id="pm-fish-ticks"><option value="100"></option></datalist>
        <details class="pm-more" id="pm-more-look"><summary>Adjust the camera look</summary>
          <div class="row"><label for="pm-int">Effect strength<small>how strong the lens effects are</small></label><input id="pm-int" type="range" min="0" max="100" step="1"><span class="val" id="pm-int-v"></span></div>
          ${sw('pm-mask', 'Lens mask', 'a round, dark lens edge (Bodycam)')}${sw('pm-lb', 'Letterbox', 'black cinema bars (Bodycam)')}
        </details>
        <div class="pm-sec">Light</div>
        <p class="pm-what">How dark the streets are. Pick one.</p>
        ${cards('pm-tod', 'Time of day', TIMES)}<select id="pm-tod" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="dusk">Overcast dusk</option><option value="night">Night, moonlight</option><option value="blackout">Blackout, no light</option></select>
        <div class="row wide" style="margin-top:1.4em"><label for="pm-cyc">Day and night cycle<small>Evening turns to night and back while you play.</small><small id="pm-cyc-v"></small></label>${seg('pm-cyc', 'Day and night cycle', [['off', 'Off'], ['fast', 'Fast'], ['normal', 'Normal'], ['slow', 'Slow']])}<select id="pm-cyc" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="off">Off (stay in this time of day)</option><option value="fast">On, fast (2 min loop)</option><option value="normal">On, normal (8 min loop)</option><option value="slow">On, slow (20 min loop)</option></select></div>
        <p class="pm-note">Fast is a 2 minute loop, Normal 8 and Slow 20. Picking a light above turns the cycle off.</p>
        <div class="pm-sec">View</div>
        <div class="row wide"><label for="pm-view">You see<small>through their eyes, or from over the shoulder</small></label>${seg('pm-view', 'View', [['first', 'First person'], ['third', 'Third person']])}<select id="pm-view" class="pm-sr" tabindex="-1" aria-hidden="true"><option value="first">First person</option><option value="third">Third person</option></select></div>
        <div class="pm-sec">Comfort</div>
        ${sw('pm-captions', 'Captions', 'what is said, written on screen')}
        ${sw('pm-reduce', 'Reduce motion', 'a calmer camera: less bob, no sway, no sprint lens effects')}
        <div id="pm-sliders"></div>
        <div class="pm-sec">Controls</div>
        <div class="keys"><b>W A S D</b><span>move</span><b>Mouse</b><span>look</span><b>Shift</b><span>sprint (no stamina)</span><b>F</b><span>flashlight (from behind the shoulder: T)</span><b>Esc</b><span>pause</span><b>1 or H</b><span>draw or put away the revolver, once you have it</span><b>Right mouse</b><span>raise it (held)</span><b>Left mouse</b><span>pull the trigger; middle mouse thumbs the hammer back</span><b>R</b><span>open the cylinder to check it (held: reload)</span></div>
      </div></div>`;
    document.body.appendChild(this.el);
    this.title = this.el.querySelector('#pm-title') as HTMLElement; this.resumeBtn = this.el.querySelector('#pm-resume') as HTMLButtonElement;
    const host = this.el.querySelector('#pm-sliders') as HTMLElement;
    const more = document.createElement('details'); more.className = 'pm-more'; more.id = 'pm-more-motion'; more.innerHTML = '<summary>Adjust each movement</summary>';
    for (const [k, label] of SLIDERS) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<label for="pm-${k}">${label}</label><input id="pm-${k}" type="range" min="0" max="100" step="1"><span class="val"></span>`;
      const input = row.querySelector('input') as HTMLInputElement, val = row.querySelector('.val') as HTMLElement;
      input.value = String(this.motion[k]); val.textContent = input.value + '%'; input.style.setProperty('--p', input.value + '%');
      input.addEventListener('input', () => { this.motion[k] = Number(input.value); val.textContent = input.value + '%'; input.style.setProperty('--p', input.value + '%'); this.snd('detent', Number(input.value) / 100); this.onChange?.(); });
      this.controls.set(k, input); (k === 'master' ? host : more).appendChild(row);
    }
    host.appendChild(more);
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
    const fish = this.el.querySelector('#pm-fish') as HTMLInputElement;
    fish.addEventListener('input', () => { this.camera.fisheye = Number(fish.value); this.paintFish(); this.snd('detent', Number(fish.value) / FISHEYE_MAX); this.onChange?.(); });
    fish.addEventListener('dblclick', () => { this.camera.fisheye = 100; this.paintFish(); this.snd('select'); this.onChange?.(); });     // a double click puts the default curve back
    inten.addEventListener('input', () => { this.camera.intensity = Number(inten.value); iv.textContent = inten.value + '%'; inten.style.setProperty('--p', inten.value + '%'); this.snd('detent', Number(inten.value) / 100); this.onChange?.(); });
    mask.addEventListener('change', () => { this.camera.circularMask = mask.checked; this.snd(mask.checked ? 'toggleOn' : 'toggleOff'); this.onChange?.(); });
    lb.addEventListener('change', () => { this.camera.letterbox = lb.checked; this.snd(lb.checked ? 'toggleOn' : 'toggleOff'); this.onChange?.(); });
    this.sync();
    this.resumeBtn.addEventListener('click', () => { this.snd('confirm'); this.onResume?.(); });
    (this.el.querySelector('#pm-lab') as HTMLElement).addEventListener('click', () => { this.snd('back'); this.onExit?.(); });
    (this.el.querySelector('#pm-menu') as HTMLElement).addEventListener('click', () => { this.snd('back'); this.onMainMenu?.(); });
    // the same little tick as the main menu when the pointer reaches something you can use, and the arrow keys move between Resume and Back to the lab
    this.el.querySelectorAll('details.pm-more').forEach((d) => d.addEventListener('toggle', () => this.snd((d as HTMLDetailsElement).open ? 'open' : 'close')));
    this.el.addEventListener('pointerover', (e) => { const t = (e.target as Element).closest(HOT); if (t && t !== (e.relatedTarget as Element | null)?.closest?.(HOT)) this.snd('hover'); });
    this.el.addEventListener('keydown', (e) => {
      if (e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return; const items = [...this.el.querySelectorAll<HTMLElement>('.pm-item')].filter((b) => b.style.display !== 'none'); if (!items.length) return;
      const at = items.indexOf(document.activeElement as HTMLElement); if (at < 0 && document.activeElement !== document.body) return;          // arrows on a slider or a select keep their own job
      e.preventDefault(); items[at < 0 ? 0 : (at + (e.code === 'ArrowDown' ? 1 : items.length - 1)) % items.length]!.focus(); this.snd('hover');
    });
  }
  private snd(name: SoundName, value?: number): void { this.sound?.(name, value); }
  /** The fish-eye slider shows the stored curve; "default" at 100 %; dimmed while the Documentary camera is in use (it only bends the Bodycam lens). */
  private paintFish(): void {
    const v = Math.round(this.camera.fisheye ?? 100), i = this.el.querySelector('#pm-fish') as HTMLInputElement; i.value = String(v); i.style.setProperty('--p', (v / FISHEYE_MAX) * 100 + '%');
    (this.el.querySelector('#pm-fish-v') as HTMLElement).textContent = v === 100 ? 'Default' : v + '%';
    (this.el.querySelector('#pm-fish-row') as HTMLElement).classList.toggle('off', this.camera.preset !== 'bodycam');
  }
  /** A game started from the main menu offers BACK TO MAIN MENU in place of the developer's BACK TO THE LAB (which stays in the page, hidden, for the tools). */
  setMainMenu(on: boolean): void { (this.el.querySelector('#pm-menu') as HTMLElement).style.display = on ? '' : 'none'; (this.el.querySelector('#pm-lab') as HTMLElement).style.display = on ? 'none' : ''; }
  /** The card's own animation follows the reduce-motion setting. */
  private calm(): void { this.el.classList.toggle('pm-calm', this.motion.reduceMotion); }
  /** `first` = true before the player has ever resumed (wording only). */
  show(first = false): void {
    if (!this.shown) this.el.scrollTop = 0;                                                         // every pause opens at the top, with Resume in reach
    this.title.textContent = first ? 'The Neverending' : 'Paused'; (this.el.querySelector('#pm-eyebrow') as HTMLElement).textContent = first ? 'Ready when you are' : 'The Neverending';
    (this.el.querySelector('#pm-sub') as HTMLElement).textContent = first ? 'Click Play to take control. Esc pauses. Scroll down for the camera, light and comfort.' : 'Click Resume to carry on. Scroll down for the camera, light and comfort.';
    (this.resumeBtn.querySelector('.t') as HTMLElement).textContent = first ? 'Play' : 'Resume'; this.calm();
    const wasOn = this.shown; this.shown = true; this.el.style.display = 'flex';
    if (!wasOn) { this.el.classList.remove('pm-in'); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => { void this.el.offsetWidth; this.el.classList.add('pm-in'); }); this.snd('open'); }
    this.resumeBtn.focus({ preventScroll: true });
  }
  /** A visible explanation (e.g. "this window cannot capture the mouse"); null clears it. */
  /**
   * What the player carries (GUN_PLAN, "On the screen"): the revolver and the loose rounds in the coat, never what is in the cylinder (that is
   * checked by hand, with R). Null hides the line.
   */
  setCarried(c: { revolver: boolean; loose: number } | null): void {
    const n = this.el.querySelector('#pm-carry') as HTMLElement; if (!c?.revolver) { n.style.display = 'none'; n.textContent = ''; return; }
    n.innerHTML = `Carried: Revolver (.38)${c.loose ? `, ${c.loose === 1 ? 'one loose round' : `${c.loose} loose rounds`}` : ''}<small>What is in the cylinder you only know by opening it (R).</small>`; n.style.display = 'block';
  }
  setNotice(text: string | null): void { const n = this.el.querySelector('#pm-notice') as HTMLElement; n.textContent = text ?? ''; n.style.display = text ? 'block' : 'none'; }
  get notice(): string { return (this.el.querySelector('#pm-notice') as HTMLElement).textContent ?? ''; }
  hide(): void { this.shown = false; cancelAnimationFrame(this.raf); this.el.classList.remove('pm-in'); this.el.style.display = 'none'; void this.el.offsetWidth; }   // the flush makes a show in the same task start from nothing, not fade out from the old state
  get visible(): boolean { return this.el.style.display === 'flex'; }
  /** Re-sync the controls from settings (e.g. after loading). */
  sync(): void {
    const q = (id: string): HTMLInputElement => this.el.querySelector('#' + id) as HTMLInputElement;
    (this.el.querySelector('#pm-tod') as HTMLSelectElement).value = this.timeOfDay; (this.el.querySelector('#pm-cyc') as HTMLSelectElement).value = this.cycleMode; (this.el.querySelector('#pm-cyc-v') as HTMLElement).textContent = this.cycleMode === 'off' ? '' : this.cycleText;
    (this.el.querySelector('#pm-cam') as HTMLSelectElement).value = this.camera.preset; q('pm-int').value = String(this.camera.intensity); (this.el.querySelector('#pm-int-v') as HTMLElement).textContent = this.camera.intensity + '%'; q('pm-int').style.setProperty('--p', this.camera.intensity + '%'); q('pm-mask').checked = this.camera.circularMask; q('pm-lb').checked = this.camera.letterbox;
    (this.el.querySelector('#pm-view') as HTMLSelectElement).value = this.camera.view; this.paintFish();
    for (const [sid, v] of [['pm-tod', this.timeOfDay], ['pm-cyc', this.cycleMode], ['pm-cam', this.camera.preset], ['pm-view', this.camera.view]] as const) this.el.querySelectorAll<HTMLButtonElement>(`#${sid}-seg button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset['v'] === v)));
    for (const [k] of SLIDERS) { const i = this.controls.get(k); if (i) { i.value = String(this.motion[k]); i.style.setProperty('--p', i.value + '%'); (i.nextElementSibling as HTMLElement).textContent = i.value + '%'; } } (this.controls.get('reduceMotion') as HTMLInputElement).checked = this.motion.reduceMotion; (this.controls.get('captions') as HTMLInputElement).checked = this.access.captions; this.calm();
  }
}
