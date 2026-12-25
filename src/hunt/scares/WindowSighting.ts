/**
 * The window sighting (street scares, to-do item 3): a dark window of a house 14 to 34 m away, facing you, has its room lit, and she is standing in it, a dark shape against the light.
 * When you have looked at her for a moment, or come close, she holds still a little longer, steps aside out of the frame, and soon after the light goes off.
 * Why a silhouette: at night a lit room is seen from the dark street through its glass, while the people inside see only their reflection (references in
 * docs/CHARACTER_REALISM/STREET_SCARES.md), and someone standing between you and the lamp is a dark shape. Her rules hold: the window is lit only while you cannot see it,
 * she leaves the frame at a walking step, and what ends the sighting is the light being switched off, never her vanishing.
 * Pure logic: the house's window and its overlay are reached through `WindowHost`.
 */
import type { Scare } from './ScareDirector';

/** A window in the world: its centre, outward normal (unit, horizontal), size in metres, and the height of the floor behind it. */
export interface WindowSite { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; floor: number; id: string }
/** What a window looks like while she is in it: the room's light (0 = off) and where she is across the pane (0 = centred, +-1 = out of the frame). */
export interface WindowOverlay { set(light: number, offset: number, sway: number): void; dispose(): void }
export interface WindowHost {
  player(out: { x: number; z: number; yaw: number }): void;
  /** the windows near the player */
  windows(): readonly WindowSite[];
  /** would the player see this window now (in view, in the fog's reach, nothing tall in between)? */
  sees(w: WindowSite): boolean;
  /** is the whole pane in the open from where the player stands (no trunk, pole or wall across it), whichever way they look? Optional. */
  clear?(w: WindowSite): boolean;
  show(w: WindowSite, side: 1 | -1): WindowOverlay;
}

export const WINDOW = {
  near: 12, far: 26, facing: Math.cos((60 * Math.PI) / 180),
  /** looked at for this long (inside `cone`), or the player within `close` while it is in view: she has been noticed */ look: 1.0, cone: Math.cos((12 * Math.PI) / 180), close: 12,
  /** she holds still this long after being noticed, then steps aside at `step` m/s */ hold: 1.6, step: 0.7,
  /** the room stays lit and empty this long, then the light goes off over `off` s (a household LED goes off almost at once; the short fade keeps it from reading as a cut) */ empty: [1.4, 2.8] as const, off: 0.15,
  /** never noticed in this long and out of view: the light goes off unseen */ patience: 60,
  /** standing sway: about 0.6 Hz (the median frequency of quiet standing); its size is a few millimetres at her head, too small to see from the street */ swayHz: 0.62, swayM: 0.004,
} as const;
export type WindowState = 'off' | 'standing' | 'aside' | 'empty' | 'dark';

export class WindowSighting implements Scare {
  state: WindowState = 'off'; site: WindowSite | null = null;
  readonly log: Array<{ t: number; state: WindowState; note: string }> = [];
  private ov: WindowOverlay | null = null; private time = 0; private t = 0; private lookT = 0; private offset = 0; private side: 1 | -1 = 1; private emptyFor = 2; private light = 0;
  private readonly P = { x: 0, z: 0, yaw: 0 };
  constructor(private readonly host: WindowHost, private readonly rnd: () => number = Math.random) {}
  get busy(): boolean { return this.state !== 'off'; }

  start(): boolean {
    if (this.busy) return false; const P = this.P; this.host.player(P);
    let best: WindowSite | null = null, score = Infinity;
    for (const w of this.host.windows()) {
      const dx = P.x - w.x, dz = P.z - w.z, d = Math.hypot(dx, dz); if (d < WINDOW.near || d > WINDOW.far) continue;
      if ((dx * w.nx + dz * w.nz) / d < WINDOW.facing) continue;                                  // the window looks out toward the player
      if (this.host.sees(w)) continue;                                                            // lit only while nobody is looking at it
      if (this.host.clear && !this.host.clear(w)) continue;                                       // and only a window you would see her in, not one behind a trunk
      const s = Math.abs(d - 17) + 3 * (w.y - w.floor > 2.4 ? 1 : 0) + 2 * Math.max(0, w.y - 2) + 6 * this.rnd(); if (s < score) { score = s; best = w; }   // near enough to make her out, ground floor first
    }
    if (!best) return false;
    this.site = best; this.side = this.rnd() < 0.5 ? 1 : -1; this.ov = this.host.show(best, this.side); this.light = 1; this.offset = 0; this.t = 0; this.lookT = 0;
    this.emptyFor = WINDOW.empty[0] + (WINDOW.empty[1] - WINDOW.empty[0]) * this.rnd(); this.ov.set(1, 0, 0);
    this.go('standing', `window ${Math.hypot(P.x - best.x, P.z - best.z).toFixed(0)} m away, ${(best.y - best.floor).toFixed(1)} m above its floor`); return true;
  }

  update(dt: number): void {
    if (!this.busy || !this.site || dt <= 0) return;
    this.time += dt; this.t += dt; const w = this.site, P = this.P; this.host.player(P);
    const seen = this.host.sees(w), dx = w.x - P.x, dz = w.z - P.z, d = Math.hypot(dx, dz);
    if (this.state === 'standing') {
      const cosA = d > 0.01 ? (dx * -Math.sin(P.yaw) + dz * -Math.cos(P.yaw)) / d : 1;
      this.lookT = seen && cosA > WINDOW.cone ? this.lookT + dt : Math.max(0, this.lookT - dt);
      if (this.lookT >= WINDOW.look || (seen && d < WINDOW.close)) { this.go('standing', 'noticed'); this.state = 'aside'; this.t = -WINDOW.hold; }   // (the hold first: t counts up to 0)
      else if (!seen && this.t > WINDOW.patience) { this.light = 0; this.go('dark', 'never seen: the light goes off unseen'); }
    } else if (this.state === 'aside' && this.t >= 0) {
      this.offset = Math.min(1, this.offset + (WINDOW.step * dt) / (w.w * 0.5 + 0.3));              // from the middle of the pane to out of the frame, at a slow step
      if (this.offset >= 1) { this.go('empty', 'stepped out of the frame'); this.t = 0; }
    } else if (this.state === 'empty' && this.t >= this.emptyFor) { this.go('dark', 'the light goes off'); this.t = 0; }
    else if (this.state === 'dark') { this.light = Math.max(0, this.light - dt / WINDOW.off); if (this.light <= 0) { this.end('dark'); return; } }
    const sway = WINDOW.swayM * Math.sin(2 * Math.PI * WINDOW.swayHz * this.time);
    this.ov?.set(this.light, this.side * this.offset, this.state === 'standing' || (this.state === 'aside' && this.t < 0) ? sway : 0);
  }
  stop(): void { if (this.busy) this.end('stopped'); }

  private end(note: string): void { this.ov?.dispose(); this.ov = null; this.site = null; this.go('off', note); }
  private go(s: WindowState, note: string): void { this.state = s; this.log.push({ t: +this.time.toFixed(2), state: s, note }); }
}
