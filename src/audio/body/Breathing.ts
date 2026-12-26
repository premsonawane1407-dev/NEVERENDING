/**
 * Your breath and your heart (the sound brief of 2026-12-26, part 3). Pure models: they say when the next breath or beat falls, which kind and how loud;
 * PlayerSound plays them from the recorded banks.
 *
 * The body behind it (references in docs/EXPANSION/STAGE5_SOUND.md, "Breathing and heart"):
 *  - rate: an adult at rest breathes 12 - 16 times a minute, walking a little more, running hard 40 - 50 (Guyton and Hall, "Textbook of Medical Physiology",
 *    ch. 42); after a hard effort the breath stays fast and slows over the next minute (the fast part of the oxygen debt has a half-time of about 30 s:
 *    Gaesser and Brooks 1984), so a sprint is paid for after it ends: `debt` here builds while sprinting and drains over tens of seconds;
 *  - fear speeds the breath and makes it shallow and uneven; a fright first stops it (the startle reflex holds the breath for a second or two), then
 *    it comes back as a gasp and fast panting (Masaoka and Homma 2001, breathing and anxiety); while hiding, a person holds it back and breathes slowly
 *    through the nose, now and then failing (an involuntary deeper breath), and lets it go fast once the danger has passed;
 *  - the heart: about 60 - 70 beats a minute at rest, up to 150 - 170 in fear or a sprint; heard only when it pounds (fear, exhaustion), and it fades
 *    if it pounds for long, so it never becomes a steady drone (the brief: "must not become an annoying continuous effect"; Dead Space and Outlast use
 *    the heart only at the peaks).
 */
import type { Rng } from '../rng';

export type BreathKind = 'calm' | 'heavy' | 'panic' | 'gasp';
export interface BreathInput { /** 0 standing still .. 0.15 walking .. 0.6 running .. 1 sprinting */ effort: number; /** 0..1 */ fear: number; hiding: boolean; /** she is very close to where you hide */ near: boolean; alive: boolean }
export interface BreathEvent { kind: BreathKind; /** linear level */ gain: number; /** how long it may last (s): the clip is cut there */ length: number; /** the breath sound of a hidden person: muffled */ muffled: boolean }

export const BREATH = {
  /** breaths a minute: at rest, walking, sprinting (fresh), the most with fear, and hiding */ rest: 14, walk: 18, sprint: 44, fear: 20, hidden: 10,
  /** oxygen debt 0..1: how fast a sprint (or a run) builds it, and its time constant draining (s) at rest and walking */ build: 1 / 14, buildRun: 1 / 40, drainRest: 22, drainWalk: 34,
  /** a fright: the breath stops this long (s, random within), then a gasp */ holdMin: 0.9, holdMax: 2.0,
  /** levels (dB against a recorded breath): calm at rest is barely there; heavy and panic come up with debt and fear */ calmDb: -20, walkDb: -16, heavyDb: -9, panicDb: -6, gaspDb: -2, hiddenDb: -14,
  /** hiding: chance a second that a held breath slips out (more with debt) */ slip: 0.06,
};
const DB = (d: number): number => 10 ** (d / 20);
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);

export class BreathModel {
  /** 0..1 how out of breath */ debt = 0;
  /** breaths a minute now (smoothed) */ rate: number = BREATH.rest;
  private wait = 1.2; private hold = 0; private afterHold = 0; private relief = 0; private wasNear = false; private phase: 0 | 1 = 0;
  constructor(private readonly rng: Rng) {}

  /** A fright (she is seen, a sound right behind): the breath stops, then comes back as a gasp and panting. */
  startle(): void { if (this.hold > 0) return; this.hold = BREATH.holdMin + (BREATH.holdMax - BREATH.holdMin) * this.rng(); this.afterHold = 6; this.wait = this.hold; }

  /** Advance by `dt`; returns the breath to start now, if one is due. */
  update(dt: number, i: BreathInput): BreathEvent | null {
    const B = BREATH;
    if (!i.alive) { this.debt = 0; return null; }
    // the debt: built by hard effort, paid back slowly
    if (i.effort > 0.5) this.debt = clamp(this.debt + dt * (i.effort > 0.9 ? B.build : B.buildRun));
    else this.debt *= Math.exp(-dt / (i.effort > 0.1 ? B.drainWalk : B.drainRest));
    // she came close while you were hidden, then went: you let the breath go
    if (i.near && !this.wasNear) { this.hold = Math.max(this.hold, 1.5 + this.rng()); this.wait = Math.max(this.wait, this.hold); }
    if (!i.near && this.wasNear) { this.relief = 8; this.afterHold = Math.max(this.afterHold, 4); }
    this.wasNear = i.near; this.relief = Math.max(0, this.relief - dt); this.afterHold = Math.max(0, this.afterHold - dt);
    const target = i.hiding && !this.relief ? B.hidden + 12 * this.debt + 6 * i.fear
      : B.rest + (B.walk - B.rest) * clamp(i.effort / 0.15) + (B.sprint - B.walk) * Math.max(this.debt, clamp((i.effort - 0.15) / 0.85) * 0.6) + B.fear * i.fear + (this.relief ? 10 : 0);
    this.rate += (Math.min(52, target) - this.rate) * Math.min(1, dt / 2.5);
    if (this.hold > 0) { this.hold -= dt; if (this.hold <= 0) { this.wait = 0.25 + this.rng() * 0.2; return { kind: 'gasp', gain: DB(B.gaspDb), length: 0.9, muffled: i.hiding && !i.near }; } return null; }
    if (i.near && i.hiding) return null;                                                    // holding it while she is right there
    this.wait -= dt; if (this.wait > 0) return null;
    const half = 60 / this.rate / 2, uneven = 1 + (this.rng() * 2 - 1) * (0.08 + 0.35 * i.fear);
    this.wait = half * uneven; this.phase = this.phase ? 0 : 1;
    const panic = i.fear > 0.55 || this.afterHold > 0, heavy = this.debt > 0.3 || this.rate > 26 || this.relief > 0;
    if (i.hiding && !this.relief) {
      const slip = this.rng() < B.slip * half * 2 * (0.5 + this.debt + i.fear);
      return { kind: slip ? 'heavy' : 'calm', gain: DB(B.hiddenDb + (slip ? 6 : 0) + 6 * this.debt), length: half * 1.05, muffled: true };
    }
    if (panic) return { kind: 'panic', gain: DB(B.panicDb + 4 * i.fear), length: half * 1.1, muffled: false };
    if (heavy) return { kind: 'heavy', gain: DB(B.heavyDb + 8 * this.debt), length: half * 1.1, muffled: false };
    return { kind: 'calm', gain: DB(i.effort > 0.1 ? B.walkDb : B.calmDb), length: half * 1.2, muffled: false };
  }
}

export const HEART = { rest: 64, max: 168, /** heard from this much pounding (0..1) */ from: 0.2, /** after pounding this long (s) it fades to `worn` of its level */ wear: 22, worn: 0.4 };
export class HeartModel {
  /** beats a minute now */ bpm: number = HEART.rest;
  /** 0..1 how loud the beats are now */ level = 0;
  /** 0..1, the push of the last beat (the screen edge follows it) */ pulse = 0;
  private beat = 0; private loud = 0; private kick = 0;
  /** a fright: the heart jumps (faster and louder at once) */
  startle(): void { this.kick = 1; this.loud = 0; }
  /** Advance; true when a beat falls now. */
  update(dt: number, fear: number, debt: number, alive: boolean): boolean {
    this.kick = Math.max(0, this.kick - dt / 6);
    const drive = clamp(Math.max(fear, 0.75 * debt, this.kick)), want = HEART.rest + (HEART.max - HEART.rest) * drive;
    this.bpm += (want - this.bpm) * Math.min(1, dt / (want > this.bpm ? 1.2 : 6));
    const raw = alive ? clamp((drive - HEART.from) / (1 - HEART.from)) : 0;
    this.loud = raw > 0.3 ? this.loud + dt : Math.max(0, this.loud - dt * 2);
    const worn = 1 - (1 - HEART.worn) * clamp((this.loud - HEART.wear) / 10);
    this.level += (raw * worn - this.level) * Math.min(1, dt * 3);
    this.pulse = Math.max(0, this.pulse - dt * 4.5);
    this.beat += dt * this.bpm / 60; if (this.beat < 1) return false;
    this.beat -= 1; this.pulse = 1; return this.level > 0.02;
  }
}
