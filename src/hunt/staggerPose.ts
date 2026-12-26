/**
 * Her stagger (Stagger.ts) laid on her bones: the knees give and the pelvis shifts over the foot that carries her, the trunk bends the way the
 * blow and her balance send it (the head held steadier, as people keep their eyes level), and the legs reach for where the stagger put her feet,
 * a recovery step lifting a foot clear. Runs in the animator's overlay, before the saw pose, so the arms and the saw ride the bent trunk.
 */
import { Vector3 } from 'three';
import type { RigBones } from '../characters/animation/RigBones';
import { solveLeg } from '../characters/animation/LegIK';
import type { Side, Stagger } from './Stagger';

const DEG = Math.PI / 180;
const _t = new Vector3(), _now = new Vector3(), _pole = new Vector3();

/** `ground(x, z)`: the floor under a foot; `ankle`: each ankle's height above the floor when she was hit (m) */
export function applyStagger(rig: RigBones, s: Stagger, ground: (x: number, z: number) => number, ankle: Record<Side, number>): void {
  const w = s.weight; if (w <= 0 || !rig.has('Hips') || !rig.has('LeftFoot') || !rig.has('RightFoot')) return;
  const e = rig.root.matrixWorld.elements, yaw = Math.atan2(e[8]!, e[10]!);
  const hips = rig.get('Hips'); hips.position.y -= s.drop * w; hips.position.x += s.shift * w; rig.update();
  const p = s.pitch * w, r = s.roll * w;
  for (const [bone, k] of [['Spine', 0.4], ['Spine1', 0.32], ['Spine2', 0.28]] as const) if (rig.has(bone)) rig.add(bone, p * k, 0, -r * k);
  if (rig.has('Neck')) rig.add('Neck', -p * 0.15, 0, r * 0.15); if (rig.has('Head')) rig.add('Head', -p * 0.25, 0, r * 0.25);
  rig.update();
  for (const S of ['Left', 'Right'] as const) {
    const f = s.feet[S]; rig.worldPos(`${S}Foot`, _now);
    _t.set(f.x, ground(f.x, f.z) + ankle[S] + f.lift, f.z).lerp(_now, 1 - w);
    _pole.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
    const rel = Math.atan2(Math.sin(f.yaw - yaw), Math.cos(f.yaw - yaw)) / DEG;
    solveLeg(rig, S, _t, _pole, rel * w, f.lift > 0.005 ? -10 * (f.lift / 0.085) * w : 0);   // a stepping foot leads with the toes up a little
  }
}
