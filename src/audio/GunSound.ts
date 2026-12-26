import type { AudioHost } from './AudioEngine';
import { SfxBank } from './SfxBank';
import { mulberry32, type Rng } from './rng';

/**
 * The revolver's sounds (docs/EXPANSION/GUN_PLAN.md, "Sound"; stage G5). All recordings are CC0 from Freesound (tools/assets/sfx.json, the `gun_`
 * banks; credits in assets/manifest.json):
 *  - the shot: a close, dry revolver report (several takes of a .38 and .357, no two the same in a row) and the reverb of where the listener is
 *    (the room's or the street's, AudioEngine.setSpace); indoors a recorded room shot is laid under it for the slap off near walls and the tail;
 *  - after it, the ears (AudioEngine.deafen): muffled and quieter with a ringing near 4 kHz for 6 to 10 s indoors, about half outdoors, so that
 *    her feet and breath are muffled too, just when she comes (the plan's cost of a shot);
 *  - the mechanism, close and quiet: the hammer thumbed back, the hammer falling on a fired case or an empty chamber (the click that says it is
 *    empty), the latch and the cylinder swung out and shut, a round pushed into its chamber, the ejector rod, and the brass cases on the floor.
 * Nothing plays while the bank is still loading (the first shot of a game may be silent on a very slow connection; the banks are fetched when
 * the gun is given).
 */
export const GUN_BANKS = ['gun_shot', 'gun_shot_room', 'gun_hammer', 'gun_dry', 'gun_mech', 'gun_eject', 'gun_casing'];
/** levels (linear, against the player's own footsteps at 1) and how long the ears take to come back (s) */
export const GUN_LEVEL = { shot: 2.2, room: 1.2, wet: 0.55, mech: 0.6, dry: 0.7, casing: 0.5, deafIndoor: 8, deafOutdoor: 4 };

export class GunSound {
  readonly sfx: SfxBank;
  private readonly rng: Rng;
  /** what has played (checks and tests) */
  readonly counts = { shots: 0, clicks: 0, mech: 0, casings: 0, deafened: 0 };
  constructor(private readonly host: AudioHost & { deafen?: (k: number, secs: number, at?: number) => void }, seed = 4417, sfx?: SfxBank) {
    this.rng = mulberry32(seed); this.sfx = sfx ?? new SfxBank(host.ctx, mulberry32(seed + 1)); this.sfx.preload(...GUN_BANKS);
  }
  private get bus(): { dry: AudioNode; wet: AudioNode } { return this.host.buses.ambience; }
  private vary(spread: number): number { return 1 + (this.rng() * 2 - 1) * spread; }

  /** The shot. `indoor` 0 street .. 1 in a room (as the engine's space). */
  shot(indoor: number): void {
    const h = this.host; if (!h.running) return; const t = h.now + 0.005, L = GUN_LEVEL, b = this.bus;
    const v = this.sfx.play('gun_shot', b.dry, t, { gain: L.shot * this.vary(0.08), rate: this.vary(0.03) });
    const wet = h.ctx.createGain(); wet.gain.value = L.wet * (0.6 + 0.6 * indoor); wet.connect(b.wet);
    const w = this.sfx.play('gun_shot', wet, t, { index: v?.index, gain: L.shot, rate: v ? v.src.playbackRate.value : 1 }); if (w) w.src.addEventListener('ended', () => wet.disconnect());
    if (indoor > 0.3) this.sfx.play('gun_shot_room', b.dry, t + 0.002, { gain: L.room * indoor * this.vary(0.1) });
    this.counts.shots++;
    if (h.deafen) { const k = 0.5 + 0.5 * indoor; h.deafen(k, L.deafOutdoor + (L.deafIndoor - L.deafOutdoor) * indoor, t); this.counts.deafened++; }
  }
  /** The hammer fell on a fired case or an empty chamber. */
  dry(): void { if (this.play('gun_dry', GUN_LEVEL.dry)) this.counts.clicks++; }
  /** The hammer thumbed back (with the cylinder's turn). */
  cock(): void { this.play('gun_hammer', GUN_LEVEL.mech); }
  /** The latch and the cylinder swung out; shut; a round pushed home: the cylinder's own clicks. */
  mech(kind: 'open' | 'close' | 'round'): void { if (this.play('gun_mech', GUN_LEVEL.mech * (kind === 'round' ? 0.7 : 1), kind === 'close' ? 0.95 : kind === 'round' ? 1.08 : 1)) this.counts.mech++; }
  /** The ejector rod knocking the cases out. */
  eject(): void { this.play('gun_eject', GUN_LEVEL.mech); }
  /** `n` brass cases landing (`soft`: on carpet or grass, quieter and duller). */
  casings(n: number, soft = false): void {
    const h = this.host; if (!h.running) return;
    for (let i = 0; i < Math.min(n, 6); i++) {
      const at = h.now + 0.32 + i * (0.04 + this.rng() * 0.09);
      const to = soft ? this.lowpass(1800) : this.bus.dry;
      if (this.sfx.play('gun_casing', to, at, { gain: GUN_LEVEL.casing * (soft ? 0.4 : 1) * this.vary(0.25), rate: this.vary(0.08) })) this.counts.casings++;
    }
  }
  private lowpass(hz: number): AudioNode { const f = this.host.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hz; f.connect(this.bus.dry); setTimeout(() => f.disconnect(), 2500); return f; }
  private play(bank: string, gain: number, rate = 1): boolean {
    const h = this.host; if (!h.running) return false;
    return !!this.sfx.play(bank, this.bus.dry, h.now + 0.005, { gain: gain * this.vary(0.1), rate: rate * this.vary(0.04) });
  }
}
