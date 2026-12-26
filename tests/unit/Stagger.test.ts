import { describe, expect, it } from 'vitest';
import { doorPush, SHOT_PUSH, Stagger, STAGGER } from '../../src/hunt/Stagger';

/** her standing at the origin facing +z, feet 0.22 m apart (her left is +x) */
const stand = { x: 0, z: 0, yaw: 0, left: { x: 0.11, z: 0 }, right: { x: -0.11, z: 0 } };
function run(s: Stagger, secs: number, yaw = 0): { maxBack: number; firstStepAt: number; recovery: string[] } {
  let maxBack = 0, t = 0, firstStepAt = -1; const recovery: string[] = [];
  s.onStep = (side, hard) => { if (hard) { recovery.push(side); if (firstStepAt < 0) firstStepAt = t; } };
  for (let i = 0; i < secs * 120; i++) { s.update(1 / 120, yaw); t += 1 / 120; maxBack = Math.max(maxBack, Math.hypot(s.x, s.z)); }
  return { maxBack, firstStepAt, recovery };
}

describe('Stagger: her balance when something hits her', () => {
  it('a light push is taken on the ankles: no step, and she comes to rest over her feet', () => {
    const s = new Stagger(); s.blow('door', 0, -1, 0.08, stand.x, stand.z, stand.yaw, stand.left, stand.right);
    const r = run(s, 3);
    expect(r.recovery).toEqual([]); expect(r.maxBack).toBeLessThan(0.06); expect(s.busy).toBe(false);
  });

  it('a door thrown into her from the front sends her back a step or two, and she stops within a metre', () => {
    const dv = doorPush(2.6, 0.55, 0.85, false); expect(dv).toBeGreaterThan(0.2); expect(dv).toBeLessThan(0.6);
    const s = new Stagger(); s.blow('door', 0, -1, dv, stand.x, stand.z, stand.yaw, stand.left, stand.right);
    const r = run(s, 4);
    expect(r.recovery.length).toBeGreaterThanOrEqual(1); expect(r.recovery.length).toBeLessThanOrEqual(3);
    expect(r.firstStepAt).toBeGreaterThan(STAGGER.delay); expect(r.firstStepAt).toBeLessThan(0.8);
    expect(s.z).toBeLessThan(-0.05); expect(r.maxBack).toBeLessThan(1);
    // she ends square on her feet again, the legs handed back
    expect(s.busy).toBe(false);
    expect(Math.hypot(s.feet.Left.x - s.feet.Right.x, s.feet.Left.z - s.feet.Right.z)).toBeGreaterThan(0.15);
  });

  it('her trunk is thrown back by a blow to the front, then bends forward against the fall', () => {
    const s = new Stagger(); s.blow('door', 0, -1, 0.45, stand.x, stand.z, stand.yaw, stand.left, stand.right);
    let minP = 0, maxP = 0; for (let i = 0; i < 240; i++) { s.update(1 / 120, 0); minP = Math.min(minP, s.pitch); maxP = Math.max(maxP, s.pitch); }
    expect(minP).toBeLessThan(-3); expect(maxP).toBeGreaterThan(1);
  });

  it('a push to her left is caught with her left foot, out to the side', () => {
    const s = new Stagger(); s.blow('door', 1, 0, 0.8, stand.x, stand.z, stand.yaw, stand.left, stand.right);
    const r = run(s, 4);
    expect(r.recovery[0]).toBe('Left'); expect(s.x).toBeGreaterThan(0.05);
  });

  it('the feet never cross or come closer than a track apart', () => {
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0], [0.7, -0.7]] as const) {
      const s = new Stagger(); s.blow('door', dx, dz, 0.55, stand.x, stand.z, stand.yaw, stand.left, stand.right);
      for (let i = 0; i < 480; i++) {
        s.update(1 / 120, 0);
        const lat = s.feet.Left.x - s.feet.Right.x;   // facing +z: her left is +x
        expect(lat).toBeGreaterThan(STAGGER.track - 0.03);
      }
    }
  });

  it('a bullet barely pushes; a shot folds her and buckles her knees', () => {
    expect(SHOT_PUSH).toBeLessThan(0.04);
    const s = new Stagger(); s.blow('shot', 0, 1, SHOT_PUSH, stand.x, stand.z, stand.yaw, stand.left, stand.right);
    let drop = 0; for (let i = 0; i < 120; i++) { s.update(1 / 120, 0); drop = Math.max(drop, s.drop); }
    expect(drop).toBeGreaterThan(0.08);
    run(s, 4); expect(s.busy).toBe(false); expect(s.z).toBeGreaterThan(0);   // her weight went forward with the fold
  });

  it('a wall stops her: the speed into it goes', () => {
    const s = new Stagger(); s.blow('door', 0, -1, 0.5, stand.x, stand.z, stand.yaw, stand.left, stand.right);
    for (let i = 0; i < 20; i++) s.update(1 / 120, 0);
    s.stopAt(0, 0); expect(s.vz).toBeGreaterThanOrEqual(0); expect(s.z).toBe(0);
  });

  it('released, the legs go back to her over the fade', () => {
    const s = new Stagger(); s.blow('door', 0, -1, 0.4, stand.x, stand.z, stand.yaw, stand.left, stand.right); s.update(1 / 60, 0);
    expect(s.weight).toBeGreaterThan(0); s.release();
    for (let i = 0; i < 30; i++) s.update(1 / 60, 0);
    expect(s.weight).toBe(0); expect(s.busy).toBe(false);
  });
});
