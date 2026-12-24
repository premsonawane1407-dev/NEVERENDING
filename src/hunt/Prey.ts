/**
 * The survivor you hunt when you play as her: walks for the lit house with a torch, looks over their shoulder now and then, runs when they see or hear you, tires,
 * and sometimes ducks behind something and puts the torch out. Pure: it only knows the street through `PreyWorld`, and it never moves in a jump.
 */
export interface PreyPoint { x: number; z: number }
export interface PreyWorld {
  path(fx: number, fz: number, tx: number, tz: number): { points: PreyPoint[]; reached: boolean };
  move(pos: PreyPoint, dx: number, dz: number): void;
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean;
  /** places to hide near (x, z), on the far side from (fromX, fromZ) */
  cover(x: number, z: number, radius: number, fromX: number, fromZ: number): PreyPoint[];
  free(x: number, z: number): boolean;
}
/** what the survivor can notice of you */
export interface HunterSense { x: number; z: number; speed: number; /** 0 off .. 1 flat out */ rev: number }
export type PreyState = 'walk' | 'look' | 'run' | 'hide' | 'inside' | 'down';

export const PREY = {
  walk: 1.3, run: 3.2, tired: 2.1, stamina: 8, recover: 0.6,
  seeWithin: 34, seeHalf: 0.9, feelWithin: 1.3, hearRev: 30, hearRun: 14,
  calmAfter: 7, lookEvery: [7, 13] as const, lookFor: 2.2,
  hideChance: 0.45, hideFrom: 11, hideWithin: 9, hideFor: [5, 9] as const, hideFound: 4,
  arrive: 1.8, reach: 2.6, arc: 1.25,
  /** the moment they stand frozen when they first know you are there */ flinch: 0.65,
};

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class Prey {
  x = 0; z = 0; /** the front is +z, so yaw = atan2(dx, dz) */ yaw = 0; speed = 0;
  state: PreyState = 'walk';
  /** seconds in this state */ t = 0;
  torch = true;
  stamina = PREY.stamina;
  /** seconds since you were last seen or heard */ since = 99;
  private readonly threat = { x: 0, z: 0 };
  private path: PreyPoint[] = []; private pathAge = 9; private readonly aim = { x: 0, z: 0 };
  /** how near the house they have been, and how long since that improved: stuck behind something, they go round */
  private best = Infinity; private stale = 0; private detourFor = 0; private readonly detour = { x: 0, z: 0 };
  private flinch = 0;
  private nextLook = 8; private hideFor = 6; private hideAt: PreyPoint | null = null; private think = 0; private seed = 1;

  constructor(private readonly world: PreyWorld, readonly goal: PreyPoint, start: PreyPoint, seed = 1) {
    this.x = start.x; this.z = start.z; this.seed = seed >>> 0 || 1; this.yaw = Math.atan2(goal.x - start.x, goal.z - start.z); this.nextLook = this.between(PREY.lookEvery[0], PREY.lookEvery[1]);
  }

  private rnd(): number { let a = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61); return ((a ^ (a >>> 14)) >>> 0) / 4294967296; }
  private between(a: number, b: number): number { return a + (b - a) * this.rnd(); }
  private go(s: PreyState): void { this.state = s; this.t = 0; this.pathAge = 9; }

  get done(): boolean { return this.state === 'inside' || this.state === 'down'; }
  distanceTo(x: number, z: number): number { return Math.hypot(this.x - x, this.z - z); }

  /** Whether they can tell you are there: your shape in their torch, you right beside them, your saw, or your running feet. */
  notices(h: HunterSense): boolean {
    const d = this.distanceTo(h.x, h.z);
    if (h.rev > 0.35 && d < PREY.hearRev) return true;
    if (h.speed > 2.4 && d < PREY.hearRun) return true;
    if (d > PREY.seeWithin || !this.world.lineOfSight(this.x, this.z, h.x, h.z)) return false;
    return d < PREY.feelWithin || (this.torch && Math.abs(wrap(Math.atan2(h.x - this.x, h.z - this.z) - this.yaw)) < PREY.seeHalf);
  }

  /** Your swing lands at (hx, hz) facing `heading`: true and they are down if it reaches them. */
  struck(hx: number, hz: number, heading: number): boolean {
    if (this.done) return false;
    const d = this.distanceTo(hx, hz); if (d > PREY.reach || !this.world.lineOfSight(hx, hz, this.x, this.z)) return false;
    if (d > 0.8 && Math.abs(wrap(Math.atan2(this.x - hx, this.z - hz) - heading)) > PREY.arc) return false;
    this.speed = 0; this.torch = false; this.go('down'); return true;
  }

  update(dt: number, h: HunterSense): void {
    if (this.done || dt <= 0) { this.speed = 0; return; }
    dt = Math.min(dt, 0.1); this.t += dt;
    const noticed = this.notices(h); if (noticed) { this.since = 0; this.threat.x = h.x; this.threat.z = h.z; } else this.since += dt;
    if (Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < PREY.arrive) { this.speed = 0; this.go('inside'); return; }

    const left = Math.hypot(this.goal.x - this.x, this.goal.z - this.z); this.detourFor -= dt;
    if (left < this.best - 1) { this.best = left; this.stale = 0; } else if (this.state === 'walk' || this.state === 'run') this.stale += dt;
    if (this.stale > 7) this.goRound(left);
    if (this.state === 'hide') { this.hiding(dt, h); return; }
    if (noticed && this.state !== 'run') { this.hideAt = null; this.think = this.between(1.5, 3); this.flinch = PREY.flinch; this.go('run'); }
    if (this.state === 'run') { this.running(dt, h); return; }
    this.stamina = Math.min(PREY.stamina, this.stamina + PREY.recover * dt * 1.5);
    if (this.state === 'look') {                                                              // a glance back over the shoulder, torch and all
      this.speed = 0; const back = Math.atan2(this.x - this.goal.x, this.z - this.goal.z) + Math.sin(this.t * 2.4) * 0.6;
      this.turn(back, 3.4, dt); if (this.t > PREY.lookFor) { this.nextLook = this.between(PREY.lookEvery[0], PREY.lookEvery[1]); this.go('walk'); }
      return;
    }
    this.nextLook -= dt; if (this.nextLook <= 0) { this.go('look'); return; }
    this.head(dt, this.goal.x, this.goal.z, PREY.walk);
  }

  private running(dt: number, h: HunterSense): void {
    if (this.since > PREY.calmAfter) { this.go('walk'); return; }
    if (this.flinch > 0) { this.flinch -= dt; this.speed = 0; this.turn(Math.atan2(h.x - this.x, h.z - this.z), 5, dt); return; }      // frozen, looking round at you
    const tired = this.stamina <= 0.05 || (this.speed < PREY.tired + 0.1 && this.stamina < 2.5);
    this.stamina = clamp(this.stamina + (tired ? PREY.recover : -1) * dt, 0, PREY.stamina);
    // out of your sight and far enough to risk it: get down behind something
    this.think -= dt;
    if (this.think <= 0) {
      this.think = this.between(2, 4);
      const d = this.distanceTo(h.x, h.z);
      if (d > PREY.hideFrom && !this.world.lineOfSight(h.x, h.z, this.x, this.z) && this.rnd() < PREY.hideChance) {
        const spot = this.world.cover(this.x, this.z, PREY.hideWithin, h.x, h.z)[0];
        if (spot) { this.hideAt = spot; this.hideFor = this.between(PREY.hideFor[0], PREY.hideFor[1]); this.go('hide'); return; }
      }
    }
    // toward the house; but if you stand between, away from you and round
    let tx = this.goal.x, tz = this.goal.z;
    const gx = this.goal.x - this.x, gz = this.goal.z - this.z, hx = this.threat.x - this.x, hz = this.threat.z - this.z, gd = Math.hypot(gx, gz) || 1, hd = Math.hypot(hx, hz) || 1;
    if (hd < 22 && (gx * hx + gz * hz) / (gd * hd) > 0.45) {
      const side = gx * hz - gz * hx > 0 ? 1 : -1;                                            // pass on the side you are not
      const ax = -hx / hd + (side * -hz) / hd, az = -hz / hd + (side * hx) / hd, al = Math.hypot(ax, az) || 1;
      for (const far of [16, 10, 6]) { const x = this.x + (ax / al) * far, z = this.z + (az / al) * far; if (this.world.free(x, z)) { tx = x; tz = z; break; } }
    }
    this.head(dt, tx, tz, tired ? PREY.tired : PREY.run);
  }

  private hiding(dt: number, h: HunterSense): void {
    const spot = this.hideAt, d = this.distanceTo(h.x, h.z);
    if (d < PREY.hideFound && this.world.lineOfSight(this.x, this.z, h.x, h.z)) { this.torch = true; this.since = 0; this.threat.x = h.x; this.threat.z = h.z; this.stamina = Math.max(this.stamina, 3); this.think = 3; this.go('run'); return; }
    this.stamina = Math.min(PREY.stamina, this.stamina + PREY.recover * dt * 2);
    if (spot && Math.hypot(spot.x - this.x, spot.z - this.z) > 0.6 && this.t < 4) { this.torch = false; this.head(dt, spot.x, spot.z, PREY.run * 0.8); return; }
    this.speed = 0; this.torch = false; this.turn(Math.atan2(h.x - this.x, h.z - this.z), 1.5, dt);
    if (this.t > this.hideFor) { this.torch = true; this.since = PREY.calmAfter; this.go('walk'); }
  }

  private goRound(left: number): void {
    this.stale = 0; this.best = left;
    const toward = Math.atan2(this.goal.x - this.x, this.goal.z - this.z), side = this.rnd() < 0.5 ? -1 : 1;
    for (const a of [1.3 * side, -1.3 * side, 2.4 * side, -2.4 * side]) {
      const x = this.x + Math.sin(toward + a) * 12, z = this.z + Math.cos(toward + a) * 12;
      if (this.world.free(x, z)) { this.detour.x = x; this.detour.z = z; this.detourFor = 5; this.pathAge = 9; return; }
    }
  }

  private turn(to: number, rate: number, dt: number): void { this.yaw = wrap(this.yaw + clamp(wrap(to - this.yaw), -rate * dt, rate * dt)); }

  private head(dt: number, tx: number, tz: number, want: number): void {
    if (this.detourFor > 0 && this.state !== 'hide') { tx = this.detour.x; tz = this.detour.z; }
    this.pathAge += dt;
    if (this.pathAge > 0.7 || (Math.hypot(tx - this.aim.x, tz - this.aim.z) > 1.5 && this.pathAge > 0.25)) {
      // a long way off is walked in stretches, so that each search stays small
      const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), k = Math.min(1, 24 / (d || 1));
      this.path = this.world.path(this.x, this.z, this.x + dx * k, this.z + dz * k).points.slice(); this.pathAge = 0; this.aim.x = tx; this.aim.z = tz;
    }
    while (this.path.length && Math.hypot(this.path[0]!.x - this.x, this.path[0]!.z - this.z) < 0.45) this.path.shift();
    const next = this.path[0] ?? { x: tx, z: tz };
    this.turn(Math.atan2(next.x - this.x, next.z - this.z), 6, dt);
    this.speed += clamp(want - this.speed, -8 * dt, 5 * dt);
    const pos = { x: this.x, z: this.z };
    this.world.move(pos, Math.sin(this.yaw) * this.speed * dt, Math.cos(this.yaw) * this.speed * dt);
    this.x = pos.x; this.z = pos.z;
  }
}
