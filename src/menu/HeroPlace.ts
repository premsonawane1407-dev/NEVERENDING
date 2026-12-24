/**
 * The place the menu is filmed from, and where a new game starts: the most cinematic spot found on the map (scouted by tools/menu/scout.mjs, composed with
 * tools/menu/framing.mjs, baked by tools/menu/heropoint.mjs into heroPlaces.data.ts). No three.js here: pure functions over plain data, unit-tested.
 *
 * The opening camera glides along the road centre line toward the place, so each place carries the centre line for 30 m behind it ("track"). Everything
 * is checked against the LIVE city before it is used: if the street generator ever changes, the place is refused and the game falls back to its old
 * spawn point instead of putting the camera inside a house.
 */
import { HERO_DATA, type HeroData } from './heroPlaces.data';
import { FINAL_YAW_OFFSET } from './IntroShots';
import { angleDelta } from './timeline';

export type { HeroData };
export interface HeroSpawn { x: number; z: number; yaw: number; edge: string }
export interface TrackPoint { x: number; z: number; yaw: number }
/** The city queries a place is validated with (CityWorld implements them all). `ensure` makes the city generate the streets in a rectangle: it only knows the roads it has been asked about. */
export interface WorldProbe { readonly seed: number; onRoad(x: number, z: number): boolean; groundY(x: number, z: number): number; ensure?(x0: number, z0: number, x1: number, z1: number): unknown }

/** Name -> place; `want` is a place id, or a 0-based index; anything else (or nothing) gives the default, the first. */
export function pickHero(want: string | null | undefined, places: readonly HeroData[] = HERO_DATA): HeroData {
  const first = places[0]; if (!first) throw new Error('no hero places baked: run tools/menu/heropoint.mjs');
  if (!want) return first;
  const byId = places.find((p) => p.id === want); if (byId) return byId;
  const n = Number(want); return Number.isInteger(n) && n >= 0 && n < places.length ? places[n]! : first;
}
export const heroIds = (places: readonly HeroData[] = HERO_DATA): string[] => places.map((p) => p.id);

/** The game starts looking where the menu looks: the road's heading turned FINAL_YAW_OFFSET to the left. */
export const heroSpawn = (h: HeroData): HeroSpawn => ({ x: h.x, z: h.z, yaw: h.yaw + FINAL_YAW_OFFSET, edge: h.edge });

/**
 * The road centre line `back` metres behind the place (0 = the place itself): a Catmull-Rom curve through the baked points, with the heading blended
 * the short way round. Beyond the baked track it carries on in a straight line along the last heading.
 */
export function trackAt(h: HeroData, back: number, out: TrackPoint = { x: 0, z: 0, yaw: 0 }): TrackPoint {
  const t = h.track, n = t.length, last = t[n - 1]!;
  if (back <= 0) { out.x = t[0]![1]; out.z = t[0]![2]; out.yaw = t[0]![3]; return out; }
  if (back >= last[0]) { const e = back - last[0]; out.x = last[1] + Math.sin(last[3]) * e; out.z = last[2] + Math.cos(last[3]) * e; out.yaw = last[3]; return out; }   // "behind" is opposite the heading (-sin, -cos)
  let k = 0; while (k < n - 2 && t[k + 1]![0] <= back) k++;
  const p1 = t[k]!, p2 = t[k + 1]!, u = (back - p1[0]) / (p2[0] - p1[0]), u2 = u * u, u3 = u2 * u;
  // the end segments borrow a mirrored neighbour (a straight continuation), so the curve keeps a steady pace right up to both ends
  const x0 = k > 0 ? t[k - 1]![1] : 2 * p1[1] - p2[1], z0 = k > 0 ? t[k - 1]![2] : 2 * p1[2] - p2[2];
  const x3 = k + 2 < n ? t[k + 2]![1] : 2 * p2[1] - p1[1], z3 = k + 2 < n ? t[k + 2]![2] : 2 * p2[2] - p1[2];
  const cr = (a: number, b: number, c: number, d: number): number => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
  out.x = cr(x0, p1[1], p2[1], x3); out.z = cr(z0, p1[2], p2[2], z3); out.yaw = p1[3] + angleDelta(p2[3], p1[3]) * u;
  return out;
}

/**
 * Is this place still where the data says it is? Returns null if it is usable, else the reason it was refused. Checks: same city seed, the place and the
 * whole glide are on the road, and the ground is still at the baked height (the terrain generator has not changed under it).
 */
export function validateHero(world: WorldProbe, h: HeroData, glide: number): string | null {
  if (world.seed !== h.seed) return `baked for city seed ${h.seed}, this city is seed ${world.seed}`;
  { let x0 = h.x, x1 = h.x, z0 = h.z, z1 = h.z; for (const p of h.track) { x0 = Math.min(x0, p[1]); x1 = Math.max(x1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } world.ensure?.(x0 - 80, z0 - 80, x1 + 80, z1 + 80); }   // streets around the place and the glide must exist before they can be asked about
  if (!world.onRoad(h.x, h.z)) return 'the place is no longer on a road';
  const gy = world.groundY(h.x, h.z); if (Math.abs(gy - h.groundY) > 0.2) return `the ground moved (${h.groundY.toFixed(2)} m baked, ${gy.toFixed(2)} m now)`;
  const p: TrackPoint = { x: 0, z: 0, yaw: 0 };
  for (let d = 2; d <= glide; d += 2) { trackAt(h, d, p); if (!world.onRoad(p.x, p.z)) return `the road track leaves the asphalt ${d} m behind the place`; }
  return null;
}

/** The place to use for `want`, or null (with the reason in `refused`) if the city no longer matches the baked data. */
export function resolveHero(world: WorldProbe, want: string | null | undefined, glide: number, places: readonly HeroData[] = HERO_DATA): { hero: HeroData | null; refused: string | null } {
  const hero = pickHero(want, places); const why = validateHero(world, hero, glide);
  return why ? { hero: null, refused: `${hero.id}: ${why}` } : { hero, refused: null };
}
