/**
 * The soft-tissue layer of a rigged character: pose-space correctives (volume at bent joints) + secondary motion (bust, arms, thighs).
 * Both attach to LOD0, the level the player sees up close; the lower levels keep plain skinning (and the secondary-motion shader offset, which is free).
 * One object per character; `update` runs after the animation for the frame has set the bones.
 */
import type { Object3D, SkinnedMesh } from 'three';
import type { RigBones } from '../animation/RigBones';
import { bakeCorrectives, CorrectiveDriver, defaultSamples } from './Correctives';
import { SoftBody } from './SoftBody';

export interface SoftTissueOptions {
  /** the mesh to correct (LOD0) and every skinned LOD that gets the secondary-motion offset */
  lod0: SkinnedMesh; all: SkinnedMesh[]; material: import('three').Material;
  /** arms held on a prop (the chainsaw): their joints never move, so they need no correctives */
  grip?: boolean; correctives?: boolean; secondary?: boolean;
  /** overrides every sample's share of the dual-quaternion difference (tuning / look-dev) */ gain?: number;
}

export class SoftTissue {
  readonly driver: CorrectiveDriver | null = null;
  readonly body: SoftBody | null = null;
  /** milliseconds the correctives took to bake at load (reported by the test scene, kept for the performance notes) */
  readonly bakeMs: number = 0;
  constructor(root: Object3D, rig: RigBones, o: SoftTissueOptions) {
    if (o.correctives !== false) {
      const t0 = performance.now(), armBind = { Left: 0, Right: 0 };
      for (const s of ['Left', 'Right'] as const) { const a = rig.bindPos.get(`${s}ForeArm`); if (a) armBind[s] = Math.atan2(-a.y, Math.abs(a.x)) * 180 / Math.PI; }
      const { samples, deltas } = bakeCorrectives(o.lod0, rig, defaultSamples(armBind, { arms: !o.grip }).map((s) => (o.gain !== undefined ? { ...s, gain: o.gain } : s)));
      this.driver = new CorrectiveDriver(o.lod0, rig, samples, deltas); this.bakeMs = performance.now() - t0;
    }
    if (o.secondary !== false) { const regions = SoftBody.regionsOf(root); if (regions.length) { this.body = new SoftBody(root, rig, regions); this.body.attach(o.material, o.all); } }
  }
  /** `near`: the correctives only matter on LOD0, so they are skipped while a lower level is showing */
  update(dt: number, near = true): void { if (near) this.driver?.update(); this.body?.update(dt); }
}
