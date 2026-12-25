import { AdditiveBlending, AmbientLight, CanvasTexture, Color, DirectionalLight, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PointLight, Quaternion, Scene, Sprite, SpriteMaterial, Vector3, type Texture } from 'three';
import type { Multipliers } from '../camera/CameraMotion';
import { makeSpring, springStep } from '../camera/Spring';
import { HANDS_SPEC, HandRig, type GripPose } from './HandRig';
import { revealPose, type RevealPose } from './HandReveal';

/**
 * First-person hand + flashlight. Rendered in its OWN pass (own FOV and near plane, depth cleared) so it can never clip
 * into walls. The rig lags a little behind aim changes, bobs with the footsteps, lowers when sprinting, and the flashlight
 * beam follows the TORCH (not the crosshair). All sway is comfort-scaled; the aim itself is never touched.
 * Models: flashlight (CC BY, Tristian Giles) and rigged hands (CC BY, David Fischer; see assets/manifest.json).
 * The fingers are posed procedurally around the barrel (HandRig); a second, mirrored hand can support the torch.
 */
export interface ViewState { dt: number; stepPhase: number; speed: number; walkSpeed: number; sprintFactor: number; yawRate: number; pitchRate: number; time: number }

const DEG = Math.PI / 180;
/** Barrel radius of the processed flashlight body (m). */
const TORCH_R = 0.0174;
/** The beam converges on the screen centre this far ahead (so its pool lands where you look, like most FPS torches). */
const CONVERGE_M = 7;
/** The halo round the lens: the references show one, but at 0.30 it was a white ring, which the brief rules out ("no fake glow"). */
const GLOW_OPACITY = 0.14;
interface GripParams { dir: number; psi: number; phi: number; z: number; depth: number; squeeze?: number; spread?: GripPose['spread']; /** wrist bend, degrees (HandRig.bendWrist) */ ulnar?: number; ext?: number }
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 16 / 9, 0.02, 6);
  /** Torch head position / aim in MAIN-camera space, for the real light and the beam. */
  readonly headPos = new Vector3(0.13, -0.12, -0.2);
  readonly aim = new Quaternion();
  private readonly rig = new Group();
  private readonly lagX = makeSpring(); private readonly lagY = makeSpring(); private readonly lagYaw = makeSpring(); private readonly lagPitch = makeSpring(); private readonly sprint = makeSpring(); private readonly carry = makeSpring(); private readonly turnRoll = makeSpring(); private lastSpeed = 0; private accel = 0;
  private readonly baseQ = new Quaternion(); private readonly q = new Quaternion(); private readonly e = new Euler(0, 0, 0, 'YXZ'); private readonly v = new Vector3(); private readonly dq = new Quaternion();
  private readonly head = new Vector3(0, 0, -0.088);
  private readonly alignQ = new Quaternion();
  private glow!: Sprite;
  /** the halo follows the torch on/off state */
  setLightOn(on: boolean): void { this.glow.visible = on; this.spillOn = on; this.applyLights(); }
  /** The torch's output 0..1 (the flicker and the warm-up of NEW GAME): the halo round the lens follows it. 1 is the ordinary torch. */
  setBeam(g: number): void { this.beam = g < 0 ? 0 : g > 1 ? 1 : g; (this.glow.material as SpriteMaterial).opacity = GLOW_OPACITY * this.beam; this.applyLights(); }
  /** How much of the daylight-ish ambient, key and sky the hand keeps (1 = dusk; the night presets pass ~0.25 and ~0.05, so the hand is dark in the dark and lit by the torch alone). */
  setEnvironmentLevel(k: number): void { this.level = Math.max(0, k); this.applyLights(); }
  private ambient!: AmbientLight; private key!: DirectionalLight; private spill!: PointLight; private level = 1; private spillOn = true; private beam = 1;
  private applyLights(): void { this.ambient.intensity = 0.18 * this.level; this.key.intensity = 0.55 * this.level; this.scene.environmentIntensity = 0.42 * this.level; const lit = this.spillOn ? this.level + (1 - this.level) * this.beam : this.level; this.spill.intensity = 0.26 * lit; HandRig.rimLevel.value = lit; }   // torch off: unchanged at dusk (as before), nearly nothing at night
  readonly hands: HandRig[] = [];
  /** How far the hand has come up into view, 0..1 (the NEW GAME reveal); 1 = resting in the grip, which is every moment of ordinary play. */
  private revealK = 1; private readonly rv: RevealPose = { dx: 0, dy: 0, dz: 0, pitch: 0, yaw: 0, roll: 0 };
  setReveal(k: number): void { this.revealK = k < 0 ? 0 : k > 1 ? 1 : k; }
  private handSource: Object3D | null = null; private twoHands = true; private skinMat: MeshStandardMaterial | undefined;
  /** Grip tuning (kept public so the tools can sweep it): roll around the barrel, finger tilt, position along the barrel, palm offset from the axis. */
  /** Where the rig rests in view-camera space (m) and how it is turned there (degrees; pitch of the beam end, yaw toward the middle, roll). Public so the tools can sweep it. */
  static readonly REST = { x: 0.15, y: -0.12, z: -0.38, pitch: 3, yaw: 3, roll: -4 };
  static readonly GRIP: { main: GripParams; support: GripParams } = {
    main: { dir: 1, psi: 60, phi: 45, z: 0.035, depth: 0.0, squeeze: 0.06, ulnar: 25, ext: 10 },
    support: { dir: 1, psi: 260, phi: 40, z: -0.015, depth: 0.0, squeeze: 0.06 },
  };

  constructor(parts: { flashlight: Object3D; hand: Object3D | null }, env: Texture | null, twoHands = false) {
    this.scene.environment = env; this.scene.environmentIntensity = 0.42;
    this.ambient = new AmbientLight(0x8a93a6, 0.18); this.scene.add(this.ambient);
    const key = new DirectionalLight(new Color(0.85, 0.88, 1.0), 0.55); key.position.set(-0.6, 0.9, 0.5); this.scene.add(key); this.key = key;
    // faint warm spill around the torch head (what the beam bounces back onto the knuckles). decay 0 = no inverse-square hot spot: the fingers sit
    // 2-5 cm from this light, and a physical falloff there blows the skin out to white (that was the bright glow on the index finger)
    const spill = new PointLight(new Color(1.0, 0.9, 0.7), 0.26, 0.32, 0); spill.position.set(0, 0.01, -0.06); this.rig.add(spill); this.spill = spill;
    // --- flashlight: processed to length 0.19 m, axis along Z, lens toward -Z, origin at the middle of the body
    const torch = parts.flashlight; torch.position.set(0, 0, 0);
    torch.traverse((o) => { const me = o as Mesh; if (me.isMesh) { me.castShadow = false; me.receiveShadow = false; me.frustumCulled = false; const mat = me.material as MeshStandardMaterial; if (mat) mat.envMapIntensity = 1.0; } });
    this.rig.add(torch);
    // --- hands
    this.handSource = parts.hand; this.twoHands = twoHands; 
    const firstMat = parts.hand ? HandRig.skinSourceMaterial(parts.hand) : undefined; if (firstMat) { this.skinMat = HandRig.skinMaterial(firstMat); const sc = HANDS_SPEC.skinColor; if (sc) this.skinMat.color.setRGB(sc[0], sc[1], sc[2]); }
    this.buildHands();
    this.rig.traverse((o) => { o.frustumCulled = false; });
    this.scene.add(this.rig);
    this.align();
    // soft halo around the lens (the references all show one): a camera-facing additive sprite
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d') as CanvasRenderingContext2D;
    const grd = g.createRadialGradient(64, 64, 2, 64, 64, 62); grd.addColorStop(0, 'rgba(255,244,222,0.8)'); grd.addColorStop(0.12, 'rgba(255,238,210,0.34)'); grd.addColorStop(0.4, 'rgba(255,230,195,0.10)'); grd.addColorStop(0.7, 'rgba(255,224,185,0.025)'); grd.addColorStop(1, 'rgba(255,220,180,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    this.glow = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: GLOW_OPACITY }));
    this.glow.scale.set(0.2, 0.2, 1); this.glow.position.set(0, 0, -0.1); this.rig.add(this.glow);
  }

  /** The resting turn of the rig, and the beam's convergence: rotate the light (not the model) so it passes through the screen centre CONVERGE_M ahead at rest. */
  private align(): void {
    const R = ViewModel.REST; this.baseQ.setFromEuler(new Euler(R.pitch * DEG, R.yaw * DEG, R.roll * DEG, 'YXZ'));
    const restHead = this.head.clone().applyQuaternion(this.baseQ).add(new Vector3(R.x, R.y, R.z));
    const restDir = new Vector3(0, 0, -1).applyQuaternion(this.baseQ), want = new Vector3(0, 0, -CONVERGE_M).sub(restHead).normalize();
    this.alignQ.setFromUnitVectors(restDir, want);
  }

  /** Show the second, supporting hand (from the owner's first reference image). Off by default: two of three references show one hand. */
  setTwoHands(on: boolean): void { if (this.twoHands === on) return; this.twoHands = on; this.buildHands(); }

  /** (Re)build and pose the hand(s) from ViewModel.GRIP. Public so tuning tools can sweep the numbers. */
  buildHands(): void {
    this.align(); for (const h of this.hands) h.root.removeFromParent(); this.hands.length = 0;
    const src = this.handSource; if (!src) return;                       // no hand model shipped (licence): the torch is shown on its own
    const mk = (mirror: boolean): HandRig => new HandRig(src, mirror, 0.19, this.skinMat, HANDS_SPEC);
    const place = (h: HandRig, g: GripParams): void => {
      const psi = g.psi * DEG, phi = g.phi * DEG; const n = new Vector3(Math.cos(psi), Math.sin(psi), 0), t = new Vector3(-Math.sin(psi) * g.dir, Math.cos(psi) * g.dir, 0);
      const fingers = t.clone().multiplyScalar(Math.cos(phi)).add(new Vector3(0, 0, -Math.sin(phi)));
      this.rig.add(h.root); h.place(fingers, n, n.clone().multiplyScalar(TORCH_R + g.depth).add(new Vector3(0, 0, g.z)));
      this.rig.updateMatrixWorld(true); h.bendWrist(g.ulnar ?? 0, g.ext ?? 0);
      const fit = h.fitGrip(new Matrix4().copy(this.rig.matrixWorld).invert(), n, TORCH_R, { squeeze: g.squeeze });
      h.pose({ curl: fit.curl, spread: g.spread });
      h.stats = h.contactStats(new Matrix4().copy(this.rig.matrixWorld).invert(), TORCH_R);
    };
    const right = mk(false); place(right, ViewModel.GRIP.main); this.hands.push(right);
    if (this.twoHands) { const left = mk(true); place(left, ViewModel.GRIP.support); this.hands.push(left); }
    this.rig.traverse((o) => { o.frustumCulled = false; });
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
    // the torch has weight: speeding up leaves the hand a little behind, stopping carries it on and it settles back (under-damped, like a held 200 g load)
    if (dt > 0) this.accel += ((s.speed - this.lastSpeed) / dt - this.accel) * Math.min(1, dt * 12); this.lastSpeed = s.speed;
    springStep(this.carry, Math.max(-1, Math.min(1, this.accel / 6)) * m.sway, 9, 0.45, dt);
    // sweeping the light round, the wrist rolls into the turn a little (the forearm turns over as the arm swings across the body)
    springStep(this.turnRoll, Math.max(-1, Math.min(1, s.yawRate / 3)) * m.roll, 8, 0.7, dt);
    // running, the torch arm pumps with the stride instead of being held out: one swing per two steps
    const pump = Math.sin(half) * sf * walk * m.bob;
    // rig pose in camera space: rest + sprint-lowering + lag + bob
    const rv = this.revealK < 1 ? revealPose(this.revealK, this.rv) : (this.rv.dx = this.rv.dy = this.rv.dz = this.rv.pitch = this.rv.yaw = this.rv.roll = 0, this.rv);   // coming up into view: offsets on top of the resting pose, exactly 0 once it has arrived
    const REST = ViewModel.REST, c = this.carry.x;
    const px = REST.x + 0.03 * sf * m.bob + this.lagX.x + bobX + rv.dx, py = REST.y - 0.050 * sf * m.bob + this.lagY.x + bobY + breath - 0.006 * Math.abs(c) + 0.010 * pump + rv.dy, pz = REST.z + 0.04 * sf * m.bob + 0.014 * c - 0.022 * pump + rv.dz;
    this.rig.position.set(px, py, pz);
    this.e.set((-14 * sf * m.bob - 3 * c + 7 * pump + rv.pitch) * DEG + this.lagPitch.x, (7 * sf * m.bob + rv.yaw) * DEG + this.lagYaw.x, (-6 * sf * m.roll - 4 * this.turnRoll.x + rv.roll) * DEG, 'YXZ');
    this.q.setFromEuler(this.e); this.rig.quaternion.copy(this.baseQ).multiply(this.q);
    // beam origin/direction follow the torch
    this.v.copy(this.head).applyQuaternion(this.rig.quaternion).add(this.rig.position); this.headPos.copy(this.v);
    this.dq.copy(this.rig.quaternion); this.aim.copy(this.alignQ).multiply(this.dq);
  }
}
