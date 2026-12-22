import { CameraMotion, multipliersFrom, type Multipliers } from '../camera/CameraMotion';
import { FixedLoop } from '../core/GameLoop';
import { Input } from '../input/Input';
import { PlayerController } from '../player/PlayerController';
import { ViewModel } from '../player/ViewModel';
import type { Object3D } from 'three';
import { PauseMenu } from '../ui/PauseMenu';
import type { LabApp } from './LabApp';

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
  readonly menu: PauseMenu;
  /** Called when the player leaves play mode from the menu. */
  onExit: (() => void) | null = null;
  private everLocked = false;
  readonly mult: Multipliers = { bob: 1, sway: 1, roll: 1, breathing: 1, impacts: 1, rollLimit: 0 };
  /** Rolling cost of the fixed-step block (µs per rendered frame) for the performance report. */
  stepCostUs = 0;
  /** Timings of the last footstep, for audio hooks (Phase 6) and tests. */
  footsteps = 0;
  onPauseChange: ((paused: boolean) => void) | null = null;

  private readonly mouse = { x: 0, y: 0 };
  private readonly axes = { fwd: 0, right: 0 };
  private readonly eyeP = { x: 0, y: 0, z: 0 };
  private readonly pressed: string[] = [];
  private lastYaw = 0; private yawRate = 0; private lastPitch = 0; private pitchRate = 0;
  private readonly mi = { dt: 1 / 120, speed: 0, walkSpeed: 1.55, sprintFactor: 0, stepPhase: 0, moving: false, fwdSpeed: 0, lateralSpeed: 0, yawRate: 0, stepDelta: 0, bumpImpact: 0 };

  constructor(private readonly app: LabApp, canvas: HTMLCanvasElement, parts: { flashlight: Object3D; hand: Object3D | null }) {
    this.input = new Input(canvas);
    this.view = new ViewModel(parts, app.lab.scene.environment);
    this.menu = new PauseMenu(app.settings.camera.motion, app.settings.camera);
    this.menu.onResume = () => this.input.requestLock();
    this.menu.onChange = () => { this.refreshComfort(); app.applyAll(); };
    this.menu.onExit = () => { this.exit(); this.onExit?.(); };
    this.player = new PlayerController(app.lab.collision, app.lab.ground);
    this.spawnPlayer();
    this.player.onFootstep = (foot, _surface, speed, _sprint) => { this.footsteps++; this.motion.footstep(foot, speed, this.player.sprintFactor, this.mult); };
    canvas.addEventListener('click', () => { if (this.active && !this.input.locked) this.input.requestLock(); });
    this.input.onLockChange = (locked) => { if (!this.active) return; if (locked) { this.everLocked = true; this.menu.setNotice(null); } this.setPaused(!locked); };
    this.input.onLockDenied = (r) => { if (r.permanent) { this.menu.setNotice('This window does not allow mouse capture, so mouse-look cannot work here. Open this page in Microsoft Edge or Google Chrome to play.'); if (this.active && !this.menu.visible) this.syncMenu(); } };
    this.refreshComfort();
  }

  /** Lab street: the fixed START; city (?world=city): the street the city picked. */
  private spawnPlayer(): void { const sp = this.app.lab.spawn; if (sp) this.player.teleport(sp.x, sp.z, sp.yaw, START.pitch); else this.player.teleport(START.x, START.z, START.yaw, START.pitch); }

  refreshComfort(): void { multipliersFrom(this.app.settings.camera.motion, this.mult); }

  setPaused(p: boolean): void { if (this.paused === p) return; this.paused = p; if (p) this.input.releaseAll(); this.syncMenu(); this.onPauseChange?.(p); }
  private syncMenu(): void { if (this.active && this.paused) { this.menu.sync(); this.menu.show(!this.everLocked); } else this.menu.hide(); }

  enter(): void {
    this.app.cam.suspended = true;
    this.active = true; this.paused = !this.input.locked; this.spawnPlayer();
    this.motion.reset(); this.loop.reset(); this.lastYaw = this.player.yaw; this.lastPitch = this.player.pitch; this.pitchRate = 0; this.yawRate = 0; this.refreshComfort(); this.syncMenu(); this.onPauseChange?.(this.paused);
  }
  exit(): void { this.app.cam.suspended = false; this.active = false; this.app.setSprintBoost(0); this.input.exitLock(); this.input.releaseAll(); this.menu.hide(); }

  /** One rendered frame of play. `frameDt` in seconds. Safe to call from tests with synthetic time. */
  update(frameDt: number): void {
    if (!this.active) return;
    const p = this.player;
    // discrete keys (edge): F = flashlight; Esc is handled by pointer-lock loss
    const n = this.input.drainPressed(this.pressed);
    for (let i = 0; i < n; i++) if (this.pressed[i] === 'KeyF' && !this.paused) { this.app.lab.flashlight.setOn(!this.app.lab.flashlight.on); this.view.setLightOn(this.app.lab.flashlight.on); }
    if (this.paused) { this.applyCamera(this.loop.alpha); this.updateView(0); return; }
    // 1. aim: raw delta, immediately
    this.input.consumeMouse(this.mouse); if (this.mouse.x !== 0 || this.mouse.y !== 0) p.look(this.mouse.x, this.mouse.y);
    const yr = frameDt > 0 ? (p.yaw - this.lastYaw) / frameDt : 0; this.lastYaw = p.yaw; this.yawRate += (yr - this.yawRate) * Math.min(1, frameDt * 18);
    const pr = frameDt > 0 ? (p.pitch - this.lastPitch) / frameDt : 0; this.lastPitch = p.pitch; this.pitchRate += (pr - this.pitchRate) * Math.min(1, frameDt * 18);
    // 2. fixed steps
    this.input.axes(this.axes); const sprint = this.input.sprintHeld; const t0 = performance.now();
    this.loop.advance(frameDt, (dt) => {
      p.step(dt, { fwd: this.axes.fwd, right: this.axes.right, sprint });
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
  }

  private readonly vs = { dt: 0, stepPhase: 0, speed: 0, walkSpeed: 1.55, sprintFactor: 0, yawRate: 0, pitchRate: 0, time: 0 };
  private updateView(frameDt: number): void {
    const p = this.player, s = this.vs; s.dt = frameDt; s.stepPhase = p.stepPhase; s.speed = p.speed; s.walkSpeed = p.cfg.walkSpeed; s.sprintFactor = p.sprintFactor; s.yawRate = this.yawRate; s.pitchRate = this.pitchRate; s.time = this.app.time;
    this.view.setAspect(this.app.lab.camera.aspect); this.view.update(s, this.mult);
    const g = this.app.lab.flashlight.group; g.position.copy(this.view.headPos); g.quaternion.copy(this.view.aim);
  }

  private applyCamera(alpha: number): void {
    const p = this.player, m = this.motion, cam = this.app.lab.camera;
    p.eye(alpha, this.eyeP);
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    cam.position.set(this.eyeP.x + cy * m.offX + sy * m.offZ, this.eyeP.y + m.offY, this.eyeP.z - sy * m.offX + cy * m.offZ);
    cam.rotation.order = 'YXZ'; cam.rotation.set(p.pitch + m.pitch, p.yaw, m.roll);
  }
}
