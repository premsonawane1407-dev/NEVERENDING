/**
 * Climbing over a tall board fence (a privacy fence, 1.88 m: too high to vault). No free motion capture of a fence climb has a licence this public
 * repository can take (docs/EXPANSION/STAGGER.md lists what was checked), so the climb is built in code, like the window climb (Windows.ts) and the squeeze
 * through a gap (Squeeze.ts): a context action with the view kept in the head, the eye carried along the path a real body's head takes over a fence, and
 * both hands, with the torch still in them, up on the top boards. It is one table (CLIMB.keys) and one pure function (climbPose), so a clip can take its
 * place later.
 *
 * The movement, phase by phase, from the parkour climb-up and wall run (Breaking Muscle, "How to Do a Parkour Wall Run": a short approach, one foot on
 * the wall between thigh and waist height, both hands to the edge at once, the lats pull the chest above the edge, then push down through the hands)
 * and from how people hop a high fence (a leg brought over with the knee to the chest, head and shoulders low, and down on the far side with the
 * knees bent):
 *  1. a step in and a dip (loading the legs);
 *  2. the jump: a foot on the boards, both hands catch the top, the eye just under it;
 *  3. the pull: the chest comes up to the top, the eye a fifth of a metre over it;
 *  4. the press: arms straight, leaning out over the top, looking down the far side;
 *  5. the legs over: a knee up and over, crouched on the top boards a moment, the body turned a little;
 *  6. the push off and the drop: about a metre's fall (half a second), landing with the knees bent, then up again.
 * About 3.6 s in all: a committed, slow action, as climbs are in the first-person games that show the hands doing it (Mirror's Edge, 2008; Outlast,
 * 2013; Dying Light, 2015) and as the context climbs of The Last of Us (2013, 2020) are. It is loud: the boards creak and thump (the sound record).
 *
 * She cannot follow: a big woman with a running chainsaw does not climb a six-foot fence, and her paths are planned on the floor (NavGrid), where the
 * fence is a wall, so she goes round, and the climb buys the length of her detour.
 */
import type { LabApp } from '../lab/LabApp';
import type { Collider } from '../physics/Collision2D';
import { distanceTo } from '../hunt/NavGrid';

export const CLIMB = {
  /** fences this tall can be climbed (m): over a vault (1.3) and up to a little over a privacy fence */ min: 1.5, max: 2.1,
  /** how near the fence must be to offer it (m from the fence's face to the player), and how square on (the view within this of the fence's normal) */ reach: 1.0, square: 0.55,
  /** the whole climb (s) */ time: 3.6,
  /** where it lands, out from the fence on the far side (m), and the clear ground it needs there (m) */ land: 0.55, room: 0.32,
  /** a step on the far side no more than this higher or lower (m) */ drop: 0.6,
  /** how loud the boards are (0..1) */ loud: 0.34,
  /**
   * The path, by progress u: s = metres along the fence's normal from its face (minus: the side she starts on), eye = how high the eye is, either
   * over the fence top ('top') or from where it stands ('stand'), pitch / roll of the view (degrees: + up / + to the right), hands = how far the
   * hands are up on the top boards (0 at her side as ever, 1 gripping the top).
   */
  keys: [
    { u: 0.0, s: NaN, eye: [0, 'stand'], pitch: NaN, roll: 0, hands: 0 },
    { u: 0.1, s: -0.42, eye: [-0.07, 'stand'], pitch: 22, roll: 0, hands: 0.35 },       // a step in, the legs loaded, looking up at the top
    { u: 0.2, s: -0.3, eye: [-0.12, 'top'], pitch: 18, roll: 0, hands: 1 },             // the jump: a foot on the boards, both hands on the top
    { u: 0.42, s: -0.22, eye: [0.2, 'top'], pitch: -8, roll: 0, hands: 1 },             // the pull: chest to the top
    { u: 0.56, s: -0.06, eye: [0.32, 'top'], pitch: -38, roll: -3, hands: 1 },          // the press: arms straight, leaning out over it, looking down the far side
    { u: 0.7, s: 0.12, eye: [0.22, 'top'], pitch: -30, roll: 8, hands: 0.5 },           // a knee up and over, crouched on the top boards, turned a little, pushing off
    { u: 0.84, s: 0.42, eye: [-0.38, 'stand'], pitch: -12, roll: 2, hands: 0 },         // down the far side: a fall of about a metre (0.5 s), landing with the knees deep
    { u: 1.0, s: 0.6, eye: [0, 'stand'], pitch: 0, roll: 0, hands: 0 },                 // up again
  ] as ReadonlyArray<{ u: number; s: number; eye: readonly [number, 'top' | 'stand']; pitch: number; roll: number; hands: number }>,
};

const ease = (t: number): number => t * t * (3 - 2 * t);
export interface ClimbPose { s: number; eye: number; pitch: number; roll: number; hands: number }
/**
 * Where the climb has her at progress u (0..1): `top` the fence's height and `stand` her standing eye height over the ground (m); `s0` where she
 * stood along the normal when it began, `pitch0` how she was looking (degrees). Each stretch eases in and out (smoothstep) between its keys.
 */
export function climbPose(u: number, top: number, stand: number, s0: number, pitch0: number, out: ClimbPose = { s: 0, eye: 0, pitch: 0, roll: 0, hands: 0 }): ClimbPose {
  const K = CLIMB.keys, t = Math.max(0, Math.min(1, u)); let i = 1; while (i < K.length - 1 && t > K[i]!.u) i++;
  const a = K[i - 1]!, b = K[i]!, k = ease((t - a.u) / (b.u - a.u));
  const S = (q: typeof a): number => (Number.isNaN(q.s) ? s0 : q.s), E = (q: typeof a): number => (q.eye[1] === 'top' ? top + q.eye[0] : stand + q.eye[0]), P = (q: typeof a): number => (Number.isNaN(q.pitch) ? pitch0 : q.pitch);
  out.s = S(a) + (S(b) - S(a)) * k; out.eye = E(a) + (E(b) - E(a)) * k; out.pitch = P(a) + (P(b) - P(a)) * k; out.roll = a.roll + (b.roll - a.roll) * k; out.hands = a.hands + (b.hands - a.hands) * k;
  return out;
}

/** a fence she could climb, near (x, z): its face point nearest her, the unit normal pointing away from her (toward the far side), and its top */
export interface FenceSpot { c: Collider; px: number; pz: number; nx: number; nz: number; top: number; s0: number; along: number; half: number }
export function fenceAhead(colliders: readonly Collider[], x: number, z: number, viewX: number, viewZ: number): FenceSpot | null {
  let best: FenceSpot | null = null, bd = Infinity;
  for (const c of colliders) {
    if (c.kind !== 'box' || c.top === undefined || c.top < CLIMB.min || c.top > CLIMB.max) continue;
    // the thin axis is the fence's normal; the long one runs along it
    const thinZ = c.hz <= c.hx, lx = c.cos, lz = c.sin, zx = -c.sin, zz = c.cos;
    const ax = thinZ ? lx : zx, az = thinZ ? lz : zz, half = thinZ ? c.hx : c.hz, thick = thinZ ? c.hz : c.hx;
    let nx = thinZ ? zx : lx, nz = thinZ ? zz : lz;
    const dx = x - c.cx, dz = z - c.cz, along = dx * ax + dz * az; let side = dx * nx + dz * nz;
    if (Math.abs(along) > half - 0.25) continue;                                       // not at its very end, by a post
    if (side > 0) { nx = -nx; nz = -nz; side = -side; }                                // the normal points from her to the far side
    const d = -side - thick; if (d < 0 || d > CLIMB.reach) continue;
    if (viewX * nx + viewZ * nz < CLIMB.square) continue;                              // she has to be facing it
    if (d < bd) { bd = d; best = { c, px: c.cx + ax * along, pz: c.cz + az * along, nx, nz, top: c.top, s0: side, along, half }; }
  }
  return best;
}

export interface FenceClimb {
  /** climbing now */ readonly busy: boolean;
  /** how far the eye is from where it stands (m, + up) and the view's roll (radians), for whoever has the camera (HuntHost adds them) */ readonly rise: number; readonly roll: number;
  /** how far the hands are up on the top boards (0..1) and where the top is in the view (camera space: up, ahead; m), for the first-person hands */
  readonly hands: { k: number; up: number; ahead: number };
  /** start a climb if a fence can be climbed right in front (Space from behind the shoulder, or the use key) */
  tryStart(heading?: number): boolean;
  onChange?: (what: 'over', at: { x: number; z: number }) => void;
  frame(dt: number): void;
}

export function createFenceClimb(app: LabApp): FenceClimb {
  const lab = app.lab, gp = lab.gameplay, play = app.play, ID = 'climb:fence';
  const pose: ClimbPose = { s: 0, eye: 0, pitch: 0, roll: 0, hands: 0 };
  let cur: { f: FenceSpot; t: number; ground: number; land: number; pitch0: number; yaw: number; noise: number; view: string } | null = null;
  let spot: FenceSpot | null = null, scan = 0, offered = false, rise = 0, roll = 0;
  const hands = { k: 0, up: 0, ahead: 0.4 };
  const clear = (x: number, z: number): boolean => !lab.collision.query(x, z, 0.8).some((c) => c.tag !== 'bush' && distanceTo(c, x, z) < CLIMB.room);
  const find = (heading?: number): FenceSpot | null => {
    const p = play.player, vx = heading === undefined ? -Math.sin(p.yaw) : Math.sin(heading), vz = heading === undefined ? -Math.cos(p.yaw) : Math.cos(heading);   // (the view looks down -z at yaw 0; a body's heading is +z at 0)
    const f = fenceAhead(lab.collision.query(p.x, p.z, CLIMB.reach + 1), p.x, p.z, vx, vz); if (!f) return null;
    const lx = f.px + f.nx * CLIMB.land, lz = f.pz + f.nz * CLIMB.land;
    if (!clear(lx, lz) || Math.abs(lab.groundY(lx, lz) - lab.groundY(p.x, p.z)) > CLIMB.drop) return null;
    return f;
  };
  const start = (f: FenceSpot): void => {
    const p = play.player, yaw = Math.atan2(-f.nx, -f.nz);                             // face the fence square on
    cur = { f, t: 0, ground: lab.groundY(p.x, p.z), land: lab.groundY(f.px + f.nx * CLIMB.land, f.pz + f.nz * CLIMB.land), pitch0: (p.pitch * 180) / Math.PI, yaw, noise: 0, view: app.settings.camera.view };
    app.settings.camera.view = 'first';
  };
  const api: FenceClimb = {
    get busy() { return !!cur; },
    get rise() { return rise; },
    get roll() { return roll; },
    hands,
    tryStart(heading) { if (cur || play.grab.lock) return false; const f = find(heading); if (!f) return false; start(f); return true; },
    frame(dt) {
      const p = play.player;
      scan -= dt;
      if (!cur && scan <= 0) {
        scan = 0.2; spot = find();
        if (spot && !offered) { offered = true; gp.interactions.add({ id: ID, x: spot.px, y: lab.groundY(spot.px, spot.pz) + 1.2, z: spot.pz, reach: CLIMB.reach + 0.5, label: () => (cur || !spot ? null : 'Climb over'), use: () => { if (spot && !cur) start(spot); } }); }
        else if (!spot && offered) { offered = false; gp.interactions.remove(ID); }
        else if (spot && offered) { gp.interactions.remove(ID); gp.interactions.add({ id: ID, x: spot.px, y: lab.groundY(spot.px, spot.pz) + 1.2, z: spot.pz, reach: CLIMB.reach + 0.5, label: () => (cur || !spot ? null : 'Climb over'), use: () => { if (spot && !cur) start(spot); } }); }
      }
      if (!cur) return;
      const c = cur, f = c.f; c.t = Math.min(1, c.t + dt / CLIMB.time); const u = c.t;
      const stand = p.cfg.eyeHeight;
      climbPose(u, f.top, stand, f.s0, c.pitch0, pose);
      // where she is along the normal; the ground under her eases from this side's to the far side's as she goes over
      const x = f.px + f.nx * pose.s, z = f.pz + f.nz * pose.s, g = u < 0.6 ? c.ground : c.land;
      const turn = Math.min(1, u * 5), yaw = p.yaw + Math.atan2(Math.sin(c.yaw - p.yaw), Math.cos(c.yaw - p.yaw)) * turn;
      p.teleport(x, z, yaw, (pose.pitch * Math.PI) / 180);
      rise = pose.eye + g - (lab.groundY(x, z) + stand);                                // (the eye over the ground she climbed from until she is over, the far side's after)
      roll = (pose.roll * Math.PI) / 180;
      // the top in the view: how far above the eye and how far ahead, for the hands on it
      hands.k = pose.hands; hands.up = f.top + c.ground - (g + pose.eye); hands.ahead = Math.max(0.18, -pose.s);
      if (c.noise === 0 && u >= 0.2) { c.noise = 1; gp.sounds.emit('disturb', f.px, f.pz, CLIMB.loud, true, 0.6); }     // a foot and both hands hit the boards
      if (c.noise === 1 && u >= 0.84) { c.noise = 2; gp.sounds.emit('fall', x, z, CLIMB.loud * 0.8, true, 0.4); api.onChange?.('over', { x, z }); }   // the landing
      if (!app.hunt) { play.grab.slow = 0; play.grab.oy = rise; play.grab.roll = roll; }
      if (u >= 1) {
        cur = null; rise = roll = 0; hands.k = 0; app.settings.camera.view = c.view as typeof app.settings.camera.view;
        if (!app.hunt) { play.grab.slow = 1; play.grab.oy = 0; play.grab.roll = 0; }
      }
    },
  };
  return api;
}
