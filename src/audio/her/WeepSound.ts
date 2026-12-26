/**
 * Her weeping between hunts (hunt/scares/Weeping.ts, PR 39: under a street lamp, face in her hands): the sound of it, from recordings of real crying
 * (tools/assets/sfx.json, `her_sob`: one of the two singers is the one whose growls and grunts are hers in the hunt, so her voice stays one voice).
 *
 *  - heard before she is seen: crying carries down a quiet street, so it is placed at her (an HRTF panner at her head height, bent forward) with the
 *    ordinary distance law; from 30 m it is about 26 dB down, under the wind but there. Left 4 Dead's Witch is heard long before she is found, and
 *    the players follow (or avoid) the sound (Valve, 2008); Silent Hill's crying in the fog.
 *  - her face is in her hands: the hands over the mouth and nose take the top off the voice (a low-pass near 4.5 kHz; hands cupped over the mouth
 *    cut 2 - 8 kHz by 5 - 15 dB: the measurements behind face masks and hand-over-mouth in speech acoustics, e.g. Corey et al. 2020, JASA 148(4)).
 *  - never a loop: six-second stretches of the recordings, picked without repeats, follow one another with a quarter-second crossfade, each a little
 *    different in level and pitch; as she is disturbed (her meter) she cries harder: louder and a little quicker.
 *  - the hush (the owner's note: "goes quiet before the hunt"): the crying stops dead mid-breath, and in the same moment the street and the music
 *    fall away, so the silence is the warning; they come back once the hunt has begun (and her sting, if she is seen, takes it from there).
 *  - gone: it fades out as she goes.
 *  - now and then a word in it: "please", as she pleaded that night (HerSpeech.ts, PLEAD): one stretch in four, never the first, never within
 *    22 s of the last, through the same hands; and once in the Escape ending's last shot, where the player leaves her (HuntHost).
 */
import type { AudioEngine } from '../AudioEngine';
import type { SfxBank, SfxVoice } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';
import { PLEAD } from './HerSpeech';

export const WEEP = {
  /** level against the street (linear), and how much louder fully disturbed (dB) */ level: 4, harder: 5,
  /** the hands over her face: a low-pass (Hz); walls between you: the town's wall low-pass */ hands: 4500, wall: 750,
  /** each stretch overlaps the next by this much (s) */ overlap: 0.25,
  /** the hush: how far the street and the music fall, how fast (s), and how long after the hunt starts before they come back (s) */ duck: 0.15, fall: 0.25, after: 2.2, back: 3,
  /** gone: fade (s) */ fade: 1.5,
};

export class WeepSound {
  readonly counts = { stretches: 0, hushes: 0, pleas: 0 };
  private readonly panner: PannerNode; private readonly lp: BiquadFilterNode; private readonly gain: GainNode; private readonly rng: Rng;
  private on = false; private voice: SfxVoice | null = null; private restoreIn = -1; private walled = false; private pleaded = -1e9; private pleas: SfxVoice[] = [];
  constructor(private readonly engine: AudioEngine, private readonly sfx: SfxBank, seed = 515) {
    const ctx = engine.ctx, bus = engine.buses.ambience; this.rng = mulberry32(seed);
    this.panner = ctx.createPanner(); this.panner.panningModel = 'HRTF'; this.panner.distanceModel = 'inverse'; this.panner.refDistance = 1.5; this.panner.rolloffFactor = 1; this.panner.maxDistance = 120;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = WEEP.hands; this.lp.Q.value = 0.5;
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.gain.connect(this.lp); this.lp.connect(this.panner); this.panner.connect(bus.dry); const wet = ctx.createGain(); wet.gain.value = 0.4; this.panner.connect(wet); wet.connect(bus.wet);
    sfx.preload('her_sob', 'her_say_please');
  }
  get ready(): boolean { return this.sfx.ready('her_sob'); }
  get weeping(): boolean { return this.on; }

  /** she is at (x, y, z) (her feet); `walls`: a building between you */
  at(x: number, y: number, z: number, walls: boolean): void {
    const p = this.panner, t = this.engine.now; if (p.positionX) { p.positionX.setTargetAtTime(x, t, 0.05); p.positionY.setTargetAtTime(y + 1.35, t, 0.05); p.positionZ.setTargetAtTime(z, t, 0.05); } else p.setPosition(x, y + 1.35, z);
    if (walls !== this.walled) { this.walled = walls; this.lp.frequency.setTargetAtTime(walls ? WEEP.wall : WEEP.hands, t, 0.2); }
  }
  /** she begins to weep */
  weep(): void { this.on = true; this.gain.gain.cancelScheduledValues(this.engine.now); this.gain.gain.setTargetAtTime(WEEP.level, this.engine.now, 0.3); }
  /** disturbed to the full: the crying stops dead, and the street goes silent */
  hush(): void {
    const e = this.engine, t = e.now; this.on = false; this.counts.hushes++;
    if (this.voice) { const g = this.voice.gain.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.06); this.voice.src.stop(t + 0.08); this.voice = null; }
    for (const v of this.pleas) { try { v.src.stop(t + 0.06); } catch { /* not started yet or already stopped */ } } this.pleas = [];
    e.setStreetDuck(WEEP.duck, WEEP.fall); e.setBusDuck('music', WEEP.duck, WEEP.fall); this.restoreIn = -1;
  }
  /** the hunt has begun: bring the street back after a moment (a sting may take over first) */
  risen(): void { this.restoreIn = WEEP.after; }
  /** she is gone without a word: fade out, and give the street back if it was held */
  gone(): void {
    const t = this.engine.now; this.on = false; this.gain.gain.setTargetAtTime(0, t, WEEP.fade / 3);
    if (this.voice) { this.voice.src.stop(t + WEEP.fade + 0.1); this.voice = null; }
    if (this.restoreIn < 0 && this.counts.hushes) this.restoreIn = 0;
  }

  /** a "please" in her crying, `delay` s from now (the Escape ending's shot; and now and then by itself, in `frame`) */
  plead(delay = 0): boolean {
    const e = this.engine, at = e.now + 0.02 + delay; if (!e.running) return false;
    const v = this.sfx.play('her_say_please', this.gain, at, { gain: 10 ** ((PLEAD.db + (this.rng() * 2 - 1)) / 20), rate: 0.99 + this.rng() * 0.02 });
    if (!v) return false; this.pleaded = at; this.counts.pleas++; this.pleas = [...this.pleas.filter((p) => p.end > e.now), v]; return true;
  }
  /** Once a frame (game time): the next stretch of crying when the last runs out; `meter` 0..1 how disturbed she is. */
  frame(dt: number, meter: number): void {
    const e = this.engine;
    if (this.restoreIn >= 0 && (this.restoreIn -= dt) <= 0) { this.restoreIn = -1; e.setStreetDuck(1, WEEP.back); e.setBusDuck('music', 1, WEEP.back + 1); }
    if (!this.on || !e.running) return;
    this.gain.gain.setTargetAtTime(WEEP.level * 10 ** ((WEEP.harder * meter) / 20), e.now, 0.4);
    if (this.voice && this.voice.end - e.now > WEEP.overlap + 0.05) return;
    const at = this.voice ? Math.max(e.now, this.voice.end - WEEP.overlap) : e.now + 0.02;
    const v = this.sfx.play('her_sob', this.gain, at, { gain: 10 ** (((this.rng() * 2 - 1) * 1.5) / 20), rate: (0.97 + this.rng() * 0.05) * (1 + 0.04 * meter) });
    if (v) {
      this.voice = v; this.counts.stretches++;
      if (this.counts.stretches > 1 && at - this.pleaded > PLEAD.cool && this.rng() < 1 / PLEAD.one) this.plead(at - e.now + 0.8 + this.rng() * 2.6);
    }
  }
}
