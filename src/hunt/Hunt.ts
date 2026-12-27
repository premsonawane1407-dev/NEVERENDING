/**
 * The chainsaw hunt as pure logic (docs/CHARACTER_REALISM/HUNT_DESIGN.md): what she senses, where she goes, when she swings. It knows nothing about three.js,
 * audio or the DOM: a host answers questions about the world, and reads back where she is, how she holds the saw and what just happened (`events`).
 * No cheating: the player's position is used only while she can see or hear them; otherwise she works from where she last did.
 */
import type { Path, Point } from './NavGrid';
import { Memory, SIGHT, hearingError, sightRate, type Mind } from './Perception';

export type HuntState = 'dormant' | 'wander' | 'patrol' | 'suspicious' | 'investigate' | 'observe' | 'startSaw' | 'stalk' | 'charge' | 'attack' | 'stagger' | 'search' | 'leave' | 'capture' | 'dead';
export type HuntEvent = 'spawn' | 'seen' | 'yank' | 'catch' | 'rev' | 'charge' | 'windup' | 'strike' | 'wound' | 'miss' | 'kill' | 'lost' | 'giveUp' | 'despawn' | 'dead' | 'notice' | 'heard' | 'door' | 'found' | 'stunned' | 'force' | 'shotHit' | 'stall' | 'withdraw' | 'freeze' | 'unfreeze' | 'lunge';

export interface PlayerSense { x: number; z: number; vx: number; vz: number; yaw: number; speed: number; sprinting: boolean; torch: boolean; /** 0 standing .. 1 crouched */ crouch?: number; /** the hiding place they are in (Hiding.ts), if any */ hidden?: string | null }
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
  /**
   * What can be heard at (x, z) now: each sound of the record with how loud it is here (0..1, after distance and walls), how many walls it came
   * through and whether the player made it. Optional: without it she hears running and close walking by distance alone.
   */
  listen?(x: number, z: number): Array<{ x: number; z: number; level: number; walls: number; kind: string; byPlayer: boolean; at: number }>;
  /** A closed door just ahead of (x, z) on the way `heading`: open it (she does it with her hand: it takes a moment). 'none' when there is none. */
  door?(x: number, z: number, heading: number): 'none' | 'opening' | 'locked' | 'forcing';
  /** The middles of the rooms of the house at (x, z), the room that holds (x, z) first; empty outside a house. */
  rooms?(x: number, z: number): Point[];
  /** Hiding places near (x, z): where she would stand to look in (`x, z`) and the place itself (`cx, cz`). Optional. */
  hideSpots?(x: number, z: number, r: number): Array<{ id: string; x: number; z: number; cx: number; cz: number }>;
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
  // stage 3, her perception (Perception.ts): once met she comes back not knowing where the player is, only the area (the director's hint)
  hintMin: 5, hintMax: 14, wanderWalk: 1.05, wanderFor: 45, patrolFor: 35, patrolWalk: 1.0, investigateWalk: 1.45, investigateRun: 2.3,
  suspiciousFor: 3.2, turnSuspicious: 75, doorPause: 0.75, forcePause: 1.15,
  // stage 4, hiding (Hiding.ts): how likely she is to look into a hiding place near where she searches, when she did not see anyone go in
  // (and when she heard something there), and how long looking in takes
  checkChance: 0.25, checkHeard: 0.7, checkFor: 1.6, checkMax: 2,
  /** how far she sees, against what the light allows (difficulty.ts) */
  sight: 1,
  // the revolver (docs/EXPANSION/GUN_PLAN.md, "What a shot does to her"): a hit folds her for about `shotStun` s (half a second either way) and stalls
  // the saw; a second hit within `withdrawWithin` s sends her away (0: never) for `withdrawAway` times an ordinary absence; each hit makes her a
  // little angrier for the rest of the run (`angerStep` per hit, at most `angerMax` hits counted); a shot heard while she is away brings her back
  // within `shotCalls` s; `shotCarry` is how far the shot is heard (m), `shotExact` the distance inside which she knows exactly where it came from
  shotStun: 3, withdrawWithin: 15, withdrawAway: 1.8, angerStep: 0.12, angerMax: 4, shotCalls: 6, shotCarry: 400, shotExact: 25,
  // the Hollow (hunt/hollow.ts, HOLLOW_CONCEPT.md section 5): `noSaw` 1 = nothing to start and nothing that revs; his Unnatural Pause: while he stalks and the
  // player's eyes are on him he may stop dead for `pauseMin`-`pauseMax` s, after a cooldown of `pauseCoolMin`-`pauseCoolMax` s, skipping an eligible moment
  // with chance `pauseSkip`; looked away from, he goes on; stared at to the end of it within `pauseBreak` m, he comes (no staring him down for good).
  // `burstHz` > 0: hunting, his speed comes in pulses (the pace swings between 0.72 and 1.22 of `sprint`); `lunge`: m/s of the last close during an attack
  noSaw: 0, pauseMin: 2, pauseMax: 6, pauseCoolMin: 20, pauseCoolMax: 40, pauseSkip: 0.35, pauseBreak: 12, burstHz: 0, lunge: 1.9,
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
  /** what she remembers (Perception.ts); `lastSeen` is its last known place */
  readonly memory = new Memory();
  readonly lastSeen = this.memory.known;
  /** 0..1+: how aware of the player she is from what she sees (1 = a sighting) */
  aware = 0;
  /** the saw is running (started this visit) */
  sawOn = false;
  /** hits from the player's revolver this run (each makes her angrier: HUNT_DEFAULTS.angerStep) */
  anger = 0;
  /** seconds of hunt time (for the gun's withdrawal window) */ private clock = 0; private lastHitAt = -1e9;
  /** the stagger is a shot's (the saw stalled): after it she pulls the cord, or withdraws */ private shotStagger = false; private withdrawNext = false; private stallFrom = 0;
  /** the saw is being started again after a shot: when it catches she goes for where it came from */ private restarting = false;
  /** walking away after the second hit: nothing turns her back, and she is gone longer */ private withdrawing = false;
  private sawHide: { id: string; x: number; z: number; cx: number; cz: number; at: number } | null = null; private wasHidden: string | null = null;
  private heardAt = -1e9; private loud = 0; private doorWait = 0; private fromContact = false; private route: Point[] = []; private ri = 0;
  /** where the player was when she appeared: a retry puts them back there */
  readonly checkpoint = { x: 0, z: 0, yaw: 0 };

  private readonly p: PlayerSense = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0, sprinting: false, torch: true };
  private wait: number; private seenBy = 0; private announced = false; private stalkSeen = 0; private sinceAttack = 9; private burst = 0; private blip = 3; private blipT = 9; private tiltNext = 1.5; private tiltGoal = 0;
  private path: Point[] = []; private pathAge = 9; private readonly pathGoal = { x: 0, z: 0 }; private stuckT = 0; private readonly stuckAt = { x: 0, z: 0 };
  private targets: Array<Point & { check?: string; cx?: number; cz?: number }> = []; private ti = 0; private looking = -1; private lookBase = 0; private searched = 0;
  private was = 0; private struck = false; private readonly grabFrom = { x: 0, z: 0 };
  private seed: number;
  /** the Unnatural Pause (noSaw): seconds held so far, how long this one may last, and the cooldown before the next may come */ private held = -1; private holdFor = 0; private holdCool = 0;
  /** 0..1: he is holding still under the player's eyes (eased: the animation reads it) */ pause = 0;

  private readonly base: Partial<HuntConfig>;
  constructor(private readonly world: HuntWorld, private given: Partial<HuntConfig> = {}, seed = 1) { this.base = given; this.cfg = { ...HUNT_DEFAULTS, ...given }; this.seed = seed >>> 0 || 1; this.wait = this.cfg.firstDelay; }
  /** Who is hunting (hunt/hollow.ts): a profile laid over the defaults before the difficulty; what the hunt was built with (`?hunt=now`) still wins. */
  profile(over: Partial<HuntConfig>): void { this.given = { ...over, ...this.base }; Object.assign(this.cfg, HUNT_DEFAULTS, this.given); }

  /** A difficulty, over the defaults; what the hunt was built with still wins (`?hunt=now`). */
  tune(over: Partial<HuntConfig>): void { const prof = this.given; Object.assign(this.cfg, HUNT_DEFAULTS, over, prof); }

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
    const k = this.state === 'charge' || this.state === 'attack' ? 0.6 : this.state === 'stalk' || this.state === 'stagger' ? 0.35 : this.state === 'search' ? 0.3 : this.state === 'leave' ? 0.1
      : this.state === 'wander' || this.state === 'patrol' ? 0.12 : this.state === 'suspicious' || this.state === 'investigate' ? 0.24 : 0.2;
    return clamp(k + near * (1 - k) * (this.state === 'leave' || this.state === 'dead' ? 0.3 : 1), 0, 1);
  }

  /** What she is doing, in the directive's twelve words (Perception.ts `Mind`). */
  get mind(): Mind {
    switch (this.state) {
      case 'dormant': return 'dormant';
      case 'wander': return 'wandering';
      case 'patrol': return 'patrol';
      case 'suspicious': return 'suspicious';
      case 'investigate': return 'investigating';
      case 'search': return this.fromContact && this.ti === 0 ? 'lostTarget' : 'searching';
      case 'observe': case 'startSaw': case 'stalk': return 'stalking';
      case 'charge': return 'pursuing';
      case 'stagger': return 'recovering';
      case 'leave': return 'cooldown';
      default: return 'attacking';
    }
  }

  private go(s: HuntState): void { this.state = s; this.t = 0; this.pathAge = 9; this.stuckT = 0; this.stuckAt.x = this.x; this.stuckAt.z = this.z; this.struck = false; this.looking = -1; }
  private emit(e: HuntEvent): void { this.events.push(e); }

  /** After a death: everything is quiet again for a while. */
  retry(): void { this.wounds = 0; this.speed = 0; this.lift = this.rev = this.shake = this.yank = this.twist = this.lean = this.headTilt = 0; this.grace = 0; this.wait = this.cfg.afterDeath; this.aware = 0; this.sawOn = false; this.sawHide = null; this.memory.forget(); this.shotStagger = this.withdrawNext = this.restarting = this.withdrawing = false; this.held = -1; this.pause = 0; this.holdCool = this.between(this.cfg.pauseCoolMin * 0.4, this.cfg.pauseCoolMin); this.go('dormant'); }
  /** The player got away: she is gone and stays gone until `restart`. */
  stop(): void { this.retry(); this.enabled = false; this.events.length = 0; }
  /** A new run. */
  restart(): void { this.retry(); this.enabled = true; this.wait = this.cfg.firstDelay; this.met = false; this.anger = 0; this.lastHitAt = -1e9; }
  /** how much angrier the hits so far have made her (1 = not at all): her time away is divided by it, her searching and her impatience grow with it */
  get angerK(): number { return 1 + this.cfg.angerStep * Math.min(this.anger, this.cfg.angerMax); }

  /**
   * The player's revolver hit her (GUN_PLAN.md): she folds for about `shotStun` s and her throttle hand lets go, so the saw stalls; she knows
   * where the shot came from (`fromX`, `fromZ`: the flash). After it she pulls the saw into life again (one to three pulls) and goes for that
   * place, unless this is the second hit within `withdrawWithin` s: then she turns and walks away, and stays away longer than usual. Anywhere on
   * her counts the same (no headshot). Returns what it did ('none' when she is not out there, has them, or is down).
   */
  shot(fromX: number, fromZ: number): 'stunned' | 'withdraw' | 'none' {
    if (this.state === 'dormant' || this.state === 'capture' || this.state === 'dead') return 'none';
    const c = this.cfg, again = c.withdrawWithin > 0 && this.clock - this.lastHitAt <= c.withdrawWithin;
    this.lastHitAt = this.clock; this.anger++;
    this.memory.saw(fromX, fromZ, 0, 0); this.lastSeen.x = fromX; this.lastSeen.z = fromZ;
    this.stallFrom = this.sawOn && !this.cfg.noSaw ? Math.max(this.rev, 0.25) : 0; if (this.sawOn && !this.cfg.noSaw) this.pending.push('stall'); this.sawOn = false;
    this.speed = 0; this.woundFor = this.between(c.shotStun - 0.5, c.shotStun + 0.5); this.shotStagger = true; this.withdrawNext = again; this.restarting = false;
    this.go('stagger'); this.pending.push('shotHit', 'stunned'); return again ? 'withdraw' : 'stunned';
  }
  /** A shot heard while she is away (dormant): she comes back soon, to the area (only once she has been met; never while held back). */
  heardShot(): void { if (this.state === 'dormant' && this.enabled && this.met) this.wait = Math.min(this.wait, this.cfg.shotCalls); }
  /** Seconds until she comes back by herself: 0 when she is due (or held), Infinity while she is out there or the hunt is off. */
  get returnIn(): number { return this.enabled && this.state === 'dormant' ? Math.max(0, this.wait) : Infinity; }
  /**
   * Something hit her (a door slammed into her, stage 4b): she reels for `secs` and then goes on from what she knows. Not while she is not
   * out there, has the player, or is down.
   */
  /** Push her over the ground by (dx, dz), sliding along anything in the way (her stagger: hunt/Stagger.ts moves her as her balance does). */
  shove(dx: number, dz: number): void { if (this.state !== 'dormant' && (dx || dz)) this.world.move(this, dx, dz); }
  stun(secs: number): boolean {
    if (this.state === 'dormant' || this.state === 'capture' || this.state === 'dead' || this.state === 'stagger') return false;
    this.speed = 0; this.woundFor = secs; this.restarting = false; this.go('stagger'); this.pending.push('stunned'); return true;   // (reported with the next update's events)
  }
  /**
   * She rises where she stood weeping (scares/Weeping.ts): out of nowhere the hunt is on, a few metres off, facing the one who disturbed
   * her, the saw starting (Left 4 Dead's Witch attacks whoever startled her). Only from dormant; false otherwise.
   */
  rise(x: number, z: number): boolean {
    if (this.state !== 'dormant' || !this.enabled) return false; this.world.player(this.p); const p = this.p;
    this.x = x; this.z = z; this.yaw = Math.atan2(p.x - x, p.z - z); this.metFor = this.lagFor = 0; this.met = true;
    this.checkpoint.x = p.x; this.checkpoint.z = p.z; this.checkpoint.yaw = p.yaw;
    this.seenBy = 0; this.announced = false; this.wounds = 0; this.sinceAttack = 9; this.sawOn = false; this.memory.forget();
    this.lift = 0; this.rev = 0; this.shake = 0; this.memory.saw(p.x, p.z, 0, 0); this.lastSeen.x = p.x; this.lastSeen.z = p.z; this.seenAge = 0;
    this.seeing = true; this.aware = SIGHT.contact; this.go('startSaw'); this.pending.push('spawn'); return true;
  }
  /** the final pursuit has begun (story/FinalPursuit.ts): between her hunts she is back in half the time */
  final = false;
  /**
   * How hard it is raining (0..1, atmosphere/Weather.ts): the rain's hiss masks quieter sounds (heavy rain is 50 to 60 dB at the ear,
   * footsteps 40 to 50 dB a metre off), so what she hears is quieter by up to 40 %; a shot or a slammed door still carries. Thief and
   * Metal Gear Solid let rain cover footsteps the same way.
   */
  masking = 0;
  /** Bring her in sooner (tests, `?hunt=now`). */
  summon(delay = 0): void { if (this.state === 'dormant') this.wait = delay; }

  private readonly pending: HuntEvent[] = [];
  update(dt: number): void {
    this.events.length = 0; if (this.pending.length) { this.events.push(...this.pending); this.pending.length = 0; } if (!this.enabled || dt <= 0) return;
    dt = Math.min(dt, 0.1); this.was = this.t; this.t += dt; this.sinceAttack += dt; this.clock += dt; this.world.player(this.p);
    if (this.state === 'dormant') { this.appear(dt); return; }
    if (this.state === 'capture') { this.capture(dt); if (this.cfg.noSaw) this.unsaw(); return; }
    if (this.state === 'dead') { this.speed = 0; this.rev = 0.12; this.shake = 0.3; if (this.cfg.noSaw) this.unsaw(); return; }
    this.memory.update(dt); this.sense(dt);
    this.grace = Math.max(0, this.grace - dt);
    if (!this.met && this.seek(dt)) return;
    this.yank = 0; this.twist = 0; this.lean = 0;
    this.tiltNext -= dt; if (this.tiltNext <= 0) { this.tiltNext = this.between(1.6, 4.2); this.tiltGoal = this.state === 'observe' || this.state === 'search' ? (this.rnd() < 0.5 ? -1 : 1) * this.between(8, 22) : this.between(-5, 5); }
    this.headTilt += (this.tiltGoal - this.headTilt) * Math.min(1, dt * 9);                   // a quick, jerky tilt, then held
    switch (this.state) {
      case 'wander': this.wander(dt); break;
      case 'patrol': this.patrol(dt); break;
      case 'suspicious': this.suspicious(dt); break;
      case 'investigate': this.investigate(dt); break;
      case 'observe': this.observe(dt); break;
      case 'startSaw': this.startSaw(dt); break;
      case 'stalk': this.stalk(dt); break;
      case 'charge': this.charge(dt); break;
      case 'attack': this.attack(dt); break;
      case 'stagger': this.stagger(dt); break;
      case 'search': this.search(dt); break;
      case 'leave': this.leave(dt); break;
    }
    if (this.cfg.noSaw) this.unsaw();
    this.holdCool -= dt; this.pause += ((this.held >= 0 ? 1 : 0) - this.pause) * Math.min(1, dt * (this.held >= 0 ? 14 : 4));   // he stops dead, and comes back into motion a little slower
    if (this.state !== 'stalk' && this.held >= 0) { this.held = -1; this.emit('unfreeze'); }
  }
  /** The Hollow has no saw: nothing revs or shakes, and the saw's own events are not his. */
  private unsaw(): void { this.rev = 0; this.shake = 0; this.yank = 0; if (this.events.length) this.events = this.events.filter((e) => e !== 'rev' && e !== 'yank' && e !== 'catch' && e !== 'stall'); }

  private appear(dt: number): void {
    this.speed = 0; this.wait -= dt; if (this.wait > 0 || this.holdReturn) return;
    const c = this.cfg, at = this.met ? this.world.spawnPoint(c.spawnMin, c.spawnMax) : this.world.spawnPoint(c.meetMin, c.meetMax, true); if (!at) { this.wait = 1; return; }
    this.metFor = this.lagFor = 0;
    this.x = at.x; this.z = at.z; this.yaw = Math.atan2(this.p.x - at.x, this.p.z - at.z);
    this.checkpoint.x = this.p.x; this.checkpoint.z = this.p.z; this.checkpoint.yaw = this.p.yaw;
    this.seenBy = 0; this.announced = false; this.seenAge = 1e9; this.wounds = 0; this.sinceAttack = 9; this.aware = 0; this.sawOn = false; this.memory.forget();
    this.lift = 0; this.rev = 0; this.shake = 0;
    if (!this.met) { this.memory.saw(this.p.x, this.p.z, 0, 0); this.go('observe'); this.emit('spawn'); return; }
    // once met she does not know where they are: only the area, as the director knows it (Alien: Isolation: the director sends the alien
    // to a place near the player and leaves the finding to its senses)
    const hint = this.hintNear(this.p.x, this.p.z); this.memory.told(hint.x, hint.z); this.yaw = Math.atan2(hint.x - at.x, hint.z - at.z);
    this.route = [hint]; this.ri = 0; this.go('wander'); this.emit('spawn');
  }

  /** A free spot some metres from (x, z), in a random direction: the area, not the place. */
  private hintNear(x: number, z: number): Point {
    const c = this.cfg;
    for (let i = 0; i < 12; i++) { const a = this.between(0, TAU), r = this.between(c.hintMin, c.hintMax), hx = x + Math.sin(a) * r, hz = z + Math.cos(a) * r; if (this.world.free(hx, hz)) return { x: hx, z: hz }; }
    return { x, z };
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

  /**
   * What her eyes and ears give her this frame (Perception.ts). Sight builds `aware` over time and only a full sighting is contact; once she
   * has contact, a wider cone keeps it (her head and eyes follow someone she is looking at). Sounds come from the world's record when there
   * is one, each placed with an error; without one, running and close walking are heard by distance.
   */
  private sense(dt: number): void {
    const c = this.cfg, p = this.p, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), dark = clamp(this.world.darkness(), 0, 1);
    const range = (p.torch ? 55 - 10 * dark : 45 - 35 * dark) * c.sight;                                    // a lit torch gives the player away in the dark
    const hold = (this.state === 'charge' || this.state === 'attack' ? 110 : this.state === 'observe' || this.state === 'startSaw' ? 180 : 80) * DEG;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw));
    const hid = p.hidden ?? null;
    if (hid && hid !== this.wasHidden && (this.seeing || this.seenAge < 1.5)) {                       // she saw them go in (or lost them a moment before, right there)
      const s = this.world.hideSpots?.(p.x, p.z, 2.5).find((q) => q.id === hid); if (s) { this.sawHide = { ...s, at: this.memory.time }; this.memory.known.x = s.x; this.memory.known.z = s.z; }
    }
    this.wasHidden = hid;
    const los = !hid && d < range && this.world.lineOfSight(this.x, this.z, p.x, p.z);              // inside a cupboard or under a bed nobody is seen from outside
    this.glimpse = null;
    if (!los && hid) this.aware = Math.max(0, this.aware - SIGHT.drain * dt);
    else if (this.seeing && los && (d < 2.2 || off <= hold)) this.aware = Math.max(this.aware, SIGHT.contact);
    else {
      const facing = Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw)), torchAtHer = p.torch && dark > 0.3 && Math.abs(wrapAngle(Math.atan2(-dx, -dz) - facing)) < 35 * DEG;
      const rate = los ? sightRate({ d, off, range, crouch: p.crouch ?? 0, speed: p.speed, sprinting: p.sprinting, torchAtHer, dark }) : 0;
      this.aware = rate > 0 ? Math.min(1.2, this.aware + rate * dt) : Math.max(0, this.aware - SIGHT.drain * dt);
      if (rate > 0 && this.aware >= SIGHT.suspicious) this.glimpse = { x: p.x, z: p.z };              // something there: she saw a shape move
    }
    this.seeing = los && this.aware >= SIGHT.contact;
    this.heardNew = false; this.loud = Math.max(0, this.loud - dt * 0.5); this.hearing = false;
    const hear = (x: number, z: number, level: number, walls: number, kind: string, byPlayer: boolean): void => {
      const side = Math.abs(wrapAngle(Math.atan2(x - this.x, z - this.z) - this.yaw)) / Math.PI, a = this.between(0, TAU);
      const exact = kind === 'shot' && Math.hypot(x - this.x, z - this.z) < c.shotExact, err = exact ? 0 : hearingError(level, walls, side) * this.rnd();   // a gunshot close by: she knows the spot
      const at = { x: x + Math.sin(a) * err, z: z + Math.cos(a) * err };
      this.memory.heard({ x: at.x, z: at.z, level, kind, byPlayer, at: this.memory.time });
      this.focus = at; this.heardNew = true; this.loud = Math.max(this.loud, level);
    };
    if (this.world.listen) {
      let newest = this.heardAt;
      for (const raw of this.world.listen(this.x, this.z)) {
        const h = this.masking > 0 ? { ...raw, level: raw.level * (1 - 0.4 * Math.min(1, this.masking)) } : raw;
        if (h.level < 0.05) continue;
        if (h.byPlayer && h.level > 0.08) this.hearing = true;
        if (h.at > this.heardAt) { newest = Math.max(newest, h.at); if (h.byPlayer || h.kind !== 'step') hear(h.x, h.z, h.level, h.walls, h.kind, h.byPlayer); }
      }
      this.heardAt = newest;
    } else {
      this.hearing = (p.sprinting && d < c.hearRun) || (p.speed > 0.4 && d < c.hearWalk);
      this.heardEvery -= dt;
      if (this.hearing && this.heardEvery <= 0) { this.heardEvery = 0.4; hear(p.x, p.z, clamp(1 - d / (p.sprinting ? c.hearRun : c.hearWalk), 0.1, 1), 0, p.sprinting ? 'run' : 'step', true); }
    }
    if (this.seeing) { this.seenAge = 0; this.memory.saw(p.x, p.z, p.vx, p.vz); } else this.seenAge += dt;
  }
  private glimpse: Point | null = null; private focus: Point | null = null; private heardNew = false; private heardEvery = 0;

  /** A sighting while she is not hunting yet: she watches and starts the saw, or, with it running, comes. True when it took over. */
  private contact(): boolean {
    if (!this.seeing) return false;
    this.fromContact = true;
    if (!this.sawOn) { this.seenBy = 0; this.announced = false; this.go('observe'); return true; }
    if (this.armed && this.distance < this.cfg.chargeRunnerWithin) { this.burst = 0; this.go('charge'); this.emit('charge'); }
    else { this.stalkSeen = 0; this.go('stalk'); }
    return true;
  }
  /** In a calm state: a sighting, a glimpse or a sound changes what she does. */
  private alerted(): boolean {
    if (this.contact()) return true;
    const at = this.glimpse ?? (this.heardNew ? this.focus : null);
    if (!at) return false;
    this.memory.target = { x: at.x, z: at.z }; this.go('suspicious'); this.emit(this.glimpse ? 'notice' : 'heard'); return true;
  }

  private quietSaw(dt: number): void { if (this.sawOn) { this.revBlips(dt); this.lift = 0.25; } else { this.rev = 0; this.shake = 0; this.lift = 0; } }

  /** Wandering (after she comes back) and patrolling (after a trail went cold): from place to place around what she knows, looking. */
  private roam(dt: number, walk: number, endAfter: number): void {
    const c = this.cfg; this.quietSaw(dt); this.lean = 2;
    if (this.alerted()) return;
    if (this.t > endAfter) { this.beginLeave(); return; }
    if (this.ri >= this.route.length) { this.route.push(this.nextPlace()); }
    const g = this.route[this.ri]!;
    if (this.looking >= 0) {
      this.speed = 0; this.looking += dt; this.turn(this.lookBase + Math.sin((this.looking / c.lookFor) * TAU) * 1.1, 110, dt);
      if (this.looking >= c.lookFor) { this.looking = -1; this.memory.looked(g.x, g.z); this.ri++; this.path = []; this.pathAge = 9; }
      return;
    }
    const left = this.move(dt, g.x, g.z, walk, 2, 140);
    if (left < 1.0 || (this.stuckT > 1.0 && this.speed < 0.1)) { this.looking = 0; this.lookBase = this.yaw; this.stuckT = 0; }
  }
  private wander(dt: number): void { this.roam(dt, this.cfg.wanderWalk, this.cfg.wanderFor); }
  private patrol(dt: number): void { this.roam(dt, this.cfg.patrolWalk, this.cfg.patrolFor); }
  /** The next place to look around what she knows: a hiding place she has not looked at yet, else a free spot nearby. */
  private nextPlace(): Point {
    const k = this.memory.known;
    for (const q of this.world.cover(k.x, k.z, 16, this.x, this.z)) if (!this.memory.hasLooked(q.x, q.z)) return q;
    for (let i = 0; i < 10; i++) { const a = this.between(0, TAU), r = this.between(6, 16), x = k.x + Math.sin(a) * r, z = k.z + Math.cos(a) * r; if (this.world.free(x, z) && !this.memory.hasLooked(x, z)) return { x, z }; }
    return { x: k.x, z: k.z };
  }
  private beginPatrol(): void { this.route = []; this.ri = 0; this.go('patrol'); }

  /** She saw or heard something: she stops, turns to it (never at once), and looks. */
  private suspicious(dt: number): void {
    const c = this.cfg; this.speed = 0; this.quietSaw(dt); this.lean = 0;
    if (this.contact()) return;
    if (this.glimpse) this.memory.target = { ...this.glimpse }; else if (this.heardNew && this.focus) this.memory.target = { ...this.focus };
    const f = this.memory.target ?? this.memory.known; this.face(f.x, f.z, c.turnSuspicious, dt);
    if (this.loud > 0.55 && this.t > 0.6) { this.beginInvestigate(true); return; }
    if ((this.t > c.suspiciousFor && this.aware < SIGHT.suspicious) || this.t > c.suspiciousFor * 2) this.beginInvestigate(false);
  }
  private beginInvestigate(fast: boolean): void { this.fast = fast; this.go('investigate'); }
  private fast = false; private doorCheck = 0; private readonly forcedAt = { x: 0, z: 0, t: -1e9 };
  /** Going to the place of the sound or the glimpse, then looking round it. */
  private investigate(dt: number): void {
    const c = this.cfg; this.quietSaw(dt); this.lean = 3;
    if (this.contact()) return;
    if (this.glimpse) { this.memory.target = { ...this.glimpse }; this.looking = -1; } else if (this.heardNew && this.focus) { this.memory.target = { ...this.focus }; this.looking = -1; }
    const g = this.memory.target ?? this.memory.known;
    if (this.looking >= 0) {
      this.speed = 0; this.looking += dt; this.turn(this.lookBase + Math.sin((this.looking / c.lookFor) * TAU) * 1.25, 130, dt);
      if (this.looking >= c.lookFor) { this.looking = -1; this.memory.looked(g.x, g.z); this.memory.known.x = g.x; this.memory.known.z = g.z; this.beginSearch(false); }
      return;
    }
    const left = this.move(dt, g.x, g.z, this.fast ? c.investigateRun : c.investigateWalk, 2.5, 160);
    if (left < 1.0 || (this.stuckT > 1.0 && this.speed < 0.1)) { this.looking = 0; this.lookBase = this.yaw; this.stuckT = 0; }
  }

  /** Turn toward a heading at most `rate` degrees a second. */
  private turn(to: number, rate: number, dt: number): void { const d = wrapAngle(to - this.yaw); this.yaw = wrapAngle(this.yaw + clamp(d, -rate * DEG * dt, rate * DEG * dt)); }
  private face(x: number, z: number, rate: number, dt: number): void { if (Math.hypot(x - this.x, z - this.z) > 0.05) this.turn(Math.atan2(x - this.x, z - this.z), rate, dt); }

  /** Walk or run toward a goal along a path; returns the straight-line distance left. */
  private move(dt: number, goalX: number, goalZ: number, want: number, accel: number, turnRate: number): number {
    const left = Math.hypot(goalX - this.x, goalZ - this.z);
    if (this.doorWait > 0) { this.doorWait -= dt; this.stuckT = 0; this.speed = Math.max(0, this.speed - 6 * dt); return left; }   // her hand on the handle: the door swings, then she goes on
    this.doorCheck -= dt;
    const forcing = this.memory.time - this.forcedAt.t < 4 && Math.hypot(this.forcedAt.x - this.x, this.forcedAt.z - this.z) < 1.8;
    if (forcing) this.turn(Math.atan2(this.forcedAt.x - this.x, this.forcedAt.z - this.z), 200, dt);      // a door that will not give: she keeps at it
    if (this.world.door && this.doorCheck <= 0 && (this.speed > 0.2 || this.stuckT > 0.4 || forcing)) {
      this.doorCheck = 0.2; const r = this.world.door(this.x, this.z, forcing ? Math.atan2(this.forcedAt.x - this.x, this.forcedAt.z - this.z) : this.yaw);
      if (r === 'opening') { this.doorWait = this.cfg.doorPause; this.speed = 0; this.emit('door'); this.forcedAt.t = -1e9; return left; }
      if (r === 'forcing') { this.doorWait = this.cfg.forcePause; this.speed = 0; this.emit('force'); this.forcedAt.x = this.x + Math.sin(this.yaw) * 0.9; this.forcedAt.z = this.z + Math.cos(this.yaw) * 0.9; this.forcedAt.t = this.memory.time; return left; }   // something is against it: a shoulder into it, again
      if (r === 'locked') { this.path = []; this.pathAge = 0.3; }
    }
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
    this.stuckT += dt; if (this.stuckT > 1.2) { if (want > 0 && left > 1.5 && !forcing && Math.hypot(this.x - this.stuckAt.x, this.z - this.stuckAt.z) < 0.25) { this.path = []; this.pathAge = 9; this.yaw = wrapAngle(this.yaw + this.between(-1.6, 1.6)); } this.stuckT = 0; this.stuckAt.x = this.x; this.stuckAt.z = this.z; }
    return left;
  }

  private revBlips(dt: number): void {
    this.blip -= dt; this.blipT += dt; if (this.blip <= 0) { this.blip = this.between(3.2, 6.5); this.blipT = 0; this.emit('rev'); }
    const b = bump(this.blipT / 0.8); this.rev = 0.16 + 0.7 * b; this.shake = 0.35 + 0.5 * b;
  }

  private observe(dt: number): void {
    const c = this.cfg; this.speed = 0; this.lift = 0; this.rev = 0; this.shake = 0; this.face(this.lastSeen.x, this.lastSeen.z, 70, dt);
    const sees = this.world.playerSees(this.x, this.z); this.seenBy = sees ? this.seenBy + dt : Math.max(0, this.seenBy - dt * 0.5);
    if (!this.announced && this.seenBy > 0.35) { this.announced = true; this.emit('seen'); }
    if (this.seenBy >= c.seenToStart || (this.distance < c.startWhenWithin && this.seeing) || this.t > (this.met ? c.observeMax : c.unmetWatch)) this.go('startSaw');
  }

  private startSaw(dt: number): void {
    if (this.cfg.noSaw) {                                                                       // nothing to start: a beat of stillness as he takes you in, then he comes
      this.speed = 0; this.face(this.lastSeen.x, this.lastSeen.z, 60, dt); if (this.t < (this.restarting ? 0.4 : 0.9)) return;
      this.sawOn = true; this.stalkSeen = 0; this.holdCool = Math.max(this.holdCool, this.between(3, 7));
      if (this.restarting) { this.restarting = false; if (this.seeing || this.distance < this.cfg.shotExact) { this.burst = 0; this.go('charge'); this.emit('charge'); } else this.beginSearch(true); return; }
      this.go('stalk'); return;
    }
    this.speed = 0; this.face(this.lastSeen.x, this.lastSeen.z, 120, dt); const near = this.distance < 6;
    if (near && this.t < 1.9) this.t = 1.9;                                                    // you walked up to her: no time for three pulls
    const crossed = (at: number): boolean => this.was < at && this.t >= at;
    for (const at of [0.25, 1.05, 1.95]) { if (crossed(at)) this.emit('yank'); this.yank = Math.max(this.yank, bump((this.t - at) / 0.42)); }
    if (crossed(2.25)) this.emit('catch'); if (crossed(2.65) || crossed(3.2)) this.emit('rev');
    const on = this.t >= 2.25, revs = bump((this.t - 2.65) / 0.5) + bump((this.t - 3.2) / 0.5);
    this.rev = on ? 0.18 + 0.8 * revs : 0; this.shake = on ? 0.35 + 0.6 * revs : this.yank * 0.4; this.lift = this.t > 2.5 ? 0.45 + 0.25 * revs : 0;
    if (this.t > 3.7) {
      this.sawOn = true; this.stalkSeen = 0; this.blip = this.between(2.5, 4);
      if (this.restarting) { this.restarting = false; if (this.seeing || this.distance < this.cfg.shotExact) { this.burst = 0; this.go('charge'); this.emit('charge'); } else this.beginSearch(true); return; }   // she knows where the shot came from
      this.go('stalk');
    }
  }

  private stalk(dt: number): void {
    const c = this.cfg, p = this.p; this.revBlips(dt); this.lift = 0.3 + 0.2 * bump(this.blipT / 0.8); this.lean = 3;
    if (c.noSaw && this.unnaturalPause(dt)) return;
    if (this.seeing) this.stalkSeen += dt;
    if (this.armed && this.seeing && (this.distance < c.chargeWithin || (p.sprinting && this.distance < c.chargeRunnerWithin) || this.stalkSeen > c.patience / this.angerK)) { this.burst = 0; this.go('charge'); this.emit('charge'); return; }
    if (this.seenAge > 2.5 && !this.hearing && (this.seenAge > 8 || this.toLastSeen < 2)) { this.beginSearch(true); return; }   // first she walks to where she last saw you
    if (this.armed || this.distance > c.meetStandoff) this.move(dt, this.lastSeen.x, this.lastSeen.z, c.walk, 2.5, 150);
    else { this.speed = 0; this.face(p.x, p.z, 90, dt); }                                       // close behind you, waiting to be noticed
    this.tryAttack();
  }

  /**
   * The Hollow's Unnatural Pause (HOLLOW_CONCEPT.md section 5): only while he stalks, never in a chase. Seen by the player, he may stop dead and stay so while
   * they look; when they look away he goes on. A cooldown and a random skip keep it from coming every time; a pause lasts at most `holdFor`, and stared at
   * to the end of it within `pauseBreak` m he breaks it and comes, so staring is never a safe place. True while he holds.
   */
  private unnaturalPause(dt: number): boolean {
    const c = this.cfg, watched = this.world.playerSees(this.x, this.z);
    if (this.held >= 0) {
      this.held += dt; this.speed = 0;
      if (!watched) { this.held = -1; this.holdCool = this.between(c.pauseCoolMin, c.pauseCoolMax); this.emit('unfreeze'); return false; }
      if (this.held >= this.holdFor) {
        this.held = -1; this.holdCool = this.between(c.pauseCoolMin, c.pauseCoolMax); this.emit('unfreeze');
        if (this.armed && this.distance < c.pauseBreak) { this.burst = 0; this.go('charge'); this.emit('charge'); return true; }
        return false;
      }
      return true;
    }
    if (!watched || this.holdCool > 0 || !this.met) return false;
    if (this.rnd() < c.pauseSkip) { this.holdCool = this.between(4, 9); return false; }       // not this time
    this.held = 0; this.holdFor = this.between(c.pauseMin, c.pauseMax); this.speed = 0; this.emit('freeze'); return true;
  }
  /** seconds of the current pause held so far (-1: not paused), for checks */
  get pausedFor(): number { return this.held; }

  private charge(dt: number): void {
    const c = this.cfg; this.burst = (this.burst + dt) % (c.sprintFor + c.lurchFor); const running = this.burst < c.sprintFor;
    if (!running && this.burst - dt < c.sprintFor) this.emit('rev');
    this.lift = running ? 1 : 0.55; this.rev = running ? 1 : 0.55; this.shake = running ? 0.8 : 0.5; this.lean = running ? 11 : 5;
    if (this.seenAge > c.loseSightAfter && !this.hearing && (this.seenAge > 4 || this.toLastSeen < 1.8)) { this.beginSearch(true); return; }   // she runs on to the corner you went round
    const pace = c.burstHz > 0 ? c.sprint * (0.72 + 0.5 * Math.max(0, Math.sin(this.t * c.burstHz * TAU)) ** 0.7) : running ? c.sprint : c.lurch;   // the Hollow: speed in pulses, not smoothly
    this.move(dt, this.lastSeen.x, this.lastSeen.z, pace, running ? 6.5 : 3, 260);
    this.tryAttack();
  }

  /** whether she may go for the player yet */
  private get armed(): boolean { return this.met && this.grace <= 0; }

  private tryAttack(): void {
    if (!this.armed || !this.seeing || this.sinceAttack < 0.9 || this.distance > this.cfg.reach) return;
    if (Math.abs(wrapAngle(Math.atan2(this.p.x - this.x, this.p.z - this.z) - this.yaw)) > 55 * DEG) return;
    this.go('attack'); this.emit('windup'); if (this.cfg.noSaw) this.emit('lunge');
  }

  private attack(dt: number): void {
    const c = this.cfg, p = this.p;
    if (this.t < c.strikeAt) {
      const k = clamp(this.t / c.windup, 0, 1); this.lift = 0.5 + 1.5 * k; this.twist = 28 * k; this.lean = -4 * k; this.rev = 1; this.shake = 1;
      this.face(p.x, p.z, 210, dt);
      if (this.distance > 1.45) { this.speed = c.lunge; const pos = { x: this.x, z: this.z }; this.world.move(pos, Math.sin(this.yaw) * this.speed * dt, Math.cos(this.yaw) * this.speed * dt); this.x = pos.x; this.z = pos.z; } else this.speed = 0;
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
    if (this.shotStagger) {
      // shot: she folds lower and longer, and the engine dies as her throttle hand lets go (the revs fall away in about 0.7 s with a cough or two)
      this.lift = -0.45 + 0.6 * u; this.lean = 26 * (1 - u); this.twist = -28 * (1 - u);
      const k = Math.max(0, 1 - this.t / 0.7); this.rev = this.stallFrom * k * Math.sqrt(k) + 0.12 * this.stallFrom * (bump((this.t - 0.45) / 0.12) + bump((this.t - 0.62) / 0.1)); this.shake = this.rev > 0.02 ? 0.3 + this.rev : 0;
      if (u > 0.55) this.face(this.lastSeen.x, this.lastSeen.z, 70, dt);
      if (this.t >= this.woundFor) {
        this.shotStagger = false;
        if (this.withdrawNext) { this.withdrawNext = false; this.beginWithdraw(); return; }
        // the cord: one to three pulls (the start below skips the first ones), then the saw is going and she comes
        const pulls = 1 + Math.floor(this.rnd() * 3); this.restarting = true; this.go('startSaw'); this.t = pulls === 3 ? 0 : pulls === 2 ? 0.8 : 1.65; this.was = this.t;
      }
      return;
    }
    if (u > 0.45) this.face(this.p.x, this.p.z, 90, dt);
    if (this.t >= this.woundFor) { if (this.seenAge < 3 || this.hearing) { this.burst = 0; this.go('charge'); this.emit('charge'); } else this.beginSearch(true); }
  }

  /**
   * Looking for someone she lost (`lost`: she had them a moment ago) or round a place she investigated. First the way they were going, then
   * where she last knew them, then the hiding places near it, or, in a house, its rooms: the one she believes they were in first, the others
   * in the order she happens to choose, so that she may well look in the wrong room. Nowhere she has looked at lately.
   */
  private beginSearch(lost: boolean): void {
    const s = this.lastSeen, ahead = { x: s.x + s.dx * 3.5, z: s.z + s.dz * 3.5 }, m = this.memory;
    const rooms = this.world.rooms?.(s.x, s.z) ?? [];
    const near = rooms.length ? [rooms[0]!, ...this.shuffle(rooms.slice(1))] : this.world.cover(s.x, s.z, lost ? 13 : 9, this.x, this.z).slice(0, lost ? 3 : 2);
    const first = lost ? [this.world.free(ahead.x, ahead.z) ? ahead : { x: s.x, z: s.z }] : [];
    const checks = this.hideChecks(s.x, s.z), straight = !!this.sawHide;                       // she saw them get in: there first
    this.targets = straight ? [...checks, ...first, ...near] : [...first, ...checks, ...near.filter((q) => !m.hasLooked(q.x, q.z))];
    if (!this.targets.length) this.targets = [{ x: s.x, z: s.z }];
    this.fromContact = lost; this.ti = 0; this.searched = 0; this.go('search'); if (lost) this.emit('lost');
  }
  /**
   * Which hiding places near (x, z) she will look into (Alien: Isolation, Outlast: a hunter checks the locker or the bed she saw someone get
   * into; otherwise now and then one, more often where she heard something). Not every one: she can walk past the one they are in.
   */
  private hideChecks(x: number, z: number): Array<Point & { check: string; cx: number; cz: number }> {
    const c = this.cfg, m = this.memory, out: Array<Point & { check: string; cx: number; cz: number }> = [];
    if (this.sawHide && m.time - this.sawHide.at < 45) { const h = this.sawHide; return [{ x: h.x, z: h.z, check: h.id, cx: h.cx, cz: h.cz }]; }
    for (const q of this.world.hideSpots?.(x, z, 9) ?? []) {
      if (out.length >= c.checkMax || m.hasLooked(q.x, q.z, 0.6)) continue;
      const heard = m.time - m.sound.at < 30 && Math.hypot(m.sound.x - q.cx, m.sound.z - q.cz) < 3.5;   // she heard something about there, lately
      if (this.rnd() < (heard ? c.checkHeard : c.checkChance * (0.5 + 0.5 * m.suspicion))) out.push({ x: q.x, z: q.z, check: q.id, cx: q.cx, cz: q.cz });
    }
    return out;
  }
  private shuffle<T>(a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; }

  private search(dt: number): void {
    const c = this.cfg; this.searched += dt; this.revBlips(dt); this.lift = 0.3; this.lean = 4;
    if (this.contact()) return;
    if (this.heardNew && this.focus) { const f = this.focus, last = this.targets[this.ti]; if (!last || Math.hypot(last.x - f.x, last.z - f.z) > 2) { this.targets = [{ x: f.x, z: f.z }, ...this.targets.slice(this.ti)]; this.ti = 0; this.looking = -1; } }
    if (this.searched > c.searchFor * this.angerK || this.ti >= this.targets.length) { this.beginPatrol(); return; }
    const goal = this.targets[this.ti]!;
    if (this.looking >= 0) {                                                                    // standing, sweeping her head and body across the spot
      this.speed = 0; this.looking += dt; this.turn(this.lookBase + Math.sin((this.looking / c.lookFor) * TAU) * 1.25, 130, dt);
      if (goal.check) {                                                                       // looking in: the cupboard door pulled open, a look under the bed
        if (goal.cx !== undefined && goal.cz !== undefined) this.face(goal.cx, goal.cz, 160, dt);
        if (this.looking >= c.checkFor) { this.looking = -1; this.memory.looked(goal.x, goal.z); this.ti++; this.path = []; this.pathAge = 9; if (this.p.hidden === goal.check) { this.sawHide = null; this.emit('found'); this.seeing = true; this.aware = SIGHT.contact; this.memory.saw(this.p.x, this.p.z, 0, 0); this.contact(); } else if (this.sawHide?.id === goal.check) this.sawHide = null; }
        return;
      }
      if (this.looking >= c.lookFor) { this.looking = -1; this.memory.looked(goal.x, goal.z); this.ti++; this.path = []; this.pathAge = 9; }
      return;
    }
    const left = this.move(dt, goal.x, goal.z, c.searchWalk, 2.5, 170);
    const reach = goal.check && goal.cx !== undefined && goal.cz !== undefined && Math.hypot(goal.cx - this.x, goal.cz - this.z) < 1.9;   // stuck beside the piece itself (a bed's side to a wardrobe, a tight room): she bends to it from there
    // held where she is: no speed, or no ground covered (she keeps a metre from the player, and someone under the bed she means to look under is that close)
    const held = this.stuckT > 1.0 && (this.speed < 0.1 || Math.hypot(this.x - this.stuckAt.x, this.z - this.stuckAt.z) < 0.1);
    if (goal.check && held && left > 1.3 && !reach) { this.ti++; this.path = []; this.pathAge = 9; this.stuckT = 0; return; }   // she cannot get to it: no looking in from across the room
    if (left < (goal.check ? 0.45 : 0.8) || held) { this.looking = 0; this.lookBase = this.yaw; this.stuckT = 0; }
    this.tryAttack();
  }

  private beginLeave(): void {
    const dx = this.x - this.p.x, dz = this.z - this.p.z, d = Math.hypot(dx, dz) || 1;
    this.targets = [this.world.spawnPoint(this.cfg.spawnMin, this.cfg.spawnMax) ?? { x: this.x + (dx / d) * 30, z: this.z + (dz / d) * 30 }]; this.go('leave'); this.emit('giveUp');
  }

  /** The second hit: she turns and walks away with the saw dead in her hand, and nothing turns her back this time. */
  private beginWithdraw(): void {
    this.withdrawing = true; this.beginLeave();
    // away from them, not past them (the usual way out is a spawn point, which can be on their side): the first free spot 20 - 40 m off on her side
    const a0 = Math.atan2(this.x - this.p.x, this.z - this.p.z);
    search: for (const r of [40, 30, 20]) for (const da of [0, 0.5, -0.5, 1, -1]) { const tx = this.x + Math.sin(a0 + da) * r, tz = this.z + Math.cos(a0 + da) * r; if (this.world.free(tx, tz)) { this.targets = [{ x: tx, z: tz }]; break search; } }
    this.emit('withdraw');
  }

  private leave(dt: number): void {
    const c = this.cfg; this.lift = 0.15; this.rev = this.sawOn ? 0.12 : 0; this.shake = this.sawOn ? 0.3 : 0;
    if (this.withdrawing) { this.lean = 10; this.headTilt = 6; }
    else {
      if (this.seeing && this.distance < 10 && this.sawOn) { this.burst = 0; this.go('charge'); this.emit('charge'); return; }
      if (this.seeing && !this.sawOn && this.contact()) return;
    }
    const g = this.targets[0]!; const left = this.move(dt, g.x, g.z, c.leaveWalk, 2, 150);
    if (!this.world.playerSees(this.x, this.z) && (this.distance > 18 || this.t > 25 || (left < 1 && this.distance > 10))) {
      this.wounds = 0; this.speed = 0; this.sawOn = false; this.wait = this.between(c.returnMin, c.returnMax) / this.angerK * (this.withdrawing ? c.withdrawAway : 1) * (this.final ? 0.5 : 1); this.withdrawing = false; this.go('dormant'); this.emit('despawn');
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
