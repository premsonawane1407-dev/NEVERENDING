import { describe, expect, it } from 'vitest';
import { FootPlanter, PLANT, type FootPlace } from '../../src/characters/animation/FootPlanter';
import { inertialOffset } from '../../src/characters/animation/Inertializer';
import { attention, clearBehind, OrbitCamera, orbitPosition, type OrbitPlace } from '../../src/camera/OrbitCamera';

const DT = 1 / 60;
/** where the stance wants the feet of a body at (x, z) facing `yaw` (0 = +z; her left is +x when facing +z) */
const stance = (x: number, z: number, yaw: number): Record<'Left' | 'Right', FootPlace> => {
  const lx = Math.cos(yaw) * 0.1, lz = -Math.sin(yaw) * 0.1;
  return { Left: { x: x + lx, y: 0, z: z + lz, yaw }, Right: { x: x - lx, y: 0, z: z - lz, yaw } };
};

describe('planted feet', () => {
  it('a body turning on the spot leaves its feet where they are until they are left behind, then steps them, one at a time, in turn', () => {
    const f = new FootPlanter(); f.update(DT, stance(0, 0, 0), 0, 0, 0);
    const start = { ...f.feet.Left };
    f.update(DT, stance(0, 0, 0.15), 0, 0, 0.15); expect(f.feet.Left.x).toBeCloseTo(start.x, 6); expect(f.feet.Left.z).toBeCloseTo(start.z, 6);   // a small turn: nothing moves
    const order: string[] = []; f.onStep = (s) => order.push(s); let both = false;
    for (let i = 0, yaw = 0.15; i < 120; i++) { yaw += Math.PI / 120; f.update(DT, stance(0, 0, yaw), 0, 0, yaw); if (f.feet.Left.lift > 0 && f.feet.Right.lift > 0) both = true; }
    expect(both).toBe(false);                                                          // never both feet off the ground
    expect(order.length).toBeGreaterThanOrEqual(3); expect(order.length).toBeLessThanOrEqual(7);
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);   // the feet take turns
    for (let i = 0; i < 90; i++) f.update(DT, stance(0, 0, Math.PI + 0.15), 0, 0, Math.PI + 0.15);   // and once she stops, they end up under her
    const w = stance(0, 0, Math.PI + 0.15);
    for (const s of ['Left', 'Right'] as const) expect(Math.hypot(f.feet[s].x - w[s].x, f.feet[s].z - w[s].z)).toBeLessThan(PLANT.reach);
  });

  it('a foot in the air lifts on a low arc and comes down', () => {
    const f = new FootPlanter(); f.update(DT, stance(0, 0, 0), 0, 0, 0); let top = 0;
    for (let i = 0; i < 60; i++) { f.update(DT, stance(0.2, 0, 0), 0.2, 0, 0); top = Math.max(top, f.feet.Left.lift, f.feet.Right.lift); }
    expect(top).toBeGreaterThan(0.03); expect(top).toBeLessThan(0.08); expect(f.feet.Left.lift + f.feet.Right.lift).toBe(0);
  });
});

describe('inertialized transitions', () => {
  it('start at the old pose, end at the new, with no velocity or acceleration at the end', () => {
    const x0 = 0.4, v0 = -0.5, t1 = 0.3;
    expect(inertialOffset(x0, v0, t1, 0)).toBeCloseTo(x0, 6);
    expect(inertialOffset(x0, v0, t1, t1)).toBe(0);
    const e = 1e-4, a = inertialOffset(x0, v0, t1, t1 - e), b = inertialOffset(x0, v0, t1, t1 - 2 * e);
    expect(Math.abs(a) / e).toBeLessThan(0.01); expect(Math.abs(b - 2 * a) / (e * e)).toBeLessThan(5);
    expect((inertialOffset(x0, v0, t1, e) - x0) / e).toBeCloseTo(v0, 1);              // carries on the way it was going
  });
  it('never overshoots past the new pose', () => {
    for (const v0 of [0, -0.5, -2, 1]) { let lo = Infinity; for (let t = 0; t <= 0.3; t += 0.002) lo = Math.min(lo, inertialOffset(0.3, v0, 0.3, t)); expect(lo).toBeGreaterThanOrEqual(-1e-3); }
  });
});

describe('orbit camera', () => {
  const open = (): number => 99, floor = (): number => 0;
  const o: OrbitPlace = { x: 0, y: 0, z: 0, d: 0, px: 0, py: 0, pz: 0 };
  it('goes all the way round: looking at her from in front puts the camera in front of her', () => {
    orbitPosition(o, 0, 0, 0, 0, 0, 1.2, 0.4, 1.55, open, floor);                    // view yaw 0 looks down -z: the camera is behind, on +z
    expect(o.z).toBeCloseTo(1.2, 3); expect(o.x).toBeCloseTo(0.4, 3);
    orbitPosition(o, 0, 0, 0, Math.PI, 0, 1.2, 0.4, 1.55, open, floor);              // swung round: on -z, the shoulder on the other side of the world
    expect(o.z).toBeCloseTo(-1.2, 3); expect(o.x).toBeCloseTo(-0.4, 3);
  });
  it('a wall behind pulls it in, over the width of the lens', () => {
    const wall = (_x: number, z: number, _dx: number, dz: number, max: number): number => (dz > 0 ? Math.min(max, (0.7 - z) / dz) : max);
    expect(clearBehind(0, 0, 0, 2, wall)).toBeCloseTo(0.45, 2);
    orbitPosition(o, 0, 0, 0, 0, 0, 1.2, 0.4, 1.55, wall, floor); expect(o.z).toBeLessThan(0.5);
  });
  it('looking up from low down it comes in instead of going under the ground', () => {
    orbitPosition(o, 0, 0, 0, 0, 0.8, 1.6, 0.4, 1.0, open, floor); expect(o.y).toBeGreaterThanOrEqual(0.3 - 1e-6); expect(o.d).toBeLessThan(1.6);
  });
  it('the shoulder swaps smoothly, and the pivot follows the body with a short lag, not a jump', () => {
    const c = new OrbitCamera(), shot = { back: 1.2, side: 0.4, height: 1.55 };
    c.update(DT, 0, 0, 0, 0, 0, shot, open, floor); c.swapShoulder(); const sides: number[] = [];
    for (let i = 0; i < 40; i++) { const p = c.update(DT, 0, 0, 0, 0, 0, shot, open, floor); sides.push(p.px); }
    expect(sides[0]).toBeGreaterThan(0.3); expect(sides[39]).toBeLessThan(-0.38);
    for (let i = 1; i < sides.length; i++) expect(Math.abs(sides[i]! - sides[i - 1]!)).toBeLessThan(0.06);
    const p = c.update(DT, 0, 1, 0, 0, 0, shot, open, floor); expect(p.pz).toBeGreaterThan(0); expect(p.pz).toBeLessThan(0.5);
  });
  it('lets out slowly after a wall has pulled it in', () => {
    const c = new OrbitCamera(), shot = { back: 1.5, side: 0, height: 1.55 }; c.zoom = 1; let wallOn = true;
    const cast = (_x: number, z: number, _dx: number, dz: number, max: number): number => (wallOn && dz > 0 ? Math.min(max, (0.6 - z) / dz) : max);
    c.update(DT, 0, 0, 0, 0, 0, shot, cast, floor); wallOn = false;
    const a = c.update(DT, 0, 0, 0, 0, 0, shot, cast, floor).d; expect(a).toBeLessThan(0.5);
    for (let i = 0; i < 60; i++) c.update(DT, 0, 0, 0, 0, 0, shot, cast, floor);
    expect(c.place.d).toBeCloseTo(1.5, 2);
  });
  it('recentering swings the view back behind her and stops there', () => {
    const c = new OrbitCamera(); c.recenter(); let yaw = 2; for (let i = 0; i < 120; i++) yaw = c.steer(yaw, 0, DT);
    expect(Math.abs(Math.atan2(Math.sin(yaw - Math.PI), Math.cos(yaw - Math.PI)))).toBeLessThan(0.02); expect(c.recentering).toBe(false);
  });
  it('the torch follows the camera from behind and her own way from in front', () => {
    expect(attention(0, Math.PI)).toBe(1); expect(attention(0, 0)).toBe(0); expect(attention(0, Math.PI - 1.2)).toBe(1);
  });

  it('leaning out takes the camera to that shoulder and further out', () => {
    const c = new OrbitCamera(), shot = { back: 1.2, side: 0.4, height: 1.55 }; c.update(DT, 0, 0, 0, 0, 0, shot, open, floor);
    c.lean = -1; for (let i = 0; i < 60; i++) c.update(DT, 0, 0, 0, 0, 0, shot, open, floor);
    expect(c.place.px).toBeLessThan(-0.6);                                             // the left shoulder, and out by the lean
    c.lean = 0; for (let i = 0; i < 60; i++) c.update(DT, 0, 0, 0, 0, 0, shot, open, floor);
    expect(c.place.px).toBeCloseTo(0.4, 2);                                            // back to the shoulder you chose
  });
});
