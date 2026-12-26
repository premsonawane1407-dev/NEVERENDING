/**
 * Place E of the story: the final room (the owner's plan: "The player discovers the final evidence of her murder and the identity of the
 * serial killer"; "The final location contains the last remnants of the woman's date night"; the finale "should connect the opening mystery,
 * her date, the serial killer, and the repeating street").
 *
 * It is his own house, in a lived-in street 110 to 320 m from the empty house he rented (place D): the house with every light on that the
 * player has been making for since the first night (the opening's "distant house with one illuminated window"; the detective's notes: "a light
 * in here at night. Power was cut in Nov."). Until the final pursuit begins it is shut and dark like any other house; once it has begun it is
 * the lit house, its front door standing open, and the room at its heart has a table laid for two (StoryHost, furnish 'final').
 * Chosen from the city's own lots by their stable keys, so it is the same house on every visit.
 */
import type { CityWorld } from '../city/CityWorld';
import { frameToWorld, frameYaw } from '../city/EdgeField';
import { HOUSE_FRONT_X } from '../world/Layout';
import { accessOf } from '../world/interiors/access';
import { mulberry32 } from '../core/Rng';
import type { SafeHouse } from '../hunt/SafeHouse';
import type { HerHouse } from './Story';
import type { Hideout } from './Hideout';
import type { Marlowes } from './Marlowes';

export interface FinalHouse { key: number; x: number; z: number; /** the lit house as the hunt shows it (its front walk is where the player arrives) */ lit: SafeHouse }

export function findFinalHouse(world: CityWorld, her: HerHouse, hideout: Hideout, marlowes: Marlowes | null, min = 110, max = 320): FinalHouse | null {
  const R = max + 60, P = { x: 0, z: 0, tx: 0, tz: 0 }, rnd = mulberry32((world.seed ^ her.key ^ 0xe11) >>> 0);
  const edges = world.ensure(hideout.x - R, hideout.z - R, hideout.x + R, hideout.z + R).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const found: Array<FinalHouse & { score: number }> = [];
  for (const e of edges) for (const lot of world.ctx(e).lots) {
    if (lot.key === her.key || lot.key === marlowes?.key || lot.key === hideout.key || lot.zone === 'neglected') continue;      // (a lit window in a lived-in street: the neighbours saw it)
    const v = world.lib.variants[lot.variant]!; if (v.glb) continue;
    const a = accessOf(lot.key, lot.zone, true); if (!a.enterable || a.frontLocked) continue;
    frameToWorld(e, -lot.z0, lot.side * (HOUSE_FRONT_X + v.parts.footprint.d / 2), P);
    const x = P.x, z = P.z, d = Math.hypot(x - hideout.x, z - hideout.z); if (d < min || d > max) continue;
    if (Math.hypot(x - her.x, z - her.z) < 90 || (marlowes && Math.hypot(x - marlowes.x, z - marlowes.z) < 60)) continue;
    const house = { x, y: lot.houseY + 0.04, z, yaw: (lot.side < 0 ? Math.PI / 2 : -Math.PI / 2) + frameYaw(e, -lot.z0) };
    frameToWorld(e, -lot.doorZ, lot.side * (HOUSE_FRONT_X - 1.2), P);
    found.push({ key: lot.key, x, z, lit: { x: P.x, z: P.z, house, variant: lot.variant }, score: -Math.abs(d - 200) / 200 + rnd() * 0.8 });   // about 200 m on, mostly
  }
  found.sort((p, q) => q.score - p.score || p.key - q.key);
  const best = found[0]; if (!best) return null; const { score: _s, ...h } = best; return h;
}
