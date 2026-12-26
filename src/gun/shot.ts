/**
 * Where a revolver shot goes and what it meets (docs/EXPANSION/GUN_PLAN.md, "Aiming" and "What a shot does"). Pure: numbers in, numbers out.
 *
 * The bullet leaves along the line of the sights as they were when the shot broke (the view's yaw and pitch, turned by the aim's wander and the
 * trigger's drag at that instant), plus the gun's own small spread. A .38 Special leaves a 2-inch barrel at about 230 m/s and drops only a few
 * millimetres over the distances a street or a house allows, so the path is a straight line out to SHOT.range.
 *
 * What stops it: a wall, a house front, a door, a tree, a car (any collider of the street's collision, src/physics/Collision2D.ts) unless it passes
 * over a low one (a fence, a low wall, a car's bonnet: colliders with `top`); the ground; her body. A real .38 goes through a stud wall's
 * plasterboard, but not reliably through brick, a car's body or a door's frame; the game counts every wall as stopping it, so she can never be hit
 * through one by luck (the plan: the gun buys time when you face her, it is not a way to hunt her).
 *
 * Her body is a standing cylinder (shoulders about 0.48 m across, the Huntress's height), split by height into head, body and legs so that the next
 * stage can tell how hard the hit was.
 */
export const SHOT = {
  /** metres the shot is followed (the town's streets are shorter than this) */ range: 80,
  /** her body as a standing cylinder: radius (m), from this height above the ground to her height */ her: { r: 0.24, foot: 0.08, height: 1.86 },
  /** by height as a fraction of her height: above `head` the head, above `legs` the body, below it the legs */ parts: { head: 0.86, legs: 0.5 },
};

export type HitPart = 'head' | 'body' | 'legs';
export interface V3 { x: number; y: number; z: number }
/** A standing cylinder: the centre of its base on the ground (x, ground y, z), its radius, its bottom and top above the ground. */
export interface Capsule { x: number; y: number; z: number; r: number; foot: number; height: number }

export interface ShotOutcome {
  /** what stopped it */ stop: 'her' | 'wall' | 'ground' | 'nothing';
  /** for a hit: which part */ part: HitPart | null;
  /** metres along the shot to where it stopped */ t: number;
  /** where it stopped */ point: V3;
  /** the shot's direction (unit) */ dir: V3;
}

/**
 * The shot's direction (unit) from the view: `yaw`/`pitch` as the player's (yaw 0 looks along -Z, + turns left; pitch + looks up), turned by the
 * aim's wander (`swayYaw` + to the right, `swayPitch` + up, degrees) and the gun's spread (radians, the same senses).
 */
export function shotDirection(yaw: number, pitch: number, swayYawDeg: number, swayPitchDeg: number, spreadYaw: number, spreadPitch: number, out: V3 = { x: 0, y: 0, z: -1 }): V3 {
  const D = Math.PI / 180, y = yaw - swayYawDeg * D - spreadYaw, p = pitch + swayPitchDeg * D + spreadPitch, c = Math.cos(p);
  out.x = -Math.sin(y) * c; out.y = Math.sin(p); out.z = -Math.cos(y) * c; return out;
}

/** Where along the ray (from `o`, unit `d`) it enters the standing cylinder, and at what height above its base; null if it misses within `maxT`. */
export function hitCylinder(o: V3, d: V3, c: Capsule, maxT: number): { t: number; h: number } | null {
  // the horizontal circle: |(o + d t) - c|_xz = r
  const fx = o.x - c.x, fz = o.z - c.z, a = d.x * d.x + d.z * d.z;
  let t0 = -Infinity, t1 = Infinity;
  if (a < 1e-12) { if (fx * fx + fz * fz > c.r * c.r) return null; }
  else {
    const b = fx * d.x + fz * d.z, cc = fx * fx + fz * fz - c.r * c.r, disc = b * b - a * cc; if (disc < 0) return null;
    const s = Math.sqrt(disc); t0 = (-b - s) / a; t1 = (-b + s) / a;
  }
  // the heights: c.y + foot .. c.y + height
  const lo = c.y + c.foot, hi = c.y + c.height;
  if (Math.abs(d.y) < 1e-12) { if (o.y < lo || o.y > hi) return null; }
  else { let u0 = (lo - o.y) / d.y, u1 = (hi - o.y) / d.y; if (u0 > u1) { const x = u0; u0 = u1; u1 = x; } t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); }
  if (t0 > t1 || t1 < 0) return null;
  const t = Math.max(0, t0); if (t > maxT) return null;
  return { t, h: o.y + d.y * t - c.y };
}

/** Which part a hit `h` metres above her feet is (of `height`). */
export function partAt(h: number, height: number): HitPart {
  const k = h / height, P = SHOT.parts; return k >= P.head ? 'head' : k >= P.legs ? 'body' : 'legs';
}

/**
 * Follow one shot. `walls(ox, oz, dx, dz, maxH, heightAt)`: the horizontal distance (m) along the unit horizontal direction to the first thing that
 * stops a bullet at that point's height (`heightAt(h)` gives the bullet's height above the ground at horizontal distance h), or `maxH` if none;
 * `groundY`: the ground's height under the shot (the street is close to level over a shot's length); `her`: her body when she is there.
 */
export function followShot(
  o: V3, d: V3, groundY: number, her: Capsule | null,
  walls: (ox: number, oz: number, dx: number, dz: number, maxH: number, heightAt: (h: number) => number) => number,
): ShotOutcome {
  const out: ShotOutcome = { stop: 'nothing', part: null, t: SHOT.range, point: { x: 0, y: 0, z: 0 }, dir: { x: d.x, y: d.y, z: d.z } };
  let best = SHOT.range;
  // the ground (looking down at it)
  if (d.y < -1e-6) { const tg = (groundY - o.y) / d.y; if (tg >= 0 && tg < best) { best = tg; out.stop = 'ground'; } }
  // walls: in the plane, then back to the 3-D distance
  const dh = Math.hypot(d.x, d.z);
  if (dh > 1e-6) {
    const ux = d.x / dh, uz = d.z / dh, maxH = best * dh;
    const h = walls(o.x, o.z, ux, uz, maxH, (s) => o.y + d.y * (s / dh) - groundY);
    if (h < maxH) { best = h / dh; out.stop = 'wall'; }
  }
  // her: only if she is nearer than whatever else
  if (her) { const hit = hitCylinder(o, d, her, best); if (hit) { best = hit.t; out.stop = 'her'; out.part = partAt(hit.h, her.height); } }
  out.t = best; out.point.x = o.x + d.x * best; out.point.y = o.y + d.y * best; out.point.z = o.z + d.z * best;
  return out;
}

/**
 * The view's kick and the gun's flip after a shot (0 .. 1 .. 0 over time since the shot, s): a fast rise to the peak at `peak` seconds and a slower
 * return, t/T · e^(1 - t/T) (the shape of a snub revolver's muzzle rise in slow-motion footage: up in a few hundredths of a second, back by about a
 * third of a second for someone not trained to drive it down).
 */
export function recoilCurve(t: number, peak = RECOIL.peak): number { if (t <= 0) return 0; const u = t / peak; return u * Math.exp(1 - u); }

export const RECOIL = {
  /** seconds from the shot to the top of the flip */ peak: 0.06,
  /** the view jolts this much (degrees up, and up to this much sideways either way) */ kick: 1.6, kickSide: 0.5,
  /** no second shot sooner than this (s): the gun has to come back down onto the target */ again: 0.5,
};

/**
 * Does a bullet at height `h` (m above the ground) pass this collider? Over a low thing it does (`top`, set on fences and low walls; and these
 * tags' usual heights: a car's roof, a mailbox, a porch's steps, low furniture); through a bush or a hedge, and through the town's invisible edge, it
 * does (leaves and twigs do not stop a bullet). An overhang (`ceiling`) is above the line of the street's walls and never stops it here.
 */
export const LOW_TOPS: Readonly<Record<string, number>> = { car: 1.45, mailbox: 1.15, porch: 0.6, furniture: 0.95, prop: 0.9 };
const THROUGH = new Set(['bush', 'edge', 'ceiling']);
export function bulletPasses(tag: string, top: number | undefined, ceiling: number | undefined, h: number): boolean {
  if (THROUGH.has(tag) || ceiling !== undefined) return true;
  const t = top ?? LOW_TOPS[tag]; return t !== undefined && h > t;
}
