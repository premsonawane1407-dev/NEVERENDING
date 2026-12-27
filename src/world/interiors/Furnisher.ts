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
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, Euler, type Material, type Object3D } from 'three';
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
interface Live { group: Group; colliders: Collider[]; mats: Material[]; spots: HideSpot[]; loose: Pickable[]; movable: Movable[]; wins: HouseWindow[]; drawers: Drawer[] }
/**
 * A drawer that opens (gameplay/Drawers.ts): one of the drawers of a chest of drawers, cut out of the merged model where it is its own piece of
 * the mesh (`splitDrawers`). World `x, y, z` the middle of its front when shut, `nx, nz` the way it pulls out, `w` its width, `depth` how far it
 * can come out (m); `out` how far it is out now. `col` the collider of the part that sticks out, while it does.
 */
export interface Drawer { id: string; house: string; mesh: Mesh; scale: number; x: number; y: number; z: number; nx: number; nz: number; w: number; depth: number; out: number; col: Collider | null; hy: number; cx: number; cz: number; hw: number; ry: number }
/** The pieces whose drawers open. (The bedside tables' drawers are part of their mesh, not pieces of their own, so they stay shut.) */
export const DRAWERS: Record<string, true> = { drawer_cabinet: true };
/** How far a drawer comes out: two thirds of its depth (runners stop it before it falls out). */
export const DRAWER_OUT = 0.66;
interface DrawerCut { body: BufferGeometry; drawers: Array<{ geo: BufferGeometry; cx: number; cy: number; front: number; w: number; d: number }> }
/**
 * Cut a chest of drawers' merged mesh into the carcass and its drawers. The scan keeps each drawer as a closed box of its own (front, sides,
 * bottom: not welded to the carcass), so the connected pieces of the mesh are found (vertices at the same place joined) and a drawer is a piece
 * that reaches the front, spans most of the width and is a slice of the height. Indices only: the drawers share the model's vertices.
 */
export function splitDrawers(geo: BufferGeometry): DrawerCut | null {
  const pos = geo.getAttribute('position'), idx = geo.getIndex(); if (!pos || !idx) return null;
  const n = pos.count, par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const find = (x: number): number => { while (par[x] !== x) { par[x] = par[par[x]!]!; x = par[x]!; } return x; };
  const seen = new Map<string, number>(); for (let i = 0; i < n; i++) { const k = `${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`; const j = seen.get(k); if (j === undefined) seen.set(k, i); else par[find(i)] = find(j); }
  const I = idx.array; for (let t = 0; t < I.length; t += 3) { const a = find(I[t]!); par[find(I[t + 1]!)] = a; par[find(I[t + 2]!)] = a; }
  const box = new Map<number, number[]>(); let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity, Z1 = -Infinity;
  for (let i = 0; i < n; i++) { const r = find(i), x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); const b = box.get(r) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; b[0] = Math.min(b[0]!, x); b[1] = Math.min(b[1]!, y); b[2] = Math.min(b[2]!, z); b[3] = Math.max(b[3]!, x); b[4] = Math.max(b[4]!, y); b[5] = Math.max(b[5]!, z); box.set(r, b); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); Z1 = Math.max(Z1, z); }
  const W = X1 - X0, H = Y1 - Y0, picked = new Set<number>();
  for (const [r, b] of box) { const w = b[3]! - b[0]!, h = b[4]! - b[1]!, d = b[5]! - b[2]!; if (b[5]! >= Z1 - 0.01 * H && w > 0.8 * W && h > 0.05 * H && h < 0.3 * H && d > 0.3 * w) picked.add(r); }
  if (!picked.size) return null;
  const body: number[] = [], parts = new Map<number, number[]>();
  for (let t = 0; t < I.length; t += 3) { const r = find(I[t]!); if (picked.has(r)) { let a = parts.get(r); if (!a) parts.set(r, (a = [])); a.push(I[t]!, I[t + 1]!, I[t + 2]!); } else body.push(I[t]!, I[t + 1]!, I[t + 2]!); }
  const make = (ix: number[]): BufferGeometry => { const g = new BufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a); g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; };
  const drawers = [...parts].map(([r, ix]) => { const b = box.get(r)!; return { geo: make(ix), cx: (b[0]! + b[3]!) / 2, cy: (b[1]! + b[4]!) / 2, front: b[5]!, w: b[3]! - b[0]!, d: b[5]! - b[2]! }; }).sort((a, b) => b.cy - a.cy);
  return { body: make(body), drawers };
}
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
  private readonly cuts = new Map<BufferGeometry, DrawerCut | null>();
  private wait = 0;
  readonly group = new Group();
  /** where the candle stands on the table for two in the story's place E (world, its base), once that house has been furnished: by house key */
  readonly candles = new Map<number, { x: number; y: number; z: number; floor: number }>();
  stats = { houses: 0, pieces: 0 };
  story: FurnishStory | null = null;
  /** glass broken on a floor (a fallen picture frame in a house left to rot): gameplay/BrokenGlass.ts lays the shards; and a house let go takes its glass with it */
  onGlass: ((x: number, y: number, z: number, seed: number) => void) | null = null; onRelease: ((x: number, z: number, r: number) => void) | null = null;
  /**
   * Gets a newly furnished house ready to be seen (src/world/Lab sets it): its shaders built in the background and its textures uploaded a few a frame, while the house
   * stays hidden (it is filled 32 m off, at night through a dark window). Without it the first sight of a kind of furniture stalled a frame for every new material and
   * texture: the first house of a new game built 7 shaders and uploaded 36 textures in one frame (tools/perf/flow-check.mjs).
   */
  prepare: ((g: Group) => Promise<void>) | null = null;
  constructor(private readonly loader: AssetLoader, private readonly lib: HouseLibrary, private readonly collision: CollisionWorld) { this.group.name = 'furniture'; }

  /** A walk-in house streamed in now, by its lot key (where it stands, which way it faces, its variant): null when it is not loaded. */
  /** The hiding places of the furnished houses within `r` of (x, z). */
  hideSpots(x: number, z: number, r: number): HideSpot[] { const out: HideSpot[] = []; for (const l of this.live.values()) for (const p of l.spots) if (Math.hypot(p.x - x, p.z - z) < r) out.push(p); return out; }
  /** The pieces a person can drag within `r` of (x, z), by their colliders' middles. */
  /** The glass of the walk-in houses' windows (gameplay/Windows.ts slides it up when one is opened). */
  get glass(): Material | null { return this.lib.interiorGlass; }
  /** The ground-floor windows of the furnished houses within `r` of (x, z). */
  windows(x: number, z: number, r: number): HouseWindow[] { const out: HouseWindow[] = []; for (const l of this.live.values()) for (const w of l.wins) if (Math.hypot(w.x - x, w.z - z) < r) out.push(w); return out; }
  /** The drawers that open in the furnished houses within `r` of (x, z). */
  drawers(x: number, z: number, r: number): Drawer[] { const out: Drawer[] = []; for (const l of this.live.values()) for (const d of l.drawers) if (Math.hypot(d.x - x, d.z - z) < r) out.push(d); return out; }
  /** Pull a drawer out to `out` m (0 = shut): the drawer slides, and the part that sticks out gets a collider. */
  pull(d: Drawer, out: number): void {
    d.out = Math.max(0, Math.min(d.depth * DRAWER_OUT, out)); d.mesh.position.z = d.out / d.scale; d.mesh.updateMatrixWorld(true);
    const l = this.live.get(d.house); if (d.col) { this.collision.remove(d.col); if (l) { const i = l.colliders.indexOf(d.col); if (i >= 0) l.colliders.splice(i, 1); } d.col = null; }
    if (d.out < 0.08 || !l) return;
    const ax = Math.abs(Math.sin(d.ry)), az = Math.abs(Math.cos(d.ry)), hw = d.hw, ho = d.out / 2;                       // (pieces stand square to the house: ry a quarter turn)
    const fx = d.cx + Math.sin(d.ry) * ho, fz = d.cz + Math.cos(d.ry) * ho, c = Math.cos(d.hy), s = Math.sin(d.hy);
    d.col = this.collision.addBox(l.group.position.x + fx * c + fz * s, l.group.position.z - fx * s + fz * c, hw * az + ho * ax, hw * ax + ho * az, -d.hy, 'furniture'); l.colliders.push(d.col);
  }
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
    const g = new Group(), c = Math.cos(h.yaw), s = Math.sin(h.yaw), walls = interiorWalls(ov.shell.plan), colliders: Collider[] = [], mats: Material[] = [], spots: HideSpot[] = [], loose: Pickable[] = [], movable: Movable[] = [], drawerList: Drawer[] = [], cutAt: Array<[Mesh, DrawerCut, Placed]> = [];
    g.position.set(h.x, h.y, h.z); g.rotation.y = h.yaw;
    // a house left to rot: now and then one of its hanging pictures has come off the wall and lies face down, its glass in pieces round it
    const frames = h.neglect > 0.45 ? items.filter((i) => i.model.startsWith('hanging_picture_frame')) : [], hk = Math.abs(Math.imul(h.key | 0, 2654435761) | 0);
    const fell = frames.length && (hk % 100) / 100 < h.neglect * 0.8 ? frames[hk % frames.length]! : null;
    for (const it0 of items) {
      const it = it0 === fell ? { ...it0, y: 0, tip: Math.PI / 2 } : it0;
      if (it0 === fell) { const ox = it.x + Math.sin(it.ry) * 0.3, oz = it.z + Math.cos(it.ry) * 0.3; this.onGlass?.(h.x + ox * c + oz * s, h.y + FLOOR_Y, h.z - ox * s + oz * c, hk); }
      const src = this.ready.get(it.model); if (!src) continue; const o = src.clone(true);
      this.pose(o, it);
      const day = daylightAt(ov.shell, walls, it.x, it.y + (FURNITURE_SIZE[it.model]?.h ?? 0.5) * 0.6, it.z, 0, 1, 0);
      o.traverse((m) => { const mesh = m as Mesh; if (!mesh.isMesh) return; const mat = cloneMaterial(mesh.material as MeshStandardMaterial); mat.envMapIntensity = Math.min(1, day * 1.15); mats.push(mat); mesh.material = mat; mesh.castShadow = true; mesh.receiveShadow = true; });
      if (fin && it.model === 'wooden_candlestick') this.candles.set(h.key, { x: h.x + it.x * c + it.z * s, y: h.y + it.y + FLOOR_Y + (FURNITURE_SIZE[it.model]?.y0 ?? 0), z: h.z - it.x * s + it.z * c, floor: h.y + FLOOR_Y });
      if (DRAWERS[it.model] && !it.tip) o.traverse((m) => { const mesh = m as Mesh; if (!mesh.isMesh) return; let cut = this.cuts.get(mesh.geometry); if (cut === undefined) { cut = splitDrawers(mesh.geometry); this.cuts.set(mesh.geometry, cut); } if (cut) cutAt.push([mesh, cut, it]); });
      g.add(o); if (THROWABLE[it.model] && !it.tip) loose.push({ id: `${h.id}:take${loose.length}`, model: it.model, obj: o });
      let col: Collider | null = null;
      if (it.box) { const b = it.box, wx = h.x + b.cx * c + b.cz * s, wz = h.z - b.cx * s + b.cz * c; col = this.collision.addBox(wx, wz, b.hx, b.hz, b.rot - h.yaw, b.tall ? 'furniture-tall' : 'furniture'); colliders.push(col); }
      const kind = HIDE_IN[it.model], sz = FURNITURE_SIZE[it.model];
      if (col && sz && !kind && !it.tip && !it.box?.tall && sz.h < 1.25 && Math.max(sz.w, sz.d) < 1.7) movable.push({ id: `${h.id}:move${movable.length}`, model: it.model, obj: o, col, house: h.id });
      if (kind && sz && !it.tip) spots.push({ id: `${h.id}:hide${spots.length}`, kind, x: h.x + it.x * c + it.z * s, z: h.z - it.x * s + it.z * c, y: h.y, front: it.ry + h.yaw, hx: sz.w / 2, hz: sz.d / 2, col });
    }
    g.updateMatrixWorld(true);
    for (const [mesh, cut, it] of cutAt) {
      mesh.geometry = cut.body; const sc = new Vector3(); mesh.getWorldScale(sc); const k = sc.x, front = new Vector3();
      for (const dc of cut.drawers) {
        const dm = new Mesh(dc.geo, mesh.material); dm.castShadow = dm.receiveShadow = true; dm.name = 'drawer'; mesh.add(dm); dm.updateMatrixWorld(true);
        front.set(dc.cx, dc.cy, dc.front); mesh.localToWorld(front); const dx = front.x - h.x, dz = front.z - h.z;            // (and in the house's frame, for the collider)
        drawerList.push({ id: `${h.id}:drawer${drawerList.length}`, house: h.id, mesh: dm, scale: k, x: front.x, y: front.y, z: front.z, nx: Math.sin(it.ry + h.yaw), nz: Math.cos(it.ry + h.yaw), w: dc.w * k, depth: dc.d * k, out: 0, col: null,
          hy: h.yaw, ry: it.ry, hw: (dc.w * k) / 2, cx: dx * c - dz * s, cz: dx * s + dz * c });
      }
    }
    const wins: HouseWindow[] = ov.shell.glass.map((w, i) => ({ id: `${h.id}:win${i}`, house: h.id, x: h.x + w.x * c + w.z * s, z: h.z - w.x * s + w.z * c, y: h.y + w.y, out: w.ry + h.yaw, w: w.w, h: w.h, sill: w.y - w.h / 2 - FLOOR_Y, floor: h.y + FLOOR_Y }));
    g.updateMatrixWorld(true); this.group.add(g); this.live.set(h.id, { group: g, colliders, mats, spots, loose, movable, wins, drawers: drawerList }); this.stats.pieces += items.length;
    if (story.length) void this.story?.placed(h.id, g, story);
    if (this.prepare) { g.visible = false; const show = (): void => { if (this.live.get(h.id)?.group === g) g.visible = true; }; this.prepare(g).then(show, show); }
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
    const l = this.live.get(id); if (!l) return; this.live.delete(id); this.group.remove(l.group); this.story?.dropped(id); const hh = this.houses.get(id); if (hh) this.onRelease?.(hh.x, hh.z, hh.r);
    for (const c of l.colliders) this.collision.remove(c); for (const m of l.mats) m.dispose(); this.stats.pieces = Math.max(0, this.stats.pieces - l.group.children.length);
  }
}
