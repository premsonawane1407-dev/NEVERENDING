/**
 * Stage 1 "site" encounters of the Huntress (owner spec, assets from user/horror character/the Huntress/1.txt, "STAGE 1 ENCOUNTER LIBRARY"): she is already standing somewhere in the street
 * when the player turns to look, and goes away the way a person does. Opt-in with `?sighting` (it shares the director in SightingHost.ts with the walk-up sighting).
 *
 *   peek     (B. wall peek)       she stands against the side of a house, garage or wall with only her face and one shoulder past the corner; holds, then steps back out of sight.
 *   hide     (C. object hiding)   she stands partly behind a tree; when the player gets close she runs round it and away.
 *   doorway  (D. dark appearance) she stands at the front of a house, a still silhouette; when the player comes near she walks away along the facade and round the corner.
 *   (A. building crossing, E. road crossing: the walk-up sighting. F. window sighting needs window positions the city does not expose yet.)
 *
 * Like Sighting.ts this is a state machine that knows nothing about three.js: the game is reached through `SiteHost`, so the rules run in unit tests against a real CollisionWorld.
 * The owner's rules it follows: she is never placed in view (the site must be out of the player's view or behind something when she appears), she is removed only when the
 * world (a house, a tree, the fog) hides her from the player, never faded or teleported in view, and encounters are infrequent (a long cooldown in time and distance).
 */
import type { BoxCollider, Collider } from '../../physics/Collision2D';
import type { Pt, SightingHost } from './Sighting';

export type SiteKind = 'peek' | 'hide' | 'doorway';
export interface SiteHost extends Pick<SightingHost, 'player' | 'visible' | 'exposed' | 'hidden' | 'clear' | 'ground' | 'show' | 'hide' | 'place' | 'setSpeed' | 'setAfraid' | 'setGaze'> {
  /** The solids near a point (the collision world's query; the array may be reused, do not keep it). */
  solids(x: number, z: number, r: number): readonly Collider[];
  /** Another encounter is running: do not start one. */
  blocked?(): boolean;
  /** 0..1, how well a person standing at (x, z) is lit (street lamps at night); when given, only sites lit at 0.3 or more are used, so that she can be seen at all. */
  lit?(x: number, z: number): number;
}
export interface Site { kind: SiteKind; x: number; z: number; yaw: number; /** what she is next to / behind */ note: string }

export interface SiteConfig {
  /** Where a site may be, from the player, metres. */
  minDist: number; maxDist: number;
  /** She reacts when the player is closer than this and can see her, per kind. */
  reactDist: Record<SiteKind, number>;
  /** ... or when looked at for `lookTime` seconds within `lookDist` and `lookCone` radians. How long she holds still after noticing before she goes, per kind. */
  lookDist: number; lookTime: number; lookCone: number; hold: Record<SiteKind, number>;
  walkSpeed: number; runSpeed: number; accel: number; decel: number; turnRate: number;
  /** Seconds the world must hide her, and how far from the player she must be, before she is removed. */
  hideTime: number; removeDist: number;
  /** Before the first one: metres walked and seconds. Between them: the cooldown in time and distance. */
  firstTravel: number; firstDelay: number; cooldown: number; cooldownTravel: number;
}
export const SITE_DEMO: SiteConfig = {
  minDist: 14, maxDist: 36, reactDist: { peek: 11, hide: 9, doorway: 8 }, lookDist: 34, lookTime: 1.6, lookCone: (10 * Math.PI) / 180, hold: { peek: 1.0, hide: 0.35, doorway: 1.9 },
  walkSpeed: 1.05, runSpeed: 3.8, accel: 2.6, decel: 3.2, turnRate: (230 * Math.PI) / 180, hideTime: 0.6, removeDist: 8,
  firstTravel: 8, firstDelay: 5, cooldown: 40, cooldownTravel: 50,
};

const TALL_BOX = new Set(['house', 'garage', 'wall']);
const wrap = (a: number): number => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const toward = (v: number, target: number, up: number, down: number, dt: number): number => (target > v ? Math.min(target, v + up * dt) : Math.max(target, v - down * dt));
function mulberry(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const boxWorld = (b: BoxCollider, lx: number, lz: number): Pt => ({ x: b.cx + lx * b.cos + lz * b.sin, z: b.cz - lx * b.sin + lz * b.cos });

/** How much of a person standing at (x, z) the observer at (ox, oz) can see: of 5 points across her 0.5 m width, how many are not behind a tall solid (0 = hidden, 5 = fully in the open). */
export function exposure(host: Pick<SiteHost, 'hidden'>, x: number, z: number, ox: number, oz: number): number {
  const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz) || 1, px = -dz / d, pz = dx / d; let n = 0;
  for (let i = -2; i <= 2; i++) if (!host.hidden(x + px * i * 0.125, z + pz * i * 0.125, ox, oz)) n++;
  return n;
}
/** Can the player see any part of a person standing at (x, z)? Five points across her width, each in view and with a clear line (her centre may be behind a corner or a trunk while a shoulder is not). */
export function seenBy(host: Pick<SiteHost, 'visible' | 'player'>, x: number, y: number, z: number): boolean {
  const P = { x: 0, z: 0, yaw: 0 }; host.player(P); const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1, px = -dz / d, pz = dx / d;
  for (let i = -2; i <= 2; i++) if (host.visible(x + px * i * 0.125, y, z + pz * i * 0.125)) return true;
  return false;
}
/** Could the world show any part of her (five points across her width) to someone standing where the player is, whichever way he looks? Removal waits until this is false. */
export function exposedAny(host: Pick<SiteHost, 'exposed' | 'player'>, x: number, y: number, z: number): boolean {
  const P = { x: 0, z: 0, yaw: 0 }; host.player(P); const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1, px = -dz / d, pz = dx / d;
  for (let i = -2; i <= 2; i++) if (host.exposed(x + px * i * 0.125, y, z + pz * i * 0.125)) return true;
  return false;
}
/** Nothing solid within `r` of (x, z) except the colliders in `except`. */
function free(host: Pick<SiteHost, 'solids'>, x: number, z: number, r: number, except: readonly Collider[]): boolean {
  for (const c of host.solids(x, z, r + 3)) {
    if (except.includes(c)) continue;
    if (c.kind === 'circle') { if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false; }
    else { const px = x - c.cx, pz = z - c.cz, lx = px * c.cos - pz * c.sin, lz = px * c.sin + pz * c.cos; if (Math.abs(lx) < c.hx + r && Math.abs(lz) < c.hz + r) return false; }
  }
  return true;
}

/** Wall peeks: the corner of a house, garage or wall, with her flush against the side that is hidden from the player and a sliver of her past the edge. */
export function peekSites(host: SiteHost, P: Pt, cfg: SiteConfig, out: Site[]): void {
  for (const c of host.solids(P.x, P.z, cfg.maxDist + 6)) {
    if (c.kind !== 'box' || !TALL_BOX.has(c.tag) || Math.min(c.hx, c.hz) < 1.5) continue;
    const dir = (a: number, b: number): Pt => ({ x: a * c.cos + b * c.sin, z: -a * c.sin + b * c.cos });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const corner = boxWorld(c, sx * c.hx, sz * c.hz), d = Math.hypot(corner.x - P.x, corner.z - P.z); if (d < cfg.minDist || d > cfg.maxDist) continue;
      for (const [nx, nz, tx, tz, len] of [[sx, 0, 0, -sz, 2 * c.hz], [0, sz, -sx, 0, 2 * c.hx]] as const) {          // the two faces that meet at this corner: outward normal, the direction along the face away from the corner, its length
        const n = dir(nx, nz), t = dir(tx, tz), pn = (P.x - corner.x) * n.x + (P.z - corner.z) * n.z; if (pn > -0.3) continue;   // the player is on this face's outer side: she would be in the open
        // where the sight line from the player through the corner crosses the line 0.36 m off this face: that is the edge of what he can see, so she stands just short of it, a sliver showing
        const lam = 1 - 0.36 / pn, gx = P.x + lam * (corner.x - P.x), gz = P.z + lam * (corner.z - P.z), dg = (gx - corner.x) * t.x + (gz - corner.z) * t.z;
        for (const off of [-0.3, -0.15, 0, 0.15, 0.3]) {
          const dt = dg + off; if (dt < 0 || dt > len - 0.5) continue; const s = boxWorld(c, sx * c.hx + nx * 0.36 + tx * dt, sz * c.hz + nz * 0.36 + tz * dt), e = exposure(host, s.x, s.z, P.x, P.z);
          if (e < 1 || e > 2 || !free(host, s.x, s.z, 0.34, [c])) continue;
          out.push({ kind: 'peek', x: s.x, z: s.z, yaw: Math.atan2(P.x - s.x, P.z - s.z), note: `${c.tag} corner, ${e}/5 of her showing` }); break;
        }
      }
    }
  }
}
/** Object hiding: a tree between her and the player, her body half out from behind it. */
export function hideSites(host: SiteHost, P: Pt, cfg: SiteConfig, out: Site[]): void {
  for (const c of host.solids(P.x, P.z, cfg.maxDist + 6)) {
    if (c.kind !== 'circle' || c.tag !== 'tree' || c.r < 0.15 || c.r > 1.3) continue; const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < cfg.minDist || d > cfg.maxDist) continue;
    const away = Math.atan2(c.x - P.x, c.z - P.z), R = c.r + 0.34;
    for (const th of [0.3, 0.45, 0.6, 0.8, 1.0]) for (const sg of [-1, 1]) {
      const a = away + sg * th, x = c.x + Math.sin(a) * R, z = c.z + Math.cos(a) * R, e = exposure(host, x, z, P.x, P.z);
      if (e < 1 || e > 3 || !free(host, x, z, 0.34, [c])) continue;
      out.push({ kind: 'hide', x, z, yaw: Math.atan2(P.x - x, P.z - z), note: `behind a tree, ${e}/5 of her showing` }); break;
    }
  }
}
/** A dark doorway: the front (+z) of a house, a metre and a half out from the facade. Only if the player cannot see the spot now. */
export function doorwaySites(host: SiteHost, P: Pt, cfg: SiteConfig, out: Site[]): void {
  for (const c of host.solids(P.x, P.z, cfg.maxDist + 8)) {
    if (c.kind !== 'box' || c.tag !== 'house') continue; const s = boxWorld(c, 0, c.hz + 1.0), d = Math.hypot(s.x - P.x, s.z - P.z); if (d < cfg.minDist || d > cfg.maxDist) continue;
    if (!free(host, s.x, s.z, 0.4, [c, ...host.solids(s.x, s.z, 3).filter((o) => o.tag === 'porch')])) continue;
    out.push({ kind: 'doorway', x: s.x, z: s.z, yaw: Math.atan2(c.sin, c.cos), note: 'house front' });
  }
}

export type SiteState = 'waiting' | 'shown' | 'retreat';

export class SiteEncounter {
  enabled = true; state: SiteState = 'waiting';
  /** Only these kinds may be placed (null = all). */
  restrict: SiteKind[] | null = null;
  x = 0; z = 0; yaw = 0; v = 0;
  /** Encounters completed, the kind running or last run, and the transitions so far (time, state, note) for tests and the debug overlay. */
  count = 0; kind: SiteKind | null = null; readonly log: Array<{ t: number; state: SiteState; note: string }> = [];
  private readonly cfg: SiteConfig; private readonly rnd: () => number;
  private time = 0; private waitT = 0; private travel = 0; private needTravel: number; private needTime: number; private retry = 0; private force: SiteKind | true | false = false;
  private lastX = NaN; private lastZ = NaN; private shownT = 0; private lookT = 0; private holdT = 0; private noticed = false; private hiddenT = 0; private retreatT = 0; private replanT = 0; private seenT = 0;
  private recent: Pt[] = []; private way: Pt[] = []; private wi = 0; private readonly P = { x: 0, z: 0, yaw: 0 };

  constructor(private readonly host: SiteHost, cfg: Partial<SiteConfig> = {}, seed = 1) { this.cfg = { ...SITE_DEMO, ...cfg }; this.rnd = mulberry(seed * 7919 + 3); this.needTravel = this.cfg.firstTravel; this.needTime = this.cfg.firstDelay; }

  /** Skip the wait (tests, debug hook): try to place one now, of the given kind if one is named. */
  trigger(kind?: SiteKind): void { this.force = kind ?? true; this.retry = 0; }
  /** Start the cooldown again (the other encounter just ended: they must not come one after the other). */
  rest(): void { this.waitT = 0; this.travel = 0; this.needTravel = this.cfg.cooldownTravel; this.needTime = this.cfg.cooldown; }
  get busy(): boolean { return this.state !== 'waiting'; }
  /** End it now (the hunt is starting regardless: a safety net for the street scares, which hold her return while one runs). */
  abort(): void { if (this.busy) this.remove('stopped'); this.force = false; }

  update(dt: number): void {
    if (!this.enabled || dt <= 0) return;
    this.time += dt; const c = this.cfg, P = this.P; this.host.player(P);
    if (!Number.isNaN(this.lastX)) this.travel += Math.min(3, Math.hypot(P.x - this.lastX, P.z - this.lastZ));
    this.lastX = P.x; this.lastZ = P.z;
    if (this.state === 'waiting') {
      this.waitT += dt; if (!this.force && (this.travel < this.needTravel || this.waitT < this.needTime)) return;
      if (this.host.blocked?.()) return; this.retry -= dt; if (this.retry > 0) return; this.retry = 0.6; this.trySpawn(); return;
    }
    if (this.state === 'shown') this.shown(dt, c, P); else this.retreat(dt, c, P);
  }

  // ------------------------------------------------------------------ waiting -> shown
  private trySpawn(): void {
    const P = this.P, want = this.force === true || this.force === false ? null : this.force, list: Site[] = [], h = this.host, c = this.cfg;
    const may = (k: SiteKind): boolean => (want ? want === k : !this.restrict || this.restrict.includes(k));
    if (may('peek')) peekSites(h, P, c, list);
    if (may('hide')) hideSites(h, P, c, list);
    if (may('doorway')) doorwaySites(h, P, c, list);
    // out of the player's view right now (a site in front of him is not used: she would be seen to appear)
    const ok = list.filter((s) => !seenBy(h, s.x, h.ground(s.x, s.z) + 0.2, s.z) && !seenBy(h, s.x, h.ground(s.x, s.z) + 1.5, s.z));
    if (!ok.length) return;
    // variety: not a spot she used lately (within 8 m of the last four), and, when there is a choice, not the same kind twice running
    const okLit = h.lit ? ok.filter((q) => h.lit!(q.x, q.z) >= 0.3) : ok; if (!okLit.length) return;     // in the dark she is only seen where a light reaches: no lit site, no sighting
    const fresh = okLit.filter((q) => !this.recent.some((r) => Math.hypot(q.x - r.x, q.z - r.z) < 8)), pool1 = fresh.length ? fresh : okLit, other = want ? [] : pool1.filter((q) => q.kind !== this.kind), pool = other.length ? other : pool1;
    const s = pool[Math.floor(this.rnd() * pool.length)]!; this.recent.push({ x: s.x, z: s.z }); if (this.recent.length > 4) this.recent.shift();
    this.kind = s.kind; this.x = s.x; this.z = s.z; this.yaw = s.yaw; this.v = 0; this.force = false;
    this.shownT = 0; this.lookT = 0; this.holdT = 0; this.noticed = false; this.hiddenT = 0; this.seenT = 0; this.way = [];
    h.place(this.x, h.ground(this.x, this.z), this.z, this.yaw); h.setAfraid(false); h.setGaze(false); h.setSpeed(0); h.show();
    this.go('shown', `${s.kind}: ${s.note}, ${Math.hypot(s.x - P.x, s.z - P.z).toFixed(0)} m away, out of view`);
  }

  // ------------------------------------------------------------------ shown
  private shown(dt: number, c: SiteConfig, P: { x: number; z: number; yaw: number }): void {
    const h = this.host, k = this.kind!, y = h.ground(this.x, this.z); this.shownT += dt;
    const dx = this.x - P.x, dz = this.z - P.z, d = Math.hypot(dx, dz), vis = seenBy(h, this.x, y + 0.4, this.z) || seenBy(h, this.x, y + 1.5, this.z);
    if (vis) this.seenT += dt;
    if (!this.noticed) {
      let why = vis && d < c.reactDist[k] ? 'player close' : '';
      if (!why) { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), cosA = d > 0.01 ? (dx * fx + dz * fz) / d : 1; if (vis && d < c.lookDist && cosA > Math.cos(c.lookCone)) this.lookT += dt; else this.lookT = Math.max(0, this.lookT - 2 * dt); if (this.lookT >= c.lookTime) why = 'player stared at her'; }
      if (why) { this.noticed = true; this.holdT = 0; h.setGaze(true); h.setAfraid(true); this.log.push({ t: +this.time.toFixed(2), state: 'shown', note: `noticed: ${why}` }); }
    } else {
      this.holdT += dt;                                                                              // she holds still, looking at him, for a moment
      this.yaw += Math.max(-c.turnRate * dt, Math.min(c.turnRate * dt, wrap(Math.atan2(P.x - this.x, P.z - this.z) - this.yaw))); h.place(this.x, y, this.z, this.yaw);
      if (this.holdT >= c.hold[k]) { this.planRetreat(P); h.setGaze(false); this.retreatT = 0; this.go('retreat', `left: ${this.way.length ? this.way.length + ' leg(s)' : 'no way out, stays'}`); return; }
    }
    // never noticed and nobody can see her any more (he walked on, or the fog took her): she was never there
    if (!exposedAny(h, this.x, y, this.z) && d > 45 || this.shownT > 150 && !vis) this.remove('unseen and left behind');
  }

  // ------------------------------------------------------------------ retreat
  private retreat(dt: number, c: SiteConfig, P: { x: number; z: number }): void {
    const h = this.host, k = this.kind!, w = this.way[this.wi]; this.retreatT += dt;
    if (w) {
      const err = wrap(Math.atan2(w.x - this.x, w.z - this.z) - this.yaw), turn = c.turnRate * dt; this.yaw += Math.max(-turn, Math.min(turn, err));
      const top = /* a step back, a brisk walk, a run */ k === 'hide' ? c.runSpeed : k === 'doorway' ? c.walkSpeed * 1.5 : c.walkSpeed * 1.25;
      this.v = toward(this.v, top * Math.max(0, 1 - Math.abs(err) / (100 * Math.PI / 180)), c.accel, c.decel, dt);
      const nx = this.x + Math.sin(this.yaw) * this.v * dt, nz = this.z + Math.cos(this.yaw) * this.v * dt;
      if (this.v > 0.01 && !h.clear(this.x, this.z, nx, nz)) { this.v = 0; this.way = []; } else { this.x = nx; this.z = nz; if (Math.hypot(w.x - this.x, w.z - this.z) < 0.6) this.wi++; }
    } else {                                                                                         // the plan is used up (or none was found) and she can still be seen: plan again, now and then
      this.v = toward(this.v, 0, c.accel, c.decel, dt); this.replanT -= dt;
      if (this.replanT <= 0 && this.retreatT > 1.0 && exposedAny(h, this.x, h.ground(this.x, this.z), this.z)) { this.replanT = 0.8; this.planRetreat(P); }
    }
    const y = h.ground(this.x, this.z); h.place(this.x, y, this.z, this.yaw); h.setSpeed(this.v);
    const seen = exposedAny(h, this.x, y, this.z), d = Math.hypot(this.x - P.x, this.z - P.z);
    this.hiddenT = !seen ? this.hiddenT + dt : 0;
    if (this.hiddenT >= c.hideTime && (d >= c.removeDist || this.hiddenT >= 5)) this.remove('out of sight');   // (only ever because the world hides her: no timeout while any of her can be seen)
  }

  /** Where she goes: the nearest spot a person can walk to that the player cannot see (a house, a tree or a wall in between), straight or round a corner; else straight away into the fog. */
  private planRetreat(P: { x: number; z: number }): void {
    const h = this.host, x = this.x, z = this.z, away = Math.atan2(x - P.x, z - P.z), dP = Math.hypot(x - P.x, z - P.z); let best: Pt[] = [], bestCost = Infinity, side = 0.2;
    // she stands a hand's breadth from a wall or a trunk, so the clearance either side of her path is small, and none at all in the second pass
    const walk = (ax: number, az: number, bx: number, bz: number): boolean => { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * side, nz = (dx / l) * side; return h.clear(ax, az, bx, bz) && (side === 0 || (h.clear(ax + nx, az + nz, bx + nx, bz + nz) && h.clear(ax - nx, az - nz, bx - nx, bz - nz))); };
    const N = 24;
    const search = (): void => {
      const firsts: Array<{ p: Pt; r: number }> = [];
      for (const r of [3, 5, 7, 10, 14, 19]) for (let i = 0; i < N; i++) {                              // one straight leg to a hidden spot
        const a = (i / N) * 2 * Math.PI, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; if (Math.hypot(px - P.x, pz - P.z) < dP - 0.5 || !walk(x, z, px, pz)) continue;
        if (r <= 7 && i % 2 === 0) firsts.push({ p: { x: px, z: pz }, r });
        if (Math.hypot(px - P.x, pz - P.z) >= dP + 1.5 && h.hidden(px, pz)) { const cost = r + 3 * Math.abs(wrap(a - away)) / Math.PI; if (cost < bestCost) { bestCost = cost; best = [{ x: px, z: pz }]; } }
      }
      if (!best.length) for (const g of firsts) for (const r2 of [3, 5, 7, 10, 14]) for (let i = 0; i < 16; i++) {   // two legs: along a facade, then round the corner
        const a = (i / 16) * 2 * Math.PI, px = g.p.x + Math.sin(a) * r2, pz = g.p.z + Math.cos(a) * r2, cost = g.r + r2 + 3 * Math.abs(wrap(a - away)) / Math.PI;
        if (cost >= bestCost || Math.hypot(px - P.x, pz - P.z) < dP + 1.5 || !h.hidden(px, pz) || !walk(g.p.x, g.p.z, px, pz)) continue; bestCost = cost; best = [g.p, { x: px, z: pz }];
      }
      if (!best.length) for (const len of [24, 14, 8]) { for (const da of [0, 0.5, -0.5, 1, -1]) { const px = x + Math.sin(away + da) * len, pz = z + Math.cos(away + da) * len; if (walk(x, z, px, pz)) { best = [{ x: px, z: pz }]; break; } } if (best.length) break; }   // else straight away into the fog
      if (!best.length) for (const len of [14, 8, 4]) { for (let i = 1; i <= 8; i++) for (const sg of [1, -1]) { const da = (i / 8) * Math.PI * sg, px = x + Math.sin(away + da) * len, pz = z + Math.cos(away + da) * len; if (walk(x, z, px, pz)) { best = [{ x: px, z: pz }]; break; } } if (best.length) break; }   // cornered: any way out, even a sideways one
    };
    search(); if (!best.length) { side = 0; search(); }
    this.way = best; this.wi = 0;
  }

  private remove(note: string): void {
    this.host.setSpeed(0); this.host.hide(); this.count++; this.go('waiting', `removed: ${note}`);
    this.waitT = 0; this.travel = 0; this.needTravel = this.cfg.cooldownTravel; this.needTime = this.cfg.cooldown; this.retry = 0; this.way = [];
  }
  private go(s: SiteState, note: string): void { this.state = s; this.log.push({ t: +this.time.toFixed(2), state: s, note }); }
}
