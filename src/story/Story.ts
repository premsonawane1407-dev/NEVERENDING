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
 * Place B, Marlowe's (Marlowes.ts), is a walk-in house furnished as a restaurant, its pieces left like her house's, with a sign on its lawn.
 * Place C, the street corner (Corner.ts), is out of doors: its pieces are put down when the player comes within 70 m and taken up past 95 m.
 */
import { findHideout, type Hideout } from './Hideout';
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
import { findCorner, type Corner } from './Corner';
import { buildSign, findMarlowes, type Marlowes } from './Marlowes';

export interface HerHouse { key: number; x: number; z: number }
/** The size each kind takes on a surface (m): lying flat, so `h` is how high it stands. */
const FOOT: Record<Evidence['kind'], { w: number; d: number; h: number }> = {
  portrait: { w: 0.22, d: 0.12, h: 0.26 }, photo: { w: 0.16, d: 0.11, h: 0.01 }, letter: { w: 0.22, d: 0.28, h: 0.01 }, invitation: { w: 0.16, d: 0.11, h: 0.01 },
  calendar: { w: 0.30, d: 0.02, h: 0.44 }, clipping: { w: 0.07, d: 0.09, h: 0.01 }, necklace: { w: 0.10, d: 0.08, h: 0.01 }, diary: { w: 0.31, d: 0.22, h: 0.03 },
  phone: { w: 0.06, d: 0.15, h: 0.03 }, polaroid: { w: 0.09, d: 0.11, h: 0.01 }, ledger: { w: 0.37, d: 0.26, h: 0.03 }, check: { w: 0.09, d: 0.17, h: 0.01 }, matchbook: { w: 0.05, d: 0.06, h: 0.01 },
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
  /** put an object out of doors into the world, and take it out again (the corner's pieces) */ place?(o: Object3D): void; unplace?(o: Object3D): void;
}

const CORNER = 'place:C', CORNER_NEAR = 70, CORNER_FAR = 95, SIGN_NEAR = 90, SIGN_FAR = 110;
/** Lay a piece down the way it rests: paper and jewellery flat face up, the instant photograph face down, the rest as built. */
function lay(obj: EvidenceObject): void {
  const r = obj.root;
  if (obj.rest === 'flat') { r.rotation.x = -Math.PI / 2; r.position.y += 0.0015; }
  else if (obj.rest === 'down') { r.rotation.x = Math.PI / 2; r.position.y += 0.0015; }
}

export class Story {
  readonly state: StoryState;
  her: HerHouse | null = null;
  /** place B: Marlowe's (null until her house is chosen, or when no house fits) */ marlowes: Marlowes | null = null;
  private sign: ReturnType<typeof buildSign> | null = null;
  /** place C: the corner (null until her house is chosen, or when the city has no crossroads near it) */ corner: Corner | null = null;
  /** place D: the empty house he rented (null until her house is chosen, or when no neglected street is near) */ hideout: Hideout | null = null;
  private readonly live = new Map<string, { objs: Map<string, EvidenceObject>; ids: string[] }>();
  constructor(storage: StoryStorage | null, seed: number, private readonly hooks: StoryHooks) { this.state = new StoryState(storage, seed); }

  choose(world: CityWorld, from: { x: number; z: number }): HerHouse | null { this.her = findHerHouse(world, from); this.corner = this.her ? findCorner(world, this.her) : null; this.marlowes = this.her ? findMarlowes(world, this.her, this.corner) : null; this.hideout = this.her ? findHideout(world, this.her, this.corner, this.marlowes) : null; return this.her; }
  /** What Furnisher should leave in a house (nothing unless it is hers): the evidence not yet taken. */
  itemsFor(key: number): StoryItem[] {
    const place = this.her && key === this.her.key ? 'A' : this.marlowes && key === this.marlowes.key ? 'B' : this.hideout && key === this.hideout.key ? 'D' : null; if (!place) return [];
    return evidenceAt(place).filter((e) => !this.state.isTaken(e.id)).map((e) => ({ model: `evidence:${e.id}`, ...FOOT[e.kind], rooms: e.spot.rooms, on: e.spot.on === 'wall' ? 'wall' as const : 'surface' as const }));
  }
  isHers(key: number): boolean { return !!this.her && key === this.her.key; }
  isRestaurant(key: number): boolean { return !!this.marlowes && key === this.marlowes.key; }
  /** place D: furnished as left to rot, whatever the street (Hideout.ts) */ isAbandoned(key: number): boolean { return !!this.hideout && key === this.hideout.key; }

  /** Furnisher placed the story's items in a house's group (house frame): build them, put them there and make them usable. */
  async placed(houseId: string, group: Group, items: readonly Placed[]): Promise<void> {
    const rec = { objs: new Map<string, EvidenceObject>(), ids: [] as string[] }; this.live.set(houseId, rec);
    for (const it of items) {
      const e = evidenceById(it.model.slice('evidence:'.length)); if (!e) continue;
      const obj = await buildEvidence(e, this.hooks.load); if (this.live.get(houseId) !== rec) { obj.dispose(); return; }            // the house went while it was being built
      const r = obj.root; r.position.set(it.x, it.y + FLOOR_Y, it.z);                    // (furniture stands on the floor boards, FLOOR_Y above the house's base, as Furnisher.pose does)
      r.rotation.set(0, it.ry, 0, 'YXZ'); lay(obj);
      group.add(r); r.updateMatrixWorld(true); rec.objs.set(e.id, obj); rec.ids.push(e.id);
      const at = r.getWorldPosition(new Vector3());
      this.hooks.add({ id: e.id, x: at.x, y: at.y, z: at.z, reach: 1.35, label: () => (r.visible && this.hooks.inside() ? (this.state.has(e.id) ? 'Look again' : 'Examine') : null), use: () => this.hooks.examine(e.id, obj, e) });
    }
  }
  /** The corner (place C) as the player nears it: its pieces not yet taken, lying where they fell; gone again once the player is far off. */
  update(px: number, pz: number): void {
    const m = this.marlowes;
    if (m && typeof document !== 'undefined') {                                         // Marlowe's sign on its lawn, while the player is near enough to see it
      const d = Math.hypot(px - m.sign.x, pz - m.sign.z);
      if (d < SIGN_NEAR && !this.sign) { this.sign = buildSign(); this.sign.group.position.set(m.sign.x, m.sign.y, m.sign.z); this.sign.group.rotation.y = m.sign.ry; this.sign.group.updateMatrixWorld(true); this.hooks.place?.(this.sign.group); }
      else if (d > SIGN_FAR && this.sign) { this.hooks.unplace?.(this.sign.group); this.sign.dispose(); this.sign = null; }
    }
    const c = this.corner; if (!c) return; const d = Math.hypot(px - c.x, pz - c.z), rec = this.live.get(CORNER);
    if (d < CORNER_NEAR && !rec && !this.building) void this.buildCorner(c);
    else if (d > CORNER_FAR && rec) { for (const o of rec.objs.values()) this.hooks.unplace?.(o.root); this.dropped(CORNER); }
  }
  private building = false;
  private async buildCorner(c: Corner): Promise<void> {
    this.building = true; const rec = { objs: new Map<string, EvidenceObject>(), ids: [] as string[] }; this.live.set(CORNER, rec);
    try {
      for (const sp of c.spots) {
        const e = evidenceById(sp.id); if (!e || this.state.isTaken(e.id)) continue;
        const obj = await buildEvidence(e, this.hooks.load); if (this.live.get(CORNER) !== rec) { obj.dispose(); return; }
        const r = obj.root; r.position.set(sp.x, sp.y, sp.z); r.rotation.set(0, sp.ry, 0, 'YXZ'); lay(obj); r.updateMatrixWorld(true);
        this.hooks.place?.(r); rec.objs.set(e.id, obj); rec.ids.push(e.id);
        this.hooks.add({ id: e.id, x: sp.x, y: sp.y + 0.05, z: sp.z, reach: 1.6, label: () => (r.visible ? (this.state.has(e.id) ? 'Look again' : 'Examine') : null), use: () => this.hooks.examine(e.id, obj, e) });
      }
    } finally { this.building = false; }
  }
  /** The house was released (far behind the player): its story objects go with it. */
  dropped(houseId: string): void { const rec = this.live.get(houseId); if (!rec) return; this.live.delete(houseId); for (const id of rec.ids) this.hooks.remove(id); for (const o of rec.objs.values()) o.dispose(); }
  /** For tools and checks: the evidence objects in the world now, by id. */
  objects(): Map<string, EvidenceObject> { const m = new Map<string, EvidenceObject>(); for (const r of this.live.values()) for (const [k, v] of r.objs) m.set(k, v); return m; }
}
