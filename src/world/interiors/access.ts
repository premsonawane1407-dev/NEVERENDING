/**
 * Which houses can be walked into, and which doors are locked (the directive's "explore accessible houses ... discover locked doors").
 * A pure function of the lot's key, on its own random stream, so the city's layout does not move and a house is the same every visit.
 * Abandoned (neglected) streets have more houses standing open and fewer doors locked; tidy streets the other way round. Every house's
 * front door can be tried: one that cannot be entered is simply locked.
 */
import { mulberry32 } from '../../core/Rng';

export type Zone = 'established' | 'quiet' | 'neglected';
export interface Access { enterable: boolean; frontLocked: boolean; backLocked: boolean }

const ODDS: Record<Zone, { enter: number; front: number; back: number }> = {
  established: { enter: 0.32, front: 0.45, back: 0.5 },
  quiet: { enter: 0.38, front: 0.35, back: 0.4 },
  neglected: { enter: 0.58, front: 0.15, back: 0.25 },
};

export function accessOf(key: number, zone: Zone, procedural: boolean): Access {
  if (!procedural) return { enterable: false, frontLocked: true, backLocked: true };
  const r = mulberry32((key ^ 0x0d0045ed) >>> 0), o = ODDS[zone], enterable = r() < o.enter;
  if (!enterable) return { enterable, frontLocked: true, backLocked: true };
  let frontLocked = r() < o.front; const backLocked = r() < o.back;
  if (frontLocked && backLocked) frontLocked = false;                                            // never a walk-in house with no way in
  return { enterable, frontLocked, backLocked };
}
