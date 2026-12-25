/**
 * The first meeting (stage 2b of docs/EXPANSION/PLAN.md, Act III of the owner's plan): in her house, after the player has found some of her
 * things, footsteps cross a room behind a shut door, stop on the other side of it, and the door eases open by itself. She is standing in the
 * doorway's frame, facing the player. She does not move or attack: the player has time to look at her. When the player comes toward her,
 * looks away, or has looked long enough, she steps aside out of the doorway's frame and is not there when the player gets to it. Then the door
 * drifts shut again. It happens once per run (StoryState event `A.encounter`); the hunt is held back while it runs (StoryHost, HuntHost).
 *
 * References (docs/EXPANSION/STAGE2_ENCOUNTER.md): Halloween (1978, the Shape standing still in the open and gone when someone goes to him),
 * Resident Evil 7 (2017, the first-person view as the limit on what you see, figures that move or vanish out of view), P.T. (2014, a door
 * at the end of a hall that opens a little by itself), the owner's rules from the street sightings (SiteEncounter.ts): she is never put
 * where the player can see, and she is taken away only when the world hides her from the player or the player is not looking.
 *
 * A state machine that knows nothing about three.js: the game is reached through `FirstHost` (StoryHost.ts), so the rules run in unit tests.
 */
import type { Collider } from '../physics/Collision2D';
import type { SiteHost } from '../characters/encounter/SiteEncounter';
import { exposedAny, seenBy } from '../characters/encounter/SiteEncounter';
import type { Pt } from '../characters/encounter/Sighting';
import { roomAt, type Plan } from '../world/interiors/plans';

/** Where a house stands: its centre on the ground, the floor's height and the way it faces (LotBuild's `toW`). */
export interface HouseFrame { x: number; z: number; y: number; yaw: number }
/**
 * One place she can be met, behind door `door` in room `herRoom`, seen from `nearRoom`. World metres. Two kinds:
 *   frame  she stands in her room square in the doorway's frame (the player looks through the opening at her);
 *   out    she steps out through the doorway into the near room (a hall) and stands there, at the end of it, facing the player.
 */
export interface Stage {
  kind: 'frame' | 'out'; door: string; herRoom: string; nearRoom: string;
  /** the middle of the doorway */ doorway: Pt;
  /** where she is put, unseen, behind the shut door (her footsteps end here) */ wait: Pt;
  /** where she stands to be seen (for 'frame' the same as `wait`) */ stand: Pt;
  /** her footsteps start here (deeper in her room) */ from: Pt;
  /** where she steps to when she goes, out of the doorway's frame (beside the opening, behind the wall); 'out' goes back through `wait` first */ aside: Pt[];
  /** facing out through the doorway (yaw = atan2(dx, dz)) */ face: number;
}

export interface FirstHost extends Pick<SiteHost, 'player' | 'visible' | 'exposed' | 'hidden' | 'ground' | 'show' | 'hide' | 'place' | 'setSpeed' | 'setGaze'> {
  /** colliders near a point (the array may be reused) */ solids(x: number, z: number, r: number): readonly Collider[];
  /** true when an outer or inner wall (not a door) stands between the two points */ walled(x0: number, z0: number, x1: number, z1: number): boolean;
  door(id: string): { angle: number; locked: boolean } | null;
  /** swing the door slowly by itself (Gameplay.drift) */ drift(id: string, to: number, secs: number): void;
  /** put an unseen door at an angle at once (Gameplay.setDoor) */ setDoor(id: string, angle: number): void;
  /** footsteps on boards along `path` (world, at floor height `y`), one every `every` s, heard through the shut door */ steps(path: readonly Pt[], every: number, y: number, n: number): void;
}

export interface FirstConfig {
  /** pieces of her found before it may happen, and seconds the player must have been inside */ found: number; inside: number;
  /** the player's distance from where she will stand, metres */ minDist: number; maxDist: number;
  steps: number; stepEvery: number;
  /** after the footsteps stop: seconds before the door opens anyway (it opens as soon as the player is looking at it) */ waitMax: number; lookToOpen: number;
  /** how far the door opens (radians; wider when she is to come out through it, so the leaf is clear of her) and how long it takes */ openTo: number; openOut: number; openSecs: number;
  /** she steps aside when the player is this close, or has been looking at her this long, or has looked away this long after seeing her */
  approach: number; watchMax: number; lookAway: number;
  /** if she is not seen at all within this long after the door opens, she goes unseen */ unseenMax: number;
  walk: number; walkUnseen: number;
  /** the door drifts shut this long after she has gone, if the player is not near it */ closeAfter: number;
  /** seconds between tries when no stage fits where the player is, and after a meeting that was spoiled before she was there */ retry: number; spoilCooldown: number;
}
export const FIRST: FirstConfig = {
  found: 3, inside: 25, minDist: 3.4, maxDist: 10.5, steps: 6, stepEvery: 0.74, waitMax: 7, lookToOpen: 0.5, openTo: 1.45, openOut: 1.5, openSecs: 3.2,
  approach: 3.6, watchMax: 12, lookAway: 1.0, unseenMax: 20, walk: 0.75, walkUnseen: 1.3, closeAfter: 2.5, retry: 1, spoilCooldown: 40,
};

export type FirstPhase = 'idle' | 'steps' | 'wait' | 'opening' | 'stare' | 'aside' | 'after' | 'done';
export interface FirstWorld {
  /** is the player inside her house now? */ inside(): boolean;
  /** pieces of her found */ found(): number;
  /** the player is examining something or reading the journal: wait */ busy(): boolean;
  /** her house's stages now (empty while it is not streamed in) */ stages(): readonly Stage[];
  /** may it happen now (the hunt is not out, no street scare is showing her) */ allowed(): boolean;
}

const STAND_IN = 1.3, FROM_IN = 2.4, MARGIN = 0.38, R = 0.3, OUT = 0.6;
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Every inner door of a house, both ways round, as a stage (house plan, the house's frame, its lot key for the door ids `key:d<i>` that LotBuild gives).
 * A stage needs room for her: `STAND_IN` m into her room from the doorway, clear of the door leaf and of the far wall; somewhere beside the opening to step to.
 */
export function stagesOf(plan: Plan, key: number, f: HouseFrame): Stage[] {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), W = (lx: number, lz: number): Pt => ({ x: f.x + lx * c + lz * s, z: f.z - lx * s + lz * c });
  const out: Stage[] = [];
  plan.openings.forEach((o, i) => {
    if (!o.door) return;
    for (const side of [-1, 1] as const) {
      const nx = o.axis === 'z' ? side : 0, nz = o.axis === 'x' ? side : 0, tx = o.axis === 'x' ? 1 : 0, tz = o.axis === 'z' ? 1 : 0;    // n: into her room; t: along the wall
      const her = roomAt(plan, o.x + nx * 0.4, o.z + nz * 0.4), near = roomAt(plan, o.x - nx * 0.4, o.z - nz * 0.4); if (!her || !near || her === near || her.kind === 'hall') continue;   // she comes out of a room, not out of the hall
      const depth = nx > 0 ? her.x1 - o.x : nx < 0 ? o.x - her.x0 : nz > 0 ? her.z1 - o.z : o.z - her.z0;
      const swingsIn = (o.swing ?? 1) === side;                                     // the leaf opens into her room: she stands past its sweep
      const need = swingsIn ? Math.max(STAND_IN, 1.15) : STAND_IN; if (depth < need + MARGIN) continue;
      const inside = (r: typeof her, x: number, z: number): boolean => x > r.x0 + MARGIN && x < r.x1 - MARGIN && z > r.z0 + MARGIN && z < r.z1 - MARGIN;
      const lx = o.x + nx * need, lz = o.z + nz * need;
      // beside the opening: past the jamb on either side, a little further in, inside her room
      const aside: Pt[] = [];
      for (const t of [1, -1]) { const ax = lx + tx * t * (o.w / 2 + 0.62) - nx * 0.15, az = lz + tz * t * (o.w / 2 + 0.62) - nz * 0.15; if (inside(her, ax, az)) aside.push(W(ax, az)); }
      if (!aside.length) continue;
      const fi = Math.min(FROM_IN, depth - MARGIN), from = W(o.x + nx * fi + tx * 0.5, o.z + nz * fi + tz * 0.5), wait = W(lx, lz), door = W(o.x, o.z);
      out.push({ kind: 'frame', door: `${key}:d${i}`, herRoom: her.id, nearRoom: near.id, doorway: door, wait, stand: wait, from, aside, face: Math.atan2(door.x - wait.x, door.z - wait.z) });
      // stepping out into the near room: only where the leaf swings into her room (it would stand in her way in the near room)
      const ox = o.x - nx * OUT, oz = o.z - nz * OUT;
      if (swingsIn && inside(near, ox, oz)) out.push({ kind: 'out', door: `${key}:d${i}`, herRoom: her.id, nearRoom: near.id, doorway: door, wait, stand: W(ox, oz), from, aside, face: Math.atan2(door.x - wait.x, door.z - wait.z) });
    }
  });
  return out;
}

export class FirstEncounter {
  phase: FirstPhase = 'idle';
  stage: Stage | null = null;
  /** where she is and which way she faces (while shown) */ x = 0; z = 0; yaw = 0;
  /** what happened, for the tests and the browser check */ readonly log: string[] = [];
  /** seconds she has been in the player's view (this meeting) */ seen = 0;
  /** set once the meeting has finished (she went, and the door shut or was left) */ onDone: (() => void) | null = null;
  private t = 0; private insideFor = 0; private wait = 0; private looked = 0; private away = 0; private shown = false; private hidT = 0;
  private path: Pt[] = [];
  /** why each place was passed over the last time one was chosen (the browser check prints it) */ readonly why: string[] = [];
  private readonly P = { x: 0, z: 0, yaw: 0 };
  constructor(private readonly host: FirstHost, private readonly world: FirstWorld, readonly cfg: FirstConfig = FIRST) {}

  /** running (from the footsteps until the door has shut again): the hunt and the street scares keep out of its way */
  get busy(): boolean { return this.phase !== 'idle' && this.phase !== 'done'; }
  /** she is in the world (the browser check, the hunt host's saw pose) */ get herShown(): boolean { return this.shown; }

  /** It has already happened in this run (StoryState): never again. */
  finish(): void { this.stop('already happened'); this.phase = 'done'; }
  /** Stop at once (a new game, the menu, the house went). */
  stop(why: string): void {
    if (this.shown) { this.host.hide(); this.shown = false; }
    if (this.busy) this.note(`stopped: ${why}`); this.phase = 'idle'; this.stage = null; this.t = 0; this.wait = 0; this.path = [];
  }
  reset(): void { this.stop('reset'); this.insideFor = 0; this.log.length = 0; this.seen = 0; }

  private note(s: string): void { this.log.push(s); if (this.log.length > 60) this.log.shift(); }
  private go(p: FirstPhase): void { this.phase = p; this.t = 0; this.note(p); }
  private player(): Pt { this.host.player(this.P); return this.P; }

  update(dt: number): void {
    const h = this.host, w = this.world, c = this.cfg; this.t += dt;
    if (this.phase === 'done') return;
    if (this.phase === 'idle') {
      this.insideFor = w.inside() ? this.insideFor + dt : 0; this.wait -= dt;
      if (this.wait > 0 || this.insideFor < c.inside || w.found() < c.found || w.busy() || !w.allowed()) return;
      this.wait = c.retry; const st = this.choose(); if (!st) return;
      this.stage = st; this.prepare(st); h.steps([st.from, st.wait], c.stepEvery, this.floor(st), c.steps); this.go('steps'); this.note(`stage ${st.kind} ${st.door}: ${st.herRoom} seen from ${st.nearRoom}`);
      return;
    }
    const st = this.stage!; const P = this.player(), d = h.door(st.door), y = this.floor(st);
    if (!d) { this.stop('the house went'); return; }
    if (!w.allowed() && !this.shown) { this.spoil('the hunt began'); return; }
    switch (this.phase) {
      case 'steps': {
        if (d.angle > 0.08) { this.spoil('the player opened the door first'); return; }
        if (this.t >= c.steps * c.stepEvery) {
          // she is at the door now: put her there, unseen (the shut door and the walls hide her)
          if (exposedAny(h, st.wait.x, y, st.wait.z)) { this.spoil('her place could be seen'); return; }
          this.x = st.wait.x; this.z = st.wait.z; this.yaw = st.face; h.show(); this.shown = true; h.place(this.x, y, this.z, this.yaw); h.setSpeed(0); h.setGaze(true);
          this.go('wait');
        }
        return;
      }
      case 'wait': {
        if (d.angle > 0.08) { this.note('the player opened the door on her'); this.reveal(st, P); return; }
        this.looked = h.visible(st.doorway.x, y, st.doorway.z) ? this.looked + dt : 0;
        if (this.looked >= c.lookToOpen || this.t >= c.waitMax) { h.drift(st.door, st.kind === 'out' ? c.openOut : c.openTo, c.openSecs); this.go('opening'); if (st.kind === 'out') this.path = [st.stand]; else this.faceToward(st, P); }
        return;
      }
      case 'opening': case 'stare': {
        // 'out': once the door is half open she walks out to her place, the last steps turning to the player; 'frame': she does not move
        if (this.path.length && d.angle > 0.55) { if (this.walk(this.path, c.walk, dt, P)) { this.path = []; h.setSpeed(0); } }
        const sees = seenBy(h, this.x, y, this.z), near = dist(P, this) < c.approach;
        if (sees) { this.seen += dt; this.away = 0; if (this.phase === 'opening') this.go('stare'); } else if (this.seen > 0) this.away += dt;
        if (this.path.length) return;                                                  // still stepping out
        if (near) { this.leave('the player came toward her'); return; }
        if (this.seen >= c.watchMax) { this.leave('looked at long enough'); return; }
        if (this.seen > 0.6 && this.away >= c.lookAway) { this.leave('the player looked away'); return; }
        if (this.seen === 0 && this.t >= c.unseenMax) { this.leave('never seen'); return; }
        return;
      }
      case 'aside': {
        const sees = seenBy(h, this.x, y, this.z);
        this.away = sees ? 0 : this.away + dt;
        if (!exposedAny(h, this.x, y, this.z)) this.hidT += dt; else this.hidT = 0;
        if (this.hidT >= 0.25 || (this.away >= 0.6 && dist(P, this) > 2.2)) { h.hide(); this.shown = false; h.setSpeed(0); this.go('after'); this.note(this.hidT >= 0.25 ? 'gone behind the wall' : 'gone while the player looked away'); return; }
        if (!this.path.length) { h.setSpeed(0); h.setGaze(true); return; }               // there, and still seen: she stands half behind the jamb until the player looks away
        this.walk(this.path, sees ? c.walk : c.walkUnseen, dt, null);
        return;
      }
      case 'after': {
        if (this.t >= c.closeAfter && this.t - dt < c.closeAfter) {
          if (dist(P, st.doorway) > 2.4 && d.angle > 0.08) { h.drift(st.door, 0, 2.4); this.note('the door drifts shut'); }
        }
        if (this.t >= c.closeAfter + 3) { this.phase = 'done'; this.note('done'); this.stage = null; this.onDone?.(); }
        return;
      }
    }
  }

  /** The player opened the door themselves while she waited behind it: there she is, in the frame (an 'out' stage stays where it is too). */
  private reveal(st: Stage, P: Pt): void { this.faceToward(st, P); this.path = []; this.go('opening'); }
  /** facing out through the doorway, turned toward the player, but never more than 35 degrees off square: she faces the opening, not the wall */
  private faceToward(st: Stage, P: Pt): void {
    let off = Math.atan2(P.x - this.x, P.z - this.z) - st.face; while (off > Math.PI) off -= 2 * Math.PI; while (off < -Math.PI) off += 2 * Math.PI;
    this.yaw = st.face + Math.max(-0.61, Math.min(0.61, off)); this.host.place(this.x, this.floor(st), this.z, this.yaw);
  }
  /**
   * Walk along `path` (removing points as she reaches them) at `v` m/s, turning as a person does (about 4 rad/s). With `look`, the last
   * metre turns her to face that point. True when she has arrived.
   */
  private walk(path: Pt[], v: number, dt: number, look: Pt | null): boolean {
    const h = this.host, st = this.stage!, a = path[0]!; const dx = a.x - this.x, dz = a.z - this.z, dd = Math.hypot(dx, dz);
    if (dd < 0.04) { path.shift(); if (!path.length) { if (look) this.yaw = this.turnTo(this.yaw, Math.atan2(look.x - this.x, look.z - this.z), 1, 3); h.place(this.x, this.floor(st), this.z, this.yaw); return true; } return false; }
    const want = path.length === 1 && look && dd < 1 ? Math.atan2(look.x - this.x, look.z - this.z) : Math.atan2(dx, dz), step = Math.min(dd, v * dt);
    this.yaw = this.turnTo(this.yaw, want, dt, 4); this.x += (dx / dd) * step; this.z += (dz / dd) * step; h.setSpeed(v); h.place(this.x, this.floor(st), this.z, this.yaw);
    return false;
  }

  /** She goes before she was there (the player opened the door during the footsteps, or the hunt came): it may be tried again later. */
  private spoil(why: string): void { this.stop(why); this.wait = this.cfg.spoilCooldown; this.insideFor = 0; }
  private leave(why: string): void {
    const st = this.stage!, P = this.player(); this.note(`steps aside: ${why}`);
    let best = st.aside[0]!, bd = -1;                                          // the side the player sees less of from where they are
    for (const a of st.aside) { const v = this.host.walled(P.x, P.z, a.x, a.z) ? 10 + dist(P, a) : dist(P, a); if (v > bd) { bd = v; best = a; } }
    this.path = st.kind === 'out' && dist(this, st.wait) > 0.2 ? [{ ...st.wait }, best] : [best];
    this.away = 0; this.hidT = 0; this.host.setGaze(false); this.go('aside');
  }
  private turnTo(a: number, b: number, dt: number, rate: number): number { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + Math.max(-rate * dt, Math.min(rate * dt, d)); }
  private floor(st: Stage): number { return this.host.ground(st.wait.x, st.wait.z); }

  /**
   * The best stage for where the player is now: her room is not the player's, the place she will be seen at is in the player's sight once the
   * door is open (no wall between), the distance is right, the places she stands are clear of furniture. A 'frame' stage needs the player
   * looking more or less straight through the doorway; an 'out' stage (she comes out into a hall) is best seen from down the hall.
   */
  private choose(): Stage | null {
    const h = this.host, P = this.player(); let best: Stage | null = null, bs = -Infinity; const why = this.why; why.length = 0;
    for (const st of this.world.stages()) {
      const no = (r: string): void => { why.push(`${st.kind} ${st.door}: ${r}`); };
      const d = h.door(st.door); if (!d || d.locked) { no('no door, or locked'); continue; }
      const ds = dist(P, st.stand); if (ds < this.cfg.minDist || ds > this.cfg.maxDist) { no(`${ds.toFixed(1)} m away`); continue; }
      if (h.walled(P.x, P.z, st.stand.x, st.stand.z)) { no('a wall between'); continue; }
      if (st.kind === 'frame' && !this.throughDoorway(st, P)) { no('the doorway is not in sight'); continue; }
      if (dist(P, st.doorway) < 2.0) { no('too close to the door'); continue; }
      if (!this.clear(st.stand) || !this.clear(st.wait) || !this.clear(st.from)) { no('furniture in her way'); continue; }
      if (d.angle > 0.08 && h.visible(st.doorway.x, h.ground(st.doorway.x, st.doorway.z), st.doorway.z)) { no('the door is open and in view'); continue; }
      const ax = st.wait.x - st.doorway.x, az = st.wait.z - st.doorway.z, bx = st.doorway.x - P.x, bz = st.doorway.z - P.z;
      const along = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
      if (st.kind === 'frame' && along < 0.35) { no('at too much of a slant'); continue; }
      // about 6 m is best (her face can be made out, she is not on top of the player); straight through a doorway, or coming out at the end of a hall
      const score = (st.kind === 'frame' ? along * 2 : 1.6) - Math.abs(ds - 6) * 0.4;
      if (score > bs) { bs = score; best = st; }
    }
    return best;
  }
  /** Some of the doorway (its middle or a hand's width either side) is in sight from the player: no wall between. */
  private throughDoorway(st: Stage, P: Pt): boolean {
    const ux = st.wait.z - st.doorway.z, uz = -(st.wait.x - st.doorway.x), ul = Math.hypot(ux, uz) || 1;     // along the wall
    for (const k of [0, 0.22, -0.22]) if (!this.host.walled(P.x, P.z, st.doorway.x + (ux / ul) * k, st.doorway.z + (uz / ul) * k)) return true;
    return false;
  }
  private clear(p: Pt): boolean {
    for (const c of this.host.solids(p.x, p.z, R + 2)) {
      if (c.tag === 'door') continue;
      if (c.kind === 'circle') { if (Math.hypot(p.x - c.x, p.z - c.z) < c.r + R) return false; }
      else { const px = p.x - c.cx, pz = p.z - c.cz, lx = px * c.cos - pz * c.sin, lz = px * c.sin + pz * c.cos; if (Math.abs(lx) < c.hx + R && Math.abs(lz) < c.hz + R) return false; }
    }
    return true;
  }
  /** Shut the door if it stands open (only called once `choose` found it unseen). */
  private prepare(st: Stage): void { const d = this.host.door(st.door); if (d && d.angle > 0.08) { this.host.setDoor(st.door, 0); this.note('door shut out of sight'); } }
}
