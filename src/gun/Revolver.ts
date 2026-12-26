import { Box3, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Bone, type SkinnedMesh } from 'three';
import type { Chamber } from './cylinder';

/**
 * The revolver model (public/assets/models/revolver.glb: "Detective Special Revolver" by LonesomeDucky, CC0; tools/assets/revolver.py and
 * process-revolver.mjs) and its moving parts. The gun lies with its barrel along -Z, its top +Y and its right side +X, origin as exported.
 *  - hammer: turns back about the gun's X axis through its pin (cocked about 55 degrees, as a Colt's hammer swings);
 *  - trigger: turns back about X through its pin (about 22 degrees at the end of a double-action pull);
 *  - crane ("Hinge"): swings the cylinder out to the left about an axis along the barrel through the crane's pin, about 85 degrees open;
 *  - cylinder: turns about its own axis, clockwise seen from behind (a Colt), 60 degrees a chamber;
 *  - the six cartridges round_0 .. round_5 (children of the cylinder), each live, fired (shown by a dented, darkened primer) or empty (not drawn),
 *    and pushed back out of their chambers by the ejector rod.
 * Every turn is given about the gun's own axes and turned into each bone's frame from its rest pose, so the model's bone rolls do not matter.
 */
export const REVOLVER = { hammerCock: (55 * Math.PI) / 180, triggerPull: (22 * Math.PI) / 180, craneOpen: (85 * Math.PI) / 180, chamber: Math.PI / 3, ejectTravel: 0.03 };

interface Part { bone: Bone; rest: Quaternion; /** the gun's frame -> this bone's parent frame, at rest */ toParent: Quaternion }

export class Revolver {
  readonly root: Object3D;
  private readonly parts = new Map<string, Part>();
  readonly rounds: Mesh[] = [];
  private readonly roundRest: Vector3[] = [];
  private readonly firedMat: MeshStandardMaterial | null = null;
  private readonly liveMat: MeshStandardMaterial | null = null;
  /** in the gun's frame: the middle of the grip, its axis (up the grip, toward the frame), its half thickness front to back and side to side (m) */
  readonly grip = { centre: new Vector3(), axis: new Vector3(0, 1, 0), halfDepth: 0.015, halfWidth: 0.013, top: 0, bottom: 0 };
  /** in the gun's frame: the muzzle, the bore's direction, and the sight line (the top of the rear sight notch and the front sight's tip) */
  readonly muzzle = new Vector3(); /** the gap between the cylinder's front and the barrel, at the top chamber (gun frame) */ readonly gap = new Vector3(); readonly bore = new Vector3(0, 0, -1); readonly rearSight = new Vector3(); readonly frontSight = new Vector3();
  /** the trigger's face, where the index finger's pad rests (gun frame) */
  readonly triggerFace = new Vector3();
  private readonly qa = new Quaternion(); private readonly v = new Vector3();

  constructor(model: Object3D) {
    this.root = model;
    model.updateMatrixWorld(true);
    const rootInv = new Matrix4().copy(model.matrixWorld).invert(), rq = new Quaternion(), pq = new Quaternion();
    model.getWorldQuaternion(rq); rq.invert();
    model.traverse((o) => {
      const b = o as Bone;
      if (b.isBone && ['Hammer', 'Trigger', 'Hinge', 'Cylinder'].includes(b.name)) {
        b.parent!.getWorldQuaternion(pq); const toParent = pq.clone().premultiply(rq).invert();   // gun -> parent
        this.parts.set(b.name, { bone: b, rest: b.quaternion.clone(), toParent });
      }
      const m = o as Mesh;
      if (m.isMesh) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; const mat = m.material as MeshStandardMaterial; if (mat) mat.envMapIntensity = 1; }
    });
    for (let i = 0; i < 6; i++) { const r = model.getObjectByName(`round_${i}`) as Mesh | undefined; if (r) { this.rounds[i] = r; this.roundRest[i] = r.position.clone(); } }
    const r0 = this.rounds[0]; if (r0) { this.liveMat = r0.material as MeshStandardMaterial; this.firedMat = this.liveMat.clone(); this.firedMat.color.multiplyScalar(0.55); this.firedMat.roughness = Math.min(1, this.firedMat.roughness + 0.25); for (const r of this.rounds) if (r) r.material = this.liveMat; }
    this.measure(rootInv);
    if (r0) { const b = this.bb.setFromObject(r0); (this as { roundLength: number }).roundLength = Math.max(0.02, b.max.z - b.min.z); }
  }

  /** The grip, sights, muzzle and trigger from the skinned mesh itself (in the gun's frame). */
  private measure(rootInv: Matrix4): void {
    let skin: SkinnedMesh | null = null; this.root.traverse((o) => { const s = o as SkinnedMesh; if (s.isSkinnedMesh && !skin) skin = s; });
    if (!skin) return; const s = skin as SkinnedMesh; s.skeleton.update();
    const pts: Vector3[] = []; const pos = s.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) { const p = new Vector3(); s.getVertexPosition(i, p); p.applyMatrix4(s.matrixWorld).applyMatrix4(rootInv); pts.push(p); }
    const box = new Box3().setFromPoints(pts);
    const cyl = this.parts.get('Cylinder'); const axis = new Vector3(); if (cyl) { cyl.bone.getWorldPosition(axis).applyMatrix4(rootInv); }
    // the frame's underside behind the trigger guard down to the butt: the grip. It is the part of the gun behind the cylinder's back face and below the bore by more than the cylinder's radius
    const behind = axis.z + 0.04, below = axis.y - 0.028;
    const g = pts.filter((p) => p.z > behind && p.y < below);
    if (g.length > 20) {
      const gb = new Box3().setFromPoints(g); this.grip.top = gb.max.y; this.grip.bottom = gb.min.y;
      // the grip's axis: the line through the middle of its top slice and its bottom slice
      const slice = (y0: number, y1: number): Vector3 => { const sl = g.filter((p) => p.y >= y0 && p.y <= y1); const c = new Vector3(); for (const p of sl) c.add(p); return sl.length ? c.multiplyScalar(1 / sl.length) : c; };
      const h = gb.max.y - gb.min.y, top = slice(gb.max.y - h * 0.35, gb.max.y - h * 0.2), bot = slice(gb.min.y + h * 0.1, gb.min.y + h * 0.25);
      this.grip.axis.subVectors(top, bot).normalize(); this.grip.centre.addVectors(top, bot).multiplyScalar(0.5);
      const mid = g.filter((p) => Math.abs(p.y - this.grip.centre.y) < 0.008); if (mid.length) { const mb = new Box3().setFromPoints(mid); this.grip.halfDepth = (mb.max.z - mb.min.z) / 2; this.grip.halfWidth = (mb.max.x - mb.min.x) / 2; }
    }
    // the bore lines up with the chamber at the top, not with the cylinder's axis: as far above the axis as a chamber is from it (round_0's middle)
    let chamberR = 0.0125; const r0 = this.rounds[0]; if (r0) { const c = new Box3().setFromObject(r0).getCenter(new Vector3()).applyMatrix4(rootInv); chamberR = Math.hypot(c.x - axis.x, c.y - axis.y) || chamberR; }
    this.muzzle.set(axis.x, axis.y + chamberR, box.min.z);
    const front = r0 ? new Box3().setFromObject(r0).min.applyMatrix4(rootInv).z : axis.z - 0.02; this.gap.set(axis.x, axis.y + chamberR, front - 0.003);
    // the sights: the highest points of the frame over its front tenth (the front sight) and over the top strap behind the cylinder (the rear notch)
    const frontPts = pts.filter((p) => p.z < box.min.z + 0.02 && Math.abs(p.x) < 0.004), rear = pts.filter((p) => p.z > axis.z + 0.0 && p.z < axis.z + 0.03 && Math.abs(p.x) < 0.003);
    const top = (arr: Vector3[], fallback: Vector3): Vector3 => arr.reduce((b, p) => (p.y > b.y ? p : b), arr[0] ?? fallback).clone();
    this.frontSight.copy(top(frontPts, new Vector3(0, box.max.y, box.min.z))); this.rearSight.copy(top(rear, new Vector3(0, box.max.y, axis.z)));
    this.rearSight.x = this.frontSight.x = 0;
    const trig = this.parts.get('Trigger'); if (trig) { trig.bone.getWorldPosition(this.triggerFace).applyMatrix4(rootInv); this.triggerFace.y -= 0.015; this.triggerFace.z -= 0.004; }
  }

  /** the cartridge's length (m) and how far its middle sits in front of the cylinder's back face */
  readonly roundLength: number = 0.03;
  private readonly inv = new Matrix4(); private readonly bb = new Box3();
  /**
   * Where chamber `i`'s round is now (its middle, in the gun's frame), with the mechanism as last posed: it follows the cylinder's turn and the
   * crane's swing (for the reload's hands and the loose round, src/gun/reloadPose.ts).
   */
  chamberAt(i: number, out: Vector3): Vector3 {
    const r = this.rounds[i]; if (!r) return out.set(0, 0, 0);
    this.root.updateMatrixWorld(true); this.inv.copy(this.root.matrixWorld).invert();
    const g = r.geometry; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox!.getCenter(out).applyMatrix4(r.matrixWorld).applyMatrix4(this.inv);
  }
  /** The middle of the cylinder now (gun frame): the six chambers' average. */
  cylinderAt(out: Vector3): Vector3 { out.set(0, 0, 0); const v = new Vector3(); let n = 0; for (let i = 0; i < 6; i++) if (this.rounds[i]) { out.add(this.chamberAt(i, v)); n++; } return n ? out.multiplyScalar(1 / n) : out; }

  /** Turn one part about an axis of the gun's frame by `angle` from its rest pose. */
  private set(name: string, ax: number, ay: number, az: number, angle: number): void {
    const p = this.parts.get(name); if (!p) return;
    this.v.set(ax, ay, az).applyQuaternion(p.toParent);
    p.bone.quaternion.copy(this.qa.setFromAxisAngle(this.v, angle)).multiply(p.rest);
  }

  /**
   * Pose the mechanism. `hammer` 0 down .. 1 cocked; `trigger` 0 forward .. 1 at the end of its pull; `crane` 0 shut .. 1 swung out;
   * `turn` chambers turned from the modelled position (clockwise seen from behind; fractions while it turns); `eject` 0 .. 1 the ejector rod pushed home.
   */
  pose(hammer: number, trigger: number, crane: number, turn: number, eject: number, chambers: readonly Chamber[]): void {
    const R = REVOLVER;
    this.set('Hammer', 1, 0, 0, R.hammerCock * clamp01(hammer));
    this.set('Trigger', 1, 0, 0, -R.triggerPull * clamp01(trigger));
    this.set('Hinge', 0, 0, 1, R.craneOpen * clamp01(crane));
    this.set('Cylinder', 0, 0, 1, -R.chamber * turn);
    for (let i = 0; i < 6; i++) {
      const r = this.rounds[i]; if (!r) continue; const c = chambers[i] ?? 'empty';
      r.visible = c !== 'empty'; if (c === 'fired' && this.firedMat) r.material = this.firedMat; else if (this.liveMat) r.material = this.liveMat;
      // the ejector pushes every case back out of its chamber (along the cylinder's axis, backward: +Z of the gun)
      r.position.copy(this.roundRest[i]!); if (eject > 0) { const p = this.parts.get('Cylinder'); if (p) { this.v.set(0, 0, R.ejectTravel * clamp01(eject)).applyQuaternion(p.toParent).applyQuaternion(p.rest.clone().invert()); r.position.add(this.v); } }
    }
  }
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
