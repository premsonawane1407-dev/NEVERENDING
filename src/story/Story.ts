/**
 * The story in the running city (stage 2 of docs/EXPANSION/PLAN.md): which house was hers, the evidence left in it, what has been found.
 *
 * Her house (place A) is a walk-in house a short walk from where the game starts, chosen from the city's own lots by its stable key, so it is
 * the same house on every visit to the same city (the directive's "story locations must have stable identities"; Furnisher furnishes it
 * from the same key). It is a house whose front door opens, in a street that is not abandoned: someone lived here until recently
 * (the plan's "a house with evidence of someone having lived there"), so it is furnished as lived-in, not ruined.
 * No marker shows it (the directive: no quest markers): the player finds it by exploring, as in Gone Home and RE7.
 *
 * Taken things stay taken (they are not put back in the house on the next visit); examined things stay in the journal.
 */
import type { Group, Object3D } from 'three';
import { Vector3 } from 'three';
import type { CityWorld } from '../city/CityWorld';
import { frameToWorld } from '../city/EdgeField';
import { HOUSE_FRONT_X } from '../world/Layout';
import { mulberry32 } from '../core/Rng';
import type { Interactable } from '../gameplay/Interaction';
import { accessOf } from '../world/interiors/access';
import { FLOOR_Y } from '../world/interiors/plans';
import type { Placed, StoryItem } from '../world/interiors/furnish';
import { buildEvidence, type EvidenceObject } from './EvidenceProps';
import { evidenceAt, evidenceById, type Evidence } from './evidence';
import { StoryState, type StoryStorage } from './StoryState';

export interface HerHouse { key: number; x: number; z: number }
/** The size each kind takes on a surface (m): lying flat, so `h` is how high it stands. */
const FOOT: Record<Evidence['kind'], { w: number; d: number; h: number }> = {
  portrait: { w: 0.22, d: 0.12, h: 0.26 }, photo: { w: 0.16, d: 0.11, h: 0.01 }, letter: { w: 0.22, d: 0.28, h: 0.01 }, invitation: { w: 0.16, d: 0.11, h: 0.01 },
  calendar: { w: 0.30, d: 0.02, h: 0.44 }, clipping: { w: 0.07, d: 0.09, h: 0.01 }, necklace: { w: 0.10, d: 0.08, h: 0.01 }, diary: { w: 0.31, d: 0.22, h: 0.03 },
};

/** A walk-in house, front door unlocked, in a lived-in street, between `min` and `max` metres from `from`. Seeded by the city, so stable. */
export function findHerHouse(world: CityWorld, from: { x: number; z: number }, min = 50, max = 120): HerHouse | null {
  const rnd = mulberry32((world.seed ^ 0x4c41) >>> 0), R = max + 60, P = { x: 0, z: 0, tx: 0, tz: 0 };
  const near = world.ensure(from.x - R, from.z - R, from.x + R, from.z + R).filter((e) => { const d = Math.hypot((e.x0 + e.x1) / 2 - from.x, (e.z0 + e.z1) / 2 - from.z); return d > min - 40 && d < max + 40; });
  near.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));                 // the same order on every visit, whatever order they loaded in
  for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [near[i], near[j]] = [near[j]!, near[i]!]; }
  for (const e of near) for (const lot of world.ctx(e).lots) {
    const v = world.lib.variants[lot.variant]!; if (v.glb || lot.zone === 'neglected') continue;
    const a = accessOf(lot.key, lot.zone, true); if (!a.enterable || a.frontLocked) continue;
    frameToWorld(e, -lot.z0, lot.side * (HOUSE_FRONT_X + v.parts.footprint.d / 2), P); const d = Math.hypot(P.x - from.x, P.z - from.z); if (d < min || d > max) continue;
    return { key: lot.key, x: P.x, z: P.z };
  }
  return null;
}

export interface StoryHooks {
  /** a prepared furniture model (Furnisher.piece), for the framed photograph */ load(name: string): Promise<Object3D | null>;
  add(i: Interactable): void; remove(id: string): void;
  /** the player examined it: bring it up (src/gameplay/Examine) */ examine(id: string, obj: EvidenceObject, e: Evidence): void;
  /** is the player inside (on a house's floor)? Evidence is only offered from inside: the prompt must not reach through a wall */ inside(): boolean;
}

export class Story {
  readonly state: StoryState;
  her: HerHouse | null = null;
  private readonly live = new Map<string, { objs: Map<string, EvidenceObject>; ids: string[] }>();
  constructor(storage: StoryStorage | null, seed: number, private readonly hooks: StoryHooks) { this.state = new StoryState(storage, seed); }

  choose(world: CityWorld, from: { x: number; z: number }): HerHouse | null { this.her = findHerHouse(world, from); return this.her; }
  /** What Furnisher should leave in a house (nothing unless it is hers): the evidence not yet taken. */
  itemsFor(key: number): StoryItem[] {
    if (!this.her || key !== this.her.key) return [];
    return evidenceAt('A').filter((e) => !this.state.isTaken(e.id)).map((e) => ({ model: `evidence:${e.id}`, ...FOOT[e.kind], rooms: e.spot.rooms, on: e.spot.on }));
  }
  isHers(key: number): boolean { return !!this.her && key === this.her.key; }

  /** Furnisher placed the story's items in a house's group (house frame): build them, put them there and make them usable. */
  async placed(houseId: string, group: Group, items: readonly Placed[]): Promise<void> {
    const rec = { objs: new Map<string, EvidenceObject>(), ids: [] as string[] }; this.live.set(houseId, rec);
    for (const it of items) {
      const e = evidenceById(it.model.slice('evidence:'.length)); if (!e) continue;
      const obj = await buildEvidence(e, this.hooks.load); if (this.live.get(houseId) !== rec) { obj.dispose(); return; }            // the house went while it was being built
      const r = obj.root; r.position.set(it.x, it.y + FLOOR_Y, it.z);                    // (furniture stands on the floor boards, FLOOR_Y above the house's base, as Furnisher.pose does) r.rotation.set(0, it.ry, 0, 'YXZ');
      if (obj.rest === 'flat') { r.rotation.x = -Math.PI / 2; r.position.y += 0.0015; } else if (obj.rest === 'wall') r.position.y += 0.0;
      group.add(r); r.updateMatrixWorld(true); rec.objs.set(e.id, obj); rec.ids.push(e.id);
      const at = r.getWorldPosition(new Vector3());
      this.hooks.add({ id: e.id, x: at.x, y: at.y, z: at.z, reach: 1.35, label: () => (r.visible && this.hooks.inside() ? (this.state.has(e.id) ? 'Look again' : 'Examine') : null), use: () => this.hooks.examine(e.id, obj, e) });
    }
  }
  /** The house was released (far behind the player): its story objects go with it. */
  dropped(houseId: string): void { const rec = this.live.get(houseId); if (!rec) return; this.live.delete(houseId); for (const id of rec.ids) this.hooks.remove(id); for (const o of rec.objs.values()) o.dispose(); }
  /** For tools and checks: the evidence objects in the world now, by id. */
  objects(): Map<string, EvidenceObject> { const m = new Map<string, EvidenceObject>(); for (const r of this.live.values()) for (const [k, v] of r.objs) m.set(k, v); return m; }
}
