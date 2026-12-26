import { CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Bone, type SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/**
 * Wraps the rigged first-person hands ("First Person hands rigged", David Fischer, CC BY 4.0) and poses the fingers procedurally around a barrel.
 * The model is two arms in one mesh: only the right arm up to the elbow is kept, and it is turned into the frame this class works in (fingers along +Y, palm faces -Z,
 * thumb on the -X side) from its rest pose, so another rigged hand only needs a new HandSpec. `mirror` flips it into a left hand (negative X scale, winding handled by three).
 */
export type FingerName = 'index' | 'middle' | 'ring' | 'pinky' | 'thumb';
const FINGER_NAMES: FingerName[] = ['index', 'middle', 'ring', 'pinky', 'thumb'];
/** Everything that is specific to one hand model: bone names (as three.js sanitises them), which skin to keep, whether to turn it into the canonical frame. */
export interface HandSpec {
  fingers: Record<FingerName, [string, string, string]>;
  /** last joint of each finger -> its end bone */ ends: Record<string, string>;
  /** first joint of index, middle, ring, pinky (the knuckle row) */ knuckles: string[];
  /** the bone the anchor leans back toward */ wrist: string;
  /** the bone that the forearm's skin follows (for the sleeve); optional */ forearm?: string;
  /** bones whose skin counts as palm */ palmGroups: string[];
  thumbTip: string;
  /** wrist-to-middle-fingertip length in source units (null = measure it) */ lengthUnits: number | null;
  /** turn the model so the fingers point +Y and the palm faces -Z (the frame this class works in), measured from the rest pose of a RIGHT hand */ canonicalise: boolean;
  /** skin triangles with a vertex whose dominant bone matches are dropped (the other arm, the upper arm) */ dropBones?: RegExp;
  /** override of the skin colour (null = the model's own) */ skinColor: [number, number, number] | null;
  /** palm vertices that must touch the barrel for the grip test (a coarser mesh has fewer) */ minPalmTouch: number;
}
/** "First Person hands rigged" (David Fischer, CC BY 4.0): a pair of bare arms; only the right arm up to the elbow is kept. */
export const HANDS_SPEC: HandSpec = {
  fingers: { index: ['f_index01R_027', 'f_index02R_028', 'f_index03R_029'], middle: ['f_middle01R_016', 'f_middle02R_017', 'f_middle03R_018'], ring: ['f_ring01R_020', 'f_ring02R_021', 'f_ring03R_022'], pinky: ['f_pinky01R_012', 'f_pinky02R_013', 'f_pinky03R_014'], thumb: ['thumb01R_023', 'thumb02R_024', 'thumb03R_025'] },
  ends: { f_index03R_029: 'f_index03R_end_057', f_middle03R_018: 'f_middle03R_end_054', f_ring03R_022: 'f_ring03R_end_055', f_pinky03R_014: 'f_pinky03R_end_053', thumb03R_025: 'thumb03R_end_056' },
  knuckles: ['f_index01R_027', 'f_middle01R_016', 'f_ring01R_020', 'f_pinky01R_012'], wrist: 'handR_010', forearm: 'forearmR_04', palmGroups: ['handR_010', 'palm_indexR_026', 'palm_middleR_015', 'palm_ringR_019', 'palm_pinkyR_011'], thumbTip: 'thumb03R_end_056',
  lengthUnits: null, canonicalise: true, dropBones: /(L(_end)?_\d+$|^upper_arm|^deltoid|^clavicle)/, skinColor: [0.31, 0.20, 0.145], minPalmTouch: 1,
};
export interface GripPose {
  /** radians of flexion for [base, middle, tip] joint; positive = curl toward the palm */
  curl: Record<FingerName, [number, number, number]>;
  /** side-to-side fan of each finger's base joint (radians, + spreads away from the middle finger) */
  spread?: Partial<Record<FingerName, number>>;
  /** extra twist of the thumb about its own long axis (radians) */
  thumbTwist?: number;
}

export class HandRig {
  /** 0 = anchor on the knuckle row, 1 = on the palm base joint */
  static ANCHOR_BACK = 0.12;
  readonly root = new Group();
  readonly scale: number;
  readonly spec: HandSpec;
  /** palm centre in hand-root units (pre-scale), measured from the rest pose */
  readonly palm = new Vector3();
  readonly skin: SkinnedMesh;
  private readonly bones = new Map<string, Bone>(); private readonly bind = new Map<string, Quaternion>();
  private sign = 1;
  /** skin vertex indices grouped by their dominant bone name */
  private readonly groups = new Map<string, number[]>();
  /** per phalanx: the vertices in its distal 60 % (the part that actually meets the barrel); the knuckle end sits on the palm already */
  private readonly distal = new Map<string, number[]>();
  private readonly qa = new Quaternion(); private readonly ax = new Vector3(1, 0, 0); private readonly az = new Vector3(0, 0, 1); private readonly ay = new Vector3(0, 1, 0);

  constructor(source: Object3D, readonly mirror: boolean, lengthM = 0.19, sharedMaterial?: MeshStandardMaterial, spec: HandSpec = HANDS_SPEC) {
    this.spec = spec; const FINGERS = spec.fingers;
    const model = cloneSkinned(source), wrap = new Group(); wrap.add(model); this.root.add(wrap);
    const skins: SkinnedMesh[] = [];
    model.traverse((o) => { const b = o as Bone; if (b.isBone) { this.bones.set(b.name, b); this.bind.set(b.name, b.quaternion.clone()); } const s = o as SkinnedMesh; if (s.isSkinnedMesh) skins.push(s); });
    if (!skins.length) throw new Error('hand model has no skinned mesh');
    // one arm only: drop the triangles that belong to the other arm / the upper arm (geometry is cloned, the source model stays whole)
    if (spec.dropBones) for (const s of skins) HandRig.trim(s, spec.dropBones);
    const skin = skins.reduce((a, b) => (b.geometry.getAttribute('position').count > a.geometry.getAttribute('position').count ? b : a));
    this.skin = skin;
    for (const s of skins) { s.frustumCulled = false; s.castShadow = false; s.receiveShadow = false; if (sharedMaterial) s.material = s === skin ? sharedMaterial : HandRig.lighter(sharedMaterial); }
    model.updateMatrixWorld(true);
    if (spec.canonicalise) {
      // measured from the rest pose of a right hand: fingers = wrist -> mean fingertip; thumb side = pinky -> index knuckle (across the hand); palm normal = thumb x fingers
      const w = this.bones.get(spec.wrist)!.getWorldPosition(new Vector3()), q = (n: string): Vector3 => this.bones.get(n)!.getWorldPosition(new Vector3());
      const tips = ['index', 'middle', 'ring', 'pinky'].map((f) => q(spec.ends[FINGERS[f as FingerName][2]]!)).reduce((a, b) => a.add(b), new Vector3()).multiplyScalar(0.25);
      const f = tips.sub(w).normalize(), t = q(spec.knuckles[0]!).sub(q(spec.knuckles[3]!)); t.addScaledVector(f, -t.dot(f)).normalize();
      const palm = new Vector3().crossVectors(t, f).normalize(), z = palm.clone().negate(), x = new Vector3().crossVectors(f, z).normalize();
      wrap.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, f, z).invert());
      this.root.updateMatrixWorld(true);
    }
    const lengthUnits = spec.lengthUnits ?? this.bones.get(spec.ends[FINGERS.middle[2]]!)!.getWorldPosition(new Vector3()).distanceTo(this.bones.get(spec.wrist)!.getWorldPosition(new Vector3()));
    this.scale = lengthM / lengthUnits;
    // anchor = just behind the knuckle row (mean of the four MCP joints): in a power grip the barrel crosses the base of the fingers, so
    // that line must sit on the barrel or the fingers cannot reach back around it
    const p = (n: string): Vector3 => this.bones.get(n)!.getWorldPosition(new Vector3());
    const knuckle = spec.knuckles.map(p).reduce((a, b) => a.add(b), new Vector3()).multiplyScalar(0.25);
    this.palm.copy(knuckle).lerp(p(spec.wrist), HandRig.ANCHOR_BACK);
    // which rotation sign curls a finger toward the palm (-Z)? measure it instead of assuming
    const tipBone = this.bones.get(FINGERS.index[2])!; const bone = this.bones.get(FINGERS.index[0])!; const q0 = bone.quaternion.clone();
    const z0 = tipBone.getWorldPosition(new Vector3()).z; bone.quaternion.copy(q0).multiply(this.qa.setFromAxisAngle(this.ax, 0.4)); model.updateMatrixWorld(true);
    const z1 = tipBone.getWorldPosition(new Vector3()).z; bone.quaternion.copy(q0); this.sign = z1 < z0 ? 1 : -1;
    // group skin vertices by dominant bone (used by the contact fit)
    const geo = this.skin.geometry; const si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight'); const names = this.skin.skeleton.bones.map((b) => b.name);
    for (let i = 0; i < si.count; i++) { let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } } const n = names[best]!; let g = this.groups.get(n); if (!g) this.groups.set(n, g = []); g.push(i); }
    const END = spec.ends;
    const vtmp = new Vector3();
    for (const f of FINGER_NAMES) FINGERS[f].forEach((n, i) => {
      const next = i < 2 ? FINGERS[f][i + 1]! : END[n]!; const p0 = p(n), p1 = p(next), ax = p1.clone().sub(p0), l2 = ax.lengthSq(); const keep: number[] = [];
      for (const vi of this.groups.get(n) ?? []) { this.skin.getVertexPosition(vi, vtmp); vtmp.applyMatrix4(this.skin.matrixWorld); if (vtmp.sub(p0).dot(ax) / l2 >= 0.4) keep.push(vi); }
      this.distal.set(n, keep);
    });
    if (mirror) this.root.scale.x = -1;   // overwritten with the proper scale in place()
  }

  /** The pose `place` + `bendWrist` + the grip left, so that the forearm can be swung about the wrist each frame (setForearm) without the hand moving. */
  private base: { pos: Vector3; q: Quaternion; hand: Quaternion; k: Quaternion; ki: Quaternion; pivot: Vector3 } | null = null;
  private readonly rq = new Quaternion(); private readonly rv = new Vector3();
  /** Remember the current pose as the one setForearm works from (call once the hand is placed, bent and fitted). */
  captureBase(): void {
    const hand = this.bones.get(this.spec.wrist)!, parent = this.root.parent; this.root.updateMatrixWorld(true);
    const pw = parent ? parent.getWorldQuaternion(new Quaternion()) : new Quaternion();
    const k = pw.clone().invert().multiply(hand.parent!.getWorldQuaternion(new Quaternion()));
    const pivot = hand.getWorldPosition(new Vector3()); if (parent) parent.worldToLocal(pivot);
    this.base = { pos: this.root.position.clone(), q: this.root.quaternion.clone(), hand: hand.quaternion.clone(), k, ki: k.clone().invert(), pivot };
    this.handRel = parent ? new Matrix4().copy(parent.matrixWorld).invert().multiply(hand.matrixWorld) : hand.matrixWorld.clone();
    // the forearm's line in the parent's space, from the wrist toward the elbow (the middle of the forearm's skin), for aimForearm
    const fv = this.groups.get(this.spec.forearm ?? hand.parent!.name) ?? [], mid = new Vector3(), p = new Vector3();
    for (const i of fv) { this.skin.getVertexPosition(i, p); mid.add(p.applyMatrix4(this.skin.matrixWorld)); }
    if (fv.length) { mid.divideScalar(fv.length); if (parent) parent.worldToLocal(mid); this.forearmDir.copy(mid).sub(pivot).normalize(); }
  }
  /** Where the wrist joint is, in the world. */
  wristWorld(out: Vector3): Vector3 { return this.bones.get(this.spec.wrist)!.getWorldPosition(out); }
  /** the forearm's line as captured, in the parent's space (wrist -> elbow) */
  readonly forearmDir = new Vector3(0, 0, 1);
  private readonly fq = new Quaternion(); private readonly fv = new Vector3();
  /**
   * Point the forearm (wrist -> elbow) along `dir` (parent's space) about the wrist, the hand staying where it is: where a held thing is, the elbow and
   * shoulder decide where the forearm comes from. The wrist cannot take more than `limit` radians of the swing (about 50 degrees of bend in all), so
   * past that the arm only goes part of the way.
   */
  aimForearm(dir: Vector3, limit = 0.9): void {
    this.fv.copy(dir).normalize(); this.fq.setFromUnitVectors(this.forearmDir, this.fv);
    const w = Math.min(1, Math.max(-1, this.fq.w)), ang = 2 * Math.acos(Math.abs(w)); if (ang > limit) this.fq.slerp(this.rq.identity(), 1 - limit / ang);
    this.setForearm(this.fq);
  }
  /**
   * Swing the forearm by `r` (a rotation in the parent's space) about the wrist while the hand, and so the grip and the torch, stay where they are: the wrist takes up
   * the difference. Identity puts the arm back as captured. The hand's local rotation becomes k^-1 r^-1 k times its captured one, k being the hand parent's rotation.
   */
  setForearm(r: Quaternion): void {
    const b = this.base; if (!b) return; const hand = this.bones.get(this.spec.wrist)!;
    this.root.position.copy(this.rv.copy(b.pos).sub(b.pivot).applyQuaternion(r).add(b.pivot)); this.root.quaternion.copy(r).multiply(b.q);
    if (!this.mirror) { hand.quaternion.copy(b.ki).multiply(this.rq.copy(r).invert()).multiply(b.k).multiply(b.hand); return; }
    // a mirrored hand (negative scale on its root): quaternions cannot carry the reflection through, so the hand's local transform is solved with matrices,
    // keeping its captured place in the parent's space
    const parent = this.root.parent; if (!parent || !this.handRel) return;
    this.root.updateMatrixWorld(true);
    const want = this.m1.multiplyMatrices(parent.matrixWorld, this.handRel), local = this.m2.copy(hand.parent!.matrixWorld).invert().multiply(want);
    local.decompose(this.dp, hand.quaternion, this.ds); hand.updateMatrixWorld(true);
  }
  private handRel: Matrix4 | null = null; private readonly m1 = new Matrix4(); private readonly m2 = new Matrix4(); private readonly dp = new Vector3(); private readonly ds = new Vector3();

  private sleeveMeshes: Mesh[] = [];
  /**
   * Dress the forearm: a sleeve from a little above the wrist to past the elbow, fitted to this arm's own skin (a few millimetres off it), and optionally a shirt cuff
   * showing at its wrist end. `null` takes it off (bare arms, as in a T-shirt). The sleeve is a child of the hand's root, so it goes wherever the forearm goes.
   */
  dress(sleeve: MeshStandardMaterial | null, cuff: MeshStandardMaterial | null = null): void {
    for (const m of this.sleeveMeshes) { m.removeFromParent(); m.geometry.dispose(); } this.sleeveMeshes = [];
    if (!sleeve) return;
    const hand = this.bones.get(this.spec.wrist)!; this.root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(this.root.matrixWorld).invert(), W = hand.getWorldPosition(new Vector3()).applyMatrix4(inv);
    // the forearm bone starts at the wrist, so its line comes from its skin: the middle of the forearm's vertices lies halfway to the elbow
    const fv = this.groups.get(this.spec.forearm ?? hand.parent!.name) ?? [], mid = new Vector3(), p = new Vector3();
    for (const i of fv) { this.skin.getVertexPosition(i, p); mid.add(p.applyMatrix4(this.skin.matrixWorld).applyMatrix4(inv)); }
    if (!fv.length) return; mid.divideScalar(fv.length);
    const axis = mid.clone().sub(W), len = axis.length() * 2; if (len < 1e-6) return; axis.normalize();
    // the arm's own girth along its length, from the skin: the widest point within each band, measured square to the forearm's line
    const v = new Vector3(), girth = (a: number, b: number): number => { let r = 0; for (let i = 0, n = this.skin.geometry.getAttribute('position').count; i < n; i++) { this.skin.getVertexPosition(i, v); v.applyMatrix4(this.skin.matrixWorld).applyMatrix4(inv).sub(W); const t = v.dot(axis) / len; if (t >= a && t <= b) r = Math.max(r, v.addScaledVector(axis, -v.dot(axis)).length()); } return r; };
    const gap = 0.004 / this.scale, from = 0.05, to = 1.08, rNear = girth(from - 0.05, from + 0.08) + gap, rFar = Math.max(rNear, girth(0.7, 0.95) + gap * 1.5);
    const mk = (mat: MeshStandardMaterial, a: number, b: number, ra: number, rb: number): void => {
      const g = new CylinderGeometry(rb, ra, (b - a) * len, 28, 1, true); const m = new Mesh(g, mat);
      m.position.copy(W).addScaledVector(axis, ((a + b) / 2) * len); m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis);
      m.frustumCulled = false; m.castShadow = false; this.root.add(m); this.sleeveMeshes.push(m);
    };
    mk(sleeve, from, to, rNear * 1.05, rFar);
    if (cuff) mk(cuff, from - 0.045, from + 0.02, rNear * 0.96, rNear * 0.99);
  }

  /** Apply a grip. Each joint = bind rotation × flexion about the joint's own X axis. */
  pose(g: GripPose): void {
    FINGER_NAMES.forEach((f) => {
      const names = this.spec.fingers[f]; const c = g.curl[f]; const spread = g.spread?.[f] ?? 0;
      names.forEach((n, i) => {
        const b = this.bones.get(n)!; const bind = this.bind.get(n)!;
        if (f === 'thumb') b.quaternion.copy(bind).multiply(this.qa.setFromAxisAngle(this.thumbAxis === 'x' ? this.ax : this.thumbAxis === 'z' ? this.az : this.ay, this.thumbSign * c[i]!));
        else b.quaternion.copy(bind).multiply(this.qa.setFromAxisAngle(this.ax, this.sign * c[i]!));
        if (i === 0 && spread) b.quaternion.multiply(this.qa.setFromAxisAngle(this.az, (this.mirror ? -1 : 1) * spread));
        if (f === 'thumb' && i === 0 && g.thumbTwist) b.quaternion.multiply(this.qa.setFromAxisAngle(this.ay, g.thumbTwist));
      });
    });
  }

  /**
   * Place the hand in the parent's space. `fingers` = direction the open fingers point, `palmOut` = direction the palm's OUTER side
   * (back of the hand) faces, `at` = where the palm centre should be (metres, parent space).
   */
  place(fingers: Vector3, palmOut: Vector3, at: Vector3): void {
    const y = fingers.clone().normalize(); const z = palmOut.clone().normalize(); const x = new Vector3().crossVectors(y, z).normalize(); z.crossVectors(x, y).normalize();
    // hand-local palm normal is -Z, so palmOut = +Z in hand space
    const m = new Matrix4().makeBasis(x, y, z); const s = this.scale;
    this.root.quaternion.setFromRotationMatrix(m);
    this.root.scale.set(this.mirror ? -s : s, s, s);
    const off = this.palm.clone().multiply(this.root.scale).applyQuaternion(this.root.quaternion);
    this.root.position.copy(at).sub(off);
  }

  /**
   * Bend the wrist without moving the hand: the forearm swings about the wrist joint and the hand keeps where it is (so the grip, which is fitted to the hand, stays put).
   * `ulnar` = degrees the hand is bent toward the little finger (the forearm then comes in from the thumb's side), `extension` = degrees bent back toward the back of the hand.
   * A torch in a hammer grip sits obliquely across the palm, so with a straight wrist it would point up out of the thumb side; people bend the wrist toward the little finger
   * (and a little back) to bring it level, which is why a real forearm never lines up with the torch. Call after `place` and before `fitGrip`.
   */
  bendWrist(ulnar: number, extension: number): void {
    if (!ulnar && !extension) return;
    const hand = this.bones.get(this.spec.wrist)!; this.root.updateMatrixWorld(true);
    const handWorld = hand.getWorldQuaternion(new Quaternion()), pivot = hand.getWorldPosition(new Vector3());
    const pivotLocal = this.root.parent ? this.root.parent.worldToLocal(pivot.clone()) : pivot.clone();
    // in the hand's own frame (fingers +Y, palm -Z, thumb -X; X flips with the mirror): elbow->wrist turns toward the thumb by `ulnar` and toward the palm by `extension`
    const m = this.mirror ? -1 : 1, D = Math.PI / 180;
    const local = new Quaternion().setFromAxisAngle(this.az, m * ulnar * D).multiply(new Quaternion().setFromAxisAngle(this.ax, -extension * D));
    const r = this.root.quaternion.clone().multiply(local).multiply(this.root.quaternion.clone().invert());
    this.root.position.sub(pivotLocal).applyQuaternion(r).add(pivotLocal); this.root.quaternion.premultiply(r); this.root.updateMatrixWorld(true);
    // put the hand back: its new local rotation undoes the swing of everything above it
    const parentWorld = hand.parent!.getWorldQuaternion(new Quaternion());
    hand.quaternion.copy(parentWorld.invert().multiply(handWorld)); this.bind.set(hand.name, hand.quaternion.clone()); this.update();
  }

  private readonly tmp = new Vector3();
  /** min radial distance (about the rig's Z axis) of the given skin vertices, only counting the barrel's length; Infinity if none in range */
  private minRadial(idx: number[], toRig: Matrix4, halfLen: number): number {
    let m = Infinity; const v = this.tmp;
    for (const i of idx) { this.skin.getVertexPosition(i, v); v.applyMatrix4(this.skin.matrixWorld).applyMatrix4(toRig); if (Math.abs(v.z) <= halfLen) m = Math.min(m, Math.hypot(v.x, v.y)); }
    return m;
  }
  private update(): void { this.root.updateMatrixWorld(true); this.skin.skeleton.update(); }

  /**
   * Contact fit around a cylinder of radius `r` along the rig's Z axis (rig space = `toRig` applied to world):
   *  1. slide the palm along `radial` until the palm skin just touches the barrel;
   *  2. curl every finger joint, base to tip, until THAT phalanx's skin touches (so the grip adapts to any hand placement / torch size).
   * Returns the poses found (so they can be inspected / cached).
   */
  fitGrip(toRig: Matrix4, radial: Vector3, r: number, o: { clearance?: number; halfLen?: number; maxCurl?: number; step?: number; squeeze?: number } = {}): GripPose {
    const clear = o.clearance ?? 0.0006, halfLen = o.halfLen ?? 0.1, maxC = o.maxCurl ?? 1.75, step = o.step ?? 0.03, squeeze = o.squeeze ?? 0.06;
    this.update();
    // 1. palm depth (palm-dominated vertices = wrist + palm bones)
    const palmIdx = this.spec.palmGroups.flatMap((n) => this.groups.get(n) ?? []);
    for (let it = 0; it < 4; it++) { this.update(); const mr = this.minRadial(palmIdx, toRig, halfLen); if (!Number.isFinite(mr)) break; const d = r + clear - mr; this.root.position.addScaledVector(radial, d); this.root.updateMatrixWorld(true); if (Math.abs(d) < 2e-5) break; }
    // 2. finger contact: all joints curl together; a phalanx that touches the barrel stops itself AND every joint upstream of it
    //    (curling them further would push it in), while the joints beyond it keep wrapping until they touch too.
    const curl = { index: [0, 0, 0], middle: [0, 0, 0], ring: [0, 0, 0], pinky: [0, 0, 0], thumb: [0, 0, 0] } as Record<FingerName, [number, number, number]>;
    for (const f of FINGER_NAMES) {
      const names = this.spec.fingers[f]; const ang = [0, 0, 0]; const blocked = [false, false, false];
      let axis = this.ax, sgn = this.sign;
      if (f === 'thumb') {
        // pick the bend axis/sign that brings the thumb tip closest to the barrel axis for a trial flexion of 0.5 rad on all joints
        let best = Infinity; const tip = this.bones.get(this.spec.thumbTip)!; const tv = new Vector3();
        for (const [ax, name] of [[this.ax, 'x'], [this.az, 'z'], [this.ay, 'y']] as const) for (const sg of [1, -1]) {
          names.forEach((n, i) => this.bones.get(n)!.quaternion.copy(this.bind.get(n)!).multiply(this.qa.setFromAxisAngle(ax, sg * 0.5 * (i === 0 ? 0.6 : 1)))); this.update();
          tip.getWorldPosition(tv).applyMatrix4(toRig); const d = Math.hypot(tv.x, tv.y) + 0.0 * Math.abs(tv.z); if (d < best) { best = d; axis = ax; sgn = sg; this.thumbAxis = name as 'x' | 'z'; this.thumbSign = sg; }
        }
      }
      const apply = (): void => { names.forEach((n, i) => this.bones.get(n)!.quaternion.copy(this.bind.get(n)!).multiply(this.qa.setFromAxisAngle(axis, sgn * ang[i]!))); this.update(); };
      apply();
      for (let it = 0; it < Math.ceil(maxC / step) && blocked.some((x) => !x); it++) {
        const moved: number[] = []; for (let i = 0; i < 3; i++) if (!blocked[i]) { ang[i]! += step; moved.push(i); if (ang[i]! >= maxC) blocked[i] = true; }
        apply();
        let hit = -1; for (let i = 2; i >= 0; i--) { if (!blocked[i] && this.minRadial(this.distal.get(names[i]!) ?? [], toRig, halfLen) <= r + clear) { hit = i; break; } }
        if (hit >= 0) { for (let i = 0; i <= hit; i++) { if (moved.includes(i) && !blocked[i]) ang[i]! -= step * 0.5; blocked[i] = true; } apply(); }
      }
      // 3. relief: the contact test above looks only at the outer part of each phalanx, so the base of a finger/thumb can still sink in.
      //    Back the whole digit off until none of its skin is more than ~1 mm inside the barrel.
      const all = names.flatMap((n) => this.groups.get(n) ?? []);
      for (let it = 0; it < 60 && this.minRadial(all, toRig, halfLen) < r - 0.001 && ang.some((x) => x > 0); it++) { for (let i = 0; i < 3; i++) ang[i] = Math.max(0, ang[i]! - step * 0.35); apply(); }
      for (let i = 0; i < 3; i++) curl[f][i] = ang[i]! + (i === 2 ? squeeze : 0);
    }
    return { curl };
  }
  /**
   * Close the four fingers round the barrel as a fist does, for a power grip: each finger is searched over its knuckle and middle-joint flexion
   * (the tip joint follows the middle one at 0.6, the ratio measured on real fingers, Rijpkema & Girard 1991) for the pose that carries its tip
   * furthest round the barrel without any of its skin sinking more than 1.5 mm into it, then pressed onto the surface.
   * The contact fit (fitGrip) stops a finger as soon as any part touches, which on an oblique grip leaves the index straight; this one lets a finger
   * that grazes the barrel keep wrapping, so the fingers meet the thumb's side and close the cylinder.
   */
  wrapFist(toRig: Matrix4, r: number, grip: GripPose, o: { halfLen?: number; maxBase?: number; maxMid?: number; step?: number; ratio?: number; press?: number } = {}): GripPose {
    const halfLen = o.halfLen ?? 0.1, maxA = o.maxBase ?? 1.6, maxB = o.maxMid ?? 1.75, st = o.step ?? 0.05, tol = 0.0015;
    const tv = new Vector3();
    for (const f of ['index', 'middle', 'ring', 'pinky'] as FingerName[]) {
      const names = this.spec.fingers[f]; const tipName = this.spec.ends[names[2]!]!; const tip = this.bones.get(tipName)!; const all = names.flatMap((n) => this.groups.get(n) ?? []);
      const spread = grip.spread?.[f] ?? 0;
      const set = (a: number, b: number): void => { const ang = [a, b, b * 0.6]; names.forEach((n, i) => { const q = this.bones.get(n)!.quaternion.copy(this.bind.get(n)!).multiply(this.qa.setFromAxisAngle(this.ax, this.sign * ang[i]!)); if (i === 0 && spread) q.multiply(this.qa.setFromAxisAngle(this.az, (this.mirror ? -1 : 1) * spread)); }); this.update(); };
      const theta = (): number => { tip.getWorldPosition(tv).applyMatrix4(toRig); return Math.atan2(tv.y, tv.x); };
      set(0, 0); const t0 = theta(); set(0.3, 0.3); const dirn = Math.sign(Math.atan2(Math.sin(theta() - t0), Math.cos(theta() - t0))) || 1;
      let best = -Infinity, ba = grip.curl[f][0], bb = grip.curl[f][1];
      const tryAt = (a: number, b: number): void => {
        if (a < 0 || b < 0 || a > maxA + 1e-6 || b > maxB + 1e-6) return;
        set(a, b); if (this.minRadial(all, toRig, halfLen) < r - tol) return;
        let tr = (theta() - t0) * dirn; tr = ((tr % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (tr > 4.2) tr -= 2 * Math.PI;   // travel round the barrel, unwrapped (a finger can't go further than about 240 degrees)
        const gap = Math.max(0, this.minRadial(this.distal.get(names[2]!) ?? [], toRig, halfLen) - r);
        const score = tr - gap * (o.press ?? 400) - (o.ratio ?? 0.5) * Math.abs(b - 1.15 * a);   // further round, pad on the surface, joints in a natural ratio
        if (score > best) { best = score; ba = a; bb = b; }
      };
      // coarse, then fine round the best (a few hundred poses per finger: it runs once, when the hand is built)
      for (let a = 0; a <= maxA + 1e-6; a += st * 2) for (let b = 0; b <= maxB + 1e-6; b += st * 2) tryAt(a, b);
      const ca = ba, cb = bb; for (let da = -2; da <= 2; da++) for (let db = -2; db <= 2; db++) tryAt(ca + da * st, cb + db * st);
      grip.curl[f] = [ba, bb, bb * 0.6];
    }
    return grip;
  }
  thumbAxis: 'x' | 'z' | 'y' = 'x'; thumbSign = 1;
  /** filled in by ViewModel after fitting (for tools/tests) */
  stats: ReturnType<HandRig['contactStats']> | null = null;

  /** How well the current pose hugs a barrel of radius r about the rig's Z axis: vertices touching (within [-1.5 mm, +3 mm] of the surface), penetrating (> 1.5 mm inside) and the thumb's share of touches. */
  contactStats(toRig: Matrix4, r: number, halfLen = 0.095): { touch: number; pen: number; thumbTouch: number; fingerTouch: number; palmTouch: number; penThumb: number; penFinger: number; penPalm: number } {
    this.update(); const out = { touch: 0, pen: 0, thumbTouch: 0, fingerTouch: 0, palmTouch: 0, penThumb: 0, penFinger: 0, penPalm: 0 }; const v = this.tmp;
    const tag = new Map<number, 'thumb' | 'finger' | 'palm'>();
    for (const f of FINGER_NAMES) for (const n of this.spec.fingers[f]) for (const i of this.groups.get(n) ?? []) tag.set(i, f === 'thumb' ? 'thumb' : 'finger');
    for (const n of this.spec.palmGroups) for (const i of this.groups.get(n) ?? []) tag.set(i, 'palm');
    const n = this.skin.geometry.getAttribute('position').count;
    for (let i = 0; i < n; i++) {
      this.skin.getVertexPosition(i, v); v.applyMatrix4(this.skin.matrixWorld).applyMatrix4(toRig); if (Math.abs(v.z) > halfLen) continue;
      const d = Math.hypot(v.x, v.y) - r;
      if (d < -0.0015) { out.pen++; const t = tag.get(i); if (t === 'thumb') out.penThumb++; else if (t === 'finger') out.penFinger++; else out.penPalm++; } else if (d <= 0.003) { out.touch++; const t = tag.get(i); if (t === 'thumb') out.thumbTouch++; else if (t === 'finger') out.fingerTouch++; else out.palmTouch++; }
    }
    return out;
  }

  /** Strength of the warm silhouette backscatter below (1 = as authored). It is an emissive stand-in for light passing through the skin, so with no light on the hand it must fade (ViewModel.setEnvironmentLevel). */
  static readonly rimLevel = { value: 1 };
  /** Warm backscatter on silhouettes: cheap stand-in for subsurface scattering (the model author recommends an SSS look). */
  static skinMaterial(mat: MeshStandardMaterial): MeshStandardMaterial {
    const m = mat.clone(); m.roughness = 1.0; m.metalness = 0; m.envMapIntensity = 0.7;
    m.onBeforeCompile = (sh) => {
      sh.uniforms['uVmRimLevel'] = HandRig.rimLevel; sh.fragmentShader = 'uniform float uVmRimLevel;\n' + sh.fragmentShader;
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float vmRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.5);
        totalEmissiveRadiance += vec3(0.62, 0.17, 0.09) * vmRim * 0.42 * uVmRimLevel * diffuseColor.rgb;`);
    };
    return m;
  }
  /** Clone the mesh's geometry without the triangles that touch a vertex whose dominant bone matches `drop`. */
  private static trim(s: SkinnedMesh, drop: RegExp): void {
    const g = s.geometry.clone(), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), names = s.skeleton.bones.map((b) => b.name), idx = g.index; if (!idx) { s.geometry = g; return; }
    const gone = new Uint8Array(si.count);
    for (let i = 0; i < si.count; i++) { let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } } gone[i] = drop.test(names[best]!) ? 1 : 0; }
    const keep: number[] = []; for (let t = 0; t < idx.count; t += 3) { const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2); if (!gone[a] && !gone[b] && !gone[c]) keep.push(a, b, c); }
    g.setIndex(keep); s.geometry = g;
  }
  /** Same skin a touch lighter (fingernails). */
  private static lighter(m: MeshStandardMaterial): MeshStandardMaterial { const c = m.clone(); c.color.multiplyScalar(1.12); return c; }
  /** Material of the biggest skinned mesh (the skin; a small second mesh may be the fingernails). */
  static skinSourceMaterial(o: Object3D): MeshStandardMaterial | undefined { let best: SkinnedMesh | null = null; o.traverse((c) => { const s = c as SkinnedMesh; if (s.isSkinnedMesh && (!best || s.geometry.getAttribute('position').count > best.geometry.getAttribute('position').count)) best = s; }); return (best as SkinnedMesh | null)?.material as MeshStandardMaterial | undefined; }
  static meshOf(o: Object3D): Mesh | null { let r: Mesh | null = null; o.traverse((c) => { if ((c as Mesh).isMesh && !r) r = c as Mesh; }); return r; }
}
