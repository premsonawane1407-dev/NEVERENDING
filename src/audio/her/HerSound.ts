/**
 * Her own sounds, from recordings (tools/assets/sfx.json): her bare feet by the ground under her, her breath and voice by her state of mind
 * (HerVoice.ts), her weight on old boards. All of it comes from where she is: one HRTF panner at her head (the voice) and one at her feet, with
 * the saw's own distance law (HuntAudio), muffled by a building between you (as the saw is), and by the hiding place you are in.
 *
 * Hiding (the owner's idea: "her footsteps approach, stop, move away"): her steps are the real ones of her walk, so they come, stop where she
 * stops and go. Through a cupboard's doors they lose their top (thin boards and the gap between the doors: a low-pass near 1.6 kHz and about
 * 6 dB down, the mass law for 15 - 20 mm of wood, Long, "Architectural Acoustics", 2006, ch. 9); under a bed nothing is between you, and her
 * steps on the floor come up through it close. As she comes near the place you hide in, the street falls away (HuntHost ducks it), so that
 * what is left is her and your held breath (Alien: Isolation's locker: the room goes quiet, the alien's breath is all there is).
 */
import type { AudioHost } from '../AudioEngine';
import type { SfxBank } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';
import type { Mind } from '../../hunt/Perception';
import { HER_BANKS, HerVoice, herStepBank, type HerCue, type EFFORT } from './HerVoice';

export type Cover = 'none' | 'building' | 'cupboard' | 'bed';
/** level of her parts against the street, and her step's change with speed */
export const HER_LEVEL = { voice: 1.5, feet: 1.9, /** dB per m/s of her speed above a walk */ runDb: 2.2, /** a step's chance (on boards) to make a board creak under her */ creak: 0.22 };
const COVER: Record<Cover, { lp: number; gain: number }> = { none: { lp: 18000, gain: 1 }, building: { lp: 620, gain: 0.5 }, cupboard: { lp: 1600, gain: 0.55 }, bed: { lp: 9000, gain: 0.95 } };

export class HerSound {
  readonly voice: HerVoice;
  readonly counts = { steps: 0, cues: 0, creaks: 0 };
  private readonly head: PannerNode; private readonly feet: PannerNode; private readonly headIn: GainNode; private readonly feetIn: GainNode;
  private readonly cover: BiquadFilterNode; private readonly coverGain: GainNode; private readonly rng: Rng;
  private x = 0; private y = 0; private z = 0; private covered: Cover = 'none'; private memIn: GainNode | null = null;

  constructor(private readonly host: AudioHost, private readonly sfx: SfxBank, seed = 4421) {
    const ctx = host.ctx, bus = host.buses.ambience; this.rng = mulberry32(seed); this.voice = new HerVoice(mulberry32(seed + 1));
    this.cover = ctx.createBiquadFilter(); this.cover.type = 'lowpass'; this.cover.frequency.value = 18000; this.cover.Q.value = 0.5;
    this.coverGain = ctx.createGain(); this.cover.connect(this.coverGain); this.coverGain.connect(bus.dry);
    const wet = ctx.createGain(); wet.gain.value = 0.35; this.coverGain.connect(wet); wet.connect(bus.wet);
    const panner = (ref: number): PannerNode => { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.maxDistance = 90; p.connect(this.cover); return p; };
    this.head = panner(1.5); this.feet = panner(1.5);
    this.headIn = ctx.createGain(); this.headIn.gain.value = HER_LEVEL.voice; this.headIn.connect(this.head);
    this.feetIn = ctx.createGain(); this.feetIn.gain.value = HER_LEVEL.feet; this.feetIn.connect(this.feet);
    sfx.preload(...HER_BANKS, 'creak');
  }
  get ready(): boolean { return this.sfx.ready('her_step_wet') && this.sfx.ready('her_breath'); }

  private place(p: PannerNode, x: number, y: number, z: number): void { const t = this.host.now; if (p.positionX) { p.positionX.setTargetAtTime(x, t, 0.03); p.positionY.setTargetAtTime(y, t, 0.03); p.positionZ.setTargetAtTime(z, t, 0.03); } else p.setPosition(x, y, z); }
  /** where she is (her feet), and what is between you */
  at(x: number, y: number, z: number, cover: Cover): void {
    this.x = x; this.y = y; this.z = z; this.place(this.head, x, y + 1.6, z); this.place(this.feet, x, y + 0.05, z);
    if (cover !== this.covered) { this.covered = cover; const c = COVER[cover], t = this.host.now; this.cover.frequency.setTargetAtTime(c.lp, t, 0.12); this.coverGain.gain.setTargetAtTime(c.gain, t, 0.12); }
  }
  private say(c: HerCue): boolean { const h = this.host; if (!h.running) return false; const v = this.sfx.play(c.bank, this.headIn, h.now + 0.01 + c.delay, { gain: c.gain, rate: c.rate, ...(c.length ? { length: c.length } : {}) }); if (v) this.counts.cues++; return !!v; }

  /** one of her bare feet down: `speed` m/s, the ground under her */
  /** `glass`: broken glass lies where her foot comes down (gameplay/BrokenGlass.ts) */
  step(speed: number, surface: string, glass = false): boolean {
    const h = this.host; if (!h.running) return false;
    const fast = Math.max(0, speed - 1.4), gain = 10 ** ((HER_LEVEL.runDb * fast - 3 + (this.rng() * 2 - 1) * 1.5) / 20), rate = (fast > 1 ? 0.93 : 1) * (0.96 + this.rng() * 0.08);
    const v = this.sfx.play(herStepBank(surface), this.feetIn, h.now + 0.005, { gain: Math.min(2.2, gain), rate }); if (!v) return false; this.counts.steps++;
    if (glass) this.sfx.play('glass_crunch', this.feetIn, h.now + 0.01, { gain: Math.min(1.6, gain * 0.7), rate: 0.95 + this.rng() * 0.1 });   // her bare foot comes down on the broken glass and does not stop
    // her weight on old boards: a creak now and then, a moment after the foot (more when she is slow and heavy on it)
    if (surface === 'wood' && this.rng() < HER_LEVEL.creak * (speed < 1.8 ? 1 : 0.4)) { if (this.sfx.play('creak', this.feetIn, h.now + 0.06 + this.rng() * 0.08, { gain: 0.45, rate: 0.9 + this.rng() * 0.15 })) this.counts.creaks++; }
    return true;
  }
  /** one sound of hers now, from `bank` at `db` (a sting's foreground) */
  shout(bank: string, db = 0): boolean { return this.say({ bank, gain: 10 ** (db / 20), delay: 0, rate: 0.97 + this.rng() * 0.06 }); }
  /**
   * A word of hers in the story's memory (the 'look' beat: HerSpeech.MEMORY_LINE). Not from where she stands in the world: the memory is seen
   * drained and soft (Memory.ts), so it is heard the same way, close but with the top taken off and more of the room in it, as Silent Hill 2's
   * and Resident Evil 7's flashbacks set their voices back from the present.
   */
  remembered(bank: string, db: number, delay: number): boolean {
    const h = this.host; if (!h.running) return false;
    if (!this.memIn) {
      const ctx = h.ctx, bus = h.buses.ambience, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; lp.Q.value = 0.5;
      this.memIn = ctx.createGain(); this.memIn.gain.value = HER_LEVEL.voice; this.memIn.connect(lp); lp.connect(bus.dry);
      const wet = ctx.createGain(); wet.gain.value = 0.8; lp.connect(wet); wet.connect(bus.wet);
    }
    const v = this.sfx.play(bank, this.memIn, h.now + 0.01 + delay, { gain: 10 ** (db / 20), rate: 1 }); if (v) this.counts.cues++; return !!v;
  }
  /** a blow or a shoulder into a door */
  effort(kind: keyof typeof EFFORT): void { this.say(this.voice.effort(kind)); }
  /** Once a frame while she is out there: her breath and voice by her state (and now and then a word: HerSpeech.ts). `quiet`: s since she last
   *  learnt anything of the player; `hidden`: the player is in a hiding place. */
  frame(dt: number, mind: Mind, distance: number, quiet: number, hidden = false): void { for (const c of this.voice.update(dt, mind, distance, quiet, hidden)) this.say(c); }
  /** where she is now (for checks) */
  get where(): { x: number; y: number; z: number } { return { x: this.x, y: this.y, z: this.z }; }
}
