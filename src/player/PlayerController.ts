import { CollisionWorld, makeContact, type Contact } from '../physics/Collision2D';

/**
 * Kinematic first-person body on the XZ plane. Owns AIM (yaw/pitch, applied immediately — no smoothing) and
 * LOCOMOTION (accelerating/decelerating velocity, sprint = plain speed multiplier, NO stamina), collision slide,
 * stride-driven footstep events and step-height changes. It produces NO camera shake: the visual body motion lives in
 * CameraMotion, which only ever ADDS to the aim this class owns. Pure logic, no DOM, no three.js (unit-testable).
 */
export interface PlayerConfig {
  radius: number; eyeHeight: number;
  walkSpeed: number; sprintMultiplier: number; backwardFactor: number; strafeFactor: number;
  accel: number; sprintAccel: number; decel: number;
  strideWalk: number; strideSprint: number;
  maxStep: number; pitchLimit: number; mouseSensitivity: number;
  /** Ground changes smaller than this per tick are slope/lip (smoothed, no camera step); larger are real steps (curb, stairs). */
  stepThreshold: number; slopeSmoothing: number;
}
export const DEFAULT_PLAYER: PlayerConfig = {
  radius: 0.30, eyeHeight: 1.45,
  walkSpeed: 1.55, sprintMultiplier: 2.25, backwardFactor: 0.70, strafeFactor: 0.85,
  accel: 6.0, sprintAccel: 5.5, decel: 8.0,
  strideWalk: 0.72, strideSprint: 1.05,
  maxStep: 0.25, pitchLimit: 1.48, mouseSensitivity: 0.0022, stepThreshold: 0.05, slopeSmoothing: 25,
};

export type Surface = 'asphalt' | 'concrete' | 'grass' | 'dirt' | 'wood' | 'tile' | 'carpet' | 'metal';
export interface GroundSample { y: number; surface: Surface }
export interface GroundSampler { sample(x: number, z: number, out: GroundSample): void }
export interface MoveInput {
  fwd: number; right: number; sprint: boolean;
  /** third person (player/locomotion): the world direction and share of full speed to move at, chosen by the body's own turning; replaces fwd/right */
  world?: { x: number; z: number; decel?: number; speed?: number; accel?: number } | null;
  /** crouched (either mode): full speed (m/s, replaces the walk and the sprint), acceleration and braking */
  speed?: number; accel?: number; decel?: number;
  /** a clip that moves her (ClipLayer root motion): this step, move by exactly this much (world metres), through the collision as any move */
  push?: { x: number; z: number } | null;
}

export class PlayerController {
  readonly cfg: PlayerConfig;
  // aim
  yaw = 0; pitch = 0;
  // body
  x = 0; z = 0; y = 0; vx = 0; vz = 0;
  prevX = 0; prevZ = 0; prevY = 0;
  /** 0..1 smoothed measure of how fast we are moving relative to walk→sprint (drives camera + lens modulation). */
  sprintFactor = 0;
  speed = 0; sprinting = false; moving = false;
  /** how tall she stands now (m): an overhang lower than this stops her, one higher she goes under (Collision2D ceilings) */
  height = Infinity;
  /** how high she is clearing now (m; a vault): a low obstacle (Collision2D `top`) at or below this does not stop her */
  over = 0;
  /** Continuous count of steps taken (fraction = progress through the current step). */
  stepPhase = 0;
  totalDistance = 0;
  surface: Surface = 'asphalt';
  /** Set for ONE step when the ground height changed (curb up/down, driveway): signed change in metres. */
  stepDelta = 0;
  /** Set for ONE step when we ran into something: inward speed in m/s (0 otherwise). */
  bumpImpact = 0;
  onFootstep: ((foot: 0 | 1, surface: Surface, speed: number, sprinting: boolean) => void) | null = null;

  private readonly contact: Contact = makeContact();
  private readonly pos = { x: 0, z: 0 }; private readonly vel = { x: 0, z: 0 };
  private readonly g: GroundSample = { y: 0, surface: 'asphalt' };
  private lastStep = 0; private foot: 0 | 1 = 0;

  constructor(private readonly world: CollisionWorld, private readonly ground: GroundSampler, cfg: Partial<PlayerConfig> = {}) {
    this.cfg = { ...DEFAULT_PLAYER, ...cfg };
  }

  teleport(x: number, z: number, yaw = this.yaw, pitch = this.pitch): void {
    this.x = this.prevX = x; this.z = this.prevZ = z; this.vx = this.vz = 0; this.yaw = yaw; this.pitch = pitch;
    this.ground.sample(x, z, this.g); this.y = this.prevY = this.g.y; this.surface = this.g.surface; this.stepPhase = 0; this.lastStep = 0; this.speed = 0; this.sprintFactor = 0;
  }

  /** Aim. Applied immediately and EXACTLY (no smoothing, no spring): this is the input-latency-critical path. */
  look(dxPixels: number, dyPixels: number): void {
    this.yaw -= dxPixels * this.cfg.mouseSensitivity;
    const p = this.pitch - dyPixels * this.cfg.mouseSensitivity; const L = this.cfg.pitchLimit;
    this.pitch = p > L ? L : p < -L ? -L : p;
  }

  get sprintSpeed(): number { return this.cfg.walkSpeed * this.cfg.sprintMultiplier; }

  /** One fixed simulation step. */
  step(dt: number, inp: MoveInput): void {
    const c = this.cfg;
    this.prevX = this.x; this.prevZ = this.z; this.prevY = this.y; this.stepDelta = 0; this.bumpImpact = 0;
    // desired velocity in world space
    let fwd = inp.fwd, right = inp.right; const mag = Math.hypot(fwd, right); if (mag > 1) { fwd /= mag; right /= mag; }
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw), w = inp.world;
    const wantsSprint = w ? inp.sprint && Math.hypot(w.x, w.z) > 0.5 : inp.sprint && fwd > 0.5;   // sprint only while moving mostly forward (third person: the way she faces)
    const fFac = fwd >= 0 ? 1 : c.backwardFactor;
    const dirX = w ? w.x : -sinY * fwd * fFac + cosY * right * c.strafeFactor, dirZ = w ? w.z : -cosY * fwd * fFac - sinY * right * c.strafeFactor;
    const own = w?.speed ?? inp.speed, base = own ?? c.walkSpeed * (wantsSprint ? c.sprintMultiplier : 1);
    const tvx = dirX * base, tvz = dirZ * base;
    const targetMag = Math.hypot(tvx, tvz), curMag = Math.hypot(this.vx, this.vz);
    // (third person: holding speed through a turn swings the velocity round at the acceleration the legs have, not at the braking rate)
    const rate = (w ? targetMag >= curMag - 0.05 : targetMag > curMag) ? (w?.accel ?? inp.accel ?? (wantsSprint ? c.sprintAccel : c.accel)) : w?.decel ?? inp.decel ?? c.decel;
    let ddx = tvx - this.vx, ddz = tvz - this.vz; const dl = Math.hypot(ddx, ddz), maxd = rate * dt;
    if (inp.push && dt > 0) { this.vx = inp.push.x / dt; this.vz = inp.push.z / dt; }   // a clip's own travel, exactly
    else if (dl <= maxd) { this.vx = tvx; this.vz = tvz; } else { this.vx += (ddx / dl) * maxd; this.vz += (ddz / dl) * maxd; }
    // collide + slide
    this.pos.x = this.x; this.pos.z = this.z; this.vel.x = this.vx; this.vel.z = this.vz;
    this.world.moveAndSlide(this.pos, this.vel, dt, c.radius, this.contact, this.height, this.over);
    const moved = Math.hypot(this.pos.x - this.x, this.pos.z - this.z);
    this.x = this.pos.x; this.z = this.pos.z; this.vx = this.vel.x; this.vz = this.vel.z;
    this.bumpImpact = this.contact.impact > 0.6 ? this.contact.impact : 0;
    this.speed = moved / dt; this.moving = this.speed > 0.15; this.sprinting = wantsSprint && this.speed > c.walkSpeed * 1.35;
    // how "sprint-like" the current speed is, smoothed so camera/lens modulation never pops
    const sf = Math.min(1, Math.max(0, (this.speed - c.walkSpeed) / (this.sprintSpeed - c.walkSpeed)));
    this.sprintFactor += (sf - this.sprintFactor) * Math.min(1, dt * 5);
    // ground height + surface (steps up/down are instant for the body; the CAMERA softens them)
    this.ground.sample(this.x, this.z, this.g);
    const dy = this.g.y - this.y;
    if (Math.abs(dy) > c.stepThreshold) { if (Math.abs(dy) <= c.maxStep) { this.y = this.g.y; this.stepDelta = dy; } else { this.y += Math.sign(dy) * c.maxStep; this.stepDelta = Math.sign(dy) * c.maxStep; } }
    else if (dy !== 0) { this.y += Math.abs(dy) < 1e-4 ? dy : dy * Math.min(1, dt * c.slopeSmoothing); }       // slopes, slab lips, gutters: followed smoothly, no step bob
    // A height STEP is discrete: do not interpolate it across the frame. CameraMotion's step layer cancels exactly this jump and
    // glides back; interpolating it as well would double-count and drop the camera (found by the Phase 2 e2e: 15.7 cm snap).
    if (this.stepDelta !== 0) this.prevY = this.y;
    this.surface = this.g.surface;
    // strides -> footstep events
    this.totalDistance += moved;
    const stride = c.strideWalk + (c.strideSprint - c.strideWalk) * this.sprintFactor;
    this.stepPhase += moved / stride;
    const whole = Math.floor(this.stepPhase);
    while (this.lastStep < whole) { this.lastStep++; this.foot = this.foot === 0 ? 1 : 0; this.onFootstep?.(this.foot, this.surface, this.speed, this.sprinting); }
  }

  /** Eye position (without any camera layers), interpolated between the last two steps. */
  eye(alpha: number, out: { x: number; y: number; z: number }): void {
    out.x = this.prevX + (this.x - this.prevX) * alpha; out.z = this.prevZ + (this.z - this.prevZ) * alpha;
    out.y = this.prevY + (this.y - this.prevY) * alpha + this.cfg.eyeHeight;
  }
}
