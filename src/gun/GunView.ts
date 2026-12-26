import { Group, Matrix4, Quaternion, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { HANDS_SPEC, HandRig, type GripPose } from '../player/HandRig';
import { Revolver } from './Revolver';
import { ViewFlash } from './MuzzleFlash';

/**
 * The revolver and the right hand on it, in the first-person view (docs/EXPANSION/GUN_PLAN.md). A child of the view model's scene (player/ViewModel.ts),
 * drawn in its own pass with the torch, so it never clips into walls.
 *
 * The hand: the same rigged hand as the torch's ("First Person hands rigged", David Fischer, CC BY 4.0), fitted to the grip by contact (HandRig.fitGrip,
 * wrapFist) the way it is fitted round the torch: the grip lies diagonally across the palm, the web of the hand high under the hammer, the three lower
 * fingers round the front strap, the thumb down the left side; the index finger lies along the frame above the trigger guard until the gun is up, then
 * its pad goes onto the trigger, and the pull curls it.
 */
export interface GunGripParams { psi: number; phi: number; dir: 1 | -1; z: number; depth: number; ulnar: number; ext: number; squeeze: number }

export class GunView {
  readonly root = new Group();
  readonly revolver: Revolver;
  /** the muzzle flash on this gun (made in the browser only: it draws its shape on a canvas) */
  readonly flash: ViewFlash | null;
  /** the grip's frame: Z up the grip's axis, X the gun's right, Y forward; the hand is fitted in it */
  private readonly gripFrame = new Group();
  hand: HandRig | null = null;
  private fist: GripPose | null = null;
  /** what the contact fit chose for the thumb (for the tools) */
  thumbFit: [number, number, number] = [0, 0, 0];
  /** index finger poses (radians at the knuckle, middle, end joints): along the frame; on the trigger; at the end of a pull */
  static readonly INDEX = { straight: [0.05, 0.08, 0.04] as [number, number, number], trigger: [0.55, 0.95, 0.45] as [number, number, number], pulled: [0.82, 1.2, 0.6] as [number, number, number] };
  static readonly GRIP: GunGripParams = { psi: -8, phi: 4, dir: 1, z: 0.012, depth: 0, ulnar: 0, ext: 0, squeeze: 0.05 };
  /** the thumb: down the left side of the frame toward the cylinder latch (null: as the contact fit leaves it) */
  static THUMB: [number, number, number] | null = [-0.6, 0.5, 0.3];

  constructor(model: Object3D, private readonly handSource: Object3D | null, private readonly skinMat: MeshStandardMaterial | undefined) {
    this.revolver = new Revolver(model);
    this.root.add(model);
    const g = this.revolver.grip, z = g.axis.clone().normalize(), x = new Vector3(1, 0, 0), y = new Vector3().crossVectors(z, x).normalize(); x.crossVectors(y, z).normalize();
    this.gripFrame.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)); this.gripFrame.position.copy(g.centre);
    this.root.add(this.gripFrame);
    this.flash = typeof document !== 'undefined' ? new ViewFlash(this.revolver.muzzle, this.revolver.bore, this.revolver.gap) : null; if (this.flash) this.root.add(this.flash.group);
    this.buildHand();
    this.root.traverse((o) => { o.frustumCulled = false; });
  }

  /** (Re)fit the right hand to the grip from GunView.GRIP. Public so the tools can sweep it. */
  buildHand(): void {
    if (this.hand) this.hand.root.removeFromParent(); this.hand = null;
    const src = this.handSource; if (!src) return;
    const P = GunView.GRIP, D = Math.PI / 180, r = (this.revolver.grip.halfDepth + this.revolver.grip.halfWidth) / 2;
    const h = new HandRig(src, false, 0.19, this.skinMat, HANDS_SPEC);
    const psi = P.psi * D, phi = P.phi * D, n = new Vector3(Math.cos(psi), Math.sin(psi), 0), t = new Vector3(-Math.sin(psi) * P.dir, Math.cos(psi) * P.dir, 0);
    const fingers = t.clone().multiplyScalar(Math.cos(phi)).add(new Vector3(0, 0, -Math.sin(phi)));
    this.gripFrame.add(h.root); h.place(fingers, n, n.clone().multiplyScalar(r + P.depth).add(new Vector3(0, 0, P.z)));
    this.root.updateMatrixWorld(true); h.bendWrist(P.ulnar, P.ext);
    const toFrame = new Matrix4().copy(this.gripFrame.matrixWorld).invert(), halfLen = (this.revolver.grip.top - this.revolver.grip.bottom) / 2;
    const fit = h.fitGrip(toFrame, n, r, { squeeze: P.squeeze, halfLen });
    h.wrapFist(toFrame, r, fit, { halfLen });
    this.fist = { curl: { ...fit.curl, index: [...GunView.INDEX.straight], ...(GunView.THUMB ? { thumb: [...GunView.THUMB] as [number, number, number] } : {}) }, spread: fit.spread };
    this.thumbFit = [...fit.curl.thumb] as [number, number, number];
    h.pose(this.fist); h.captureBase();
    this.hand = h;
  }

  /** Dress the gun arm like the torch arm (ViewModel.SLEEVES). */
  dress(sleeve: MeshStandardMaterial | null, cuff: MeshStandardMaterial | null): void { this.hand?.dress(sleeve, cuff); }

  /** The index finger: 0 along the frame, 1 on the trigger; `pull` 0..1 through the trigger's stroke. */
  finger(onTrigger: number, pull: number): void {
    const h = this.hand, f = this.fist; if (!h || !f) return;
    const I = GunView.INDEX, a = Math.max(0, Math.min(1, onTrigger)), p = Math.max(0, Math.min(1, pull));
    for (let j = 0; j < 3; j++) f.curl.index[j] = I.straight[j]! + (I.trigger[j]! - I.straight[j]!) * a + (I.pulled[j]! - I.trigger[j]!) * p * a;
    h.pose(f);
  }

  /** The forearm turned about the wrist (as the torch arm's: HandRig.setForearm). */
  setForearm(q: Quaternion): void { this.hand?.setForearm(q); }
}
