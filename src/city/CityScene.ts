/** Glue between the Lab (renderer, lighting, play mode) and the city: switch (?world=city), spawn point. */
import type { CityWorld } from './CityWorld';
import { frameYaw, frameToWorld } from './EdgeField';

/** The streamed city is the world; ?world=lab brings back the old straight Lab street (look-dev, the e2e tools, A/B comparisons). */
export function cityRequested(): boolean { return typeof location === 'undefined' || new URLSearchParams(location.search).get('world') !== 'lab'; }
export function citySeed(): number { const s = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('seed')) : 0; return s > 0 ? Math.floor(s) : 7001; }

export interface Spawn { x: number; z: number; yaw: number; edge: string }
/** A decent place to start: on the right-hand sidewalk of a long, gently curving street near the origin, looking along it. */
export function findSpawn(world: CityWorld): Spawn {
  const es = world.ensure(-400, -400, 400, 400).filter((e) => Math.hypot((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2) < 420); es.sort((a, b) => Math.hypot(a.x0 + a.x1, a.z0 + a.z1) - Math.hypot(b.x0 + b.x1, b.z0 + b.z1));
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const e of es) {
    const c = world.ctx(e), len = c.eg.sB - c.eg.sA; if (len < 85 || c.eg.maxGrade > 0.05 || c.lots.length < 4) continue;
    const s = c.eg.sA + Math.min(28, len * 0.25); frameToWorld(e, s, 4.4, P); return { x: P.x, z: P.z, yaw: frameYaw(e, s), edge: e.id };
  }
  const e = es[0]!; const c = world.ctx(e); frameToWorld(e, (c.eg.sA + c.eg.sB) / 2, 4.4, P); return { x: P.x, z: P.z, yaw: frameYaw(e, 0), edge: e.id };
}
