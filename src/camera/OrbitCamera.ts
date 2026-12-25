/**
 * The third-person camera: a full turn round the one you play, over either shoulder, kept out of walls and the ground. Numbers only, no three.js, so that it can
 * be tested; PlayerBody places the real camera with what it returns.
 *
 * Built after the Resident Evil 2 / 4 remakes and The Last of Us Part II (docs/CHARACTER_REALISM/LOCOMOTION.md):
 *   - The mouse turns the camera at once and exactly (aim is the latency-critical path); only the point it pivots on follows the body, on a critically damped
 *     spring, so a start, a stop or a sharp turn shows as a short lag, never as shake (John Nesky, "50 Game Camera Mistakes", GDC 2014: never let the camera
 *     fight the player's own input; Mark Haigh-Hutchinson, "Real-Time Cameras", 2009, ch. 7 on damped follow).
 *   - The pivot sits at shoulder height, beside her by the shoulder offset along the camera's own right, so the camera turns all the way round her (from behind
 *     you see her back over a shoulder, from in front her face and the torch) and she stays a little off the middle of the picture.
 *   - V swaps the shoulder (eased over about a third of a second), the mouse wheel draws the camera in or out, a middle click swings it back behind her;
 *     leaning out (Q / E held) takes the camera to that shoulder and out with her.
 *   - Walls: three rays (the middle of the view and either side of it, the width of the lens) find the nearest thing behind the pivot; the camera is pulled in
 *     at once and lets out slowly (instant in, eased out: no popping back through a wall, no seeing through one). The shoulder offset is cut back the same way
 *     beside a wall, and the camera is never put below the ground: looking up from low down it comes in instead (it does not dig in).
 */
export interface OrbitShot { back: number; side: number; height: number }
/** horizontal distance along the unit ray (dx, dz) from (x, z) to the first tall thing, or `max` */
export type OrbitCast = (x: number, z: number, dx: number, dz: number, max: number) => number;

export const ORBIT = {
  /** pivot follow (rad/s of a critically damped spring): across the ground, and up and down (stiffer, so steps and curbs do not bob the picture) */ follow: 11, followY: 16,
  /** the shoulder swap (rad/s) */ shoulder: 9,
  /** mouse-wheel zoom: range (times the shot's distance) and the factor of one notch */ zoomMin: 0.75, zoomMax: 2.6, notch: 1.12, zoomEase: 10,
  /** how fast the camera lets out again after a wall has pulled it in (m/s) */ letOut: 2.4,
  /** how far it keeps from walls (m) and the half-width of the lens it keeps clear (m) */ wall: 0.25, probe: 0.16,
  /** lowest the camera may go above the ground under it (m) */ floor: 0.3,
  /** swinging back behind her (middle click): rate (1/s) */ recenter: 9,
};

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** how far the camera may be behind the pivot (x, z) along -forward before something tall is in the way, over the width of the lens */
export function clearBehind(x: number, z: number, yaw: number, want: number, cast: OrbitCast): number {
  const bx = Math.sin(yaw), bz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), p = ORBIT.probe;      // (behind = -forward; right of the view)
  let d = want;
  for (const o of [0, -p, p]) d = Math.min(d, cast(x + rx * o, z + rz * o, bx, bz, want + ORBIT.wall) - ORBIT.wall);
  return Math.max(0.05, d);
}

export interface OrbitPlace { x: number; y: number; z: number; /** distance from the pivot it ended up at */ d: number; /** the pivot */ px: number; py: number; pz: number }

/**
 * Where the camera goes: pivot (x, ground + shot.height, z) moved `side` metres along the view's right (a negative side is the left shoulder), then `back` metres
 * back along the view, pitched. Walls pull it in; the ground under it stops it going lower (then it comes in, not down). Pure, for tests.
 */
export function orbitPosition(out: OrbitPlace, x: number, z: number, ground: number, yaw: number, pitch: number, back: number, side: number, height: number, cast: OrbitCast, groundAt: (x: number, z: number) => number): OrbitPlace {
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), sg = side < 0 ? -1 : 1;
  const s = sg * clamp(cast(x, z, rx * sg, rz * sg, Math.abs(side) + ORBIT.wall) - ORBIT.wall, 0, Math.abs(side));   // not out through a wall beside them
  const px = x + rx * s, pz = z + rz * s, py = ground + height, flat = Math.cos(pitch);
  let d = back;
  if (flat > 0.01) d = Math.min(d, clearBehind(px, pz, yaw, d * flat, cast) / flat);
  // looking up from below: the camera would go under the ground; bring it in along the view instead
  const sp = Math.sin(pitch); if (sp > 0.02) { const room = py - (ground + ORBIT.floor); d = Math.min(d, Math.max(0.2, room / sp)); }
  let cx = px + Math.sin(yaw) * flat * d, cz = pz + Math.cos(yaw) * flat * d, cy = py - sp * d;
  const g = groundAt(cx, cz) + ORBIT.floor; if (cy < g) cy = g;
  out.x = cx; out.y = cy; out.z = cz; out.d = d; out.px = px; out.py = py; out.pz = pz; return out;
}

interface Damped { x: number; v: number }
function damp(s: Damped, target: number, omega: number, dt: number): void {          // critically damped, exact for any step
  if (dt <= 0) return; const e = Math.exp(-omega * dt), d0 = s.x - target, c = s.v + omega * d0; s.x = target + (d0 + c * dt) * e; s.v = (s.v - omega * c * dt) * e;
}

export class OrbitCamera {
  /** +1 right shoulder, -1 left */ shoulder = 1;
  /** times the shot's distance (mouse wheel). A little further out than the old close shot (she fills the left third of the picture from the hips up) */ zoom = 1.3;
  /** swinging back behind her until the mouse moves */ recentering = false;
  /** leaning out to look round a corner, against the view: -1 to the left (Q), +1 to the right (E). The camera goes to that shoulder and out with her */ lean = 0;
  private readonly fx: Damped = { x: 0, v: 0 }; private readonly fy: Damped = { x: 0, v: 0 }; private readonly fz: Damped = { x: 0, v: 0 };
  private readonly side: Damped = { x: 1, v: 0 }; private z = 1.3; private allowed = -1; private fresh = true;
  readonly place: OrbitPlace = { x: 0, y: 0, z: 0, d: 0, px: 0, py: 0, pz: 0 };

  reset(): void { this.fresh = true; this.allowed = -1; }
  swapShoulder(): void { this.shoulder = -this.shoulder; }
  zoomBy(notches: number): void { this.zoom = clamp(this.zoom * ORBIT.notch ** notches, ORBIT.zoomMin, ORBIT.zoomMax); }
  recenter(): void { this.recentering = true; }

  /** while recentering: the view yaw to use this frame, eased toward behind her (heading: a model's, 0 = +z). Stops itself once there. */
  steer(viewYaw: number, heading: number, dt: number): number {
    if (!this.recentering) return viewYaw;
    const behind = wrap(heading + Math.PI), err = wrap(behind - viewYaw);
    if (Math.abs(err) < 0.01) { this.recentering = false; return behind; }
    return wrap(viewYaw + err * (1 - Math.exp(-ORBIT.recenter * dt)));
  }

  /**
   * Place the camera for this frame. (x, z, ground): where the body stands (interpolated); yaw / pitch: the view (exact, never smoothed here); shot: distance,
   * shoulder offset and height for the moment (walk / run / taken, from chase.ts).
   */
  update(dt: number, x: number, z: number, ground: number, yaw: number, pitch: number, shot: OrbitShot, cast: OrbitCast, groundAt: (x: number, z: number) => number): OrbitPlace {
    if (this.fresh) { this.fx.x = x; this.fz.x = z; this.fy.x = ground; this.fx.v = this.fy.v = this.fz.v = 0; this.side.x = this.shoulder; this.side.v = 0; this.z = this.zoom; this.fresh = false; }
    else { damp(this.fx, x, ORBIT.follow, dt); damp(this.fz, z, ORBIT.follow, dt); damp(this.fy, ground, ORBIT.followY, dt); damp(this.side, Math.abs(this.lean) > 0.2 ? Math.sign(this.lean) : this.shoulder, ORBIT.shoulder, dt); this.z += (this.zoom - this.z) * (1 - Math.exp(-ORBIT.zoomEase * dt)); }
    // the body may not get further from the pivot than a little (a teleport, a long frame)
    if (Math.hypot(this.fx.x - x, this.fz.x - z) > 1.5) { this.fx.x = x; this.fz.x = z; this.fx.v = this.fz.v = 0; }
    const want = shot.back * this.z, p = orbitPosition(this.place, this.fx.x, this.fz.x, this.fy.x, yaw, pitch, want, (shot.side + 0.3 * Math.abs(this.lean)) * this.side.x, shot.height, cast, groundAt);
    // instant in, eased out
    if (this.allowed < 0 || p.d < this.allowed) this.allowed = p.d; else this.allowed = Math.min(p.d, this.allowed + ORBIT.letOut * dt);
    if (this.allowed < p.d - 1e-4) {
      const flat = Math.cos(pitch), k = this.allowed; p.x = p.px + Math.sin(yaw) * flat * k; p.z = p.pz + Math.cos(yaw) * flat * k; p.y = Math.max(p.py - Math.sin(pitch) * k, groundAt(p.x, p.z) + ORBIT.floor); p.d = k;
    }
    return p;
  }
}

/**
 * How much the torch and the head should go where the camera looks (1) rather than where she is going (0): a person searches with the light where you are
 * looking while you look past them, but once you have swung the camera round in front of them they are not going to shine it back at you over their shoulder.
 * `heading` a model's (0 = +z), `viewYaw` the view's (0 looks down -z).
 */
export function attention(heading: number, viewYaw: number, speed = 0): number {
  // standing, she searches wherever you look up to 100 degrees aside (fading out by 150); on the move she keeps the light more on her way (60 .. 115 degrees),
  // as a person walking lights the path and only glances the torch aside (Patla & Vickers 1997: walkers fixate the path a step or two ahead)
  const m = clamp(speed / 1.2, 0, 1), lo = 1.75 - m * 0.7, hi = 2.6 - m * 0.6;
  const off = Math.abs(wrap(viewYaw + Math.PI - heading)), t = clamp((off - lo) / (hi - lo), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}
