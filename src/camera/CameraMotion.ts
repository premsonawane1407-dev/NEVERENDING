import type { MotionSettings } from '../core/Settings';
import { makeSpring, springKick, springStep, type SpringState } from './Spring';

/**
 * Physical-camera body motion: layered, additive, comfort-scalable. It NEVER touches aim: there is deliberately no yaw output,
 * and pitch/roll offsets are small transient nudges around the aim owned by PlayerController. Positions are metres in the
 * camera's local frame (x right, y up, z back), angles are radians. All state is preallocated (no per-step allocation).
 *
 * Sources: breathing · walk/sprint bob + sway + roll + nod (phase-locked to the footsteps) · lean into turns/strafing ·
 * weight shift on acceleration · settling when stopping · footstep heel-strikes · collision bumps · soft curb steps.
 */
export const MOTION = {
  // peak amplitudes at walk -> sprint (metres / degrees)
  bobY: [0.011, 0.024] as const, swayX: [0.012, 0.020] as const, stepRollDeg: [0.35, 0.90] as const, nodDeg: [0.25, 0.60] as const,
  breathY: 0.0022, breathPitchDeg: 0.07, breathHz: [0.22, 0.62] as const,
  turnRollPerRad: 0.012, turnSwayPerRad: 0.0035, strafeRollDeg: 0.5, accelPitchDegPerMs2: 0.13, accelZPerMs2: 0.004,
  settleY: 0.012, footKick: 0.085, bumpY: 0.30, bumpPitchDeg: 1.1, bumpZ: 0.028,
  rollLimitDeg: 3.0, rollLimitReducedDeg: 0.5, posLimit: 0.08,
};
export interface MotionInput {
  dt: number; speed: number; walkSpeed: number; sprintFactor: number; stepPhase: number; moving: boolean;
  /** Signed speed along facing (+ forward) and sideways (+ right). */
  fwdSpeed: number; lateralSpeed: number;
  /** rad/s, smoothed per rendered frame by the caller. */
  yawRate: number;
  stepDelta: number; bumpImpact: number;
}
export interface Multipliers { bob: number; sway: number; roll: number; breathing: number; impacts: number; rollLimit: number }

const DEG = Math.PI / 180;
/** Comfort sliders -> effective multipliers (the single place the accessibility rules live). */
export function multipliersFrom(m: MotionSettings, out: Multipliers = { bob: 0, sway: 0, roll: 0, breathing: 0, impacts: 0, rollLimit: 0 }): Multipliers {
  const g = m.master / 100, r = m.reduceMotion;
  out.bob = g * (m.bob / 100) * (r ? 0.25 : 1);
  out.sway = g * (m.sway / 100) * (r ? 0 : 1);
  out.roll = g * (m.roll / 100) * (r ? 0.15 : 1);
  out.breathing = g * (m.breathing / 100) * (r ? 0.5 : 1);
  out.impacts = g * (m.impacts / 100) * (r ? 0.3 : 1);
  out.rollLimit = (r ? MOTION.rollLimitReducedDeg : MOTION.rollLimitDeg) * DEG;
  return out;
}

export class CameraMotion {
  // OUTPUT (final, after comfort scaling and caps)
  offX = 0; offY = 0; offZ = 0; pitch = 0; roll = 0;
  /** 0..1 how winded the player is (rises while sprinting, recovers at rest) — visual/audio hook, not a gameplay limiter. */
  exertion = 0;

  private readonly bobAmp = makeSpring();         // smoothed 0..1 "how much are we walking"
  private readonly leanRoll = makeSpring(); private readonly leanX = makeSpring();
  private readonly accelPitch = makeSpring(); private readonly accelZ = makeSpring();
  private readonly settleY = makeSpring(); private readonly footY = makeSpring();
  private readonly bumpY = makeSpring(); private readonly bumpPitch = makeSpring(); private readonly bumpZ = makeSpring();
  private readonly stepY = makeSpring();
  private breathPhase = 0; private prevFwd = 0; private wasMoving = false; private fwdAccel = 0; private bumpCooldown = 0;
  private readonly sink = (s: SpringState): void => { s.x = 0; s.v = 0; };

  reset(): void {
    for (const s of [this.bobAmp, this.leanRoll, this.leanX, this.accelPitch, this.accelZ, this.settleY, this.footY, this.bumpY, this.bumpPitch, this.bumpZ, this.stepY]) this.sink(s);
    this.offX = this.offY = this.offZ = this.pitch = this.roll = this.exertion = 0; this.breathPhase = 0; this.prevFwd = 0; this.wasMoving = false; this.fwdAccel = 0;
  }

  /** Call from the player's footstep event: a small heel-strike kick, stronger when sprinting. */
  footstep(foot: 0 | 1, speed: number, sprintFactor: number, m: Multipliers): void {
    void foot; if (m.impacts <= 0) return;
    springKick(this.footY, -MOTION.footKick * (0.5 + 0.9 * sprintFactor) * Math.min(1.2, speed / 1.55) * m.impacts);
  }

  update(i: MotionInput, m: Multipliers): void {
    const dt = i.dt;
    // ---- smoothed "walking amount" so bob fades in/out instead of popping
    const walkAmt = Math.min(1, i.speed / i.walkSpeed);
    springStep(this.bobAmp, walkAmt, 11, 1, dt);
    const amp = Math.max(0, Math.min(1.3, this.bobAmp.x));
    const sf = i.sprintFactor;
    const lerp = (a: readonly [number, number]): number => a[0] + (a[1] - a[0]) * sf;

    // ---- exertion (visual/audio hook)
    this.exertion += ((sf > 0.5 ? 1 : 0) * 0.22 - (sf > 0.5 ? 0 : 0.10)) * dt; this.exertion = Math.min(1, Math.max(0, this.exertion));

    // ---- breathing: slow, faster and deeper when winded
    const bHz = MOTION.breathHz[0] + (MOTION.breathHz[1] - MOTION.breathHz[0]) * this.exertion;
    this.breathPhase += dt * bHz * Math.PI * 2; const br = Math.sin(this.breathPhase);
    const breathY = br * MOTION.breathY * (1 + 2.2 * this.exertion) * m.breathing;
    const breathP = br * MOTION.breathPitchDeg * DEG * (1 + 2.0 * this.exertion) * m.breathing;

    // ---- phase-locked walk bob / sway / roll / nod (one step = one vertical period, two steps = one lateral cycle)
    const ph = i.stepPhase * Math.PI * 2, half = i.stepPhase * Math.PI;
    const bobY = -lerp(MOTION.bobY) * amp * (0.5 + 0.5 * Math.cos(ph)) * m.bob;
    const swayX = Math.sin(half) * lerp(MOTION.swayX) * amp * m.sway;
    const stepRoll = Math.sin(half) * lerp(MOTION.stepRollDeg) * DEG * amp * m.roll;
    const nod = Math.sin(ph + 0.9) * lerp(MOTION.nodDeg) * DEG * amp * m.bob;

    // ---- lean into turns and strafing (a roll/sway INERTIA — the aim itself is never lagged)
    const turnClamped = Math.max(-5, Math.min(5, i.yawRate));
    springStep(this.leanRoll, -turnClamped * MOTION.turnRollPerRad - Math.max(-1.3, Math.min(1.3, i.lateralSpeed)) / 1.3 * MOTION.strafeRollDeg * DEG * -1, 9, 0.7, dt);
    springStep(this.leanX, -turnClamped * MOTION.turnSwayPerRad, 8, 0.75, dt);

    // ---- weight shift on acceleration, and settling when we stop
    const a = (i.fwdSpeed - this.prevFwd) / Math.max(dt, 1e-6); this.prevFwd = i.fwdSpeed; this.fwdAccel += (a - this.fwdAccel) * Math.min(1, dt * 20);
    springStep(this.accelPitch, -this.fwdAccel * MOTION.accelPitchDegPerMs2 * DEG, 9, 0.6, dt);
    springStep(this.accelZ, -this.fwdAccel * MOTION.accelZPerMs2, 9, 0.6, dt);
    if (this.wasMoving && !i.moving) springKick(this.settleY, -MOTION.settleY * (0.5 + i.walkSpeed * 0 + sf) * 9 * m.impacts);
    this.wasMoving = i.moving;
    springStep(this.settleY, 0, 16, 0.45, dt);
    springStep(this.footY, 0, 22, 0.5, dt);

    // ---- impacts: bump into something
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    if (i.bumpImpact > 0 && this.bumpCooldown <= 0) {
      const k = Math.min(1.4, i.bumpImpact / 3.5) * m.impacts; this.bumpCooldown = 0.25;
      springKick(this.bumpY, -MOTION.bumpY * k * 5); springKick(this.bumpPitch, MOTION.bumpPitchDeg * DEG * k * 14); springKick(this.bumpZ, MOTION.bumpZ * k * 9);
    }
    springStep(this.bumpY, 0, 18, 0.55, dt); springStep(this.bumpPitch, 0, 16, 0.5, dt); springStep(this.bumpZ, 0, 16, 0.55, dt);

    // ---- soft curb steps: the BODY changes height at once, the camera glides (smoothing is a view-stability measure,
    //      so it stays on regardless of the comfort sliders; only the extra "landing" kick is scaled by `impacts`)
    if (i.stepDelta !== 0) { this.stepY.x -= i.stepDelta; if (i.stepDelta < 0) springKick(this.stepY, i.stepDelta * 1.2 * m.impacts); }
    springStep(this.stepY, 0, 13, 0.85, dt);

    // ---- sum, then cap (positions and roll) so no combination of sources can ever exceed comfort limits
    const lim = MOTION.posLimit, cl = (v: number, L: number): number => (v > L ? L : v < -L ? -L : v);
    this.offX = cl(swayX + this.leanX.x * m.sway, lim);
    this.offY = cl(breathY + bobY + this.settleY.x + this.footY.x + this.bumpY.x + this.stepY.x, lim * 2.2);
    this.offZ = cl(this.accelZ.x * m.sway + this.bumpZ.x, lim);
    this.pitch = cl(breathP + nod + this.accelPitch.x * m.sway + this.bumpPitch.x, 4 * DEG);
    this.roll = cl(stepRoll + this.leanRoll.x * m.roll, m.rollLimit);
    if (m.rollLimit <= 0) this.roll = 0;
  }
}
