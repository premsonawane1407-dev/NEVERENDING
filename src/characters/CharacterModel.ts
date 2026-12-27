/**
 * A baked character (tools/characters/retopo.mjs): one GLB with LOD0 / LOD1 / LOD2 meshes that share a single material (base colour, normal, metal-roughness).
 * This is the presentation layer only: loading, the street's fog on the material, shadows, and distance LOD. Rig, animation, realism shaders and AI are separate modules.
 */
import { Group, Mesh, MeshStandardMaterial, Vector3, type Camera, type Object3D, type SkinnedMesh } from 'three';
import { patchMaterial } from '../world/materials';
import { applyCharacterLook, type LookHandle } from './CharacterLook';
import { CALM, CHAINSAW, CRYING, DISTRESSED, HOLLOW, HOLLOW_STILL, HUNTER, HumanAnimator, WEEPER, type Style } from './animation/HumanAnimator';
import { SoftTissue } from './realism/SoftTissue';
import { prepareSaw } from '../hunt/splitWelds';
import { applyHollowFace } from './hollowFace/HollowFace';

export const STYLES: Record<string, Style> = { calm: CALM, distressed: DISTRESSED, hunter: HUNTER, chainsaw: CHAINSAW, crying: CRYING, weeper: WEEPER, hollow: HOLLOW, 'hollow-still': HOLLOW_STILL };

export interface CharacterLodRule { /** metres from the camera up to which this level is used */ upTo: number[] }
/** LOD0 close (the face has to hold up), LOD1 medium, LOD2 distant silhouette. */
export const DEFAULT_LOD: CharacterLodRule = { upTo: [9, 28, Infinity] };

export class CharacterModel {
  readonly root = new Group();
  readonly lods: Mesh[] = [];
  readonly material: MeshStandardMaterial;
  private current = -1;
  /** Procedural animation, present when the GLB carries a skeleton (the rigged Huntress states do). */
  readonly animator: HumanAnimator | null;
  /** Volume at bent joints (pose-space correctives on LOD0) and bust / arm / thigh secondary motion; null when the model is not rigged or `soft` is off. */
  readonly soft: SoftTissue | null = null;
  /** The torch / fill / skin / blood shading (CharacterLook.ts); null when switched off with `?nocharlook` (A/B stills). */
  readonly look: LookHandle | null;
  constructor(scene: Object3D, readonly rule: CharacterLodRule = DEFAULT_LOD, style = 'calm', seed = 1, soft = true) {
    this.root.add(scene);
    const found: Array<{ i: number; m: Mesh }> = [];
    scene.traverse((o) => { const m = o as Mesh; const k = /^LOD(\d)$/.exec(o.name); if (m.isMesh && k) found.push({ i: +k[1]!, m }); else if (!k && (o.parent as Mesh | null)?.name && /^LOD(\d)$/.test((o.parent as Mesh).name) && m.isMesh) found.push({ i: +/^LOD(\d)$/.exec((o.parent as Mesh).name)![1]!, m }); });
    found.sort((a, b) => a.i - b.i); for (const f of found) this.lods[f.i] = f.m;
    if (!this.lods[0]) throw new Error('character has no LOD0 mesh');
    this.material = this.lods[0].material as MeshStandardMaterial;
    patchMaterial(this.material, { feature: 'none', fog: 'normal' }); this.material.envMapIntensity = 0.8;
    this.look = typeof location !== 'undefined' && /[?&]nocharlook\b/.test(location.search) ? null : applyCharacterLook(this.material);
    for (const m of this.lods) if (m) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; }   // (skinned later: the bind-pose bounds would be wrong)
    this.select(0);
    // the Hollow: the player's own face picture, if they chose one (hollowFace/HollowFace.ts); placed from the bind pose, so before anything moves a bone
    if (this.material.name === 'hollow' || style.startsWith('hollow')) applyHollowFace(this.material, this.lods.filter((m): m is SkinnedMesh => !!m && (m as SkinnedMesh).isSkinnedMesh), this.root);
    let rigged = false; scene.traverse((o) => { if ((o as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) rigged = true; });
    this.animator = rigged ? new HumanAnimator(this.root, seed) : null; if (this.animator) this.animator.style = { ...(STYLES[style] ?? CALM) };
    // the chainsaw is one surface with her hands, dress and leg: cut it free before anything is baked from the geometry
    if (this.animator?.rig.has('Chainsaw')) for (const m of this.lods) if (m && (m as SkinnedMesh).isSkinnedMesh) prepareSaw(m as SkinnedMesh);
    if (style.startsWith('hollow') || this.material.name === 'hollow') soft = false;   // the Hollow, however he is loaded (?char=hollow too) (tools/characters/hollow.mjs): skin on bone, nothing soft to move, and the correctives are fitted to human bodies
    if (this.animator && soft) {   // built now, while the bones are still in the bind pose
      const skinned = this.lods.filter((m): m is SkinnedMesh => !!m && (m as SkinnedMesh).isSkinnedMesh);
      if (skinned[0]) this.soft = new SoftTissue(this.root, this.animator.rig, { lod0: skinned[0], all: skinned, material: this.material, grip: !!STYLES[style]?.grip });
    }
  }
  setStyle(name: string): void { if (this.animator) this.animator.style = { ...(STYLES[name] ?? CALM) }; }
  /** Ease into another style over about `seconds` (the hands rise to the face, the breathing quickens...) instead of switching at once. */
  blendStyle(name: string, seconds = 1.2): void { this.animator?.blendTo({ ...(STYLES[name] ?? CALM) }, seconds); }
  /** Show one level of detail. */
  select(i: number): void { if (i === this.current) return; this.current = i; this.lods.forEach((m, k) => { if (m) m.visible = k === i; }); }
  /** Pick the level from the distance to the camera (with a little hysteresis so a character on a boundary does not flicker). */
  update(camera: Camera, dt = 0, gaze = true): void {
    const d = this.root.getWorldPosition(tmp).distanceTo(camera.position); let k = 0; const h = 1.06;
    while (k < this.rule.upTo.length - 1 && d > this.rule.upTo[k]! * (this.current > k ? 1 / h : h)) k++;
    this.select(Math.min(k, this.lods.length - 1));
    if (this.animator && dt > 0) { this.animator.gaze = gaze && d < 30 ? camera.getWorldPosition(gazeTmp) : null; this.animator.update(dt); this.soft?.update(dt, this.current === 0); }
  }
  /** Step the animation in fixed 1/60 s steps until its clock reads `t` (deterministic stills: the loop is paused there, so nothing else would tick it). */
  advanceTo(camera: Camera, t: number): void {
    const a = this.animator; if (!a) return; a.gaze = camera.getWorldPosition(gazeTmp);
    if (a.time > t) return; while (a.time < t - 1e-6) { const dt = Math.min(1 / 60, t - a.time); a.update(dt); this.soft?.update(dt, true); }
  }
  get triangles(): number { const m = this.lods[this.current]; return m ? (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3 : 0; }
  dispose(): void { for (const m of this.lods) if (m) m.geometry.dispose(); const mat = this.material; for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap'] as const) mat[k]?.dispose(); mat.dispose(); }
}
const tmp = new Vector3(), gazeTmp = new Vector3();
