/**
 * Place D of the story: the empty house he rented (the owner's plan: "An abandoned property associated with the serial killer", "the
 * connection between the abandoned properties and the events"). A walk-in house in one of the city's neglected streets, where most houses
 * stand empty and doors are left open (interiors/access.ts), 60 to 450 m from the corner where she was taken (he drove her from there) and
 * at least 90 m from her house; where no neglected street is that near, the nearest walk-in house 60 to 260 m off that stood empty (it is
 * furnished as left to rot all the same: `abandoned`); chosen from the city's own lots by their stable keys, so it is the same house on every visit. Furnished as
 * the neglected houses are (dust, things knocked over), with his things and the detective's page left in it (evidence.ts, place D). Its
 * front door stands ajar: a house left open in a dead street is what the eye goes to at night (StoryHost sets it).
 */
import type { CityWorld } from '../city/CityWorld';
import { frameToWorld } from '../city/EdgeField';
import { HOUSE_FRONT_X } from '../world/Layout';
import { accessOf } from '../world/interiors/access';
import { mulberry32 } from '../core/Rng';
import type { HerHouse } from './Story';
import type { Corner } from './Corner';
import type { Marlowes } from './Marlowes';

export interface Hideout { key: number; x: number; z: number; /** in a neglected street (false: an empty house in a lived-in one) */ neglected: boolean }

export function findHideout(world: CityWorld, her: HerHouse, corner: Corner | null, marlowes: Marlowes | null, min = 60, max = 450, near = 260): Hideout | null {
  const from = corner ?? her, R = max + 60, P = { x: 0, z: 0, tx: 0, tz: 0 }, rnd = mulberry32((world.seed ^ her.key ^ 0xd0d) >>> 0);
  const edges = world.ensure(from.x - R, from.z - R, from.x + R, from.z + R).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const found: Array<Hideout & { score: number }> = [];
  for (const e of edges) for (const lot of world.ctx(e).lots) {
    if (lot.key === her.key || lot.key === marlowes?.key) continue;
    const v = world.lib.variants[lot.variant]!; if (v.glb) continue;
    const a = accessOf(lot.key, lot.zone, true); if (!a.enterable || a.frontLocked) continue;
    frameToWorld(e, -lot.z0, lot.side * (HOUSE_FRONT_X + v.parts.footprint.d / 2), P);
    const d = Math.hypot(P.x - from.x, P.z - from.z), neglected = lot.zone === 'neglected'; if (d < min || d > (neglected ? max : near) || Math.hypot(P.x - her.x, P.z - her.z) < 90) continue;
    found.push({ key: lot.key, x: P.x, z: P.z, neglected, score: (neglected ? 2 : 0) - d / max + rnd() * 0.6 });   // a neglected street's, the nearer mostly
  }
  found.sort((p, q) => q.score - p.score || p.key - q.key);
  const best = found[0]; if (!best) return null; const { score: _s, ...h } = best; return h;
}
