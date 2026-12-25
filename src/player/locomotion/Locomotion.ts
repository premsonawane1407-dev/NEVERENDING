/**
 * How the one you play gets about in the third-person view: which way the body faces, how fast it may turn, when it starts, stops and turns round, worked out
 * BEFORE the body is moved (PlayerController then moves it the way this says). Numbers only, no three.js, so that it can be tested.
 *
 * Two ways of carrying yourself (docs/CHARACTER_REALISM/LOCOMOTION.md):
 *   free   (the default): the camera goes where you like and the body goes where you send it. Pushing a direction turns her to face it and she walks that way, the
 *          way the Resident Evil remakes and The Last of Us Part II move a character outside aiming. Standing still she does not turn with the camera, so you can
 *          swing it round and look at her face.
 *   focus  (right mouse button held): she keeps facing where you look, sidesteps and backs away with the torch still on it (the old behaviour, chase.faceStep).
 *
 * The free mode is built from what a person can actually do:
 *   - A turn is limited by the grip the feet have on the ground: the sideways (centripetal) acceleration of a turn, speed x turn rate, stays under about 0.55 g,
 *     so a walk can turn sharply and a sprint has to swing wide or slow down (Chang & Kram 2007, running on flat curves). The body never turns faster than its
 *     velocity can follow, which is what keeps the planted foot from skating sideways.
 *   - She slows into a sharp change of direction instead of keeping her speed round it (Patla et al. 1991 and 1999: speed drops in the step before a turn).
 *   - Turning by more than ~40 degrees from standing is a turn on the spot: she comes round on stepping feet (FootPlanter) and steps off as she comes round,
 *     never sliding sideways first (Hase & Stein 1999, spin and step turns; Thigpen et al. 2000, 180 degree turn ~ 1 - 1.5 s in two to three steps).
 *   - A start shifts the weight onto the stance leg before the first step: about a tenth of a second of anticipation (Crenna & Frigo 1991, anticipatory postural
 *     adjustments 100 - 150 ms before heel-off).
 *   - A stop from a walk takes about a step, from a sprint two or three (braking ~4.5 m/s2 unless she has to); reversing a sprint is a hard plant and pivot:
 *     brake, turn on the planted foot once slow enough, push off the other way (Jindrich & Qiao 2009; Hader et al. 2015 on change-of-direction braking).
 */
import { faceStep, type Facing } from '../chase';
import { Crouch, CROUCH_CFG } from './Crouch';

const DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export const LOCO = {
  /** anticipation before the first step (s) */ startDelay: 0.08,
  /** standing: a wish this far off the way she faces is a turn on the spot (radians) */ turnInPlace: 40 * DEG,
  /** turning on the spot: top rate (rad/s; 180 degrees in about 0.9 s with the run-up and slow-down) and angular acceleration (rad/s2) */ spinRate: 5.2, spinAccel: 26,
  /** she steps off out of a turn on the spot once within this of the way she wants to go (radians, a smooth window) */ goWithin: [60 * DEG, 20 * DEG] as const,
  /** the sideways acceleration a turn may ask of the feet (m/s2, ~0.55 g) */ lateral: 5.4,
  /** top turn rate on the move, whatever the speed (rad/s), and the angular acceleration of the body (rad/s2) */ moveRate: 5.5, moveAccel: 22,
  /** how much of her speed is left facing a wish 90+ degrees off: walking, sprinting */ slowWalk: 0.55, slowRun: 0.3,
  /** braking (m/s2): a walk stopping, a sprint stopping, a hard stop (the plant of a reversal) */ stopWalk: 7, stopRun: 4.5, brake: 7.5,
  /** a reversal: the wish is this far behind her, she is going at least this fast; she turns on the planted foot below plantSpeed */ pivotAngle: 135 * DEG, pivotSpeed: 2.6, plantSpeed: 0.45, pivotRate: 6.5, pivotAccel: 32,
  /** sprint speed of a person going flat out in a street, for the slowdown curves (m/s) */ run: 3.5, walk: 1.55,
};

export type Phase = 'idle' | 'start' | 'move' | 'stop' | 'turn' | 'pivot';
export type LocoEvent = 'start' | 'stop' | 'turn' | 'pivot' | 'pivotOut' | 'mode';
export interface Wish { /** world direction of the stick, magnitude 0..1 */ x: number; z: number; sprint: boolean; /** hold the facing on the view (right mouse) */ focus: boolean; /** the view yaw (0 looks down -z) */ viewYaw: number }
export interface Drive { /** world direction and share of full speed she is to move at, magnitude 0..1 */ x: number; z: number; sprint: boolean; /** braking (m/s2) when the wanted speed is below the current one */ decel: number;
  /** crouched: her own full speed (m/s) and acceleration, in place of the walk's */ speed?: number; accel?: number }
export interface Body { vx: number; vz: number; speed: number; sprinting: boolean }

export class Locomotion {
  /** which way the body faces (0 = +z, a model's heading) */ heading = 0;
  /** how fast it is turning (rad/s, + to her left) */ turnRate = 0;
  phase: Phase = 'idle';
  mode: 'free' | 'focus' = 'free';
  /** focus mode only: walking backwards */ backwards = false;
  /** seconds in the current phase */ t = 0;
  ready = false;
  /** crouching (C toggles it; player/locomotion/Crouch.ts): the states, the posture, the speeds and the height */ readonly crouch = new Crouch();
  /** the lowest overhang over her (m; Infinity: open sky), set by whoever moves her before each step: she cannot stand up under one */ headroom = Infinity;
  /** crouched, or on the way down (setting it asks for it; an overhang can keep her down) */
  get crouching(): boolean { return this.crouch.crouched || this.crouch.wanted; }
  set crouching(v: boolean) { this.crouch.wanted = v; }
  /** crouched: the speed, acceleration and braking to move her at (also in the focus mode, where the keys move her); null standing */
  crouchDrive(fast: boolean): { speed: number; accel: number; decel: number } | null {
    if (!this.crouch.crouched) return null; const C = CROUCH_CFG; this.cd.speed = fast ? C.fast : C.walk; this.cd.accel = C.accel; this.cd.decel = C.decel; return this.cd;
  }
  private readonly cd = { speed: 0, accel: 0, decel: 0 };
  /** the last thing that changed state; read and cleared by whoever animates her (inertialized transitions) */ event: LocoEvent | null = null;
  private readonly face: Facing = { heading: 0, backwards: false, turning: false };
  private readonly out: Drive = { x: 0, z: 0, sprint: false, decel: LOCO.stopWalk };

  reset(heading: number): void { this.heading = wrapAngle(heading); this.turnRate = 0; this.phase = 'idle'; this.t = 0; this.backwards = false; this.ready = true; this.face.heading = this.heading; this.face.backwards = false; this.face.turning = false; }

  private go(p: Phase, e: LocoEvent | null): void { if (this.phase === p) return; this.phase = p; this.t = 0; if (e) this.event = e; }

  /** turn toward `target` with a top rate and an angular acceleration: the fastest turn that arrives without overshooting (a bang-bang profile) */
  private turnToward(target: number, maxRate: number, accel: number, dt: number): number {
    const err = wrapAngle(target - this.heading), want = Math.sign(err) * Math.min(maxRate, Math.sqrt(2 * accel * Math.abs(err)));
    this.turnRate += clamp(want - this.turnRate, -accel * dt, accel * dt);
    let step = this.turnRate * dt; if (Math.abs(step) > Math.abs(err) && Math.sign(step) === Math.sign(err)) { step = err; this.turnRate = 0; }
    this.heading = wrapAngle(this.heading + step); return err;
  }

  /**
   * One fixed step, before the body moves. `body` is how it is moving now. Returns where to send it, or null in the focus mode (move it by the keys against the
   * view as in first person, then call `afterFocus`).
   */
  step(dt: number, w: Wish, body: Body): Drive | null {
    if (!this.ready) this.reset(wrapAngle(w.viewYaw + Math.PI));
    this.t += dt;
    const mode = w.focus ? 'focus' : 'free';
    if (mode !== this.mode) { this.mode = mode; this.event = 'mode'; this.face.heading = this.heading; this.face.backwards = false; this.face.turning = false; if (mode === 'free') { this.backwards = false; this.go(body.speed > 0.3 ? 'move' : 'idle', null); } }
    this.crouch.update(dt, body.speed, w.sprint && Math.hypot(w.x, w.z) > 0.1, this.headroom);   // (shift held crouched: a fast crouch; held on, she comes up into a run)
    if (mode === 'focus') return null;

    const mag = Math.min(1, Math.hypot(w.x, w.z)), wants = mag > 0.1, v = body.speed;
    const target = wants ? Math.atan2(w.x, w.z) : this.heading, err = wrapAngle(target - this.heading), off = Math.abs(err);
    const runK = smooth(LOCO.walk, LOCO.run, v), out = this.out; out.sprint = false; out.decel = LOCO.stopWalk + (LOCO.stopRun - LOCO.stopWalk) * runK;
    let share = 0;

    switch (this.phase) {
      case 'idle':
        this.turnToward(this.heading, LOCO.spinRate, LOCO.spinAccel, dt);
        if (wants) this.go(off > LOCO.turnInPlace ? 'turn' : 'start', off > LOCO.turnInPlace ? 'turn' : 'start');
        break;
      case 'start':
        this.turnToward(target, LOCO.spinRate, LOCO.spinAccel, dt);
        if (!wants) { this.go('idle', null); break; }
        if (this.t >= LOCO.startDelay) this.go('move', null);
        break;
      case 'turn': {
        const left = Math.abs(this.turnToward(target, LOCO.spinRate, LOCO.spinAccel, dt));
        if (!wants) { if (Math.abs(this.turnRate) < 0.2) this.go('idle', null); break; }
        share = mag * (1 - smooth(LOCO.goWithin[1], LOCO.goWithin[0], left));          // she steps off as she comes round
        if (left < LOCO.goWithin[1]) this.go('move', null);
        break;
      }
      case 'move': {
        if (!wants) { this.go('stop', 'stop'); break; }
        if (off > LOCO.pivotAngle && v > LOCO.pivotSpeed) { this.go('pivot', 'pivot'); break; }
        const cap = Math.min(LOCO.moveRate, LOCO.lateral / Math.max(v, 0.6));
        this.turnToward(target, cap, LOCO.moveAccel, dt);
        const left = Math.abs(wrapAngle(target - this.heading)), slowest = LOCO.slowWalk + (LOCO.slowRun - LOCO.slowWalk) * runK;
        share = mag * (1 - (1 - slowest) * smooth(25 * DEG, 100 * DEG, left));
        out.sprint = w.sprint && share > 0.5;
        break;
      }
      case 'stop':
        this.turnToward(wants ? target : this.heading, LOCO.lateral / Math.max(v, 0.6), LOCO.moveAccel, dt);
        if (wants) { if (off > LOCO.pivotAngle && v > LOCO.pivotSpeed) this.go('pivot', 'pivot'); else this.go(v < 0.3 && off > LOCO.turnInPlace ? 'turn' : 'move', v < 0.3 && off > LOCO.turnInPlace ? 'turn' : 'start'); break; }
        if (v < 0.15 && Math.abs(this.turnRate) < 0.2) this.go('idle', null);
        break;
      case 'pivot': {
        out.decel = LOCO.brake;
        const planted = v < LOCO.plantSpeed;
        const left = Math.abs(this.turnToward(target, planted ? LOCO.pivotRate : Math.min(1.2, (LOCO.lateral / Math.max(v, 0.6)) * 0.3), planted ? LOCO.pivotAccel : LOCO.moveAccel, dt));
        if (!wants) { this.go('stop', null); break; }
        if (planted) share = mag * (1 - smooth(20 * DEG, 50 * DEG, left));                  // pushing off the other way as she comes round
        if (planted && left < 20 * DEG) this.go('move', 'pivotOut');
        break;
      }
    }
    const cd = this.crouchDrive(w.sprint); out.speed = cd?.speed; out.accel = cd?.accel; if (cd) { out.sprint = false; if (this.phase !== 'pivot') out.decel = cd.decel; }
    out.x = Math.sin(this.heading) * share; out.z = Math.cos(this.heading) * share;
    return out;
  }

  /** the focus mode, after the body has moved: face the view, back away from it, as the over-the-shoulder view always did */
  afterFocus(dt: number, viewYaw: number, body: Body): void {
    const before = this.heading; faceStep(this.face, viewYaw, body.vx, body.vz, body.speed, body.sprinting, dt);
    this.heading = this.face.heading; this.backwards = this.face.backwards; this.turnRate = dt > 0 ? wrapAngle(this.heading - before) / dt : 0;
    this.phase = body.speed > 0.25 ? 'move' : 'idle';
  }

  /** read and clear the last event */
  take(): LocoEvent | null { const e = this.event; this.event = null; return e; }
}

/** the world direction the movement keys point, against the view (W = where the camera looks, flattened) */
export function wishFromKeys(fwd: number, right: number, viewYaw: number, out: { x: number; z: number }): { x: number; z: number } {
  let f = fwd, r = right; const m = Math.hypot(f, r); if (m > 1) { f /= m; r /= m; }
  const s = Math.sin(viewYaw), c = Math.cos(viewYaw);
  out.x = -s * f + c * r; out.z = -c * f - s * r; return out;
}
