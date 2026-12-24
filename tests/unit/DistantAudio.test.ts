import { describe, expect, it } from 'vitest';
import { DISTANT, DISTANT_KINDS, placeDistant, planDistant, type DistantKind } from '../../src/audio/Distant';
import { mulberry32 } from '../../src/audio/rng';
import { SOUND_NAMES } from '../../src/audio/synth';
import { NEW_GAME, NEW_GAME_CLOTH, clothBetween } from '../../src/menu/NewGameSequence';

describe('the faint distant noises', () => {
  it('are sounds the synth knows, and cloth is one of them', () => { for (const k of DISTANT_KINDS) expect(SOUND_NAMES).toContain(k); expect(SOUND_NAMES).toContain('cloth'); });
  it('are planned far away (70 - 180 m), 16 - 42 s apart, never straight ahead, never the same kind twice running, and all kinds come up', () => {
    const r = mulberry32(8); let prev: DistantKind | null = null; const seen = new Map<DistantKind, number>(); let left = 0, right = 0;
    for (let i = 0; i < 4000; i++) {
      const p = planDistant(r, prev); expect(p.kind).not.toBe(prev); prev = p.kind; seen.set(p.kind, (seen.get(p.kind) ?? 0) + 1);
      expect(p.distance).toBeGreaterThanOrEqual(DISTANT.near); expect(p.distance).toBeLessThanOrEqual(DISTANT.far); expect(p.gap).toBeGreaterThanOrEqual(DISTANT.minGap); expect(p.gap).toBeLessThanOrEqual(DISTANT.maxGap);
      expect(Math.abs(p.bearing)).toBeGreaterThanOrEqual(DISTANT.ahead - 1e-9); expect(Math.abs(p.bearing)).toBeLessThanOrEqual(Math.PI + 1e-9); if (p.bearing > 0) left++; else right++;
    }
    for (const k of DISTANT_KINDS) expect(seen.get(k) ?? 0).toBeGreaterThan(600); expect(Math.abs(left - right) / 4000).toBeLessThan(0.05);
  });
  it('stand where they are planned: the right distance, outside the cone ahead, to the left for a positive bearing', () => {
    for (const [fx, fz] of [[0, 1], [1, 0], [-0.26, -0.966], [0.7, 0.7]] as const) for (const bearing of [0.5, -0.5, 1.8, -3]) {
      const p = placeDistant({ bearing, distance: 100 }, 5, -7, fx, fz), dx = p.x - 5, dz = p.z + 7; expect(Math.hypot(dx, dz)).toBeCloseTo(100, 6);
      const cosA = (dx * fx + dz * fz) / (100 * Math.hypot(fx, fz)); expect(Math.acos(Math.min(1, Math.max(-1, cosA)))).toBeCloseTo(Math.abs(bearing), 6);
    }
    // facing +z, a positive bearing puts the noise on +x: the game's left
    expect(placeDistant({ bearing: 0.8, distance: 50 }, 0, 0, 0, 1).x).toBeGreaterThan(20);
  });
});

describe('the cloth of NEW GAME', () => {
  it('falls at fixed moments inside the hand-over, each exactly once however the clock is stepped', () => {
    for (const c of NEW_GAME_CLOTH) { expect(c.t).toBeGreaterThan(NEW_GAME.select[1]); expect(c.t).toBeLessThan(NEW_GAME.click[0]); expect(c.amount).toBeGreaterThan(0); expect(c.amount).toBeLessThanOrEqual(1); }
    for (const dt of [1 / 240, 1 / 60, 0.1, 0.5]) { let n = 0, t = 0; while (t < 8) { n += clothBetween(t, t + dt).length; t += dt; } expect(n).toBe(NEW_GAME_CLOTH.length); }
    expect(clothBetween(0, 0).length).toBe(0); expect(clothBetween(8, 9).length).toBe(0);
  });
  it('the sleeve slides when the arm starts to lift (2.0 s), and the cloth is never at the click or the flicker (3.5 - 4.0 s)', () => {
    expect(NEW_GAME_CLOTH.some((c) => Math.abs(c.t - NEW_GAME.handIn[0]) < 0.2)).toBe(true); expect(NEW_GAME_CLOTH.every((c) => c.t < 3.4 || c.t > 4.2)).toBe(true);
  });
});
