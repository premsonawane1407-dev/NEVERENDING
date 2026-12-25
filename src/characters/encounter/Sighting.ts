/**
 * Stage 1 "THE SIGHTING" of the Huntress (owner spec, assets from user/horror character/the Huntress/1.txt: "Her purpose is to create uncertainty, not attack the player").
 * One small encounter, opt-in (`?sighting`), built as a state machine that knows nothing about three.js or the renderer: everything it needs from the game goes through `SightingHost`,
 * so the rules are unit-tested with a fake world (tests/unit/Sighting.test.ts) and wired to the real city by SightingHost.ts.
 *
 *   waiting  -> the player has walked a little: pick a point on the far sidewalk, 64 m down the street, that the player cannot see (fog / out of view). Never pops in view.
 *   approach -> she walks toward the player along her sidewalk at a short walking step (the gait from animation/Gait.ts).
 *   watch    -> she notices the player (close, or looked at for a moment): stops, turns, stares (head follows the camera) with the frightened style.
 *   flee     -> she turns and runs, planned to end hidden behind a house; removed ONLY after she has been out of the player's sight for a moment. No fade, no teleport.
 *   waiting  -> cooldown (time AND distance walked) before the next one: encounters must be infrequent.
 *
 * The owner's rules this follows: physical disappearance for stages 1 and 2; "do not remove a visible character merely because a random timer expired"; no omniscient knowledge
 * (she reacts to what the player can plausibly see); no visible teleport.
 */
export interface Pt { x: number; z: number }
export interface Frame { x: number; z: number; tx: number; tz: number }

/** The street the player is on, as (s = distance along it, lat = across it, + to the right of travel). */
export interface StreetFrame {
  at(s: number, lat: number, out: Frame): void;
  /** Usable range of s (between the junction clearings). */
  sMin: number; sMax: number;
  /** The player's position in the frame, and which way along s the player is facing (+1 / -1). */
  s: number; lat: number; dir: 1 | -1;
}

export interface SightingHost {
  /** Player position (feet, metres) and yaw (looking along (-sin yaw, -cos yaw)). */
  player(out: { x: number; z: number; yaw: number }): void;
  street(): StreetFrame | null;
  /** Would the player see a person standing with feet at (x, y, z)? In view, inside the fog's reach and with no tall solid between. */
  visible(x: number, y: number, z: number): boolean;
  /** Would the world show her to someone standing where the player is, whichever way the player looks? In the fog's reach and no tall solid between. (Removal and escape planning use this: she vanishes because a house or the fog hides her, never because the player looked away.) */
  exposed(x: number, y: number, z: number): boolean;
  /** Does a tall solid (house, garage, wall, tree) block the line from the player's eyes (or from the observer (ox, oz), when given) to (x, z)? */
  hidden(x: number, z: number, ox?: number, oz?: number): boolean;
  /** Is the straight segment free of solids for a walking person? */
  clear(x0: number, z0: number, x1: number, z1: number): boolean;
  ground(x: number, z: number): number;
  show(): void; hide(): void;
  place(x: number, y: number, z: number, yaw: number): void;
  /** Ground speed in m/s, drives the gait. */
  setSpeed(v: number): void;
  setAfraid(on: boolean): void; setGaze(on: boolean): void;
  /** Stepping backwards (the stride run the other way); optional. */
  setBackwards?(on: boolean): void;
  /** Another encounter is running: do not start one (the director in SightingHost.ts). */
  blocked?(): boolean;
}

export type SightingState = 'waiting' | 'approach' | 'watch' | 'flee';

export interface SightingConfig {
  /** How far down the street she appears (hidden by the fog), metres. The fog is ~76 % opaque at 60 m (density 0.02). */
  spawnDist: number;
  /** She notices the player when closer than this (and visible), or when looked at for `lookTime` seconds within `lookDist` and `lookCone` radians. */
  noticeDist: number; lookDist: number; lookTime: number; lookCone: number;
  watchTime: number;
  walkSpeed: number; runSpeed: number; accel: number; decel: number;
  /** 0..0.3: how far her walking pace wanders (+- fraction of `walkSpeed`, slowly): a stalker never walks at a metronome's pace. 0 = steady. See `paceFactor`. */
  pace: number;
  /** Radians per second. */
  turnRate: number;
  /** Seconds she must stay hidden by the world (a solid or the fog), and how far from the player she must be, before she is removed. */
  hideTime: number; removeDist: number;
  /** Lateral offset of the sidewalk, metres. */
  sidewalk: number;
  /** Before the first sighting: metres walked and seconds. Between sightings: the cooldown in time and distance. */
  firstTravel: number; firstDelay: number; cooldown: number; cooldownTravel: number;
}
/** Demo values (more frequent than the final game, where encounters are rare and driven by progression). */
export const DEMO: SightingConfig = {
  spawnDist: 64, noticeDist: 21, lookDist: 42, lookTime: 1.0, lookCone: (9 * Math.PI) / 180, watchTime: 2.4,
  walkSpeed: 0.95, runSpeed: 3.8, accel: 2.6, decel: 3.6, pace: 0, turnRate: (230 * Math.PI) / 180, hideTime: 0.6, removeDist: 8, sidewalk: 4.4,
  firstTravel: 6, firstDelay: 3, cooldown: 30, cooldownTravel: 40,
};

/** The multiplier on her walking pace at `t` seconds into the walk: two slow waves of different periods (so it never repeats evenly), within 1 +- `pace`. Deterministic (the same every run). */
export const paceFactor = (t: number, pace: number): number => 1 + pace * (0.6 * Math.sin((2 * Math.PI * t) / 5.3 + 0.7) + 0.4 * Math.sin((2 * Math.PI * t) / 2.9 + 2.1));
const wrap = (a: number): number => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const toward = (v: number, target: number, up: number, down: number, dt: number): number => (target > v ? Math.min(target, v + up * dt) : Math.max(target, v - down * dt));
const RINGS = [8, 14, 21, 30], ANGLES = 18;

export class Sighting {
  enabled = true;
  state: SightingState = 'waiting';
  /** Her position, heading (atan2(dx, dz)), ground speed. Meaningful outside `waiting`. */
  x = 0; z = 0; yaw = 0; v = 0;
  /** Sightings completed, and the transitions so far (time, state, note) for tests and the debug overlay. */
  count = 0; readonly log: Array<{ t: number; state: SightingState; note: string }> = [];
  /** What the last flee plan found: 'single' (one straight run to a hidden spot), 'double' (via a gap), 'street' (down the street into the fog), 'free' (any clear direction). */
  lastPlan = ''; lastPlanMs = 0;

  private readonly cfg: SightingConfig;
  private time = 0; private waitT = 0; private travel = 0; private needTravel: number; private needTime: number; private retry = 0; private force = false;
  private lastX = NaN; private lastZ = NaN;
  private street: StreetFrame | null = null; private dir: 1 | -1 = 1; private lat = 0; private s = 0;
  private approachT = 0; private lookT = 0; private watchT = 0; private hiddenT = 0; private fleeT = 0; private replans = 0;
  private way: Pt[] = []; private wi = 0; private replanT = 0; private pvx = 0; private pvz = 0;
  private readonly P = { x: 0, z: 0, yaw: 0 }; private readonly F: Frame = { x: 0, z: 0, tx: 0, tz: 0 };

  constructor(private readonly host: SightingHost, cfg: Partial<SightingConfig> = {}) {
    this.cfg = { ...DEMO, ...cfg }; this.needTravel = this.cfg.firstTravel; this.needTime = this.cfg.firstDelay;
  }

  /** True while she is out there (any state but waiting). */
  get busy(): boolean { return this.state !== 'waiting'; }
  /** Start the cooldown again (the other encounter just ended: they must not come one after the other). */
  rest(): void { this.waitT = 0; this.travel = 0; this.needTravel = this.cfg.cooldownTravel; this.needTime = this.cfg.cooldown; }
  /** Skip the wait: the next attempt to spawn is made on the next update (used by tests and the debug hook). */
  trigger(): void { this.force = true; this.retry = 0; }

  update(dt: number): void {
    if (!this.enabled || dt <= 0) return;
    this.time += dt; const c = this.cfg, P = this.P; this.host.player(P);
    if (!Number.isNaN(this.lastX)) { const d = Math.min(3, Math.hypot(P.x - this.lastX, P.z - this.lastZ)); this.travel += d; const k = Math.min(1, dt * 3); this.pvx += ((P.x - this.lastX) / dt - this.pvx) * k; this.pvz += ((P.z - this.lastZ) / dt - this.pvz) * k; }
    this.lastX = P.x; this.lastZ = P.z;                                                                    // (pvx, pvz: the player's smoothed velocity, to plan for where he will be)
    switch (this.state) {
      case 'waiting': {
        this.waitT += dt; if (!this.force && (this.travel < this.needTravel || this.waitT < this.needTime)) return;
        if (this.host.blocked?.()) return; this.retry -= dt; if (this.retry > 0) return; this.retry = 0.5; this.trySpawn(); return;
      }
      case 'approach': this.approach(dt, c, P); return;
      case 'watch': this.watch(dt, c, P); return;
      case 'flee': this.flee(dt, c, P); return;
    }
  }

  // ------------------------------------------------------------------ waiting -> approach
  private trySpawn(): void {
    const c = this.cfg, st = this.host.street(); if (!st) return;
    const s0 = st.s + st.dir * c.spawnDist; if (s0 < st.sMin + 3 || s0 > st.sMax - 3) return;           // not enough street ahead: wait for a better place
    const side = Math.abs(st.lat) < 1.5 ? 1 : -Math.sign(st.lat);                                         // the far sidewalk (the player is usually on the near one)
    let lat = NaN; for (const k of [1, 1.12, 0.88, 1.25, 0.75]) if (this.laneClear(st, s0, side * c.sidewalk * k)) { lat = side * c.sidewalk * k; break; }
    if (Number.isNaN(lat)) return;                                                                         // poles, mailboxes or trees on the whole lane: wait for a better stretch
    st.at(s0, lat, this.F); const y = this.host.ground(this.F.x, this.F.z);
    if (this.host.visible(this.F.x, y, this.F.z)) return;                                                  // never appear in view
    this.street = st; this.dir = st.dir; this.lat = lat; this.s = s0; this.x = this.F.x; this.z = this.F.z; this.v = c.walkSpeed;
    this.yaw = Math.atan2(-this.dir * this.F.tx, -this.dir * this.F.tz);
    this.approachT = 0; this.lookT = 0; this.force = false;
    this.host.place(this.x, y, this.z, this.yaw); this.host.setAfraid(false); this.host.setGaze(false); this.host.setSpeed(this.v); this.host.show();
    this.go('approach', `spawned ${c.spawnDist} m ahead on the far sidewalk, hidden`);
  }

  /** Nothing solid along the walking lane from s0 to the player, checked every 3 m with a little clearance on both sides. */
  private laneClear(st: StreetFrame, s0: number, lat: number): boolean {
    const a = { x: 0, z: 0, tx: 0, tz: 0 }, b = { x: 0, z: 0, tx: 0, tz: 0 }; const end = st.s, n = Math.max(1, Math.ceil(Math.abs(s0 - end) / 3));
    for (let i = 0; i < n; i++) {
      st.at(s0 + ((end - s0) * i) / n, lat, a); st.at(s0 + ((end - s0) * (i + 1)) / n, lat, b);
      if (!this.walkable(a.x, a.z, b.x, b.z)) return false;
    }
    return true;
  }
  /** The straight segment is free for a person (0.4 m clearance each side). */
  private walkable(ax: number, az: number, bx: number, bz: number): boolean {
    const h = this.host, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * 0.4, nz = (dx / l) * 0.4;
    return h.clear(ax, az, bx, bz) && h.clear(ax + nx, az + nz, bx + nx, bz + nz) && h.clear(ax - nx, az - nz, bx - nx, bz - nz);
  }

  // ------------------------------------------------------------------ approach
  private approach(dt: number, c: SightingConfig, P: { x: number; z: number; yaw: number }): void {
    const st = this.street!; this.approachT += dt;
    this.v = toward(this.v, c.walkSpeed * paceFactor(this.approachT, c.pace), c.accel, c.decel, dt); this.s -= this.dir * this.v * dt;
    st.at(this.s, this.lat, this.F); this.x = this.F.x; this.z = this.F.z; this.yaw = Math.atan2(-this.dir * this.F.tx, -this.dir * this.F.tz);
    const y = this.host.ground(this.x, this.z); this.host.place(this.x, y, this.z, this.yaw); this.host.setSpeed(this.v);
    const dx = this.x - P.x, dz = this.z - P.z, d = Math.hypot(dx, dz), vis = this.host.visible(this.x, y, this.z);
    // "visual recognition": she notices a player who is close and can see her, or who keeps looking at her
    let notice = vis && d < c.noticeDist ? 'player close' : '';
    if (!notice) {
      const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), cosA = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      if (vis && d < c.lookDist && cosA > Math.cos(c.lookCone)) this.lookT += dt; else this.lookT = Math.max(0, this.lookT - 2 * dt);
      if (this.lookT >= c.lookTime) notice = 'player stared at her';
    }
    const ahead = (P.x - this.x) * Math.sin(this.yaw) + (P.z - this.z) * Math.cos(this.yaw);               // how far the player is in front of her (< 0: she has walked past)
    if (!notice && ((ahead < 2 && d < 25) || this.s < st.sMin + 1 || this.s > st.sMax - 1)) notice = 'reached the player / the end of the street';
    if (notice) { this.go('watch', notice); this.watchT = 0; this.host.setAfraid(true); this.host.setGaze(true); return; }
    if (this.approachT > 120 && !vis) this.remove('never met the player');
  }

  // ------------------------------------------------------------------ watch
  private watch(dt: number, c: SightingConfig, P: { x: number; z: number }): void {
    this.watchT += dt; this.v = toward(this.v, 0, c.accel, c.decel, dt);
    const want = Math.atan2(P.x - this.x, P.z - this.z); this.yaw += Math.max(-c.turnRate * dt, Math.min(c.turnRate * dt, wrap(want - this.yaw)));
    this.step(dt); this.host.setSpeed(this.v);
    if (this.watchT >= c.watchTime || Math.hypot(P.x - this.x, P.z - this.z) < 7) { this.planFlee(P); this.go('flee', `ran: plan ${this.lastPlan} in ${this.lastPlanMs.toFixed(1)} ms`); this.host.setGaze(false); this.hiddenT = 0; this.fleeT = 0; this.replans = 0; }
  }

  // ------------------------------------------------------------------ flee
  private flee(dt: number, c: SightingConfig, P: { x: number; z: number }): void {
    this.fleeT += dt; this.replanT -= dt;
    const w = this.way[this.wi];
    if (w) {
      const err = wrap(Math.atan2(w.x - this.x, w.z - this.z) - this.yaw), turn = c.turnRate * dt;
      this.yaw += Math.max(-turn, Math.min(turn, err));
      this.v = toward(this.v, c.runSpeed * Math.max(0, 1 - Math.abs(err) / (100 * Math.PI / 180)), c.accel, c.decel, dt);
      const nx = this.x + Math.sin(this.yaw) * this.v * dt, nz = this.z + Math.cos(this.yaw) * this.v * dt;
      if (this.v > 0.01 && !this.host.clear(this.x, this.z, nx, nz)) { this.v = 0; this.way = []; }            // something in the way (the plan was made with clearance, this is the safety net)
      else { this.x = nx; this.z = nz; if (Math.hypot(w.x - this.x, w.z - this.z) < 0.8) this.wi++; }
    } else {
      this.v = toward(this.v, 0, c.accel, c.decel, dt);                                                      // plan used up
      if (this.replanT <= 0 && this.replans < 10 && this.host.exposed(this.x, this.host.ground(this.x, this.z), this.z)) { this.replans++; this.replanT = 0.5; this.planFlee(P); }
    }
    const y = this.host.ground(this.x, this.z); this.host.place(this.x, y, this.z, this.yaw); this.host.setSpeed(this.v);
    // removed only once the WORLD has hidden her for a moment (a house, wall or tree between, or the fog's reach), and not right at the player's feet
    const seen = this.host.exposed(this.x, y, this.z), d = Math.hypot(this.x - P.x, this.z - P.z);
    this.hiddenT = !seen && d >= c.removeDist ? this.hiddenT + dt : 0;
    if (this.hiddenT >= c.hideTime) this.remove('out of sight');
  }

  /** The player's side: pick where she runs. Prefer a straight run that ends hidden behind a house, then one via a gap, then down the street into the fog. */
  private planFlee(P: { x: number; z: number }): void {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0, h = this.host, x = this.x, z = this.z, dA = Math.hypot(x - P.x, z - P.z);
    const clear3 = (ax: number, az: number, bx: number, bz: number): boolean => this.walkable(ax, az, bx, bz);
    // the player keeps walking while she runs: plan for where he will be in ~3 s as well as where he is
    const q = { x: P.x + Math.max(-6, Math.min(6, this.pvx * 3)), z: P.z + Math.max(-6, Math.min(6, this.pvz * 3)) };
    const hid = (px: number, pz: number): boolean => h.hidden(px, pz) && (q.x === P.x && q.z === P.z ? true : h.hidden(px, pz, q.x, q.z));
    const away = (ax: number, az: number, px: number, pz: number): boolean => Math.hypot(px - P.x, pz - P.z) > Math.hypot(ax - P.x, az - P.z) + 2 && Math.hypot(px - q.x, pz - q.z) > Math.hypot(ax - q.x, az - q.z) + 2;
    const turnCost = (fromYaw: number, ax: number, az: number, bx: number, bz: number): number => Math.abs(wrap(Math.atan2(bx - ax, bz - az) - fromYaw)) / Math.PI;
    let best: Pt[] | null = null, bestScore = Infinity, kind = '';
    const firsts: Array<{ p: Pt; r: number }> = [];
    for (const r of [...RINGS, 40]) for (let k = 0; k < ANGLES; k++) {
      const a = (k / ANGLES) * 2 * Math.PI, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (!away(x, z, px, pz) || !clear3(x, z, px, pz)) continue;
      firsts.push({ p: { x: px, z: pz }, r });
      if (hid(px, pz)) { const sc = r + 4 * turnCost(this.yaw, x, z, px, pz); if (sc < bestScore) { bestScore = sc; best = [{ x: px, z: pz }]; kind = 'single'; } }
    }
    if (!best) for (const g of firsts) {
      for (const r of RINGS) for (let k = 0; k < ANGLES; k++) {
        const a = (k / ANGLES) * 2 * Math.PI, px = g.p.x + Math.sin(a) * r, pz = g.p.z + Math.cos(a) * r;
        if (!hid(px, pz) || !away(g.p.x, g.p.z, px, pz)) continue;
        const sc = g.r + r + 4 * turnCost(this.yaw, x, z, g.p.x, g.p.z); if (sc >= bestScore || !clear3(g.p.x, g.p.z, px, pz)) continue;
        bestScore = sc; best = [g.p, { x: px, z: pz }]; kind = 'double';
      }
    }
    if (!best && this.street) {                                                                              // back along her sidewalk, away from the player, into the fog
      const st = this.street, sEnd = Math.max(st.sMin, Math.min(st.sMax, this.s + this.dir * 90)); st.at(sEnd, this.lat, this.F);
      if (Math.abs(sEnd - this.s) > 12 && clear3(x, z, this.F.x, this.F.z)) { best = [{ x: this.F.x, z: this.F.z }]; kind = 'street'; }
    }
    for (const tight of [false, true]) for (const len of [30, 18, 10, 5]) {                                      // any clear direction that leads away (last resort: shorter runs, less clearance)
      if (best) break;
      for (const a of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, Math.PI]) {
        const base = Math.atan2(x - P.x, z - P.z) + a, px = x + Math.sin(base) * len, pz = z + Math.cos(base) * len;
        if (tight ? h.clear(x, z, px, pz) : clear3(x, z, px, pz)) { best = [{ x: px, z: pz }]; kind = tight ? 'free-tight' : 'free'; break; }
      }
    }
    this.way = best ?? []; this.wi = 0; this.lastPlan = kind || 'none'; this.lastPlanMs = (typeof performance !== 'undefined' ? performance.now() : 0) - t0; void dA;
  }

  // ------------------------------------------------------------------ helpers
  /** Standing in place: keep the character on the ground and turned as `yaw` says. */
  private step(_dt: number): void { this.host.place(this.x, this.host.ground(this.x, this.z), this.z, this.yaw); }
  private remove(note: string): void {
    this.host.setSpeed(0); this.host.hide(); this.count++; this.go('waiting', `removed: ${note}`);
    this.waitT = 0; this.travel = 0; this.needTravel = this.cfg.cooldownTravel; this.needTime = this.cfg.cooldown; this.retry = 0; this.street = null; this.way = [];
  }
  private go(s: SightingState, note: string): void { this.state = s; this.log.push({ t: +this.time.toFixed(2), state: s, note }); }
}
