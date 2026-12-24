import { describe, expect, it } from 'vitest';
import { Bone, Group } from 'three';
import { SoftBody, type JiggleRegion } from '../../src/characters/realism/SoftBody';

/** A pelvis bone under a root, and a SoftBody with just the skirt region (id 6) hanging 20 cm below it. */
function rig(): { root: Group; hips: Bone; body: SoftBody } {
  const root = new Group(), hips = new Bone(); hips.name = 'Hips'; hips.position.set(0, 0.92, 0); root.add(hips); root.updateMatrixWorld(true);
  const region: JiggleRegion = { id: 6, name: 'skirt', bone: 'Hips', centre: [0, 0.72, 0] };
  return { root, hips, body: new SoftBody(root, { bones: new Map([['Hips', hips]]) }, [region]) };
}
const DT = 1 / 60;
/** move the pelvis: speed `v(t)` m/s along +z (her front), turning at `w` rad/s about the vertical, for `seconds` */
function run(m: ReturnType<typeof rig>, seconds: number, v: (t: number) => number, w = 0, t0 = 0): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { const t = t0 + i * DT; m.hips.position.z += v(t) * DT; m.hips.rotation.y += w * DT; m.root.updateMatrixWorld(true); m.body.update(DT); }
}

describe('the skirt', () => {
  it('lags behind the pelvis when she speeds up, and settles when she holds a steady speed', () => {
    const m = rig(); run(m, 0.3, () => 0); let peak = 0;
    for (let i = 0; i < 30; i++) { run(m, DT, () => 0 + 6 * (0.3 + i * DT) , 0, 0); peak = Math.min(peak, m.body.uniform.value[6]!.z); }   // accelerating forward at 6 m/s^2
    expect(peak).toBeLessThan(-0.008); expect(peak).toBeGreaterThan(-0.031);                                                                // the hem trails her (behind = -z) by a bounded amount
    run(m, 2.5, () => 3.0); expect(Math.abs(m.body.uniform.value[6]!.z)).toBeLessThan(0.003);                                               // a steady speed: the lag is gone
  });
  it('flares out and lifts with speed (walk a little, run a lot), outward only, and is nearly still when she stands', () => {
    const still = rig(); run(still, 1.0, () => 0); const a = still.body.skirtTerms;
    const walk = rig(); run(walk, 1.5, () => 1.0); const b = walk.body.skirtTerms;
    const sprint = rig(); run(sprint, 1.5, () => 4.0); const c = sprint.body.skirtTerms;
    expect(a.flare).toBeLessThan(0.006); expect(a.lift).toBeLessThan(0.0005); expect(b.flare).toBeGreaterThan(a.flare); expect(c.flare).toBeGreaterThan(b.flare * 2);
    expect(c.flare).toBeGreaterThan(0.025); expect(c.flare).toBeLessThan(0.045); expect(c.lift).toBeGreaterThan(0.015); expect(c.ripple).toBeGreaterThan(b.ripple * 2);   // (centimetres at the hem, not decimetres)
    for (const t of [a, b, c]) { expect(t.flare).toBeGreaterThanOrEqual(0); expect(t.lift).toBeGreaterThanOrEqual(0); expect(t.ripple).toBeGreaterThanOrEqual(0); }
  });
  it('swirls against the pelvis when she turns (either way) and not when she walks straight', () => {
    const left = rig(); run(left, 1.0, () => 1.0, 3.0); const right = rig(); run(right, 1.0, () => 1.0, -3.0); const straight = rig(); run(straight, 1.0, () => 1.0, 0);
    expect(left.body.skirtTerms.swirl).toBeLessThan(-0.02); expect(right.body.skirtTerms.swirl).toBeGreaterThan(0.02); expect(Math.abs(straight.body.skirtTerms.swirl)).toBeLessThan(0.002);
    expect(Math.abs(left.body.skirtTerms.swirl)).toBeLessThanOrEqual(0.035 + 1e-9);                      // limited: a hem never whips round
  });
  it('is scaled by `amount` (0 = a rigid skirt), publishes the shader uniforms, and resets cleanly', () => {
    const m = rig(); m.body.amount = 0; run(m, 1.0, () => 4.0, 2.0); const t = m.body.skirtTerms; expect(t.flare + t.lift + t.ripple + Math.abs(t.swirl)).toBe(0); expect(m.body.uniform.value[6]!.length()).toBe(0);
    m.body.amount = 1; run(m, 1.0, () => 4.0); expect(m.body.skirt.sk.value.x).toBeGreaterThan(0.02); expect(m.body.skirt.c.value.x).toBeCloseTo(0, 9);   // (the skirt's centre is the pelvis's, in bind space)
    m.body.reset(); expect(m.body.skirt.sk.value.length()).toBe(0); expect(m.body.skirtTerms.flare).toBe(0);
  });
  it('a character with no skirt region is untouched (the other regions still work)', () => {
    const root = new Group(), sp = new Bone(); sp.name = 'Spine2'; sp.position.set(0, 1.2, 0); root.add(sp); root.updateMatrixWorld(true);
    const body = new SoftBody(root, { bones: new Map([['Spine2', sp]]) }, [{ id: 0, name: 'bustLeft', bone: 'Spine2', centre: [0.06, 1.23, 0.1] }]);
    for (let i = 0; i < 60; i++) { sp.position.y = 1.2 + 0.02 * Math.sin(i * 0.4); root.updateMatrixWorld(true); body.update(DT); }
    expect(body.skirt.sk.value.length()).toBe(0); expect(body.uniform.value[0]!.length()).toBeGreaterThan(0);
  });
});
