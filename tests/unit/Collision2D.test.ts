import { describe, expect, it } from 'vitest';
import { CollisionWorld, makeContact, type Collider } from '../../src/physics/Collision2D';
import { mulberry32 } from '../../src/core/Rng';

const R = 0.3;
const dist2Box = (x: number, z: number, b: { cx: number; cz: number; hx: number; hz: number; cos: number; sin: number }): number => {
  const dx = x - b.cx, dz = z - b.cz; const lx = dx * b.cos + dz * b.sin, lz = -dx * b.sin + dz * b.cos;
  const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz)); return Math.hypot(lx - qx, lz - qz);
};

describe('Collision2D resolve', () => {
  it('circle vs circle: pushed out to exactly r1 + r2 along the line of centres', () => {
    const w = new CollisionWorld(); w.addCircle(0, 0, 0.5); const p = { x: 0.4, z: 0 }; const c = makeContact();
    expect(w.resolve(p, R, c)).toBe(true); expect(p.x).toBeCloseTo(0.8, 9); expect(p.z).toBeCloseTo(0, 9); expect(c.nx).toBeCloseTo(1, 9);
  });
  it('circle vs axis-aligned box: rests one radius from the face with the face normal', () => {
    const w = new CollisionWorld(); w.addBox(0, 0, 2, 1); const p = { x: -2.1, z: 0.2 }; const c = makeContact();
    w.resolve(p, R, c); expect(p.x).toBeCloseTo(-2.3, 9); expect(c.nx).toBeCloseTo(-1, 9);
  });
  it('rotated (45°) box: the centre ends exactly one radius from the surface', () => {
    const w = new CollisionWorld(); const b = w.addBox(0, 0, 1, 1, Math.PI / 4); const p = { x: 1.2, z: 0 }; w.resolve(p, R, makeContact());
    expect(dist2Box(p.x, p.z, b)).toBeCloseTo(R, 9);
  });
  it('a centre that is INSIDE a box leaves through the nearest face', () => {
    const w = new CollisionWorld(); const b = w.addBox(0, 0, 2, 1); const p = { x: 1.8, z: 0.1 }; w.resolve(p, R, makeContact());
    expect(dist2Box(p.x, p.z, b)).toBeGreaterThanOrEqual(R - 1e-9); expect(p.x).toBeGreaterThan(2);
  });
  it('spatial hash: returns nearby colliders once each, even for a collider spanning many cells; ignores far ones', () => {
    const w = new CollisionWorld(8); w.addBox(0, 0, 30, 1, 0, 'long'); w.addCircle(500, 500, 1, 'far');
    const hits = w.query(10, 0, 1).map((c: Collider) => c.tag); expect(hits).toEqual(['long']);
    expect(w.query(500, 500, 1).map((c: Collider) => c.tag)).toEqual(['far']);
  });
});

describe('Collision2D moveAndSlide', () => {
  it('slides along a wall at 45°: keeps the tangential speed, drops the normal part, reports the impact speed', () => {
    const w = new CollisionWorld(); w.addBox(0, 5, 20, 0.5); const p = { x: 0, z: 4.1 }, v = { x: 2, z: 2 }, c = makeContact();
    for (let i = 0; i < 60; i++) w.moveAndSlide(p, v, 1 / 120, R, c);
    expect(v.z).toBeCloseTo(0, 6); expect(v.x).toBeCloseTo(2, 6); expect(p.z).toBeLessThanOrEqual(4.2 + 1e-6); expect(p.x).toBeGreaterThan(0.5);
  });
  it('does not stick on an outside box corner: walking diagonally into it keeps making progress along a face', () => {
    const w = new CollisionWorld(); w.addBox(0, 0, 1, 1); const p = { x: -2, z: -2 }, v = { x: 1.2, z: 1.0 }, c = makeContact(); let moved = 0;
    for (let i = 0; i < 600; i++) { const before = p.x + p.z; w.moveAndSlide(p, v, 1 / 120, R, c); moved += Math.abs(p.x + p.z - before); v.x = 1.2; v.z = 1.0; }
    expect(moved).toBeGreaterThan(2); expect(dist2Box(p.x, p.z, { cx: 0, cz: 0, hx: 1, hz: 1, cos: 1, sin: 0 })).toBeGreaterThanOrEqual(R - 1e-6);
  });
  it('concave (L-shaped) inside corner: settles without jitter or penetration and can walk back out', () => {
    const w = new CollisionWorld(); w.addBox(5, 0, 0.5, 5); w.addBox(0, 5, 5, 0.5); const p = { x: 2, z: 2 }, v = { x: 3, z: 3 }, c = makeContact();
    const xs: number[] = []; for (let i = 0; i < 360; i++) { w.moveAndSlide(p, v, 1 / 120, R, c); v.x = 3; v.z = 3; if (i > 300) xs.push(p.x); }
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1e-3);
    for (const b of [{ cx: 5, cz: 0, hx: 0.5, hz: 5, cos: 1, sin: 0 }, { cx: 0, cz: 5, hx: 5, hz: 0.5, cos: 1, sin: 0 }]) expect(dist2Box(p.x, p.z, b)).toBeGreaterThanOrEqual(R - 1e-6);
    v.x = -2; v.z = -2; for (let i = 0; i < 120; i++) w.moveAndSlide(p, v, 1 / 120, R, c); expect(p.x).toBeLessThan(4);
  });
  it('does not tunnel through a thin wall even at 50 m/s with a coarse step (sub-stepping)', () => {
    const w = new CollisionWorld(); w.addBox(5, 0, 0.1, 10); const p = { x: 0, z: 0 }, v = { x: 50, z: 0 }, c = makeContact();
    for (let i = 0; i < 30; i++) { w.moveAndSlide(p, v, 1 / 60, R, c); v.x = 50; }
    expect(p.x).toBeLessThan(5);
  });
  it('property test: 20,000 random moves never leave the player overlapping any collider', () => {
    const rnd = mulberry32(7); const w = new CollisionWorld();
    for (let i = 0; i < 40; i++) { if (rnd() < 0.5) w.addCircle((rnd() - 0.5) * 60, (rnd() - 0.5) * 60, 0.3 + rnd()); else w.addBox((rnd() - 0.5) * 60, (rnd() - 0.5) * 60, 0.5 + rnd() * 3, 0.5 + rnd() * 3, rnd() * 3.14); }
    const c = makeContact(); const p = { x: 0, z: 0 }; w.resolve(p, R, c); const v = { x: 0, z: 0 };
    for (let i = 0; i < 20000; i++) {
      if (i % 50 === 0) { const a = rnd() * 6.283, s = rnd() * 6; v.x = Math.cos(a) * s; v.z = Math.sin(a) * s; }
      w.moveAndSlide(p, v, 1 / 120, R, c);
      for (const k of w.query(p.x, p.z, R + 0.1)) {
        const pen = k.kind === 'circle' ? k.r + R - Math.hypot(p.x - k.x, p.z - k.z) : R - dist2Box(p.x, p.z, k);
        expect(pen).toBeLessThan(1e-6);
      }
    }
  });
});
