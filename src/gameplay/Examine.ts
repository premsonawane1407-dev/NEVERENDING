/**
 * Examining a thing in the hands (stage 2 of docs/EXPANSION/PLAN.md; rules in docs/EXPANSION/RE_REFERENCES.md, "Examining things"):
 * the object rises from where it lies into the view, in front of the camera, and the room stays where it is behind it: no menu screen,
 * the game keeps running and she can still hear you (Resident Evil 7 moved examining out of the menu into the player's view for exactly
 * this). The mouse turns it, W and S bring it closer or hold it further off, and turning it over shows what is on its back (RE7's item
 * examination: turning the object finds what is written or hidden on it). The torch keeps lighting it, so it catches the light as it turns.
 * Letting go puts it back exactly where it was found (Gone Home's "Put Back": "it just puts it back nicely instead of throwing it"),
 * or keeps it, for paper and small things.
 * Three.js only for poses; what happens to the story is the caller's (callbacks).
 */
import { MathUtils, Quaternion, Vector3, type Camera, type Object3D } from 'three';

export interface Examinable { id: string; root: Object3D; /** face size (m) */ w: number; h: number; /** has something on its back to find */ hasBack: boolean; takeable: boolean }
interface Rest { parent: Object3D; pos: Vector3; quat: Quaternion; scale: Vector3 }

/** Seconds to lift and to put back; how much of the view's height the object fills when first raised; zoom range. */
export const EXAMINE = { lift: 0.38, fill: 0.55, zoomMin: 0.55, zoomMax: 1.35, turn: 0.0045, backHold: 0.5, backDot: -0.72 } as const;

export class Examine {
  item: Examinable | null = null;
  /** 0 at rest .. 1 held up (eased); going back down when `leaving` */
  private t = 0; private leaving: 'take' | 'back' | null = null;
  private yaw = 0; private pitch = 0; private zoom = 1; private backFor = 0; private backSeen = false;
  private rest: Rest | null = null;
  private readonly from = new Vector3(); private readonly fromQ = new Quaternion();
  private readonly v = new Vector3(); private readonly q = new Quaternion(); private readonly q2 = new Quaternion(); private readonly fwd = new Vector3(); private readonly up = new Vector3(); private readonly right = new Vector3();
  /** the back has been looked at long enough */ onBack: ((id: string) => void) | null = null;
  /** it went back where it was, or into the pocket */ onDone: ((id: string, kept: boolean) => void) | null = null;

  constructor(private readonly camera: Camera, private readonly scene: Object3D) {}
  get active(): boolean { return this.item !== null; }
  /** fully raised and being looked at (not on its way up or down): the rest of the game holds still (camera/FocusPass, LabApp.frame) */ get still(): boolean { return !!this.item && !this.leaving && this.t >= 1; }
  /** how far it is raised, eased 0..1 (the focus on it follows this: camera/FocusPass) */ get lift(): number { const t = this.t; return this.item ? t * t * (3 - 2 * t) : 0; }
  /** while true the player's legs and look stay still */ get holding(): boolean { return this.item !== null; }

  begin(it: Examinable): void {
    if (this.item) return; this.item = it; this.t = 0; this.leaving = null; this.yaw = 0; this.pitch = 0; this.zoom = 1; this.backFor = 0; this.backSeen = false;
    const r = it.root; r.updateMatrixWorld(true);
    this.rest = { parent: r.parent ?? this.scene, pos: r.position.clone(), quat: r.quaternion.clone(), scale: r.scale.clone() };
    r.getWorldPosition(this.from); r.getWorldQuaternion(this.fromQ);
    this.scene.attach(r);                                                       // held in world space from now on (the house's group may be released behind us)
  }
  /** Put it down: back where it was, or kept (it disappears into the pocket). */
  end(keep: boolean): void { if (!this.item || this.leaving) return; this.leaving = keep && this.item.takeable ? 'take' : 'back'; }

  /** Where the object is held this frame (world), for `k` 0..1 of the way up. */
  private hold(it: Examinable): void {
    const cam = this.camera as Camera & { fov?: number }; cam.updateMatrixWorld();
    const fov = MathUtils.degToRad(cam.fov ?? 60), size = Math.max(it.h, it.w * 0.75), dist = MathUtils.clamp(size / (2 * Math.tan(fov / 2) * EXAMINE.fill), 0.2, 0.7) / this.zoom;
    cam.getWorldDirection(this.fwd); this.up.set(0, 1, 0).applyQuaternion(cam.quaternion); this.right.crossVectors(this.fwd, this.up);
    this.v.copy(cam.position).addScaledVector(this.fwd, dist).addScaledVector(this.up, -0.012).addScaledVector(this.right, -0.01);
    // facing the camera (its +z toward the eye: the same rotation as the camera), then turned by the player
    this.q.copy(cam.quaternion).multiply(this.q2.setFromAxisAngle(this.up.set(0, 1, 0), this.yaw)).multiply(this.q2.setFromAxisAngle(this.up.set(1, 0, 0), this.pitch));
  }

  /** Per frame. `mx`, `my`: mouse movement (px) this frame; `zoom`: +1 closer, -1 further, 0 none. */
  frame(dt: number, mx: number, my: number, zoom: number): void {
    const it = this.item; if (!it) return; const r = it.root;
    if (this.leaving) this.t = Math.max(0, this.t - dt / EXAMINE.lift); else this.t = Math.min(1, this.t + dt / EXAMINE.lift);
    if (!this.leaving) {
      this.yaw += mx * EXAMINE.turn; this.pitch = MathUtils.clamp(this.pitch + my * EXAMINE.turn, -Math.PI, Math.PI);
      this.zoom = MathUtils.clamp(this.zoom + zoom * dt * 1.2, EXAMINE.zoomMin, EXAMINE.zoomMax);
    }
    this.hold(it); const k = this.t * this.t * (3 - 2 * this.t);
    if (this.leaving === 'take') { r.position.copy(this.v).addScaledVector(this.fwd, -0.15 * (1 - k)).addScaledVector(this.up.set(0, -1, 0), 0.25 * (1 - k)); r.quaternion.copy(this.q); r.scale.setScalar(Math.max(0.001, k)); }
    else { r.position.lerpVectors(this.from, this.v, k); r.quaternion.slerpQuaternions(this.fromQ, this.q, k); }
    // its back toward the eye long enough: whatever is written there has been seen
    if (!this.leaving && this.t >= 1 && it.hasBack && !this.backSeen) {
      this.v.set(0, 0, 1).applyQuaternion(r.quaternion); this.fwd.copy((this.camera as Camera).position).sub(r.position).normalize();
      if (this.v.dot(this.fwd) < EXAMINE.backDot) { this.backFor += dt; if (this.backFor >= EXAMINE.backHold) { this.backSeen = true; this.onBack?.(it.id); } } else this.backFor = 0;
    }
    if (this.leaving && this.t <= 0) {
      const kept = this.leaving === 'take', rest = this.rest!;
      rest.parent.add(r); r.position.copy(rest.pos); r.quaternion.copy(rest.quat); r.scale.copy(rest.scale); if (kept) r.visible = false;
      this.item = null; this.rest = null; this.leaving = null; this.onDone?.(it.id, kept);
    }
  }
}
