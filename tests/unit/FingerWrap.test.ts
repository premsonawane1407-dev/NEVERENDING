import { describe, expect, it } from 'vitest';
import { barrelRadius, GRIP, layThumb, wrapFinger, type V3 } from '../../src/player/torchGrip';

const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
const radial = (p: V3): number => Math.hypot(p.x, p.y);           // the barrel runs along z through the origin
const angle = (p: V3): number => Math.atan2(p.y, p.x);

describe('wrapping a finger onto the torch (third person)', () => {
  const r = 0.021, knuckle = { x: r + 0.016, y: 0, z: 0.01 }, axis = { x: 0, y: 0, z: 1 }, along = { x: 0, y: -1, z: 0.3 };
  const lens: [number, number, number] = [0.045, 0.026, 0.021];
  const [p1, p2, p3] = wrapFinger(knuckle, { x: 0, y: 0, z: 0 }, axis, along, lens, r);

  it('keeps each phalanx its own length', () => {
    expect(len(sub(p1, knuckle))).toBeCloseTo(lens[0], 4);
    expect(len(sub(p2, p1))).toBeCloseTo(lens[1], 4);
    expect(len(sub(p3, p2))).toBeCloseTo(lens[2], 4);
  });
  it('lays the joints on the barrel, a finger-half-thickness outside it, never inside', () => {
    for (const p of [p1, p2, p3]) { expect(radial(p)).toBeGreaterThanOrEqual(r + GRIP.seat.finger - 1e-4); expect(radial(p)).toBeLessThan(r + GRIP.seat.finger + 0.004); }
  });
  it('goes round the way the finger points (under the barrel), and on round from joint to joint', () => {
    expect(p1.y).toBeLessThan(0);
    const a = [p1, p2, p3].map(angle); expect(a[1]!).toBeLessThan(a[0]!); expect(a[2]!).toBeLessThan(a[1]!);
  });
  it('stays in the plane square to the barrel through the knuckle', () => { for (const p of [p1, p2, p3]) expect(p.z).toBeCloseTo(knuckle.z, 6); });
  it('never bends a joint past its limit', () => {
    const s = [sub(p1, knuckle), sub(p2, p1), sub(p3, p2)].map((v) => { const l = len(v); return { x: v.x / l, y: v.y / l, z: v.z / l }; });
    for (let i = 1; i < 3; i++) { const c = s[i - 1]!.x * s[i]!.x + s[i - 1]!.y * s[i]!.y + s[i - 1]!.z * s[i]!.z; expect((Math.acos(Math.min(1, c)) * 180) / Math.PI).toBeLessThanOrEqual(GRIP.seat.limits[i]! + 0.5); }
  });
});

describe('the thumb along the top of the torch', () => {
  it('lies just above the surface, toward the top, further toward the lens joint by joint', () => {
    const r = 0.021, base = { x: 0.045, y: 0.012, z: -0.02 }, lens: [number, number, number] = [0.04, 0.03, 0.024];
    const q = layThumb(base, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, r, lens);
    for (const p of q) { expect(radial(p)).toBeCloseTo(r + GRIP.thumbLay.lift, 5); expect(p.y).toBeGreaterThan(0); }
    expect(len(sub(q[0], base))).toBeCloseTo(lens[0], 4); expect(len(sub(q[1], q[0]))).toBeCloseTo(lens[1], 4); expect(len(sub(q[2], q[1]))).toBeCloseTo(lens[2], 4);
    expect(q[1].z).toBeGreaterThan(q[0].z); expect(q[2].z).toBeGreaterThan(q[1].z); expect(q[2].y).toBeGreaterThan(q[0].y);
  });
  it('the torch tapers toward the tail', () => { expect(barrelRadius(-0.085)).toBeCloseTo(0.019, 4); expect(barrelRadius(0.085)).toBeCloseTo(0.026, 4); });
});
