/**
 * The chainsaw hunt as pure logic (docs/CHARACTER_REALISM/HUNT_DESIGN.md): what she senses, where she goes, when she swings. It knows nothing about three.js,
 * audio or the DOM: a host answers questions about the world, and reads back where she is, how she holds the saw and what just happened (`events`).
 * No cheating: the player's position is used only while she can see or hear them; otherwise she works from where she last did.
 */
import type { Path, Point } from './NavGrid';

export type HuntState = 'dormant' | 'observe' | 'startSaw' | 'stalk' | 'charge' | 'attack' | 'stagger' | 'search' | 'leave' | 'capture' | 'dead';
export type HuntEvent = 'spawn' | 'seen' | 'yank' | 'catch' | 'rev' | 'charge' | 'windup' | 'strike' | 'wound' | 'miss' | 'kill' | 'lost' | 'giveUp' | 'despawn' | 'dead';

export interface PlayerSense { x: number; z: number; vx: number; vz: number; yaw: number; speed: number; sprinting: boolean; torch: boolean }
export interface HuntWorld {
  player(out: PlayerSense): void;
  /** true when nothing tall (house, garage, wall, trunk) is between the two points */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean;
  /** would the player's camera see a person standing at (x, z) right now? */
  playerSees(x: number, z: number): boolean;
  path(fx: number, fz: number, tx: number, tz: number): Path;
  free(x: number, z: number): boolean;
  /** collide-and-slide her by (dx, dz) */
  move(pos: Point, dx: number, dz: number): void;
  /** a standing place the player cannot see right now, between min and max metres away, from which she can walk to them */
  /** `ahead`: on the way the player is going, so that they walk into her */
  spawnPoint(min: number, max: number, ahead?: boolean): Point | null;
  /** places near (x, z) where someone could be hiding (behind things), nearest first */
  cover(x: number, z: number, radius: number, fromX: number, fromZ: number): Point[];
  /** 0 = the overcast dusk, 1 = blackout: how much the dark hides the player */
  darkness(): number;
}

export const HUNT_DEFAULTS = {
  firstDelay: 8, returnMin: 25, returnMax: 50, afterDeath: 45,
  spawnMin: 34, spawnMax: 50,
  // until the player has had one real look at her: she turns up ahead of them, close, and does not let them leave her behind
  meetWithin: 35, meetAfter: 0.6, meetMin: 18, meetMax: 36, unmetWatch: 2.5, unmetReturn: 4, lagBeyond: 28, lagAfter: 5,
  // and she does not go for someone who has not seen her: she comes this close and waits, and the first look buys a moment
  meetStandoff: 9, meetGrace: 2.5,
  observeMax: 12, seenToStart: 1.4, startWhenWithin: 18,
  walk: 1.15, sprint: 4.0, lurch: 1.7, sprintFor: 4.5, lurchFor: 1.6, searchWalk: 1.55, leaveWalk: 1.2,
  chargeWithin: 13, chargeRunnerWithin: 24, patience: 10,
  reach: 1.9, hitReach: 2.15, windup: 0.55, strikeAt: 0.75, hitsToKill: 2, woundStagger: 2.6, missStagger: 1.3, captureFor: 2.6,
  loseSightAfter: 1.6, searchFor: 22, lookFor: 2.4,
  hearRun: 16, hearWalk: 5,
  /** how far she sees, against what the light allows (difficulty.ts) */
  sight: 1,
};
export type HuntConfig = typeof HUNT_DEFAULTS;

const TAU = Math.PI * 2, DEG = Math.PI / 180;
export const wrapAngle = (a: number): number => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
/** A single smooth bump, 0 outside [0, 1]. */
const bump = (u: number): number => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);

export class Hunt {
  readonly cfg: HuntConfig;
  state: HuntState = 'dormant';
  /** seconds in the current state */ t = 0;
  x = 0; z = 0; /** heading: the model's front is +z, so yaw = atan2(dx, dz) */ yaw = 0; speed = 0;
  // how she holds the saw and carries herself (targets: the view eases toward them)
  lift = 0; rev = 0; shake = 0; yank = 0; twist = 0; lean = 0; headTilt = 0;
  wounds = 0; enabled = true;
  /** while true she does not come back, though her wait still runs down (a street scare is playing: scares/ScareDirector.ts, rule 4) */
  holdReturn = false;
  /** true once the player has had a real look at her in this game */
  met = false; private metFor = 0; private lagFor = 0; private grace = 0;
  events: HuntEvent[] = [];
  /** what she currently perceives */
  seeing = false; hearing = false; seenAge = 1e9;
  readonly lastSeen = { x: 0, z: 0, dx: 0, dz: 0 };
  /** where the player was when she appeared: a retry puts them back there */
  readonly checkpoint = { x: 0, z: 0, yaw: 0 };

  private readonly p: PlayerSense = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0, sprinting: false, torch: true };
  private wait: number; private seenBy = 0; private announced = false; private stalkSeen = 0; private sinceAttack = 9; private burst = 0; private blip = 3; private blipT = 9; private tiltNext = 1.5; private tiltGoal = 0;
  private path: Point[] = []; private pathAge = 9; private readonly pathGoal = { x: 0, z: 0 }; private stuckT = 0; private readonly stuckAt = { x: 0, z: 0 };
  private targets: Point[] = []; private ti = 0; private looking = -1; private lookBase = 0; private searched = 0;
  private was = 0; private struck = false; private readonly grabFrom = { x: 0, z: 0 };
  private seed: number;

  constructor(private readonly world: HuntWorld, private readonly given: Partial<HuntConfig> = {}, seed = 1) { this.cfg = { ...HUNT_DEFAULTS, ...given }; this.seed = seed >>> 0 || 1; this.wait = this.cfg.firstDelay; }

  /** A difficulty, over the defaults; what the hunt was built with still wins (`?hunt=now`). */
  tune(over: Partial<HuntConfig>): void { Object.assign(this.cfg, HUNT_DEFAULTS, over, this.given); }

  private rnd(): number { let a = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61); return ((a ^ (a >>> 14)) >>> 0) / 4294967296; }
  private between(a: number, b: number): number { return a + (b - a) * this.rnd(); }

  get visible(): boolean { return this.state !== 'dormant'; }
  private get toLastSeen(): number { return Math.hypot(this.lastSeen.x - this.x, this.lastSeen.z - this.z); }
  get distance(): number { return Math.hypot(this.p.x - this.x, this.p.z - this.z); }
  /** 0 calm .. 1 she is on you (drives the heartbeat and the screen) */
  get fear(): number {
    if (this.state === 'dormant') return 0;
    if (this.state === 'capture') return 1;
    const near = clamp(1 - (this.distance - 2) / 30, 0, 1);
    const k = this.state === 'charge' || this.state === 'attack' ? 0.6 : this.state === 'stalk' || this.state === 'stagger' ? 0.35 : this.state === 'search' ? 0.3 : this.state === 'leave' ? 0.1 : 0.2;
    return clamp(k + near * (1 - k) * (this.state === 'leave' || this.state === 'dead' ? 0.3 : 1), 0, 1);
  }

  private go(s: HuntState): void { this.state = s; this.t = 0; this.pathAge = 9; this.stuckT = 0; this.stuckAt.x = this.x; this.stuckAt.z = this.z; this.struck = false; this.looking = -1; }
  private emit(e: HuntEvent): void { this.events.push(e); }

  /** After a death: everything is quiet again for a while. */
  retry(): void { this.wounds = 0; this.speed = 0; this.lift = this.rev = this.shake = this.yank = this.twist = this.lean = this.headTilt = 0; this.grace = 0; this.wait = this.cfg.afterDeath; this.go('dormant'); }
  /** The player got away: she is gone and stays gone until `restart`. */
  stop(): void { this.retry(); this.enabled = false; this.events.length = 0; }
  /** A new run. */
  restart(): void { this.retry(); this.enabled = true; this.wait = this.cfg.firstDelay; this.met = false; }
  /** Seconds until she comes back by herself: 0 when she is due (or held), Infinity while she is out there or the hunt is off. */
  get returnIn(): number { return this.enabled && this.state === 'dormant' ? Math.max(0, this.wait) : Infinity; }
  /** Bring her in sooner (tests, `?hunt=now`). */
  summon(delay = 0): void { if (this.state === 'dormant') this.wait = delay; }

  update(dt: number): void {
    this.events.length = 0; if (!this.enabled || dt <= 0) return;
    dt = Math.min(dt, 0.1); this.was = this.t; this.t += dt; this.sinceAttack += dt; this.world.player(this.p);
    if (this.state === 'dormant') { this.appear(dt); return; }
    if (this.state === 'capture') { this.capture(dt); return; }
    if (this.state === 'dead') { this.speed = 0; this.rev = 0.12; this.shake = 0.3; return; }
    this.sense(dt);
    this.grace = Math.max(0, this.grace - dt);
    if (!this.met && this.seek(dt)) return;
    this.yank = 0; this.twist = 0; this.lean = 0;
    this.tiltNext -= dt; if (this.tiltNext <= 0) { this.tiltNext = this.between(1.6, 4.2); this.tiltGoal = this.state === 'observe' || this.state === 'search' ? (this.rnd() < 0.5 ? -1 : 1) * this.between(8, 22) : this.between(-5, 5); }
    this.headTilt += (this.tiltGoal - this.headTilt) * Math.min(1, dt * 9);                   // a quick, jerky tilt, then held
    switch (this.state) {
      case 'observe': this.observe(dt); break;
      case 'startSaw': this.startSaw(dt); break;
      case 'stalk': this.stalk(dt); break;
      case 'charge': this.charge(dt); break;
      case 'attack': this.attack(dt); break;
      case 'stagger': this.stagger(dt); break;
      case 'search': this.search(dt); break;
      case 'leave': this.leave(dt); break;
    }
  }

  private appear(dt: number): void {
    this.speed = 0; this.wait -= dt; if (this.wait > 0 || this.holdReturn) return;
    const c = this.cfg, at = this.met ? this.world.spawnPoint(c.spawnMin, c.spawnMax) : this.world.spawnPoint(c.meetMin, c.meetMax, true); if (!at) { this.wait = 1; return; }
    this.metFor = this.lagFor = 0;
    this.x = at.x; this.z = at.z; this.yaw = Math.atan2(this.p.x - at.x, this.p.z - at.z);
    this.checkpoint.x = this.p.x; this.checkpoint.z = this.p.z; this.checkpoint.yaw = this.p.yaw;
    this.seenBy = 0; this.announced = false; this.seenAge = 1e9; this.lastSeen.x = this.p.x; this.lastSeen.z = this.p.z; this.lastSeen.dx = this.lastSeen.dz = 0; this.wounds = 0; this.sinceAttack = 9;
    this.lift = 0; this.rev = 0; this.shake = 0; this.go('observe'); this.emit('spawn');
  }

  /**
   * Until they have had one look at her she knows where they are (the one place she cheats), and if they walk away from her unseen she slips off to turn up
   * ahead of them. Without this a player who never looks round walks to the house without meeting her. True when she has withdrawn.
   */
  private seek(dt: number): boolean {
    const c = this.cfg, p = this.p, sees = this.world.playerSees(this.x, this.z);
    this.metFor = sees && this.distance < c.meetWithin ? this.metFor + dt : 0;
    if (this.metFor >= c.meetAfter) { this.met = true; this.grace = c.meetGrace; return false; }
    this.lastSeen.x = p.x; this.lastSeen.z = p.z; this.seenAge = 0;
    const behind = (this.x - p.x) * -Math.sin(p.yaw) + (this.z - p.z) * -Math.cos(p.yaw) < 0;
    const calm = this.state === 'observe' || this.state === 'stalk' || this.state === 'search' || this.state === 'leave' || (this.state === 'charge' && this.distance > c.lagBeyond * 1.6);
    this.lagFor = calm && !sees && behind && this.distance > c.lagBeyond ? this.lagFor + dt : 0;
    if (this.lagFor < c.lagAfter) return false;
    this.speed = 0; this.wait = c.unmetReturn; this.go('dormant'); this.emit('despawn'); return true;
  }

  private sense(dt: number): void {
    const c = this.cfg, p = this.p, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), dark = clamp(this.world.darkness(), 0, 1);
    const range = (p.torch ? 55 - 10 * dark : 45 - 35 * dark) * c.sight;                                    // a lit torch gives the player away in the dark
    const half = (this.state === 'charge' || this.state === 'attack' ? 110 : this.state === 'observe' || this.state === 'startSaw' ? 180 : 80) * DEG;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw));
    this.seeing = d < range && (d < 2.2 || off <= half) && this.world.lineOfSight(this.x, this.z, p.x, p.z);
    this.hearing = (p.sprinting && d < c.hearRun) || (p.speed > 0.4 && d < c.hearWalk);
    if (this.seeing) { this.seenAge = 0; this.lastSeen.x = p.x; this.lastSeen.z = p.z; const v = Math.hypot(p.vx, p.vz); if (v > 0.3) { this.lastSeen.dx = p.vx / v; this.lastSeen.dz = p.vz / v; } }
    else { this.seenAge += dt; if (this.hearing) { this.lastSeen.x = p.x + this.between(-0.8, 0.8); this.lastSeen.z = p.z + this.between(-0.8, 0.8); } }
  }

  /** Turn toward a heading at most `rate` degrees a second. */
  private turn(to: number, rate: number, dt: number): void { const d = wrapAngle(to - this.yaw); this.yaw = wrapAngle(this.yaw + clamp(d, -rate * DEG * dt, rate * DEG * dt)); }
  private face(x: number, z: number, rate: number, dt: number): void { if (Math.hypot(x - this.x, z - this.z) > 0.05) this.turn(Math.atan2(x - this.x, z - this.z), rate, dt); }

  /** Walk or run toward a goal along a path; returns the straight-line distance left. */
  private move(dt: number, goalX: number, goalZ: number, want: number, accel: number, turnRate: number): number {
    const left = Math.hypot(goalX - this.x, goalZ - this.z);
    this.pathAge += dt; const moved = Math.hypot(goalX - this.pathGoal.x, goalZ - this.pathGoal.z);
    if (this.pathAge > 0.6 || (moved > 1.0 && this.pathAge > 0.2) || (!this.path.length && this.pathAge > 0.25)) { this.path = this.world.path(this.x, this.z, goalX, goalZ).points.slice(); this.pathAge = 0; this.pathGoal.x = goalX; this.pathGoal.z = goalZ; }
    while (this.path.length && Math.hypot(this.path[0]!.x - this.x, this.path[0]!.z - this.z) < 0.45) this.path.shift();
    const next = this.path[0] ?? (left < 3 ? { x: goalX, z: goalZ } : null);
    let target = want; if (!next || left < 0.35) target = 0;
    if (next && target > 0) {
      const heading = Math.atan2(next.x - this.x, next.z - this.z), off = Math.abs(wrapAngle(heading - this.yaw)); this.turn(heading, turnRate, dt);
      target *= clamp(Math.cos(off), 0.2, 1);                                                  // she slows into a turn
    }
    this.speed += clamp(target - this.speed, -7 * dt, accel * dt);
    if (this.speed > 0.01) {
      const pos = { x: this.x, z: this.z }; let step = this.speed * dt;
      // never walk into the player: stop just short, the swing does the rest
      const pd = this.distance; if (pd < 1.0) step = 0;
      this.world.move(pos, Math.sin(this.yaw) * step, Math.cos(this.yaw) * step); this.x = pos.x; this.z = pos.z;
    }
    // stuck against something the grid did not catch: throw the path away and try again (never a jump)
    this.stuckT += dt; if (this.stuckT > 1.2) { if (want > 0 && left > 1.5 && Math.hypot(this.x - this.stuckAt.x, this.z - this.stuckAt.z) < 0.25) { this.path = []; this.pathAge = 9; this.yaw = wrapAngle(this.yaw + this.between(-1.6, 1.6)); } this.stuckT = 0; this.stuckAt.x = this.x; this.stuckAt.z = this.z; }
    return left;
  }

  private revBlips(dt: number): void {
    this.blip -= dt; this.blipT += dt; if (this.blip <= 0) { this.blip = this.between(3.2, 6.5); this.blipT = 0; this.emit('rev'); }
    const b = bump(this.blipT / 0.8); this.rev = 0.16 + 0.7 * b; this.shake = 0.35 + 0.5 * b;
  }

  private observe(dt: number): void {
    const c = this.cfg; this.speed = 0; this.lift = 0; this.rev = 0; this.shake = 0; this.face(this.p.x, this.p.z, 70, dt);
    const sees = this.world.playerSees(this.x, this.z); this.seenBy = sees ? this.seenBy + dt : Math.max(0, this.seenBy - dt * 0.5);
    if (!this.announced && this.seenBy > 0.35) { this.announced = true; this.emit('seen'); }
    if (this.seenBy >= c.seenToStart || (this.distance < c.startWhenWithin && this.seeing) || this.t > (this.met ? c.observeMax : c.unmetWatch)) this.go('startSaw');
  }

  private startSaw(dt: number): void {
    this.speed = 0; this.face(this.p.x, this.p.z, 120, dt); const near = this.distance < 6;
    if (near && this.t < 1.9) this.t = 1.9;                                                    // you walked up to her: no time for three pulls
    const crossed = (at: number): boolean => this.was < at && this.t >= at;
    for (const at of [0.25, 1.05, 1.95]) { if (crossed(at)) this.emit('yank'); this.yank = Math.max(this.yank, bump((this.t - at) / 0.42)); }
    if (crossed(2.25)) this.emit('catch'); if (crossed(2.65) || crossed(3.2)) this.emit('rev');
    const on = this.t >= 2.25, revs = bump((this.t - 2.65) / 0.5) + bump((this.t - 3.2) / 0.5);
    this.rev = on ? 0.18 + 0.8 * revs : 0; this.shake = on ? 0.35 + 0.6 * revs : this.yank * 0.4; this.lift = this.t > 2.5 ? 0.45 + 0.25 * revs : 0;
    if (this.t > 3.7) { this.stalkSeen = 0; this.blip = this.between(2.5, 4); this.go('stalk'); }
  }

  private stalk(dt: number): void {
    const c = this.cfg, p = this.p; this.revBlips(dt); this.lift = 0.3 + 0.2 * bump(this.blipT / 0.8); this.lean = 3;
    if (this.seeing) this.stalkSeen += dt;
    if (this.armed && this.seeing && (this.distance < c.chargeWithin || (p.sprinting && this.distance < c.chargeRunnerWithin) || this.stalkSeen > c.patience)) { this.burst = 0; this.go('charge'); this.emit('charge'); return; }
    if (this.seenAge > 2.5 && !this.hearing && (this.seenAge > 8 || this.toLastSeen < 2)) { this.beginSearch(); return; }   // first she walks to where she last saw you
    if (this.armed || this.distance > c.meetStandoff) this.move(dt, this.lastSeen.x, this.lastSeen.z, c.walk, 2.5, 150);
    else { this.speed = 0; this.face(p.x, p.z, 90, dt); }                                       // close behind you, waiting to be noticed
    this.tryAttack();
  }

  private charge(dt: number): void {
    const c = this.cfg; this.burst = (this.burst + dt) % (c.sprintFor + c.lurchFor); const running = this.burst < c.sprintFor;
    if (!running && this.burst - dt < c.sprintFor) this.emit('rev');
    this.lift = running ? 1 : 0.55; this.rev = running ? 1 : 0.55; this.shake = running ? 0.8 : 0.5; this.lean = running ? 11 : 5;
    if (this.seenAge > c.loseSightAfter && !this.hearing && (this.seenAge > 4 || this.toLastSeen < 1.8)) { this.beginSearch(); return; }   // she runs on to the corner you went round
    this.move(dt, this.lastSeen.x, this.lastSeen.z, running ? c.sprint : c.lurch, running ? 6.5 : 3, 260);
    this.tryAttack();
  }

  /** whether she may go for the player yet */
  private get armed(): boolean { return this.met && this.grace <= 0; }

  private tryAttack(): void {
    if (!this.armed || !this.seeing || this.sinceAttack < 0.9 || this.distance > this.cfg.reach) return;
    if (Math.abs(wrapAngle(Math.atan2(this.p.x - this.x, this.p.z - this.z) - this.yaw)) > 55 * DEG) return;
    this.go('attack'); this.emit('windup');
  }

  private attack(dt: number): void {
    const c = this.cfg, p = this.p;
    if (this.t < c.strikeAt) {
      const k = clamp(this.t / c.windup, 0, 1); this.lift = 0.5 + 1.5 * k; this.twist = 28 * k; this.lean = -4 * k; this.rev = 1; this.shake = 1;
      this.face(p.x, p.z, 210, dt);
      if (this.distance > 1.45) { this.speed = 1.9; const pos = { x: this.x, z: this.z }; this.world.move(pos, Math.sin(this.yaw) * this.speed * dt, Math.cos(this.yaw) * this.speed * dt); this.x = pos.x; this.z = pos.z; } else this.speed = 0;
      return;
    }
    this.speed = 0; this.lift = -0.35; this.twist = -34; this.lean = 22; this.rev = 1; this.shake = 0.9;
    if (!this.struck) {
      this.struck = true; this.sinceAttack = 0; this.emit('strike');
      const off = Math.abs(wrapAngle(Math.atan2(p.x - this.x, p.z - this.z) - this.yaw));
      if (this.distance <= c.hitReach && off < 65 * DEG && this.world.lineOfSight(this.x, this.z, p.x, p.z)) {
        this.wounds++;
        if (this.wounds >= c.hitsToKill) { this.grabFrom.x = this.x; this.grabFrom.z = this.z; this.go('capture'); this.emit('kill'); return; }
        this.emit('wound'); this.woundFor = c.woundStagger;
      } else { this.emit('miss'); this.woundFor = c.missStagger; }
    }
    if (this.t > c.strikeAt + 0.3) this.go('stagger');
  }
  private woundFor = 1.3;

  private stagger(dt: number): void {
    const u = clamp(this.t / this.woundFor, 0, 1); this.speed = 0; this.lift = -0.2 + 0.5 * u; this.twist = -20 * (1 - u); this.lean = 18 * (1 - u); this.rev = 0.3; this.shake = 0.45;
    if (u > 0.45) this.face(this.p.x, this.p.z, 90, dt);
    if (this.t >= this.woundFor) { if (this.seenAge < 3 || this.hearing) { this.burst = 0; this.go('charge'); this.emit('charge'); } else this.beginSearch(); }
  }

  private beginSearch(): void {
    const s = this.lastSeen, ahead = { x: s.x + s.dx * 3.5, z: s.z + s.dz * 3.5 };
    this.targets = [this.world.free(ahead.x, ahead.z) ? ahead : { x: s.x, z: s.z }, ...this.world.cover(s.x, s.z, 13, this.x, this.z).slice(0, 3)];
    this.ti = 0; this.searched = 0; this.go('search'); this.emit('lost');
  }

  private search(dt: number): void {
    const c = this.cfg; this.searched += dt; this.revBlips(dt); this.lift = 0.3; this.lean = 4;
    if (this.seeing) { this.burst = 0; this.go('charge'); this.emit('charge'); return; }
    if (this.hearing) { const last = this.targets[0]; if (!last || Math.hypot(last.x - this.lastSeen.x, last.z - this.lastSeen.z) > 2) { this.targets = [{ x: this.lastSeen.x, z: this.lastSeen.z }, ...this.targets.slice(this.ti)]; this.ti = 0; this.looking = -1; } }
    if (this.searched > c.searchFor || this.ti >= this.targets.length) { this.beginLeave(); return; }
    const goal = this.targets[this.ti]!;
    if (this.looking >= 0) {                                                                    // standing, sweeping her head and body across the spot
      this.speed = 0; this.looking += dt; this.turn(this.lookBase + Math.sin((this.looking / c.lookFor) * TAU) * 1.25, 130, dt);
      if (this.looking >= c.lookFor) { this.looking = -1; this.ti++; this.path = []; this.pathAge = 9; }
      return;
    }
    const left = this.move(dt, goal.x, goal.z, c.searchWalk, 2.5, 170);
    if (left < 0.8 || (this.stuckT > 1.0 && this.speed < 0.1)) { this.looking = 0; this.lookBase = this.yaw; }
    this.tryAttack();
  }

  private beginLeave(): void {
    const dx = this.x - this.p.x, dz = this.z - this.p.z, d = Math.hypot(dx, dz) || 1;
    this.targets = [this.world.spawnPoint(this.cfg.spawnMin, this.cfg.spawnMax) ?? { x: this.x + (dx / d) * 30, z: this.z + (dz / d) * 30 }]; this.go('leave'); this.emit('giveUp');
  }

  private leave(dt: number): void {
    const c = this.cfg; this.lift = 0.15; this.rev = 0.12; this.shake = 0.3;
    if (this.seeing && this.distance < 10) { this.burst = 0; this.go('charge'); this.emit('charge'); return; }
    const g = this.targets[0]!; const left = this.move(dt, g.x, g.z, c.leaveWalk, 2, 150);
    if (!this.world.playerSees(this.x, this.z) && (this.distance > 18 || this.t > 25 || (left < 1 && this.distance > 10))) {
      this.wounds = 0; this.speed = 0; this.wait = this.between(c.returnMin, c.returnMax); this.go('dormant'); this.emit('despawn');
    }
  }

  private capture(dt: number): void {
    const c = this.cfg, p = this.p;
    // she closes the last step, straight in front of where they are looking: eased, never a jump
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), u = clamp(this.t / 0.45, 0, 1), k = u * u * (3 - 2 * u), tx = p.x + fx * 1.05, tz = p.z + fz * 1.05;
    this.x = this.grabFrom.x + (tx - this.grabFrom.x) * k; this.z = this.grabFrom.z + (tz - this.grabFrom.z) * k; this.speed = 0;
    this.turn(Math.atan2(p.x - this.x, p.z - this.z), 420, dt);
    const thrust = bump((this.t - 0.75) / 0.5) + 0.7 * bump((this.t - 1.35) / 0.45);
    this.lift = this.t < 0.75 ? 1.9 * clamp(this.t / 0.5, 0, 1) : 1.9 - 1.3 * clamp((this.t - 0.75) / 0.25, 0, 1) + 0.25 * thrust;
    this.rev = 1; this.shake = 1; this.lean = this.t < 0.75 ? -5 : 16 + 8 * thrust; this.twist = this.t < 0.75 ? 14 : -10; this.headTilt = this.t < 0.75 ? 18 : 4; this.yank = 0;
    if (this.t >= c.captureFor) { this.go('dead'); this.emit('dead'); }
  }
}
