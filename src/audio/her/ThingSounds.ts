/**
 * The sounds of the things stage 4 lets you use against her (plan stage 4c and 4d), from recordings: something thrown (the swish as it leaves your
 * hand, and where it lands, by what it is: the picture frame's glass breaks, the kettle and the enamel pot clatter and ring as metal does, the
 * alarm clock's bell jangles on the knock, the wooden candlestick knocks and rolls), and a door you blocked with furniture (the drag of the piece
 * into place, then her shoulder into the door: the door slams against the piece and the piece scrapes a hand's breadth across the boards, and
 * at the last the frame cracks and the piece goes skidding), and a window (4e): the sash dragged up in its old frame, a body over the sill.
 *
 * What lands is placed where it lands, through the walls when a wall is between you (the same 750 Hz low-pass as the town's sounds inside a
 * house). A thrown thing is heard by her too (that is what it is for: gameplay/SoundEvents.ts), and by you, which is how you know it worked.
 * References: Splinter Cell and The Last of Us (a thrown bottle's break is loud and bright, so it reads over the bed); Farnell, "Designing
 * Sound" (2010), ch. 31 on impacts: the material decides the ring (metal rings long, glass breaks into a shower of bright pieces, wood is short).
 */
import type { AudioHost } from '../AudioEngine';
import type { SfxBank } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';

/** which banks each thrown thing makes where it lands (bank, dB, delay s) */
export const LANDS: Record<string, Array<[string, number, number]>> = {
  standing_picture_frame_01: [['land_wood', -6, 0], ['land_glass', 0, 0.01]],
  vintage_electric_kettle: [['land_metal', 0, 0], ['land_metal', -8, 0.22]],
  pot_enamel_01: [['land_pot', 0, 0], ['land_metal', -9, 0.3]],
  alarm_clock_01: [['land_metal', -4, 0], ['land_bell', -3, 0.02]],
  wooden_candlestick: [['land_wood', 0, 0], ['land_wood', -9, 0.25]],
};
export const THING_BANKS = ['drawer_open', 'drawer_close', 'throw_whoosh', 'land_glass', 'land_metal', 'land_pot', 'land_wood', 'land_bell', 'door_shove', 'door_give', 'drag', 'chair', 'window_sash', 'cloth', 'land'];
export type WindowSound = 'open' | 'out' | 'in';
export type BlockSound = 'block' | 'clear' | 'shove' | 'gave';

export class ThingSounds {
  readonly counts = { thrown: 0, landed: 0, blocks: 0, windows: 0, drawers: 0 };
  private readonly out: GainNode; private readonly rng: Rng;
  constructor(private readonly host: AudioHost, private readonly sfx: SfxBank, seed = 2207) {
    const ctx = host.ctx, bus = host.buses.ambience; this.rng = mulberry32(seed);
    this.out = ctx.createGain(); this.out.connect(bus.dry); const wet = ctx.createGain(); wet.gain.value = 0.3; this.out.connect(wet); wet.connect(bus.wet);
    sfx.preload(...THING_BANKS);
  }
  private source(x: number, y: number, z: number, walls: boolean): AudioNode {
    const ctx = this.host.ctx, p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 1; p.maxDistance = 80;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    if (!walls) { p.connect(this.out); setTimeout(() => p.disconnect(), 6000); return p; }
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 750; const g = ctx.createGain(); g.gain.value = 0.5; p.connect(lp); lp.connect(g); g.connect(this.out);
    setTimeout(() => { p.disconnect(); lp.disconnect(); g.disconnect(); }, 6000); return p;
  }
  private layers(list: Array<[string, number, number]>, to: AudioNode, k = 1): number {
    const h = this.host; let n = 0;
    for (const [bank, db, delay] of list) if (this.sfx.play(bank, to, h.now + 0.01 + delay, { gain: k * 10 ** ((db + (this.rng() * 2 - 1) * 1.5) / 20), rate: 0.94 + this.rng() * 0.12 })) n++;
    return n;
  }
  /** it leaves your hand (you are the listener: in the head, no panner) */
  thrown(): void { if (!this.host.running) return; if (this.sfx.play('throw_whoosh', this.out, this.host.now + 0.01, { gain: 0.5, rate: 0.95 + this.rng() * 0.1 })) this.counts.thrown++; }
  /** it lands at (x, y, z); `loud` 0..1 how hard; `walls`: a wall is between you */
  land(model: string, x: number, y: number, z: number, loud: number, walls: boolean): void {
    if (!this.host.running) return; const list = LANDS[model] ?? [['land_wood', 0, 0]];
    if (this.layers(list, this.source(x, y, z, walls), 0.6 + 0.6 * loud)) this.counts.landed++;
  }
  /** a drawer (gameplay/Drawers.ts) pulled out on its runners or pushed shut, at its front; no wall between (you are at it) */
  drawer(what: 'open' | 'close', x: number, y: number, z: number): void {
    if (!this.host.running) return; const to = this.source(x, y, z, false);
    if (this.layers(what === 'open' ? [['drawer_open', -2, 0]] : [['drawer_close', 0, 0]], to)) this.counts.drawers++;
  }
  /** a window (stage 4e): the old sash dragged up in its frame, or a body over the sill and down the other side */
  window(what: WindowSound, x: number, y: number, z: number): void {
    if (!this.host.running) return; const to = this.source(x, y, z, false);
    const list: Array<[string, number, number]> = what === 'open' ? [['window_sash', 0, 0], ['window_sash', -5, 0.35], ['creak', -6, 0.2]] : [['cloth', -2, 0], ['cloth', -6, 0.35], ['land', -4, 0.6]];
    if (this.layers(list, to)) this.counts.windows++;
  }
  /** a door blocked with furniture: dragged into place, dragged away, her shoulder into it, and the last shove that breaks through */
  block(what: BlockSound, x: number, y: number, z: number, walls: boolean): void {
    if (!this.host.running) return; const to = this.source(x, y, z, walls);
    const list: Array<[string, number, number]> = what === 'block' || what === 'clear' ? [['drag', -2, 0], ['chair', -8, 0.4]]
      : what === 'shove' ? [['door_shove', 0, 0], ['chair', -4, 0.03]]
      : [['door_shove', 2, 0], ['door_give', 0, 0.04], ['drag', 0, 0.1]];
    if (this.layers(list, to)) this.counts.blocks++;
  }
}
