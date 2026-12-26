/**
 * The clip layer (docs/CHARACTER_REALISM/LOCOMOTION.md, stage 3): authored animation clips (Mixamo or any mocap on the Mixamo skeleton) played over the
 * procedural body. Everything we move by code (her walk, turns, planted feet, crouch, the torch arm) stays; a clip takes over the bones it is given, by a weight
 * that fades in and out, so a vault, a door, a stumble or a startle can come in and hand back without a pop. This is how the RE remakes and TLOU2 build a
 * character: a procedural or parametric locomotion base with authored clips layered and blended over it, masked to the body parts they own.
 *
 * Fitting a clip to her (retargeting): a clip stores each bone's rotation against its own skeleton's rest pose, and her skeleton's rest pose and its parent
 * frames are not the same as the clip's (the model may be rotated, scaled or exported differently). So the clip is played on its own skeleton in "model space",
 * each bone's change from its rest is taken as a world rotation, and that change is put on her bone over her own rest. That works between any two skeletons
 * that both rest in a T-pose facing the same way, which is what Mixamo gives. The hips' movement is scaled by how much taller or shorter her hips are, and its
 * travel over the ground is taken out ("root motion") and handed to whoever moves her, so the collider moves her, not the clip.
 *
 * No three.js AnimationMixer: the tracks are sampled directly, so the clip blends over whatever the procedural body has just posed, bone by bone.
 */
import { AnimationClip, Matrix4, Object3D, Quaternion, Vector3, type Bone, type KeyframeTrack, type Interpolant } from 'three';
import type { RigBones } from './RigBones';

/** A Mixamo bone or track name to her rig's: 'mixamorig:LeftArm', 'mixamorig1LeftArm', 'Armature|mixamorig:LeftArm' all become 'LeftArm' */
export function boneName(name: string): string {
  let n = name.replace(/\.(quaternion|position|scale)$/, '');
  n = n.replace(/^.*[|/]/, '');
  n = n.replace(/^mixamorig\d*[:_]?/, '');
  return n.replace(/^.*:/, '');
}

/** The skeleton a clip was made on: each bone's rest rotation and position in that skeleton's model space, its parent, and its rest local rotation. */
export interface ClipSkeleton { bones: Array<{ name: string; parent: number; restLocal: Quaternion; restWorld: Quaternion; restPos: Vector3 }>; rootWorld: Quaternion;
  /** the frame above the top bone (an armature node, often rotated or scaled at export), as a model-space matrix: the hips' position track is in it */ rootMatrix: Matrix4 }

/** Read the skeleton a clip was made on from the scene it came in (a loaded FBX or GLB), in its own model space, in the pose it is in now (its rest). */
export function readSkeleton(scene: Object3D): ClipSkeleton {
  scene.updateMatrixWorld(true);
  const inv = new Matrix4().copy(scene.matrixWorld).invert(), sq = new Quaternion(), list: ClipSkeleton['bones'] = [], index = new Map<Object3D, number>();
  scene.getWorldQuaternion(sq).invert();
  scene.traverse((o) => {
    if (!(o as Bone).isBone) return;
    const p = o.parent && index.has(o.parent) ? index.get(o.parent)! : -1, m = new Matrix4().multiplyMatrices(inv, o.matrixWorld), pos = new Vector3(), q = new Quaternion(), s = new Vector3();
    m.decompose(pos, q, s); index.set(o, list.length); list.push({ name: boneName(o.name), parent: p, restLocal: o.quaternion.clone(), restWorld: q, restPos: pos });
  });
  // the frame above the top bone (an armature node rotated or scaled at export), in model space
  const rootWorld = new Quaternion(), rootMatrix = new Matrix4(), b = scene.getObjectByProperty('isBone', true);
  if (b?.parent) { rootMatrix.multiplyMatrices(inv, b.parent.matrixWorld); rootMatrix.decompose(new Vector3(), rootWorld, new Vector3()); }
  return { bones: list, rootWorld, rootMatrix };
}

interface DstBone { name: string; bone: Bone; parent: number; bindLocal: Quaternion; restWorld: Quaternion; src: number }

/** A clip fitted to one rig: sample it at a time into her bones' local rotations (and the hips' position). */
export class FittedClip {
  readonly duration: number;
  private readonly tracks = new Map<number, { q?: Interpolant; p?: Interpolant }>();
  private readonly srcWorld: Quaternion[]; private readonly dst: DstBone[] = [];
  private readonly topParentWorld = new Quaternion(); private readonly topParentInv = new Matrix4();
  private readonly hipsSrc: number; private readonly hipsDst: number; private readonly scale: number;
  private readonly dstHipsRest = new Vector3();
  /** the hips' travel over the ground at the start of the clip, model space (for root motion) */
  readonly start = new Vector3(); readonly end = new Vector3();

  constructor(readonly name: string, clip: AnimationClip, private readonly skel: ClipSkeleton, rig: RigBones) {
    this.duration = clip.duration;
    const byName = new Map(skel.bones.map((b, i) => [b.name, i]));
    for (const t of clip.tracks as KeyframeTrack[]) {
      const i = byName.get(boneName(t.name)); if (i === undefined) continue; const kind = t.name.endsWith('.quaternion') ? 'q' : t.name.endsWith('.position') ? 'p' : null; if (!kind) continue;
      const e = this.tracks.get(i) ?? {}; e[kind] = (t as unknown as { createInterpolant(): Interpolant }).createInterpolant(); this.tracks.set(i, e);
    }
    this.srcWorld = skel.bones.map(() => new Quaternion());
    // her bones in parent-first order, with their rest rotation in her model space
    const root = rig.root; root.updateMatrixWorld(true);
    const rootInvQ = root.getWorldQuaternion(new Quaternion()).invert(), seen = new Map<Bone, number>();
    let topParent: Object3D | null = null;
    root.traverse((o) => { if ((o as Bone).isBone && rig.has(o.name)) { const b = o as Bone; const pi = b.parent && seen.has(b.parent as Bone) ? seen.get(b.parent as Bone)! : -1; if (pi < 0 && !topParent) topParent = b.parent; seen.set(b, this.dst.length);
      this.dst.push({ name: b.name, bone: b, parent: pi, bindLocal: rig.bindQuat.get(b.name)!.clone(), restWorld: new Quaternion(), src: byName.get(b.name) ?? -1 }); } });
    if (topParent) { (topParent as Object3D).getWorldQuaternion(this.topParentWorld).premultiply(rootInvQ); this.topParentInv.copy(new Matrix4().copy(root.matrixWorld).invert().multiply((topParent as Object3D).matrixWorld)).invert(); }
    for (const d of this.dst) d.restWorld.copy(d.parent < 0 ? this.topParentWorld : this.dst[d.parent]!.restWorld).multiply(d.bindLocal);
    // the hips: how much taller hers are than the clip's (both above their own model's origin)
    this.hipsSrc = byName.get('Hips') ?? -1; this.hipsDst = this.dst.findIndex((d) => d.name === 'Hips');
    if (this.hipsDst >= 0) { const hb = this.dst[this.hipsDst]!.bone; root.worldToLocal(hb.getWorldPosition(this.dstHipsRest)); }
    const srcH = this.hipsSrc >= 0 ? skel.bones[this.hipsSrc]!.restPos.y : 0; this.scale = srcH > 1e-6 && this.dstHipsRest.y > 1e-6 ? this.dstHipsRest.y / srcH : 1;
    if (this.hipsSrc >= 0) { this.hipsAt(0, this.start); this.hipsAt(this.duration, this.end); }
  }

  /** the clip's hips at time t, in its model space, scaled to her */
  private hipsAt(t: number, out: Vector3): Vector3 {
    const s = this.skel.bones[this.hipsSrc]!, tr = this.tracks.get(this.hipsSrc);
    if (!tr?.p) return out.copy(s.restPos).multiplyScalar(this.scale);
    const v = tr.p.evaluate(t) as unknown as number[];
    return out.set(v[0]!, v[1]!, v[2]!).applyMatrix4(this.skel.rootMatrix).multiplyScalar(this.scale);   // (the track is in the frame above the hips)
  }

  /**
   * Pose the clip at time `t` (s) into `out` (local rotations by bone name, hers) and the hips' model-space position (`hips`, in place: its travel taken out).
   * Returns false if the clip has nothing for her.
   */
  sample(t: number, out: Map<string, Quaternion>, hips: Vector3 | null, keepTravel = false): boolean {
    const S = this.skel.bones;
    for (let i = 0; i < S.length; i++) {
      const b = S[i]!, tr = this.tracks.get(i), local = tr?.q ? _q.fromArray(tr.q.evaluate(t) as unknown as number[]) : b.restLocal;
      this.srcWorld[i]!.copy(b.parent < 0 ? this.skel.rootWorld : this.srcWorld[b.parent]!).multiply(local);
    }
    let any = false;
    for (let i = 0; i < this.dst.length; i++) {
      const d = this.dst[i]!; if (d.src < 0) continue;
      // her new world rotation: the clip's change from its rest, put over her rest
      const sb = S[d.src]!; _w.copy(this.srcWorld[d.src]!).multiply(_qi.copy(sb.restWorld).invert()).multiply(d.restWorld);
      _p.copy(d.parent < 0 ? this.topParentWorld : (this.world(d.parent, out))); const q = out.get(d.name) ?? new Quaternion();
      q.copy(_p.invert()).multiply(_w); out.set(d.name, q); any = true;
    }
    if (hips && this.hipsSrc >= 0 && this.hipsDst >= 0) {
      this.hipsAt(t, hips); const rest = _v.copy(S[this.hipsSrc]!.restPos).multiplyScalar(this.scale);
      hips.sub(rest);                                                                            // the hips' movement from their rest
      if (!keepTravel) { hips.x = 0; hips.z = 0; }
      hips.add(this.dstHipsRest);
    }
    return any;
  }
  /** her model-space rotation of dst bone i as the clip poses it (parents first, so it is already in `out` or at its bind) */
  private world(i: number, out: Map<string, Quaternion>): Quaternion {
    const chain: number[] = []; let k = i; while (k >= 0) { chain.push(k); k = this.dst[k]!.parent; }
    const w = _w2.copy(this.topParentWorld); for (let j = chain.length - 1; j >= 0; j--) { const d = this.dst[chain[j]!]!; w.multiply(out.get(d.name) ?? d.bindLocal); }
    return w;
  }
  /** the hips' travel over the ground between t0 and t1 (model space, y left out), wrapping round the end of a looping clip */
  travel(t0: number, t1: number, wrapped: boolean, out: Vector3): Vector3 {
    if (this.hipsSrc < 0) return out.set(0, 0, 0);
    const a = this.hipsAt(t0, new Vector3()), b = this.hipsAt(t1, new Vector3());
    if (wrapped) out.copy(this.end).sub(a).add(b).sub(this.start); else out.copy(b).sub(a);
    out.y = 0; return out;
  }
  /** when the hips are highest (the top of a jump), and how far they have travelled forward by then (m, model +z), from the start */
  apex(): { t: number; z: number } {
    if (this.hipsSrc < 0) return { t: 0, z: 0 };
    let best = -Infinity, bt = 0; const v = new Vector3(); for (let i = 0; i <= 60; i++) { const t = (i / 60) * this.duration; this.hipsAt(t, v); if (v.y > best) { best = v.y; bt = t; } }
    return { t: bt, z: this.travel(0, bt, false, v).z };
  }
  /** the time at which the hips have travelled `z` forward (m, model +z) from the start, or 0 */
  timeAt(z: number): number {
    if (z <= 0 || this.hipsSrc < 0) return 0; const v = new Vector3();
    for (let i = 1; i <= 120; i++) { const t = (i / 120) * this.duration; if (this.travel(0, t, false, v).z >= z) return t; }
    return this.duration;
  }
  /** her hips bone's parent frame, from model space (to set the hips' local position) */
  get hipsParentFromModel(): Matrix4 { return this.topParentInv; }
}

const _q = new Quaternion(), _qi = new Quaternion(), _w = new Quaternion(), _w2 = new Quaternion(), _p = new Quaternion(), _v = new Vector3();

/** Which bones a clip may move. */
export type Mask = (bone: string) => number;
const ARM_R = /^Right(Shoulder|Arm|ForeArm|Hand)/, LEGS = /^(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End)/;
/** Masks: the whole body; everything but the torch arm; from the spine up; the hips and legs. */
export const MASKS = {
  full: (() => 1) as Mask,
  keepTorch: ((b: string) => (ARM_R.test(b) ? 0 : 1)) as Mask,
  upper: ((b: string) => (b === 'Hips' || LEGS.test(b) ? 0 : 1)) as Mask,
  upperKeepTorch: ((b: string) => (b === 'Hips' || LEGS.test(b) || ARM_R.test(b) ? 0 : 1)) as Mask,
  lower: ((b: string) => (b === 'Hips' || LEGS.test(b) ? 1 : 0)) as Mask,
};

export interface PlayOptions {
  /** seconds to blend in and out (default 0.25 / 0.3) */ fadeIn?: number; fadeOut?: number;
  /** repeat until stopped */ loop?: boolean;
  /** playback rate */ speed?: number;
  /** which bones (default: the whole body but the torch arm) */ mask?: Mask;
  /** the most it takes over (0..1) */ weight?: number;
  /** keep the hips' travel in the pose instead of handing it out as root motion */ keepTravel?: boolean;
  /** a clip that moves her (a vault, a stumble, a step back): while it is mostly in, it has the body (the keys do not move her; its travel does) */ drives?: boolean;
  /** start this far into the clip (s), e.g. so a jump's top lands over the fence */ from?: number;
  /** called once it has finished and faded out */ onEnd?: () => void;
}

interface Playing { clip: FittedClip; o: Required<Omit<PlayOptions, 'onEnd'>> & { onEnd?: () => void }; t: number; w: number; stopping: number; ended: boolean }

/** The clips playing on one body, blended over what the procedural animation has posed this frame (HumanAnimator calls `apply`). */
export class ClipLayer {
  private readonly playing: Playing[] = [];
  private readonly pose = new Map<string, Quaternion>(); private readonly hips = new Vector3(); private readonly motion = new Vector3(); private readonly step = new Vector3();
  constructor(private readonly rig: RigBones) {}

  /** fit a clip made on `skeleton` (readSkeleton of the scene it came in) to this body */
  fit(name: string, clip: AnimationClip, skeleton: ClipSkeleton): FittedClip { return new FittedClip(name, clip, skeleton, this.rig); }

  /** start a clip; any clip already playing fades out over this one's fade-in (a crossfade) */
  play(clip: FittedClip, opts: PlayOptions = {}): void {
    for (const p of this.playing) if (p.stopping < 0) p.stopping = opts.fadeIn ?? 0.25;
    this.playing.push({ clip, o: { fadeIn: 0.25, fadeOut: 0.3, loop: false, speed: 1, mask: MASKS.keepTorch, weight: 1, keepTravel: false, drives: false, from: 0, ...opts }, t: opts.from ?? 0, w: 0, stopping: -1, ended: false });
  }
  /** fade everything out */
  stop(fade = 0.3): void { for (const p of this.playing) if (p.stopping < 0) p.stopping = fade; }
  get active(): boolean { return this.playing.length > 0; }
  /** the strongest clip weight now (0 = all procedural) */
  get weight(): number { return this.playing.reduce((m, p) => Math.max(m, p.w), 0); }
  /** a clip that moves her is mostly in: the body goes where its travel takes it, not where the keys say */
  get driving(): boolean { return this.playing.some((p) => p.o.drives && p.w > 0.5 && p.stopping < 0); }
  /** the newest clip still playing (not fading out) and how far into it (s): for the sounds tied to a clip's moments (a jump's take-off and landing) */
  get current(): { name: string; t: number } | null { for (let i = this.playing.length - 1; i >= 0; i--) { const p = this.playing[i]!; if (p.stopping < 0) return { name: p.clip.name, t: p.t }; } return null; }
  /** the clips' travel over the ground since last asked (model space, metres): move the body by this */
  takeRootMotion(out: Vector3): Vector3 { out.copy(this.motion); this.motion.set(0, 0, 0); return out; }

  apply(dt: number): void {
    if (!this.playing.length) return;
    const rig = this.rig;
    for (let i = 0; i < this.playing.length; i++) {
      const p = this.playing[i]!, o = p.o, c = p.clip, prev = p.t;
      p.t += dt * o.speed; let wrapped = false;
      if (o.loop) { if (p.t >= c.duration) { p.t %= c.duration; wrapped = true; } } else if (p.t >= c.duration) { p.t = c.duration; if (p.stopping < 0) p.stopping = 0; }
      // the weight: in over fadeIn, out over fadeOut before the end (or over the stop's fade), smoothly
      let w = o.fadeIn > 0 ? Math.min(1, (prev + dt * o.speed - o.from) / o.fadeIn) : 1;
      if (!o.loop && o.fadeOut > 0) w = Math.min(w, Math.max(0, (c.duration - p.t) / o.fadeOut));
      if (p.stopping >= 0) { p.w = p.stopping <= 0 ? 0 : Math.max(0, p.w - dt / p.stopping); w = Math.min(w, p.w); if (p.w <= 0) p.ended = true; }
      p.w = w; const k = w * w * (3 - 2 * w) * o.weight;
      if (k > 0.0005) {
        this.pose.clear();
        if (c.sample(p.t, this.pose, this.hips, o.keepTravel)) {
          for (const [name, q] of this.pose) { const m = o.mask(name) * k; if (m <= 0) continue; const b = rig.bones.get(name); if (b) b.quaternion.slerp(q, m); }
          const hm = o.mask('Hips') * k;
          if (hm > 0) { const hb = rig.bones.get('Hips'); if (hb) { _v.copy(this.hips).applyMatrix4(c.hipsParentFromModel); hb.position.lerp(_v, hm); } }
          if (!o.keepTravel) this.motion.add(c.travel(prev, p.t, wrapped, this.step).multiplyScalar(k));   // (the body's travel, whichever bones the mask gives the clip)
        }
      }
      if (p.ended || (!o.loop && p.t >= c.duration && p.w <= 0)) { this.playing.splice(i, 1); i--; o.onEnd?.(); }
    }
    rig.update();
  }
}

/** Load a clip file (Mixamo FBX, or a GLB with animations) and read the skeleton it was made on. The FBX loader is only fetched when first needed. */
export async function loadClipFile(url: string): Promise<{ clip: AnimationClip; skeleton: ClipSkeleton }> {
  let scene: Object3D, clips: AnimationClip[];
  if (/\.fbx$/i.test(url)) { const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js'); const g = await new FBXLoader().loadAsync(url); scene = g; clips = g.animations; }
  else { const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'); const g = await new GLTFLoader().loadAsync(url); scene = g.scene; clips = g.animations; }
  const clip = clips[0]; if (!clip) throw new Error(`no animation in ${url}`);
  return { clip, skeleton: readSkeleton(scene) };
}
