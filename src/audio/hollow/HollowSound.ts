/**
 * What the Hollow sounds like (HOLLOW_CONCEPT.md section 6; references in docs/CHARACTER_REALISM/HOLLOW_MODEL.md): no voice and no breath. He is
 * announced by absence and by his joints:
 *   - the street goes quiet round him: its ambience is pulled down as he comes near (HuntHost applies `duck` to the street bus), the way a wood falls
 *     silent round a predator (birds and insects stop: the alarm silence that field recordists and hunters describe) and the way Alien: Isolation leaves
 *     the room to the alien's own sounds
 *   - dry joint cracks: built here, each one a few microsecond-sharp pops through a resonant band (a knuckle's crack is the sudden forming of a gas cavity
 *     as the joint's surfaces pull apart, not a bubble bursting: Kawchuk et al., "Real-time visualization of joint cavitation", PLOS ONE 2015; a click of a few milliseconds) with a
 *     short low knock of the bone behind it; more of them as he moves faster, one when he stops dead under your eyes, none while he holds
 *   - his bare feet, from the same recordings as hers (tools/assets/sfx.json), slowed for a body half again as heavy, faint, and wrongly timed: each
 *     one lands a little after the foot does, by a different amount, and now and then the weight comes down twice
 * One HRTF panner at his chest and one at his feet, muffled by a building or a hiding place as hers are.
 */
import type { AudioHost } from '../AudioEngine';
import type { SfxBank } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';
import type { Mind } from '../../hunt/Perception';
import { herStepBank } from '../her/HerVoice';
import type { Cover } from '../her/HerSound';

export const HOLLOW_LEVEL = { cracks: 1.6, feet: 0.9, /** the street at its quietest, with him close */ duckNear: 0.18, /** where the quiet starts (m) */ duckFrom: 30, duckTo: 5 };
const COVER: Record<Cover, { lp: number; gain: number }> = { none: { lp: 18000, gain: 1 }, building: { lp: 620, gain: 0.5 }, cupboard: { lp: 1600, gain: 0.55 }, bed: { lp: 9000, gain: 0.95 } };
/** seconds between cracks by what he is doing */
const CRACK_EVERY: Partial<Record<Mind, [number, number]>> = { stalking: [1.8, 4.6], pursuing: [0.5, 1.4], searching: [2.4, 5.5], investigating: [2.6, 6], suspicious: [3, 7], wandering: [4, 9], patrol: [4, 9], attacking: [0.3, 0.7], recovering: [1, 2.5], lostTarget: [2.4, 5.5], cooldown: [5, 11] };

export class HollowSound {
  readonly counts = { steps: 0, cracks: 0 };
  /** the street's level he leaves (1: untouched): the host hands it to the engine with its own ducks */ duck = 1;
  private readonly chest: PannerNode; private readonly feet: PannerNode; private readonly chestIn: GainNode; private readonly feetIn: GainNode;
  private readonly cover: BiquadFilterNode; private readonly coverGain: GainNode; private readonly rng: Rng; private covered: Cover = 'none';
  private readonly pops: AudioBuffer[] = []; private wait = 2; private held = false;

  constructor(private readonly host: AudioHost, private readonly sfx: SfxBank, seed = 7713) {
    const ctx = host.ctx, bus = host.buses.ambience; this.rng = mulberry32(seed);
    this.cover = ctx.createBiquadFilter(); this.cover.type = 'lowpass'; this.cover.frequency.value = 18000; this.cover.Q.value = 0.5;
    this.coverGain = ctx.createGain(); this.cover.connect(this.coverGain); this.coverGain.connect(bus.dry);
    const wet = ctx.createGain(); wet.gain.value = 0.3; this.coverGain.connect(wet); wet.connect(bus.wet);
    const panner = (ref: number): PannerNode => { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.15; p.maxDistance = 80; p.connect(this.cover); return p; };
    this.chest = panner(1.2); this.feet = panner(1.2);
    this.chestIn = ctx.createGain(); this.chestIn.gain.value = HOLLOW_LEVEL.cracks; this.chestIn.connect(this.chest);
    this.feetIn = ctx.createGain(); this.feetIn.gain.value = HOLLOW_LEVEL.feet; this.feetIn.connect(this.feet);
    for (let i = 0; i < 8; i++) this.pops.push(crackBuffer(ctx, mulberry32(seed * 31 + i)));
    sfx.preload('her_step_wet', 'her_step_wood', 'her_step_soft', 'glass_crunch');
  }
  get ready(): boolean { return this.sfx.ready('her_step_wet'); }

  private place(p: PannerNode, x: number, y: number, z: number): void { const t = this.host.now; if (p.positionX) { p.positionX.setTargetAtTime(x, t, 0.03); p.positionY.setTargetAtTime(y, t, 0.03); p.positionZ.setTargetAtTime(z, t, 0.03); } else p.setPosition(x, y, z); }
  /** where he is (his feet) and what is between you */
  at(x: number, y: number, z: number, cover: Cover): void {
    this.place(this.chest, x, y + 1.95, z); this.place(this.feet, x, y + 0.05, z);
    if (cover !== this.covered) { this.covered = cover; const c = COVER[cover], t = this.host.now; this.cover.frequency.setTargetAtTime(c.lp, t, 0.12); this.coverGain.gain.setTargetAtTime(c.gain, t, 0.12); }
  }
  /** one dry crack (a cluster of one to three pops), `db` louder or quieter, `delay` s from now */
  crack(db = 0, delay = 0): boolean {
    const h = this.host; if (!h.running) return false; const ctx = h.ctx as AudioContext, n = 1 + Math.floor(this.rng() * 3); let at = h.now + 0.01 + delay;
    for (let i = 0; i < n; i++) {
      const src = ctx.createBufferSource(); src.buffer = this.pops[Math.floor(this.rng() * this.pops.length)]!; src.playbackRate.value = 0.85 + this.rng() * 0.35;
      const g = ctx.createGain(); g.gain.value = 10 ** ((db - 4 * i + (this.rng() * 2 - 1) * 2) / 20); src.connect(g); g.connect(this.chestIn); src.start(at); src.onended = () => g.disconnect();
      at += 0.025 + this.rng() * 0.09;
    }
    this.counts.cracks++; return true;
  }
  /** one of his bare feet down, a little after the foot itself (wrongly timed), on `surface` */
  step(speed: number, surface: string, glass = false): boolean {
    const h = this.host; if (!h.running) return false;
    const late = 0.03 + this.rng() * 0.12, gain = 10 ** ((1.6 * Math.max(0, speed - 1.3) - 6 + (this.rng() * 2 - 1) * 2.5) / 20), rate = 0.74 + this.rng() * 0.08;
    const v = this.sfx.play(herStepBank(surface), this.feetIn, h.now + late, { gain: Math.min(1.8, gain), rate }); if (!v) return false; this.counts.steps++;
    if (this.rng() < 0.12) this.sfx.play(herStepBank(surface), this.feetIn, h.now + late + 0.07 + this.rng() * 0.05, { gain: gain * 0.5, rate: rate * 0.95 });   // the weight comes down twice
    if (glass) this.sfx.play('glass_crunch', this.feetIn, h.now + late + 0.01, { gain: Math.min(1.4, gain * 0.8), rate: 0.85 });
    return true;
  }
  /** the hunt's cues: he has seen you (a crack, close and loud), he stops dead under your eyes, he goes on, he lunges, he has you */
  cue(e: 'seen' | 'freeze' | 'unfreeze' | 'lunge' | 'take' | 'hit'): void {
    if (e === 'freeze') { this.held = true; this.crack(2); return; }
    if (e === 'unfreeze') { this.held = false; this.crack(-2, 0.05); this.wait = 0.6 + this.rng(); return; }
    if (e === 'lunge') { this.crack(4); this.crack(2, 0.09); return; }
    if (e === 'take') { this.crack(6); this.crack(4, 0.12); this.crack(5, 0.4); return; }
    if (e === 'hit') { this.crack(5); return; }
    this.crack(3);
  }
  /** Once a frame: his cracks by what he is doing, and the quiet he brings with him (`distance` m from you). */
  frame(dt: number, mind: Mind, distance: number, visible: boolean): void {
    const near = visible ? 1 - Math.min(1, Math.max(0, (distance - HOLLOW_LEVEL.duckTo) / (HOLLOW_LEVEL.duckFrom - HOLLOW_LEVEL.duckTo))) : 0;
    this.duck = 1 - (1 - HOLLOW_LEVEL.duckNear) * near * near * (3 - 2 * near);
    if (!visible || this.held) return;
    const span = CRACK_EVERY[mind]; if (!span) return;
    this.wait -= dt; if (this.wait > 0) return; this.wait = span[0] + (span[1] - span[0]) * this.rng(); this.crack(mind === 'pursuing' ? 1 : -2);
  }
}

/** One joint pop, built once: a ~3 ms broadband click through a resonant band (1.2-3.4 kHz), and a short knock of the bone (400-700 Hz) under it. */
function crackBuffer(ctx: BaseAudioContext, rng: Rng): AudioBuffer {
  const sr = ctx.sampleRate, len = Math.round(sr * 0.06), buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const f = 1200 + rng() * 2200, q = 3 + rng() * 4, w = (2 * Math.PI * f) / sr, alpha = Math.sin(w) / (2 * q), b0 = alpha, a0 = 1 + alpha, a1 = -2 * Math.cos(w), a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const knock = 400 + rng() * 300, kd = 0.008 + rng() * 0.008, cd = 0.0025 + rng() * 0.002;
  for (let i = 0; i < len; i++) {
    const t = i / sr, x = (rng() * 2 - 1) * Math.exp(-t / cd);
    const y = (b0 * x - b0 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y;              // band-pass (RBJ, constant skirt)
    d[i] = 1.6 * y + 0.35 * Math.sin(2 * Math.PI * knock * t) * Math.exp(-t / kd) + 0.25 * x;
  }
  let peak = 0; for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]!)); const k = 0.8 / (peak || 1); for (let i = 0; i < len; i++) d[i] = d[i]! * k;
  return buf;
}
