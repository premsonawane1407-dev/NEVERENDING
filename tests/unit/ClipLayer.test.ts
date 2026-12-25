import { describe, expect, it } from 'vitest';
import { AnimationClip, Bone, Group, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack, type Object3D } from 'three';
import { RigBones } from '../../src/characters/animation/RigBones';
import { boneName, ClipLayer, MASKS, readSkeleton } from '../../src/characters/animation/ClipLayer';

/**
 * A Mixamo-named skeleton standing in a T-pose (straight legs, arms out), its bones world-aligned at rest. `armature` puts it under a node rotated and scaled
 * the way an FBX export does it (-90 degrees about x, 1/100 scale: centimetres), with the bones counter-rotated and scaled so the rest pose in the world is the
 * same: what a Mixamo clip file looks like next to a model exported differently.
 */
function skeleton(prefix = '', armature = false): { root: Group; top: Object3D; s: number } {
  const root = new Group(), top = new Group(); root.add(top); let s = 1;
  if (armature) { top.rotation.x = -Math.PI / 2; top.scale.setScalar(0.01); s = 100; }
  top.updateMatrixWorld(true);
  const mk = (name: string, parent: Object3D, x: number, y: number, z: number): Bone => { const b = new Bone(); b.name = prefix + name; b.position.set(x * s, y * s, z * s); parent.add(b); return b; };
  const hips = mk('Hips', top, 0, 0.92, 0);
  if (armature) { hips.quaternion.copy(top.quaternion).invert(); hips.position.set(0, 0.92, 0).applyQuaternion(hips.quaternion).multiplyScalar(s); }
  const sp = mk('Spine', hips, 0, 0.1, 0), sp1 = mk('Spine1', sp, 0, 0.12, 0), sp2 = mk('Spine2', sp1, 0, 0.12, 0), neck = mk('Neck', sp2, 0, 0.15, 0); mk('Head', neck, 0, 0.1, 0);
  for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
    const sh = mk(`${S}Shoulder`, sp2, sg * 0.03, 0.1, 0), arm = mk(`${S}Arm`, sh, sg * 0.1, 0, 0), fore = mk(`${S}ForeArm`, arm, sg * 0.28, 0, 0); mk(`${S}Hand`, fore, sg * 0.25, 0, 0);
    const up = mk(`${S}UpLeg`, hips, sg * 0.09, -0.04, 0), leg = mk(`${S}Leg`, up, 0, -0.42, 0); mk(`${S}Foot`, leg, 0, -0.40, 0);
  }
  root.updateMatrixWorld(true); return { root, top, s };
}
const wq = (rig: RigBones, n: string): Quaternion => rig.get(n).getWorldQuaternion(new Quaternion());
const wp = (rig: RigBones, n: string): Vector3 => rig.worldPos(n, new Vector3());
const R = (x: number, y: number, z: number, deg: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(x, y, z).normalize(), (deg * Math.PI) / 180);

/** a clip that raises the left arm 60 degrees (about the world z axis) and bends the spine forward 20, on a source skeleton */
function raiseArm(src: { root: Group }, prefix = 'mixamorig:', seconds = 1): AnimationClip {
  const arm = src.root.getObjectByName(`${prefix}LeftArm`)!, spine = src.root.getObjectByName(`${prefix}Spine`)!;
  // the change is a world rotation; in the bone's own frame (whose parent may be rotated) it is parent^-1 * delta * parent * rest
  const local = (b: Object3D, delta: Quaternion): Quaternion => { const pw = b.parent!.getWorldQuaternion(new Quaternion()); return pw.clone().invert().multiply(delta).multiply(pw).multiply(b.quaternion); };
  const a0 = arm.quaternion.toArray(), a1 = local(arm, R(0, 0, 1, 60)).toArray(), s0 = spine.quaternion.toArray(), s1 = local(spine, R(1, 0, 0, 20)).toArray();
  return new AnimationClip('raise', seconds, [new QuaternionKeyframeTrack(`${arm.name}.quaternion`, [0, seconds], [...a0, ...a1]), new QuaternionKeyframeTrack(`${spine.name}.quaternion`, [0, seconds], [...s0, ...s1])]);
}

describe('the clip layer', () => {
  it('reads Mixamo bone and track names however the exporter wrote them', () => {
    for (const n of ['mixamorig:LeftArm', 'mixamorig1:LeftArm', 'mixamorigLeftArm', 'Armature|mixamorig:LeftArm', 'mixamorig:LeftArm.quaternion', 'LeftArm']) expect(boneName(n)).toBe('LeftArm');
  });

  it('plays a clip on a skeleton like her own: the arm ends up where the clip put it', () => {
    const dst = skeleton(), rig = new RigBones(dst.root), src = skeleton('mixamorig:'), layer = new ClipLayer(rig);
    const c = layer.fit('raise', raiseArm(src), readSkeleton(src.root));
    layer.play(c, { fadeIn: 0, fadeOut: 0, mask: MASKS.full }); layer.apply(0.999);
    expect(wq(rig, 'LeftArm').angleTo(R(1, 0, 0, 20).multiply(R(0, 0, 1, 60)))).toBeLessThan(0.02);   // the spine's bend, then the arm's raise
    expect(wp(rig, 'LeftHand').y).toBeGreaterThan(wp(rig, 'LeftArm').y + 0.3);                       // the hand is up
  });

  it('fits a clip made on a skeleton exported differently (rotated, in centimetres) to hers: the same world movement', () => {
    const dst = skeleton(), rig = new RigBones(dst.root), src = skeleton('mixamorig:', true), layer = new ClipLayer(rig);
    const c = layer.fit('raise', raiseArm(src), readSkeleton(src.root));
    layer.play(c, { fadeIn: 0, fadeOut: 0, mask: MASKS.full }); layer.apply(0.999);
    expect(wq(rig, 'LeftArm').angleTo(R(1, 0, 0, 20).multiply(R(0, 0, 1, 60)))).toBeLessThan(0.02);   // exactly as on her own kind of skeleton
    const arm = wp(rig, 'LeftHand').sub(wp(rig, 'LeftArm')).normalize();
    expect(arm.y).toBeGreaterThan(0.7);                                                              // raised about 60 degrees
    const fwd = wp(rig, 'Head').sub(wp(rig, 'Spine')); expect(fwd.z).toBeGreaterThan(0.05);         // and the trunk bent forward
  });

  it('a mask keeps the bones it leaves out exactly as the body posed them', () => {
    const dst = skeleton(), rig = new RigBones(dst.root), src = skeleton('mixamorig:'), layer = new ClipLayer(rig);
    rig.get('LeftUpLeg').quaternion.copy(R(1, 0, 0, -30)); const leg = rig.get('LeftUpLeg').quaternion.clone();
    const c = layer.fit('raise', raiseArm(src), readSkeleton(src.root)); layer.play(c, { fadeIn: 0, fadeOut: 0, mask: MASKS.upper }); layer.apply(0.9);
    expect(rig.get('LeftUpLeg').quaternion.angleTo(leg)).toBeLessThan(1e-6); expect(wq(rig, 'LeftArm').angleTo(new Quaternion())).toBeGreaterThan(0.5);
    const dst2 = skeleton(), rig2 = new RigBones(dst2.root), l2 = new ClipLayer(rig2); l2.play(l2.fit('raise', raiseArm(src), readSkeleton(src.root)), { fadeIn: 0, fadeOut: 0 });
    l2.apply(0.9); expect(rig2.get('RightArm').quaternion.angleTo(new Quaternion())).toBeLessThan(1e-6);   // the default leaves the torch arm alone
  });

  it('fades in, holds, fades out before the end and hands back: no jump at either end', () => {
    const dst = skeleton(), rig = new RigBones(dst.root), src = skeleton('mixamorig:'), layer = new ClipLayer(rig), c = layer.fit('raise', raiseArm(src, 'mixamorig:', 2), readSkeleton(src.root));
    let ended = false; layer.play(c, { fadeIn: 0.3, fadeOut: 0.4, mask: MASKS.full, onEnd: () => { ended = true; } });
    const ws: number[] = []; let worst = 0, prev = new Quaternion();
    for (let i = 0; i < 300; i++) { rig.reset(); layer.apply(1 / 120); ws.push(layer.weight); const q = wq(rig, 'LeftArm'); worst = Math.max(worst, q.angleTo(prev)); prev = q; }
    expect(ws[0]).toBeLessThan(0.05); expect(Math.max(...ws)).toBeGreaterThan(0.99); expect(ended).toBe(true); expect(layer.active).toBe(false);
    expect(worst).toBeLessThan(0.03);                                                                // radians a frame at 120 Hz: no snap
    rig.reset(); layer.apply(1 / 120); expect(wq(rig, 'LeftArm').angleTo(new Quaternion())).toBeLessThan(1e-6);   // handed back
  });

  it('a second clip crossfades over the first; stop fades everything out', () => {
    const dst = skeleton(), rig = new RigBones(dst.root), src = skeleton('mixamorig:'), layer = new ClipLayer(rig), c = layer.fit('raise', raiseArm(src, 'mixamorig:', 3), readSkeleton(src.root));
    layer.play(c, { loop: true, fadeIn: 0.1 }); for (let i = 0; i < 60; i++) layer.apply(1 / 120);
    layer.play(c, { loop: true, fadeIn: 0.3 }); for (let i = 0; i < 60; i++) layer.apply(1 / 120);
    expect(layer.active).toBe(true); layer.stop(0.2); for (let i = 0; i < 40; i++) layer.apply(1 / 120); expect(layer.active).toBe(false);
  });

  it('the hips: their rise is scaled to her, their travel over the ground is handed out as root motion (the collider moves her, not the clip)', () => {
    const dst = skeleton(), rig = new RigBones(dst.root), src = skeleton('mixamorig:', true), layer = new ClipLayer(rig);
    const hips = src.root.getObjectByName('mixamorig:Hips')!, top = src.top, toLocal = (v: Vector3): number[] => top.worldToLocal(v.clone()).toArray();
    // 1 s: forward 0.5 m and down 0.1 m (a step into a crouch), in the source model's space
    const clip = new AnimationClip('step', 1, [new VectorKeyframeTrack(`${hips.name}.position`, [0, 1], [...toLocal(new Vector3(0, 0.92, 0)), ...toLocal(new Vector3(0, 0.82, 0.5))])]);
    const c = layer.fit('step', clip, readSkeleton(src.root)); layer.play(c, { fadeIn: 0, fadeOut: 0, mask: MASKS.full });
    const moved = new Vector3(); for (let i = 0; i < 100; i++) { layer.apply(0.01); moved.add(layer.takeRootMotion(new Vector3())); }
    expect(wp(rig, 'Hips').y).toBeCloseTo(0.82, 2); expect(Math.abs(wp(rig, 'Hips').z)).toBeLessThan(1e-4);   // in place over her feet
    expect(moved.z).toBeCloseTo(0.5, 2); expect(Math.abs(moved.y)).toBe(0);
  });
});

describe('clips that move her', () => {
  it('a clip that drives has the body only while it is mostly in', () => {
    const dst = skeleton(), rig = new RigBones(dst.root), src = skeleton('mixamorig:'), layer = new ClipLayer(rig), c = layer.fit('raise', raiseArm(src, 'mixamorig:', 2), readSkeleton(src.root));
    layer.play(c, { fadeIn: 0.4, fadeOut: 0.4, drives: true }); const seen: boolean[] = [];
    for (let i = 0; i < 260; i++) { layer.apply(1 / 120); seen.push(layer.driving); }
    expect(seen[5]).toBe(false); expect(seen[120]).toBe(true); expect(seen[259]).toBe(false);
  });

  it('the body moves by exactly the clip\'s travel, and a wall still stops it', async () => {
    const { PlayerController } = await import('../../src/player/PlayerController'), { CollisionWorld } = await import('../../src/physics/Collision2D');
    const flat = { sample: (_x: number, _z: number, o: { y: number; surface: string }) => { o.y = 0; o.surface = 'asphalt'; } };
    const open = new PlayerController(new CollisionWorld(), flat as never); open.teleport(0, 0);
    for (let i = 0; i < 60; i++) open.step(1 / 120, { fwd: 0, right: 0, sprint: false, push: { x: 0, z: 0.01 } });
    expect(open.z).toBeCloseTo(0.6, 5); expect(open.speed).toBeCloseTo(1.2, 3);
    const w = new CollisionWorld(); w.addBox(0, 0.6, 2, 0.1, 0, 'wall'); const walled = new PlayerController(w, flat as never); walled.teleport(0, 0);
    for (let i = 0; i < 60; i++) walled.step(1 / 120, { fwd: 0, right: 0, sprint: false, push: { x: 0, z: 0.01 } });
    expect(walled.z).toBeLessThan(0.5 - walled.cfg.radius + 0.02);
  });

  it('a clip\'s feet land on the ground under them: a clip made on flat ground, played on a step up under one foot', async () => {
    const { HumanAnimator } = await import('../../src/characters/animation/HumanAnimator');
    const dst = skeleton(), a = new HumanAnimator(dst.root, 3), src = skeleton('mixamorig:');
    a.ground = (x: number) => (x > 0 ? 0.1 : 0);                                                         // her left foot (+x) on a 10 cm step
    a.clips = new ClipLayer(a.rig); a.clips.play(a.clips.fit('raise', raiseArm(src, 'mixamorig:', 3), readSkeleton(src.root)), { fadeIn: 0, mask: MASKS.full, loop: true });
    for (let i = 0; i < 240; i++) { a.update(1 / 120); dst.root.updateMatrixWorld(true); }
    const l = wp(a.rig, 'LeftFoot').y, r = wp(a.rig, 'RightFoot').y; expect(l - r).toBeGreaterThan(0.08); expect(l - r).toBeLessThan(0.12);
  });
});

describe('the baked motion-capture clips', () => {
  it('every clip reads, fits her skeleton and plays without a broken bone; the forward jump leaves the ground and travels about a metre', async () => {
    const { readFileSync, readdirSync } = await import('node:fs'), { readBakedClip } = await import('../../src/characters/animation/BakedClip');
    const files = readdirSync('public/assets/clips').filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      const { clip, skeleton: sk } = readBakedClip(JSON.parse(readFileSync(`public/assets/clips/${f}`, 'utf8')));
      const dst = skeleton(), rig = new RigBones(dst.root), layer = new ClipLayer(rig), c = layer.fit(f, clip, sk);
      layer.play(c, { fadeIn: 0, fadeOut: 0, mask: MASKS.full, drives: true }); let top = 0; const moved = new Vector3(), l1 = wp(rig, 'LeftUpLeg').distanceTo(wp(rig, 'LeftLeg'));
      for (let i = 0; i < Math.ceil(clip.duration * 60); i++) {
        layer.apply(1 / 60); moved.add(layer.takeRootMotion(new Vector3()));
        for (const b of rig.bones.values()) { expect(Number.isFinite(b.quaternion.w)).toBe(true); }
        expect(wp(rig, 'LeftUpLeg').distanceTo(wp(rig, 'LeftLeg'))).toBeCloseTo(l1, 3);
        top = Math.max(top, Math.min(wp(rig, 'LeftFoot').y, wp(rig, 'RightFoot').y));
      }
      if (f === 'jump-forward.json') { expect(top).toBeGreaterThan(0.1); expect(moved.z).toBeGreaterThan(0.8); expect(moved.z).toBeLessThan(1.6); }
      if (f === 'look-around.json') expect(Math.hypot(moved.x, moved.z)).toBeLessThan(0.3);
    }
  });
});
