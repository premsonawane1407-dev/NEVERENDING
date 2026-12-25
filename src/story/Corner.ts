/**
 * Place C of the story: the street corner where something went wrong (the owner's plan: "A broken necklace, a damaged phone, and a
 * photograph. This location provides evidence that something went wrong."). The nearest crossroads to her house, 35 m or more from it
 * (she left on foot for Marlowe's: this is the first corner on her way), chosen from the city's own street network, so it is the same corner
 * on every visit to the same city. On one of the streets leading off it, a few steps from the crossing: her necklace in the gutter against
 * the kerb, her phone on the sidewalk, and, face down by the kerb, the instant photograph he dropped. Lying where they fell, as a crime
 * scene is found before anyone has touched it (no tape, no markers: no one knows yet).
 */
import type { CityWorld } from '../city/CityWorld';
import { pointAt, type NetNode } from '../city/Net';
import { ROAD_HALF, SIDEWALK_OUT } from '../world/Layout';
import type { GroundSample } from '../world/Grading';
import { mulberry32 } from '../core/Rng';
import type { HerHouse } from './Story';

export interface CornerSpot { id: string; x: number; z: number; y: number; ry: number }
export interface Corner { node: string; x: number; z: number; spots: CornerSpot[] }

/** Where each piece lies, along the street from the crossing (s, metres) and across it (lat: from the street's middle; the kerb is at 3.5 m). */
export const CORNER_LAYOUT: ReadonlyArray<{ id: string; s: number; lat: number; surface: 'asphalt' | 'concrete' }> = [
  { id: 'C.necklace', s: 13.0, lat: ROAD_HALF - 0.22, surface: 'asphalt' },               // in the gutter, against the kerb
  { id: 'C.phone', s: 14.6, lat: (ROAD_HALF + SIDEWALK_OUT) / 2 + 0.15, surface: 'concrete' }, // on the sidewalk
  { id: 'C.polaroid', s: 16.3, lat: ROAD_HALF + 0.55, surface: 'concrete' },                // by the kerb, face down
];

/** The corner for her house, or null when there is no crossroads within `max` metres. */
export function findCorner(world: CityWorld, her: HerHouse, min = 35, max = 170): Corner | null {
  world.ensure(her.x - max - 40, her.z - max - 40, her.x + max + 40, her.z + max + 40);
  const nodes: NetNode[] = []; world.index.nodesNear(her.x, her.z, max, nodes);
  const junctions = nodes.filter((n) => n.cap === 'junction' && n.arms.length >= 3 && Math.hypot(n.x - her.x, n.z - her.z) >= min)
    .sort((a, b) => Math.hypot(a.x - her.x, a.z - her.z) - Math.hypot(b.x - her.x, b.z - her.z) || (a.id < b.id ? -1 : 1));
  const rnd = mulberry32((world.seed ^ her.key ^ 0x0c0c) >>> 0), g: GroundSample = { y: 0, surface: 'grass' }, P = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const n of junctions) {
    // the street leading off it toward her house first (her way), then the others; either side of it
    const arms = [...n.arms].sort((a, b) => armToward(a, n, her) - armToward(b, n, her));
    for (const arm of arms) {
      const e = arm.edge; if (e.len < 30) continue;
      const sides = rnd() < 0.5 ? [1, -1] : [-1, 1];
      for (const side of sides) {
        const spots: CornerSpot[] = []; let ok = true;
        for (const it of CORNER_LAYOUT) {
          const s = arm.atStart ? it.s : e.len - it.s; pointAt(e, s, side * it.lat, P); world.surfaceAt(P.x, P.z, g);
          if (g.surface !== it.surface) { ok = false; break; }
          const along = Math.atan2(P.tx, P.tz);
          spots.push({ id: it.id, x: P.x, z: P.z, y: g.y, ry: along + (rnd() - 0.5) * 1.6 });       // fallen anyhow
        }
        if (ok) return { node: n.id, x: n.x, z: n.z, spots };
      }
    }
  }
  return null;
}
/** How far an arm's heading is from the direction of her house (radians): her way to the corner comes along it. */
function armToward(a: NetNode['arms'][number], n: NetNode, her: HerHouse): number {
  const want = Math.atan2(her.z - n.z, her.x - n.x); let d = a.heading - want; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d);
}
