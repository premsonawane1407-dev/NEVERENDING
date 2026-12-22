/**
 * Pose-space correctives: the fix for what plain linear blend skinning does to a body at a bent joint (a collapsed, pinched elbow; a knee that loses its
 * volume; a hip crease that folds into the pelvis; a waist that thins out when she bends).
 *
 * At load, for a set of sample poses (arm lowered, elbow bent, hip flexed, spine bent ...), the mesh is skinned twice on the CPU: with linear blend skinning
 * (what the GPU does) and with dual-quaternion skinning (which keeps volume at the joint). The difference, moved back into bind space, becomes one morph
 * target per sample. At runtime each target's influence is a Gaussian of how close the joints' current rotations are to that sample's, so a half-bent elbow
 * gets half a corrective and a pose in between two samples gets a blend. Nothing is authored by hand and nothing is stored: it comes from the skin weights.
 *
 * Honest limits: dual-quaternion skinning has its own bulge at large twists, so only a fraction (`gain`) of the difference is applied; the correctives
 * are separable per joint group (arms, legs, spine, neck), so two groups bending at once are not corrected jointly; shading normals are not corrected.
 */
import { Float32BufferAttribute, Matrix4, Quaternion, type SkinnedMesh } from 'three';
import type { RigBones } from '../animation/RigBones';

export interface PoseSample {
  name: string;
  /** joints that move together: weights are normalised inside a group so overlapping samples never add up past one */
  group: string;
  /** rotations (degrees, the RigBones.add convention) applied in order to the bind pose */
  bones: Array<[string, number, number, number]>;
  /** how much of (dual quaternion - linear blend) to apply, 0..1 */
  gain?: number;
  /** degrees of joint-rotation distance at which the sample's weight has fallen to 61 % */
  sigma?: number;
}

/** Rotation of a bone away from its bind pose as a rotation vector (axis * angle), degrees. */
export function rotationVector(rig: RigBones, name: string, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const b = rig.bones.get(name), bq = rig.bindQuat.get(name); if (!b || !bq) { out[0] = out[1] = out[2] = 0; return out; }
  const q = _q.copy(b.quaternion).multiply(_bi.copy(bq).invert()); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const s = Math.hypot(q.x, q.y, q.z), ang = 2 * Math.atan2(s, q.w) * 180 / Math.PI, k = s > 1e-7 ? ang / s : 2 * 180 / Math.PI;
  out[0] = q.x * k; out[1] = q.y * k; out[2] = q.z * k; return out;
}
const _q = new Quaternion(), _bi = new Quaternion(), _m = new Matrix4();

/** The sample poses for a character. `armBind` is how far each upper arm already droops below horizontal in the mesh's bind pose (degrees). */
export function defaultSamples(armBind: { Left: number; Right: number }, opts: { arms?: boolean } = {}): PoseSample[] {
  const L: PoseSample[] = []; const arms = opts.arms ?? true;
  for (const [S, sg] of [['Left', 1], ['Right', -1]] as const) {
    const A = `${S}Arm`, F = `${S}ForeArm`, bind = armBind[S], up = (d: number): [string, number, number, number] => [A, 0, 0, sg * (bind + d)];   // lift the arm d degrees above horizontal first
    if (arms) {
      const g = `arm${S}`;
      L.push({ name: `${g}-down80`, group: g, bones: [[A, 0, 0, -sg * (80 - bind)]], sigma: 30 });
      L.push({ name: `${g}-down65`, group: g, bones: [[A, 0, 0, -sg * (65 - bind)]], sigma: 30 });
      L.push({ name: `${g}-forward90`, group: g, bones: [up(0), [A, 0, -sg * 90, 0]], sigma: 32 });
      L.push({ name: `${g}-up100`, group: g, bones: [up(100)], sigma: 32 });
      L.push({ name: `${g}-back50`, group: g, bones: [up(0), [A, 0, sg * 50, 0]], sigma: 32 });
      L.push({ name: `${g}-down75-elbow100`, group: g, bones: [[A, 0, 0, -sg * (75 - bind)], [F, 0, -sg * 100, 0]], sigma: 38 });
      L.push({ name: `${g}-forward90-elbow90`, group: g, bones: [up(0), [A, 0, -sg * 90, 0], [F, 0, -sg * 90, 0]], sigma: 38 });
      L.push({ name: `${g}-across115-elbow120`, group: g, bones: [up(0), [A, 0, -sg * 115, 0], [F, 0, -sg * 120, 0]], sigma: 38 });
      L.push({ name: `${g}-elbow110`, group: g, bones: [[F, 0, -sg * 110, 0]], sigma: 38 });
    }
    const g = `leg${S}`, U = `${S}UpLeg`, K = `${S}Leg`;
    L.push({ name: `${g}-hip70`, group: g, bones: [[U, -70, 0, 0]], sigma: 32 });
    L.push({ name: `${g}-hip80-knee100`, group: g, bones: [[U, -80, 0, 0], [K, 100, 0, 0]], sigma: 36 });
    L.push({ name: `${g}-knee100`, group: g, bones: [[K, 100, 0, 0]], sigma: 34 });
    L.push({ name: `${g}-back25`, group: g, bones: [[U, 25, 0, 0]], sigma: 26 });
    L.push({ name: `${g}-abduct35`, group: g, bones: [[U, 0, 0, sg * 35]], sigma: 28 });
  }
  const spine = (x: number, y: number, z: number): Array<[string, number, number, number]> => [['Spine', x * 0.36, y * 0.36, z * 0.36], ['Spine1', x * 0.34, y * 0.34, z * 0.34], ['Spine2', x * 0.30, y * 0.30, z * 0.30]];
  L.push({ name: 'spine-forward35', group: 'spine', bones: spine(35, 0, 0), sigma: 20 }, { name: 'spine-back25', group: 'spine', bones: spine(-25, 0, 0), sigma: 18 },
    { name: 'spine-twistL35', group: 'spine', bones: spine(0, 35, 0), sigma: 20 }, { name: 'spine-twistR35', group: 'spine', bones: spine(0, -35, 0), sigma: 20 },
    { name: 'spine-sideL25', group: 'spine', bones: spine(0, 0, 25), sigma: 18 }, { name: 'spine-sideR25', group: 'spine', bones: spine(0, 0, -25), sigma: 18 });
  L.push({ name: 'neck-yawL45', group: 'neck', bones: [['Neck', 0, 20, 0], ['Head', 0, 25, 0]], sigma: 22 }, { name: 'neck-yawR45', group: 'neck', bones: [['Neck', 0, -20, 0], ['Head', 0, -25, 0]], sigma: 22 },
    { name: 'neck-down30', group: 'neck', bones: [['Neck', 12, 0, 0], ['Head', 18, 0, 0]], sigma: 18 }, { name: 'neck-up25', group: 'neck', bones: [['Neck', -10, 0, 0], ['Head', -15, 0, 0]], sigma: 18 },
    { name: 'neck-tiltL20', group: 'neck', bones: [['Neck', 0, 0, 8], ['Head', 0, 0, 12]], sigma: 14 }, { name: 'neck-tiltR20', group: 'neck', bones: [['Neck', 0, 0, -8], ['Head', 0, 0, -12]], sigma: 14 });
  return L;
}

// ---- CPU skinning, both ways -----------------------------------------------------------------------------------------------------------------------------
type Q4 = [number, number, number, number];   // x y z w
const qmul = (a: Q4, b: Q4, o: Q4): Q4 => { o[0] = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1]; o[1] = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0]; o[2] = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3]; o[3] = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]; return o; };

interface BoneXf { r: Float64Array; t: Float64Array; qr: Q4; qd: Q4 }

/** Bone transforms in the mesh's object space for the rig's current pose: M = bindInverse * boneMatrix * bind, split into rotation, translation and a dual quaternion. */
function boneTransforms(mesh: SkinnedMesh, rig: RigBones): BoneXf[] {
  rig.update(); mesh.skeleton.update(); const bm = mesh.skeleton.boneMatrices!, nb = mesh.skeleton.bones.length, out: BoneXf[] = [];
  for (let i = 0; i < nb; i++) {
    _m.fromArray(bm, i * 16); _m.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix); const e = _m.elements;
    const r = Float64Array.from([e[0]!, e[4]!, e[8]!, e[1]!, e[5]!, e[9]!, e[2]!, e[6]!, e[10]!]), t = Float64Array.from([e[12]!, e[13]!, e[14]!]);
    const q = new Quaternion().setFromRotationMatrix(_m); const qr: Q4 = [q.x, q.y, q.z, q.w], qd = qmul([t[0]! * 0.5, t[1]! * 0.5, t[2]! * 0.5, 0], qr, [0, 0, 0, 0]);
    out.push({ r, t, qr, qd });
  }
  return out;
}

/** Inverse of a row-major 3x3, or null if it is (nearly) singular. */
function inv3(a: Float64Array, o: Float64Array): boolean {
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = a as unknown as number[]; const c00 = m11! * m22! - m12! * m21!, c01 = m12! * m20! - m10! * m22!, c02 = m10! * m21! - m11! * m20!;
  const det = m00! * c00 + m01! * c01 + m02! * c02; if (Math.abs(det) < 1e-6) return false; const id = 1 / det;
  o[0] = c00 * id; o[1] = (m02! * m21! - m01! * m22!) * id; o[2] = (m01! * m12! - m02! * m11!) * id; o[3] = c01 * id; o[4] = (m00! * m22! - m02! * m20!) * id; o[5] = (m02! * m10! - m00! * m12!) * id; o[6] = c02 * id; o[7] = (m01! * m20! - m00! * m21!) * id; o[8] = (m00! * m11! - m01! * m10!) * id; return true;
}

/**
 * One morph target (bind-space deltas, relative) for every sample. Leaves the rig back in its bind pose.
 * Samples whose correction is below `minMove` metres everywhere are dropped (returned `samples` lists the survivors).
 */
export function bakeCorrectives(mesh: SkinnedMesh, rig: RigBones, samples: PoseSample[], minMove = 0.0004): { samples: PoseSample[]; deltas: Float32Array[] } {
  const geo = mesh.geometry, pos = geo.getAttribute('position'), si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight'), n = pos.count;
  const keep: PoseSample[] = [], deltas: Float32Array[] = [];
  const A = new Float64Array(9), Ai = new Float64Array(9), tmp: Q4 = [0, 0, 0, 0], conj: Q4 = [0, 0, 0, 0];
  for (const s of samples) {
    rig.reset(); for (const [b, x, y, z] of s.bones) rig.add(b, x, y, z); const xf = boneTransforms(mesh, rig), gain = s.gain ?? 0.65;
    const d = new Float32Array(n * 3); let maxMove = 0;
    for (let v = 0; v < n; v++) {
      const px = pos.getX(v), py = pos.getY(v), pz = pos.getZ(v); let lx = 0, ly = 0, lz = 0; A.fill(0); let qx = 0, qy = 0, qz = 0, qw = 0, dx = 0, dy = 0, dz = 0, dw = 0, first = -1, fw = -1, active = 0;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w <= 0) continue; const b = xf[si.getComponent(v, k)]!; active++;
        lx += w * (b.r[0]! * px + b.r[1]! * py + b.r[2]! * pz + b.t[0]!); ly += w * (b.r[3]! * px + b.r[4]! * py + b.r[5]! * pz + b.t[1]!); lz += w * (b.r[6]! * px + b.r[7]! * py + b.r[8]! * pz + b.t[2]!);
        for (let e = 0; e < 9; e++) A[e]! += w * b.r[e]!; if (w > fw) { fw = w; first = si.getComponent(v, k); } }
      if (active < 2) continue;   // rigid vertex: both skinnings agree
      const ref = xf[first]!.qr;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w <= 0) continue; const b = xf[si.getComponent(v, k)]!, sgn = (b.qr[0] * ref[0] + b.qr[1] * ref[1] + b.qr[2] * ref[2] + b.qr[3] * ref[3]) < 0 ? -w : w;
        qx += sgn * b.qr[0]; qy += sgn * b.qr[1]; qz += sgn * b.qr[2]; qw += sgn * b.qr[3]; dx += sgn * b.qd[0]; dy += sgn * b.qd[1]; dz += sgn * b.qd[2]; dw += sgn * b.qd[3]; }
      const nq = Math.hypot(qx, qy, qz, qw) || 1; qx /= nq; qy /= nq; qz /= nq; qw /= nq; dx /= nq; dy /= nq; dz /= nq; dw /= nq;
      // translation = 2 * dual * conj(real); rotate the point by the real part
      qmul([dx, dy, dz, dw], (conj[0] = -qx, conj[1] = -qy, conj[2] = -qz, conj[3] = qw, conj), tmp); const tx = 2 * tmp[0], ty = 2 * tmp[1], tz = 2 * tmp[2];
      const cx = qy * pz - qz * py, cy = qz * px - qx * pz, cz = qx * py - qy * px, c2x = qy * cz - qz * cy, c2y = qz * cx - qx * cz, c2z = qx * cy - qy * cx;   // v + 2w(q x v) + 2 q x (q x v)
      const ox = px + 2 * (qw * cx + c2x) + tx, oy = py + 2 * (qw * cy + c2y) + ty, oz = pz + 2 * (qw * cz + c2z) + tz;
      let ex = (ox - lx) * gain, ey = (oy - ly) * gain, ez = (oz - lz) * gain; if (!inv3(A, Ai)) continue;
      const bx = Ai[0]! * ex + Ai[1]! * ey + Ai[2]! * ez, by = Ai[3]! * ex + Ai[4]! * ey + Ai[5]! * ez, bz = Ai[6]! * ex + Ai[7]! * ey + Ai[8]! * ez; ex = bx; ey = by; ez = bz;
      const m = Math.hypot(ex, ey, ez), c = m > 0.05 ? 0.05 / m : 1; d[v * 3] = ex * c; d[v * 3 + 1] = ey * c; d[v * 3 + 2] = ez * c; maxMove = Math.max(maxMove, m * c);
    }
    if (maxMove >= minMove) { keep.push(s); deltas.push(d); }
  }
  rig.reset(); rig.update(); mesh.skeleton.update();
  return { samples: keep, deltas };
}

/** Inverse of a small dense matrix (Gauss-Jordan with partial pivoting). */
function invert(a: number[][]): number[][] {
  const n = a.length, m = a.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r; [m[c], m[p]] = [m[p]!, m[c]!]; const d = m[c]![c]! || 1e-12; for (let j = 0; j < 2 * n; j++) m[c]![j]! /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r]![c]!; if (f) for (let j = 0; j < 2 * n; j++) m[r]![j]! -= f * m[c]![j]!; } }
  return m.map((r) => r.slice(n));
}

interface Group { bones: string[]; /** sample poses as joint-rotation vectors, index 0 = the rest pose (all zero) */ x: number[][]; sigma: number; /** inverse of the kernel matrix between the poses */ ainv: number[][]; samples: number[] }

/**
 * Drives the morph influences of a mesh from the rig's current joint rotations: radial-basis interpolation in joint-rotation space, per joint group.
 * The rest pose is a sample too (with no correction), so the weights are exactly zero at rest and exactly one at each sample pose, and smooth in between.
 */
export class CorrectiveDriver {
  readonly samples: PoseSample[];
  private readonly groups: Group[] = [];
  private readonly cur: [number, number, number] = [0, 0, 0];
  strength = 1;
  constructor(readonly mesh: SkinnedMesh, readonly rig: RigBones, samples: PoseSample[], deltas: Float32Array[]) {
    this.samples = samples;
    mesh.geometry.morphAttributes.position = deltas.map((d) => new Float32BufferAttribute(d, 3)); mesh.geometry.morphTargetsRelative = true; mesh.updateMorphTargets();
    const byGroup = new Map<string, number[]>(); samples.forEach((s, k) => { const g = byGroup.get(s.group) ?? []; g.push(k); byGroup.set(s.group, g); });
    for (const idx of byGroup.values()) {
      const bones = [...new Set(idx.flatMap((k) => samples[k]!.bones.map((q) => q[0])))], x: number[][] = [new Array(bones.length * 3).fill(0)];
      for (const k of idx) { rig.reset(); for (const [b, ax, ay, az] of samples[k]!.bones) rig.add(b, ax, ay, az); const row: number[] = []; for (const b of bones) row.push(...rotationVector(rig, b, [0, 0, 0])); x.push(row); }
      const sigma = idx.reduce((s, k) => s + (samples[k]!.sigma ?? 30), 0) / idx.length, n = x.length, K = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Math.exp(-dist2(x[i]!, x[j]!) / (2 * sigma * sigma)) + (i === j ? 1e-3 : 0)));
      this.groups.push({ bones, x, sigma, ainv: invert(K), samples: idx });
    }
    rig.reset();
  }
  /** Call after the animation for this frame has set the bone rotations. */
  update(): void {
    const inf = this.mesh.morphTargetInfluences; if (!inf) return;
    for (const g of this.groups) {
      const cur: number[] = []; for (const b of g.bones) cur.push(...rotationVector(this.rig, b, this.cur));
      const phi = g.x.map((xj) => Math.exp(-dist2(cur, xj) / (2 * g.sigma * g.sigma)));
      g.samples.forEach((k, col) => { let w = 0; for (let j = 0; j < phi.length; j++) w += phi[j]! * g.ainv[j]![col + 1]!; inf[k] = Math.min(1.25, Math.max(0, w)) * this.strength; });
    }
  }
}
const dist2 = (a: number[], b: number[]): number => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i]! - b[i]!) ** 2; return s; };
