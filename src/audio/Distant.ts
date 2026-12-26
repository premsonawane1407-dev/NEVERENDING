/**
 * The faint distant noises of the street at night (the brief: "wind, streetlight buzz, faint distant noises"): now and then something far off, never close and never sudden: a car on another
 * street, a door shut somewhere, a gate, a wind chime. Each one is rendered by the synth at its own spot 70 - 180 m away (a spatial panner, so it has a direction and the distance takes most of its
 * level and its highs), at most one at a time, 16 - 42 s apart, never straight ahead (nothing is "there"), and it can be told to keep quiet for a while (the torch and the hand have the stage).
 * No music, no sting: these are the lowest sounds of the street, below the wind.
 */
import type { AudioHost } from './AudioEngine';
import { mulberry32, type Rng } from './rng';
import { SOUNDS, type SoundName } from './synth';

export const DISTANT_KINDS = ['farCar', 'farThud', 'farClank', 'farChime'] as const satisfies readonly SoundName[];
export type DistantKind = (typeof DISTANT_KINDS)[number];
const WEIGHT: Record<DistantKind, number> = { farCar: 0.3, farThud: 0.25, farClank: 0.2, farChime: 0.25 };
/** Nearest and farthest (m) a noise is placed, shortest and longest wait (s) to the next, and the half-width (rad) of the cone straight ahead that stays empty. */
export const DISTANT = { near: 70, far: 180, minGap: 16, maxGap: 42, firstIn: 11, ahead: 0.45 } as const;

export interface DistantPlan { kind: DistantKind; /** radians from straight ahead, positive to the left: never inside +-ahead */ bearing: number; distance: number; /** seconds until the next one */ gap: number }
/** One noise, from the generator alone (pure): which, which way, how far, and when the next one is. Never the same kind twice running. */
export function planDistant(rng: Rng, prev: DistantKind | null): DistantPlan {
  const kinds = DISTANT_KINDS.filter((k) => k !== prev); let total = 0; for (const k of kinds) total += WEIGHT[k]; let x = rng() * total, kind = kinds[kinds.length - 1]!;
  for (const k of kinds) { x -= WEIGHT[k]; if (x < 0) { kind = k; break; } }
  const span = 2 * Math.PI - 2 * DISTANT.ahead, b = rng() * span, bearing = b < span / 2 ? DISTANT.ahead + b : -DISTANT.ahead - (b - span / 2);   // left half, then right half, both outside the cone ahead
  return { kind, bearing: wrap(bearing), distance: DISTANT.near + (DISTANT.far - DISTANT.near) * rng(), gap: DISTANT.minGap + (DISTANT.maxGap - DISTANT.minGap) * rng() };
}
const wrap = (a: number): number => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
/** Where a planned noise stands, on the ground plane, for a listener at (px, pz) facing (fx, fz): `distance` away, turned `bearing` to the listener's left (the game faces +z with +x to its left). */
export function placeDistant(plan: Pick<DistantPlan, 'bearing' | 'distance'>, px: number, pz: number, fx: number, fz: number): { x: number; z: number } {
  const th = Math.atan2(fx, fz) + plan.bearing; return { x: px + Math.sin(th) * plan.distance, z: pz + Math.cos(th) * plan.distance };
}
/** How loud each kind is at 20 m: the level before distance (farCar and farChime are the softest). The listener gets this over the distance law below. */
export const DISTANT_LEVEL: Record<DistantKind, number> = { farCar: 1, farThud: 1, farClank: 1, farChime: 1 };

export class DistantNoises {
  /** What has played: for the tests. */
  readonly events: Array<{ t: number; kind: DistantKind; bearing: number; distance: number }> = [];
  private nextIn: number = DISTANT.firstIn; private quietFor = 0; private prev: DistantKind | null = null; private busyUntil = 0;
  constructor(private readonly engine: AudioHost, private readonly rng: Rng = mulberry32(31)) {}
  /** Keep silent for `seconds` (the sound already scheduled still plays out). */
  quiet(seconds: number): void { this.quietFor = Math.max(this.quietFor, seconds); }
  /** Per frame, with the listener's position and the horizontal direction it faces. */
  update(dt: number, px: number, py: number, pz: number, fx: number, fz: number): void {
    if (!this.engine.running) return;
    if (this.quietFor > 0) { this.quietFor -= dt; return; }
    this.nextIn -= dt; if (this.nextIn > 0 || this.engine.now < this.busyUntil) return;
    const plan = planDistant(this.rng, this.prev); this.nextIn = plan.gap; this.prev = plan.kind; this.play(plan, px, py, pz, fx, fz);
  }
  /** Play one noise now at the place the plan says, relative to a listener at (px, py, pz) facing (fx, fz). */
  play(plan: DistantPlan, px: number, py: number, pz: number, fx: number, fz: number): number {
    const { ctx, buses } = this.engine, { x, z } = placeDistant(plan, px, pz, fx, fz), y = py + 2 + 4 * this.rng();
    const lp = ctx.createBiquadFilter(), pan = ctx.createPanner(), t = this.engine.now + 0.02;
    lp.type = 'lowpass'; lp.frequency.value = Math.max(1500, 4200 - plan.distance * 14); lp.Q.value = 0.5;      // the air takes the highs of what is far away
    pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = 20; pan.rolloffFactor = 1; pan.maxDistance = 400; pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z;
    const street = this.engine.street ?? buses.ambience; lp.connect(pan); pan.connect(street.dry);
    const dur = SOUNDS[plan.kind](ctx, { dry: lp, wet: street.wet }, t, { rng: this.rng, gain: DISTANT_LEVEL[plan.kind] });
    this.busyUntil = t + dur + 2; this.events.push({ t, kind: plan.kind, bearing: plan.bearing, distance: plan.distance }); if (this.events.length > 200) this.events.splice(0, 100);
    if (typeof setTimeout === 'function') setTimeout(() => { lp.disconnect(); pan.disconnect(); }, (dur + 3) * 1000);
    return dur;
  }
}
