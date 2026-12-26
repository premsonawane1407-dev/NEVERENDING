/**
 * Puts baked characters into the world for look-dev and (later) for the encounter system: lazy loading by name, one visible at a time, placement on the ground facing a point,
 * distance LOD each frame. The Huntress states are `huntress_calm`, `huntress_hunter`, `huntress_chainsaw`, `huntress_crying` (assets/characters/*.glb).
 */
import { Group, type Camera, type Scene, type Vector3 } from 'three';
import type { AssetLoader } from '../assets/Loader';
import { CharacterModel } from './CharacterModel';

export class CharacterStage {
  readonly anchor = new Group(); private readonly models = new Map<string, CharacterModel>(); private active: CharacterModel | null = null; activeName: string | null = null;
  /** The head follows the camera (look-dev, a character who has noticed the player); off for one who is looking where she is going. */
  gaze = true;
  constructor(private readonly loader: AssetLoader, scene: Scene) { this.anchor.name = 'character-stage'; scene.add(this.anchor); }
  /** Load (once) and show `name`; every other character is hidden. */
  async show(name: string, style = name.includes('chainsaw') ? 'chainsaw' : name.includes('hunter') ? 'hunter' : name.includes('crying') ? 'crying' : 'calm'): Promise<CharacterModel> {
    let m = this.models.get(name); if (!m) { m = new CharacterModel(await this.loader.character(name), undefined, style); this.models.set(name, m); this.anchor.add(m.root); }
    this.active = m; this.activeName = name; for (const v of this.models.values()) v.root.visible = v === m; return m;
  }
  /** Load a character and make its model now, without showing it or hiding the one shown (so showing it later is instant). */
  async preload(name: string, style = name.includes('chainsaw') ? 'chainsaw' : name.includes('hunter') ? 'hunter' : name.includes('crying') ? 'crying' : 'calm'): Promise<void> {
    if (this.models.has(name)) return; const m = new CharacterModel(await this.loader.character(name), undefined, style); if (this.models.has(name)) return;
    this.models.set(name, m); m.root.visible = this.activeName === name; this.anchor.add(m.root);
  }
  /** A character built by the caller (her with the separate saw, src/hunt/armSaw.ts): shown by `show(name)` like any other. */
  add(name: string, model: CharacterModel): void { this.models.set(name, model); this.anchor.add(model.root); model.root.visible = this.activeName === name; }
  /** a character file's scene, not yet made into a model (for the caller to change first) */
  scene(name: string): ReturnType<AssetLoader['character']> { return this.loader.character(name); }
  hide(): void { this.active = null; this.activeName = null; for (const v of this.models.values()) v.root.visible = false; }
  /** Feet at (x, y, z), turned to face `towards` (the model's front is +z). */
  place(x: number, y: number, z: number, towards: Vector3): void { this.anchor.position.set(x, y, z); this.anchor.lookAt(towards.x, y, towards.z); this.anchor.updateMatrixWorld(true); }
  /** Deterministic stills: run the active character's animation to clock time `t`. */
  advanceTo(camera: Camera, t: number): void { this.active?.advanceTo(camera, t); }
  /** Feet at (x, y, z), heading `yaw` (rotation about Y; the model's front is +z, so yaw = atan2(dx, dz) walks along (dx, dz)). For a character that moves (src/characters/encounter). */
  setPose(x: number, y: number, z: number, yaw: number): void { this.anchor.position.set(x, y, z); this.anchor.rotation.set(0, yaw, 0); this.anchor.updateMatrixWorld(true); }
  /** Advance the active character: distance LOD, procedural animation (`gaze`: the head follows the camera, as in look-dev; a walking character looks where she is going instead). */
  update(camera: Camera, dt = 0, gaze = this.gaze): void { this.active?.update(camera, dt, gaze); }
  get current(): CharacterModel | null { return this.active; }
  dispose(): void { for (const m of this.models.values()) m.dispose(); this.models.clear(); this.anchor.removeFromParent(); }
}
