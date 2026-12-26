/**
 * Puts the furniture into the walk-in houses near the player and takes it out again behind them (furnish.ts decides where it goes).
 * Only houses within FURNISH metres get theirs (a dark room's contents cannot be seen from further off at night through a window, and the
 * fog closes in at dusk), released beyond RELEASE. Models are the processed Poly Haven ones (public/assets/models/furniture/), loaded once
 * and shared: each piece is a clone that shares geometry; its material is a copy whose sky light is the daylight at that spot (daylight.ts),
 * so a sofa at the back of a room is as dim as the wall behind it. Pieces big enough to bump into get collision boxes.
 * Every model gets the fog and grime every prop has, then the street's colour grade (city/GlbGrade, FURNITURE_GRADE): Poly Haven scans are
 * shot clean and evenly lit, and next to the street's tarped car and bins (PACK_GRADE) a white chair glowed and a varnished table shone like
 * new. The grade keeps less colour, pulls bright paint down with a soft shoulder and floors the roughness, so a piece looks as long-abandoned
 * as the house around it (checked side by side: tools/city/asset-match.mjs).
 */
import { Box3, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, Euler, type Material, type Object3D } from 'three';
import type { AssetLoader } from '../../assets/Loader';
import type { CollisionWorld, Collider } from '../../physics/Collision2D';
import type { HouseLibrary } from '../../city/HouseLibrary';
import type { Unit } from '../../city/RoadMesh';
import { patchModel } from '../Props';
import { gradeMaterial, type GradeOpts } from '../../city/GlbGrade';
import { daylightAt } from './daylight';
import { furnish, type Placed, type StoryItem } from './furnish';
import { FURNITURE_SIZE } from './furniture.data';
import { FLOOR_Y, interiorWalls } from './plans';

export const FURNISH = 32, RELEASE = 44;
/** A little more colour than the street props (PACK_GRADE sat 0.62) because indoor light is warmer and dimmer; almost no splash-zone darkening. */
export const FURNITURE_GRADE: GradeOpts = { sat: 0.7, gain: 0.78, knee: 0.6, metal: 0.25, rough: 0.5, damp: 0.04 };
/** Material.clone() does not carry onBeforeCompile (three copies properties, not the hook), so a copy would lose fog, grime and grade. */
export function cloneMaterial<T extends Material>(m: T): T { const c = m.clone() as T; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; return c; }
export type House = NonNullable<Unit['indoors']>[number];
interface Live { group: Group; colliders: Collider[]; mats: Material[]; spots: HideSpot[]; loose: Pickable[]; movable: Movable[]; wins: HouseWindow[] }
/**
 * A place in a house a person can hide in (hunt/Hiding.ts): a tall cupboard (stand inside, door pulled to) or an iron-framed bed (lie under it).
 * World coordinates: `x, z` its middle, `front` the way its open side faces (atan2 heading), `hx, hz` half its size along its own width and
 * depth; `col` its collider (taken away while someone is inside, so they can be).
 */
export interface HideSpot { id: string; kind: 'cupboard' | 'bed'; x: number; z: number; y: number; front: number; hx: number; hz: number; col: Collider | null }
/** The pieces a person fits in, and as what. */
export const HIDE_IN: Record<string, HideSpot['kind']> = { painted_wooden_cabinet_02: 'cupboard', old_bed_frame: 'bed' };
/** The small things a person can pick up and throw (gameplay/Throwing.ts), with what they are called. */
export const THROWABLE: Record<string, string> = { alarm_clock_01: 'the alarm clock', standing_picture_frame_01: 'the picture frame', vintage_electric_kettle: 'the kettle', pot_enamel_01: 'the pot', wooden_candlestick: 'the candlestick' };
export interface Pickable { id: string; model: string; obj: Object3D }
/** A piece of furniture a person can drag (gameplay/Barricade.ts): low and not too big; `col` its collider (world), `obj` its model. */
export interface Movable { id: string; model: string; obj: Object3D; col: Collider; house: string }
/**
 * A ground-floor window of a walk-in house (gameplay/Windows.ts): world `x, z` the middle of the opening (in the wall's middle), `y` the
 * middle of the glass, `out` the heading the outside faces, `w, h` the glass, `sill` the bottom of the opening above the room's floor (m),
 * `floor` the floor's height (world).
 */
export interface HouseWindow { id: string; house: string; x: number; z: number; y: number; out: number; w: number; h: number; sill: number; floor: number }
/** The story's say in a house (src/story/Story.ts): what it leaves there, and its objects placed and taken away with the house. */
export interface FurnishStory { itemsFor(key: number): StoryItem[]; isHers(key: number): boolean; /** the restaurant of the story (place B): furnished as one */ isRestaurant?(key: number): boolean; /** his house (place E): a table laid for two in its main room */ isFinal?(key: number): boolean; /** the empty house he rented (place D): left to rot */ isAbandoned?(key: number): boolean; placed(houseId: string, group: Group, items: readonly Placed[]): void | Promise<void>; dropped(houseId: string): void }

export class Furnisher {
  private readonly houses = new Map<string, House>();
  /** the walk-in houses streamed in now (the town's sounds listen for the nearest) */
  get known(): ReadonlyMap<string, House> { return this.houses; }
  private readonly live = new Map<string, Live>();
  private readonly models = new Map<string, Promise<Object3D | null>>();
  private readonly ready = new Map<string, Object3D | null>();
  private wait = 0;
  readonly group = new Group();
  /** where the candle stands on the table for two in the story's place E (world, its base), once that house has been furnished: by house key */
  readonly candles = new Map<number, { x: number; y: number; z: number; floor: number }>();
  stats = { houses: 0, pieces: 0 };
  story: FurnishStory | null = null;
  constructor(private readonly loader: AssetLoader, private readonly lib: HouseLibrary, private readonly collision: CollisionWorld) { this.group.name = 'furniture'; }

  /** A walk-in house streamed in now, by its lot key (where it stands, which way it faces, its variant): null when it is not loaded. */
  /** The hiding places of the furnished houses within `r` of (x, z). */
  hideSpots(x: number, z: number, r: number): HideSpot[] { const out: HideSpot[] = []; for (const l of this.live.values()) for (const p of l.spots) if (Math.hypot(p.x - x, p.z - z) < r) out.push(p); return out; }
  /** The pieces a person can drag within `r` of (x, z), by their colliders' middles. */
  /** The glass of the walk-in houses' windows (gameplay/Windows.ts slides it up when one is opened). */
  get glass(): Material | null { return this.lib.interiorGlass; }
  /** The ground-floor windows of the furnished houses within `r` of (x, z). */
  windows(x: number, z: number, r: number): HouseWindow[] { const out: HouseWindow[] = []; for (const l of this.live.values()) for (const w of l.wins) if (Math.hypot(w.x - x, w.z - z) < r) out.push(w); return out; }
  movables(x: number, z: number, r: number): Movable[] { const out: Movable[] = []; for (const l of this.live.values()) for (const m of l.movable) { const c = m.col; if (c.kind === 'box' && Math.hypot(c.cx - x, c.cz - z) < r) out.push(m); } return out; }
  /** Drag a piece so that its middle is at (x, z) (world): the model and its collider go together, turned as they were. */
  slide(m: Movable, x: number, z: number): void {
    const l = this.live.get(m.house), c = m.col; if (!l || c.kind !== 'box') return; const dx = x - c.cx, dz = z - c.cz;
    const i = l.colliders.indexOf(c); this.collision.remove(c); const n = this.collision.addBox(x, z, c.hx, c.hz, c.rot, c.tag); if (i >= 0) l.colliders[i] = n; m.col = n;
    const hy = l.group.rotation.y, cs = Math.cos(hy), sn = Math.sin(hy); m.obj.position.x += dx * cs - dz * sn; m.obj.position.z += dx * sn + dz * cs; m.obj.updateMatrixWorld(true);   // (world to the house's frame)
  }
  /** The small things lying within `r` of (x, z) that can be picked up. */
  pickables(x: number, z: number, r: number): Pickable[] { const out: Pickable[] = [], at = new Vector3(); for (const l of this.live.values()) for (const p of l.loose) { p.obj.getWorldPosition(at); if (Math.hypot(at.x - x, at.z - z) < r) out.push(p); } return out; }
  /** Pick one up: it leaves the house (the caller has it now). */
  take(p: Pickable): Object3D | null { for (const l of this.live.values()) { const i = l.loose.indexOf(p); if (i < 0) continue; l.loose.splice(i, 1); p.obj.removeFromParent(); return p.obj; } return null; }
  /** Take a hiding place's collider away while someone is inside it, and put it back after. */
  solid(spot: HideSpot, on: boolean): void {
    const l = [...this.live.values()].find((v) => v.spots.includes(spot)); if (!l) return;
    if (!on && spot.col) { const i = l.colliders.indexOf(spot.col); if (i >= 0) l.colliders.splice(i, 1); this.collision.remove(spot.col); this.off.set(spot, spot.col); spot.col = null; return; }
    const was = this.off.get(spot); if (on && was && was.kind === 'box') { spot.col = this.collision.addBox(was.cx, was.cz, was.hx, was.hz, was.rot, was.tag); l.colliders.push(spot.col); this.off.delete(spot); }
  }
  private readonly off = new Map<HideSpot, Collider>();
  /** The walk-in house whose inside holds (x, z), if any. */
  houseAt(x: number, z: number): House | null { for (const h of this.houses.values()) if (Math.hypot(h.x - x, h.z - z) < h.r) return h; return null; }
  house(key: number): House | null { for (const h of this.houses.values()) if (h.key === key) return h; return null; }
  /** Is that house furnished now (its furniture and its colliders are in)? */
  furnished(key: number): boolean { const h = this.house(key); return !!h && this.live.has(h.id); }

  unitLoaded(u: Unit): void { for (const h of u.indoors ?? []) this.houses.set(h.id, h); }
  unitUnloaded(u: Unit): void { for (const h of u.indoors ?? []) { this.houses.delete(h.id); this.drop(h.id); } }

  private model(name: string): Promise<Object3D | null> {
    let p = this.models.get(name);
    if (!p) { p = this.loader.model(`furniture/${name}`).then((g) => { patchModel(g, 'grime', null); g.traverse((o) => { const mesh = o as Mesh; if (mesh.isMesh) gradeMaterial(mesh.material as Material, FURNITURE_GRADE); }); this.ready.set(name, g); return g; }).catch(() => { this.ready.set(name, null); return null; }); this.models.set(name, p); }
    return p;
  }

  /** One prepared piece (fog, grime, grade), a fresh copy, for tools and checks. */
  async piece(name: string): Promise<Object3D | null> {
    const src = await this.model(name); if (!src) return null; const o = src.clone(true);
    o.traverse((m) => { const mesh = m as Mesh; if (mesh.isMesh) { mesh.material = cloneMaterial(mesh.material as Material); mesh.castShadow = mesh.receiveShadow = true; } }); return o;
  }

  /** Per frame (cheap: it looks every quarter second): furnish near houses, empty far ones. */
  update(dt: number, x: number, z: number): void {
    this.wait -= dt; if (this.wait > 0) return; this.wait = 0.25;
    for (const [id, h] of this.houses) {
      const d = Math.hypot(h.x - x, h.z - z);
      if (d < FURNISH && !this.live.has(id)) this.fill(h);
      else if (d > RELEASE && this.live.has(id)) this.drop(id);
    }
    this.stats.houses = this.live.size;
  }

  private fill(h: House): void {
    const ov = this.lib.open(h.variant); if (!ov) return;
    // her house (the story's place A) is furnished as lived in until recently: little neglect, nothing knocked over
    const hers = this.story?.isHers(h.key) ?? false, inn = this.story?.isRestaurant?.(h.key) ?? false, fin = this.story?.isFinal?.(h.key) ?? false, all = furnish(ov.shell.plan, ov.shell.glass, h.key, hers ? Math.min(h.neglect, 0.12) : inn ? Math.min(h.neglect, 0.04) : this.story?.isAbandoned?.(h.key) ? Math.max(h.neglect, 0.85) : fin ? Math.max(h.neglect, 0.55) : h.neglect, this.story?.itemsFor(h.key) ?? [], inn ? 'restaurant' : fin ? 'final' : 'home');
    const items = all.filter((i) => !i.model.startsWith('evidence:')), story = all.filter((i) => i.model.startsWith('evidence:')), names = [...new Set(items.map((i) => i.model))];
    const missing = names.filter((n) => !this.ready.has(n)); if (missing.length) { for (const n of missing) void this.model(n); return; }   // try again once they have loaded
    const g = new Group(), c = Math.cos(h.yaw), s = Math.sin(h.yaw), walls = interiorWalls(ov.shell.plan), colliders: Collider[] = [], mats: Material[] = [], spots: HideSpot[] = [], loose: Pickable[] = [], movable: Movable[] = [];
    g.position.set(h.x, h.y, h.z); g.rotation.y = h.yaw;
    for (const it of items) {
      const src = this.ready.get(it.model); if (!src) continue; const o = src.clone(true);
      this.pose(o, it);
      const day = daylightAt(ov.shell, walls, it.x, it.y + (FURNITURE_SIZE[it.model]?.h ?? 0.5) * 0.6, it.z, 0, 1, 0);
      o.traverse((m) => { const mesh = m as Mesh; if (!mesh.isMesh) return; const mat = cloneMaterial(mesh.material as MeshStandardMaterial); mat.envMapIntensity = Math.min(1, day * 1.15); mats.push(mat); mesh.material = mat; mesh.castShadow = true; mesh.receiveShadow = true; });
      if (fin && it.model === 'wooden_candlestick') this.candles.set(h.key, { x: h.x + it.x * c + it.z * s, y: h.y + it.y + FLOOR_Y + (FURNITURE_SIZE[it.model]?.y0 ?? 0), z: h.z - it.x * s + it.z * c, floor: h.y + FLOOR_Y });
      g.add(o); if (THROWABLE[it.model] && !it.tip) loose.push({ id: `${h.id}:take${loose.length}`, model: it.model, obj: o });
      let col: Collider | null = null;
      if (it.box) { const b = it.box, wx = h.x + b.cx * c + b.cz * s, wz = h.z - b.cx * s + b.cz * c; col = this.collision.addBox(wx, wz, b.hx, b.hz, b.rot - h.yaw, b.tall ? 'furniture-tall' : 'furniture'); colliders.push(col); }
      const kind = HIDE_IN[it.model], sz = FURNITURE_SIZE[it.model];
      if (col && sz && !kind && !it.tip && !it.box?.tall && sz.h < 1.25 && Math.max(sz.w, sz.d) < 1.7) movable.push({ id: `${h.id}:move${movable.length}`, model: it.model, obj: o, col, house: h.id });
      if (kind && sz && !it.tip) spots.push({ id: `${h.id}:hide${spots.length}`, kind, x: h.x + it.x * c + it.z * s, z: h.z - it.x * s + it.z * c, y: h.y, front: it.ry + h.yaw, hx: sz.w / 2, hz: sz.d / 2, col });
    }
    const wins: HouseWindow[] = ov.shell.glass.map((w, i) => ({ id: `${h.id}:win${i}`, house: h.id, x: h.x + w.x * c + w.z * s, z: h.z - w.x * s + w.z * c, y: h.y + w.y, out: w.ry + h.yaw, w: w.w, h: w.h, sill: w.y - w.h / 2 - FLOOR_Y, floor: h.y + FLOOR_Y }));
    g.updateMatrixWorld(true); this.group.add(g); this.live.set(h.id, { group: g, colliders, mats, spots, loose, movable, wins }); this.stats.pieces += items.length;
    if (story.length) void this.story?.placed(h.id, g, story);
  }
  /** Place, turn and (for a knocked-over piece) tip one model, resting on the floor. */
  private pose(o: Object3D, it: Placed): void {
    o.position.set(it.x, it.y + FLOOR_Y, it.z); o.rotation.set(0, it.ry, 0);
    if (it.tip) {
      o.quaternion.setFromEuler(new Euler(0, it.ry, 0)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), it.tip));
      o.position.y = 0; o.updateMatrixWorld(true); const b = new Box3().setFromObject(o); o.position.y = FLOOR_Y - b.min.y;
    }
  }
  private drop(id: string): void {
    const l = this.live.get(id); if (!l) return; this.live.delete(id); this.group.remove(l.group); this.story?.dropped(id);
    for (const c of l.colliders) this.collision.remove(c); for (const m of l.mats) m.dispose(); this.stats.pieces = Math.max(0, this.stats.pieces - l.group.children.length);
  }
}
