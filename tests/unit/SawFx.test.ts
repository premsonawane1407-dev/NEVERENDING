import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh, Matrix4, Object3D, Vector3 } from 'three';
import { loopLength, loopPoint, SawFx } from '../../src/hunt/SawFx';

const bar = { base: new Vector3(0, 0, 0), tip: new Vector3(0.6, 0, 0), normal: new Vector3(0, 0, 1), halfWidth: 0.06, halfThick: 0.007 };

describe('the chain', () => {
  it('runs on a closed path round the bar, with no gaps or jumps, reaching the nose', () => {
    const total = loopLength(0.6, 0.06); let far = 0, prev = loopPoint(0, 0.6, 0.06);
    for (let i = 1; i <= 400; i++) {
      const p = loopPoint((i / 400) * total, 0.6, 0.06);
      expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(total / 400 + 1e-6); expect(Math.hypot(p.tx, p.ty)).toBeCloseTo(1, 6); expect(Math.abs(p.y)).toBeLessThanOrEqual(0.06 + 1e-9);
      far = Math.max(far, p.x); prev = { ...p };
    }
    expect(far).toBeCloseTo(0.6, 3); expect(prev.x).toBeCloseTo(0, 6); expect(loopPoint(-0.01, 0.6, 0.06).x).toBeCloseTo(loopPoint(total - 0.01, 0.6, 0.06).x, 9);
  });
  it('rests while she idles, travels when she revs, and rides the saw', () => {
    const world = new Group(), saw = new Object3D(); world.add(saw);
    const fx = new SawFx(saw, bar, world), chain = saw.children.find((c): c is InstancedMesh => c instanceof InstancedMesh)!, m = new Matrix4(), where = (): Vector3 => { chain.getMatrixAt(3, m); return new Vector3().setFromMatrixPosition(m); };
    const rest = where(); fx.update(1 / 60, 0.17); expect(where().distanceTo(rest)).toBeLessThan(1e-9);
    fx.update(1 / 60, 1); const moved = where().distanceTo(rest); expect(moved).toBeGreaterThan(0.004); expect(moved).toBeLessThan(0.02);
    expect(chain.count).toBeGreaterThan(40);
    fx.dispose(); expect(saw.children.length).toBe(0); expect(world.children).toEqual([saw]);
  });
});
