import { CameraMotion, multipliersFrom, type Multipliers } from '../camera/CameraMotion';
import { FixedLoop } from '../core/GameLoop';
import { Input } from '../input/Input';
import { PlayerController } from '../player/PlayerController';
import { CHASE } from '../player/chase';
import { PlayerBody } from '../player/PlayerBody';
import { Voice } from '../player/Voice';
import { ViewModel } from '../player/ViewModel';
import { Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { PauseMenu } from '../ui/PauseMenu';
import { UiSounds } from '../audio/UiSounds';
import { PAUSE_STREET_DUCK, type AudioEngine } from '../audio/AudioEngine';
import type { LabApp } from './LabApp';
import { clipsGalleryRequested, MOCAP } from '../player/MocapClips';
import { GunHost, GUN_KEYS, gunRequested, type GunShot } from '../gun/GunHost';
import { bulletPasses, followShot, SHOT, shotDirection, type ShotOutcome } from '../gun/shot';
import type { WorldFlash } from '../gun/MuzzleFlash';
import { GUN_BY_LEVEL } from '../hunt/difficulty';
import { TorchFault, type TorchSoundEvent } from '../fx/TorchFault';
import { mulberry32 } from '../core/Rng';

/**
 * First-person play layer over the Lab street (Phase 2). Per rendered frame:
 *   1. RAW mouse delta -> aim, applied IMMEDIATELY (no smoothing, no spring)         [latency-critical]
 *   2. N fixed 120 Hz steps: movement, collision, footsteps, camera-motion layers
 *   3. camera = interpolated eye + comfort-scaled layers (layers add to the aim, never replace it)
 * Everything is allocation-free per frame (scratch objects are reused).
 */
export const START = { x: 4.4, z: 16, yaw: 0, pitch: 0.02 };

export class PlayMode {
  active = false;
  paused = false;
  readonly input: Input;
  readonly player: PlayerController;
  readonly motion = new CameraMotion();
  readonly loop = new FixedLoop(1 / 120, 10);
  readonly view: ViewModel;
  /** the revolver (src/gun, docs/EXPANSION/GUN_PLAN.md): nothing happens until it is given (the story, or ?gun) */
  readonly gun = new GunHost();
  /** the flash's light in the world and its after-effects (made with the gun, LabApp) */
  flash: WorldFlash | null = null;
  /** Each time the hammer falls: what the trigger did and, for a live round, where the shot went (src/gun/shot.ts). The hunt (G3) listens. */
  onShot: ((shot: GunShot, outcome: ShotOutcome | null) => void) | null = null;
  /** A step of a check or a reload this frame (src/gun/reload.ts): the cylinder opened, the cases ejected, a round in, the cylinder shut. */
  onReload: ((e: import('../gun/reload').ReloadEvent) => void) | null = null;
  /** Fired cases knocked out of the cylinder this frame (they fall to the floor). */
  onCasings: ((n: number) => void) | null = null;
  /** The hammer was thumbed back this frame (a click she can hear close by). */
  onCock: (() => void) | null = null;
  /**
   * The torch: its switch (F in first person, T from behind the shoulder, where F uses things) and its loose contact (fx/TorchFault.ts). `onTorch`
   * hears the switch ('press'; 'reseat' when a click of it brings a dead light back) and the contact's own events (the ticks, the slap).
   */
  readonly torchFault = new TorchFault(mulberry32((Math.random() * 1e9) | 0));
  onTorch: ((e: 'press' | 'reseat' | TorchSoundEvent) => void) | null = null;
  /** the last shot and where it went (for the tools) */
  lastShot: { shot: GunShot; outcome: ShotOutcome | null } | null = null;
  /** you, seen from behind, when the third-person view is chosen */
  readonly body: PlayerBody;
  /** what is said, as captions */
  readonly voice: Voice;
  readonly menu: PauseMenu;
  /** The pause card's sounds: the main menu's interface sounds on the menu's one sound engine (made when first needed; nothing without ?menu). */
  private pauseSounds: { engine: AudioEngine; sounds: UiSounds } | null = null;
  /** Called when the player leaves play mode from the menu. */
  onExit: (() => void) | null = null;
  private everLocked = false;
  readonly mult: Multipliers = { bob: 1, sway: 1, roll: 1, breathing: 1, impacts: 1, rollLimit: 0 };
  /** Rolling cost of the fixed-step block (µs per rendered frame) for the performance report. */
  stepCostUs = 0;
  /** Timings of the last footstep, for audio hooks (Phase 6) and tests. */
  footsteps = 0;
  onPauseChange: ((paused: boolean) => void) | null = null;
  /** Each played frame (not paused, not during the opening), with the keys pressed since the last one: the world's interactive layer (src/gameplay/GameplayHost.ts) reads its use key here. */
  onPlayFrame: ((dt: number, pressed: readonly string[], n: number, third: boolean, held: boolean) => void) | null = null;
  /**
   * The cinematic opening and the menu (src/menu) borrow the player's camera through this layer instead of owning a second one. While `on`: the keyboard and mouse are
   * ignored, nobody can pause, the camera = the player's own eye + these offsets (world metres, radians), the body's breathing is scaled by `breath` and the hand + torch
   * are drawn only when `viewK` > 0 (`viewK` is how far the hand has come up into view, 0..1: see player/HandReveal). The director writes it each frame; this class is still the ONLY writer of the camera. `moveGain` (0..1) scales walking after the
   * hand-over so it eases in. When `on` is false and moveGain is 1 the layer changes nothing.
   */
  readonly intro = { on: false, ox: 0, oy: 0, oz: 0, yaw: 0, pitch: 0, roll: 0, breath: 1, viewK: 0, moveGain: 1 };
  /** What the renderer should draw as the first-person overlay (the hand + torch): hidden while the menu owns the view. */
  get overlay(): ViewModel | undefined { return this.active && !this.thirdPerson && !this.body.shown && (!this.intro.on || this.intro.viewK > 0) ? this.view : undefined; }

  /**
   * The hunt's hold on the player (src/hunt): a blow jolts the camera by these offsets (world metres, radians) and slows the legs (`slow`); in her grip (`lock`) the mouse
   * and keys do nothing. All zero/1/false when she is not touching them.
   */
  readonly grab = { lock: false, slow: 1, ox: 0, oy: 0, oz: 0, yaw: 0, pitch: 0, roll: 0 };

  /** Set while you play as her (src/hunt/PlayAsHer.ts): it moves the camera from your own eye to behind her, and the hand and torch are not drawn. */
  thirdPerson: ((camera: PerspectiveCamera, eye: { x: number; y: number; z: number }) => void) | null = null;

  private readonly mouse = { x: 0, y: 0 };
  private readonly axes = { fwd: 0, right: 0 };
  private readonly eyeP = { x: 0, y: 0, z: 0 };
  private readonly pressed: string[] = [];
  private lastYaw = 0; private yawRate = 0; private lastPitch = 0; private pitchRate = 0;
  private readonly mi = { dt: 1 / 120, speed: 0, walkSpeed: 1.55, sprintFactor: 0, stepPhase: 0, moving: false, fwdSpeed: 0, lateralSpeed: 0, yawRate: 0, stepDelta: 0, bumpImpact: 0 };

  constructor(private readonly app: LabApp, canvas: HTMLCanvasElement, parts: { flashlight: Object3D; hand: Object3D | null }) {
    this.input = new Input(canvas);
    this.view = new ViewModel(parts, app.lab.scene.environment);
    this.body = new PlayerBody(app);
    this.voice = new Voice(app);
    this.menu = new PauseMenu(app.settings.camera.motion, app.settings.camera, app.settings.accessibility);
    this.menu.sound = (name, value) => { const engine = app.menu?.audioEngine; if (!engine) return; if (this.pauseSounds?.engine !== engine) this.pauseSounds = { engine, sounds: new UiSounds(engine) }; this.pauseSounds.sounds.play(name, value === undefined ? {} : { value }); };
    this.menu.onResume = () => this.input.requestLock();
    this.menu.onChange = () => { this.refreshComfort(); app.applyAll(); };
    this.menu.onTimeOfDay = (n) => app.setTimeOfDay(n as 'dusk' | 'night' | 'blackout');
    this.menu.onCycle = (m) => app.setCycle(m as 'off' | 'fast' | 'normal' | 'slow');
    this.menu.onExit = () => { this.exit(); this.onExit?.(); };
    this.player = new PlayerController(app.lab.collision, app.lab.ground);
    this.spawnPlayer();
    this.player.onFootstep = (foot, _surface, speed, _sprint) => { this.footsteps++; this.motion.footstep(foot, speed, this.player.sprintFactor, this.mult); };
    canvas.addEventListener('click', () => { if (this.active && !this.input.locked && !this.intro.on) this.input.requestLock(); });
    this.input.onLockChange = (locked) => { if (!this.active || this.intro.on) return; if (locked) { this.everLocked = true; this.menu.setNotice(null); } this.setPaused(!locked); };
    this.input.onLockDenied = (r) => { if (r.permanent) { this.menu.setNotice('This window does not allow mouse capture, so mouse-look cannot work here. Open this page in Microsoft Edge or Google Chrome to play.'); if (this.active && !this.menu.visible) this.syncMenu(); } };
    this.refreshComfort();
    if (gunRequested()) { const L = GUN_BY_LEVEL[app.settings.play.difficulty] ?? GUN_BY_LEVEL.normal; this.gun.swayK = L.sway; this.gun.give(L.inGun, L.loose); }
  }

  /** Lab street: the fixed START; city (?world=city): the street the city picked. */
  private spawnPlayer(): void { const sp = this.app.lab.spawn; if (sp) this.player.teleport(sp.x, sp.z, sp.yaw, START.pitch); else this.player.teleport(START.x, START.z, START.yaw, START.pitch); }

  refreshComfort(): void { multipliersFrom(this.app.settings.camera.motion, this.mult); }

  setPaused(p: boolean): void { if (this.paused === p) return; this.paused = p; if (p) this.input.releaseAll(); this.syncMenu(); this.onPauseChange?.(p); }
  private syncMenu(): void { if (this.active && this.paused) { this.menu.timeOfDay = this.app.lab.envName === 'night' || this.app.lab.envName === 'blackout' ? this.app.lab.envName : 'dusk'; this.menu.cycleMode = this.app.cycle.mode; this.menu.cycleText = this.app.cycleLabel(); this.menu.setCarried({ revolver: this.gun.state.owned, loose: this.gun.loose }); this.menu.sync(); this.menu.show(!this.everLocked); this.duckStreet(true); } else { this.menu.hide(); this.duckStreet(false); } }
  /** While the pause card is up the street (wind, hum, the distant noises) dips to about half on its own bus; the card's sounds are on another bus and stay as they are. Nothing without a sound engine (no ?menu). */
  private duckStreet(on: boolean): void { const e = this.app.menu?.audioEngine; if (e) for (const b of ['ambience', 'music'] as const) e.setBusDuck(b, on ? PAUSE_STREET_DUCK.k : 1, on ? PAUSE_STREET_DUCK.down : PAUSE_STREET_DUCK.up); }

  enter(): void {
    this.app.cam.suspended = true;
    this.active = true; this.paused = !this.input.locked; this.spawnPlayer();
    this.motion.reset(); this.loop.reset(); this.lastYaw = this.player.yaw; this.lastPitch = this.player.pitch; this.pitchRate = 0; this.yawRate = 0; this.refreshComfort(); this.syncMenu(); this.onPauseChange?.(this.paused);
  }
  /** Start in the street as the menu's camera: active, NOT paused (no pause card), nobody in control, the torch away and off. */
  enterIntro(): void {
    this.app.cam.suspended = true; const I = this.intro; I.on = true; I.ox = I.oy = I.oz = I.yaw = I.pitch = I.roll = 0; I.breath = 0; I.viewK = 0; I.moveGain = 1;
    this.active = true; this.paused = false; this.spawnPlayer(); this.app.lab.flashlight.setOn(false); this.view.setLightOn(false);
    this.motion.reset(); this.loop.reset(); this.lastYaw = this.player.yaw; this.lastPitch = this.player.pitch; this.pitchRate = 0; this.yawRate = 0; this.refreshComfort(); this.input.drainPressed(this.pressed); this.syncMenu(); this.onPauseChange?.(false);
  }
  /** The hand-over is finished: the player has the camera. Paused only if the mouse is not captured (then the usual "click to resume" card shows). */
  leaveIntro(): void {
    const I = this.intro; I.on = false; I.ox = I.oy = I.oz = I.yaw = I.pitch = I.roll = 0; I.breath = 1; I.viewK = 1;
    if (this.input.locked) this.everLocked = true;
    this.lastYaw = this.player.yaw; this.lastPitch = this.player.pitch; this.yawRate = 0; this.pitchRate = 0; this.input.drainPressed(this.pressed); this.setPaused(!this.input.locked);
  }
  exit(): void { this.app.cam.suspended = false; this.active = false; this.body.hide(); this.voice.hide(); this.app.setSprintBoost(0); this.input.exitLock(); this.input.releaseAll(); this.menu.hide(); }

  /** One rendered frame of play. `frameDt` in seconds. Safe to call from tests with synthetic time. */
  update(frameDt: number): void {
    if (!this.active) return;
    const p = this.player; this.frameDt = frameDt;
    // from over the shoulder you cannot crane as far as your own neck can
    const limit = this.thirdWanted ? CHASE.pitchLimit : 1.48;
    if (p.cfg.pitchLimit !== limit) { p.cfg.pitchLimit = limit; p.pitch = Math.max(-limit, Math.min(limit, p.pitch)); }
    // discrete keys (edge): F = flashlight; Esc is handled by pointer-lock loss
    const n = this.input.drainPressed(this.pressed);
    const torchKey = this.thirdWanted ? 'KeyT' : 'KeyF';
    for (let i = 0; i < n; i++) if (this.pressed[i] === torchKey && !this.thirdPerson && !this.paused && !this.intro.on && !this.grab.lock) this.torchSwitch();
    this.torchFrame(frameDt);
    // third person: V the other shoulder, a middle click the camera back behind them, C crouch, Q / E held lean out, Space jump (or vault a low fence), the wheel nearer or further
    if (this.thirdWanted && !this.paused) { for (let i = 0; i < n; i++) { const k = this.pressed[i]; if (k === 'KeyV') this.body.orbit.swapShoulder(); else if (k === 'Mouse1' && !this.gun.inHand) this.body.orbit.recenter(); else if (k === 'KeyC' && !this.grab.lock) this.body.loco.crouch.toggle(); else if (k === 'F8') this.body.toggleDebug(); else if (k === 'Space' && !this.grab.lock) this.body.jumpQueued = true; else if (this.clipKeys && k && /^Digit[1-7]$/.test(k)) { const m = MOCAP[Number(k.slice(5)) - 1]; if (m) void this.body.mocap?.play(m.name); } } const w = this.input.consumeWheel(); if (w) this.body.orbit.zoomBy(w); } else this.input.consumeWheel();
    this.body.leanKeys = this.thirdWanted && !this.paused && !this.grab.lock ? (this.input.isDown('KeyE') ? 1 : 0) - (this.input.isDown('KeyQ') ? 1 : 0) : 0;
    if (!this.paused && !this.intro.on) this.onPlayFrame?.(frameDt, this.pressed, n, this.thirdWanted, this.grab.lock);
    this.updateGun(this.paused ? 0 : frameDt, n);
    if (this.paused) { this.applyCamera(this.loop.alpha); this.updateView(0); this.voice.frame(0); return; }
    // 1. aim: raw delta, immediately
    this.input.consumeMouse(this.mouse); if (!this.intro.on && !this.grab.lock && (this.mouse.x !== 0 || this.mouse.y !== 0)) { p.look(this.mouse.x, this.mouse.y); this.body.orbit.recentering = false; }
    if (this.thirdWanted && this.body.orbit.recentering) p.yaw = this.body.orbit.steer(p.yaw, this.body.heading, frameDt);
    const yr = frameDt > 0 ? (p.yaw - this.lastYaw) / frameDt : 0; this.lastYaw = p.yaw; this.yawRate += (yr - this.yawRate) * Math.min(1, frameDt * 18);
    const pr = frameDt > 0 ? (p.pitch - this.lastPitch) / frameDt : 0; this.lastPitch = p.pitch; this.pitchRate += (pr - this.pitchRate) * Math.min(1, frameDt * 18);
    // 2. fixed steps
    this.input.axes(this.axes); const lead = this.intro.on ? 0 : this.intro.moveGain, sprint = this.input.sprintHeld && lead >= 1 && !this.grab.lock, gain = lead * (this.grab.lock ? 0 : this.grab.slow); const t0 = performance.now();
    const third = this.thirdWanted, focus = this.input.isDown('Mouse2');
    this.loop.advance(frameDt, (dt) => {
      // third person: the body's own turning says where it goes (player/locomotion); otherwise the keys move it against the view
      const world = this.body.drive(dt, third, this.axes.fwd * gain, this.axes.right * gain, sprint, focus);
      const low = third && !world && this.body.loco.mode === 'focus' ? this.body.loco.crouchDrive(sprint) : null;   // (crouched, the focus mode's keys move her at a crouched walk, or fast with shift)
      p.step(dt, { fwd: this.axes.fwd * gain, right: this.axes.right * gain, sprint: sprint && !low, world, speed: low?.speed, accel: low?.accel, decel: low?.decel, push: this.body.pushFor() });
      this.body.after(dt);
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw); const mi = this.mi;
      mi.dt = dt; mi.speed = p.speed; mi.walkSpeed = p.cfg.walkSpeed; mi.sprintFactor = p.sprintFactor; mi.stepPhase = p.stepPhase; mi.moving = p.moving;
      mi.fwdSpeed = -p.vx * sin - p.vz * cos; mi.lateralSpeed = p.vx * cos - p.vz * sin; mi.yawRate = this.yawRate; mi.stepDelta = p.stepDelta; mi.bumpImpact = p.bumpImpact;
      this.motion.update(mi, this.mult);
    });
    this.stepCostUs += ((performance.now() - t0) * 1000 - this.stepCostUs) * 0.05;
    // 3. camera + hand/torch; sprint nudges the lens effects (capped, off in reduce-motion)
    this.app.setSprintBoost(p.sprintFactor); this.view.setLightOn(this.app.lab.flashlight.on);
    this.applyCamera(this.loop.alpha);
    this.updateView(frameDt);
    this.voice.frame(frameDt);
  }

  /** The switch: a click; a dead light (the loose contact out) is brought back by it, otherwise the torch goes on or off. */
  private torchSwitch(): void {
    const F = this.app.lab.flashlight, f = this.torchFault;
    if (F.on && f.out) { f.reseat(); this.onTorch?.('reseat'); return; }
    F.setOn(!F.on); this.view.setLightOn(F.on); if (!F.on) { f.clear(); F.gain = 1; this.view.setBeam(1); } this.onTorch?.('press');
  }
  /** the loose contact, while the torch is lit in play (not in the opening, which runs the torch itself) */
  private torchFrame(dt: number): void {
    const F = this.app.lab.flashlight, f = this.torchFault; if (this.intro.on) return;
    if (!F.on || this.thirdPerson) { if (f.busy) { f.clear(); F.gain = 1; this.view.setBeam(1); } return; }
    f.reducedFlashing = this.app.settings.accessibility.reducedFlashing;
    if (!this.paused) f.update(dt);
    for (const e of f.drain()) this.onTorch?.(e);
    if (f.busy || F.gain !== f.beam) { F.gain = f.beam; this.view.setBeam(f.beam); }
  }

  private frameDt = 0;
  private readonly gunFeel = { fear: 0, effort: 0, crouch: 0, speed: 0, hiding: false };
  /** The revolver's frame: its keys (1 / H to draw and put away, the right button held to raise), whether the hands are needed for something else. */
  private updateGun(dt: number, n: number): void {
    const g = this.gun; if (!g.state.owned) return;
    const app = this.app, p = this.player, busy = this.paused || this.intro.on || this.grab.lock || !!app.story?.busy || !!app.throwing?.holding || !!app.windows?.climbing || !!app.fenceClimb?.busy;
    const f = this.gunFeel; f.fear = this.vs.fear; f.speed = p.speed; f.effort = p.sprinting ? 1 : Math.min(0.6, (p.speed / p.cfg.walkSpeed) * 0.15); f.crouch = Number.isFinite(p.height) ? Math.max(0, Math.min(1, (1.75 - p.height) / 0.55)) : 0; f.hiding = !!app.hunt?.hiding?.current;
    const live = !this.paused;
    g.update(dt, this.pressed, live ? n : 0, { aim: live && this.input.isDown(GUN_KEYS.aim), fire: live && this.input.isDown(GUN_KEYS.fire), busy, reload: live && this.input.isDown(GUN_KEYS.reload) }, f);
    if (g.shot) this.resolveShot(g.shot);
    if (g.cockedNow) this.onCock?.();
    if (g.casingsNow > 0) this.onCasings?.(g.casingsNow);
    for (const e of g.reload.events) this.onReload?.(e);
    if (this.flash) this.flash.update(dt, app.renderer.flash);
  }

  private readonly shotO = { x: 0, y: 0, z: 0 }; private readonly shotD = { x: 0, y: 0, z: -1 }; private readonly mz = new Vector3();
  /**
   * The hammer fell. A live round: the shot leaves along the sights as they were (the view plus the aim's wander, as much of it as the view shows),
   * stops at the first wall, the ground or her (shot.ts), flashes, and is handed to whoever listens (onShot). A click is only handed on.
   */
  private resolveShot(s: GunShot): void {
    const app = this.app, p = this.player, cam = app.lab.camera, third = this.body.shown;
    if (s.result !== 'bang') { this.lastShot = { shot: s, outcome: null }; this.onShot?.(s, null); return; }
    // from the eye along the view (from behind, the body aims where the view looks: its head is where the sights are)
    p.eye(1, this.eyeP); const o = this.shotO; if (third) { o.x = this.eyeP.x; o.y = this.eyeP.y; o.z = this.eyeP.z; } else { o.x = cam.position.x; o.y = cam.position.y; o.z = cam.position.z; }
    const shown = this.mult.sway > 0 ? 1 : 0.5;   // with the camera's sway turned down the gun is drawn with half its wander, and the shot goes where it is drawn
    shotDirection(p.yaw, p.pitch, s.swayYaw * shown, s.swayPitch * shown, s.spreadYaw, s.spreadPitch, this.shotD);
    const h = app.hunt?.hunt, her = h && h.visible ? { x: h.x, y: app.lab.groundY(h.x, h.z), z: h.z, r: SHOT.her.r, foot: SHOT.her.foot, height: SHOT.her.height } : null;
    const col = app.lab.collision;
    const out = followShot(o, this.shotD, app.lab.groundY(p.x, p.z), her, (ox, oz, dx, dz, maxH, heightAt) => col.raycast(ox, oz, dx, dz, maxH, undefined, (c, t) => bulletPasses(c.tag, c.top, c.ceiling, heightAt(t))));
    this.lastShot = { shot: s, outcome: out };
    // the flash: at the muzzle (the view's gun, or the figure's from behind), pulled back off a wall it is pressed against so it does not light the far side
    const mz = this.mz; let ok = false;
    if (third) ok = this.body.muzzleWorld(mz);
    else if (this.view.muzzleView(mz)) { this.flashScreen(mz); cam.updateMatrixWorld(); mz.applyMatrix4(cam.matrixWorld); ok = true; }
    if (!ok) mz.set(o.x + this.shotD.x * 0.5, o.y - 0.12 + this.shotD.y * 0.5, o.z + this.shotD.z * 0.5);
    if (third) { const v = this.mz2.copy(mz).project(cam); this.scr.x = v.x * 0.5 + 0.5; this.scr.y = v.y * 0.5 + 0.5; }
    const dx = mz.x - o.x, dz = mz.z - o.z, d = Math.hypot(dx, dz);
    if (d > 0.05) { const w = col.raycast(o.x, o.z, dx / d, dz / d, d + 0.1, undefined, (c) => bulletPasses(c.tag, c.top, c.ceiling, 1.2)); if (w < d + 0.1) { const k = Math.max(0, w - 0.12) / d; mz.set(o.x + dx * k, mz.y, o.z + dz * k); } }
    const env = app.lab.envName, dark = (env === 'night' || env === 'blackout' ? 1 : env === 'dusk' ? 0.45 : 0.1) * (app.lab.flashlight.on ? 0.6 : 1);
    this.flash?.fire(mz, this.scr, dark, third);
    this.onShot?.(s, out);
  }
  private readonly mz2 = new Vector3(); private readonly scr = { x: 0.5, y: 0.5 };
  /** where a point in the view's camera space is on the screen (0..1), for the afterimage */
  private flashScreen(v: Vector3): void { const c = this.view.camera; c.updateMatrixWorld(); const q = this.mz2.copy(v).project(c); this.scr.x = q.x * 0.5 + 0.5; this.scr.y = q.y * 0.5 + 0.5; }
  /** `?clips`: keys 1 to 7 play the motion-capture clips (player/MocapClips) */
  private readonly clipKeys = clipsGalleryRequested();
  /** the third-person view is chosen, and nothing else (the menu's camera, playing as the Huntress) owns the picture */
  private get thirdWanted(): boolean { return this.app.settings.camera.view === 'third' && !this.thirdPerson && !this.intro.on; }

  /** over a tall fence (gameplay/FenceClimb.ts): the hands, torch and all, up on the top boards, put where the top is in the view */
  private climbHands(): void {
    const c = this.app.fenceClimb, cam = this.app.lab.camera; if (!c?.busy || c.hands.k <= 0) { this.view.setClimb(0, 0, 0); return; }
    const th = this.player.pitch, up = c.hands.up, ah = c.hands.ahead, yc = up * Math.cos(th) - ah * Math.sin(th), zc = -(ah * Math.cos(th) + up * Math.sin(th));
    const k = Math.tan((this.view.camera.fov * Math.PI) / 360) / Math.tan((cam.fov * Math.PI) / 360);   // (the hands are drawn with their own, narrower lens)
    this.view.setClimb(c.hands.k, yc * k, zc);
  }
  private readonly vs = { dt: 0, stepPhase: 0, speed: 0, walkSpeed: 1.55, sprintFactor: 0, yawRate: 0, pitchRate: 0, time: 0, pitch: 0, fear: 0, crouch: 0, inspect: 0 };
  private updateView(frameDt: number): void {
    const p = this.player, s = this.vs; s.dt = frameDt; s.stepPhase = p.stepPhase; s.speed = p.speed; s.walkSpeed = p.cfg.walkSpeed; s.sprintFactor = p.sprintFactor; s.yawRate = this.yawRate; s.pitchRate = this.pitchRate; s.time = this.app.time;
    s.pitch = p.pitch; if (!this.body.shown && frameDt > 0) s.fear = this.body.feel(frameDt);
    this.view.setWho(this.app.settings.play.protagonist); this.view.setAspect(this.app.lab.camera.aspect); this.climbHands(); this.view.setReveal(this.intro.on ? this.intro.viewK : 1); this.view.update(s, this.mult, this.gun.state.owned ? this.gun.pose : null);
    if (this.body.torch(this.app.lab.camera)) return;                                        // from behind, the torch is in the hand you can see
    const g = this.app.lab.flashlight.group; g.position.copy(this.view.headPos); g.quaternion.copy(this.view.aim);
  }

  private applyCamera(alpha: number): void {
    const p = this.player, m = this.motion, cam = this.app.lab.camera;
    p.eye(alpha, this.eyeP);
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), I = this.intro, H = this.grab, b = I.on ? I.breath : 1;                      // the body's own motion, scaled while the menu has the camera
    cam.position.set(this.eyeP.x + (cy * m.offX + sy * m.offZ) * b + I.ox + H.ox, this.eyeP.y + m.offY * b + I.oy + H.oy, this.eyeP.z + (-sy * m.offX + cy * m.offZ) * b + I.oz + H.oz);
    const K = this.gun.kick, kp = K.pitch * (Math.PI / 180) * (this.mult.impacts > 0 ? 1 : 0.4), ky = -K.yaw * (Math.PI / 180) * (this.mult.impacts > 0 ? 1 : 0.4);   // a shot's jolt (gun/shot.ts RECOIL)
    cam.rotation.order = 'YXZ'; cam.rotation.set(p.pitch + m.pitch * b + I.pitch + H.pitch + kp, p.yaw + I.yaw + H.yaw + ky, m.roll * b + I.roll + H.roll);
    this.body.frame(this.paused ? 0 : this.frameDt, this.thirdWanted);
    this.thirdPerson?.(cam, this.eyeP);
  }
}
