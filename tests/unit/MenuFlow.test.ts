import { describe, expect, it } from 'vitest';
import { GameFlow, type FlowState } from '../../src/menu/flow';
import { angleDelta, clamp01, hash01, makeTravelProfile, ramp, smooth, smoother } from '../../src/menu/timeline';

describe('GameFlow (the session state machine)', () => {
  it('starts at the gate and walks the whole path in order', () => {
    const f = new GameFlow(); expect(f.state).toBe('GATE');
    const path: FlowState[] = ['INTRO', 'MENU_IDLE', 'MENU_TRANSITION', 'CAMERA_HANDOVER', 'FLASHLIGHT_ACTIVATION', 'GAMEPLAY_READY'];
    for (const s of path) expect(f.go(s)).toBe(true);
    expect(f.history).toEqual(['GATE', ...path]);
  });
  it('rejects every skipped or backward step without changing anything', () => {
    const f = new GameFlow(); expect(f.go('GAMEPLAY_READY')).toBe(false); expect(f.go('MENU_TRANSITION')).toBe(false); expect(f.go('GATE')).toBe(false); expect(f.state).toBe('GATE');
    f.go('INTRO'); expect(f.go('INTRO')).toBe(false); expect(f.go('MENU_TRANSITION')).toBe(false); f.go('MENU_IDLE'); expect(f.go('INTRO')).toBe(false); expect(f.go('CAMERA_HANDOVER')).toBe(false);
    expect(f.state).toBe('MENU_IDLE'); expect(f.history).toEqual(['GATE', 'INTRO', 'MENU_IDLE']);
  });
  it('the opening can be skipped (INTRO -> MENU_IDLE) or switched off (GATE -> MENU_IDLE)', () => {
    const a = new GameFlow(); a.go('INTRO'); expect(a.canSkipIntro).toBe(true); expect(a.go('MENU_IDLE')).toBe(true); expect(a.canSkipIntro).toBe(false);
    const b = new GameFlow(); expect(b.go('MENU_IDLE')).toBe(true);
  });
  it('NEW GAME can be chosen exactly once, however hard the button is hit', () => {
    const f = new GameFlow(); f.go('INTRO'); f.go('MENU_IDLE'); let accepted = 0;
    for (let i = 0; i < 200; i++) if (f.go('MENU_TRANSITION')) accepted++;
    expect(accepted).toBe(1); expect(f.state).toBe('MENU_TRANSITION'); expect(f.history.filter((s) => s === 'MENU_TRANSITION')).toHaveLength(1);
  });
  it('the menu answers input only while idle', () => {
    const f = new GameFlow(); const seen: boolean[] = [];
    for (const s of ['INTRO', 'MENU_IDLE', 'MENU_TRANSITION', 'CAMERA_HANDOVER', 'FLASHLIGHT_ACTIVATION', 'GAMEPLAY_READY'] as const) { f.go(s); seen.push(f.acceptsMenuInput); }
    expect(seen).toEqual([false, true, false, false, false, false]);
  });
  it('walking and mouse-look stay locked until GAMEPLAY_READY', () => {
    const f = new GameFlow(); const locked: boolean[] = [f.playerLocked];
    for (const s of ['INTRO', 'MENU_IDLE', 'MENU_TRANSITION', 'CAMERA_HANDOVER', 'FLASHLIGHT_ACTIVATION', 'GAMEPLAY_READY'] as const) { f.go(s); locked.push(f.playerLocked); }
    expect(locked).toEqual([true, true, true, true, true, true, false]);
  });
  it('tells listeners once per real move, with (to, from), and stops after unsubscribe', () => {
    const f = new GameFlow(); const calls: string[] = []; const off = f.on((to, from) => calls.push(`${from}>${to}`));
    f.go('INTRO'); f.go('INTRO'); f.go('GATE'); f.go('MENU_IDLE'); off(); f.go('MENU_TRANSITION');
    expect(calls).toEqual(['GATE>INTRO', 'INTRO>MENU_IDLE']);
  });
});

describe('timeline helpers', () => {
  it('ramps and eases hit their ends exactly and never leave 0..1', () => {
    for (const fn of [ramp, smooth, smoother]) { expect(fn(-5, 1, 3)).toBe(0); expect(fn(1, 1, 3)).toBe(0); expect(fn(3, 1, 3)).toBe(1); expect(fn(99, 1, 3)).toBe(1); expect(fn(2, 1, 3)).toBeCloseTo(0.5, 6); }
    expect(ramp(5, 2, 2)).toBe(1); expect(ramp(1, 2, 2)).toBe(0); expect(clamp01(-0.1)).toBe(0); expect(clamp01(1.1)).toBe(1);
  });
  it('smoother has zero slope at both ends, linear ramp does not', () => {
    const e = 1e-3; expect(smoother(e, 0, 1)).toBeLessThan(1e-8); expect(1 - smoother(1 - e, 0, 1)).toBeLessThan(1e-8); expect(ramp(e, 0, 1)).toBeCloseTo(e, 9);
  });
  it('the travel profile is a clean 0 -> 1 distance curve that starts and stops with zero speed', () => {
    const P = makeTravelProfile(); expect(P.dist(0)).toBe(0); expect(P.dist(1)).toBe(1); expect(P.speed(0)).toBe(0); expect(P.speed(1)).toBe(0);
    let prev = 0; for (let i = 1; i <= 2000; i++) { const d = P.dist(i / 2000); expect(d).toBeGreaterThanOrEqual(prev - 1e-12); prev = d; }
    expect(P.dist(0.01)).toBeLessThan(1e-3); expect(1 - P.dist(0.99)).toBeLessThan(2e-3);
  });
  it('the travel speed is the exact slope of the distance, integrates to the whole journey, and has no steps', () => {
    const P = makeTravelProfile(0.22, 0.45); let area = 0, maxJump = 0, prevV = 0; const n = 20000;
    for (let i = 1; i <= n; i++) { const u = i / n, v = P.speed(u); area += 0.5 * (v + prevV) / n; maxJump = Math.max(maxJump, Math.abs(v - prevV)); prevV = v; if (i % 1000 === 0) { const h = 1e-5, slope = (P.dist(Math.min(1, u + h)) - P.dist(Math.max(0, u - h))) / (Math.min(1, u + h) - Math.max(0, u - h)); expect(slope).toBeCloseTo(v, 3); } }
    expect(area).toBeCloseTo(1, 4); expect(maxJump).toBeLessThan(0.002);
  });
  it('a profile whose ramps would overlap is squeezed to fit, never inverted', () => { const P = makeTravelProfile(0.7, 0.9); expect(P.dist(1)).toBe(1); for (let u = 0; u <= 1; u += 0.01) expect(P.speed(u)).toBeGreaterThanOrEqual(0); });
  it('hash01 is deterministic and well spread', () => {
    expect(hash01(42)).toBe(hash01(42)); const v = Array.from({ length: 2000 }, (_, i) => hash01(i)); expect(Math.min(...v)).toBeGreaterThanOrEqual(0); expect(Math.max(...v)).toBeLessThan(1);
    const mean = v.reduce((a, b) => a + b, 0) / v.length; expect(mean).toBeGreaterThan(0.45); expect(mean).toBeLessThan(0.55);
  });
  it('angleDelta takes the short way round', () => {
    expect(angleDelta(0.1, -0.1)).toBeCloseTo(0.2, 9); expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(-0.2, 9); expect(angleDelta(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(0.2, 9);
  });
});
