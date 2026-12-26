/**
 * The weeping woman (docs/EXPANSION/PLAN.md, "Her three faces"; the owner, 2026-12-26: "Add them to the plan"). Between her hunts, once the
 * player has met her, she may be found standing on the sidewalk under a street lamp with her face in her hands, weeping (the crying model).
 * She does not come at the player and does not watch them. What sets her off is what would startle a person lost in grief: someone coming
 * close, a torch shone in her face from near, a loud noise by her. Each fills a meter that drains again when it stops; when it is full the
 * weeping stops, and a moment later the hunt starts right there, the saw in her hands, a few metres from the one who disturbed her
 * (`onStartle`; Hunt.rise). Left alone she is gone after a while, and only ever while nothing shows her to the player.
 *
 * References: Left 4 Dead (Valve; the Witch, a weeping woman startled by closeness, light and noise who then attacks whoever disturbed her,
 * heard before she is seen; made so that players choose to keep away), Silent Hill (the crying heard in the fog), Fatal Frame (a ghost met
 * as she was when she died). Her sound is the sound work's: `onChange` says when she weeps, falls silent and rises.
 */
import type { Frame, SightingHost, StreetFrame } from '../../characters/encounter/Sighting';
import type { Collider } from '../../physics/Collision2D';
import type { Scare } from './ScareDirector';

export const WEEPING = {
  /** where she is put: metres along the street (ahead, sometimes behind), off the middle onto a sidewalk */ ahead: [20, 34] as const, sidewalk: 4.6,
  /** what fills her meter (per second): someone within `near` m (more the closer), a torch on her within `lit` m, a loud sound within `heard` m */
  near: 7, nearRate: 0.55, lit: 13, litRate: 0.45, heard: 9,
  /** how fast it drains when nothing disturbs her; from the moment it is full to the hunt: the weeping stops, she lowers her hands */ drain: 0.18, hush: 1.4,
  /** how long she stays if nobody comes (s), and how long out of sight before she is taken away */ stay: [55, 80] as const, hidden: 1.2,
  /** she is gone at once, out of sight, once the player is this far off (m) */ far: 48,
};

export interface WeepingHost extends SightingHost {
  /** the torch is lit and turned on her (within its beam), at this distance */ torchOn(x: number, y: number, z: number): boolean;
  /** solids near (x, z): she stands where a person can */ solids(x: number, z: number, r: number): Collider[];
  /** the loudest sound made near (x, z) in the last frame (0..1) */ loudNear(x: number, z: number, r: number): number;
}

type State = 'off' | 'weeping' | 'hush';

export class Weeping implements Scare {
  state: State = 'off';
  x = 0; z = 0; yaw = 0;
  /** 0..1: how disturbed she is */ meter = 0;
  readonly log: Array<{ t: number; state: State; note: string }> = [];
  /** for sound and the rest */ onChange?: (what: 'weep' | 'hush' | 'startle' | 'gone') => void;
  /** the hunt starts here, facing the player (the host wires it to Hunt.rise) */ onStartle?: (x: number, z: number) => void;
  private time = 0; private t = 0; private stay = 0; private hiddenT = 0;
  private readonly P = { x: 0, z: 0, yaw: 0 }; private readonly F: Frame = { x: 0, z: 0, tx: 0, tz: 0 }; private readonly O: Frame = { x: 0, z: 0, tx: 0, tz: 0 };
  constructor(private readonly host: WeepingHost, private readonly rnd: () => number = Math.random) {}

  get busy(): boolean { return this.state !== 'off'; }

  start(): boolean {
    if (this.busy) return false; const h = this.host, c = WEEPING, st: StreetFrame | null = h.street(); if (!st) return false; h.player(this.P);
    for (let i = 0; i < 12; i++) {
      const way = i % 3 === 2 ? -st.dir : st.dir, s0 = st.s + way * (c.ahead[0] + this.rnd() * (c.ahead[1] - c.ahead[0]));   // mostly ahead, sometimes behind the player if (s0 < st.sMin + 3 || s0 > st.sMax - 3) continue;
      const side = this.rnd() < 0.5 ? -1 : 1; st.at(s0, side * c.sidewalk, this.F); const x = this.F.x, z = this.F.z, y = h.ground(x, z);
      if (h.solids(x, z, 0.6).length) continue;                                                       // a hedge, a post, a parked car: elsewhere
      if (h.visible(x, y, z) || h.visible(x, y + 1.5, z)) continue;                                   // never seen to appear
      // turned half away from the street, toward the houses on her side: someone who stopped to weep, not someone waiting for the player
      st.at(s0, side * (c.sidewalk + 1), this.O); this.x = x; this.z = z; this.yaw = Math.atan2(this.O.x - x, this.O.z - z) + (this.rnd() - 0.5) * 0.8;
      this.t = 0; this.meter = 0; this.hiddenT = 0; this.stay = c.stay[0] + this.rnd() * (c.stay[1] - c.stay[0]);
      h.place(x, y, z, this.yaw); h.setSpeed(0); h.setGaze(false); h.show(); this.go('weeping', `${Math.abs(s0 - st.s).toFixed(0)} m down the street`); this.onChange?.('weep');
      return true;
    }
    return false;
  }
  stop(): void { if (!this.busy) return; this.host.hide(); this.go('off', 'stopped'); }

  update(dt: number): void {
    if (!this.busy || dt <= 0) return;
    const c = WEEPING, h = this.host, P = this.P; this.time += dt; this.t += dt; h.player(P);
    const y = h.ground(this.x, this.z), d = Math.hypot(this.x - P.x, this.z - P.z), shown = h.exposed(this.x, y + 1.2, this.z);
    if (this.state === 'weeping') {
      let rate = 0;
      if (d < c.near && !h.hidden(this.x, this.z)) rate += c.nearRate * (1 + 2 * (1 - d / c.near));                 // footsteps right by her
      if (d < c.lit && h.torchOn(this.x, y + 1.4, this.z)) rate += c.litRate * (1 - (0.5 * d) / c.lit);            // a light in her face
      if (h.loudNear(this.x, this.z, c.heard) > 0.5) rate += 3;                                                    // a bang, a slam, a crash by her
      this.meter = Math.max(0, Math.min(1, this.meter + (rate > 0 ? rate : -c.drain) * dt));
      if (this.meter >= 1) { this.t = 0; this.go('hush', `disturbed at ${d.toFixed(1)} m`); this.onChange?.('hush'); return; }
      this.hiddenT = shown ? 0 : this.hiddenT + dt;
      if ((this.t > this.stay || d > c.far) && this.hiddenT > c.hidden) { h.hide(); this.go('off', this.t > this.stay ? 'left alone' : 'player went far'); this.onChange?.('gone'); }
      return;
    }
    // hush: the sobbing stops, the hands come down; then she rises at them with the saw
    if (this.t >= c.hush) { h.hide(); this.go('off', 'startled'); this.onChange?.('startle'); this.onStartle?.(this.x, this.z); }
  }

  private go(s: State, note: string): void { this.state = s; this.log.push({ t: Math.round(this.time * 100) / 100, state: s, note }); }
}
