/**
 * The game's own clip files (public/assets/clips/<name>.json), baked from motion capture by tools/characters/bake-bvh.mjs: the clip skeleton's T-pose rest,
 * each joint's rotation per frame (relative to its parent, Mixamo joint names), and the hips' path, at 30 frames a second, facing +z at the start. Read into
 * a three.js AnimationClip and the skeleton it was made on, for ClipLayer.fit.
 */
import { AnimationClip, Matrix4, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import type { ClipSkeleton } from './ClipLayer';

export interface BakedClipFile {
  name: string; what: string; source: string; fps: number; frames: number;
  bones: Array<{ name: string; parent: number; rest: number[]; at: number[] }>;
  rotations: number[][]; hips: number[];
}

/** the clip and its skeleton from a baked file's contents */
export function readBakedClip(j: BakedClipFile): { clip: AnimationClip; skeleton: ClipSkeleton } {
  const times = Array.from({ length: j.frames }, (_, f) => f / j.fps), tracks = [];
  const bones: ClipSkeleton['bones'] = [];
  j.bones.forEach((b, i) => {
    const restLocal = new Quaternion().fromArray(b.rest), restWorld = (b.parent >= 0 ? bones[b.parent]!.restWorld.clone() : new Quaternion()).multiply(restLocal);
    bones.push({ name: b.name, parent: b.parent, restLocal, restWorld, restPos: new Vector3().fromArray(b.at) });
    tracks.push(new QuaternionKeyframeTrack(`${b.name}.quaternion`, times, j.rotations[i]!));
  });
  tracks.push(new VectorKeyframeTrack('Hips.position', times, j.hips));
  return { clip: new AnimationClip(j.name, (j.frames - 1) / j.fps, tracks), skeleton: { bones, rootWorld: new Quaternion(), rootMatrix: new Matrix4() } };
}

/** fetch and read a baked clip file */
export async function loadBakedClip(url: string): Promise<{ clip: AnimationClip; skeleton: ClipSkeleton; file: BakedClipFile }> {
  const r = await fetch(url); if (!r.ok) throw new Error(`clip ${url}: ${r.status}`);
  const file = (await r.json()) as BakedClipFile; return { ...readBakedClip(file), file };
}
