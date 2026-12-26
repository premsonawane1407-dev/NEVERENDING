/**
 * The torch's own sounds, from recordings (tools/assets/sfx.json: `torch_click`, a torch's tail switch, two recordings; `torch_handle`, a metal
 * torch knocked in the hand, film Foley). Plans for the loose contact are in fx/TorchFault.ts.
 *
 *   - the switch: the tail button clicks as it goes down and, a moment later, more softly as the thumb lets it come back up (a clicky tail switch
 *     changes state on the press; the release is the spring returning the button). Off and on sound the same, as a real switch does;
 *   - the contact breaking inside the torch while it flickers: a tiny tick, the first few milliseconds of a click and far quieter (the spring
 *     against the battery, inside the barrel);
 *   - the slap: the palm hitting the barrel, twice, the batteries knocking inside;
 *   - seated again by the switch: two quick clicks, off and on.
 * No hum: a torch makes no sound while it shines (an incandescent bulb or an LED on a battery is silent at arm's length), and the brief itself asks
 * that the torch never sound "artificially electronic". The sounds come from where the torch is (a panner at the light: the right hand in first
 * person, her hand from behind the shoulder), close and almost dry.
 */
import type { AudioHost } from '../AudioEngine';
import type { SfxBank } from '../SfxBank';
import type { TorchSoundEvent } from '../../fx/TorchFault';
import { mulberry32, type Rng } from '../rng';

export const TORCH_BANKS = ['torch_click', 'torch_handle', 'cloth'];
/** levels (linear) of each part against the feet: the switch is small but at the ear */
export const TORCH_LEVEL = { click: 1.3, release: 0.7, tick: 0.35, tap: 1.2 };

export class TorchSound {
  readonly counts = { clicks: 0, ticks: 0, taps: 0 };
  private readonly rng: Rng; private readonly p: PannerNode; private readonly out: GainNode;
  constructor(private readonly host: AudioHost, private readonly sfx: SfxBank, seed = 5531) {
    const ctx = host.ctx, bus = host.buses.ambience; this.rng = mulberry32(seed);
    this.p = ctx.createPanner(); this.p.panningModel = 'equalpower'; this.p.distanceModel = 'inverse'; this.p.refDistance = 0.6; this.p.rolloffFactor = 1;
    this.out = ctx.createGain(); this.p.connect(this.out); this.out.connect(bus.dry); const wet = ctx.createGain(); wet.gain.value = 0.06; this.out.connect(wet); wet.connect(bus.wet);
    sfx.preload(...TORCH_BANKS);
  }
  /** where the torch is now (world, m) */
  at(x: number, y: number, z: number): void { const t = this.host.now, p = this.p; p.positionX.setTargetAtTime(x, t, 0.01); p.positionY.setTargetAtTime(y, t, 0.01); p.positionZ.setTargetAtTime(z, t, 0.01); }
  private click(at: number, k: number): void { if (this.sfx.play('torch_click', this.p, at, { gain: k * 10 ** (((this.rng() * 2 - 1) * 1.5) / 20), rate: 0.95 + this.rng() * 0.1 })) this.counts.clicks++; }
  /** the switch pressed: the light goes on or off */
  press(): void { if (!this.host.running) return; const t = this.host.now + 0.005; this.click(t, TORCH_LEVEL.click); this.click(t + 0.1 + this.rng() * 0.09, TORCH_LEVEL.release); }
  /** the switch clicked off and on again to seat the contact */
  reseat(): void { if (!this.host.running) return; const t = this.host.now + 0.005; this.click(t, TORCH_LEVEL.click); this.click(t + 0.2 + this.rng() * 0.08, TORCH_LEVEL.click * 0.9); }
  /** the loose contact and the slap (fx/TorchFault events) */
  fault(e: TorchSoundEvent): void {
    if (!this.host.running) return; const t = this.host.now + 0.005, r = this.rng;
    if (e.kind === 'tick') { if (this.sfx.play('torch_click', this.p, t, { gain: TORCH_LEVEL.tick * (0.6 + 0.4 * e.k), rate: 1.15 + r() * 0.25, length: 0.018 })) this.counts.ticks++; }
    else if (e.kind === 'tap') {
      const a = this.sfx.play('torch_handle', this.p, t, { gain: TORCH_LEVEL.tap, rate: 0.85 + r() * 0.1 });
      this.sfx.play('torch_handle', this.p, t + 0.09 + r() * 0.06, { gain: TORCH_LEVEL.tap * 0.7, rate: 0.88 + r() * 0.1 });
      this.sfx.play('cloth', this.p, t - 0.002, { gain: 0.25, rate: 1.05 });           // the arm's quick movement
      if (a) this.counts.taps++;
    }
  }
}
