/**
 * The survivor: "Realistic Female" by Biviyt (CC BY-SA 4.0, converted by tools/characters/prey.mjs) walking and running on the same animator as the Huntress, a
 * torch in her right hand, crouching when she hides and going over backwards when the saw takes her. She is who you hunt when you play as the Huntress (her torch
 * is then a light of her own in the street's air) and who you are in the third-person view (PlayerBody moves the game's flashlight into her hand instead).
 */
import { CircleGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from 'three';
import { CALM, HumanAnimator, type Style } from '../characters/animation/HumanAnimator';
import { solveLeg, solveTwoBone } from '../characters/animation/LegIK';
import type { RigBones } from '../characters/animation/RigBones';
import type { AtmosphereSystem } from '../atmosphere/AtmosphereSystem';
import type { AtmoLight } from '../atmosphere/types';
import { applyCharacterLook, characterLookEnvironment, type LookHandle, type LookParams } from '../characters/CharacterLook';
import { patchMaterial } from '../world/materials';
import { addDitherFade, type FadeUniform } from '../characters/DitherFade';
import type { Acting } from '../player/acting';
import { bodyLook, paleness, type BodyLook } from '../player/look';
import { barrelRadius, beamPitch, GRIP, gripPoint, handOnForearm, layThumb, seatBarrel, solveArm, wrapFinger, wristFor, type V3 } from '../player/torchGrip';
import type { PreyState } from './Prey';

export interface FigureState { x: number; y: number; z: number; yaw: number; speed: number; state: PreyState; t: number; torch: boolean; /** 0..1 how far under a lit streetlamp */ lamp?: number; /** where the torch arm points (default: straight ahead, a little down) */ aim?: { yaw: number; pitch: number }; backwards?: boolean; /** how they are carrying themselves (player/acting.ts): the one you play; without it they simply walk */ acting?: Acting }
export interface FigureOptions { /** false: no light of her own */ lights?: boolean; /** the characters' torch / fill / rim shading, so that she reads in the dark */ look?: Partial<LookParams>; /** follow the time of day (player/look.ts) */ calibrated?: boolean; build?: 'male' }

/** how bright a texture's colours are (linear; the brighter half of it, so that the unused black parts of the sheet do not count) */
function brightness(material: MeshStandardMaterial): number {
  const image = material.map?.image as CanvasImageSource | undefined; const tint = material.color.r * 0.2126 + material.color.g * 0.7152 + material.color.b * 0.0722;
  if (!image) return tint;
  const ctx = new OffscreenCanvas(16, 16).getContext('2d', { willReadFrequently: true }); if (!ctx) return tint;
  ctx.drawImage(image, 0, 0, 16, 16); const d = ctx.getImageData(0, 0, 16, 16).data, v: number[] = [];
  for (let i = 0; i < d.length; i += 4) v.push(((0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255) ** 2.2);
  v.sort((a, b) => a - b); return tint * (v.slice(v.length / 2).reduce((s, x) => s + x, 0) / (v.length / 2));
}

/** a man's frightened walk: a wider track, quieter hips, arms held a little further off a broader chest */
const MALE: Partial<Style> = { armDrop: 77, gait: { narrow: 0.13, track: 0.11, cross: 0, hipIn: 0.4, sway: 0.015, limp: 0 } };

/** a frightened person, not a catwalk: an ordinary track, no crossing steps, shoulders up, breathing hard */
const SCARED: Style = { ...CALM, breathHz: 0.4, breathDepth: 1.5, sway: 0.5, tension: 0.6, slump: 0.15, elbow: 22, gait: { narrow: 0.1, track: 0.09, cross: 0, hipIn: 1, sway: 0.016, limp: 0 }, runGait: { lean: 13 } };

const ease = (v: number, to: number, rate: number, dt: number): number => v + (to - v) * (1 - Math.exp(-rate * dt));

export class SurvivorFigure {
  readonly root = new Group();
  private readonly tumble = new Group();
  private readonly anim: HumanAnimator;
  private readonly foot = { Left: new Vector3(), Right: new Vector3() };
  private readonly torch = new Group(); private readonly lens: Mesh;
  private readonly beam: AtmoLight | null = null; private readonly spill: AtmoLight | null = null;
  /** the lens of the torch in her hand, in the world, as of the last update */
  readonly torchHead = new Vector3();
  /** which way the torch in their hand points, in the world, as of the last update */
  readonly torchDir = new Vector3(0, 0, 1);
  private readonly own: Array<{ dispose(): void }> = [];
  /** 1 drawn .. 0 gone, as a screen-door dither (characters/DitherFade.ts): the third-person camera thins her out when it is pushed in close; her shadow stays */
  readonly fade: FadeUniform = { value: 1 };
  private readonly shaded: Array<{ material: MeshStandardMaterial; base: Color; pale: number; look: LookHandle }> = []; private shade: BodyLook = { fill: -1, rim: -1, tint: -1 };
  private readonly calibrated: boolean;
  /** their own copy of the style, so that what one is feeling does not reach the others */
  private readonly mood: Style = { ...SCARED, gait: { ...SCARED.gait }, runGait: { ...SCARED.runGait } };
  private acting: Acting | null = null; private readonly eyes = new Vector3(); private readonly here = new Vector3(); private readonly there = new Vector3();
  private crouch = 0; private fall = 0; private yaw = 0; private armYaw = 0; private armPitch = -0.12;
  private readonly at = new Vector3(); private readonly dir = new Vector3(); private readonly a = new Vector3(); private readonly b = new Vector3();
  /** the hand's bind rotation against the model's (so a world orientation built from the rig's T-pose axes can be given to the bone), its length to the knuckles, the arm's two lengths */
  private readonly handBind = new Quaternion(); private knuckle = 0.09; private lower = 0.26; private upper = 0.28; private twist = 0; private readonly fingered: boolean;
  /** set by the pose each frame the hand holds the torch: where its barrel's middle is and which way it points */
  private gripped = false; private readonly gripAt = new Vector3(); private readonly gripDir = new Vector3();
  private readonly q = new Quaternion(); private readonly q2 = new Quaternion(); private readonly m4 = new Matrix4(); private readonly c = new Vector3(); private readonly up = new Vector3(0, 1, 0);

  /** for the studio: who they look at, and settling the hair after a jump */
  get animator(): HumanAnimator { return this.anim; }

  /** `model` is the loaded survivor.glb (its scene); it is drawn under `parent` until `dispose`. */
  constructor(model: Object3D, parent: Object3D, private readonly atmosphere: AtmosphereSystem, options: FigureOptions = {}) {
    model.traverse((o) => {
      const m = o as Mesh; if (!m.isMesh) return; m.castShadow = true; m.frustumCulled = false;
      const mat = m.material as MeshStandardMaterial; patchMaterial(mat, { feature: 'none', fog: 'normal' });
      if (options.look) { const look = applyCharacterLook(mat, options.look); if (options.calibrated) this.shaded.push({ material: mat, base: mat.color.clone(), pale: paleness(brightness(mat)), look }); }
      addDitherFade(mat, this.fade);
      this.own.push(m.geometry, mat); for (const t of [mat.map, mat.normalMap]) if (t) this.own.push(t);
    });
    this.calibrated = !!options.calibrated;
    if (options.build === 'male') Object.assign(this.mood, MALE, { gait: { ...MALE.gait } });
    this.tumble.add(model); this.root.add(this.tumble);
    this.anim = new HumanAnimator(model, 5); this.anim.style = this.mood;
    this.anim.rig.update(); for (const s of ['Left', 'Right'] as const) model.worldToLocal(this.anim.rig.worldPos(`${s}Foot`, this.foot[s]));
    this.anim.overlay = (rig) => this.pose(rig, model);
    // measured from the bind pose: the rig's joints are world-aligned there, so the hand bone's world rotation is the model's times this
    { const rig = this.anim.rig, keep = [...rig.bones.values()].map((b) => b.quaternion.clone()); rig.reset(); rig.update();
      model.getWorldQuaternion(this.q); this.handBind.copy(this.q.invert().multiply(rig.get('RightHand').getWorldQuaternion(this.q2)));
      const p = (n: string): Vector3 => rig.worldPos(n, new Vector3());
      this.fingered = rig.has('RightHandMiddle1') && rig.has('RightHandThumb1');
      if (this.fingered) this.knuckle = p('RightHand').distanceTo(p('RightHandMiddle1'));
      this.upper = p('RightArm').distanceTo(p('RightForeArm')); this.lower = p('RightForeArm').distanceTo(p('RightHand'));
      [...rig.bones.values()].forEach((b, i) => b.quaternion.copy(keep[i]!)); rig.update(); }
    const metal = new MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.4, metalness: 0.6 }), glow = new MeshBasicMaterial({ color: new Color(6, 5.4, 4.2) });
    patchMaterial(metal, { feature: 'none', fog: 'normal' }); patchMaterial(glow, { feature: 'none', fog: 'normal' }); addDitherFade(metal, this.fade); addDitherFade(glow, this.fade);
    const barrel = new CylinderGeometry(0.026, 0.019, 0.17, 24), disc = new CircleGeometry(0.02, 24);                  // (flat, so that it only glows seen from the front)
    const body = new Mesh(barrel, metal); body.rotation.x = Math.PI / 2; this.lens = new Mesh(disc, glow); this.lens.position.z = 0.0855;
    this.torch.add(body, this.lens); this.root.add(this.torch); this.own.push(barrel, disc, metal, glow);
    this.root.name = 'survivor'; parent.add(this.root);
    if (options.lights === false) return;
    this.beam = atmosphere.addLight({ kind: 'spot', position: this.at, color: new Color(1, 0.94, 0.82), intensity: 75, range: 30, innerAngle: 0.12, outerAngle: 0.45, decay: 1.3, coreRadius: 0.4 });
    this.spill = atmosphere.addLight({ kind: 'point', position: this.at, color: new Color(1, 0.9, 0.74), intensity: 2.2, range: 4 });
  }

  /** swing a bone part of the way (`w`) from where it points now to (lx, ly, lz) in their own frame */
  private lay(rig: RigBones, bone: string, child: string, lx: number, ly: number, lz: number, w: number): void {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    rig.update(); rig.worldPos(bone, this.here); rig.worldPos(child, this.there).sub(this.here).normalize();
    rig.aim(bone, child, this.there.lerp(this.here.set(lx * cos + lz * sin, ly, -lx * sin + lz * cos).normalize(), w));
  }

  /** after the walk: the torch arm held out ahead, the crouch of hiding, arms flung as they go down */
  private pose(rig: RigBones, model: Object3D): void {
    this.gripped = false;
    const c = this.crouch, f = this.fall, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    if (c > 0.001) {
      rig.get('Hips').position.y -= 0.42 * c; rig.add('Spine', 16 * c, 0, 0); rig.add('Spine1', 12 * c, 0, 0); rig.add('Neck', -10 * c, 0, 0); rig.add('Head', -12 * c, 0, 0); rig.update();
      for (const s of ['Left', 'Right'] as const) solveLeg(rig, s, model.localToWorld(this.a.copy(this.foot[s])), this.b.set(sin, 0, cos), 0);      // feet stay, knees go forward
    }
    if (f > 0) { rig.add('LeftArm', 0, 0, 60 * f); rig.add('RightArm', 0, 0, -60 * f); rig.add('Head', -18 * f, 0, 0); return; }
    // upper body into the run, the turn and the start and stop
    const m = this.acting; if (m) { rig.add('Spine', m.lean * 0.45, 0, -m.bank * 0.45); rig.add('Spine1', m.lean * 0.3, 0, -m.bank * 0.3); rig.add('Spine2', m.lean * 0.25, 0, -m.bank * 0.25); rig.update(); }
    // the chest turns toward where the torch points, later and less than the arm (eyes, then head, then trunk); the feet come round only when it stays (chase.faceStep)
    if (this.twist) { const t = (this.twist * 180) / Math.PI; rig.add('Spine', 0, t * 0.3, 0); rig.add('Spine1', 0, t * 0.35, 0); rig.add('Spine2', 0, t * 0.35, 0); rig.update(); }
    // the torch arm (player/torchGrip.ts): a hammer grip, the wrist bent toward the little finger, the elbow bent and the hand in front of the hip, the forearm angled
    // down from the beam. Running, the arm pumps with the stride and the light swings with it. (-cos, sin) is their right hand side.
    const t = this.anim.time, shake = 1 + 3 * (m?.tremble ?? 0), p = m?.pump ?? 0, stride = Math.sin((this.anim.armSwing('Right') * Math.PI) / 180);
    const wy = m ? (0.024 * Math.sin(t * 1.9) + 0.012 * Math.sin(t * 4.3 + 1)) * shake : 0, wp = m ? (0.018 * Math.sin(t * 2.6 + 2) + 0.009 * Math.sin(t * 5.1)) * shake : 0;   // a hand is never quite still
    const tr = m?.tremble ?? 0, tremor = tr > 0 ? (0.006 * Math.sin(t * 59.7) + 0.004 * Math.sin(t * 68.3 + 2)) * tr : 0;   // an 8 - 12 Hz shake on top when frightened (enhanced physiological tremor)
    const raise = p > 0.001 ? 0.5 + 0.5 * (1 - p) * ((m?.raise ?? 0.5) - 0.5) * 2 : m?.raise ?? 0.5;
    const yaw = this.armYaw + wy + tremor, pitch = Math.max(-0.7, Math.min(0.75, beamPitch(raise, this.armPitch) + wp + tremor * 0.8 + p * (0.28 * stride - 0.12)));
    const aim = this.dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), right = this.b.set(-cos, 0, sin), flat = this.c.set(Math.sin(this.armYaw), 0, Math.cos(this.armYaw));
    rig.update(); const S = rig.worldPos('RightArm', this.here);
    const W = wristFor(raise, S, flat, right, this.up, this.armPitch);
    if (p > 0.001) { const k = p; W.x += flat.x * (0.1 + 0.12 * stride) * k; W.z += flat.z * (0.1 + 0.12 * stride) * k; W.y += (0.1 + 0.04 * stride) * k; }
    // the arm: a two-bone solve with the elbow down, out and a little back, then the hand turned on the forearm for the least wrist strain
    const P = GRIP.pole, pole = { x: -this.up.x * P.down + right.x * P.out - flat.x * P.back, y: -P.down, z: right.z * P.out - flat.z * P.back };
    const arm = solveArm(S, W, this.upper, this.lower, pole);
    rig.aim('RightArm', 'RightForeArm', this.a.set(arm.elbow.x - S.x, arm.elbow.y - S.y, arm.elbow.z - S.z));
    rig.update(); const E = rig.worldPos('RightForeArm', this.there);
    rig.aim('RightForeArm', 'RightHand', this.a.set(arm.wrist.x - E.x, arm.wrist.y - E.y, arm.wrist.z - E.z));
    rig.update(); rig.worldPos('RightHand', this.at);
    const hf = handOnForearm(aim, { x: this.at.x - E.x, y: this.at.y - E.y, z: this.at.z - E.z }); aim.set(hf.barrel.x, hf.barrel.y, hf.barrel.z);
    // the hand: its world rotation from the frame (bind axes: fingers -x, back +y, thumb +z), then made local to the forearm
    const hand = rig.get('RightHand');
    this.m4.makeBasis(this.a.set(-hf.fingers.x, -hf.fingers.y, -hf.fingers.z), this.at.set(hf.back.x, hf.back.y, hf.back.z), this.eyes.set(hf.thumb.x, hf.thumb.y, hf.thumb.z));
    this.q.setFromRotationMatrix(this.m4).multiply(this.handBind); hand.parent!.getWorldQuaternion(this.q2); hand.quaternion.copy(this.q2.invert().multiply(this.q));
    if (this.fingered) {
      // fingers: the barrel seated in the palm under the real knuckles, then each finger wrapped onto its surface and the thumb laid along the top (torchGrip.ts)
      for (const n of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let i = 1; i <= 3; i++) rig.set(`RightHand${n}${i}`, 0, 0, 0);
      rig.update();
      const P = (n: string): Vector3 => rig.worldPos(n, new Vector3());
      const r = barrelRadius(-GRIP.ahead), axisAt = seatBarrel(['Index', 'Middle', 'Ring', 'Pinky'].map((n) => P(`RightHand${n}1`)), hf, r);
      const V = (p: V3): Vector3 => new Vector3(p.x, p.y, p.z);
      for (const n of ['Index', 'Middle', 'Ring', 'Pinky']) {
        const b = `RightHand${n}`, k1 = P(`${b}1`), k2 = P(`${b}2`), k3 = P(`${b}3`), l1 = k3.distanceTo(k2);
        const [p1, p2, p3] = wrapFinger(k1, axisAt, aim, hf.fingers, [k2.distanceTo(k1), l1, l1 * GRIP.seat.tip], r);
        rig.aim(`${b}1`, `${b}2`, V(p1).sub(k1)); rig.aim(`${b}2`, `${b}3`, V(p2).sub(P(`${b}2`)));
        const j2 = P(`${b}2`), j3 = P(`${b}3`); rig.swing(`${b}3`, j3.clone().sub(j2), V(p3).sub(j3));
      }
      const t1 = P('RightHandThumb1'), t2 = P('RightHandThumb2'), t3 = P('RightHandThumb3'), tl = t3.distanceTo(t2);
      const [q1, q2, q3] = layThumb(t1, axisAt, aim, hf.back, this.up, r, [t2.distanceTo(t1), tl, tl * GRIP.seat.tip]);
      rig.aim('RightHandThumb1', 'RightHandThumb2', V(q1).sub(t1)); rig.aim('RightHandThumb2', 'RightHandThumb3', V(q2).sub(P('RightHandThumb2')));
      const h2 = P('RightHandThumb2'), h3 = P('RightHandThumb3'); rig.swing('RightHandThumb3', h3.clone().sub(h2), V(q3).sub(h3));
      this.gripAt.set(axisAt.x, axisAt.y, axisAt.z).addScaledVector(aim, GRIP.ahead);
    } else { rig.update(); hand.getWorldPosition(this.at); const g = gripPoint(this.at, hf, this.knuckle); this.gripAt.set(g.x, g.y, g.z).addScaledVector(aim, GRIP.ahead); }
    this.gripDir.copy(aim); this.gripped = true;
    if (m) {
      if (m.guard > 0.01) { this.lay(rig, 'LeftArm', 'LeftForeArm', 0.2, -0.86, 0.32, m.guard); this.lay(rig, 'LeftForeArm', 'LeftHand', -0.74, 0.56, 0.36, m.guard); }
      if (m.clutch > 0.01) { this.lay(rig, 'LeftArm', 'LeftForeArm', 0.26, -0.95, -0.04, m.clutch); this.lay(rig, 'LeftForeArm', 'LeftHand', -0.74, -0.1, 0.56, m.clutch); }
    }
    // the free hand out to something (a door's handle, player/locomotion/DoorReach.ts): the arm solved to it, blended in by `reach.weight`; the elbow out and down
    const R = this.reach; if (R.weight > 0.01 && rig.has('LeftHand')) {
      rig.update(); const arm = rig.get('LeftArm'), fore = rig.get('LeftForeArm'), hand = rig.get('LeftHand'), qa = arm.quaternion.clone(), qf = fore.quaternion.clone(), qh = hand.quaternion.clone();
      this.b.set(0.7, -0.55, -0.2).applyAxisAngle(this.up, this.yaw);                                     // her left is +x in her own frame
      solveTwoBone(rig, 'LeftArm', 'LeftForeArm', 'LeftHand', this.a.set(R.x, R.y, R.z), this.b);
      rig.add('LeftHand', 0, 0, -35);                                                                       // the wrist bent back a little: the palm to the door
      const w = R.weight; arm.quaternion.copy(qa.slerp(arm.quaternion.clone(), w)); fore.quaternion.copy(qf.slerp(fore.quaternion.clone(), w)); hand.quaternion.copy(qh.slerp(hand.quaternion.clone(), w)); rig.update();
    }
  }
  /** her free (left) hand reaching to a point (world), with this much of the arm (0 = not at all); set each frame by whoever drives it */
  readonly reach = { x: 0, y: 0, z: 0, weight: 0 };

  /** match the light they are standing in */
  private calibrate(torch: boolean, lamp: number): void {
    const l = bodyLook(characterLookEnvironment(), torch, lamp), was = this.shade;
    if (Math.abs(l.fill - was.fill) < 0.01 && Math.abs(l.rim - was.rim) < 0.003 && Math.abs(l.tint - was.tint) < 0.003) return;
    this.shade = l;
    for (const s of this.shaded) { s.material.color.copy(s.base).multiplyScalar(1 + (l.tint - 1) * s.pale); s.look.params.fill = l.fill; s.look.params.rim = l.rim; s.look.sync(); }
  }

  update(dt: number, s: FigureState): void {
    if (this.calibrated) this.calibrate(s.torch, s.lamp ?? 0);
    this.root.visible = s.state !== 'inside';
    this.root.position.set(s.x, s.y, s.z); this.root.rotation.y = s.yaw; this.yaw = s.yaw;
    this.armYaw = s.aim?.yaw ?? s.yaw; this.armPitch = s.aim?.pitch ?? -0.12; this.anim.backwards = !!s.backwards;
    this.crouch = ease(this.crouch, s.state === 'hide' && s.speed < 0.4 ? 1 : 0, 6, dt);
    this.fall = s.state === 'down' ? Math.min(1, this.fall + dt / 0.7) : 0;
    const m = this.acting = s.state === 'down' ? null : s.acting ?? null;
    if (m) {
      const st = this.mood; st.breathHz = m.breathHz; st.breathDepth = m.breathDepth; st.tension = m.tension; st.tremble = m.tremble; st.slump = m.slump; st.elbow = m.elbow; st.sway = m.sway;
      st.gait!.limp = m.limp; st.runGait!.limp = m.limp * 0.8;
    }
    const f = this.fall * this.fall; this.tumble.rotation.x = -(Math.PI / 2) * f; this.tumble.position.y = 0.12 * f;      // over backwards
    this.root.updateMatrixWorld(true);
    this.anim.speed = m && s.speed < 0.05 ? m.step : s.speed;
    // the trunk takes a share of a look aside, slower than the arm (Land 2004: eyes, then head, then trunk); falling or hiding, it squares up
    const aside = Math.atan2(Math.sin(this.armYaw - s.yaw), Math.cos(this.armYaw - s.yaw)), twistTo = m && this.crouch < 0.5 ? Math.max(-0.6, Math.min(0.6, aside * 0.45)) : 0;
    this.twist = ease(this.twist, twistTo, 4, dt);
    if (m) {
      // the head goes where the player looks, and off on its own now and then
      const rel = Math.max(-1.35, Math.min(1.35, Math.atan2(Math.sin(this.armYaw - s.yaw), Math.cos(this.armYaw - s.yaw)) + m.lookYaw)), up = this.armPitch + m.lookPitch;
      this.anim.rig.worldPos('Head', this.eyes); this.eyes.x += Math.sin(s.yaw + rel) * Math.cos(up) * 4; this.eyes.y += Math.sin(up) * 4; this.eyes.z += Math.cos(s.yaw + rel) * Math.cos(up) * 4; this.anim.gaze = this.eyes;
    }
    this.anim.update(dt);
    // the torch sits in the hand and points the way they face, tipped a little down (dropped with them when they fall)
    this.root.updateMatrixWorld(true);
    if (this.gripped) {                                                                // in the fist, pointing where the hand points it
      this.at.copy(this.gripAt); this.dir.copy(this.gripDir);
    } else {                                                                           // falling: it goes with the hand as it was
      const lift = Math.max(-0.7, Math.min(0.75, this.armPitch));
      this.anim.rig.worldPos('RightHand', this.at); this.dir.set(Math.sin(this.armYaw) * Math.cos(lift), Math.sin(lift), Math.cos(this.armYaw) * Math.cos(lift)); this.at.addScaledVector(this.dir, 0.08);
    }
    this.torchHead.copy(this.at).addScaledVector(this.dir, 0.0855); this.torchDir.copy(this.dir);
    this.torch.position.copy(this.root.worldToLocal(this.a.copy(this.at)));
    this.root.getWorldQuaternion(this.q2).invert(); this.torch.quaternion.setFromUnitVectors(this.a.set(0, 0, 1), this.b.copy(this.dir).applyQuaternion(this.q2)); this.lens.visible = s.torch;
    if (!this.beam || !this.spill) return;
    this.beam.position.copy(this.at).addScaledVector(this.dir, 0.1); this.beam.direction.copy(this.dir); this.spill.position.copy(this.at).addScaledVector(this.dir, 0.3);
    this.beam.enabled = this.spill.enabled = s.torch && this.root.visible;
  }

  dispose(): void { if (this.beam) this.atmosphere.removeLight(this.beam); if (this.spill) this.atmosphere.removeLight(this.spill); for (const o of this.own) o.dispose(); this.own.length = 0; this.root.removeFromParent(); }
}
