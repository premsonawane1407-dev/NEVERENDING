import { Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Bone, type SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/**
 * Wraps the licensed rigged hand ("Rigged hand - Game model", Lorenzo Drago) and poses its fingers procedurally around a barrel.
 * Source facts (measured, see tools/perf/dbg-hand.mjs): a RIGHT hand, 23 joints, fingers along +Y, palm faces -Z, thumb on the -X side,
 * about 310 source units wrist-to-fingertip. `mirror` flips it into a left hand (negative X scale, winding handled by three).
 */
const FINGERS = {
  index: ['Bone009_02', 'Bone010_03', 'Bone011_04'], middle: ['Bone012_05', 'Bone013_06', 'Bone014_07'],
  ring: ['Bone015_08', 'Bone016_09', 'Bone017_010'], pinky: ['Bone018_011', 'Bone019_012', 'Bone020_013'], thumb: ['Bone003_014', 'Bone004_015', 'Bone005_016'],
} as const;
export type FingerName = keyof typeof FINGERS;
export interface GripPose {
  /** radians of flexion for [base, middle, tip] joint; positive = curl toward the palm */
  curl: Record<FingerName, [number, number, number]>;
  /** side-to-side fan of each finger's base joint (radians, + spreads away from the middle finger) */
  spread?: Partial<Record<FingerName, number>>;
  /** extra twist of the thumb about its own long axis (radians) */
  thumbTwist?: number;
}
const LENGTH_UNITS = 310;

export class HandRig {
  /** 0 = anchor on the knuckle row, 1 = on the palm base joint */
  static ANCHOR_BACK = 0.12;
  readonly root = new Group();
  readonly scale: number;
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

  constructor(source: Object3D, readonly mirror: boolean, lengthM = 0.19, sharedMaterial?: MeshStandardMaterial) {
    const model = cloneSkinned(source);
    this.scale = lengthM / LENGTH_UNITS;
    this.root.add(model);
    let skin: SkinnedMesh | null = null;
    model.traverse((o) => { const b = o as Bone; if (b.isBone) { this.bones.set(b.name, b); this.bind.set(b.name, b.quaternion.clone()); } const s = o as SkinnedMesh; if (s.isSkinnedMesh) skin = s; });
    if (!skin) throw new Error('hand model has no skinned mesh');
    this.skin = skin;
    (skin as SkinnedMesh).frustumCulled = false; (skin as SkinnedMesh).castShadow = false; (skin as SkinnedMesh).receiveShadow = false;
    if (sharedMaterial) (skin as SkinnedMesh).material = sharedMaterial;
    model.updateMatrixWorld(true);
    // anchor = just behind the knuckle row (mean of the four MCP joints): in a power grip the barrel crosses the base of the fingers, so
    // that line must sit on the barrel or the fingers cannot reach back around it
    const p = (n: string): Vector3 => this.bones.get(n)!.getWorldPosition(new Vector3());
    const knuckle = ['Bone009_02', 'Bone012_05', 'Bone015_08', 'Bone018_011'].map(p).reduce((a, b) => a.add(b), new Vector3()).multiplyScalar(0.25);
    this.palm.copy(knuckle).lerp(p('Bone001_01'), HandRig.ANCHOR_BACK);
    // which rotation sign curls a finger toward the palm (-Z)? measure it instead of assuming
    const tipBone = this.bones.get('Bone011_04')!; const bone = this.bones.get('Bone009_02')!; const q0 = bone.quaternion.clone();
    const z0 = tipBone.getWorldPosition(new Vector3()).z; bone.quaternion.copy(q0).multiply(this.qa.setFromAxisAngle(this.ax, 0.4)); model.updateMatrixWorld(true);
    const z1 = tipBone.getWorldPosition(new Vector3()).z; bone.quaternion.copy(q0); this.sign = z1 < z0 ? 1 : -1;
    // group skin vertices by dominant bone (used by the contact fit)
    const geo = this.skin.geometry; const si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight'); const names = this.skin.skeleton.bones.map((b) => b.name);
    for (let i = 0; i < si.count; i++) { let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } } const n = names[best]!; let g = this.groups.get(n); if (!g) this.groups.set(n, g = []); g.push(i); }
    const END: Record<string, string> = { Bone011_04: 'Bone011_end_017', Bone014_07: 'Bone014_end_018', Bone017_010: 'Bone017_end_019', Bone020_013: 'Bone020_end_020', Bone005_016: 'Bone005_end_021' };
    const vtmp = new Vector3();
    for (const f of Object.keys(FINGERS) as FingerName[]) FINGERS[f].forEach((n, i) => {
      const next = i < 2 ? FINGERS[f][i + 1]! : END[n]!; const p0 = p(n), p1 = p(next), ax = p1.clone().sub(p0), l2 = ax.lengthSq(); const keep: number[] = [];
      for (const vi of this.groups.get(n) ?? []) { this.skin.getVertexPosition(vi, vtmp); vtmp.applyMatrix4(this.skin.matrixWorld); if (vtmp.sub(p0).dot(ax) / l2 >= 0.4) keep.push(vi); }
      this.distal.set(n, keep);
    });
    if (mirror) this.root.scale.x = -1;   // overwritten with the proper scale in place()
  }

  /** Apply a grip. Each joint = bind rotation × flexion about the joint's own X axis. */
  pose(g: GripPose): void {
    (Object.keys(FINGERS) as FingerName[]).forEach((f) => {
      const names = FINGERS[f]; const c = g.curl[f]; const spread = g.spread?.[f] ?? 0;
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
    const palmIdx = [...(this.groups.get('Bone_00') ?? []), ...(this.groups.get('Bone001_01') ?? [])];
    for (let it = 0; it < 4; it++) { this.update(); const mr = this.minRadial(palmIdx, toRig, halfLen); if (!Number.isFinite(mr)) break; const d = r + clear - mr; this.root.position.addScaledVector(radial, d); this.root.updateMatrixWorld(true); if (Math.abs(d) < 2e-5) break; }
    // 2. finger contact: all joints curl together; a phalanx that touches the barrel stops itself AND every joint upstream of it
    //    (curling them further would push it in), while the joints beyond it keep wrapping until they touch too.
    const curl = { index: [0, 0, 0], middle: [0, 0, 0], ring: [0, 0, 0], pinky: [0, 0, 0], thumb: [0, 0, 0] } as Record<FingerName, [number, number, number]>;
    for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb'] as FingerName[]) {
      const names = FINGERS[f]; const ang = [0, 0, 0]; const blocked = [false, false, false];
      let axis = this.ax, sgn = this.sign;
      if (f === 'thumb') {
        // pick the bend axis/sign that brings the thumb tip closest to the barrel axis for a trial flexion of 0.5 rad on all joints
        let best = Infinity; const tip = this.bones.get('Bone005_end_021')!; const tv = new Vector3();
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
  thumbAxis: 'x' | 'z' | 'y' = 'x'; thumbSign = 1;
  /** filled in by ViewModel after fitting (for tools/tests) */
  stats: ReturnType<HandRig['contactStats']> | null = null;

  /** How well the current pose hugs a barrel of radius r about the rig's Z axis: vertices touching (within [-1.5 mm, +3 mm] of the surface), penetrating (> 1.5 mm inside) and the thumb's share of touches. */
  contactStats(toRig: Matrix4, r: number, halfLen = 0.095): { touch: number; pen: number; thumbTouch: number; fingerTouch: number; palmTouch: number; penThumb: number; penFinger: number; penPalm: number } {
    this.update(); const out = { touch: 0, pen: 0, thumbTouch: 0, fingerTouch: 0, palmTouch: 0, penThumb: 0, penFinger: 0, penPalm: 0 }; const v = this.tmp;
    const tag = new Map<number, 'thumb' | 'finger' | 'palm'>();
    for (const f of Object.keys(FINGERS) as FingerName[]) for (const n of FINGERS[f]) for (const i of this.groups.get(n) ?? []) tag.set(i, f === 'thumb' ? 'thumb' : 'finger');
    for (const n of ['Bone_00', 'Bone001_01']) for (const i of this.groups.get(n) ?? []) tag.set(i, 'palm');
    const n = this.skin.geometry.getAttribute('position').count;
    for (let i = 0; i < n; i++) {
      this.skin.getVertexPosition(i, v); v.applyMatrix4(this.skin.matrixWorld).applyMatrix4(toRig); if (Math.abs(v.z) > halfLen) continue;
      const d = Math.hypot(v.x, v.y) - r;
      if (d < -0.0015) { out.pen++; const t = tag.get(i); if (t === 'thumb') out.penThumb++; else if (t === 'finger') out.penFinger++; else out.penPalm++; } else if (d <= 0.003) { out.touch++; const t = tag.get(i); if (t === 'thumb') out.thumbTouch++; else if (t === 'finger') out.fingerTouch++; else out.palmTouch++; }
    }
    return out;
  }

  /** Warm backscatter on silhouettes: cheap stand-in for subsurface scattering (the model author recommends an SSS look). */
  static skinMaterial(mat: MeshStandardMaterial): MeshStandardMaterial {
    const m = mat.clone(); m.roughness = 1.0; m.metalness = 0; m.envMapIntensity = 0.7;
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float vmRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.5);
        totalEmissiveRadiance += vec3(0.62, 0.17, 0.09) * vmRim * 0.42 * diffuseColor.rgb;`);
    };
    return m;
  }
  static meshOf(o: Object3D): Mesh | null { let r: Mesh | null = null; o.traverse((c) => { if ((c as Mesh).isMesh && !r) r = c as Mesh; }); return r; }
}
