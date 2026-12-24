/**
 * The over-the-shoulder view, as arithmetic (no three.js): where the camera goes and which way the body faces, in the manner of the recent Resident Evil games -
 * close behind one shoulder, pulled in by walls, the person turning with where you look and backing away without turning round.
 * View yaw is the player's (0 = looking down -z); a heading is a model's (0 = facing +z).
 */
export interface Shot { /** metres behind the shoulder, along the view */ back: number; /** metres to the right of the person */ side: number; /** metres above the ground they stand on */ height: number }
export const CHASE = {
  /** right on the shoulder: they fill the left third from the hips up */ walk: { back: 1.02, side: 0.4, height: 1.56 } as Shot,
  run: { back: 1.38, side: 0.44, height: 1.52 } as Shot,
  /** while they are being taken: further off and well to the side, so both of them can be seen */ taken: { back: 3.2, side: 1.5, height: 1.55 } as Shot,
  /** the lens is narrowed by this much from out here, so that a close person is not stretched */ lens: 0.82,
  /** how far the camera keeps from a wall (m) */ wall: 0.25,
  /** how far you can look up or down (radians) */ pitchLimit: 0.9,
};
/** horizontal distance along the unit ray (dx, dz) to the first tall thing, or `max` */
export type Cast = (x: number, z: number, dx: number, dz: number, max: number) => number;

const RAD = Math.PI / 180;
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** Writes the camera's place into `out` and returns how far behind the shoulder it ended up. */
export function chasePosition(out: { x: number; y: number; z: number }, x: number, z: number, ground: number, yaw: number, pitch: number, shot: Shot, cast: Cast): number {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const side = clamp(cast(x, z, rx, rz, shot.side + CHASE.wall) - CHASE.wall, 0, shot.side);          // not out through a wall beside them
  const px = x + rx * side, pz = z + rz * side, py = ground + shot.height, flat = Math.cos(pitch);
  let d = shot.back;
  if (flat > 0.01) d = Math.min(d, Math.max(0.05, (cast(px, pz, -fx, -fz, d * flat + CHASE.wall) - CHASE.wall) / flat));
  out.x = px - fx * flat * d; out.z = pz - fz * flat * d; out.y = Math.max(py - Math.sin(pitch) * d, ground + 0.35);
  return d;
}

export interface Facing { heading: number; backwards: boolean; turning: boolean }

/** One step of which way they face. Moving, they turn with their legs (part of the way, so the torch stays ahead); pulling back, they back away; standing, they come round once you have looked far enough aside. */
export function faceStep(f: Facing, yaw: number, vx: number, vz: number, speed: number, sprinting: boolean, dt: number): void {
  const view = wrap(yaw + Math.PI);
  let target = f.heading;
  if (speed > 0.25) {
    f.turning = true;                                                                 // on stopping they square up to where you look
    let rel = wrap(Math.atan2(vx, vz) - view);
    f.backwards = !sprinting && Math.abs(rel) > (f.backwards ? 80 : 100) * RAD;
    if (f.backwards) rel = wrap(rel - Math.PI);
    target = view + (sprinting ? rel : clamp(rel, -55 * RAD, 55 * RAD));
  } else {
    f.backwards = false;
    const off = Math.abs(wrap(view - f.heading));
    if (off > 55 * RAD) f.turning = true; else if (off < 6 * RAD) f.turning = false;
    if (f.turning) target = view;
  }
  const rate = (speed > 0.25 ? 9 : 5) * dt;
  f.heading = wrap(f.heading + clamp(wrap(target - f.heading), -rate, rate));
}

/** where the torch arm points: at what you look at, as far as a shoulder goes */
export const armYaw = (heading: number, yaw: number): number => wrap(heading + clamp(wrap(yaw + Math.PI - heading), -75 * RAD, 75 * RAD));
