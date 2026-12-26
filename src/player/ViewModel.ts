import { AdditiveBlending, AmbientLight, CanvasTexture, Color, DirectionalLight, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PointLight, Quaternion, Scene, Sprite, SpriteMaterial, Vector3, type Texture } from 'three';
import type { Multipliers } from '../camera/CameraMotion';
import { makeSpring, springStep } from '../camera/Spring';
import { HANDS_SPEC, HandRig, type GripPose } from './HandRig';
import { revealPose, type RevealPose } from './HandReveal';
import { fpOffsets, type FpOffsets } from './fpTorch';
import { GunView } from '../gun/GunView';
import type { Reload } from '../gun/reload';
import { newLook, reloadLook } from '../gun/reloadPose';
import type { Chamber } from '../gun/cylinder';

/**
 * First-person hand + flashlight. Rendered in its OWN pass (own FOV and near plane, depth cleared) so it can never clip
 * into walls. The rig lags a little behind aim changes, bobs with the footsteps, lowers when sprinting, and the flashlight
 * beam follows the TORCH (not the crosshair). All sway is comfort-scaled; the aim itself is never touched.
 * Models: flashlight (CC BY, Tristian Giles) and rigged hands (CC BY, David Fischer; see assets/manifest.json).
 * The fingers are posed procedurally around the barrel (HandRig); a second, mirrored hand can support the torch.
 */
export interface ViewState { dt: number; stepPhase: number; speed: number; walkSpeed: number; sprintFactor: number; yawRate: number; pitchRate: number; time: number;
  /** camera pitch (radians, + up), how frightened 0..1 (player/acting.ts), crouched 0..1, looking closely at something 0..1 (left 0 until there is crouching and inspecting to drive them) */
  pitch?: number; fear?: number; crouch?: number; inspect?: number }

/**
 * The revolver's part in the view (src/gun, docs/EXPANSION/GUN_PLAN.md): how far it is drawn and raised, where the aim has wandered, the finger,
 * the recoil and the mechanism. With `drawn` 0 the view is the torch alone, exactly as before.
 */
export interface GunPose {
  /** 0 away .. 1 in the right hand with the torch in the left */ drawn: number;
  /** 0 lowered .. 1 up at the eyes */ aim: number;
  /** degrees: where the aim has wandered (src/gun/aim.ts) */ swayYaw: number; swayPitch: number;
  /** 0 finger along the frame .. 1 on the trigger; 0..1 through the pull */ onTrigger: number; pull: number;
  /** 0..1 the recoil's kick now (1 at the top of the flip) */ recoil: number;
  /** 0..1 the muzzle flash this frame (1 on the frame of the shot) */ flash: number;
  hammer: number; trigger: number; crane: number; turn: number; eject: number; chambers: readonly Chamber[];
  /** checking or reloading (src/gun/reload.ts): the views pose the hands, the crane and the ejector from it (src/gun/reloadPose.ts) */
  reload?: Reload;
}

const DEG = Math.PI / 180;
/** Barrel radius of the processed flashlight body (m). */
const TORCH_R = 0.0174;
/** The beam converges on the screen centre this far ahead (so its pool lands where you look, like most FPS torches). */
const CONVERGE_M = 7;
/** The halo round the lens: the references show one, but at 0.30 it was a white ring, which the brief rules out ("no fake glow"). */
const GLOW_OPACITY = 0.14;
interface GripParams { dir: number; psi: number; phi: number; z: number; depth: number; squeeze?: number; spread?: GripPose['spread']; /** wrist bend, degrees (HandRig.bendWrist) */ ulnar?: number; ext?: number; /** metres the palm centre sits back from the barrel along the fingers, so the barrel lies across the base of the fingers, not mid-palm */ slide?: number; /** close the fingers round the barrel as a fist (HandRig.wrapFist) */ wrap?: boolean; /** metres the barrel presses into the soft palm (the palm pad gives a few millimetres) */ sink?: number; }
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 16 / 9, 0.02, 6);
  /** Torch head position / aim in MAIN-camera space, for the real light and the beam. */
  readonly headPos = new Vector3(0.13, -0.12, -0.2);
  readonly aim = new Quaternion();
  private readonly rig = new Group();
  private readonly lagX = makeSpring(); private readonly lagY = makeSpring(); private readonly lagYaw = makeSpring(); private readonly lagPitch = makeSpring(); private readonly sprint = makeSpring(); private readonly carry = makeSpring(); private readonly turnRoll = makeSpring(); private lastSpeed = 0; private accel = 0;
  private readonly startle = makeSpring(); private fearSlow = 0; private readonly fo: FpOffsets = { dx: 0, dy: 0, dz: 0, pitch: 0, yaw: 0, roll: 0, loose: 1, wristPitch: 0 };
  private readonly fq = new Quaternion(); private readonly fe = new Euler(0, 0, 0, 'YXZ');
  /** share of the lag's turn and the look pose that the forearm does NOT follow (the wrist takes it): the hand aims, the arm comes after */
  static WRIST_SHARE = 0.55;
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
  /** the revolver and its hand, once it is attached (attachGun); and the left hand that holds the torch while the gun is in the right (reverse grip, the Harries hold) */
  gun: GunView | null = null; private leftHand: HandRig | null = null; private readonly flip = new Group();
  /** where the gun is held, in view-camera space: aimed, the rear sight on the line of sight this far ahead (m), a touch below the middle; lowered, a low ready */
  static readonly GUN = {
    eye: 0.58, below: 0.004,
    low: { x: 0.16, y: -0.21, z: -0.42, pitch: -30, yaw: 8, roll: -8 },
    /** the torch in the left hand, reverse grip: carried by the chest while the gun is low; under the gun hand when it is up (relative to the gun's grip) */
    torchLow: { x: -0.13, y: -0.12, z: -0.4, pitch: 2, yaw: -4, roll: 8 },
    torchUp: { x: -0.012, y: -0.06, z: 0.035 },
    /** recoil at the shot: degrees of muzzle flip, metres back (src/gun: a snub .38, 15 - 20 degrees) */ flip: 17, back: 0.03,
  };
  /** the left hand's grip on the torch while the gun is in the right (the support grip of GRIP, which wraps from underneath: the beam comes out past the thumb) */
  static readonly LEFT_GRIP: GripParams = { dir: 1, psi: 260, phi: 40, z: -0.005, depth: 0.0, squeeze: 0.06, wrap: true };   // (no wrist bend at build: aimForearm sets the forearm each frame)
  /** where each elbow is (view-camera space, m) for each hold: the forearm comes from it to the hand (arms near straight when aimed: the isosceles stance, the support elbow pointing down in the Harries hold) */
  static readonly ELBOWS = { gunLow: { x: 0.22, y: -0.6, z: -0.12 }, gunUp: { x: 0.15, y: -0.17, z: -0.3 }, torchLow: { x: -0.26, y: -0.46, z: -0.16 }, torchUp: { x: -0.13, y: -0.24, z: -0.32 } };

  /** Give the view the revolver (public/assets/models/revolver.glb's scene). Its hand and the torch's left hand are built from the same rigged hand. */
  attachGun(model: Object3D): void {
    if (this.gun) { this.gun.root.removeFromParent(); }
    this.gun = new GunView(model, this.handSource, this.skinMat); this.gun.root.visible = false; this.scene.add(this.gun.root);
    this.gun.dress(this.sleeveMat, this.cuffMat); this.buildLeftHand();
  }
  private buildLeftHand(): void {
    this.leftHand?.root.removeFromParent(); this.leftHand = null; const src = this.handSource; if (!src || !this.gun) return;
    // the left hand round the torch's barrel, the fingers wrapped from underneath (the grip of the owner's first reference picture, mirrored)
    this.flip.rotation.set(0, 0, 0); if (!this.flip.parent) this.rig.add(this.flip);
    const h = new HandRig(src, true, 0.19, this.skinMat, HANDS_SPEC), g = ViewModel.LEFT_GRIP;
    const psi = g.psi * DEG, phi = g.phi * DEG, n = new Vector3(Math.cos(psi), Math.sin(psi), 0), t = new Vector3(-Math.sin(psi) * g.dir, Math.cos(psi) * g.dir, 0);
    const fingers = t.clone().multiplyScalar(Math.cos(phi)).add(new Vector3(0, 0, -Math.sin(phi)));
    this.flip.add(h.root); h.place(fingers, n, n.clone().multiplyScalar(TORCH_R + g.depth).add(new Vector3(0, 0, g.z)).addScaledVector(fingers, -(g.slide ?? 0)));
    this.rig.updateMatrixWorld(true); h.bendWrist(g.ulnar ?? 0, g.ext ?? 0);
    const toFlip = new Matrix4().copy(this.flip.matrixWorld).invert();
    const fit = h.fitGrip(toFlip, n, TORCH_R, { squeeze: g.squeeze, clearance: g.sink != null ? -g.sink : undefined });
    if (g.wrap) h.wrapFist(toFlip, TORCH_R, fit); h.pose({ curl: fit.curl }); h.captureBase(); h.dress(this.sleeveMat, this.cuffMat);
    h.root.visible = false; this.leftHand = h; this.rig.traverse((o) => { o.frustumCulled = false; });
    // the free left hand for the reload (the torch under the arm): the same rigged hand, open, placed on the gun each frame (src/gun/reloadPose.ts)
    this.freeHand?.root.removeFromParent(); const f = new HandRig(src, true, 0.19, this.skinMat, HANDS_SPEC); this.gun.root.add(f.root);
    f.place(new Vector3(1, 0, 0), new Vector3(0, -1, 0), new Vector3(0, -0.06, 0.05)); f.captureBase(); f.dress(this.sleeveMat, this.cuffMat); f.root.visible = false; f.root.traverse((o) => { o.frustumCulled = false; }); this.freeHand = f;
    // the loose round in its fingers: a copy of a chamber's cartridge, the same way round in the gun's frame
    this.looseRound?.removeFromParent(); this.looseRound = null; const r0 = this.gun.revolver.rounds[0];
    if (r0) {
      const G = this.gun.root; G.updateMatrixWorld(true); const rel = new Matrix4().copy(G.matrixWorld).invert().multiply(r0.matrixWorld), q = new Quaternion(), sc = new Vector3(), pp = new Vector3(); rel.decompose(pp, q, sc);
      const m = r0.clone(); m.material = r0.material; m.quaternion.copy(q); m.scale.copy(sc); m.visible = false; m.frustumCulled = false; G.add(m); this.looseRound = m;
      const g0 = r0.geometry; if (!g0.boundingBox) g0.computeBoundingBox(); this.looseCentre.copy(g0.boundingBox!.getCenter(new Vector3())).multiply(sc).applyQuaternion(q);
    }
  }
  private freeHand: HandRig | null = null; private looseRound: Mesh | null = null; private readonly looseCentre = new Vector3();
  private readonly look = newLook(); private rlPitch = 0; private rlRoll = 0; private readonly rlq = new Quaternion(); private readonly rle = new Euler(); private readonly rlv = new Vector3(); private readonly rlv2 = new Vector3();
  /** the reload's hold: the grip this far from the eye (view-camera space, m), turned toward the face a little; the elbows the forearms come from; the torch under the arm */
  static readonly RELOAD = { at: { x: 0.03, y: -0.13, z: -0.34 }, yaw: 14, freeElbow: { x: -0.1, y: -0.52, z: -0.16 }, pocket: { x: -0.12, y: -0.5, z: -0.24 }, armpit: { x: -0.24, y: -0.46, z: -0.02 }, beam: { x: -0.55, y: -1.6, z: -3.5 } };
  /** How far the hand has come up into view, 0..1 (the NEW GAME reveal); 1 = resting in the grip, which is every moment of ordinary play. */
  private revealK = 1; private readonly rv: RevealPose = { dx: 0, dy: 0, dz: 0, pitch: 0, yaw: 0, roll: 0 };
  setReveal(k: number): void { this.revealK = k < 0 ? 0 : k > 1 ? 1 : k; }
  /** Over a tall fence (gameplay/FenceClimb.ts): how far the hands are up on its top (0..1) and where the top is (view-camera space: up, ahead, m). */
  setClimb(k: number, y: number, z: number): void { this.climbK = Math.max(0, Math.min(1, k)); this.climbY = y; this.climbZ = z; }
  private climbK = 0; private climbY = 0; private climbZ = 0;
  private handSource: Object3D | null = null; private twoHands = true; private skinMat: MeshStandardMaterial | undefined;
  /** Grip tuning (kept public so the tools can sweep it): roll around the barrel, finger tilt, position along the barrel, palm offset from the axis. */
  /** Where the rig rests in view-camera space (m) and how it is turned there (degrees; pitch of the beam end, yaw toward the middle, roll). Public so the tools can sweep it. */
  static readonly REST = { x: 0.135, y: -0.1, z: -0.42, pitch: 3, yaw: 3, roll: -6 };
  static readonly GRIP: { main: GripParams; support: GripParams } = {
    // thumb along the top, fingers wrapped underneath, the barrel pressed into the palm pad (Ram's reference pictures, Dec 25): see docs/CHARACTER_REALISM/TORCH_GRIP.md
    main: { dir: -1, psi: -10, phi: 45, z: 0.01, depth: 0.0, squeeze: 0.06, ulnar: 35, ext: 30, slide: -0.015, sink: 0.006, wrap: true },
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

  /** What each protagonist wears on the torch arm (protagonists.ts ids): the survivor's T-shirt leaves the forearm bare; Daren's jacket and the suit cover it, the suit with a shirt cuff. */
  static readonly SLEEVES: Record<string, { color: number; roughness: number; sheen?: number; cuff?: number } | null> = {
    survivor: null,
    daren: { color: 0x141416, roughness: 0.62 },
    suit: { color: 0x101217, roughness: 0.88, cuff: 0xd9d8d2 },
  };
  private who = ''; private sleeveMat: MeshStandardMaterial | null = null; private cuffMat: MeshStandardMaterial | null = null;
  /** Dress the torch arm for whoever is played (cheap to call every frame: it only acts on a change). */
  setWho(id: string): void {
    if (id === this.who) return; this.who = id; this.sleeveMat?.dispose(); this.cuffMat?.dispose(); this.sleeveMat = this.cuffMat = null;
    const d = ViewModel.SLEEVES[id] ?? null;
    if (d) { this.sleeveMat = new MeshStandardMaterial({ color: d.color, roughness: d.roughness, metalness: 0, envMapIntensity: 0.5 }); if (d.cuff != null) this.cuffMat = new MeshStandardMaterial({ color: d.cuff, roughness: 0.75, metalness: 0, envMapIntensity: 0.5 }); }
    this.hands[0]?.dress(this.sleeveMat, this.cuffMat); this.gun?.dress(this.sleeveMat, this.cuffMat); this.leftHand?.dress(this.sleeveMat, this.cuffMat);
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
      this.rig.add(h.root); h.place(fingers, n, n.clone().multiplyScalar(TORCH_R + g.depth).add(new Vector3(0, 0, g.z)).addScaledVector(fingers, -(g.slide ?? 0)));
      this.rig.updateMatrixWorld(true); h.bendWrist(g.ulnar ?? 0, g.ext ?? 0);
      const fit = h.fitGrip(new Matrix4().copy(this.rig.matrixWorld).invert(), n, TORCH_R, { squeeze: g.squeeze, clearance: g.sink != null ? -g.sink : undefined });
      if (g.wrap) { fit.spread = g.spread; h.wrapFist(new Matrix4().copy(this.rig.matrixWorld).invert(), TORCH_R, fit); }
      h.pose({ curl: fit.curl, spread: g.spread });
      h.stats = h.contactStats(new Matrix4().copy(this.rig.matrixWorld).invert(), TORCH_R);
    };
    const right = mk(false); place(right, ViewModel.GRIP.main); right.captureBase(); right.dress(this.sleeveMat, this.cuffMat); this.hands.push(right);
    if (this.twoHands) { const left = mk(true); place(left, ViewModel.GRIP.support); this.hands.push(left); }
    this.rig.traverse((o) => { o.frustumCulled = false; });
  }

  /** Aspect must follow the main camera. */
  setAspect(a: number): void { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }

  update(s: ViewState, m: Multipliers, g: GunPose | null = null): void {
    const dt = s.dt;
    // lag behind aim changes (hand + beam trail the head slightly) — comfort-scaled by `sway`
    springStep(this.lagX, Math.max(-0.045, Math.min(0.045, -s.yawRate * 0.0085)) * m.sway, 10, 0.7, dt);
    springStep(this.lagY, Math.max(-0.04, Math.min(0.04, s.pitchRate * 0.0075)) * m.sway, 10, 0.7, dt);
    springStep(this.lagYaw, Math.max(-0.12, Math.min(0.12, s.yawRate * 0.028)) * m.sway, 11, 0.65, dt);
    springStep(this.lagPitch, Math.max(-0.10, Math.min(0.10, -s.pitchRate * 0.026)) * m.sway, 11, 0.65, dt);
    springStep(this.sprint, s.sprintFactor, 9, 0.8, dt);
    const walk = Math.min(1, s.speed / s.walkSpeed), sf = this.sprint.x;
    // a fright: when the fear jumps, the hand jolts in and up and stiffens, then settles (an under-damped spring kicked once)
    const fear = s.fear ?? 0; if (fear - this.fearSlow > 0.25) { this.startle.v += 9; this.fearSlow = fear; } this.fearSlow += (fear - this.fearSlow) * Math.min(1, dt * 1.5);
    springStep(this.startle, 0, 9, 0.55, dt);
    const fo = fpOffsets({ pitch: s.pitch ?? 0, fear, startle: Math.max(0, this.startle.x), crouch: s.crouch ?? 0, inspect: s.inspect ?? 0, sprint: sf, time: s.time }, this.fo), loose = fo.loose;
    const ph = s.stepPhase * Math.PI * 2, half = s.stepPhase * Math.PI;
    const bobY = -(0.5 + 0.5 * Math.cos(ph)) * (0.010 + 0.014 * sf) * walk * m.bob * loose;
    const bobX = Math.sin(half) * (0.008 + 0.010 * sf) * walk * m.sway * loose;
    const breath = Math.sin(s.time * 1.45) * 0.0012 * m.breathing * loose;
    // the torch has weight: speeding up leaves the hand a little behind, stopping carries it on and it settles back (under-damped, like a held 200 g load)
    if (dt > 0) this.accel += ((s.speed - this.lastSpeed) / dt - this.accel) * Math.min(1, dt * 12); this.lastSpeed = s.speed;
    springStep(this.carry, Math.max(-1, Math.min(1, this.accel / 6)) * m.sway, 9, 0.45, dt);
    // sweeping the light round, the wrist rolls into the turn a little (the forearm turns over as the arm swings across the body)
    springStep(this.turnRoll, Math.max(-1, Math.min(1, s.yawRate / 3)) * m.roll, 8, 0.7, dt);
    // running, the torch arm pumps with the stride instead of being held out: one swing per two steps
    const pump = Math.sin(half) * sf * walk * m.bob;
    // rig pose in camera space: rest + sprint-lowering + lag + bob + the reactions (fpTorch)
    const rv = this.revealK < 1 ? revealPose(this.revealK, this.rv) : (this.rv.dx = this.rv.dy = this.rv.dz = this.rv.pitch = this.rv.yaw = this.rv.roll = 0, this.rv);   // coming up into view: offsets on top of the resting pose, exactly 0 once it has arrived
    const REST = ViewModel.REST, c = this.carry.x, live = this.revealK;                         // (the reactions wait until the hand has come up into view)
    const px = REST.x + 0.03 * sf * m.bob + this.lagX.x + bobX + fo.dx * live + rv.dx, py = REST.y - 0.050 * sf * m.bob + this.lagY.x + bobY + breath - 0.006 * Math.abs(c) + 0.010 * pump + fo.dy * live + rv.dy, pz = REST.z + 0.04 * sf * m.bob + 0.014 * c - 0.022 * pump + fo.dz * live + rv.dz;
    this.rig.position.set(px, py, pz);
    if (this.climbK > 0) {
      // the hands on the top boards: the grip of the torch hand where the top is ahead, a little right of the middle, the support hand beside it; out of the reach of the
      // near plane. Eased by how far they are up (they come up from below the frame and go back down under it)
      const k = this.climbK * this.climbK * (3 - 2 * this.climbK), ty = Math.max(-0.32, Math.min(0.3, this.climbY - 0.03)), tz = Math.min(-0.2, Math.max(-0.55, this.climbZ));
      this.rig.position.set(px + (0.06 - px) * k, py + (ty - py) * k, pz + (tz - pz) * k);
    }
    const shake = m.sway > 0 ? 1 : 0;                                                        // reduce-motion turns sway off: no tremor either
    this.e.set((-14 * sf * m.bob - 3 * c + 7 * pump + fo.pitch * live * shake + rv.pitch) * DEG + this.lagPitch.x, (7 * sf * m.bob + fo.yaw * live * shake + rv.yaw) * DEG + this.lagYaw.x, (-6 * sf * m.roll - 4 * this.turnRoll.x + fo.roll * live * shake + rv.roll) * DEG, 'YXZ');
    if (this.climbK > 0) { const k = this.climbK; this.e.x += -18 * DEG * k; this.e.z += 10 * DEG * k; }   // pressed flat on the top: the torch along it, the knuckles up
    this.q.setFromEuler(this.e); this.rig.quaternion.copy(this.baseQ).multiply(this.q);
    // the wrist aims, the forearm comes after: the forearm is turned back by part of the lag and roll, and by the look pose, about the wrist (HandRig.setForearm)
    const h0 = this.hands[0];
    if (h0) {
      const k = ViewModel.WRIST_SHARE;
      this.fe.set(-this.lagPitch.x * k + fo.wristPitch * live * DEG, -this.lagYaw.x * k, 4 * this.turnRoll.x * k * DEG, 'YXZ');
      h0.setForearm(this.fq.setFromEuler(this.fe));
    }
    const gunMode = this.poseGun(g, bobX, bobY, breath, m, live, dt);
    // beam origin/direction follow the torch
    this.v.copy(this.head).applyQuaternion(this.rig.quaternion).add(this.rig.position); this.headPos.copy(this.v);
    this.dq.copy(this.rig.quaternion); if (gunMode) this.aim.copy(this.dq); else this.aim.copy(this.alignQ).multiply(this.dq);
  }

  private readonly gq = new Quaternion(); private readonly gq2 = new Quaternion(); private readonly gp = new Vector3(); private readonly gp2 = new Vector3(); private readonly pivot = new Vector3();
  private readonly ge = new Euler(0, 0, 0, 'YXZ'); private readonly m4 = new Matrix4(); private readonly up = new Vector3(0, 1, 0); private readonly target = new Vector3(0, 0, -CONVERGE_M);
  /**
   * The revolver's part (GUN_PLAN.md): drawing, the torch passes to the left hand below the frame (first half: the torch goes down out of view; second
   * half: the gun and the torch, now in the left hand in a reverse grip, come up). Lowered, the gun is at a low ready, bottom right, and the torch is
   * carried by the chest; raised, the sights come onto the line of sight and the torch hand goes under the gun hand, its beam on the same point (the
   * Harries hold). Returns true while the torch is in the left hand (its beam is then aimed by this, not by the resting alignment).
   */
  private poseGun(g: GunPose | null, bobX: number, bobY: number, breath: number, m: Multipliers, live: number, dt = 0): boolean {
    const G = this.gun, right = this.hands[0], left = this.leftHand;
    if (!G || !g || g.drawn <= 0) { if (G) G.root.visible = false; if (left) left.root.visible = false; if (right) right.root.visible = true; return false; }
    const k = g.drawn, E = (x: number): number => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };
    if (k < 0.5) {                                                                               // the torch goes down and out of the picture
      const d = E(k / 0.5); this.rig.position.y -= 0.42 * d; this.rig.position.x += 0.04 * d;
      this.rig.rotateX(-0.7 * d); G.root.visible = false; if (left) left.root.visible = false; if (right) right.root.visible = true; return false;
    }
    const u = E((k - 0.5) / 0.5), a = E(g.aim), V = ViewModel.GUN, rv = G.revolver, drop = 0.45 * (1 - u);
    G.root.visible = true; if (right) right.root.visible = false; if (left) left.root.visible = true;
    // the gun: lowered (low ready) and aimed (the rear sight on the line of sight, the sight line along the view), blended
    this.ge.set(V.low.pitch * DEG, V.low.yaw * DEG, V.low.roll * DEG, 'YXZ'); this.gq.setFromEuler(this.ge);
    this.gp.set(V.low.x, V.low.y, V.low.z).sub(this.gp2.copy(rv.grip.centre).applyQuaternion(this.gq));
    this.gp2.subVectors(rv.frontSight, rv.rearSight).normalize(); this.gq2.setFromUnitVectors(this.gp2, this.v.set(0, 0, -1));
    const aimPos = this.v.set(0, -V.below, -V.eye).sub(this.gp2.copy(rv.rearSight).applyQuaternion(this.gq2));
    G.root.position.copy(this.gp).lerp(aimPos, a); G.root.quaternion.copy(this.gq).slerp(this.gq2, a);
    // walking: the low gun bobs with the stride, the raised one much less (the arms take it); drawing, it comes up from below the frame
    G.root.position.x += bobX * (1 - 0.75 * a); G.root.position.y += (bobY + breath) * (1 - 0.6 * a) - drop;
    // the aim's wander and the recoil turn the gun about the hands (the grip)
    this.pivot.copy(rv.grip.centre).applyQuaternion(G.root.quaternion).add(G.root.position);
    const sway = (0.35 + 0.65 * a) * (m.sway > 0 ? 1 : 0.5), flip = V.flip * g.recoil;
    this.ge.set((g.swayPitch * sway + flip) * DEG, -g.swayYaw * sway * DEG, 0, 'YXZ'); this.gq.setFromEuler(this.ge);
    G.root.position.sub(this.pivot).applyQuaternion(this.gq).add(this.pivot); G.root.quaternion.premultiply(this.gq); G.root.position.z += V.back * g.recoil;
    rv.pose(g.hammer, g.trigger, g.crane, g.turn, g.eject, g.chambers); G.finger(g.onTrigger, g.pull); G.flash?.show(g.flash);
    // the torch, in the left hand: carried by the chest, or under the gun hand; its beam on the point the gun looks at
    const T = V.torchLow; this.gp.set(T.x, T.y, T.z); this.pivot.copy(rv.grip.centre).applyQuaternion(G.root.quaternion).add(G.root.position).add(this.gp2.set(V.torchUp.x, V.torchUp.y, V.torchUp.z));
    this.rig.position.copy(this.gp).lerp(this.pivot, a); this.rig.position.x += bobX * (1 - 0.6 * a); this.rig.position.y += (bobY + breath) * (1 - 0.5 * a) - drop;
    this.target.set(0, 0, -CONVERGE_M);
    this.m4.lookAt(this.rig.position, this.target, this.up); this.rig.quaternion.setFromRotationMatrix(this.m4);
    // the two hands are pressed together (Harries), so the torch goes up with the gun's flip: the beam jumps up and comes back down
    this.ge.set(T.pitch * (1 - a) * DEG + (g.swayPitch * 0.6 + flip * 0.75) * a * DEG, T.yaw * (1 - a) * DEG, T.roll * (1 - a) * DEG, 'YXZ'); this.rig.quaternion.multiply(this.gq.setFromEuler(this.ge));
    // the forearms come from the elbows (each turned about its wrist; the hands stay on the gun and the torch)
    this.poseReload(g, dt);
    const EL = ViewModel.ELBOWS; this.scene.updateMatrixWorld(true);
    const lim = 0.9 + 0.8 * this.look.hold;   // in the reload the wrists bend further (the gun tipped up and down in front of the chest)
    if (G.hand) this.forearmTo(G.hand, EL.gunLow, EL.gunUp, a, lim);
    if (left) this.forearmTo(left, EL.torchLow, EL.torchUp, a, lim);
    void live; return true;
  }

  /**
   * Checking and reloading (src/gun/reload.ts, reloadPose.ts): the gun brought in front of the chest and turned for each step, the cylinder
   * swung out, the torch by the cylinder (lighting the chambers) or under the left arm (its beam where the elbow points), the free left hand at
   * work and the loose round in its fingers. Nothing changes outside a reload.
   */
  private poseReload(g: GunPose, dt: number): void {
    const G = this.gun!, rv = G.revolver, rl = g.reload, L = this.look, f = this.freeHand;
    if (!rl || (!rl.active && L.hold <= 0.001 && this.rlPitch === 0)) { if (f) f.root.visible = false; if (this.looseRound) this.looseRound.visible = false; L.hold = 0; return; }
    const R = ViewModel.RELOAD, k = Math.min(1, dt * 7), E = (x: number): number => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };
    // the gun: its grip to the hold's place, turned (from the last frame's step: the hand's places below are worked out on the gun as it is now)
    const h = E(L.hold);
    this.rle.set(this.rlPitch * DEG, R.yaw * DEG, -this.rlRoll * DEG, 'YXZ'); this.rlq.setFromEuler(this.rle);
    this.rlv.set(R.at.x, R.at.y, R.at.z).sub(this.rlv2.copy(rv.grip.centre).applyQuaternion(this.rlq));
    G.root.position.lerp(this.rlv, h); G.root.quaternion.slerp(this.rlq, h);
    // the pocket, below the picture, in the gun's frame as it is held now
    const pk = this.rlv.set(R.pocket.x, R.pocket.y, R.pocket.z).sub(G.root.position).applyQuaternion(this.gq.copy(G.root.quaternion).invert());
    reloadLook(rv, rl, L, pk);
    if (L.hold > 0.001 || rl.active) { this.rlPitch += (L.pitch - this.rlPitch) * k; this.rlRoll += (L.roll - this.rlRoll) * k; } else { this.rlPitch = this.rlRoll = 0; }
    rv.pose(g.hammer, g.trigger, L.crane, g.turn, L.eject, g.chambers);
    // the torch: by the cylinder, then under the arm
    const toView = (p: Vector3, out: Vector3): Vector3 => out.copy(p).applyQuaternion(G.root.quaternion).add(G.root.position);
    if (L.torchNear > 0.001) {
      // the torch hand under the gun's left side, its light thrown forward past the open cylinder (the spill lights the chambers)
      this.rig.position.lerp(toView(L.torchAt, this.rlv), E(L.torchNear));
    }
    if (L.tuck > 0.001) {
      this.rlv.set(R.armpit.x, R.armpit.y, R.armpit.z); this.rig.position.lerp(this.rlv, E(L.tuck));
      this.m4.lookAt(this.rig.position, this.rlv2.set(R.beam.x, R.beam.y, R.beam.z), this.up); this.gq.setFromRotationMatrix(this.m4); this.rig.quaternion.slerp(this.gq, E(L.tuck));
    }
    // the free hand, from the pocket to the gun and back
    if (f) {
      f.root.visible = L.free > 0.02;
      if (f.root.visible) {
        f.setForearm(this.fqq.identity()); f.place(L.hand.fingers, L.hand.back, L.hand.at); f.captureBase(); f.pose({ curl: L.hand.curl });
        this.scene.updateMatrixWorld(true); this.forearmTo(f, R.freeElbow, R.freeElbow, 0, 1.7);
      }
    }
    if (this.looseRound) { this.looseRound.visible = L.round.show; if (L.round.show) this.looseRound.position.copy(L.round.at).sub(this.looseCentre); }
  }
  /** Where the muzzle is now, in the view's camera space (m; the view camera is at the origin looking down -Z): false when the gun is not drawn. */
  muzzleView(out: Vector3): boolean {
    const G = this.gun; if (!G || !G.root.visible) return false;
    G.root.updateMatrixWorld(true); out.copy(G.revolver.muzzle).applyMatrix4(G.root.matrixWorld); return true;
  }
  private readonly fw = new Vector3(); private readonly fe2 = new Vector3(); private readonly fqq = new Quaternion();
  private forearmTo(h: HandRig, low: { x: number; y: number; z: number }, up: { x: number; y: number; z: number }, a: number, limit = 0.9): void {
    const parent = h.root.parent; if (!parent) return;
    h.setForearm(this.fqq.identity()); h.root.updateMatrixWorld(true);
    h.wristWorld(this.fw);
    this.fe2.set(low.x + (up.x - low.x) * a, low.y + (up.y - low.y) * a, low.z + (up.z - low.z) * a).sub(this.fw);   // toward the elbow, view space
    parent.getWorldQuaternion(this.fqq); this.fe2.applyQuaternion(this.fqq.invert());                                   // into the hand's parent's space
    h.aimForearm(this.fe2, limit);
  }
}
