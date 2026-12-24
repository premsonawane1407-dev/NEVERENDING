/**
 * The opening of the game as DATA: one pure function of time, `sampleIntro(plan, t)`. No DOM, no three.js, no randomness that is not seeded, so it can be
 * scrubbed to any second (stills, tests) and always gives the same frame.
 *
 *   0.0 - 2.4   black. Only sound: wind, a very low room tone, the street's electric hum.
 *   2.4 - 4.2   the picture comes up out of black at a very low exposure: the first thing you see is nothing but the glow of a distant lamp.
 *   3.0 - 8.0   the street lights ignite one after another, from the far end toward you: a flicker, a tick, then a steady glow and a hum (far -> near).
 *   4 - 18      the exposure opens like an eye adjusting; the street slowly emerges from the dark and the fog.
 *   6.2 - 21    the camera creeps down the road centre line toward the place the game starts, rising from near the asphalt to eye height, a slow push-in.
 *   15.4 - 19   the title ignites letter by letter, like the street lamps did. Then the tagline.
 *   19.6 - 22   the black bars of the letterbox slide away, the camera comes to rest and starts to breathe, the menu fades in.
 *
 * "reduce motion" (the player's comfort setting, or the OS preference) keeps the same story but never moves the camera: the street is already where it
 * will be, the picture still comes up out of black, the lamps still ignite, the title still lights. "reduced flashing" removes the lamp flicker.
 */
import { hash01, lerp, makeTravelProfile, ramp, smooth, smoother } from './timeline';

/** Eye height of the menu camera: 6.5 cm above the gameplay eye (1.45 m); NEW GAME lowers it to the player's own eye height. */
export const MENU_EYE_LIFT = 0.065;

export interface IntroOptions { reduceMotion: boolean; reducedFlashing: boolean }

export interface IntroPlan {
  readonly reduceMotion: boolean; readonly reducedFlashing: boolean;
  /** seconds until everything is in place; the menu answers input from `interactiveAt` */
  readonly duration: number; readonly interactiveAt: number;
  readonly black: readonly [number, number];
  readonly bars: { readonly inEnd: number; readonly out: readonly [number, number] };
  /** extra exposure, EV: [time, value] knots joined with smooth steps */
  readonly ev: ReadonlyArray<readonly [number, number]>;
  /** the first lamp ignites at `start`, the last at `end` (the nearest to the camera), each with a `burst` of flicker */
  readonly lamps: { readonly start: number; readonly end: number; readonly burst: number };
  /** The dark that walks toward the camera: the lamps ahead go out one after another (`step` s apart, starting at `at`), then come back (from `backAt`, `backStep` apart). Null in the calm opening and with reduced flashing. */
  readonly outage: { readonly at: number; readonly step: number; readonly backAt: number; readonly backStep: number } | null;
  readonly glide: readonly [number, number];
  readonly title: readonly [number, number]; readonly tagline: readonly [number, number]; readonly menu: readonly [number, number];
  readonly breath: readonly [number, number];
  /** start time of the flicker-up of each title letter, by reading order */
  readonly letterAt: readonly number[];
}

export interface IntroFrame {
  t: number; done: boolean; interactive: boolean;
  /** opacity of the black cover over the picture */ black: number;
  /** extra exposure (EV, <= 0) */ ev: number;
  /** letterbox bars, 1 = fully closed */ bars: number;
  /** fraction of the glide still to travel: 1 = at the far start, 0 = at the final spot */ pathFrac: number;
  /** how fast the camera is moving, as a fraction of the glide per second */ speedFrac: number;
  /** camera height relative to the final eye height (m, <= 0) */ dy: number;
  /** extra aim, radians, relative to the final aim */ yaw: number; pitch: number; roll: number;
  /** 0..1 how much of the body's breathing is in the picture */ breath: number;
  title: number; tagline: number; menu: number;
}

/** Yaw (rad) the final view is turned toward the left of the road axis, so the vanishing point sits right of centre and the left third is free for the menu text. */
export const FINAL_YAW_OFFSET = 0.2;

const FULL = { black: [2.4, 4.2], barsIn: 1.4, barsOut: [19.6, 21.8], ev: [[0, -4.0], [2.4, -3.8], [5.0, -2.1], [8.5, -0.9], [12.5, -0.3], [16.0, 0]], lamps: { start: 3.0, end: 11.0, burst: 0.62 }, outage: { at: 12.6, step: 0.9, backAt: 15.6, backStep: 0.7 }, glide: [6.2, 21.0], title: [15.4, 19.0], tagline: [19.2, 20.6], menu: [20.6, 23.0], breath: [19.5, 22.5], duration: 24.0, interactiveAt: 22.0 } as const;
const CALM = { black: [0.6, 2.4], barsIn: 0.8, barsOut: [6.8, 8.4], ev: [[0, -4.2], [0.6, -4.2], [3.0, -1.6], [7.0, 0]], lamps: { start: 1.0, end: 4.2, burst: 0.62 }, outage: null, glide: [0, 0], title: [4.6, 7.4], tagline: [7.2, 8.4], menu: [8.4, 10.2], breath: [8.0, 10.5], duration: 11.5, interactiveAt: 10.0 } as const;

/** Reading order of the title letters ("THE" first, then NEVERENDING left to right with a little scatter), each lighting up at its own moment. */
function letterTimes(n: number, a: number, b: number, theLen = 3): number[] {
  const out = new Array<number>(n).fill(a);
  const rest = n - theLen; if (rest <= 0) return out;
  for (let i = 0; i < theLen; i++) out[i] = a + (i / theLen) * (b - a) * 0.12;
  const order = Array.from({ length: rest }, (_, i) => ({ i, key: i + 3.2 * (hash01(i * 17 + 3) - 0.5) })).sort((p, q) => p.key - q.key);
  order.forEach((o, rank) => { out[theLen + o.i] = a + (b - a) * (0.2 + 0.8 * (rank / Math.max(1, rest - 1))) - 0.0; });
  return out;
}

export function makePlan(o: IntroOptions, letters = 14): IntroPlan {
  const P = o.reduceMotion ? CALM : FULL;
  const title: readonly [number, number] = P.title;
  const plan: IntroPlan = {
    reduceMotion: o.reduceMotion, reducedFlashing: o.reducedFlashing, duration: P.duration, interactiveAt: P.interactiveAt,
    black: P.black, bars: { inEnd: P.barsIn, out: P.barsOut }, ev: P.ev, lamps: P.lamps, outage: o.reduceMotion || o.reducedFlashing ? null : P.outage, glide: P.glide, title, tagline: P.tagline, menu: P.menu, breath: P.breath,
    letterAt: letterTimes(letters, title[0], title[1] - 0.45),
  };
  return plan;
}

const PROFILE = makeTravelProfile(0.22, 0.45);
const FLICKER = [0.05, 0.12, 0.08, 0.18, 0.17];
/** How far the camera glides, nominally (m). The director shortens it if the hero place has less road behind it; a shorter glide is only slower. */
export const GLIDE_DISTANCE = 20;

function evAt(plan: IntroPlan, t: number): number {
  const k = plan.ev; if (t <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) { const a = k[i - 1]!, b = k[i]!; if (t <= b[0]) return lerp(a[1], b[1], smooth(t, a[0], b[0])); }
  return k[k.length - 1]![1];
}

/** The whole picture at time t. */
export function sampleIntro(plan: IntroPlan, t: number): IntroFrame {
  const tt = Math.max(0, t);
  const calm = plan.reduceMotion;
  const [g0, g1] = plan.glide; const u = calm ? 1 : ramp(tt, g0, g1);
    const settle = calm ? 1 : smoother(tt, g0 + 1.0, g1 - 0.5);
  const sway = calm ? 0 : 1 - smoother(tt, g1 - 2.5, g1 + 0.5);                 // a little hand-held life while it moves, none once it has come to rest
  return {
    t: tt, done: tt >= plan.duration, interactive: tt >= plan.interactiveAt,
    black: 1 - smooth(tt, plan.black[0], plan.black[1]),
    ev: evAt(plan, tt),
    bars: smooth(tt, 0, plan.bars.inEnd) * (1 - smooth(tt, plan.bars.out[0], plan.bars.out[1])),
    pathFrac: calm ? 0 : 1 - PROFILE.dist(u), speedFrac: calm ? 0 : PROFILE.speed(u) / (g1 - g0),
    dy: calm ? 0 : (smoother(tt, g0, g1 - 0.5) - 1) * 0.58,
    yaw: calm ? 0 : (settle - 1) * FINAL_YAW_OFFSET + 0.010 * Math.sin(tt * 0.37 + 0.6) * sway,
    pitch: calm ? 0 : (smoother(tt, g0 + 0.5, g1) - 1) * 0.05 + 0.004 * Math.sin(tt * 0.53) * sway,
    roll: calm ? 0 : (1 - smoother(tt, g0, g1 - 1.5)) * 0.10 + 0.0022 * Math.sin(tt * 0.71 + 1.3) * sway,
    breath: smooth(tt, plan.breath[0], plan.breath[1]),
    title: ramp(tt, plan.title[0], plan.title[1]), tagline: smooth(tt, plan.tagline[0], plan.tagline[1]), menu: ramp(tt, plan.menu[0], plan.menu[1]),
  };
}

// ------------------------------------------------------------------------------------------------ lamps and letters
/** When lamp k of `n` (0 = the farthest from the camera) starts to ignite: spread from `start` to `end`, a little quicker at the start, so the near ones come last and slowest. */
export const lampIgniteAt = (plan: IntroPlan, k: number, n: number): number => (n <= 1 ? plan.lamps.start : plan.lamps.start + (plan.lamps.end - plan.lamps.start) * Math.pow(k / (n - 1), 0.85));
/** The lengths (s) of the five flicker segments of lamp k: on, off, on, off, on. They fill the burst exactly, so it always ends lit. */
function flickerSegments(plan: IntroPlan, k: number): number[] {
  const w = FLICKER.map((d, i) => d * (0.75 + 0.5 * hash01(k * 31 + i * 7 + 5))), sum = w.reduce((p, q) => p + q, 0);
  return w.map((x) => (x / sum) * plan.lamps.burst);
}
/**
 * Is lamp k (of n) lit at time t? Before its moment: dark. Then a short burst of on / off (a failing ballast catching), then steady. With "reduced flashing" it
 * simply switches on once. Pure and deterministic: the same lamp flickers the same way every time.
 */
export function lampLit(plan: IntroPlan, k: number, n: number, t: number): boolean {
  const tau = t - lampIgniteAt(plan, k, n); if (tau < 0) return false;
  if (plan.reducedFlashing || tau >= plan.lamps.burst) return true;
  const seg = flickerSegments(plan, k); let acc = 0; for (let i = 0; i < seg.length; i++) { acc += seg[i]!; if (tau < acc) return i % 2 === 0; }
  return true;
}
/** Every change of state of lamp k, in time order: lit at its moment, then the flicker's off / on edges. (The sound of a lamp is driven by these, so it matches lampLit exactly.) */
export function lampEdges(plan: IntroPlan, k: number, n: number): Array<{ t: number; lit: boolean }> {
  const t0 = lampIgniteAt(plan, k, n), edges = [{ t: t0, lit: true }]; if (plan.reducedFlashing) return edges;
  const seg = flickerSegments(plan, k); let acc = 0; for (let i = 0; i < seg.length - 1; i++) { acc += seg[i]!; edges.push({ t: t0 + acc, lit: i % 2 === 1 }); }
  return edges;
}

// ------------------------------------------------------------------------------------------------ the dark that walks toward you
/** A lamp failing: it stutters, then goes out at 0. Relative times (s) and the state from then on. */
const FAIL: ReadonlyArray<readonly [number, boolean]> = [[-0.34, false], [-0.24, true], [-0.12, false], [-0.07, true], [0, false]];
/** The same lamp coming back: it catches, drops, catches, and holds. */
const RETURN: ReadonlyArray<readonly [number, boolean]> = [[0, true], [0.09, false], [0.26, true], [0.33, false], [0.52, true]];
/** Every change of state of the lamp of `rank` (0 = the farthest of the lamps ahead of the camera) during the outage, in time order. Empty if there is no outage or rank < 0. */
export function outageEdges(plan: IntroPlan, rank: number): Array<{ t: number; lit: boolean }> {
  const o = plan.outage; if (!o || rank < 0) return [];
  const out = o.at + rank * o.step, back = o.backAt + rank * o.backStep;
  return [...FAIL.map(([d, lit]) => ({ t: out + d, lit })), ...RETURN.map(([d, lit]) => ({ t: back + d, lit }))];
}
/** Is the lamp of this rank lit at time t as far as the outage is concerned? (True before it and after it.) */
export function outageLit(plan: IntroPlan, rank: number, t: number): boolean {
  let lit = true; for (const e of outageEdges(plan, rank)) { if (e.t <= t) lit = e.lit; else break; } return lit;
}

/** Brightness 0..1 of title letter i at time t: dark, a short flicker as it catches, then lit (a soft, steady glow if flashing is reduced). */
export function letterAlpha(plan: IntroPlan, i: number, t: number): number {
  const at = plan.letterAt[i] ?? plan.title[0]; const tau = t - at; if (tau < 0) return 0;
  if (plan.reducedFlashing || plan.reduceMotion) return smooth(tau, 0, 0.7);
  const f = 0.32; if (tau >= f) return 1;
  const k = Math.floor((tau / f) * 6); return [0.9, 0.12, 0.7, 0.05, 0.55, 0.9][k] ?? 1;
}
