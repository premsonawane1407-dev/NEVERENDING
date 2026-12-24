import { describe, expect, it } from 'vitest';
import { HERO_DATA, type HeroData } from '../../src/menu/heroPlaces.data';
import { FINAL_YAW_OFFSET } from '../../src/menu/IntroShots';
import { heroIds, heroSpawn, pickHero, resolveHero, trackAt, validateHero, type TrackPoint, type WorldProbe } from '../../src/menu/HeroPlace';

/** A straight street running toward -z with the camera heading yaw 0 (forward = (-sin, -cos) = (0, -1)); 'behind' is +z. Hand-made, so the maths is checkable. */
const straight: HeroData = { id: 'straight', edge: 'T', seed: 1, x: 10, z: 0, yaw: 0, groundY: 0.5, track: [[0, 10, 0, 0], [3, 10, 3, 0], [6, 10, 6, 0], [9, 10, 9, 0]] };
const world = (over: Partial<WorldProbe> = {}): WorldProbe => ({ seed: 1, onRoad: () => true, groundY: () => 0.5, ...over });

describe('validation asks the city to generate the streets first (it only knows the roads it has been asked about)', () => {
  it('a place on a street that is not generated yet passes once validateHero has asked for the area around it and its glide', () => {
    const asked: number[][] = []; let known: number[] | null = null;
    const lazy: WorldProbe = { seed: 1, groundY: () => 0.5, ensure: (x0, z0, x1, z1) => { asked.push([x0, z0, x1, z1]); known = [x0, z0, x1, z1]; }, onRoad: (x, z) => known !== null && x >= known[0]! && x <= known[2]! && z >= known[1]! && z <= known[3]! };
    expect(validateHero(lazy, straight, 8)).toBeNull(); expect(asked).toHaveLength(1);
    const [x0, z0, x1, z1] = asked[0]!; expect(x0).toBeLessThan(10); expect(x1).toBeGreaterThan(10); expect(z0).toBeLessThan(0); expect(z1).toBeGreaterThan(9);   // covers the place and the whole track with a margin
  });
  it('without ensure (a plain probe) it behaves as before, and a world that never generates the street still refuses', () => {
    expect(validateHero(world(), straight, 8)).toBeNull(); expect(validateHero({ ...world(), ensure: () => undefined, onRoad: () => false }, straight, 8)).toMatch(/no longer on a road/);
  });
});

describe('baked hero places (the real data)', () => {
  it('there is at least one, with unique ids, and the first is the default', () => {
    expect(HERO_DATA.length).toBeGreaterThanOrEqual(1); expect(new Set(heroIds()).size).toBe(HERO_DATA.length); expect(pickHero(null)).toBe(HERO_DATA[0]);
  });
  it.each(HERO_DATA.map((h) => [h.id, h] as const))('%s: the track starts at the place, is spaced 3 m apart along the road, and turns only gently', (_id, h) => {
    expect(h.track[0]).toEqual([0, h.x, h.z, h.yaw]); expect(h.track.length).toBeGreaterThanOrEqual(8);
    for (let i = 1; i < h.track.length; i++) {
      const a = h.track[i - 1]!, b = h.track[i]!; expect(b[0] - a[0]).toBe(3);
      const d = Math.hypot(b[1] - a[1], b[2] - a[2]); expect(d).toBeGreaterThan(2.85); expect(d).toBeLessThan(3.15);                 // 3 m along the road, to within the curve
      expect(Math.abs(Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3])))).toBeLessThan(0.05);                                   // under 3 degrees per 3 m
      const behind = { x: Math.sin(a[3]), z: Math.cos(a[3]) }; expect((b[1] - a[1]) * behind.x + (b[2] - a[2]) * behind.z).toBeGreaterThan(2.8);   // each step really goes backward
    }
  });
  it('the glide track is smooth (no kinks) at 5 cm spacing', () => {
    for (const h of HERO_DATA) { let prev = trackAt(h, 0, { x: 0, z: 0, yaw: 0 }); let prevHeading = Number.NaN; for (let d = 0.05; d <= 27; d += 0.05) { const p = trackAt(h, d, { x: 0, z: 0, yaw: 0 }); const step = Math.hypot(p.x - prev.x, p.z - prev.z); expect(step).toBeGreaterThan(0.045); expect(step).toBeLessThan(0.055); const hd = Math.atan2(p.x - prev.x, p.z - prev.z); if (!Number.isNaN(prevHeading)) expect(Math.abs(Math.atan2(Math.sin(hd - prevHeading), Math.cos(hd - prevHeading)))).toBeLessThan(0.012); prevHeading = hd; prev = p; } }
  });
});

describe('pickHero', () => {
  const two = [{ ...straight, id: 'a' }, { ...straight, id: 'b' }];
  it('takes an id, an index, or falls back to the first on anything else', () => {
    expect(pickHero('b', two).id).toBe('b'); expect(pickHero('1', two).id).toBe('b'); expect(pickHero('0', two).id).toBe('a');
    for (const junk of ['', 'zzz', '-1', '7', '1.5', 'NaN', null, undefined]) expect(pickHero(junk, two).id).toBe('a');
  });
  it('refuses to run with no data at all', () => { expect(() => pickHero(null, [])).toThrow(/heropoint/); });
});

describe('heroSpawn', () => {
  it('starts the game looking where the menu looks: the road heading turned left by FINAL_YAW_OFFSET', () => {
    const s = heroSpawn(straight); expect(s).toEqual({ x: 10, z: 0, yaw: FINAL_YAW_OFFSET, edge: 'T' });
  });
});

describe('trackAt (the road behind the place)', () => {
  const p: TrackPoint = { x: 0, z: 0, yaw: 0 };
  it('is exactly the baked points at the baked distances, and the place itself at 0 or below', () => {
    for (const [d, x, z, yaw] of straight.track) { trackAt(straight, d, p); expect(p.x).toBeCloseTo(x, 9); expect(p.z).toBeCloseTo(z, 9); expect(p.yaw).toBeCloseTo(yaw, 9); }
    trackAt(straight, -5, p); expect(p).toEqual({ x: 10, z: 0, yaw: 0 });
  });
  it('runs in a straight line, with the heading kept, on a straight street', () => { for (let d = 0; d <= 9; d += 0.37) { trackAt(straight, d, p); expect(p.x).toBeCloseTo(10, 9); expect(p.z).toBeCloseTo(d, 9); expect(p.yaw).toBeCloseTo(0, 9); } });
  it('carries on straight along the last heading beyond the baked track, without a jump at the join', () => {
    const a = trackAt(straight, 9, { x: 0, z: 0, yaw: 0 }), b = trackAt(straight, 9.001, { x: 0, z: 0, yaw: 0 }); expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(0.001, 6);
    trackAt(straight, 20, p); expect(p.x).toBeCloseTo(10, 9); expect(p.z).toBeCloseTo(20, 9);
    const east: HeroData = { ...straight, track: [[0, 0, 0, -Math.PI / 2], [3, 3, 0, -Math.PI / 2]] };    // heading -90 deg = facing +x, so behind is -x ... check the sign convention against yaw: forward (-sin, -cos) = (1, 0) at yaw -PI/2
    trackAt(east, 3, p); trackAt(east, 6, p); expect(p.x).toBeCloseTo(3 + Math.sin(-Math.PI / 2) * 3, 6);
  });
  it('blends headings the short way round the circle (no spin when the road heads near +-PI)', () => {
    const wrap: HeroData = { ...straight, track: [[0, 0, 0, 3.1], [3, 0, 3, -3.1], [6, 0, 6, -3.1], [9, 0, 9, -3.1]] };
    trackAt(wrap, 1.5, p); const d = Math.atan2(Math.sin(p.yaw - Math.PI), Math.cos(p.yaw - Math.PI)); expect(Math.abs(d)).toBeLessThan(0.05);
  });
});

describe('validateHero (is the place still where the data says?)', () => {
  it('accepts a place that matches the city', () => { expect(validateHero(world(), straight, 8)).toBeNull(); });
  it('refuses a different city seed', () => { expect(validateHero(world({ seed: 2 }), straight, 8)).toMatch(/seed/); });
  it('refuses a place that is no longer on a road', () => { expect(validateHero(world({ onRoad: () => false }), straight, 8)).toMatch(/no longer on a road/); });
  it('refuses a place whose ground has moved by more than 20 cm, accepts 15 cm', () => {
    expect(validateHero(world({ groundY: () => 0.75 }), straight, 8)).toMatch(/ground moved/); expect(validateHero(world({ groundY: () => 0.65 }), straight, 8)).toBeNull();
  });
  it('refuses a glide that leaves the asphalt, and says how far back', () => {
    const w = world({ onRoad: (_x, z) => z < 5 }); expect(validateHero(w, straight, 4)).toBeNull(); expect(validateHero(w, straight, 8)).toMatch(/6 m behind/);
  });
  it('resolveHero hands back the place or the reason it was refused', () => {
    expect(resolveHero(world(), 'straight', 8, [straight])).toEqual({ hero: straight, refused: null });
    const r = resolveHero(world({ seed: 9 }), null, 8, [straight]); expect(r.hero).toBeNull(); expect(r.refused).toMatch(/^straight: /);
  });
});
