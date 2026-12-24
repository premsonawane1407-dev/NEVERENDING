import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshStandardMaterial, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { CHAINSAW, HumanAnimator } from '../../src/characters/animation/HumanAnimator';
import { RigBones } from '../../src/characters/animation/RigBones';
import { applySawPose, easePose, restPose, sawPlace, type SawPose } from '../../src/hunt/sawPose';
import { prepareSaw, splitWelds, type SawBar } from '../../src/hunt/splitWelds';

/** A torso with two arms ending in hands, and a saw bone under the chest. */
function body(): { root: Group; rig: RigBones; at: (n: string) => Vector3; turn: (n: string) => Quaternion } {
  const root = new Group(), bone = (name: string, parent: Group | Bone, x: number, y: number, z: number): Bone => { const b = new Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b; };
  const hips = bone('Hips', root, 0, 0.9, 0), sp = bone('Spine', hips, 0, 0.1, 0), sp1 = bone('Spine1', sp, 0, 0.12, 0), sp2 = bone('Spine2', sp1, 0, 0.14, 0);
  const neck = bone('Neck', sp2, 0, 0.11, 0); bone('Head', neck, 0, 0.1, 0);
  for (const [s, x] of [['Left', 0.15], ['Right', -0.15]] as const) { const sh = bone(`${s}Shoulder`, sp2, x / 4, 0.08, 0), a = bone(`${s}Arm`, sh, (x * 3) / 4, -0.04, -0.01), f = bone(`${s}ForeArm`, a, 0, -0.2, 0.05); bone(`${s}Hand`, f, 0, -0.14, 0.18); }
  bone('Chainsaw', sp2, 0, -0.41, 0.17);
  root.updateMatrixWorld(true); const rig = new RigBones(root);
  return { root, rig, at: (n) => rig.worldPos(n, new Vector3()), turn: (n) => root.getObjectByName(n)!.getWorldQuaternion(new Quaternion()) };
}
function posed(b: ReturnType<typeof body>, part: Partial<SawPose>, yaw = 0, time = 0.37): void { b.root.rotation.y = yaw; b.rig.reset(); b.rig.update(); applySawPose(b.rig, { ...restPose(), ...part }, time); }
/** each hand as the saw sees it */
function grip(b: ReturnType<typeof body>): { at: Vector3[]; turn: Quaternion[] } {
  const inv = b.turn('Chainsaw').invert();
  return { at: ['LeftHand', 'RightHand'].map((n) => b.at(n).sub(b.at('Chainsaw')).applyQuaternion(inv)), turn: ['LeftHand', 'RightHand'].map((n) => inv.clone().multiply(b.turn(n))) };
}
const elbow = (b: ReturnType<typeof body>, s: string): number => (b.at(`${s}Arm`).sub(b.at(`${s}ForeArm`)).angleTo(b.at(`${s}Hand`).sub(b.at(`${s}ForeArm`))) * 180) / Math.PI;

describe('the saw in her hands', () => {
  it('never lets a hand slide or let go, at any lift, twist, yank or shake, whichever way she faces', () => {
    const b = body(), rest = grip(b);
    for (const yaw of [0, 1.9]) for (const lift of [-0.4, 0, 0.45, 1, 1.5, 2]) for (const extra of [{}, { twist: 30, lean: 20 }, { twist: -44 }, { shake: 1, yank: 1 }]) {
      posed(b, { lift, ...extra }, yaw); const now = grip(b);
      for (let i = 0; i < 2; i++) { expect(now.at[i]!.distanceTo(rest.at[i]!), `lift ${lift}`).toBeLessThan(0.004); expect(now.turn[i]!.angleTo(rest.turn[i]!)).toBeLessThan(0.01); }
    }
  });
  it('bends her elbows to do it, and never asks for more arm than she has', () => {
    const b = body(), upper = b.at('LeftArm').distanceTo(b.at('LeftForeArm')), fore = b.at('LeftForeArm').distanceTo(b.at('LeftHand')), seen: number[] = [];
    for (const lift of [-0.4, 0, 0.45, 1, 2]) { posed(b, { lift }); seen.push(elbow(b, 'Left')); for (const s of ['Left', 'Right']) { expect(b.at(`${s}Arm`).distanceTo(b.at(`${s}Hand`))).toBeLessThanOrEqual(upper + fore + 1e-6); expect(b.at(`${s}Arm`).distanceTo(b.at(`${s}ForeArm`))).toBeCloseTo(upper, 5); } }
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(20);
  });
  it('comes up and out at you as it lifts, over her head at 2, and down on the follow-through', () => {
    const b = body(); const hands = (lift: number): Vector3 => { posed(b, { lift }, 0, 0); return b.at('LeftHand').add(b.at('RightHand')).multiplyScalar(0.5); };
    const rest = hands(0), held = hands(1), over = hands(2), down = hands(-0.4);
    expect(held.z).toBeGreaterThan(rest.z + 0.03); expect(held.y).toBeGreaterThan(rest.y + 0.1); expect(over.y).toBeGreaterThan(b.at('Head').y + 0.08); expect(down.z).toBeGreaterThan(rest.z);
    expect(sawPlace(0, 30, -20)).toMatchObject({ az: 30, el: -20 }); expect(sawPlace(5, 30, -20).y).toBe(sawPlace(2, 30, -20).y);
  });
  it('a swing comes down much faster than the saw goes up', () => {
    const up = restPose(), down = { ...restPose(), lift: 2 };
    easePose(up, { ...restPose(), lift: 2 }, 0.1); easePose(down, { ...restPose(), lift: -0.3 }, 0.1);
    expect(up.lift).toBeLessThan(1.5); expect(2 - down.lift).toBeGreaterThan(1.8);
    const carry = restPose(); easePose(carry, { ...restPose(), lift: 1 }, 0.1); expect(carry.lift).toBeLessThan(0.6);       // only the wind-up is quick: otherwise the saw moves like something heavy
  });
});

function welded(): SkinnedMesh {
  // 0, 1 and 4 on the saw, 2 and 3 on the hips; one honest triangle and two welds between the saw and the hips
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0.5, 0.5, 0]), 3));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), 4, true));
  g.setIndex([0, 1, 4, 2, 3, 0, 0, 1, 2]);
  const bones = ['Hips', 'Chainsaw'].map((n) => { const b = new Bone(); b.name = n; return b; }), m = new SkinnedMesh(g, new MeshStandardMaterial()); m.bind(new Skeleton(bones));
  return m;
}
/** triangles with a corner mostly on the saw and a corner mostly on her torso or legs */
function joined(m: SkinnedMesh): number {
  const g = m.geometry, i = g.getIndex()!, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), names = m.skeleton.bones.map((b) => b.name); let n = 0;
  const side = (v: number): number => { let a = 0, s = 0; for (let k = 0; k < 4; k++) { const nm = names[si.getComponent(v, k)]!, w = sw.getComponent(v, k); if (nm === 'Chainsaw') a += w; else if (/^(Hips|Spine\d?|(Left|Right)(UpLeg|Leg|Foot|ToeBase|ToeEnd))$/.test(nm)) s += w; } return a > 0.5 ? 1 : s > 0.5 ? -1 : 0; };
  for (let t = 0; t < i.count; t += 3) { const k = [0, 1, 2].map((c) => side(i.getX(t + c))); if (k.includes(1) && k.includes(-1)) n++; }
  return n;
}
describe('cutting the welds', () => {
  it('gives each welded triangle to one side, by duplicating the odd vertex', () => {
    const m = welded(); expect(joined(m)).toBe(2);
    expect(splitWelds(m)).toBe(2); expect(joined(m)).toBe(0);
    const g = m.geometry; expect(g.getIndex()!.count).toBe(9); expect(g.getAttribute('position').count).toBe(7);
    expect(splitWelds(m)).toBe(0);
  });
});

const file = resolve(__dirname, '../../public/assets/characters/huntress_chainsaw.glb');
describe.skipIf(!existsSync(file))('the real chainsaw model', () => {
  it('lifts its saw over her head without tearing, and knows where the bar is', async () => {
    await MeshoptDecoder.ready;
    const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(file), gr = doc.getRoot(), skin = gr.listSkins()[0]!, joints = skin.listJoints();
    const root = new Group(), made = new Map<unknown, Object3D>();
    const build = (n: ReturnType<typeof gr.listNodes>[number], parent: Object3D): void => { const o = joints.includes(n) ? new Bone() : new Object3D(); o.name = n.getName(); o.position.fromArray(n.getTranslation()); o.quaternion.fromArray(n.getRotation()); o.scale.fromArray(n.getScale()); parent.add(o); made.set(n, o); for (const c of n.listChildren()) build(c, o); };
    for (const n of gr.listScenes()[0]!.listChildren()) build(n, root);
    root.updateMatrixWorld(true);
    const bones = joints.map((j) => made.get(j) as Bone), ibm = joints.map((_, i) => new Matrix4().fromArray(skin.getInverseBindMatrices()!.getElement(i, []) as number[]));
    const prim = gr.listMeshes().find((m) => m.getName() === 'LOD0')!.listPrimitives()[0]!;
    const read = (name: string, size: number): Float32Array => { const a = prim.getAttribute(name)!, out = new Float32Array(a.getCount() * size), el: number[] = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, el); for (let k = 0; k < size; k++) out[i * size + k] = el[k]!; } return out; };
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(read('POSITION', 3), 3)); g.setAttribute('normal', new BufferAttribute(read('NORMAL', 3), 3));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(read('JOINTS_0', 4)), 4)); g.setAttribute('skinWeight', new BufferAttribute(read('WEIGHTS_0', 4), 4)); g.setIndex(new BufferAttribute(Uint32Array.from(prim.getIndices()!.getArray()!), 1));
    const mesh = new SkinnedMesh(g, new MeshStandardMaterial()); mesh.bind(new Skeleton(bones, ibm.map((m) => m.clone())), new Matrix4());
    const triangles = g.getIndex()!.count; expect(joined(mesh)).toBeGreaterThan(100);
    prepareSaw(mesh);
    expect(joined(mesh)).toBe(0); expect(g.getIndex()!.count).toBe(triangles);
    const bar = bones.find((b) => b.name === 'Chainsaw')!.userData.bar as SawBar;
    expect(bar.tip.distanceTo(bar.base)).toBeGreaterThan(0.5); expect(bar.tip.distanceTo(bar.base)).toBeLessThan(0.8); expect(bar.halfWidth).toBeGreaterThan(0.03); expect(bar.halfWidth).toBeLessThan(0.09); expect(bar.halfThick).toBeLessThan(0.02);
    const P = g.getAttribute('position') as BufferAttribute, SI = g.getAttribute('skinIndex'), SW = g.getAttribute('skinWeight'), I = g.getIndex()!;
    const skinned = (): Vector3[] => { root.updateMatrixWorld(true); const M = bones.map((b, i) => new Matrix4().multiplyMatrices(b.matrixWorld, ibm[i]!)), a = new Vector3(); return Array.from({ length: P.count }, (_, i) => { const v = new Vector3(); for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w) v.addScaledVector(a.fromBufferAttribute(P, i).applyMatrix4(M[SI.getComponent(i, k)]!), w); } return v; }); };
    const bind = skinned(), animator = new HumanAnimator(root, 1); animator.style = CHAINSAW;
    for (const [lift, twist, lean] of [[0, 0, 0], [1, 0, 16], [2, 30, -8], [-0.3, -44, 22]] as const) {
      const pose = { ...restPose(), lift, twist, lean }; animator.overlay = (rig) => applySawPose(rig, pose, 0.2);
      for (let i = 0; i < 20; i++) animator.update(1 / 60);
      const v = skinned(); let long = 0;
      for (let t = 0; t < I.count; t += 3) for (let e = 0; e < 3; e++) { const a = I.getX(t + e), b = I.getX(t + ((e + 1) % 3)); if (v[a]!.distanceTo(v[b]!) - bind[a]!.distanceTo(bind[b]!) > 0.07) { long++; break; } }
      expect(long, `triangles pulled more than 7 cm longer at lift ${lift}`).toBeLessThan(12);
    }
  }, 60000);
});
