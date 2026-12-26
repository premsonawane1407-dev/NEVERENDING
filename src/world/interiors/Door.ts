/**
 * A hinged door as pure logic (no three.js): where it hangs, how far it is open, whether it is locked, how it moves and what it sounds like.
 * Real doors (references in docs/EXPANSION/STAGE1_HOUSES.md): a residential interior door is about 0.8 m wide and 35 to 45 mm thick, an
 * exterior door about 0.9 m and 45 mm; a hand opens one through roughly 90 degrees in about a second (fast at first, then slowing as the
 * hand lets go), and closing it ends in the latch click. Pushed hard it swings on alone and slams. A locked door gives a few millimetres and
 * rattles in its frame. A door's swing is stopped by anyone standing in its way: it never pushes through a person.
 */
export type DoorSound = 'open' | 'close' | 'creak' | 'slam' | 'rattle' | 'unlock' | 'drift';
export interface DoorSpec {
  id: string;
  /** hinge position (world, metres) */ hx: number; hz: number;
  /** direction from the hinge to the latch edge when closed (radians, atan2(dz, dx)) */ closedAt: number;
  /** +1: opening turns the leaf anticlockwise seen from above (toward +angle), -1 clockwise */ swing: 1 | -1;
  width: number; thick: number;
  /** the floor height under it (world) */ y: number;
  /** a front or back door (heavier, louder, the sound carries outside) */ outer: boolean;
  locked: boolean;
}
export interface DoorEvent { door: Door; sound: DoorSound; /** 0..1 how loud */ loud: number }
/** someone near the door, as a circle (the player, her) */
export interface Body { x: number; z: number; r: number }

const OPEN = (95 * Math.PI) / 180;

export class Door {
  readonly spec: DoorSpec;
  /** how far open (radians, 0 = shut) */ angle = 0;
  /** where it is heading */ target = 0;
  /** angular speed (rad/s) */ vel = 0;
  /** the body the leaf ran into on the last update while swinging hard (an index into `bodies`), and how fast (rad/s); -1 when none */ hit = -1; hitSpeed = 0;
  locked: boolean;
  /** set when it moved this frame (the view rewrites its matrix) */ dirty = true;
  private rattleT = 0;
  /** the pull toward the target (stiffness): a hand's 26; a door drifting by itself, far less (`drift`) */ private pull = 26;
  constructor(spec: DoorSpec, state?: { angle: number; locked: boolean }) { this.spec = spec; this.locked = state?.locked ?? spec.locked; if (state) this.angle = this.target = state.angle; }

  get open(): boolean { return this.angle > 0.08 || this.target > 0; }
  /** direction of the leaf now (radians) */ get dir(): number { return this.spec.closedAt + this.spec.swing * this.angle; }
  /** the middle of the leaf (world) */ centre(out: { x: number; z: number }): { x: number; z: number } { const d = this.dir, h = this.spec.width / 2; out.x = this.spec.hx + Math.cos(d) * h; out.z = this.spec.hz + Math.sin(d) * h; return out; }
  /** where a hand reaches for it: the handle side, at the middle of the doorway (world) */
  handle(out: { x: number; z: number }): { x: number; z: number } { const d = this.spec.closedAt, w = this.spec.width; out.x = this.spec.hx + Math.cos(d) * w * 0.5; out.z = this.spec.hz + Math.sin(d) * w * 0.5; return out; }

  /** The use button. Returns the sound it makes now (or null). `from`: where the one using it stands (a locked door rattles, an open one shuts). */
  use(): DoorEvent | null {
    if (this.locked) { this.rattleT = 0.35; return { door: this, sound: 'rattle', loud: 0.45 }; }
    if (this.target > 0) { this.pull = 26; this.target = 0; this.coast = false; this.vel = Math.min(this.vel, -0.2); return null; }
    this.pull = 26; this.target = OPEN; this.coast = false; this.vel = Math.max(this.vel, 0.6); return { door: this, sound: this.spec.outer ? 'open' : 'creak', loud: this.spec.outer ? 0.35 : 0.25 };
  }
  /**
   * Swing slowly to `to` radians (0 = shut) on its own, the way a door left off the latch drifts in a draught or is eased open from the far
   * side: about `secs` seconds to get there (critically damped, so it creeps the last part). The long creak it makes is the 'drift' sound.
   */
  drift(to: number, secs = 3): DoorEvent | null {
    if (this.locked) return null; const k = (4.2 / Math.max(0.5, secs)) ** 2; this.pull = k; this.coast = false; this.target = Math.max(0, Math.min(OPEN, to)); this.vel = 0;
    return to > this.angle ? { door: this, sound: 'drift', loud: 0.32 } : null;
  }
  /** Put it at `angle` at once (nobody sees it move: the story closes a door out of sight before it opens it). */
  set(angle: number): void { this.angle = this.target = Math.max(0, Math.min(OPEN, angle)); this.vel = 0; this.pull = 26; this.coast = false; this.dirty = true; }
  /** Shut it hard (later: holding the button). */
  slam(): DoorEvent | null { if (this.locked || this.angle < 0.05) return null; this.pull = 26; this.target = 0; this.vel = -6.5; this.coast = true; return null; }
  /** thrown shut: it swings on by itself with only the hinges' friction (no hand easing it) */ private coast = false;
  unlock(): DoorEvent { this.locked = false; return { door: this, sound: 'unlock', loud: 0.15 }; }

  /**
   * Move it. A critically damped pull toward the target (fast at first, easing in), limited by anyone in the way. Returns the sound of it
   * shutting (latch click, or a slam when it was going fast).
   */
  update(dt: number, bodies: readonly Body[]): DoorEvent | null {
    if (this.rattleT > 0) { this.rattleT = Math.max(0, this.rattleT - dt); this.dirty = true; }
    const aim = this.target > 0 ? this.target : -0.06;                                                  // shutting aims a little past the frame, so it meets the stop moving and latches
    const err = aim - this.angle; if ((this.target > 0 ? Math.abs(err) < 1e-4 : this.angle <= 0) && Math.abs(this.vel) < 1e-3) { this.vel = 0; return null; }
    if (this.coast) this.vel *= Math.exp(-0.6 * dt); else { const k = this.pull, c = 2 * Math.sqrt(k) * 0.95; this.vel += (k * err - c * this.vel) * dt; } this.vel = Math.max(-7, Math.min(4.5, this.vel));
    let next = this.angle + this.vel * dt; next = Math.max(0, Math.min(OPEN, next));
    this.hit = -1;
    const into = this.blocking(next, bodies); if (into >= 0) { if (Math.abs(this.vel) > 2.2) { this.hit = into; this.hitSpeed = Math.abs(this.vel); } this.vel = 0; this.coast = false; return null; }
    const was = this.angle; this.angle = next; this.dirty = true;
    if (was > 0 && next <= 0) { const v = Math.abs(this.vel); this.vel = 0; this.angle = 0; this.coast = false; return v > 3 ? { door: this, sound: 'slam', loud: Math.min(1, 0.55 + v * 0.06) } : { door: this, sound: 'close', loud: this.spec.outer ? 0.3 : 0.22 }; }
    return null;
  }
  /** A small shake while it is being tried locked (radians, for the view). */
  get shake(): number { return this.rattleT > 0 ? Math.sin(this.rattleT * 90) * 0.006 * (this.rattleT / 0.35) : 0; }

  /** Would the leaf at `angle` overlap anyone? (a segment from the hinge to the latch edge, against each body's circle) */
  blocked(angle: number, bodies: readonly Body[]): boolean { return this.blocking(angle, bodies) >= 0; }
  /** Which body the leaf at `angle` would push into (index), or -1. */
  blocking(angle: number, bodies: readonly Body[]): number {
    const d = this.spec.closedAt + this.spec.swing * angle, ux = Math.cos(d), uz = Math.sin(d), w = this.spec.width, half = this.spec.thick / 2;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!, rx = b.x - this.spec.hx, rz = b.z - this.spec.hz, t = Math.max(0, Math.min(w, rx * ux + rz * uz)), px = rx - ux * t, pz = rz - uz * t;
      if (px * px + pz * pz < (b.r + half) * (b.r + half)) {
        // only if it is moving into them (a body already inside the swing must still be able to step out)
        const now = this.spec.closedAt + this.spec.swing * this.angle, nx = Math.cos(now), nz = Math.sin(now), t0 = Math.max(0, Math.min(w, rx * nx + rz * nz)), qx = rx - nx * t0, qz = rz - nz * t0;
        if (px * px + pz * pz < qx * qx + qz * qz) return i;
      }
    }
    return -1;
  }

  /** The leaf as a collision box: centre, half extents along / across it, rotation (CollisionWorld.addBox). */
  box(out: { cx: number; cz: number; hx: number; hz: number; rot: number }): typeof out { const d = this.dir, h = this.spec.width / 2; out.cx = this.spec.hx + Math.cos(d) * h; out.cz = this.spec.hz + Math.sin(d) * h; out.hx = h; out.hz = this.spec.thick / 2; out.rot = d; return out; }
}

export { OPEN as DOOR_OPEN };
