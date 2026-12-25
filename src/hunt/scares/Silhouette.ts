/**
 * The far silhouette (street scares, plan of 2026-12-25): she stands still in the middle of the road at the edge of the fog, far down the street you are walking, saw hanging,
 * looking at you. When you look at her for a moment or come closer, she backs away into the fog; if you run at her, she turns and runs.
 * Same rules as the Stage 1 sightings (Sighting.ts): placed only where you cannot see her (beyond the fog's reach), never removed in view, no fade, no jump: she is gone only
 * once the world (the fog, a house, a tree) hides her. Pure logic; the game is reached through the same `SightingHost` as the walk-up sighting.
 */
import type { Frame, SightingHost, StreetFrame } from '../../characters/encounter/Sighting';

export interface SilhouetteConfig {
  /** how far down the street she is placed (beyond the fog's reach of 58 m, so she cannot be seen to appear) */ spawnDist: number;
  /** she starts to leave when looked at for `lookTime` s within `lookCone`, or when the player is closer than `nearDist` */ lookTime: number; lookCone: number; nearDist: number;
  /** if the player keeps coming and is closer than this, she turns and runs */ runDist: number;
  backSpeed: number; runSpeed: number; accel: number; turnRate: number;
  /** seconds the world must hide her before she is removed */ hideTime: number;
  /** give up when she has stood this long unseen (the player went another way) */ patience: number;
}
export const SILHOUETTE: SilhouetteConfig = {
  spawnDist: 62, lookTime: 1.2, lookCone: (8 * Math.PI) / 180, nearDist: 38, runDist: 26, backSpeed: 0.9, runSpeed: 3.6, accel: 2.4, turnRate: (200 * Math.PI) / 180, hideTime: 0.6, patience: 75,
};
export type SilhouetteState = 'off' | 'stand' | 'back' | 'run';
const wrap = (a: number): number => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Silhouette {
  state: SilhouetteState = 'off';
  x = 0; z = 0; yaw = 0; v = 0;
  /** how much of the time she was in the player's view (the e2e check) */ seenFor = 0;
  readonly log: Array<{ t: number; state: SilhouetteState; note: string }> = [];
  private readonly cfg: SilhouetteConfig; private time = 0; private t = 0; private lookT = 0; private hiddenT = 0; private s = 0; private dir: 1 | -1 = 1; private st: StreetFrame | null = null;
  private readonly P = { x: 0, z: 0, yaw: 0 }; private readonly F: Frame = { x: 0, z: 0, tx: 0, tz: 0 };
  constructor(private readonly host: SightingHost, cfg: Partial<SilhouetteConfig> = {}) { this.cfg = { ...SILHOUETTE, ...cfg }; }

  get busy(): boolean { return this.state !== 'off'; }

  /** Place her now if the street allows it: enough straight street ahead, a clear road behind her to back into, and out of the player's sight. */
  start(): boolean {
    if (this.busy) return false;
    const c = this.cfg, h = this.host, st = h.street(); if (!st) return false; h.player(this.P);
    const s0 = st.s + st.dir * c.spawnDist; if (s0 < st.sMin + 4 || s0 > st.sMax - 4) return false;
    const back = Math.max(st.sMin + 1, Math.min(st.sMax - 1, s0 + st.dir * 30));
    st.at(s0, 0, this.F); const x = this.F.x, z = this.F.z, tx = this.F.tx, tz = this.F.tz; const B = { x: 0, z: 0, tx: 0, tz: 0 }; st.at(back, 0, B);
    if (!h.clear(x, z, B.x, B.z)) return false;                                                     // a car in the road behind her: elsewhere
    const y = h.ground(x, z); if (h.visible(x, y, z) || h.visible(x, y + 1.5, z)) return false;     // never seen to appear
    this.st = st; this.s = s0; this.dir = st.dir; this.x = x; this.z = z; this.yaw = Math.atan2(-st.dir * tx, -st.dir * tz); this.v = 0;
    this.t = 0; this.lookT = 0; this.hiddenT = 0; this.seenFor = 0;
    h.place(x, y, z, this.yaw); h.setSpeed(0); h.setAfraid(false); h.setGaze(true); h.show(); this.go('stand', `${c.spawnDist} m down the street, beyond the fog`);
    return true;
  }
  /** Safety net (the hunt is starting regardless): take her away now. */
  stop(): void { if (!this.busy) return; this.host.setBackwards?.(false); this.host.setSpeed(0); this.host.hide(); this.go('off', 'stopped'); }

  update(dt: number): void {
    if (!this.busy || dt <= 0) return;
    this.time += dt; this.t += dt; const c = this.cfg, h = this.host, P = this.P; h.player(P);
    const y = h.ground(this.x, this.z), vis = h.visible(this.x, y + 1.2, this.z), d = Math.hypot(this.x - P.x, this.z - P.z);
    if (vis) this.seenFor += dt;
    if (this.state === 'stand') {
      const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), cosA = d > 0.01 ? ((this.x - P.x) * fx + (this.z - P.z) * fz) / d : 1;
      if (vis && cosA > Math.cos(c.lookCone)) this.lookT += dt; else this.lookT = Math.max(0, this.lookT - dt);
      if (this.lookT >= c.lookTime || (vis && d < c.nearDist)) { this.go('back', this.lookT >= c.lookTime ? 'looked at' : 'player came closer'); h.setGaze(true); }
      else if (!vis && this.seenFor === 0 && this.t > c.patience) { this.remove('never seen'); return; }
    }
    if (this.state === 'back' && d < c.runDist) { this.go('run', 'player kept coming'); h.setGaze(false); }
    if (this.state === 'back' || this.state === 'run') {
      const top = this.state === 'run' ? c.runSpeed : c.backSpeed; this.v = Math.min(top, this.v + c.accel * dt);
      const wantYaw = this.state === 'run' ? Math.atan2(this.dir * this.F.tx, this.dir * this.F.tz) : this.yaw;   // backing: still facing the player; running: turned away
      this.yaw += Math.max(-c.turnRate * dt, Math.min(c.turnRate * dt, wrap(wantYaw - this.yaw)));
      const ns = this.s + this.dir * this.v * dt;
      if (ns < this.st!.sMin + 0.5 || ns > this.st!.sMax - 0.5) this.v = 0;                         // the end of the street: she stops there (the fog has her by then)
      else { this.st!.at(ns, 0, this.F); if (h.clear(this.x, this.z, this.F.x, this.F.z)) { this.s = ns; this.x = this.F.x; this.z = this.F.z; } else this.v = 0; }
      if (this.state === 'back') this.yaw += Math.max(-c.turnRate * dt, Math.min(c.turnRate * dt, wrap(Math.atan2(P.x - this.x, P.z - this.z) - this.yaw)));
      h.place(this.x, h.ground(this.x, this.z), this.z, this.yaw); h.setBackwards?.(this.state === 'back'); h.setSpeed(this.v);
    }
    const seen = h.exposed(this.x, h.ground(this.x, this.z), this.z);
    this.hiddenT = !seen ? this.hiddenT + dt : 0;
    if (this.state !== 'stand' && this.hiddenT >= c.hideTime) this.remove('the fog took her');
    else if (this.state === 'stand' && this.hiddenT >= c.hideTime && this.t > 20 && this.seenFor > 0 && d > 60) this.remove('the player walked away');
  }

  private remove(note: string): void { this.host.setBackwards?.(false); this.host.setSpeed(0); this.host.setGaze(false); this.host.hide(); this.go('off', `removed: ${note}`); }
  private go(s: SilhouetteState, note: string): void { this.state = s; this.log.push({ t: +this.time.toFixed(2), state: s, note }); }
}
