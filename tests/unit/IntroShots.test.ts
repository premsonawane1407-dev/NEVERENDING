import { describe, expect, it } from 'vitest';
import { FINAL_YAW_OFFSET, GLIDE_DISTANCE, MENU_EYE_LIFT, lampEdges, lampIgniteAt, lampLit, letterAlpha, makePlan, outageEdges, outageLit, sampleIntro, type IntroOptions } from '../../src/menu/IntroShots';

const FULL: IntroOptions = { reduceMotion: false, reducedFlashing: false };
const CALM: IntroOptions = { reduceMotion: true, reducedFlashing: true };
const GLIDE_M = GLIDE_DISTANCE;

describe('the cinematic opening (one pure function of time)', () => {
  const plan = makePlan(FULL);
  it('starts in black, dark, letterboxing in, at the far end of the glide, nothing on screen yet', () => {
    const f = sampleIntro(plan, 0);
    expect(f.black).toBe(1); expect(f.ev).toBeLessThanOrEqual(-4); expect(f.bars).toBe(0); expect(f.pathFrac).toBe(1); expect(f.title).toBe(0); expect(f.tagline).toBe(0); expect(f.menu).toBe(0); expect(f.breath).toBe(0); expect(f.done).toBe(false); expect(f.interactive).toBe(false);
  });
  it('ends exactly on the menu pose: no offset left, full exposure, bars gone, menu shown', () => {
    const f = sampleIntro(plan, plan.duration);
    expect(f.done).toBe(true); expect(f.interactive).toBe(true); expect(f.black).toBe(0); expect(f.ev).toBe(0); expect(f.bars).toBe(0); expect(f.pathFrac).toBe(0); expect(f.speedFrac).toBe(0);
    expect(f.dy).toBe(0); expect(f.yaw).toBeCloseTo(0, 9); expect(f.pitch).toBeCloseTo(0, 9); expect(f.roll).toBeCloseTo(0, 9); expect(f.breath).toBe(1); expect(f.title).toBe(1); expect(f.tagline).toBe(1); expect(f.menu).toBe(1);
  });
  it('the menu only answers input once it is fully visible, and the opening is longer than the interactive point', () => {
    expect(plan.interactiveAt).toBeLessThan(plan.duration); expect(plan.interactiveAt).toBeGreaterThanOrEqual(plan.menu[1] - 1.5);
    expect(sampleIntro(plan, plan.interactiveAt - 0.01).interactive).toBe(false); expect(sampleIntro(plan, plan.interactiveAt).interactive).toBe(true);
  });
  it('the camera never jerks: position, height and aim change smoothly, frame to frame, for the whole 24 seconds', () => {
    const dt = 1 / 60; let prev = sampleIntro(plan, 0), prevV = 0, maxSpeed = 0, maxAccel = 0; const worst = { dy: 0, yaw: 0, pitch: 0, roll: 0 };
    for (let t = dt; t <= plan.duration + dt; t += dt) {
      const f = sampleIntro(plan, t); const v = (prev.pathFrac - f.pathFrac) * GLIDE_M / dt;                       // metres per second along the road
      expect(v).toBeGreaterThanOrEqual(-1e-9);                                                                 // never backs up
      maxSpeed = Math.max(maxSpeed, v); maxAccel = Math.max(maxAccel, Math.abs(v - prevV) / dt); prevV = v;
      worst.dy = Math.max(worst.dy, Math.abs(f.dy - prev.dy)); worst.yaw = Math.max(worst.yaw, Math.abs(f.yaw - prev.yaw)); worst.pitch = Math.max(worst.pitch, Math.abs(f.pitch - prev.pitch)); worst.roll = Math.max(worst.roll, Math.abs(f.roll - prev.roll));
      prev = f;
    }
    expect(maxSpeed).toBeLessThan(2.2); expect(maxSpeed).toBeGreaterThan(1.2); expect(maxAccel).toBeLessThan(1.0);                                  // a slow creep (m/s, m/s^2), never a rush
    expect(worst.dy).toBeLessThan(0.0015); expect(worst.yaw).toBeLessThan(0.0015); expect(worst.pitch).toBeLessThan(0.0008); expect(worst.roll).toBeLessThan(0.0015);
  });
  it('is at rest at both ends of the glide', () => {
    expect(sampleIntro(plan, plan.glide[0] - 0.01).speedFrac).toBe(0); expect(sampleIntro(plan, plan.glide[0] + 0.05).speedFrac * GLIDE_M).toBeLessThan(0.05); expect(sampleIntro(plan, plan.glide[1] - 0.05).speedFrac * GLIDE_M).toBeLessThan(0.05); expect(sampleIntro(plan, plan.glide[1] + 0.01).speedFrac).toBe(0);
  });
  it('the camera rises to eye height and the picture opens up, never the other way', () => {
    let dy = -2, ev = -9, bars = 0; for (let t = 0; t <= plan.duration; t += 0.05) { const f = sampleIntro(plan, t); expect(f.dy).toBeGreaterThanOrEqual(dy - 1e-9); expect(f.ev).toBeGreaterThanOrEqual(ev - 1e-9); dy = f.dy; ev = f.ev; bars = Math.max(bars, f.bars); }
    expect(bars).toBe(1); expect(sampleIntro(plan, plan.glide[0]).dy).toBeLessThan(-0.5);
  });
  it('the final aim is turned off the road axis so the vanishing point leaves the left third free for the menu', () => {
    expect(FINAL_YAW_OFFSET).toBeGreaterThan(0.08); expect(FINAL_YAW_OFFSET).toBeLessThanOrEqual(0.3); expect(MENU_EYE_LIFT).toBeCloseTo(0.065, 6);
    expect(Math.abs(sampleIntro(plan, plan.glide[0]).yaw + FINAL_YAW_OFFSET)).toBeLessThan(0.015);                          // it starts looking straight down the road axis
  });
  it('title, tagline and menu appear in that order', () => {
    expect(plan.title[1]).toBeLessThanOrEqual(plan.tagline[1]); expect(plan.tagline[0]).toBeGreaterThanOrEqual(plan.title[1] - 0.5); expect(plan.menu[0]).toBeGreaterThanOrEqual(plan.tagline[0]); expect(plan.menu[1]).toBeLessThanOrEqual(plan.duration);
  });
});

describe('the street lights', () => {
  const plan = makePlan(FULL), N = 6;
  const states = (k: number, calm = false, n = N): boolean[] => { const p = calm ? makePlan({ ...FULL, reducedFlashing: true }) : plan; const out: boolean[] = []; for (let t = 0; t <= p.duration; t += 0.002) out.push(lampLit(p, k, n, t)); return out; };
  const flips = (s: boolean[]): number => s.reduce((n, v, i) => n + (i > 0 && v !== s[i - 1] ? 1 : 0), 0);
  it('each lamp is dark until its moment, then flickers briefly, then stays lit for good', () => {
    for (let k = 0; k < N; k++) {
      const at = lampIgniteAt(plan, k, N); expect(lampLit(plan, k, N, at - 0.01)).toBe(false); expect(lampLit(plan, k, N, at + plan.lamps.burst + 0.01)).toBe(true);
      const s = states(k); const f = flips(s); expect(f).toBeGreaterThanOrEqual(3); expect(f).toBeLessThanOrEqual(5);
      const settled = Math.ceil((at + plan.lamps.burst) / 0.002); expect(s.slice(settled).every(Boolean)).toBe(true);
    }
  });
  it('the farthest lamp lights first and the nearest last; the first at the start time and the last at the end time', () => {
    for (let k = 1; k < N; k++) expect(lampIgniteAt(plan, k, N)).toBeGreaterThan(lampIgniteAt(plan, k - 1, N));
    expect(lampIgniteAt(plan, 0, N)).toBe(plan.lamps.start); expect(lampIgniteAt(plan, N - 1, N)).toBeCloseTo(plan.lamps.end, 9);
  });
  it('works for any number of lamps: one lamp ignites at the start, and the last always lands on the end time', () => {
    expect(lampIgniteAt(plan, 0, 1)).toBe(plan.lamps.start); for (const n of [2, 3, 5, 9, 14]) { expect(lampIgniteAt(plan, 0, n)).toBe(plan.lamps.start); expect(lampIgniteAt(plan, n - 1, n)).toBeCloseTo(plan.lamps.end, 9); }
  });
  it('the whole street is lit well before the title, and the camera has not yet reached its resting place', () => { expect(lampIgniteAt(plan, N - 1, N) + plan.lamps.burst).toBeLessThan(plan.title[0]); expect(lampIgniteAt(plan, N - 1, N)).toBeLessThan(plan.glide[1] - 4); });
  it('with "reduced flashing" a lamp switches on exactly once and never flickers', () => { for (let k = 0; k < N; k++) expect(flips(states(k, true))).toBe(1); });
  it('the flicker is deterministic: the same lamp flickers the same way every time, and different lamps flicker differently', () => {
    expect(states(3)).toEqual(states(3));
    const pattern = (k: number): string => { let out = ''; for (let tau = 0; tau < plan.lamps.burst; tau += 0.005) out += lampLit(plan, k, N, lampIgniteAt(plan, k, N) + tau) ? '1' : '0'; return out; };
    const all = [0, 1, 2, 3, 4, 5].map(pattern); expect(new Set(all).size).toBeGreaterThanOrEqual(5);
  });
  it('the first lamp lights while the picture is still coming up out of the dark', () => { const f = sampleIntro(plan, lampIgniteAt(plan, 0, N)); expect(f.black).toBeGreaterThan(0.05); expect(f.ev).toBeLessThan(-3); });
});

describe('lamp edges (what the lamp sounds follow)', () => {
  const N = 6;
  it('agree exactly with lampLit at every moment, for both versions', () => {
    for (const o of [FULL, { reduceMotion: false, reducedFlashing: true }]) {
      const plan = makePlan(o);
      for (let k = 0; k < N; k++) { const e = lampEdges(plan, k, N); for (let t = 0; t <= plan.duration; t += 0.003) { let lit = false; for (const x of e) if (x.t <= t) lit = x.lit; expect(lampLit(plan, k, N, t)).toBe(lit); } }
    }
  });
  it('start with the lamp coming on at its moment, alternate on / off, end lit, stay inside the burst', () => {
    const plan = makePlan(FULL);
    for (let k = 0; k < N; k++) {
      const e = lampEdges(plan, k, N); expect(e[0]).toEqual({ t: lampIgniteAt(plan, k, N), lit: true }); expect(e).toHaveLength(5); expect(e.at(-1)!.lit).toBe(true);
      for (let i = 1; i < e.length; i++) { expect(e[i]!.lit).toBe(!e[i - 1]!.lit); expect(e[i]!.t).toBeGreaterThan(e[i - 1]!.t); } expect(e.at(-1)!.t).toBeLessThan(e[0]!.t + plan.lamps.burst);
    }
  });
  it('is a single edge when flashing is reduced', () => { const plan = makePlan({ reduceMotion: false, reducedFlashing: true }); for (let k = 0; k < N; k++) expect(lampEdges(plan, k, N)).toEqual([{ t: lampIgniteAt(plan, k, N), lit: true }]); });
});

describe('the title', () => {
  const plan = makePlan(FULL, 14);
  it('lights letter by letter: THE first, every letter inside the title window, all lit by the end of it', () => {
    expect(plan.letterAt).toHaveLength(14);
    for (const a of plan.letterAt) { expect(a).toBeGreaterThanOrEqual(plan.title[0] - 1e-9); expect(a).toBeLessThanOrEqual(plan.title[1]); }
    const the = Math.max(...plan.letterAt.slice(0, 3)), rest = Math.min(...plan.letterAt.slice(3)); expect(the).toBeLessThanOrEqual(rest + 1e-9);
    for (let i = 0; i < 14; i++) { expect(letterAlpha(plan, i, plan.letterAt[i]! - 0.01)).toBe(0); expect(letterAlpha(plan, i, plan.title[1] + 0.6)).toBe(1); }
  });
  it('each letter flickers as it catches (not every sample is the same), then holds at full', () => {
    const i = 6; const at = plan.letterAt[i]!; const v = Array.from({ length: 32 }, (_, k) => letterAlpha(plan, i, at + (k / 32) * 0.32)); expect(new Set(v.map((x) => x.toFixed(2))).size).toBeGreaterThanOrEqual(4); expect(letterAlpha(plan, i, at + 0.5)).toBe(1);
  });
  it('with "reduced flashing" the letters fade in smoothly instead', () => {
    const p = makePlan({ ...FULL, reducedFlashing: true }, 14); const at = p.letterAt[5]!; let prev = -1; for (let k = 0; k <= 40; k++) { const a = letterAlpha(p, 5, at + k * 0.02); expect(a).toBeGreaterThanOrEqual(prev - 1e-12); prev = a; } expect(prev).toBe(1);
  });
});

describe('the calm opening ("reduce motion")', () => {
  const plan = makePlan(CALM);
  it('never moves the camera: no glide, no rise, no roll, no extra aim, at any time', () => {
    for (let t = 0; t <= plan.duration; t += 0.05) { const f = sampleIntro(plan, t); expect(f.pathFrac).toBe(0); expect(f.speedFrac).toBe(0); expect(f.dy).toBe(0); expect(f.yaw).toBe(0); expect(f.pitch).toBe(0); expect(f.roll).toBe(0); }
  });
  it('still comes up out of black, still ignites the lamps and lights the title, only shorter', () => {
    expect(plan.duration).toBeLessThan(makePlan(FULL).duration); expect(sampleIntro(plan, 0).black).toBe(1); expect(sampleIntro(plan, plan.duration).black).toBe(0); expect(sampleIntro(plan, plan.duration).title).toBe(1); expect(lampLit(plan, 0, 4, plan.duration)).toBe(true);
  });
});

describe('the dark that walks toward you (the lamps ahead go out one after another, then come back)', () => {
  const plan = makePlan(FULL), N = 6;
  it('lamps go out far to near and come back far to near, never before the last lamp has lit', () => {
    const e = [0, 1, 2].map((r) => outageEdges(plan, r)); const lastIgnition = lampIgniteAt(plan, N - 1, N) + plan.lamps.burst;
    for (const x of e) { expect(x[0]!.t).toBeGreaterThan(lastIgnition); for (let i = 1; i < x.length; i++) expect(x[i]!.t).toBeGreaterThan(x[i - 1]!.t); expect(x.at(-1)!.lit).toBe(true); }
    const out = e.map((x) => x[4]!.t); expect(out[0]).toBeLessThan(out[1]!); expect(out[1]).toBeLessThan(out[2]!);
    const back = e.map((x) => x[5]!.t); expect(back[0]).toBeLessThan(back[1]!); expect(back[1]).toBeLessThan(back[2]!);
  });
  it('each lamp stutters as it fails (off, on, off, on) and is dark from its moment until it comes back', () => {
    const e = outageEdges(plan, 1), out = e[4]!.t, back = e[5]!.t;
    expect(e.slice(0, 5).map((x) => x.lit)).toEqual([false, true, false, true, false]);
    expect(outageLit(plan, 1, out - 1)).toBe(true); expect(outageLit(plan, 1, out + 0.01)).toBe(false); expect(outageLit(plan, 1, (out + back) / 2)).toBe(false); expect(outageLit(plan, 1, back + 1)).toBe(true);
  });
  it('the three lamps are dark together for a moment (that is the picture: the street is dark ahead)', () => {
    const t = (outageEdges(plan, 2)[4]!.t + outageEdges(plan, 0)[5]!.t) / 2; for (const r of [0, 1, 2]) expect(outageLit(plan, r, t)).toBe(false);
  });
  it('lamps that are not ranked (rank -1) are never touched', () => { expect(outageEdges(plan, -1)).toEqual([]); expect(outageLit(plan, -1, 14)).toBe(true); });
  it('no outage at all in the calm opening or with reduced flashing (a lamp going out is a flash)', () => {
    for (const o of [CALM, { reduceMotion: false, reducedFlashing: true }, { reduceMotion: true, reducedFlashing: false }]) { const p = makePlan(o); expect(p.outage).toBeNull(); expect(outageEdges(p, 0)).toEqual([]); expect(outageLit(p, 0, 14)).toBe(true); }
  });
  it('it happens inside the glide, before the title is complete, and everything is lit again before the menu', () => {
    const last = outageEdges(plan, 2).at(-1)!.t; expect(outageEdges(plan, 0)[0]!.t).toBeGreaterThan(plan.glide[0]); expect(last).toBeLessThan(plan.title[1]); expect(last).toBeLessThan(plan.menu[0]);
  });
});
