/**
 * The skeleton of a rigged character (tools/characters/rig.mjs): bones looked up by name, bind pose remembered so every frame can start from it,
 * small helpers for rotating in degrees. All joints are authored with world-aligned axes in the T-pose bind pose (x sideways, y up, z forward), so
 * "rotate the left arm -60 degrees about z" means lower it by 60 degrees, whatever the bone's own length direction.
 */
import { Bone, Euler, Object3D, Quaternion, Vector3, type SkinnedMesh } from 'three';

const DEG = Math.PI / 180;
const _e = new Euler(), _q = new Quaternion(), _a = new Vector3(), _b = new Vector3(), _d0 = new Vector3(), _d1 = new Vector3(), _sw = new Quaternion(), _pq = new Quaternion(), _pqi = new Quaternion();

/** Euler (degrees, XYZ order) -> quaternion, writing into `out`. */
export function eulerDeg(x: number, y: number, z: number, out = new Quaternion()): Quaternion { return out.setFromEuler(_e.set(x * DEG, y * DEG, z * DEG, 'XYZ')); }

export class RigBones {
  readonly bones = new Map<string, Bone>();
  readonly bindPos = new Map<string, Vector3>();
  readonly bindQuat = new Map<string, Quaternion>();
  readonly skinned: SkinnedMesh[] = [];
  readonly root: Object3D;
  constructor(root: Object3D) {
    this.root = root;
    root.traverse((o) => { if ((o as Bone).isBone) { const b = o as Bone; this.bones.set(b.name, b); this.bindPos.set(b.name, b.position.clone()); this.bindQuat.set(b.name, b.quaternion.clone()); } if ((o as SkinnedMesh).isSkinnedMesh) this.skinned.push(o as SkinnedMesh); });
  }
  has(name: string): boolean { return this.bones.has(name); }
  get(name: string): Bone { const b = this.bones.get(name); if (!b) throw new Error(`rig has no bone "${name}"`); return b; }
  /** Every bone back to its bind pose (the start of each animation frame). */
  reset(): void { for (const [n, b] of this.bones) { b.position.copy(this.bindPos.get(n)!); b.quaternion.copy(this.bindQuat.get(n)!); } }
  /** Rotate bone by (x,y,z) degrees in its parent's frame, applied after whatever rotation it already has. */
  add(name: string, x: number, y: number, z: number): void { const b = this.bones.get(name); if (b) b.quaternion.premultiply(eulerDeg(x, y, z, _q)); }
  /** Replace the bone's rotation (relative to the bind pose) with (x,y,z) degrees. */
  set(name: string, x: number, y: number, z: number): void { const b = this.bones.get(name); if (b) b.quaternion.copy(this.bindQuat.get(name)!).premultiply(eulerDeg(x, y, z, _q)); }
  /** World position of a bone in the root's frame (call root.updateMatrixWorld first). */
  worldPos(name: string, out = new Vector3()): Vector3 { return this.get(name).getWorldPosition(out); }
  /** Refresh world matrices of the whole character (and its parents, since the character is placed in the scene by a parent group). */
  update(): void { this.root.updateWorldMatrix(true, true); }
  /**
   * Swing `boneName` (the smallest rotation) so the direction from it to its child `childName` points along `desired` (a world direction).
   * Keeps whatever twist the bone already has about its own axis. World matrices are refreshed afterwards.
   */
  aim(boneName: string, childName: string, desired: Vector3): void {
    const bone = this.get(boneName), child = this.get(childName);
    this.update(); bone.getWorldPosition(_a); child.getWorldPosition(_b); _d0.copy(_b).sub(_a); if (_d0.lengthSq() < 1e-12 || desired.lengthSq() < 1e-12) return; _d0.normalize(); _d1.copy(desired).normalize();
    _sw.setFromUnitVectors(_d0, _d1); bone.parent!.getWorldQuaternion(_pq); _pqi.copy(_pq).invert();
    bone.quaternion.premultiply(_pq).premultiply(_sw).premultiply(_pqi); this.update();
  }
  /** Swing `boneName` (the smallest rotation) so that a world direction `from` on it points along `to` instead: for an end bone with no child to aim at. */
  swing(boneName: string, from: Vector3, to: Vector3): void {
    const bone = this.get(boneName); if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
    this.update(); _sw.setFromUnitVectors(_d0.copy(from).normalize(), _d1.copy(to).normalize()); bone.parent!.getWorldQuaternion(_pq); _pqi.copy(_pq).invert();
    bone.quaternion.premultiply(_pq).premultiply(_sw).premultiply(_pqi); this.update();
  }
}
