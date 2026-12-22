/**
 * Puts baked characters into the world for look-dev and (later) for the encounter system: lazy loading by name, one visible at a time, placement on the ground facing a point,
 * distance LOD each frame. The Huntress states are `huntress_calm`, `huntress_hunter`, `huntress_chainsaw` (assets/characters/*.glb).
 */
import { Group, type Camera, type Scene, type Vector3 } from 'three';
import type { AssetLoader } from '../assets/Loader';
import { CharacterModel } from './CharacterModel';

export class CharacterStage {
  readonly anchor = new Group(); private readonly models = new Map<string, CharacterModel>(); private active: CharacterModel | null = null; activeName: string | null = null;
  constructor(private readonly loader: AssetLoader, scene: Scene) { this.anchor.name = 'character-stage'; scene.add(this.anchor); }
  /** Load (once) and show `name`; every other character is hidden. */
  async show(name: string, style = name.includes('chainsaw') ? 'chainsaw' : name.includes('hunter') ? 'hunter' : 'calm'): Promise<CharacterModel> {
    let m = this.models.get(name); if (!m) { m = new CharacterModel(await this.loader.character(name), undefined, style); this.models.set(name, m); this.anchor.add(m.root); }
    this.active = m; this.activeName = name; for (const v of this.models.values()) v.root.visible = v === m; return m;
  }
  hide(): void { this.active = null; this.activeName = null; for (const v of this.models.values()) v.root.visible = false; }
  /** Feet at (x, y, z), turned to face `towards` (the model's front is +z). */
  place(x: number, y: number, z: number, towards: Vector3): void { this.anchor.position.set(x, y, z); this.anchor.lookAt(towards.x, y, towards.z); this.anchor.updateMatrixWorld(true); }
  /** Deterministic stills: run the active character's animation to clock time `t`. */
  advanceTo(camera: Camera, t: number): void { this.active?.advanceTo(camera, t); }
  /** Advance the active character: distance LOD, procedural animation (gaze follows the camera in look-dev). */
  update(camera: Camera, dt = 0): void { this.active?.update(camera, dt); }
  get current(): CharacterModel | null { return this.active; }
  dispose(): void { for (const m of this.models.values()) m.dispose(); this.models.clear(); this.anchor.removeFromParent(); }
}
