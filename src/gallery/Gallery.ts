/**
 * The studio: who is in the game (and who is coming), each of their forms and animations, seen from any side. It has its own scene and camera and is drawn by the
 * game's picture pipeline in place of the street (LabApp.frame asks `open`), so nothing in the street is touched. Opened from the main menu for the antagonists,
 * or for the protagonists, where the one you play is chosen.
 */
import { Group, PerspectiveCamera, PMREMGenerator, Vector3, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { HumanAnimator } from '../characters/animation/HumanAnimator';
import type { LookHandle, LookParams } from '../characters/CharacterLook';
import { CharacterModel } from '../characters/CharacterModel';
import { PROP } from '../hunt/armSaw';
import { armedModel } from '../hunt/HuntHost';
import { SawFx } from '../hunt/SawFx';
import { SurvivorFigure } from '../hunt/SurvivorFigure';
import { applySawPose, easePose, restPose, type SawPose } from '../hunt/sawPose';
import type { SawBar } from '../hunt/splitWelds';
import type { LabApp } from '../lab/LabApp';
import { PROTAGONISTS } from '../player/protagonists';
import { PLAYERS, ROSTER, type Antagonist, type Form, type Move, type SawAct } from './roster';
import { HollowPose, hollowRest } from '../characters/animation/HollowPose';
import { HOLLOW_MODEL } from '../hunt/hollow';
import { buildStudio, type StudioSet } from './studioSet';
import { chooseHollowFace, hasHollowFace, hollowFaceProblem, onHollowFaceChange, removeHollowFace } from '../characters/hollowFace/HollowFace';

export type StudioMode = 'antagonists' | 'protagonists';
/** someone standing in the light: a monster, or one of the people you can play */
interface Shown { root: Object3D; animator: HumanAnimator | null; fx: SawFx | null; setStyle(name: string): void; step(camera: PerspectiveCamera, dt: number, move: Move, at: Group, t: number): void }

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const bump = (u: number): number => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);

/** The saw move `t` seconds after it began: writes how she holds it and returns how hard the engine turns. The beats are the hunt's own (hunt/Hunt.ts). */
export function sawAct(kind: SawAct, t: number, p: SawPose): number {
  Object.assign(p, restPose());
  if (kind === 'start') {
    const u = t % 5.5, on = u >= 2.25 && u < 4.7, revs = bump((u - 2.65) / 0.5) + bump((u - 3.2) / 0.5);
    for (const at of [0.25, 1.05, 1.95]) p.yank = Math.max(p.yank, bump((u - at) / 0.42));
    p.shake = on ? 0.35 + 0.6 * revs : p.yank * 0.4; p.lift = u > 2.5 && u < 4.7 ? 0.45 + 0.25 * revs : 0; return on ? 0.18 + 0.8 * revs : 0;
  }
  if (kind === 'stalk') { const b = bump((t % 4.5) / 0.8); p.lift = 0.3 + 0.2 * b; p.lean = 3; p.shake = 0.35 + 0.5 * b; return 0.16 + 0.7 * b; }
  if (kind === 'charge') { p.lift = 1; p.lean = 11; p.shake = 0.8; return 1; }
  if (kind === 'strike') {
    const u = t % 3.6;
    if (u < 0.75) { const k = clamp(u / 0.55, 0, 1); p.lift = 0.5 + 1.5 * k; p.twist = 28 * k; p.lean = -4 * k; p.shake = 1; return 1; }
    if (u < 1.05) { p.lift = -0.35; p.twist = -34; p.lean = 22; p.shake = 0.9; return 1; }
    const k = clamp((u - 1.05) / 1.3, 0, 1); p.lift = -0.2 + 0.5 * k; p.twist = -20 * (1 - k); p.lean = 18 * (1 - k); p.shake = 0.45; return 0.3;
  }
  return 0;
}

// nothing but words floating in the dark: no panels, no boxes
const CSS = `
.gl-root{position:fixed;inset:0;z-index:60;display:none;font:400 13px/1.4 "Bahnschrift","Segoe UI",system-ui,sans-serif;color:#cfcfc6;user-select:none;-webkit-font-smoothing:antialiased}
.gl-root.on{display:block}
.gl-drag{position:absolute;inset:0;cursor:grab;touch-action:none}.gl-drag:active{cursor:grabbing}
.gl-root button{font:inherit;background:none;border:0;padding:.55em .2em;cursor:pointer;color:#6f6e66;letter-spacing:.34em;text-transform:uppercase;text-shadow:0 0 10px #000,0 0 3px #000;transition:color .3s,letter-spacing .4s}
.gl-root button:hover,.gl-root button:focus-visible{color:#d8d5ca;outline:none}
.gl-root button.sel{color:#f3f0e6;letter-spacing:.42em}
.gl-root button.sel::after{content:"";display:block;width:22px;height:1px;margin-top:.55em;background:#8c241c}
.gl-root button:disabled{cursor:default;color:#3f3f3a}
.gl-words{position:absolute;top:50%;transform:translateY(-58%);display:flex;flex-direction:column;gap:.9vh;pointer-events:none}
.gl-words button{pointer-events:auto;animation:gl-float 7s ease-in-out infinite}
.gl-words.left{left:5vw;align-items:flex-start}.gl-words.right{right:5vw;align-items:flex-end;text-align:right}
.gl-words.right button.sel::after{margin-left:auto}
@keyframes gl-float{0%,100%{translate:0 -3px}50%{translate:0 3px}}
@media (prefers-reduced-motion:reduce){.gl-words button{animation:none}}
.gl-name{position:absolute;left:0;right:0;bottom:6.5vh;display:flex;justify-content:center;align-items:center;gap:2.2vw;pointer-events:none;text-shadow:0 0 14px #000,0 0 4px #000}
.gl-name>div{min-width:min(52vw,520px);text-align:center}
.gl-name b{display:block;font:400 clamp(22px,2.6vw,40px)/1 "Iowan Old Style","Palatino Linotype",Georgia,serif;letter-spacing:.2em;text-transform:uppercase;color:#ece8dc}
.gl-name span{display:block;margin-top:.9em;font-size:11px;letter-spacing:.38em;text-transform:uppercase;color:#85857c}
.gl-root .gl-name button{pointer-events:auto;font-size:30px;letter-spacing:0;line-height:1}
.gl-root.near .gl-name,.gl-root.near .gl-hint{opacity:.16}.gl-name,.gl-hint{transition:opacity .4s}
.gl-back{position:absolute;left:5vw;bottom:5vh}.gl-play{position:absolute;right:5vw;bottom:5vh}.gl-pick{position:absolute;right:5vw;bottom:calc(5vh + 46px)}
.gl-face{position:absolute;right:5vw;bottom:calc(5vh + 92px);display:flex;flex-direction:column;align-items:flex-end;gap:.1em;max-width:min(40vw,360px);text-align:right}
.gl-face input{display:none}
.gl-face p{margin:.3em 0 0;font-size:10.5px;letter-spacing:.12em;line-height:1.5;color:#85857c;text-shadow:0 0 10px #000,0 0 3px #000}
.gl-face p.bad{color:#b4584e}
.gl-hint{position:absolute;left:0;right:0;bottom:1.8vh;text-align:center;font-size:9.5px;letter-spacing:.32em;text-transform:uppercase;color:#47473f;pointer-events:none}
.gl-load{position:absolute;left:0;right:0;top:44%;text-align:center;letter-spacing:.46em;text-transform:uppercase;color:#6f6e66;pointer-events:none}
`;

export class Gallery {
  open = false;
  private readonly camera = new PerspectiveCamera(38, 1, 0.05, 60);
  private readonly anchor = new Group();
  private set: StudioSet | null = null;
  private env: Texture | null = null;
  private readonly models = new Map<string, Promise<Shown>>();
  private shown: Shown | null = null;
  private mode: StudioMode = 'antagonists'; private roster: readonly Antagonist[] = ROSTER; private who = 0; private antagonist = 0; private form = 0; private moveAt = 0; private move: Move | null = null;
  private clock = 0; private t = 0; private angle = -Math.PI / 2; private token = 0;
  private readonly live = restPose(); private readonly want = restPose(); private rev = 0; private readonly gaze = new Vector3();
  // the free view: around her, up and down, near and far
  private yaw = 0; private pitch = 0.05; private dist = 4.3; private lift = 0; private readonly target = new Vector3(0, 0.98, 0); private fresh = true;
  private saved: { atmosphere: LabApp['renderer']['atmosphere']; maxEv: number } | null = null;
  private onClose: (() => void) | null = null;
  private onPlay: (() => void) | null = null;
  private readonly root: HTMLDivElement;

  constructor(private readonly app: LabApp) {
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    const root = (this.root = document.createElement('div')); root.className = 'gl-root'; root.dataset['gallery'] = 'root';
    root.innerHTML = `<div class="gl-drag"></div><div class="gl-words left" data-k="forms"></div><div class="gl-words right" data-k="moves"></div>
      <div class="gl-name"><button type="button" class="gl-prev" aria-label="Previous">&#8249;</button><div aria-live="polite"><b></b><span></span></div><button type="button" class="gl-next" aria-label="Next">&#8250;</button></div>
      <div class="gl-load"></div><button type="button" class="gl-back">Back</button><button type="button" class="gl-play">Play as her</button><button type="button" class="gl-pick">Choose</button>
      <div class="gl-face" data-k="face"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif" aria-label="A picture for his face"><button type="button" class="gl-face-pick">Give him a face</button><button type="button" class="gl-face-off">His own face</button><p aria-live="polite"></p></div>
      <div class="gl-hint"></div>`;
    document.body.appendChild(root);
    this.q('.gl-back').addEventListener('click', () => this.close());
    this.q('.gl-play').addEventListener('click', () => {
      if (this.mode === 'protagonists') { this.app.settings.play.protagonist = this.roster[this.who]!.id; this.app.applyAll(); this.button(); return; }
      const play = this.onPlay; if (!play) return; this.onClose = null; this.close(); play();
    });
    // antagonists: who hunts you in a new game (Settings play.antagonist, read by the hunt when a run begins: hunt/hollow.ts)
    this.q('.gl-pick').addEventListener('click', () => { const a = this.roster[this.who]; if (this.mode !== 'antagonists' || !a?.hunts) return; this.app.settings.play.antagonist = a.id === 'hollow' ? 'hollow' : 'huntress'; this.app.applyAll(); this.button(); });
    // the Hollow: a picture from the player's own device, taped to a cardboard box over his head (characters/hollowFace): kept in this browser only, never sent anywhere
    const file = this.q<HTMLInputElement>('.gl-face input'), note = this.q('.gl-face p');
    const say = (text: string, bad = false): void => { note.textContent = text; note.classList.toggle('bad', bad); };
    this.q('.gl-face-pick').addEventListener('click', () => { file.value = ''; file.click(); });
    file.addEventListener('change', () => {
      const f = file.files?.[0]; if (!f) return; say('Developing…');
      void chooseHollowFace(f).then(({ problem, kept }) => { if (problem) say(hollowFaceProblem(problem), true); else say(kept ? 'Kept in this browser only. Nothing is sent anywhere.' : 'On him for now. This browser would not keep it for next time.'); this.button(); });
    });
    this.q('.gl-face-off').addEventListener('click', () => { void removeHollowFace().then(() => { say('His own face again. The picture is deleted from this browser.'); this.button(); }); });
    onHollowFaceChange(() => this.button());
    this.q('.gl-prev').addEventListener('click', () => this.cycle(-1)); this.q('.gl-next').addEventListener('click', () => this.cycle(1));
    const drag = this.q('.gl-drag'); let held = -1;
    drag.addEventListener('pointerdown', (e) => { held = e.pointerId; drag.setPointerCapture(e.pointerId); });
    drag.addEventListener('pointerup', () => { held = -1; }); drag.addEventListener('pointercancel', () => { held = -1; });
    drag.addEventListener('pointermove', (e) => {
      if (held !== e.pointerId) return;
      if (e.buttons & 2) this.lift = clamp(this.lift + e.movementY * 0.0007 * this.dist, -0.8, 0.8);
      else { this.yaw -= e.movementX * 0.007; this.pitch = clamp(this.pitch + e.movementY * 0.004, -0.14, 1.05); }
    });
    drag.addEventListener('wheel', (e) => { e.preventDefault(); this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.0011), 0.75, 5.6 * Math.max(1, (this.roster[this.who]?.height ?? 1.7) / 1.7)); }, { passive: false });
    drag.addEventListener('contextmenu', (e) => e.preventDefault());
    this.anchor.name = 'gallery-anchor';
  }

  private q<T extends HTMLElement = HTMLElement>(s: string): T { return this.root.querySelector<T>(s)!; }
  /** while the studio is up, keys are its own: the menu underneath must not act on them */
  private readonly key = (e: KeyboardEvent): void => {
    e.stopPropagation();
    if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); this.close(); } else if (e.code === 'ArrowLeft') this.cycle(-1); else if (e.code === 'ArrowRight') this.cycle(1);
    else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); const n = this.roster[this.who]!.forms[this.form]?.moves.length ?? 0; if (n) this.pick(this.who, this.form, (this.moveAt + (e.code === 'ArrowUp' ? n - 1 : 1)) % n); }
    else if (e.code === 'Space') { e.preventDefault(); const n = this.roster[this.who]!.forms.length; if (n) this.pick(this.who, (this.form + 1) % n, 0); }
  };

  show(onClose?: () => void, onPlay?: () => void, mode: StudioMode = 'antagonists'): void {
    if (this.open) return;
    const r = this.app.renderer; this.onClose = onClose ?? null; this.onPlay = onPlay ?? null;
    if (this.mode === 'antagonists') this.antagonist = this.who;
    this.mode = mode; this.roster = mode === 'protagonists' ? PLAYERS : ROSTER; this.form = 0; this.moveAt = 0;
    this.who = mode === 'protagonists' ? Math.max(0, PLAYERS.findIndex((p) => p.id === this.app.settings.play.protagonist && p.forms.length)) : this.antagonist;
    if (this.shown) { this.shown.root.visible = false; this.shown = null; }
    this.q('.gl-hint').innerHTML = `&#8592; &#8594; who &middot; &#8593; &#8595; pose${mode === 'antagonists' ? ' &middot; space form' : ''} &middot; drag to turn &middot; scroll to zoom &middot; esc back`;
    if (!this.set) {
      this.set = buildStudio(); this.set.scene.add(this.anchor);
      const gen = new PMREMGenerator(r.gl); this.env = gen.fromScene(new RoomEnvironment(), 0.04).texture; gen.dispose(); this.set.scene.environment = this.env; this.set.scene.environmentIntensity = 0.015;      // (only so that the steel of the saw has something to catch)
    }
    this.saved = { atmosphere: r.atmosphere, maxEv: r.maxEv }; r.atmosphere = null; r.maxEv = 0;    // no street haze indoors, and the dark is left dark (the meter would otherwise lift it to grey)
    this.open = true; this.fresh = true; this.yaw = 0; this.pitch = 0.05; this.dist = 4.3; this.lift = 0;
    this.root.classList.add('on'); window.addEventListener('keydown', this.key, true);
    this.pick(this.who, this.form, this.moveAt); this.q('.gl-back').focus({ preventScroll: true });
  }

  close(): void {
    if (!this.open) return;
    this.open = false; this.root.classList.remove('on'); window.removeEventListener('keydown', this.key, true);
    const r = this.app.renderer; if (this.saved) { r.atmosphere = this.saved.atmosphere; r.maxEv = this.saved.maxEv; this.saved = null; }
    const done = this.onClose; this.onClose = null; done?.();
  }

  private cycle(by: number): void { this.pick((this.who + by + this.roster.length) % this.roster.length, 0, 0); }

  /** bottom right: play as her (the Huntress), or choose this person */
  private button(): void {
    const b = this.q<HTMLButtonElement>('.gl-play'), a = this.roster[this.who]!, chosen = this.mode === 'protagonists' && this.app.settings.play.protagonist === a.id;
    b.textContent = this.mode === 'antagonists' ? 'Play as her' : chosen ? 'Chosen' : 'Choose';
    b.disabled = chosen; b.classList.toggle('sel', chosen);
    b.style.display = a.forms.length && (this.mode === 'protagonists' || (this.onPlay && a.id === 'huntress')) ? '' : 'none';   // (playing as him is not built: only she can be played)
    const k = this.q<HTMLButtonElement>('.gl-pick'), hunts = this.mode === 'antagonists' && !!a.hunts && a.forms.length > 0, mine = hunts && this.app.settings.play.antagonist === (a.id === 'hollow' ? 'hollow' : 'huntress');
    k.style.display = hunts ? '' : 'none'; k.textContent = mine ? 'Hunts you' : 'Choose'; k.disabled = mine; k.classList.toggle('sel', mine);
    k.title = 'Who hunts you in a new game';
    const face = this.q('.gl-face'), his = this.mode === 'antagonists' && a.id === 'hollow' && a.forms.length > 0;
    face.style.display = his ? '' : 'none'; this.q<HTMLButtonElement>('.gl-face-pick').textContent = hasHollowFace() ? 'Another face' : 'Give him a face';
    this.q('.gl-face-off').style.display = his && hasHollowFace() ? '' : 'none';
    if (!his) { const p = this.q('.gl-face p'); p.textContent = ''; p.classList.remove('bad'); }
  }

  /** their street shading is made to survive the torch; here the one lamp is allowed to light them, with next to nothing filling the shadows */
  private relight(root: Object3D, more: Partial<LookParams> = {}): void {
    root.traverse((o) => { const look = ((o as Mesh).material as Material | undefined)?.userData['charLook'] as LookHandle | undefined; if (look) { Object.assign(look.params, { torch: 0.56, knee: 0.34, room: 0.34, fill: 0.25, rim: 0.05 }, more); look.sync(); } });
  }

  private async person(model: string): Promise<Shown> {
    const build = PROTAGONISTS.find((p) => p.model === model)?.build;
    const figure = new SurvivorFigure(await this.app.loader.model(model), this.set!.scene, this.app.lab.atmosphere, { lights: false, build, look: { sweat: 0, hairShade: 1 } });
    figure.root.visible = false;
    // pale skin and a white top under one hard lamp glare on top and go black underneath: less of the lamp, and a warm bounce off the boards
    this.relight(figure.root, { torch: 0.4, fill: 1.1, sky: [0.06, 0.056, 0.052], ground: [0.17, 0.13, 0.1] });
    figure.root.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m && /shirt/i.test(m.name)) m.color.multiplyScalar(0.55); });
    return { root: figure.root, animator: figure.animator, fx: null, setStyle: () => {}, step: (camera, dt, move, at, t) => {
      figure.animator.gaze = move.gaze !== false && move.speed === 0 ? camera.getWorldPosition(this.gaze) : null;
      figure.update(dt, { x: at.position.x, y: 0, z: at.position.z, yaw: at.rotation.y, speed: move.speed, state: move.pose ?? 'walk', t, torch: false });
    } };
  }

  private load(form: Form): Promise<Shown> {
    const model = form.model, key = form.playable ? `player:${model}` : model;
    let p = this.models.get(key);
    if (!p) {
      p = form.playable ? this.person(model) : (async (): Promise<Shown> => {
        const m = model === 'armed' ? await armedModel(this.app) : new CharacterModel(await this.app.stage.scene(model), undefined, model === HOLLOW_MODEL ? 'hollow' : 'calm');
        m.root.visible = false; this.anchor.add(m.root);
        this.relight(m.root);
        let fx: SawFx | null = null;
        const anim = m.animator;
        if (model === 'armed' && anim?.rig.has('Chainsaw')) {
          const saw = anim.rig.get('Chainsaw'), bar = saw.userData['bar'] as SawBar | null | undefined;
          if (bar) fx = new SawFx(saw, bar, new Group());         // the chain runs; the exhaust is left out (indoors it hangs as a grey lump)
          anim.overlay = (rig) => applySawPose(rig, this.live, this.clock);
        }
        if (model === HOLLOW_MODEL && anim) {                                                       // his pose layer, as the move asks (watching, the pause, the reach)
          const pose = new HollowPose(7), st = hollowRest();
          anim.overlay = (rig, dt) => { const want = { ...hollowRest(), ...(this.move?.hollow ?? {}) }, k = Math.min(1, dt * 4); st.reach += (want.reach - st.reach) * k; st.pause += (want.pause - st.pause) * k; st.hunt += (want.hunt - st.hunt) * k; st.still += ((this.move && this.move.speed > 0 ? 0 : 1) - st.still) * k; pose.apply(rig, st, dt); };
        }
        return { root: m.root, animator: m.animator, fx, setStyle: (name) => m.setStyle(name), step: (camera, dt, move) => { if (m.animator) m.animator.speed = move.speed; m.update(camera, dt, move.gaze !== false && move.speed === 0); } };
      })();
      this.models.set(key, p); p.catch(() => this.models.delete(key));
    }
    return p;
  }

  /** Choose who, which form and which move; the lights cut while the change is made. */
  private pick(who: number, form: number, move: number): void {
    const a = this.roster[who]!, f = a.forms[form], mv = f?.moves[move] ?? null, changedBody = who !== this.who || form !== this.form || !this.shown;
    if (who !== this.who || !this.shown) this.dist = Math.min(6.4, 4.3 * Math.max(1, (a.height ?? 1.7) / 1.7));   // stand back for a tall one
    this.who = who; this.form = form; this.moveAt = move; this.lists();
    this.q('.gl-name b').textContent = a.name; this.q('.gl-name span').textContent = f ? f.line : a.line;
    this.button();
    const token = ++this.token, load = this.q('.gl-load'); load.textContent = '';
    if (!f || !mv) { this.set?.blink(0.3); this.set?.show(a.figure ?? 'none'); if (this.shown) this.shown.root.visible = false; this.shown = null; this.move = null; return; }
    if (changedBody) load.textContent = 'Developing…';
    void this.load(f).then((s) => {
      if (token !== this.token) return;                                                        // something else has been asked for since
      load.textContent = ''; this.set!.blink(changedBody ? 0.3 : 0.18); this.set!.show(null);
      if (this.shown && this.shown !== s) { this.shown.root.visible = false; this.shown.fx?.update(0, 0, true); }
      this.shown = s; s.root.visible = true; this.move = mv; this.t = 0; s.setStyle(mv.style); s.animator?.resetHair();
      if (mv.speed === 0) this.angle = -Math.PI / 2;
      if (changedBody) this.app.renderer.precompile(this.set!.scene, this.camera, this.set!.scene);
    }).catch((e: unknown) => { console.warn('[studio] could not load', f.model, e); if (token === this.token) load.textContent = f.model === 'armed' ? `Missing ${PROP.model} or the hunter model` : 'This one is missing'; });
  }

  private lists(): void {
    const word = (label: string, i: number, on: boolean, act: () => void): HTMLButtonElement => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (on) b.className = 'sel'; b.setAttribute('aria-pressed', String(on));
      b.style.animationDelay = `${-i * 1.3}s`; b.addEventListener('click', act); return b;
    };
    const a = this.roster[this.who]!, f = a.forms[this.form];
    this.q('[data-k=forms]').replaceChildren(...(a.forms.length > 1 ? a.forms : []).map((x, i) => word(x.label, i, i === this.form, () => this.pick(this.who, i, 0))));
    this.q('[data-k=moves]').replaceChildren(...(f?.moves ?? []).map((x, i) => word(x.label, i + 2, i === this.moveAt, () => this.pick(this.who, this.form, i))));
  }

  /** One frame, in place of the street's. */
  frame(dt: number): void {
    const set = this.set; if (!set) return;
    const r = this.app.renderer, cam = this.camera, size = r.outputSize, aspect = size.x / Math.max(1, size.y);
    if (cam.aspect !== aspect) { cam.aspect = aspect; cam.updateProjectionMatrix(); }
    this.clock += dt; this.t += dt;
    const s = this.shown, mv = this.move; let pace = 0;
    if (s && mv) {
      pace = mv.speed; const radius = pace > 2 ? 2.2 : 1.25;
      if (pace > 0) { this.angle += (pace * dt) / radius; this.anchor.position.set(radius * Math.sin(this.angle), 0, radius * Math.cos(this.angle)); this.anchor.rotation.set(0, this.angle + Math.PI / 2, 0); }
      else { this.anchor.position.set(0, 0, 0); this.anchor.rotation.set(0, 0, 0); }
      this.anchor.updateMatrixWorld(true);
      this.rev = sawAct(mv.saw ?? 'rest', this.t, this.want); easePose(this.live, this.want, dt);
    }
    set.follow(this.anchor.position.x * (pace > 0 ? 1 : 0), this.anchor.position.z * (pace > 0 ? 1 : 0)); set.update(this.clock, dt);
    this.root.classList.toggle('near', this.dist < 2);                          // close up, the words get out of her face
    // the camera follows her, and looks higher the closer it comes
    const tall = (this.roster[this.who]?.height ?? 1.7) / 1.7, near = clamp((2.6 * tall - this.dist) / 1.6, 0, 1), eye = s ? (0.86 + 0.6 * near) * tall : 1.2;   // (the Hollow is 2.65 m: the view rises and stands back with him)
    const gx = s && pace > 0 ? this.anchor.position.x : 0, gz = s && pace > 0 ? this.anchor.position.z : 0, k = this.fresh ? 1 : 1 - Math.exp(-dt * 6);
    this.target.x += (gx - this.target.x) * k; this.target.z += (gz - this.target.z) * k; this.target.y += (eye + this.lift - this.target.y) * k;
    const c = Math.cos(this.pitch), d = s ? this.dist : this.dist * 1.2;      // (The Hollow is very tall)
    cam.position.set(this.target.x + Math.sin(this.yaw) * c * d, Math.max(0.2, this.target.y + Math.sin(this.pitch) * d), this.target.z + Math.cos(this.yaw) * c * d);
    cam.lookAt(this.target); cam.updateMatrixWorld(true);
    if (s && mv) { s.step(cam, dt, mv, this.anchor, this.t); s.fx?.update(dt, this.rev, false); }
    r.maxEv = 0;                                                                              // (the time of day sets this for the street as it moves on)
    r.render(set.scene, cam, dt, this.clock, this.fresh);
    this.fresh = false;
  }
}
