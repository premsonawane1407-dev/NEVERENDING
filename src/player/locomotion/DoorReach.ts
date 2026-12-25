/**
 * Her free (left) hand on a door she uses, from behind the shoulder: it goes out to the handle, stays on it, and follows the leaf as it swings, then comes back.
 * The torch stays in her right hand, the way Leon in the RE2 remake opens doors with his free hand while the light or the gun stays up, and Ellie in TLOU2 puts
 * a hand on a door and pushes it open as she walks through (Kurt Margenau and Maksym Zhuravlov on TLOU2's doors, 2021). A real reach to a knob takes about
 * a third of a second (a short aimed arm movement, Fitts' law), the hand rides the door for a moment as the push carries it, then lets go.
 * A locked door: the hand goes to the knob, tries it (the door rattles, Door.ts) and comes away. Pure logic, no three.js.
 */
export const DOOR_REACH = {
  /** seconds: out to the handle, on it (opening), on it (locked: a try), back */ reach: 0.32, hold: 0.45, tryHold: 0.4, back: 0.38,
  /** the knob or push point: this far along the leaf from the hinge (of its width), and this high above the floor (m; a knob is 0.86 to 1.0 m up) */ along: 0.88, height: 0.95,
  /** once the door has swung further than this from her shoulder (m) the hand lets go of it and comes back */ maxReach: 0.82,
  /** where she stands to open it: this far from the door's face (m), with her left shoulder (this far to the left of her middle, m) in front of the handle; nearer than `close` to that she just opens it */ standOff: 0.36, shoulder: 0.17, close: 0.22,
  /** the walk up to it: this much of a walk's speed, giving up after this long (s) */ walk: 0.7, walkMax: 2.2,
};
/** Where she stands to open `door` from (x, z): her side of the shut leaf, an arm's length off it, in front of the handle (world). */
/**
 * The way she walks up to it: straight to where she stands when she is already in front of the door, else first to a point a step further back, so that the
 * last step is toward the door and she ends facing it (you walk up to a door face on, not sideways along it).
 */
export function approachPath(door: DoorLike, x: number, z: number, closedAt: number): Array<{ x: number; z: number }> {
  const at = standPoint(door, x, z, closedAt), s = door.spec, nx = -Math.sin(closedAt), nz = Math.cos(closedAt), side = (x - s.hx) * nx + (z - s.hz) * nz >= 0 ? 1 : -1;
  const dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz), out = (dx * nx + dz * nz) * side;            // how far she is out in front of where she will stand
  if (d < 1e-6 || out / d > Math.cos((15 * Math.PI) / 180)) return [at];
  return [{ x: at.x + nx * side * 0.45, z: at.z + nz * side * 0.45 }, at];
}
export function standPoint(door: DoorLike, x: number, z: number, closedAt: number): { x: number; z: number } {
  const s = door.spec, ux = Math.cos(closedAt), uz = Math.sin(closedAt), nx = -uz, nz = ux, side = (x - s.hx) * nx + (z - s.hz) * nz >= 0 ? 1 : -1;
  const kx = s.hx + ux * s.width * DOOR_REACH.along, kz = s.hz + uz * s.width * DOOR_REACH.along;          // the handle on the shut door
  const fx = -nx * side, fz = -nz * side, lx = fz, lz = -fx;                                                 // she faces the door; her left
  return { x: kx + nx * side * DOOR_REACH.standOff - lx * DOOR_REACH.shoulder, z: kz + nz * side * DOOR_REACH.standOff - lz * DOOR_REACH.shoulder };
}
export interface DoorLike { readonly spec: { hx: number; hz: number; width: number; thick: number; y: number }; readonly dir: number }

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class DoorReach {
  private t = -1; private hold = 0; door: DoorLike | null = null; private side = 1;
  /** where the hand goes now (world) and how much of the arm it has (0..1) */ readonly target = { x: 0, y: 0, z: 0 }; weight = 0;
  /** she used `door` from (x, z): `locked` for a try at a locked one */
  start(door: DoorLike, x: number, z: number, locked: boolean): void {
    this.door = door; this.t = 0; this.gone = false; this.hold = locked ? DOOR_REACH.tryHold : DOOR_REACH.hold;
    const s = door.spec, nx = -Math.sin(door.dir), nz = Math.cos(door.dir); this.side = (x - s.hx) * nx + (z - s.hz) * nz >= 0 ? 1 : -1;   // which face of the leaf is hers
  }
  get active(): boolean { return this.t >= 0; }
  /** one frame: `shoulder` her left shoulder (world); `feet` the ground she stands on (the handle's height is taken from the higher of that and the door's sill) */
  update(dt: number, shoulder: { x: number; y: number; z: number }, feet = -Infinity): void {
    const d = this.door; if (this.t < 0 || !d) { this.weight = 0; return; }
    this.t += dt; const R = DOOR_REACH, end = R.reach + this.hold + R.back;
    if (this.t >= end) { this.t = -1; this.door = null; this.weight = 0; this.gone = false; return; }
    if (!this.gone) {                                                                                       // the hand on the leaf: it follows it
      const s = d.spec, a = d.dir, nx = -Math.sin(a), nz = Math.cos(a), off = s.thick / 2 + 0.03;        // on her face of the leaf, just clear of it
      this.target.x = s.hx + Math.cos(a) * s.width * R.along + nx * off * this.side; this.target.z = s.hz + Math.sin(a) * s.width * R.along + nz * off * this.side; this.target.y = Math.max(s.y, feet) + R.height;
      const far = Math.hypot(this.target.x - shoulder.x, this.target.y - shoulder.y, this.target.z - shoulder.z);
      if (far > R.maxReach && this.t > R.reach * 0.85) { this.gone = true; if (this.t < R.reach + this.hold) this.t = R.reach + this.hold; }   // the door has swung on out of reach: the hand stays where it left it and comes back
    }
    this.weight = this.t < R.reach ? smooth(this.t / R.reach) : this.t < R.reach + this.hold ? 1 : 1 - smooth((this.t - R.reach - this.hold) / R.back);
  }
  private gone = false;
  stop(): void { this.t = -1; this.door = null; this.weight = 0; this.gone = false; }
}
