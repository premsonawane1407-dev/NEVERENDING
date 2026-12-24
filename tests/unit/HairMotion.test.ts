import { describe, expect, it } from 'vitest';
import { Bone, Group, Vector3 } from 'three';
import { RigBones } from '../../src/characters/animation/RigBones';
import { SpringChain, type ChainParams } from '../../src/characters/animation/SecondaryMotion';

/** A head bone with a 4-segment ponytail hanging straight down behind it. */
function tail(params: Partial<ChainParams> = {}): { root: Group; head: Bone; rig: RigBones; chain: SpringChain; end: () => Vector3 } {
  const root = new Group(), head = new Bone(); head.name = 'Head'; head.position.set(0, 1.6, 0); root.add(head);
  let parent: Bone = head; for (const [i, name] of ['HairPony1', 'HairPony2', 'HairPony3', 'HairPony4', 'HairPonyEnd'].entries()) { const b = new Bone(); b.name = name; b.position.set(0, i ? -0.08 : -0.02, i ? 0 : -0.1); parent.add(b); parent = b; }
  root.updateMatrixWorld(true); const rig = new RigBones(root);
  const chain = new SpringChain(rig, ['HairPony1', 'HairPony2', 'HairPony3', 'HairPony4', 'HairPonyEnd'], { stiffness: 14, damping: 4, gravity: 0.35, inertia: 1, ...params });
  return { root, head, rig, chain, end: () => rig.worldPos('HairPonyEnd', new Vector3()) };
}
const DT = 1 / 60;
const step = (t: ReturnType<typeof tail>, frames: number, move: (i: number) => void = () => {}): void => { for (let i = 0; i < frames; i++) { t.rig.reset(); move(i); t.root.updateMatrixWorld(true); t.chain.update(DT); } };

describe('hair', () => {
  it('a breeze stirs a hanging ponytail a little, more wind stirs it more, none leaves it still', () => {
    const spread = (wind: number): number => { const t = tail(); t.chain.wind = wind; step(t, 180); const p: Vector3[] = []; step(t, 1); for (let i = 0; i < 120; i++) { step(t, 1); p.push(t.end()); } const c = p.reduce((a, v) => a.add(v), new Vector3()).divideScalar(p.length); return Math.max(...p.map((v) => v.distanceTo(c))); };
    const still = spread(0), breeze = spread(0.7), run = spread(10);
    expect(still).toBeLessThan(0.002); expect(breeze).toBeGreaterThan(still); expect(breeze).toBeLessThan(0.02); expect(run).toBeGreaterThan(breeze * 3); expect(run).toBeLessThan(0.1);
  });
  it('a softer tip trails further behind a moving head, and the strands never stretch', () => {
    const lag = (tip: number): number => { const t = tail({ tip }); step(t, 90); let worst = 0; step(t, 60, (i) => { t.head.position.z = 0.0025 * i * (i + 1); }); worst = t.end().z - t.head.position.z; return worst; };
    const same = lag(1), soft = lag(0.4); expect(soft).toBeLessThan(same);   // (further behind = more negative)
    const t = tail({ tip: 0.4 }); t.chain.wind = 10; step(t, 200, (i) => { t.head.position.x = 0.2 * Math.sin(i * 0.2); });
    const names = ['HairPony1', 'HairPony2', 'HairPony3', 'HairPony4', 'HairPonyEnd']; for (let i = 1; i < names.length; i++) expect(t.rig.worldPos(names[i]!, new Vector3()).distanceTo(t.rig.worldPos(names[i - 1]!, new Vector3()))).toBeCloseTo(0.08, 3);
  });
  it('is deterministic (the same inputs give the same hair, stills and tests can rely on it)', () => {
    const run = (): Vector3 => { const t = tail({ tip: 0.55 }); t.chain.wind = 5; step(t, 150, (i) => { t.head.position.z = i * 0.02; }); return t.end(); };
    expect(run().distanceTo(run())).toBe(0);
  });
});
