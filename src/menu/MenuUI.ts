/**
 * The cinematic opening's overlay and the main menu: plain DOM and CSS over the live 3D street (one canvas, one render loop, nothing reloads). No audio and no
 * three.js in here: it reports what the player did through `MenuHooks` and the director (MenuDirector) decides what that means, which keeps the screen
 * replaceable and testable without a GPU.
 *
 * Look: the same restraint as the pause card (near-black, muted off-white type, condensed Bahnschrift with a serif title, a dull red as the only accent, system
 * fonts only), but left-aligned over the street instead of boxed: no big rectangular buttons, the items are lines of text that lean in when pointed at.
 * One exception to "no gradients" (decision Q16): a very soft dark scrim behind the left column, so the type stays readable over a bright lamp or a pale house.
 */
import type { Settings, Difficulty } from '../core/Settings';
import { LEVELS, level, stepLevel } from '../hunt/difficulty';
import type { SoundName } from '../audio/synth';
import { GAME_TITLE } from './entry';
import { ramp } from './timeline';

export type MenuItemId = 'new' | 'continue' | 'protagonists' | 'antagonists' | 'settings' | 'credits' | 'exit';
export type PanelId = 'settings' | 'credits';
export interface MenuHooks {
  /** The screen wants a sound played (hover, select, toggle...). `value` 0..1 for sounds that depend on one (a slider position). */
  sound(name: SoundName, value?: number): void;
  /** The player chose an item that leaves the menu or needs the game (NEW GAME, EXIT). Panels and the denied CONTINUE are handled here. */
  activate(id: 'new' | 'continue' | 'protagonists' | 'antagonists' | 'exit'): void;
  /** A setting changed in the SETTINGS panel (audio, motion and flashing are already stored in the Settings object; `preset` carries the quality the player picked, which the director applies). */
  settingsChanged(what: 'audio' | 'motion' | 'flashing' | 'view'): void;
  presetChosen(preset: 'low' | 'medium' | 'high'): void;
  /** "Click to begin" was pressed. */
  begin(): void;
  /** Leave the EXIT screen and go back to the menu. */
  returned(): void;
}
export interface MenuFrame {
  cover: number; bars: number; vig: number; letters: ArrayLike<number>; eyebrow: number; tagline: number; menu: number; foot: number; skip: number;
}

const NO_HOOKS: MenuHooks = { sound: () => undefined, activate: () => undefined, settingsChanged: () => undefined, presetChosen: () => undefined, begin: () => undefined, returned: () => undefined };
const ITEMS: ReadonlyArray<{ id: MenuItemId; label: string }> = [{ id: 'new', label: 'New game' }, { id: 'continue', label: 'Continue' }, { id: 'protagonists', label: 'Protagonists' }, { id: 'antagonists', label: 'Antagonists' }, { id: 'settings', label: 'Settings' }, { id: 'credits', label: 'Credits' }, { id: 'exit', label: 'Exit' }];
const ACCENT = '#a8433a';
/** the least opacity a layer waits at (1/255, invisible): at exactly 0 the browser skips painting it until the frame it is first shown */
const UNSEEN = 0.004;

const CSS = `
.nv-cover,.nv-bar,.nv-col,.nv-foot,.nv-skip,.nv-exit,.nv-gate{font:400 15px/1.4 "Bahnschrift","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased;color:#cfcfc6}
.nv-cover{position:fixed;inset:0;z-index:10;background:#000;opacity:1;pointer-events:none}
.nv-bar{position:fixed;left:0;right:0;height:0;z-index:20;background:#000;pointer-events:none}
.nv-bar.top{top:0}.nv-bar.bottom{bottom:0}
.nv-vig{position:fixed;inset:0;z-index:5;pointer-events:none;opacity:0;background:radial-gradient(ellipse 78% 74% at 62% 52%,rgba(0,0,0,0) 34%,rgba(0,0,0,.42) 68%,rgba(0,0,0,.86) 100%)}
.nv-col{position:fixed;left:0;top:0;bottom:0;z-index:30;width:min(54vw,860px);padding:0 4vw 0 clamp(28px,7.5vw,150px);display:flex;flex-direction:column;justify-content:center;pointer-events:none;user-select:none}
.nv-scrim{position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,rgba(2,2,2,.70) 0%,rgba(2,2,2,.46) 50%,rgba(2,2,2,0) 100%);opacity:0}
.nv-eyebrow{display:flex;flex-wrap:wrap;gap:.4em 1.7em;align-items:baseline;font-size:clamp(9.5px,.78vw,12px);letter-spacing:.46em;text-transform:uppercase;color:#9a9a91;opacity:0}
.nv-eyebrow i{font-style:normal;color:#85857c;letter-spacing:.32em}
.nv-title{margin:3vh 0 0;font:400 clamp(30px,5.3vw,98px)/1 "Iowan Old Style","Palatino Linotype","Book Antiqua",Georgia,serif;letter-spacing:.13em;color:#ece8dc;text-transform:uppercase;white-space:nowrap}
.nv-title .nv-the{display:block;margin:0 0 .4em .06em;font-size:.32em;letter-spacing:1em;color:#bab7ab}
.nv-l{display:inline-block;opacity:0;will-change:opacity}
.nv-tag{margin-top:3vh;font-size:clamp(10.5px,.92vw,14px);letter-spacing:.36em;text-transform:uppercase;color:#a5a49a;opacity:0}
.nv-list{margin:6.6vh 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:clamp(4px,1.1vh,14px)}
.nv-item{position:relative;width:max-content;max-width:100%;padding:.6em 0;color:#b1b0a6;font-size:clamp(13px,1.2vw,19px);letter-spacing:.38em;text-transform:uppercase;cursor:pointer;opacity:0;pointer-events:none;outline:none}
.nv-item.live{pointer-events:auto}
.nv-item .t{display:inline-block;transition:transform .5s cubic-bezier(.2,.7,.2,1),color .35s}
.nv-item::before{content:"";position:absolute;left:0;top:50%;width:0;height:1px;background:${ACCENT};transition:width .5s cubic-bezier(.2,.7,.2,1)}
.nv-item.sel .t{transform:translateX(36px);color:#f3f0e6}
.nv-item.sel::before{width:22px}
.nv-item.off .t{color:#5d5d56}.nv-item.off.sel .t{color:#85857c}.nv-item.off.sel::before{background:#5d5d56}
.nv-item small{position:absolute;left:100%;top:50%;margin-left:2.4em;transform:translateY(-50%);white-space:nowrap;font-size:.58em;letter-spacing:.34em;color:#85857c;opacity:0;transition:opacity .4s}
.nv-item.off.sel small,.nv-item.off.flash small,.nv-item.saved.sel small{opacity:1}
.nv-item.flash .t{animation:nv-nudge .32s}
@keyframes nv-nudge{20%{transform:translateX(31px)}55%{transform:translateX(40px)}100%{transform:translateX(36px)}}
.nv-item.chosen .t{transition:transform .5s cubic-bezier(.2,.7,.2,1)}
.nv-item{font-family:inherit;background:none;border:0;text-align:left}
.nv-backwrap{margin-top:3.4vh}
.nv-backitem{opacity:1;pointer-events:auto}
.nv-diffbox{position:fixed;bottom:max(4.6vh,calc(var(--nv-bar,0px) + 2.2vh));right:clamp(24px,3vw,56px);z-index:31;display:flex;flex-direction:column;align-items:flex-end;gap:1.1vh;max-width:min(46vw,560px);text-align:right;opacity:0;pointer-events:none;user-select:none;font:400 15px/1.4 "Bahnschrift","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased;color:#cfcfc6}
.nv-diffbox.live{pointer-events:auto}
.nv-diffbox .d-head{display:flex;gap:1.4em;align-items:baseline;font-size:clamp(9.5px,.75vw,11px);letter-spacing:.46em;text-transform:uppercase;color:#85857c}
.nv-diffbox .d-head i{font-style:normal;letter-spacing:.2em;color:#5d5d56}
.nv-diffbox .nv-seg{flex-wrap:wrap;justify-content:flex-end;gap:.3em 1.5em;font-size:clamp(11px,.92vw,14px)}
.nv-diffbox .nv-seg button{padding:.55em 0;min-height:28px}
.nv-diffbox .d-line{min-height:1.4em;font-size:clamp(10.5px,.84vw,13px);letter-spacing:.12em;color:#a5a49a}
.nv-diffbox .d-note{font-size:clamp(9.5px,.72vw,11px);letter-spacing:.14em;color:#6d6d65;display:none}
.nv-diffbox.saved .d-note{display:block}
.nv-backitem:hover .t,.nv-backitem:focus-visible .t{transform:translateX(36px);color:#f3f0e6}
.nv-backitem:hover::before,.nv-backitem:focus-visible::before{width:22px}
.nv-panel{display:none;margin-top:4.8vh;width:min(560px,48vw);max-width:100%;opacity:0;transform:translateY(10px);transition:opacity .5s ease,transform .5s cubic-bezier(.2,.7,.2,1);pointer-events:auto}
.nv-panel.show{opacity:1;transform:none}
.nv-panel h2{margin:0 0 2.2vh;font:400 clamp(11px,.9vw,13px)/1 inherit;letter-spacing:.46em;text-transform:uppercase;color:#8f8f86}
.nv-sec{margin:2.6vh 0 .8vh;padding-top:1.7vh;border-top:1px solid rgba(255,255,255,.075);font-size:clamp(9.5px,.75vw,11px);letter-spacing:.44em;text-transform:uppercase;color:#6d6d65}
.nv-row{display:grid;grid-template-columns:minmax(120px,1fr) minmax(110px,210px) 3.2em;gap:14px;align-items:center;min-height:2.5em;font-size:clamp(11px,.92vw,14px);letter-spacing:.24em;text-transform:uppercase;color:#b1b0a6}
.nv-row .v{text-align:right;color:#85857c;font-variant-numeric:tabular-nums;letter-spacing:.1em}
.nv-row.toggle{grid-template-columns:minmax(120px,1fr) auto}
.nv-row small{display:block;margin-top:.35em;font-size:.78em;letter-spacing:.14em;text-transform:none;color:#6d6d65}
.nv-row input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:22px;margin:0;background:transparent;cursor:pointer;--p:50%}
.nv-row input[type=range]:focus{outline:none}
.nv-row input[type=range]::-webkit-slider-runnable-track{height:1px;background:linear-gradient(90deg,#a9a79c var(--p),#4a4a44 var(--p))}
.nv-row input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:9px;height:9px;margin-top:-4px;border:0;border-radius:50%;background:#cfcfc6;transition:transform .25s,background .25s}
.nv-row input[type=range]:hover::-webkit-slider-thumb,.nv-row input[type=range]:focus-visible::-webkit-slider-thumb{background:#fff;transform:scale(1.5)}
.nv-sw{position:relative;width:40px;height:17px;padding:0;border:1px solid #5a5a53;border-radius:9px;background:transparent;cursor:pointer;transition:border-color .35s,background .35s}
.nv-sw i{position:absolute;left:3px;top:3px;width:9px;height:9px;border-radius:50%;background:#85857c;transition:transform .4s cubic-bezier(.2,.7,.2,1),background .35s}
.nv-sw[aria-checked=true]{border-color:${ACCENT};background:rgba(168,67,58,.14)}.nv-sw[aria-checked=true] i{transform:translateX(23px);background:#e8d4cd}
.nv-sw:hover,.nv-sw:focus-visible{border-color:#9a9a90;outline:none}.nv-sw[aria-checked=true]:hover,.nv-sw[aria-checked=true]:focus-visible{border-color:#c4584c}
.panel-open .nv-foot{visibility:hidden}.nv-seg{display:flex;gap:1.7em}.nv-seg.wide{grid-column:2/-1}.nv-seg.wide button{white-space:nowrap;letter-spacing:.2em}
.nv-seg button{position:relative;padding:.35em 0;border:0;background:none;color:#7d7d74;font:inherit;letter-spacing:.3em;text-transform:uppercase;cursor:pointer;transition:color .3s}
.nv-seg button::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:${ACCENT};transform:scaleX(0);transform-origin:left;transition:transform .45s cubic-bezier(.2,.7,.2,1)}
.nv-seg button:hover,.nv-seg button:focus-visible{color:#e6e3d8;outline:none}.nv-seg button[aria-pressed=true]{color:#f3f0e6}.nv-seg button[aria-pressed=true]::after{transform:scaleX(1)}
.nv-credits{max-height:44vh;overflow:auto;padding-right:16px;scrollbar-width:thin;scrollbar-color:#4a4a44 transparent;font-size:clamp(10.5px,.84vw,13px);line-height:1.55;letter-spacing:.06em;color:#9c9b91}
.nv-credits h3{margin:2.2vh 0 .8vh;font:400 clamp(9.5px,.75vw,11px)/1 inherit;letter-spacing:.44em;text-transform:uppercase;color:#6d6d65}
.nv-credits h3:first-child{margin-top:0}.nv-credits p{margin:.55em 0}.nv-credits b{font-weight:400;color:#cfcdc2;letter-spacing:.08em}.nv-credits span{color:#85857c}
.nv-foot{position:fixed;left:clamp(28px,7.5vw,150px);bottom:4.6vh;z-index:30;font-size:clamp(9.5px,.75vw,11px);letter-spacing:.5em;text-transform:uppercase;color:#6d6d65;opacity:0;pointer-events:none}
.nv-skip{position:fixed;right:clamp(24px,3vw,56px);bottom:4.6vh;z-index:35;font-size:clamp(9.5px,.75vw,11px);letter-spacing:.42em;text-transform:uppercase;color:#85857c;opacity:0;pointer-events:none}
.nv-exit{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3vh;background:#000;opacity:0;pointer-events:none;visibility:hidden;transition:opacity 1.6s ease,visibility 0s 1.6s;letter-spacing:.42em;text-transform:uppercase;font-size:clamp(11px,.95vw,14px);color:#8f8f86}
.nv-exit.show{opacity:1;pointer-events:auto;visibility:visible;transition:opacity 1.6s ease,visibility 0s}
.nv-exit button{padding:.9em 1.6em;border:0;border-bottom:1px solid #4a4a44;background:none;color:#b1b0a6;font:inherit;letter-spacing:.42em;cursor:pointer;transition:color .3s,border-color .3s}
.nv-exit button:hover,.nv-exit button:focus-visible{color:#fff;border-color:${ACCENT};outline:none}
.nv-gate{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5vh;background:#030303;transition:opacity 1.3s ease;text-align:center}
.nv-gate .g-head{font-size:clamp(11px,.95vw,14px);letter-spacing:.56em;text-transform:uppercase;color:#a5a49a}
.nv-gate .g-bar{position:relative;width:min(220px,40vw);height:1px;background:#262623;overflow:hidden}
.nv-gate .g-bar::after{content:"";position:absolute;top:0;bottom:0;width:36%;background:#8f8f86;animation:nv-load 1.9s ease-in-out infinite}
@keyframes nv-load{0%{left:-40%}100%{left:104%}}
.nv-gate .g-go{display:none;padding:.9em 1.8em;border:0;border-bottom:1px solid #3a3a35;background:none;color:#cfcfc6;font:inherit;font-size:clamp(11px,.95vw,14px);letter-spacing:.5em;text-transform:uppercase;cursor:pointer;animation:nv-breathe 3.4s ease-in-out infinite;transition:color .3s,border-color .3s}
.nv-gate .g-go:hover,.nv-gate .g-go:focus-visible{color:#fff;border-color:${ACCENT};outline:none}
@keyframes nv-breathe{50%{opacity:.55}}
.nv-gate.ready .g-bar{display:none}.nv-gate.ready .g-go{display:inline-block}
.nv-gate .g-foot{position:absolute;bottom:5vh;left:0;right:0;font-size:clamp(9.5px,.75vw,11px);letter-spacing:.5em;text-transform:uppercase;color:#6d6d65}
.nv-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.nv-calm .nv-item .t,.nv-calm .nv-item::before,.nv-calm .nv-panel,.nv-calm .nv-sw i{transition-duration:.01s}.nv-calm .nv-item.flash .t{animation:none}.nv-calm .nv-gate .g-go,.nv-calm .nv-gate .g-bar::after{animation:none}
@media (max-width:820px),(max-aspect-ratio:1/1){
  .nv-col{width:100vw;padding:0 8vw 14vh;justify-content:flex-end}
  .nv-scrim{background:linear-gradient(0deg,rgba(2,2,2,.82) 0%,rgba(2,2,2,.55) 60%,rgba(2,2,2,0) 100%)}
  .nv-title{font-size:clamp(28px,10.5vw,64px)}.nv-list{margin-top:4vh}.nv-item{font-size:clamp(13px,3.4vw,18px)}
  .nv-diffbox{bottom:auto;top:max(3vh,calc(var(--nv-bar,0px) + 1.6vh));max-width:84vw}   /* a phone or portrait window: the menu fills the bottom, so the corner moves up */
  .nv-panel{width:100%}.nv-row{grid-template-columns:1fr minmax(90px,150px) 3em}.nv-foot{left:8vw}.nv-credits{max-height:36vh}
}
@media (prefers-reduced-motion:reduce){.nv-item .t,.nv-item::before,.nv-panel,.nv-sw i{transition-duration:.01s}.nv-item.flash .t,.nv-gate .g-go,.nv-gate .g-bar::after{animation:none}}
`;

interface CreditsFile { required?: Array<{ title?: string; authors?: string[]; license?: string; note?: string }>; courtesy?: Array<{ title?: string; authors?: string[]; license?: string }> }
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const niceLicense = (l = ''): string => l.replace(/^CC-BY-SA-(.*)$/, 'CC BY-SA $1').replace(/^CC-BY-([\d.]+)$/, 'CC BY $1').replace(/^CC0-1\.0$/, 'CC0');

export class MenuUI {
  readonly root: HTMLDivElement;
  readonly letters: number;
  /** The panel that is open, or null for the main list. */
  panel: PanelId | null = null;
  private readonly el: Record<string, HTMLElement> = {};
  private readonly items: HTMLElement[] = []; private readonly letterEls: HTMLElement[] = [];
  private sel = 0; private interactive = false; private saved = false; private chosenId: MenuItemId | null = null; private exiting = false; private gateOpen = true;
  private readonly cache = new Map<string, number | string>();
  private creditsLoaded = false;
  private readonly onKey: (e: KeyboardEvent) => void; private readonly onResize: () => void;

  private settings!: Settings;
  /** Replaced by the director once the game has loaded; until then the gate does nothing. */
  hooks: MenuHooks;
  constructor(hooks: MenuHooks = NO_HOOKS) {
    this.hooks = hooks;
    if (!document.getElementById('nv-style')) { const st = document.createElement('style'); st.id = 'nv-style'; st.textContent = CSS; document.head.appendChild(st); }
    const words = GAME_TITLE.split(' '), head = words.length > 1 ? words[0]! : '', main = (words.length > 1 ? words.slice(1) : words).join(' ');
    this.letters = GAME_TITLE.replace(/ /g, '').length;
    const letterSpans = (s: string): string => [...s].map((c) => (c === ' ' ? ' ' : `<span class="nv-l">${esc(c)}</span>`)).join('');
    const root = (this.root = document.createElement('div')); root.id = 'nv'; root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Main menu');
    root.innerHTML = `
      <div class="nv-vig" data-k="vig"></div><div class="nv-cover" data-k="cover"></div>
      <div class="nv-bar top" data-k="barTop"></div><div class="nv-bar bottom" data-k="barBottom"></div>
      <div class="nv-col" data-k="col">
        <div class="nv-scrim" data-k="scrim"></div>
        <div class="nv-eyebrow" data-k="eyebrow"><span>A psychological horror experience</span><i>V 1.0</i></div>
        <h1 class="nv-title" data-k="title" aria-label="${esc(GAME_TITLE)}">${head ? `<span class="nv-the" aria-hidden="true">${letterSpans(head)}</span>` : ''}<span aria-hidden="true">${letterSpans(main)}</span></h1>
        <div class="nv-tag" data-k="tagline">Some streets never let you leave.</div>
        <ul class="nv-list" role="menu" data-k="list">${ITEMS.map((it) => `<li class="nv-item${it.id === 'continue' ? ' off' : ''}" role="menuitem" data-id="${it.id}"${it.id === 'continue' ? ' aria-disabled="true"' : ''}><span class="t">${it.label}</span>${it.id === 'continue' ? '<small>No saved game</small>' : ''}</li>`).join('')}</ul>
        <div class="nv-panel" data-k="settings" role="dialog" aria-label="Settings"></div>
        <div class="nv-panel" data-k="credits" role="dialog" aria-label="Credits"></div>
      </div>
      <div class="nv-diffbox" data-k="diffbox" role="group" aria-labelledby="nv-diff-head">
        <div class="d-head"><span id="nv-diff-head">Difficulty</span><i aria-hidden="true">&larr; &rarr;</i></div>
        <div class="nv-seg" role="radiogroup" aria-labelledby="nv-diff-head" data-k="diffs">${LEVELS.map((l) => `<button type="button" role="radio" aria-checked="false" tabindex="-1" class="nv-diff" data-diff="${l.id}">${l.name}</button>`).join('')}</div>
        <div class="d-line" data-k="diffLine" aria-live="polite"></div>
        <div class="d-note">For a new game. Continue keeps its own.</div>
      </div>
      <div class="nv-foot" data-k="foot">Headphones recommended</div>
      <div class="nv-skip" data-k="skip">Press any key to skip</div>
      <div class="nv-exit" data-k="exit" role="dialog" aria-label="Exit"><span>You can close this tab</span><button type="button" data-k="exitBack">Return</button></div>
      <div class="nv-gate" data-k="gate"><div class="g-head">Headphones recommended</div><div class="g-bar"></div><button type="button" class="g-go" data-k="go">Click to begin</button><div class="g-foot">${esc(GAME_TITLE)}</div></div>
      <div class="nv-sr" aria-live="polite" data-k="live"></div>`;
    document.body.appendChild(root);
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => { this.el[e.dataset['k']!] = e; });
    this.items.push(...root.querySelectorAll<HTMLElement>('.nv-item')); this.letterEls.push(...root.querySelectorAll<HTMLElement>('.nv-title .nv-l'));

    this.items.forEach((li, i) => {
      li.addEventListener('pointerenter', () => { if (this.interactive && !this.panel) this.select(i, true); });
      li.addEventListener('click', () => { if (this.interactive && !this.panel) this.activate(i); });
    });
    this.el['diffs']!.querySelectorAll<HTMLButtonElement>('.nv-diff').forEach((b) => {
      b.addEventListener('click', () => { if (this.interactive) this.pickDifficulty(b.dataset['diff'] as Difficulty, true); });
      b.addEventListener('pointerenter', () => { if (this.interactive) this.hooks.sound('hover'); });
      b.addEventListener('keydown', (e) => { if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); if (this.interactive) { this.stepDifficulty(e.code === 'ArrowRight' ? 1 : -1); this.diffButton(this.settings.play.difficulty)?.focus({ preventScroll: true }); } } });
    });
    this.el['go']!.addEventListener('click', () => this.hooks.begin());
    this.el['exitBack']!.addEventListener('click', () => this.leaveExit());
    this.onKey = (e) => this.key(e); document.addEventListener('keydown', this.onKey);
    this.onResize = () => this.layout(); window.addEventListener('resize', this.onResize); this.layout();
    this.select(0, false); this.setInteractive(false);
  }
  /** Connect the player's settings (loaded after the gate is already on screen) and build the SETTINGS panel from them. */
  bind(settings: Settings): void { this.settings = settings; this.buildSettings(); this.setCalm(settings.camera.motion.reduceMotion); this.syncDifficulty(); }

  // ------------------------------------------------------------------------------------------------ the gate (loading, then "click to begin")
  gateReady(): void { this.el['gate']!.classList.add('ready'); this.el['go']!.focus({ preventScroll: true }); }
  /** Fade the gate away (the picture is already underneath, black), then remove it. */
  gateOut(ms = 1300): Promise<void> {
    const g = this.el['gate']!; this.gateOpen = false; g.style.transition = `opacity ${ms}ms ease`; g.style.opacity = '0'; g.style.pointerEvents = 'none';
    return new Promise((r) => setTimeout(() => { g.style.display = 'none'; r(); }, ms));
  }
  get gateVisible(): boolean { return this.gateOpen; }

  // ------------------------------------------------------------------------------------------------ per-frame state (only touches the DOM when something changed)
  set(f: MenuFrame): void {
    this.num('cover', f.cover, (v) => { this.el['cover']!.style.opacity = String(v); this.el['cover']!.style.display = v <= 0.002 ? 'none' : 'block'; });
    this.num('vig', f.vig, (v) => { this.el['vig']!.style.opacity = v.toFixed(3); });
    this.num('bars', f.bars, (v) => { const px = this.barPx * v; this.el['barTop']!.style.height = this.el['barBottom']!.style.height = px.toFixed(1) + 'px'; this.root.style.setProperty('--nv-bar', px.toFixed(1) + 'px'); });
    for (let i = 0; i < this.letterEls.length; i++) {
      const a = f.letters[i] ?? 0;
      this.num('l' + i, a, (v) => { const e = this.letterEls[i]!; e.style.opacity = v.toFixed(3); e.style.textShadow = v > 0.04 ? `0 0 ${(0.14 + v * 0.26).toFixed(2)}em rgba(226,170,102,${(0.36 * v).toFixed(3)})` : 'none'; });
    }
    this.num('tagline', f.tagline, (v) => { this.el['tagline']!.style.opacity = v.toFixed(3); });
    this.num('eyebrow', f.eyebrow, (v) => { this.el['eyebrow']!.style.opacity = v.toFixed(3); });
    this.num('scrim', f.menu, (v) => { this.el['scrim']!.style.opacity = Math.max(v, UNSEEN).toFixed(3); });
    this.num('foot', f.foot, (v) => { this.el['foot']!.style.opacity = Math.max(v, UNSEEN).toFixed(3); });
    this.num('skip', f.skip, (v) => { this.el['skip']!.style.opacity = v.toFixed(3); });
    this.num('diffbox', ramp(f.menu, 0.2, 0.8), (v) => { const d = this.el['diffbox']!; d.style.opacity = Math.max(v, UNSEEN).toFixed(3); d.classList.toggle('live', v > 0.6 && this.interactive); });
    this.items.forEach((li, i) => { const a = ramp(f.menu, i * 0.09, i * 0.09 + 0.55); this.num('i' + i, a, (v) => { li.style.opacity = Math.max(v, UNSEEN).toFixed(3); li.classList.toggle('live', v > 0.6 && this.interactive); }); });
  }
  private num(key: string, v: number, apply: (v: number) => void): void { const q = Math.round(v * 1000) / 1000; if (this.cache.get(key) === q) return; this.cache.set(key, q); apply(q); }

  /** Only in MENU_IDLE does the menu answer the mouse and the keyboard. */
  setInteractive(on: boolean): void {
    this.interactive = on; this.root.querySelector('.nv-col')!.setAttribute('aria-hidden', on ? 'false' : 'true');
    this.items.forEach((li) => li.classList.toggle('live', on && Number(li.style.opacity || 0) > 0.6));
    for (const k of ['settings', 'credits']) (this.el[k]!.style as CSSStyleDeclaration).pointerEvents = on ? 'auto' : 'none';
    const d = this.el['diffbox']!; d.classList.toggle('live', on && Number(d.style.opacity || 0) > 0.6); d.setAttribute('aria-hidden', on ? 'false' : 'true');
  }
  /** NEW GAME has been chosen: that line brightens, k = 0..1 (the others stay as they are). */
  chosen(id: MenuItemId | null, k: number): void {
    if (id !== this.chosenId) { this.items.forEach((li) => { li.classList.remove('chosen'); li.style.color = ''; (li.firstElementChild as HTMLElement).style.textShadow = ''; }); this.chosenId = id; }
    if (!id) return; const li = this.items[ITEMS.findIndex((x) => x.id === id)]!; li.classList.add('chosen', 'sel'); const t = li.firstElementChild as HTMLElement;
    t.style.color = `rgb(${Math.round(243 + 12 * k)},${Math.round(240 + 15 * k)},${Math.round(230 + 25 * k)})`; t.style.textShadow = `0 0 ${(6 + 14 * k).toFixed(1)}px rgba(255,236,206,${(0.55 * k).toFixed(3)})`;
  }
  /** Another screen (the antagonist studio) has the picture: the menu is put away, not torn down. */
  away(on: boolean): void { this.root.style.display = on ? 'none' : ''; }
  setCalm(on: boolean): void { this.root.classList.toggle('nv-calm', on); }
  announce(text: string): void { this.el['live']!.textContent = ''; setTimeout(() => { this.el['live']!.textContent = text; }, 30); }

  // ------------------------------------------------------------------------------------------------ selection and activation
  get selected(): MenuItemId { return ITEMS[this.sel]!.id; }
  private select(i: number, hover: boolean): void {
    const n = ITEMS.length, k = (i + n) % n; const changed = k !== this.sel || !this.items[k]!.classList.contains('sel');
    this.sel = k; this.items.forEach((li, j) => li.classList.toggle('sel', j === k)); if (hover && changed && this.interactive) this.hooks.sound('hover');
  }
  /** Programmatic "choose this item" (keyboard Enter, a click, or the test API). */
  activate(i: number): void {
    const it = ITEMS[i]; if (!it || !this.interactive || this.panel) return; this.select(i, false);
    switch (it.id) {
      case 'new': this.hooks.sound('confirm'); this.hooks.activate('new'); break;
      case 'continue': if (this.saved) { this.hooks.sound('confirm'); this.hooks.activate('continue'); break; } else { this.hooks.sound('denied'); const li = this.items[i]!; li.classList.remove('flash'); void li.offsetWidth; li.classList.add('flash'); setTimeout(() => li.classList.remove('flash'), 1800); this.announce('No saved game.'); break; }
      case 'protagonists': case 'antagonists': this.hooks.sound('confirm'); this.hooks.activate(it.id); break;
      case 'settings': this.openPanel('settings'); break;
      case 'credits': this.openPanel('credits'); break;
      case 'exit': this.hooks.sound('back'); this.hooks.activate('exit'); break;
    }
  }
  activateId(id: MenuItemId): void { this.activate(ITEMS.findIndex((x) => x.id === id)); }
  /**
   * CONTINUE is offered when there is a saved run: `line` is what it says beside it ("Normal · The Survivor · 5 min ago") and it is the item selected first.
   * null puts it back to dimmed, "No saved game".
   */
  setContinue(line: string | null): void {
    const i = ITEMS.findIndex((x) => x.id === 'continue'), li = this.items[i]!; this.saved = line !== null; this.el['diffbox']!.classList.toggle('saved', this.saved);
    li.classList.toggle('off', !this.saved); li.classList.toggle('saved', this.saved);
    if (this.saved) li.removeAttribute('aria-disabled'); else li.setAttribute('aria-disabled', 'true');
    let small = li.querySelector('small'); if (!small) { small = document.createElement('small'); li.appendChild(small); }
    small.textContent = line ?? 'No saved game';
    if (this.saved && this.sel === 0) this.select(i, false);
  }
  get canContinue(): boolean { return this.saved; }

  private key(e: KeyboardEvent): void {
    if (this.exiting) { if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'Space') { e.preventDefault(); this.leaveExit(); } return; }
    if (this.gateOpen) { if ((e.code === 'Enter' || e.code === 'Space') && this.el['gate']!.classList.contains('ready')) { e.preventDefault(); this.hooks.begin(); } return; }
    if (!this.interactive || e.ctrlKey || e.altKey || e.metaKey) return;
    if (this.panel) { if (e.code === 'Escape') { e.preventDefault(); this.closePanel(true); } return; }
    if ((e.code === 'Enter' || e.code === 'Space') && (document.activeElement as HTMLElement | null)?.closest?.('.nv-diffbox')) return;   // the corner's own buttons take Enter and Space
    switch (e.code) {
      case 'ArrowDown': case 'KeyS': e.preventDefault(); this.select(this.sel + 1, true); break;
      case 'ArrowUp': case 'KeyW': e.preventDefault(); this.select(this.sel - 1, true); break;
      case 'Home': e.preventDefault(); this.select(0, true); break;
      case 'End': e.preventDefault(); this.select(ITEMS.length - 1, true); break;
      case 'ArrowLeft': case 'KeyA': e.preventDefault(); this.stepDifficulty(-1); break;
      case 'ArrowRight': case 'KeyD': e.preventDefault(); this.stepDifficulty(1); break;
      case 'Enter': case 'Space': e.preventDefault(); if (!e.repeat) this.activate(this.sel); break;
    }
  }

  // ------------------------------------------------------------------------------------------------ panels
  openPanel(which: PanelId): void {
    if (this.panel) return; this.panel = which; this.hooks.sound('open');
    if (which === 'credits') void this.loadCredits(); else this.syncSettings();
    this.root.classList.add('panel-open'); this.el['list']!.style.display = 'none'; const p = this.el[which]!; p.style.display = 'block'; void p.offsetWidth; p.classList.add('show');
    const first = p.querySelector<HTMLElement>('input,button'); first?.focus({ preventScroll: true });
    this.announce(which === 'settings' ? 'Settings' : 'Credits');
  }
  closePanel(viaKey = false): void {
    const which = this.panel; if (!which) return; this.hooks.sound(viaKey ? 'close' : 'back'); this.panel = null; this.root.classList.remove('panel-open');
    const p = this.el[which]!; p.classList.remove('show'); p.style.opacity = ''; setTimeout(() => { if (this.panel === null) { p.style.display = 'none'; this.el['list']!.style.display = ''; } }, 120);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  // ------------------------------------------------------------------------------------------------ difficulty: always on show in the bottom right corner (top right on a phone) (NEW GAME starts at once)
  /** The difficulty a NEW GAME starts at (what the corner shows). */
  get difficulty(): Difficulty { return this.settings.play.difficulty; }
  private diffButton(d: Difficulty): HTMLButtonElement | null { return this.el['diffs']!.querySelector<HTMLButtonElement>(`[data-diff="${d}"]`); }
  /** Choose a difficulty (a click, the arrow keys, or the test API): stored and saved at once, said aloud for a screen reader. */
  pickDifficulty(d: Difficulty, viaPointer = false): void {
    if (!this.settings || !LEVELS.some((l) => l.id === d)) return;
    const changed = this.settings.play.difficulty !== d; this.settings.play.difficulty = d; this.syncDifficulty();
    if (!changed) return; this.hooks.sound('select'); this.hooks.settingsChanged('view');                 // (which also saves it)
    const l = level(d); this.announce(`Difficulty ${l.name}. ${l.line}`); if (viaPointer) this.diffButton(d)?.focus({ preventScroll: true });
  }
  /** One step easier (-1) or harder (+1); it stops at the ends rather than wrapping round from Extreme to Easy. */
  stepDifficulty(dir: 1 | -1): void {
    if (!this.settings) return; const to = stepLevel(this.settings.play.difficulty, dir);
    if (!to) { this.hooks.sound('denied'); return; } this.pickDifficulty(to);
  }
  /** Show the stored difficulty in the corner. */
  syncDifficulty(): void {
    if (!this.settings) return; const d = this.settings.play.difficulty;
    this.el['diffs']!.querySelectorAll<HTMLButtonElement>('.nv-diff').forEach((b) => { const on = b.dataset['diff'] === d; b.setAttribute('aria-checked', String(on)); b.setAttribute('aria-pressed', String(on)); b.tabIndex = on ? 0 : -1; });
    this.el['diffLine']!.textContent = level(d).line;
  }

  private backButton(): string { return '<div class="nv-backwrap"><button type="button" class="nv-item nv-backitem" data-back="1"><span class="t">Back</span></button></div>'; }
  private buildSettings(): void {
    const s = this.settings, p = this.el['settings']!;
    const slider = (id: string, label: string, v: number): string => `<div class="nv-row"><label for="nv-${id}">${label}</label><input id="nv-${id}" type="range" min="0" max="100" step="1" value="${v}"><span class="v" id="nv-${id}-v">${v}</span></div>`;
    const toggle = (id: string, label: string, hint: string, on: boolean): string => `<div class="nv-row toggle"><label for="nv-${id}">${label}<small>${hint}</small></label><button type="button" class="nv-sw" id="nv-${id}" role="switch" aria-checked="${on}"><i></i></button></div>`;
    p.innerHTML = `<h2>Settings</h2>
      <div class="nv-sec">Sound</div>${slider('master', 'Master', s.audio.master)}${slider('ui', 'Interface', s.audio.ui)}${slider('ambience', 'Ambience', s.audio.ambience)}${slider('music', 'Music', s.audio.music)}
      <div class="nv-sec">Comfort</div>${toggle('motion', 'Reduce camera motion', 'a calmer opening, no sway', s.camera.motion.reduceMotion)}${toggle('flash', 'Reduced flashing', 'no flicker in the lights', s.accessibility.reducedFlashing)}${toggle('captions', 'Captions', 'what is said, as text', s.accessibility.captions)}
      <div class="nv-sec">Graphics</div><div class="nv-row"><span>View</span><div class="nv-seg wide" id="nv-view">${([['first', 'First person'], ['third', 'Third person']] as const).map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="false">${t}</button>`).join('')}</div></div>
      <div class="nv-row"><span>Quality</span><div class="nv-seg" id="nv-preset">${(['low', 'medium', 'high'] as const).map((q) => `<button type="button" data-q="${q}" aria-pressed="false">${q}</button>`).join('')}</div></div>
      ${this.backButton()}`;
    for (const k of ['master', 'ui', 'ambience', 'music'] as const) {
      const input = p.querySelector<HTMLInputElement>(`#nv-${k}`)!, out = p.querySelector<HTMLElement>(`#nv-${k}-v`)!;
      const paint = (): void => { input.style.setProperty('--p', input.value + '%'); out.textContent = input.value; };
      paint(); input.addEventListener('input', () => { s.audio[k] = Number(input.value); paint(); this.hooks.sound('detent', Number(input.value) / 100); this.hooks.settingsChanged('audio'); });
    }
    const flip = (id: string, get: () => boolean, set: (v: boolean) => void, what: 'motion' | 'flashing' | 'view'): void => {
      const b = p.querySelector<HTMLElement>(`#nv-${id}`)!; b.addEventListener('click', () => { const v = !get(); set(v); b.setAttribute('aria-checked', String(v)); this.hooks.sound(v ? 'toggleOn' : 'toggleOff'); this.hooks.settingsChanged(what); });
    };
    flip('motion', () => s.camera.motion.reduceMotion, (v) => { s.camera.motion.reduceMotion = v; this.setCalm(v); }, 'motion'); flip('flash', () => s.accessibility.reducedFlashing, (v) => { s.accessibility.reducedFlashing = v; }, 'flashing'); flip('captions', () => s.accessibility.captions, (v) => { s.accessibility.captions = v; }, 'view');
    p.querySelectorAll<HTMLElement>('#nv-preset button').forEach((b) => b.addEventListener('click', () => { const q = b.dataset['q'] as 'low' | 'medium' | 'high'; if (s.graphics.preset === q) return; this.hooks.sound('select'); this.hooks.presetChosen(q); this.syncSettings(); }));
    p.querySelectorAll<HTMLElement>('#nv-view button').forEach((b) => b.addEventListener('click', () => { const v = b.dataset['v'] as 'first' | 'third'; if (s.camera.view === v) return; s.camera.view = v; this.hooks.sound('select'); this.hooks.settingsChanged('view'); this.syncSettings(); }));
    this.wireBack(p);
  }
  private wireBack(p: HTMLElement): void { const b = p.querySelector<HTMLElement>('[data-back]')!; b.addEventListener('click', () => this.closePanel()); b.addEventListener('pointerenter', () => this.hooks.sound('hover')); }
  /** Show the stored settings in the panel's controls. */
  syncSettings(): void {
    const s = this.settings, p = this.el['settings']!;
    for (const k of ['master', 'ui', 'ambience', 'music'] as const) { const i = p.querySelector<HTMLInputElement>(`#nv-${k}`)!; i.value = String(s.audio[k]); i.style.setProperty('--p', i.value + '%'); p.querySelector<HTMLElement>(`#nv-${k}-v`)!.textContent = i.value; }
    p.querySelector('#nv-motion')!.setAttribute('aria-checked', String(s.camera.motion.reduceMotion)); p.querySelector('#nv-flash')!.setAttribute('aria-checked', String(s.accessibility.reducedFlashing)); p.querySelector('#nv-captions')!.setAttribute('aria-checked', String(s.accessibility.captions));
    p.querySelectorAll<HTMLElement>('#nv-preset button').forEach((b) => b.setAttribute('aria-pressed', String(s.graphics.preset === b.dataset['q'])));
    p.querySelectorAll<HTMLElement>('#nv-view button').forEach((b) => b.setAttribute('aria-pressed', String(s.camera.view === b.dataset['v'])));
  }
  private async loadCredits(): Promise<void> {
    const p = this.el['credits']!; if (!this.creditsLoaded) {
      p.innerHTML = `<h2>Credits</h2><div class="nv-credits" tabindex="0" id="nv-credit-list"><p><span>Reading the list...</span></p></div>${this.backButton()}`;
      this.wireBack(p);
      let data: CreditsFile = {}; try { const r = await fetch('credits.json', { cache: 'no-cache' }); if (r.ok) data = (await r.json()) as CreditsFile; } catch { /* offline: the file ships with the game, so this is a dev-only miss */ }
      const entry = (c: { title?: string; authors?: string[]; license?: string; note?: string }): string => `<p><b>${esc(c.title ?? '')}</b> <span>by ${esc((c.authors ?? []).join(', ') || 'unknown')} &middot; ${esc(niceLicense(c.license))}${c.note ? `<br>${esc(c.note)}` : ''}</span></p>`;
      const req = data.required ?? [], cour = data.courtesy ?? [];
      p.querySelector('#nv-credit-list')!.innerHTML = `<h3>${esc(GAME_TITLE)}</h3><p>A game about a street that does not end. Every sound in the menus and the opening is generated live; none is a recording.</p>`
        + (req.length ? `<h3>Models and materials, with thanks</h3>${req.map(entry).join('')}` : '') + (cour.length ? `<h3>Also used, freely given</h3>${cour.map(entry).join('')}` : '') + `<h3>Built with</h3><p>three.js &middot; TypeScript &middot; Vite</p>`;
      this.creditsLoaded = true;
    }
  }

  // ------------------------------------------------------------------------------------------------ exit
  showExit(): void { this.exiting = true; this.el['exit']!.classList.add('show'); this.setInteractive(false); this.el['exitBack']!.focus({ preventScroll: true }); }
  private leaveExit(): void { if (!this.exiting) return; this.exiting = false; this.el['exit']!.classList.remove('show'); this.hooks.sound('close'); this.hooks.returned(); }
  get exitVisible(): boolean { return this.exiting; }

  // ------------------------------------------------------------------------------------------------ layout
  private barPx = 0;
  private layout(): void { const w = window.innerWidth, h = window.innerHeight; this.barPx = Math.max(0, (h - w / 2.39) / 2); this.cache.delete('bars'); }

  dispose(): void { document.removeEventListener('keydown', this.onKey); window.removeEventListener('resize', this.onResize); this.root.remove(); }
}
