/**
 * Bake motion-capture clips (BVH, the CMU Graphics Lab database in B. Hahne's MotionBuilder-friendly conversion) into the game's own small clip files
 * (public/assets/clips/<name>.json), read by characters/animation/BakedClip.ts.
 *
 * For each clip: cut the part that is wanted, resample it to 30 frames a second, turn it so she faces +z (her way ahead) at its start and starts over the origin,
 * rename the joints to her skeleton's (Mixamo names), and keep the first frame's T-pose as the rest pose the clip layer fits from. Joints she does not have
 * (the hip joints, the second neck joint, the fingers) are folded into their children by the fitting and dropped here.
 *
 * node tools/characters/bake-bvh.mjs <dir with the .bvh files> [out dir]
 * The CMU data "may be copied, modified, or redistributed without permission" (mocap.cs.cmu.edu/faqs.php); credited in public/assets/clips/CREDITS.md.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Quaternion, Vector3 } from 'three';
import { BVHLoader } from 'three/examples/jsm/loaders/BVHLoader.js';

/** the clips, from the CMU index (cmu-mocap-index-text.txt): source file, the seconds to keep, what it is */
export const CLIPS = [
  { name: 'jump-forward', file: '13_11', from: 0.9, to: 3.3, what: 'a standing forward jump: crouch, take off, land and settle (CMU 13_11, "forward jump")' },
  { name: 'stumble', file: '91_59', from: 0.6, to: 2.6, what: 'a small stumble and recovery (CMU 91_59, "360 smallStumble")' },
  { name: 'run-jump-over', file: '127_25', from: 0, to: 1.9, what: 'running, jump over an obstacle, run on (CMU 127_25, "Run Jump Over")' },
  { name: 'run-over', file: '127_33', from: 0, to: 1.7, what: 'running over a low obstacle (CMU 127_33, "Run Over")' },
  { name: 'duck-under', file: '127_29', from: 0, to: 1.75, what: 'running, duck under something, run on (CMU 127_29, "Run Duck Underneath")' },
  { name: 'startle-duck', file: '77_09', from: 1.6, to: 4.3, what: 'ducking from something thrown at her, then straightening up warily (CMU 77_09, "duck to avoid flying object")' },
  { name: 'look-around', file: '77_05', from: 0, to: 4.2, what: 'standing, looking around with a flashlight (CMU 77_05, "look around with flashlight")' },
];
/** CMU joint names to hers (Mixamo); null = not on her skeleton */
const NAMES = { LHipJoint: null, RHipJoint: null, LowerBack: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Neck1: null, LeftFingerBase: null, RightFingerBase: null, LeftHandIndex1: null, RightHandIndex1: null, LThumb: null, RThumb: null };
const rename = (n) => (/^ENDSITE/i.test(n) ? null : n in NAMES ? NAMES[n] : n);   // (the loader's end-site bones carry nothing)

const FPS = 30;
const dir = resolve(process.argv[2] ?? '/tmp/cmu'), out = resolve(process.argv[3] ?? 'public/assets/clips');
mkdirSync(out, { recursive: true });
const r4 = (v) => Math.round(v * 1e4) / 1e4, r3 = (v) => Math.round(v * 1e3) / 1e3;

for (const c0 of CLIPS) {
  const c = { ...c0, from: Math.max(c0.from, 2 / 120) };                                  // (frame one is the added T-pose, not the motion)
  const { skeleton, clip } = new BVHLoader().parse(readFileSync(resolve(dir, `${c.file}.bvh`), 'utf8'));
  const bones = skeleton.bones, index = new Map(bones.map((b, i) => [b, i]));
  const tracks = new Map(clip.tracks.map((t) => [t.name, t.createInterpolant()]));
  const pose = (t) => { for (const b of bones) { const q = tracks.get(`${b.name}.quaternion`); if (q) b.quaternion.fromArray(q.evaluate(t)); const p = tracks.get(`${b.name}.position`); if (p) b.position.fromArray(p.evaluate(t)); } bones[0].updateMatrixWorld(true); };
  // the rest: the T-pose of frame one, facing +z
  pose(0);
  const keep = bones.map((b) => rename(b.name) !== null);
  const rest = bones.map((b) => ({ local: b.quaternion.clone(), world: b.getWorldQuaternion(new Quaternion()), pos: b.getWorldPosition(new Vector3()) }));
  // the way she faces at the start of the cut: the hips' forward (+z at rest) turned by their change from rest, flattened
  pose(c.from);
  const hips = bones[0], fwd = new Vector3(0, 0, 1).applyQuaternion(hips.getWorldQuaternion(new Quaternion()).multiply(rest[0].world.clone().invert()));
  const yaw = Math.atan2(fwd.x, fwd.z), turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -yaw), start = hips.position.clone();
  // the parent of each kept joint: the nearest kept ancestor
  const parentOf = (i) => { let b = bones[i].parent; while (b && index.has(b) && !keep[index.get(b)]) b = b.parent; return b && index.has(b) ? index.get(b) : -1; };
  const kept = bones.map((_, i) => i).filter((i) => keep[i]), slot = new Map(kept.map((i, k) => [i, k]));
  const n = Math.max(2, Math.round((c.to - c.from) * FPS) + 1), q = kept.map(() => []), hipsPos = [];
  const w = new Quaternion(), pw = new Quaternion();
  for (let f = 0; f < n; f++) {
    pose(Math.min(c.to, c.from + f / FPS));
    for (const i of kept) {
      // each kept joint's rotation relative to its kept parent, in the turned world, so a dropped joint's rotation lives on in its child
      bones[i].getWorldQuaternion(w).premultiply(turn); const p = parentOf(i);
      if (p >= 0) bones[p].getWorldQuaternion(pw).premultiply(turn); else pw.identity();
      const local = pw.invert().multiply(w); q[slot.get(i)].push(r4(local.x), r4(local.y), r4(local.z), r4(local.w));
    }
    const hp = hips.position.clone().sub(start).applyQuaternion(turn); hipsPos.push(r3(hp.x + rest[0].pos.x), r3(hp.y + start.y), r3(hp.z + rest[0].pos.z));
  }
  // the rest pose of the kept joints, relative to their kept parents (the world rest is the same, unturned: it faces +z)
  const restOut = kept.map((i) => { const p = parentOf(i), l = (p >= 0 ? rest[p].world.clone().invert() : new Quaternion()).multiply(rest[i].world); return { name: rename(bones[i].name), parent: p >= 0 ? slot.get(p) : -1, rest: l.toArray().map(r4), at: rest[i].pos.toArray().map(r3) }; });
  const json = { name: c.name, what: c.what, source: `CMU Graphics Lab Motion Capture Database, motion ${c.file} (mocap.cs.cmu.edu), BVH conversion by B. Hahne`, fps: FPS, frames: n, bones: restOut, rotations: q, hips: hipsPos };
  writeFileSync(resolve(out, `${c.name}.json`), JSON.stringify(json));
  console.log(c.name, n, 'frames', (JSON.stringify(json).length / 1024).toFixed(0), 'KB', 'turned', (yaw * 180 / Math.PI).toFixed(0), 'deg');
}
