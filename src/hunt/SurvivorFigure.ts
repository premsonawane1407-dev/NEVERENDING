/**
 * The one you hunt, as she looks: "Realistic Female" by Biviyt (CC BY-SA 4.0, converted by tools/characters/prey.mjs) walking and running on the same animator as
 * the Huntress, a torch in her right hand, crouching when she hides and going over backwards when the saw takes her. The torch is a real light in the street's air.
 */
import { Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3, type Object3D } from 'three';
import { CALM, HumanAnimator, type Style } from '../characters/animation/HumanAnimator';
import { solveLeg } from '../characters/animation/LegIK';
import type { RigBones } from '../characters/animation/RigBones';
import type { AtmosphereSystem } from '../atmosphere/AtmosphereSystem';
import type { AtmoLight } from '../atmosphere/types';
import { patchMaterial } from '../world/materials';
import type { PreyState } from './Prey';

export interface FigureState { x: number; y: number; z: number; yaw: number; speed: number; state: PreyState; t: number; torch: boolean }

/** a frightened person, not a catwalk: an ordinary track, no crossing steps, shoulders up, breathing hard */
const SCARED: Style = { ...CALM, breathHz: 0.4, breathDepth: 1.5, sway: 0.5, tension: 0.6, slump: 0.15, elbow: 22, gait: { narrow: 0.1, track: 0.09, cross: 0, hipIn: 1, sway: 0.016, limp: 0 }, runGait: { lean: 13 } };

const ease = (v: number, to: number, rate: number, dt: number): number => v + (to - v) * (1 - Math.exp(-rate * dt));

export class SurvivorFigure {
  readonly root = new Group();
  private readonly tumble = new Group();
  private readonly anim: HumanAnimator;
  private readonly foot = { Left: new Vector3(), Right: new Vector3() };
  private readonly torch = new Group(); private readonly lens: Mesh;
  private readonly beam: AtmoLight; private readonly spill: AtmoLight;
  private readonly own: Array<{ dispose(): void }> = [];
  private crouch = 0; private fall = 0; private yaw = 0;
  private readonly at = new Vector3(); private readonly dir = new Vector3(); private readonly a = new Vector3(); private readonly b = new Vector3();

  /** `model` is the loaded survivor.glb (its scene); it is drawn under `parent` until `dispose`. */
  constructor(model: Object3D, parent: Object3D, private readonly atmosphere: AtmosphereSystem) {
    model.traverse((o) => {
      const m = o as Mesh; if (!m.isMesh) return; m.castShadow = true; m.frustumCulled = false;
      const mat = m.material as MeshStandardMaterial; patchMaterial(mat, { feature: 'none', fog: 'normal' });
      this.own.push(m.geometry, mat); for (const t of [mat.map, mat.normalMap]) if (t) this.own.push(t);
    });
    this.tumble.add(model); this.root.add(this.tumble);
    this.anim = new HumanAnimator(model, 5); this.anim.style = SCARED;
    this.anim.rig.update(); for (const s of ['Left', 'Right'] as const) model.worldToLocal(this.anim.rig.worldPos(`${s}Foot`, this.foot[s]));
    this.anim.overlay = (rig) => this.pose(rig, model);
    const metal = new MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.4, metalness: 0.6 }), glow = new MeshBasicMaterial({ color: new Color(6, 5.4, 4.2) });
    patchMaterial(metal, { feature: 'none', fog: 'normal' }); patchMaterial(glow, { feature: 'none', fog: 'normal' });
    const barrel = new CylinderGeometry(0.026, 0.019, 0.17, 12), disc = new SphereGeometry(0.022, 10, 8);
    const body = new Mesh(barrel, metal); body.rotation.x = Math.PI / 2; this.lens = new Mesh(disc, glow); this.lens.position.z = 0.09;
    this.torch.add(body, this.lens); this.root.add(this.torch); this.own.push(barrel, disc, metal, glow);
    this.root.name = 'survivor'; parent.add(this.root);
    this.beam = atmosphere.addLight({ kind: 'spot', position: this.at, color: new Color(1, 0.94, 0.82), intensity: 75, range: 30, innerAngle: 0.12, outerAngle: 0.45, decay: 1.3, coreRadius: 0.4 });
    this.spill = atmosphere.addLight({ kind: 'point', position: this.at, color: new Color(1, 0.9, 0.74), intensity: 2.2, range: 4 });
  }

  /** after the walk: the torch arm held out ahead, the crouch of hiding, arms flung as they go down */
  private pose(rig: RigBones, model: Object3D): void {
    const c = this.crouch, f = this.fall, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    if (c > 0.001) {
      rig.get('Hips').position.y -= 0.42 * c; rig.add('Spine', 16 * c, 0, 0); rig.add('Spine1', 12 * c, 0, 0); rig.add('Neck', -10 * c, 0, 0); rig.add('Head', -12 * c, 0, 0); rig.update();
      for (const s of ['Left', 'Right'] as const) solveLeg(rig, s, model.localToWorld(this.a.copy(this.foot[s])), this.b.set(sin, 0, cos), 0);      // feet stay, knees go forward
    }
    if (f > 0) { rig.add('LeftArm', 0, 0, 60 * f); rig.add('RightArm', 0, 0, -60 * f); rig.add('Head', -18 * f, 0, 0); return; }
    // the upper arm down and a little forward, the forearm out ahead: (-cos, sin) is their right hand side
    rig.aim('RightArm', 'RightForeArm', this.a.set(sin * 0.4 - cos * 0.14, -0.9, cos * 0.4 + sin * 0.14));
    rig.aim('RightForeArm', 'RightHand', this.a.set(sin * 0.96, -0.12, cos * 0.96));
  }

  update(dt: number, s: FigureState): void {
    this.root.visible = s.state !== 'inside';
    this.root.position.set(s.x, s.y, s.z); this.root.rotation.y = s.yaw; this.yaw = s.yaw;
    this.crouch = ease(this.crouch, s.state === 'hide' && s.speed < 0.4 ? 1 : 0, 6, dt);
    this.fall = s.state === 'down' ? Math.min(1, this.fall + dt / 0.7) : 0;
    const f = this.fall * this.fall; this.tumble.rotation.x = -(Math.PI / 2) * f; this.tumble.position.y = 0.12 * f;      // over backwards
    this.root.updateMatrixWorld(true);
    this.anim.speed = s.speed; this.anim.update(dt);
    // the torch sits in the hand and points the way they face, tipped a little down (dropped with them when they fall)
    this.root.updateMatrixWorld(true); this.anim.rig.worldPos('RightHand', this.at); this.dir.set(Math.sin(s.yaw), -0.14, Math.cos(s.yaw)).normalize();
    this.at.addScaledVector(this.dir, 0.08);
    this.torch.position.copy(this.root.worldToLocal(this.a.copy(this.at))); this.torch.rotation.set(0.14, 0, 0); this.lens.visible = s.torch;
    this.beam.position.copy(this.at).addScaledVector(this.dir, 0.1); this.beam.direction.copy(this.dir); this.spill.position.copy(this.at).addScaledVector(this.dir, 0.3);
    this.beam.enabled = this.spill.enabled = s.torch && this.root.visible;
  }

  dispose(): void { this.atmosphere.removeLight(this.beam); this.atmosphere.removeLight(this.spill); for (const o of this.own) o.dispose(); this.own.length = 0; this.root.removeFromParent(); }
}
