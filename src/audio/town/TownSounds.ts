/**
 * The town's own sounds between her hunts (the sound brief of 2026-12-26, parts 6 and 7, and the owner's four ideas): a house that settles round you
 * indoors, something moving inside a house you walk past, a breath behind a window, footsteps behind you that stop when you stop, and now and then a
 * silence in which everything falls away until one far sound breaks it. Design and references: docs/EXPANSION/STAGE5_SOUND.md, "The town".
 *
 * Rules, as the brief asks ("rare and unpredictable ... build anticipation through long periods of relative silence"), and as horror games pace them
 * (Amnesia and Silent Hill 2 keep their unexplained sounds rare and never twice alike; RE7's house creaks round you constantly but quietly):
 *  - only while she is not hunting, no street scare is playing and the first meeting is not on (`calm`); one at a time, at least `gapAny` s apart;
 *  - each kind has its own rarity and cool-down; a house is heard from inside at most once in a while, a window breathes once in a while;
 *  - the follower stops when you stop (one more step, then nothing) and when you turn to look; the breath at a window stops when you look at it.
 * `TownDirector` is the pure decision (testable); `TownSounds` plays what it decides from the recorded banks.
 */
import type { AudioEngine } from '../AudioEngine';
import type { SfxBank } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';
import { mainBank, type StepSurface } from '../body/Footsteps';

export type TownKind = 'settle' | 'house' | 'window' | 'follow' | 'silence';
export interface NearHouse { id: string; x: number; y: number; z: number; d: number }
export interface NearWindow { id: string; x: number; y: number; z: number; nx: number; nz: number; d: number }
export interface TownSituation { indoor: number; calm: boolean; walking: boolean; house: NearHouse | null; window: NearWindow | null }

export const TOWN = {
  /** between any two (s) */ gapAny: 28,
  /** indoors: a creak, a tick, a pipe, every this many s */ settle: [9, 26] as const,
  /** outside, near a walk-in house (m): chance a second that something is heard in it, and the wait before the same house again (s) */ house: { near: [3.5, 16] as const, perSecond: 1 / 55, cool: 240 },
  /** passing a window closer than `near` m: chance of a breath behind it, the wait before the next (s) */ window: { near: 2.6, chance: 0.3, cool: 210 },
  /** footsteps behind: not before this much play (s), then this often (s), after walking this long without stopping (s) */ follow: { after: 150, every: [300, 540] as const, walking: 12, distance: 8, lag: 0.24, longest: 25 },
  /** the silence: not before (s), then this often (s); held this long (s) before the far sound breaks it */ silence: { after: 240, every: [360, 720] as const, hold: [5, 8] as const },
};

const between = (r: Rng, [a, b]: readonly [number, number]): number => a + (b - a) * r();

export class TownDirector {
  /** seconds of calm play */ t = 0;
  private sinceAny = 30; private settleIn = 12; private walkFor = 0;
  private followAt = TOWN.follow.after; private silenceAt = TOWN.silence.after; private windowAt = 30;
  private readonly houseAt = new Map<string, number>(); private lastWindow = '';
  busy = false;
  /** for checks: start this kind at the next calm frame where it can play */
  forced: TownKind | null = null;
  constructor(private readonly rng: Rng) {}
  /** What to start now, if anything. The caller sets `busy` while it plays and clears it when done. */
  update(dt: number, s: TownSituation): TownKind | null {
    this.walkFor = s.walking ? this.walkFor + dt : 0;
    if (!s.calm) { this.sinceAny = Math.min(this.sinceAny, 10); return null; }
    this.t += dt; this.sinceAny += dt; this.settleIn -= dt;
    if (this.busy || (this.sinceAny < TOWN.gapAny && !this.forced)) return null;
    const go = (k: TownKind): TownKind => { this.sinceAny = 0; this.forced = null; return k; };
    if (this.forced) { const f = this.forced; if (f === 'silence' || f === 'follow' || (f === 'settle' && s.indoor > 0.8) || (f === 'house' && s.house) || (f === 'window' && s.window)) return go(f); }
    if (this.t >= this.silenceAt) { this.silenceAt = this.t + between(this.rng, TOWN.silence.every); return go('silence'); }
    if (s.indoor > 0.8) { if (this.settleIn <= 0) { this.settleIn = between(this.rng, TOWN.settle); return go('settle'); } return null; }
    if (s.indoor > 0.2) return null;
    if (this.t >= this.followAt && this.walkFor >= TOWN.follow.walking) { this.followAt = this.t + between(this.rng, TOWN.follow.every); return go('follow'); }
    const w = s.window; if (w && w.d < TOWN.window.near && w.id !== this.lastWindow && this.t >= this.windowAt) {
      this.lastWindow = w.id; if (this.rng() < TOWN.window.chance) { this.windowAt = this.t + TOWN.window.cool; return go('window'); }
    }
    const h = s.house; if (h && h.d >= TOWN.house.near[0] && h.d <= TOWN.house.near[1] && this.t - (this.houseAt.get(h.id) ?? -1e9) > TOWN.house.cool && this.rng() < TOWN.house.perSecond * dt) { this.houseAt.set(h.id, this.t); return go('house'); }
    return null;
  }
}

/** the banks it plays (tools/assets/sfx.json) */
export const TOWN_BANKS = ['creak', 'knock_wood', 'pipe', 'chair', 'drag', 'scratch', 'knock_door', 'breath_window', 'far_bang', 'step_wood', 'land', 'dog_far'];

export interface TownView { x: number; y: number; z: number; /** where the camera looks, on the ground (unit) */ fx: number; fz: number; speed: number; surface: StepSurface }

export class TownSounds {
  readonly director: TownDirector; private readonly rng: Rng;
  /** the steps behind you, while they follow (checks) */
  follow: { left: number; ended: boolean; extra: number; lastX: number; lastZ: number; steps: number } | null = null;
  private window: { voices: Array<{ src: AudioBufferSourceNode; gain: GainNode }>; at: NearWindow; left: number; next: number } | null = null;
  private silence: { t: number; hold: number; broke: boolean } | null = null;
  private busyFor = 0;
  /** what has played (checks): each kind's count */ readonly counts: Record<TownKind, number> = { settle: 0, house: 0, window: 0, follow: 0, silence: 0 };
  /** keep the far noises quiet (MenuDirector.quietDistant) */ quietDistant: ((s: number) => void) | null = null;

  constructor(private readonly engine: AudioEngine, private readonly sfx: SfxBank, seed = 31337) { this.rng = mulberry32(seed); this.director = new TownDirector(mulberry32(seed + 1)); sfx.preload(...TOWN_BANKS); }

  /** a source at (x, y, z) through a low-pass at `lp` Hz (a wall: about 700; a window: about 1600; open air: none), on the ambience bus with `wet` of reverb */
  private at(x: number, y: number, z: number, lp: number, wet: number, ref = 1.6): AudioNode {
    const ctx = this.engine.ctx, bus = this.engine.buses.ambience, p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; p.connect(bus.dry); const w = ctx.createGain(); w.gain.value = wet; p.connect(w); w.connect(bus.wet);
    if (lp >= 20000) return p; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.6; f.connect(p); return f;
  }
  private one(bank: string, to: AudioNode, delay: number, gain: number, rate = 1, length?: number): number { const v = this.sfx.play(bank, to, this.engine.now + 0.02 + delay, { gain, rate, ...(length ? { length } : {}) }); return v ? v.end - this.engine.now : 0; }

  /** The player's own foot landed (the follower answers it). */
  playerStep(view: TownView): void {
    const f = this.follow; if (!f || f.ended) return; f.steps++;
    const d = TOWN.follow.distance, x = view.x - view.fx * d, z = view.z - view.fz * d; f.lastX = x; f.lastZ = z;
    this.one(mainBank(view.surface, 'walk'), this.at(x, view.y + 0.05, z, 5000, 0.35), TOWN.follow.lag * (0.9 + this.rng() * 0.2), 0.5, 0.92 + this.rng() * 0.05);
  }

  /** Once a frame. `calm`: nothing else is on (she is not hunting, no scare, no meeting). */
  frame(dt: number, view: TownView, s: TownSituation): void {
    if (!this.engine.running) return;
    this.busyFor = Math.max(0, this.busyFor - dt);
    this.runFollow(dt, view); this.runWindow(dt, view); this.runSilence(dt, view, s.calm);
    this.director.busy = this.busyFor > 0 || !!this.follow || !!this.window || !!this.silence;
    const k = this.director.update(dt, s); if (!k) return; this.counts[k]++;
    const r = this.rng;
    if (k === 'settle') {                                                                       // the house round you: a board, a tick of the frame, a pipe, something settling
      const a = r() * Math.PI * 2, d = 2.5 + r() * 3, x = view.x + Math.sin(a) * d, z = view.z + Math.cos(a) * d, high = r() < 0.4;
      const bank = r() < 0.5 ? 'creak' : r() < 0.6 ? 'knock_wood' : 'pipe', g = bank === 'pipe' ? 0.5 : bank === 'knock_wood' ? 0.7 : 1.0;
      this.busyFor = this.one(bank, this.at(x, view.y + (high ? 2.3 : 0.2), z, bank === 'pipe' ? 900 : 4000, 0.5), 0, g, 0.85 + r() * 0.3, 2.5);
    } else if (k === 'house' && s.house) {                                                     // something inside the house you pass, through its walls
      const h = s.house, ox = h.x + (r() - 0.5) * 4, oz = h.z + (r() - 0.5) * 4, wall = this.at(ox, h.y + 0.6, oz, 750, 0.15, 3), pick = r();
      if (pick < 0.35) { const n = 4 + Math.floor(r() * 4); let t = 0; for (let i = 0; i < n; i++) { this.one('step_wood', this.at(ox + i * 0.55, h.y + 0.1, oz, 700, 0.15, 3), t, 0.9, 0.9); t += 0.55 + r() * 0.12; } this.busyFor = t + 1; }
      else if (pick < 0.55) this.busyFor = this.one('chair', wall, 0, 0.9, 0.9 + r() * 0.15, 2.5);
      else if (pick < 0.7) this.busyFor = this.one('drag', wall, 0, 0.8, 0.9, 3.5);
      else if (pick < 0.82) this.busyFor = this.one('creak', wall, 0, 0.9, 0.8, 2.5);
      else if (pick < 0.92) this.busyFor = this.one('land', this.at(ox, h.y + 0.3, oz, 400, 0.15, 3), 0, 0.9, 0.75);
      else if (r() < 0.5) this.busyFor = this.one('scratch', wall, 0, 0.8, 1, 3);
      else { for (let i = 0; i < 3; i++) this.one('knock_door', wall, i * (0.27 + r() * 0.06), 0.8, 0.95 + r() * 0.1); this.busyFor = 2; }   // three knocks, from inside
    } else if (k === 'window' && s.window) {
      this.window = { voices: [], at: s.window, left: 3 + Math.floor(r() * 3), next: 0 };
    } else if (k === 'follow') {
      this.follow = { left: TOWN.follow.longest, ended: false, extra: -1, lastX: view.x - view.fx * TOWN.follow.distance, lastZ: view.z - view.fz * TOWN.follow.distance, steps: 0 };
    } else if (k === 'silence') {
      this.silence = { t: 0, hold: 2.5 + TOWN.silence.hold[0] + (TOWN.silence.hold[1] - TOWN.silence.hold[0]) * r(), broke: false };
      this.engine.setStreetDuck(0.04, 1.2); this.engine.setBusDuck('music', 0.08, 1.2); this.quietDistant?.(this.silence.hold + 6);
    }
  }

  private runFollow(dt: number, v: TownView): void {
    const f = this.follow; if (!f) return; f.left -= dt;
    // you turned to look back: nothing there, and no more steps
    const bx = f.lastX - v.x, bz = f.lastZ - v.z, bd = Math.hypot(bx, bz) || 1, looking = (bx * v.fx + bz * v.fz) / bd > 0.55;
    if (looking || f.left <= 0) { this.follow = null; this.busyFor = 2; return; }
    if (!f.ended && f.steps >= 2 && v.speed < 0.3) { f.ended = true; f.extra = 0.45 + this.rng() * 0.2; }          // you stopped: one more step...
    if (f.ended) { f.extra -= dt; if (f.extra <= 0 && f.extra > -dt * 1.5) this.one(mainBank(v.surface, 'walk'), this.at(f.lastX, v.y + 0.05, f.lastZ, 5000, 0.35), 0, 0.42, 0.9); if (f.extra < -2) { this.follow = null; this.busyFor = 3; } }   // ...then nothing
  }
  private runWindow(dt: number, v: TownView): void {
    const w = this.window; if (!w) return; const a = w.at, dx = a.x - v.x, dz = a.z - v.z, d = Math.hypot(dx, dz) || 1;
    if ((dx * v.fx + dz * v.fz) / d > 0.85 || d > 7) {                                          // you looked at the window (or walked away): it stops at once
      const t = this.engine.now; for (const x of w.voices) { x.gain.gain.cancelScheduledValues(t); x.gain.gain.setTargetAtTime(0, t, 0.03); } this.window = null; this.busyFor = 3; return;
    }
    w.next -= dt; if (w.next > 0) return; if (w.left-- <= 0) { this.window = null; this.busyFor = 2; return; }
    const voice = this.sfx.play('breath_window', this.at(a.x - a.nx * 0.7, a.y - 0.2, a.z - a.nz * 0.7, 2200, 0.1, 1.2), this.engine.now + 0.02, { gain: 1.4, rate: 0.92 + this.rng() * 0.06, length: 2.4 });
    if (voice) { w.voices.push(voice); w.next = (voice.end - this.engine.now) + 0.4 + this.rng() * 0.8; } else w.next = 1;
  }
  private runSilence(dt: number, v: TownView, calm: boolean): void {
    const s = this.silence; if (!s) return; s.t += dt;
    if (!calm || s.t > s.hold + 6) { this.engine.setStreetDuck(1, 2.5); this.engine.setBusDuck('music', 1, 2.5); this.silence = null; this.busyFor = 4; return; }
    if (!s.broke && s.t >= s.hold) {                                                            // then one far sound breaks it, somewhere behind you
      s.broke = true; const a = Math.atan2(-v.fx, -v.fz) + (this.rng() - 0.5) * 2, d = 25 + this.rng() * 18, x = v.x + Math.sin(a) * d, z = v.z + Math.cos(a) * d;
      this.one(this.rng() < 0.75 ? 'far_bang' : 'dog_far', this.at(x, v.y + 1.5, z, 2400, 0.9, 6), 0, 1.0, 0.9 + this.rng() * 0.15, 4);
      this.engine.setStreetDuck(1, 3); this.engine.setBusDuck('music', 1, 4);
    }
  }
}
