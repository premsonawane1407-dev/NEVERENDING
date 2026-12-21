import { AdditiveBlending, AmbientLight, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PointLight, Quaternion, Scene, Sprite, SpriteMaterial, Vector3, type Texture } from 'three';
import type { Multipliers } from '../camera/CameraMotion';
import { makeSpring, springStep } from '../camera/Spring';
import { HandRig, type GripPose } from './HandRig';

/**
 * First-person hand + flashlight. Rendered in its OWN pass (own FOV and near plane, depth cleared) so it can never clip
 * into walls. The rig lags a little behind aim changes, bobs with the footsteps, lowers when sprinting, and the flashlight
 * beam follows the TORCH (not the crosshair). All sway is comfort-scaled; the aim itself is never touched.
 * Models: flashlight (CC BY, Tristian Giles) and a rigged hand (Sketchfab Free Standard, Lorenzo Drago; see assets/manifest.json: public distribution is gated).
 * The fingers are posed procedurally around the barrel (HandRig); a second, mirrored hand can support the torch.
 */
export interface ViewState { dt: number; stepPhase: number; speed: number; walkSpeed: number; sprintFactor: number; yawRate: number; pitchRate: number; time: number }

const DEG = Math.PI / 180;
/** Barrel radius of the processed flashlight body (m). */
const TORCH_R = 0.0174;
const REST = { x: 0.145, y: -0.135, z: -0.36 };
/** The beam converges on the screen centre this far ahead (so its pool lands where you look, like most FPS torches). */
const CONVERGE_M = 7;
interface GripParams { dir: number; psi: number; phi: number; z: number; depth: number; squeeze?: number; spread?: GripPose['spread'] }
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 16 / 9, 0.02, 6);
  /** Torch head position / aim in MAIN-camera space, for the real light and the beam. */
  readonly headPos = new Vector3(0.13, -0.12, -0.2);
  readonly aim = new Quaternion();
  private readonly rig = new Group();
  private readonly lagX = makeSpring(); private readonly lagY = makeSpring(); private readonly lagYaw = makeSpring(); private readonly lagPitch = makeSpring(); private readonly sprint = makeSpring();
  private readonly baseQ = new Quaternion(); private readonly q = new Quaternion(); private readonly e = new Euler(0, 0, 0, 'YXZ'); private readonly v = new Vector3(); private readonly dq = new Quaternion();
  private readonly head = new Vector3(0, 0, -0.088);
  private readonly alignQ = new Quaternion();
  private glow!: Sprite;
  /** the halo follows the torch on/off state */
  setLightOn(on: boolean): void { this.glow.visible = on; }
  readonly hands: HandRig[] = [];
  /** sleeve meshes (toggled by tuning tools) */
  readonly sleeves: Object3D[] = [];
  private handSource: Object3D | null = null; private twoHands = true; private skinMat: MeshStandardMaterial | undefined;
  /** Grip tuning (kept public so the tools can sweep it): roll around the barrel, finger tilt, position along the barrel, palm offset from the axis. */
  static readonly GRIP: { main: GripParams; support: GripParams } = {
    main: { dir: 1, psi: 60, phi: 75, z: 0.020, depth: 0.0, squeeze: 0.06, spread: { index: 0.05, pinky: -0.06 } },
    support: { dir: 1, psi: 330, phi: 20, z: -0.030, depth: 0.0, squeeze: 0.06 },
  };

  constructor(parts: { flashlight: Object3D; hand: Object3D | null }, env: Texture | null, twoHands = false) {
    this.scene.environment = env; this.scene.environmentIntensity = 0.42;
    this.scene.add(new AmbientLight(0x8a93a6, 0.18));
    const key = new DirectionalLight(new Color(0.85, 0.88, 1.0), 0.55); key.position.set(-0.6, 0.9, 0.5); this.scene.add(key);
    // faint warm spill around the torch head (what the beam bounces back onto the knuckles). decay 0 = no inverse-square hot spot: the fingers sit
    // 2-5 cm from this light, and a physical falloff there blows the skin out to white (that was the bright glow on the index finger)
    const spill = new PointLight(new Color(1.0, 0.9, 0.7), 0.26, 0.32, 0); spill.position.set(0, 0.01, -0.06); this.rig.add(spill);
    // --- flashlight: processed to length 0.19 m, axis along Z, lens toward -Z, origin at the middle of the body
    const torch = parts.flashlight; torch.position.set(0, 0, 0);
    torch.traverse((o) => { const me = o as Mesh; if (me.isMesh) { me.castShadow = false; me.receiveShadow = false; me.frustumCulled = false; const mat = me.material as MeshStandardMaterial; if (mat) mat.envMapIntensity = 1.0; } });
    this.rig.add(torch);
    // --- hands
    this.handSource = parts.hand; this.twoHands = twoHands;
    const firstMat = (parts.hand ? HandRig.meshOf(parts.hand)?.material : undefined) as MeshStandardMaterial | undefined; if (firstMat) { this.skinMat = HandRig.skinMaterial(firstMat); this.skinMat.color.setRGB(0.82, 0.78, 0.76); }
    this.buildHands();
    this.rig.traverse((o) => { o.frustumCulled = false; });
    this.scene.add(this.rig);
    this.baseQ.setFromEuler(new Euler(3 * DEG, 2 * DEG, 0, 'YXZ'));
    // beam convergence: rotate the light (not the model) so it passes through the screen centre CONVERGE_M ahead at rest
    const restHead = this.head.clone().applyQuaternion(this.baseQ).add(new Vector3(REST.x, REST.y, REST.z));
    const restDir = new Vector3(0, 0, -1).applyQuaternion(this.baseQ), want = new Vector3(0, 0, -CONVERGE_M).sub(restHead).normalize();
    this.alignQ.setFromUnitVectors(restDir, want);
    // soft halo around the lens (the references all show one): a camera-facing additive sprite
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d') as CanvasRenderingContext2D;
    const grd = g.createRadialGradient(64, 64, 2, 64, 64, 62); grd.addColorStop(0, 'rgba(255,244,222,0.8)'); grd.addColorStop(0.12, 'rgba(255,238,210,0.34)'); grd.addColorStop(0.4, 'rgba(255,230,195,0.10)'); grd.addColorStop(0.7, 'rgba(255,224,185,0.025)'); grd.addColorStop(1, 'rgba(255,220,180,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    this.glow = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.30 }));
    this.glow.scale.set(0.2, 0.2, 1); this.glow.position.set(0, 0, -0.1); this.rig.add(this.glow);
  }

  /** Show the second, supporting hand (from the owner's first reference image). Off by default: two of three references show one hand. */
  setTwoHands(on: boolean): void { if (this.twoHands === on) return; this.twoHands = on; this.buildHands(); }

  /** (Re)build and pose the hand(s) from ViewModel.GRIP. Public so tuning tools can sweep the numbers. */
  buildHands(): void {
    for (const h of this.hands) h.root.removeFromParent(); this.hands.length = 0; this.sleeves.length = 0;
    const src = this.handSource; if (!src) return;                       // no hand model shipped (licence): the torch is shown on its own
    const mk = (mirror: boolean): HandRig => new HandRig(src, mirror, 0.19, this.skinMat);
    const place = (h: HandRig, g: GripParams): void => {
      const psi = g.psi * DEG, phi = g.phi * DEG; const n = new Vector3(Math.cos(psi), Math.sin(psi), 0), t = new Vector3(-Math.sin(psi) * g.dir, Math.cos(psi) * g.dir, 0);
      const fingers = t.clone().multiplyScalar(Math.cos(phi)).add(new Vector3(0, 0, -Math.sin(phi)));
      this.rig.add(h.root); h.place(fingers, n, n.clone().multiplyScalar(TORCH_R + g.depth).add(new Vector3(0, 0, g.z)));
      this.rig.updateMatrixWorld(true);
      const fit = h.fitGrip(new Matrix4().copy(this.rig.matrixWorld).invert(), n, TORCH_R, { squeeze: g.squeeze });
      h.pose({ curl: fit.curl, spread: g.spread });
      h.stats = h.contactStats(new Matrix4().copy(this.rig.matrixWorld).invert(), TORCH_R);
    };
    const right = mk(false); place(right, ViewModel.GRIP.main); this.hands.push(right); this.addSleeve(right);
    if (this.twoHands) { const left = mk(true); place(left, ViewModel.GRIP.support); this.hands.push(left); this.addSleeve(left); }
    this.rig.traverse((o) => { o.frustumCulled = false; });
  }

  /** Jacket sleeve hiding the cut wrist: a tapered cylinder along the forearm (hand -Y), built in the hand's own units. */
  private addSleeve(h: HandRig): void {
    const k = h.scale; const mat = new MeshStandardMaterial({ color: new Color(0.045, 0.05, 0.047), roughness: 0.95, metalness: 0, envMapIntensity: 0.25 });
    const len = 0.34 / k, rTop = 0.034 / k, rBot = 0.043 / k;
    const sleeve = new Mesh(new CylinderGeometry(rTop, rBot, len, 20, 1, true), mat); sleeve.position.set(-3.7, -2.8 - len / 2 + 0.03 / k, 20); sleeve.material.side = 2; h.root.add(sleeve); this.sleeves.push(sleeve);
    const cuff = new Mesh(new CylinderGeometry(rTop * 1.08, rTop * 1.08, 0.03 / k, 20, 1, false), mat); cuff.position.set(-3.7, -2.8 + 0.012 / k, 20); h.root.add(cuff); this.sleeves.push(cuff);
  }

  /** Aspect must follow the main camera. */
  setAspect(a: number): void { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }

  update(s: ViewState, m: Multipliers): void {
    const dt = s.dt;
    // lag behind aim changes (hand + beam trail the head slightly) — comfort-scaled by `sway`
    springStep(this.lagX, Math.max(-0.045, Math.min(0.045, -s.yawRate * 0.0085)) * m.sway, 10, 0.7, dt);
    springStep(this.lagY, Math.max(-0.04, Math.min(0.04, s.pitchRate * 0.0075)) * m.sway, 10, 0.7, dt);
    springStep(this.lagYaw, Math.max(-0.12, Math.min(0.12, s.yawRate * 0.028)) * m.sway, 11, 0.65, dt);
    springStep(this.lagPitch, Math.max(-0.10, Math.min(0.10, -s.pitchRate * 0.026)) * m.sway, 11, 0.65, dt);
    springStep(this.sprint, s.sprintFactor, 9, 0.8, dt);
    const walk = Math.min(1, s.speed / s.walkSpeed), sf = this.sprint.x;
    const ph = s.stepPhase * Math.PI * 2, half = s.stepPhase * Math.PI;
    const bobY = -(0.5 + 0.5 * Math.cos(ph)) * (0.010 + 0.014 * sf) * walk * m.bob;
    const bobX = Math.sin(half) * (0.008 + 0.010 * sf) * walk * m.sway;
    const breath = Math.sin(s.time * 1.45) * 0.0012 * m.breathing;
    // rig pose in camera space: rest + sprint-lowering + lag + bob
    const px = REST.x + 0.03 * sf * m.bob + this.lagX.x + bobX, py = REST.y - 0.050 * sf * m.bob + this.lagY.x + bobY + breath, pz = REST.z + 0.04 * sf * m.bob;
    this.rig.position.set(px, py, pz);
    this.e.set((-14 * sf * m.bob) * DEG + this.lagPitch.x, (7 * sf * m.bob) * DEG + this.lagYaw.x, (-6 * sf * m.roll) * DEG, 'YXZ');
    this.q.setFromEuler(this.e); this.rig.quaternion.copy(this.baseQ).multiply(this.q);
    // beam origin/direction follow the torch
    this.v.copy(this.head).applyQuaternion(this.rig.quaternion).add(this.rig.position); this.headPos.copy(this.v);
    this.dq.copy(this.rig.quaternion); this.aim.copy(this.alignQ).multiply(this.dq);
  }
}
