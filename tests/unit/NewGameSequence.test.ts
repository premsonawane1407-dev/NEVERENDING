import { describe, expect, it } from 'vitest';
import { MENU_EYE_LIFT } from '../../src/menu/IntroShots';
import { CONTACT, FLICKER, NEW_GAME, REACH, beamAt, reachAt, sampleNewGame } from '../../src/menu/NewGameSequence';

const times = Array.from({ length: 801 }, (_, i) => i * 0.01);

describe("NEW GAME, the owner's timeline", () => {
  it('has the times from the brief', () => {
    expect(NEW_GAME.select).toEqual([0, 0.6]); expect(NEW_GAME.menuFade).toEqual([0.6, 1.8]); expect(NEW_GAME.lower).toEqual([1.2, 2.8]); expect(NEW_GAME.handIn).toEqual([2.0, 3.5]);
    expect(NEW_GAME.click).toEqual([3.5, 4.2]); expect(NEW_GAME.settle).toEqual([4.2, 5.5]); expect(NEW_GAME.unlock).toBe(5.5); expect(NEW_GAME.moveEase).toEqual([5.5, 7.0]);
  });
  it('begins as chosen: nothing has moved, the menu is fully there, the torch is away and off', () => {
    const f = sampleNewGame(0); expect(f).toMatchObject({ select: 0, menu: 1, lower: 0, hand: 0, torchOn: false, beam: 0, reach: REACH.near, look: false, move: 0, state: 'MENU_TRANSITION' });
  });
  it('the menu fades during 0.6 - 1.8 s and never comes back; the street is never covered (nothing here darkens it)', () => {
    let prev = 1; for (const t of times) { const m = sampleNewGame(t).menu; expect(m).toBeLessThanOrEqual(prev + 1e-12); prev = m; }
    expect(sampleNewGame(0.6).menu).toBe(1); expect(sampleNewGame(1.8).menu).toBe(0); expect(sampleNewGame(1.2).menu).toBeCloseTo(0.5, 6); expect(Object.keys(sampleNewGame(3))).not.toContain('black');
  });
  it('the camera lowers from the menu height to the real eye height over 1.2 - 2.8 s, eased, never overshooting', () => {
    expect(sampleNewGame(1.2).lower).toBe(0); expect(sampleNewGame(2.8).lower).toBe(1); let prev = 0; for (const t of times) { const l = sampleNewGame(t).lower; expect(l).toBeGreaterThanOrEqual(prev - 1e-12); expect(l).toBeLessThanOrEqual(1); prev = l; }
    // eased at both ends: it starts and finishes slowly
    expect(sampleNewGame(1.3).lower).toBeLessThan(0.02); expect(sampleNewGame(2.7).lower).toBeGreaterThan(0.98);
    // in metres: 6.5 cm in total, within the brief's 5 - 8 cm
    expect(MENU_EYE_LIFT).toBeGreaterThanOrEqual(0.05); expect(MENU_EYE_LIFT).toBeLessThanOrEqual(0.08);
  });
  it('the lowering is smooth at fine resolution: no step over 0.6 mm per 1/120 s, a peak speed of 5 - 8 cm/s, and (to the sample) no speed at either end', () => {
    const dt = 1 / 120, v: number[] = []; for (let t = 1.1; t < 2.9; t += dt) v.push(Math.abs(sampleNewGame(t + dt).lower - sampleNewGame(t).lower) * MENU_EYE_LIFT / dt);
    expect(Math.max(...v) * dt).toBeLessThan(0.0006); expect(Math.max(...v)).toBeGreaterThan(0.05); expect(Math.max(...v)).toBeLessThan(0.08);
    expect(sampleNewGame(1.2 + dt).lower * MENU_EYE_LIFT / dt).toBeLessThan(0.002); expect((1 - sampleNewGame(2.8 - dt).lower) * MENU_EYE_LIFT / dt).toBeLessThan(0.002);
  });
  it('the hand comes in during 2.0 - 3.5 s, before the torch is lit', () => { expect(sampleNewGame(2).hand).toBe(0); expect(sampleNewGame(3.5).hand).toBe(1); expect(sampleNewGame(3.49).torchOn).toBe(false); expect(sampleNewGame(3.5).torchOn).toBe(true); });
  it('the beam is dark while the switch travels (the first 34 ms), then flickers for 0.45 s, is fully on before the settle starts, and never goes dark again once lit', () => {
    expect(beamAt(3.49, false)).toBe(0); expect(beamAt(3.5, false)).toBe(0); expect(beamAt(3.5 + CONTACT - 0.001, false)).toBe(0); expect(beamAt(3.5 + CONTACT, false)).toBeGreaterThan(0.5);
    expect(beamAt(4.0, false)).toBe(1); for (const t of times) if (t >= 4.0) expect(sampleNewGame(t).beam).toBe(1);
    let minLit = 1; for (let t = 3.5 + CONTACT; t < 8; t += 0.002) minLit = Math.min(minLit, beamAt(t, false)); expect(minLit).toBeGreaterThan(0.2);
  });
  it('the flicker is subtle and safe: exactly two dips, none to black, and never three flashes inside one second (the usual limit for photosensitive viewers)', () => {
    let dips = 0, prev = 0; const at: number[] = []; for (let t = 3.5 + CONTACT; t < 4.2; t += 0.001) { const b = beamAt(t, false); if (b < prev - 0.2) { dips++; at.push(t); } prev = b; }
    expect(dips).toBe(2); expect(at[1]! - at[0]!).toBeGreaterThan(0.08); expect(at[1]! - at[0]! + 0.0).toBeLessThan(0.45);   // two dips in a window of 0.45 s: a rate over 4 a second, but only twice, so never more than 2 in any second
    for (let w = 3.5; w < 5; w += 0.05) { let n = 0, p = beamAt(w, false); for (let t = w; t < w + 1; t += 0.002) { const b = beamAt(t, false); if (b < p - 0.2) n++; p = b; } expect(n).toBeLessThanOrEqual(2); }
    expect(FLICKER.every(([, v]) => v >= 0.24 && v <= 1)).toBe(true);
  });
  it('the reach grows from the near road (5.5 m) to the torch\'s full 70 m, steadily and only once: near road first, then what stands further along', () => {
    expect(reachAt(0)).toBe(REACH.near); expect(reachAt(3.5 + CONTACT)).toBeCloseTo(REACH.near, 6); expect(reachAt(5.5)).toBeCloseTo(REACH.far, 6); expect(reachAt(9)).toBeCloseTo(REACH.far, 6);
    let prev = 0; for (let t = 3.5; t <= 5.5; t += 0.005) { const r = reachAt(t); expect(r).toBeGreaterThanOrEqual(prev - 1e-12); prev = r; }
    expect(reachAt(4.2)).toBeLessThan(14); expect(reachAt(4.2)).toBeGreaterThan(6.2);       // by the end of the click the light has gone out to 6 - 14 m: still the near road
    expect(reachAt(4.85)).toBeGreaterThan(14); expect(reachAt(4.85)).toBeLessThan(26);     // half way through the settle: the first houses along the road
  });
  it('with reduced flashing the beam rises once, smoothly, without a single dip', () => {
    let prev = 0; for (let t = 3.5; t <= 5; t += 0.005) { const b = beamAt(t, true); expect(b).toBeGreaterThanOrEqual(prev - 1e-12); prev = b; } expect(beamAt(3.49, true)).toBe(0); expect(beamAt(3.5, true)).toBe(0); expect(beamAt(5.5, true)).toBe(1);
  });
  it('look is given back at 5.5 s and walking eases in until 7.0 s, never before', () => {
    expect(sampleNewGame(5.49).look).toBe(false); expect(sampleNewGame(5.5).look).toBe(true); expect(sampleNewGame(5.5).move).toBe(0); expect(sampleNewGame(7).move).toBe(1); expect(sampleNewGame(6.25).move).toBeCloseTo(0.5, 6);
    for (const t of times) if (t < 5.5) expect(sampleNewGame(t).move).toBe(0);
  });
  it('walks the flow states in order, each once: MENU_TRANSITION, CAMERA_HANDOVER, FLASHLIGHT_ACTIVATION, GAMEPLAY_READY', () => {
    const seen: string[] = []; for (const t of times) { const s = sampleNewGame(t).state; if (seen.at(-1) !== s) seen.push(s); } expect(seen).toEqual(['MENU_TRANSITION', 'CAMERA_HANDOVER', 'FLASHLIGHT_ACTIVATION', 'GAMEPLAY_READY']);
    expect(sampleNewGame(1.19).state).toBe('MENU_TRANSITION'); expect(sampleNewGame(1.2).state).toBe('CAMERA_HANDOVER'); expect(sampleNewGame(3.49).state).toBe('CAMERA_HANDOVER'); expect(sampleNewGame(3.5).state).toBe('FLASHLIGHT_ACTIVATION'); expect(sampleNewGame(5.49).state).toBe('FLASHLIGHT_ACTIVATION'); expect(sampleNewGame(5.5).state).toBe('GAMEPLAY_READY');
  });
  it('is a pure function: the same time gives the same frame, and negative time is time zero', () => { expect(sampleNewGame(2.345)).toEqual(sampleNewGame(2.345)); expect(sampleNewGame(-3)).toEqual(sampleNewGame(0)); });
});
