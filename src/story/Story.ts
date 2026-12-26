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
import { findFinalHouse, type FinalHouse } from './FinalRoom';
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
import { evidenceAt, evidenceById, type Evidence, type PlaceId } from './evidence';
import { StoryState, type StoryStorage } from './StoryState';
import { findCorner, type Corner } from './Corner';
import { buildSign, findMarlowes, type Marlowes } from './Marlowes';

export interface HerHouse { key: number; x: number; z: number }
/** The size each kind takes on a surface (m): lying flat, so `h` is how high it stands. */
const FOOT: Record<Evidence['kind'], { w: number; d: number; h: number }> = {
  portrait: { w: 0.22, d: 0.12, h: 0.26 }, photo: { w: 0.16, d: 0.11, h: 0.01 }, letter: { w: 0.22, d: 0.28, h: 0.01 }, invitation: { w: 0.16, d: 0.11, h: 0.01 },
  calendar: { w: 0.30, d: 0.02, h: 0.44 }, clipping: { w: 0.07, d: 0.09, h: 0.01 }, necklace: { w: 0.10, d: 0.08, h: 0.01 }, diary: { w: 0.31, d: 0.22, h: 0.03 },
  phone: { w: 0.06, d: 0.15, h: 0.03 }, polaroid: { w: 0.09, d: 0.11, h: 0.01 }, ledger: { w: 0.37, d: 0.26, h: 0.03 }, check: { w: 0.09, d: 0.17, h: 0.01 }, matchbook: { w: 0.05, d: 0.06, h: 0.01 },
  revolver: { w: 0.18, d: 0.12, h: 0.04 }, rounds: { w: 0.08, d: 0.065, h: 0.04 },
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
  /** live rounds the detective left in his revolver (the difficulty's, GUN_BY_LEVEL), so the gun lying there shows them */ gunLive?(): number;
  /** the revolver and its rounds can be found (GUN_PLAN: "only once the final pursuit has begun", FinalPursuit.ts); until then their places are kept empty */ gunReady?(): boolean;
  /** put an object out of doors into the world, and take it out again (the corner's pieces) */ place?(o: Object3D): void; unplace?(o: Object3D): void;
}

/** The revolver and the page it lies by (GUN_PLAN G6): laid side by side across one item, the gun's grip over the page's edge, as if put down on it. */
const PAGE = 'D.detective', GUN = 'D.revolver', ROUNDS = 'D.rounds', PAIR = { w: 0.36, d: 0.28, h: 0.04 }, PAIR_AT: Record<string, { x: number; z: number; ry: number; up: number }> = { [PAGE]: { x: -0.07, z: 0, ry: 0, up: 0 }, [GUN]: { x: 0.095, z: 0.02, ry: 0.35, up: 0.0012 } };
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
  /** place E: his own house, the final room (null until place D is chosen, or when no house fits); shut until the final pursuit begins */ final: FinalHouse | null = null;
  /** where the box of the detective's rounds is left this time (evidence.ts ROUNDS_SPOTS; StoryHost picks it once), or null on levels with no loose round */ rounds: { place: PlaceId; rooms: string[] } | null = null;
  private readonly live = new Map<string, { objs: Map<string, EvidenceObject>; ids: string[] }>();
  constructor(storage: StoryStorage | null, seed: number, private readonly hooks: StoryHooks) { this.state = new StoryState(storage, seed); }

  choose(world: CityWorld, from: { x: number; z: number }): HerHouse | null { this.her = findHerHouse(world, from); this.corner = this.her ? findCorner(world, this.her) : null; this.marlowes = this.her ? findMarlowes(world, this.her, this.corner) : null; this.hideout = this.her ? findHideout(world, this.her, this.corner, this.marlowes) : null; this.final = this.her && this.hideout ? findFinalHouse(world, this.her, this.hideout, this.marlowes) : null; return this.her; }
  /** What Furnisher should leave in a house (nothing unless it is hers): the evidence not yet taken. */
  itemsFor(key: number): StoryItem[] {
    const place = this.her && key === this.her.key ? 'A' : this.marlowes && key === this.marlowes.key ? 'B' : this.hideout && key === this.hideout.key ? 'D' : this.final && key === this.final.key ? 'E' : null; if (!place) return [];
    const left = (e: Evidence): boolean => !this.state.isTaken(e.id), item = (e: Evidence, ids = e.id, f = FOOT[e.kind]): StoryItem => ({ model: `evidence:${ids}`, ...f, rooms: e.spot.rooms, on: e.spot.on === 'wall' ? 'wall' as const : 'surface' as const });
    const out = evidenceAt(place).filter(left).map((e) => item(e));
    if (place === 'D') {                                                                 // the revolver beside the detective's page (GUN_PLAN G6): one item, so they lie together
      const gun = evidenceById(GUN)!, page = out.findIndex((i) => i.model === `evidence:${PAGE}`);
      if (left(gun)) { if (page >= 0) out[page] = item(evidenceById(PAGE)!, `${PAGE}+${GUN}`, PAIR); else out.push(item(gun)); }
    }
    const r = this.rounds, box = evidenceById(ROUNDS)!; if (r && r.place === place && left(box)) out.push({ ...item(box), rooms: r.rooms });
    return out;
  }
  isHers(key: number): boolean { return !!this.her && key === this.her.key; }
  isRestaurant(key: number): boolean { return !!this.marlowes && key === this.marlowes.key; }
  /** place D: furnished as left to rot, whatever the street (Hideout.ts) */ isAbandoned(key: number): boolean { return !!this.hideout && key === this.hideout.key; }
  /** place E: his house, its heart a room with a table laid for two (FinalRoom.ts) */ isFinal(key: number): boolean { return !!this.final && key === this.final.key; }

  /** Furnisher placed the story's items in a house's group (house frame): build them, put them there and make them usable. */
  async placed(houseId: string, group: Group, items: readonly Placed[]): Promise<void> {
    const rec = { objs: new Map<string, EvidenceObject>(), ids: [] as string[] }; this.live.set(houseId, rec);
    for (const it of items) {
      const ids = it.model.slice('evidence:'.length).split('+'), pair = ids.length > 1;
      for (const id of ids) {
        const e = evidenceById(id); if (!e) continue;
        if (e.gear && !(this.hooks.gunReady?.() ?? true)) { this.waiting.push({ houseId, group, it, id, pair }); continue; }   // its place on the table kept for it, empty until the final pursuit
        if (!(await this.put(houseId, group, rec, it, id, pair))) return;
      }
    }
  }
  /** Gear whose place is kept until the final pursuit (placed): the house, its group, the furnisher's item and the piece. */
  private waiting: Array<{ houseId: string; group: Group; it: Placed; id: string; pair: boolean }> = [];
  /** The final pursuit has begun: the revolver (and its rounds) are put where their places were kept, in the houses that are standing now. */
  async reveal(): Promise<void> {
    const list = this.waiting; this.waiting = [];
    for (const w of list) { const rec = this.live.get(w.houseId); if (!rec || this.state.isTaken(w.id) || rec.objs.has(w.id)) continue; if (!(await this.put(w.houseId, w.group, rec, w.it, w.id, w.pair))) return; }
  }
  /** Build one piece and put it in a house at the furnisher's item (beside its partner when the item holds two). False when the house went meanwhile. */
  private async put(houseId: string, group: Group, rec: { objs: Map<string, EvidenceObject>; ids: string[] }, it: Placed, id: string, pair: boolean): Promise<boolean> {
    const e = evidenceById(id)!;
    const obj = await buildEvidence(e, this.hooks.load, this.hooks.gunLive?.() ?? 2); if (this.live.get(houseId) !== rec) { obj.dispose(); return false; }            // the house went while it was being built
    const r = obj.root, o = pair ? PAIR_AT[id] ?? { x: 0, z: 0, ry: 0, up: 0 } : { x: 0, z: 0, ry: 0, up: 0 }, c = Math.cos(it.ry), s = Math.sin(it.ry);
    r.position.set(it.x + o.x * c + o.z * s, it.y + FLOOR_Y + o.up, it.z - o.x * s + o.z * c);   // (furniture stands on the floor boards, FLOOR_Y above the house's base, as Furnisher.pose does)
    r.rotation.set(0, it.ry + o.ry, 0, 'YXZ'); lay(obj);
    group.add(r); r.updateMatrixWorld(true); rec.objs.set(e.id, obj); rec.ids.push(e.id);
    const at = r.getWorldPosition(new Vector3()), verb = e.kind === 'revolver' ? 'Take the revolver' : 'Examine';
    this.hooks.add({ id: e.id, x: at.x, y: at.y, z: at.z, reach: 1.35, label: () => (r.visible && this.hooks.inside() ? (this.state.has(e.id) ? 'Look again' : verb) : null), use: () => this.hooks.examine(e.id, obj, e) });
    return true;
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
  dropped(houseId: string): void { this.waiting = this.waiting.filter((w) => w.houseId !== houseId); const rec = this.live.get(houseId); if (!rec) return; this.live.delete(houseId); for (const id of rec.ids) this.hooks.remove(id); for (const o of rec.objs.values()) o.dispose(); }
  /** For tools and checks: the evidence objects in the world now, by id. */
  objects(): Map<string, EvidenceObject> { const m = new Map<string, EvidenceObject>(); for (const r of this.live.values()) for (const [k, v] of r.objs) m.set(k, v); return m; }
}
