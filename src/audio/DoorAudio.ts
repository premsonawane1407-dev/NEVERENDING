/**
 * Door noises, placed in the world (a panner per sound, on the ambience bus, with the shared reverb). Made from noise and resonators like
 * the rest of the game's sound until recorded ones arrive (stage 5 of docs/EXPANSION/PLAN.md). How each is built follows Andy Farnell,
 * "Designing Sound" (MIT Press 2010), the creaking-door and latch chapters:
 *   - a hinge creak is stick-slip friction: the leaf sticks, the strain builds, it slips; each slip is a sharp pulse that rings the door's
 *     panel (resonances of a few hundred Hz to ~1.5 kHz). The slips come faster as the door is pushed faster, irregularly;
 *   - a latch is two metal clicks (the bolt over the strike plate, then into it) on top of the dull knock of the leaf meeting the frame stop;
 *   - a slam is the same knock much harder: a low thump from the leaf and the wall (~60 to 90 Hz) with the latch hit and a rattle after;
 *   - a locked door tried is a few short knocks of the bolt against the strike and the knob turning against its spring.
 */
import type { AudioHost } from './AudioEngine';
import type { DoorSound } from '../world/interiors/Door';
import { hit, ping, tone, type Out } from './synth';
import { mulberry32, type Rng } from './rng';

export class DoorAudio {
  private readonly rng: Rng = mulberry32(4711);
  private creaks: AudioBuffer[] = [];
  constructor(private readonly host: AudioHost) {}

  /** A stick-slip creak, `secs` long, as a buffer: slip pulses into two ringing panel modes, slipping faster at first and settling. */
  private creak(seed: number, secs: number, slow = 1): AudioBuffer {
    const ctx = this.host.ctx, sr = ctx.sampleRate, n = Math.floor(sr * secs), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0), r = mulberry32(seed);
    const modes = [{ f: 520 + r() * 260, q: 26 }, { f: 1100 + r() * 500, q: 18 }, { f: 2300 + r() * 600, q: 10 }].map((m) => { const w = (2 * Math.PI * m.f) / sr, rad = Math.exp(-Math.PI * m.f / (m.q * sr)); return { a1: 2 * rad * Math.cos(w), a2: -rad * rad, y1: 0, y2: 0 }; });
    let next = 0; const base = (55 + r() * 40) * slow;
    for (let i = 0; i < n; i++) {
      const u = i / n; let x = 0;
      if (i >= next) { const rate = base * (1.25 - 0.8 * u) * (0.75 + r() * 0.5); next = i + Math.max(1, Math.floor(sr / rate)); x = (0.6 + r() * 0.8) * Math.sin(Math.PI * Math.min(1, u * 6)) * (1 - u) ** 0.6; }
      let s = 0; for (const m of modes) { const y = x + m.a1 * m.y1 + m.a2 * m.y2; m.y2 = m.y1; m.y1 = y; s += y; }
      d[i] = s * 0.018;
    }
    return buf;
  }
  private drifts: AudioBuffer[] = [];
  /** A door eased open slowly creaks for longer and the slips come further apart (slower travel, the same friction): about 2.8 s at a third of the rate. */
  private driftBuf(): AudioBuffer { if (!this.drifts.length) for (let k = 0; k < 2; k++) this.drifts.push(this.creak(311 + k * 23, 2.6 + k * 0.4, 0.38)); return this.drifts[Math.floor(this.rng() * this.drifts.length)]!; }
  private creakBuf(): AudioBuffer { if (!this.creaks.length) for (let k = 0; k < 4; k++) this.creaks.push(this.creak(91 + k * 17, 0.7 + k * 0.12)); return this.creaks[Math.floor(this.rng() * this.creaks.length)]!; }

  /** Play `sound` at (x, y, z). `outer`: a front or back door (heavier). */
  play(sound: DoorSound, loud: number, outer: boolean, x: number, y: number, z: number): void {
    const h = this.host; if (!h.running) return; const ctx = h.ctx, t = h.now + 0.005, r = this.rng;
    const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 1.1; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    const g = ctx.createGain(); g.gain.value = 0.9; p.connect(g); g.connect(h.buses.ambience.dry); const w = ctx.createGain(); w.gain.value = outer ? 0.5 : 0.75; p.connect(w); w.connect(h.buses.ambience.wet);
    const out: Out = { dry: p, wet: ctx.createGain() }; const heavy = outer ? 0.8 : 1, k = Math.max(0.15, loud);
    const click = (at: number, gain: number): void => { hit(ctx, out, at, { type: 'bandpass', f: 3200 * (0.9 + r() * 0.2), q: 2.2, peak: 0.5 * gain, decay: 0.012 }, r); ping(ctx, out, at, { f: 2350 * (0.92 + r() * 0.16), q: 28, peak: 0.05 * gain }); };
    const knock = (at: number, gain: number): void => { tone(ctx, out, at, { f: 105 * heavy, f1: 70 * heavy, peak: 0.55 * gain, decay: 0.09 }); hit(ctx, out, at, { kind: 'brown', type: 'lowpass', f: 480 * heavy, q: 0.7, peak: 0.8 * gain, decay: 0.07 }, r); };
    let life = 0.4;
    if (sound === 'open') { click(t, 0.8 * k); hit(ctx, out, t + 0.03, { type: 'bandpass', f: 1800, q: 3, peak: 0.12 * k, decay: 0.05 }, r); if (r() < 0.7) life = this.creakAt(t + 0.12, 0.6 * k, p); }
    else if (sound === 'creak') { click(t, 0.5 * k); life = this.creakAt(t + 0.06, 0.9 * k, p); }
    else if (sound === 'drift') { click(t, 0.35 * k); const src = ctx.createBufferSource(); src.buffer = this.driftBuf(); src.playbackRate.value = 0.9 + r() * 0.15; const dg = ctx.createGain(); dg.gain.value = 1.1 * k; src.connect(dg); dg.connect(p); src.start(t + 0.1); life = src.buffer.duration / src.playbackRate.value + 0.2; }
    else if (sound === 'close') { knock(t, 0.9 * k); click(t + 0.004, 1.0 * k); click(t + 0.03, 0.7 * k); }
    else if (sound === 'slam') { tone(ctx, out, t, { f: 78 * heavy, f1: 44, peak: 1.2 * k, decay: 0.28 }); hit(ctx, out, t, { kind: 'brown', type: 'lowpass', f: 600, q: 0.6, peak: 1.4 * k, decay: 0.18 }, r); click(t + 0.004, 1.3 * k); for (let i = 0; i < 4; i++) hit(ctx, out, t + 0.05 + i * 0.035 + r() * 0.01, { type: 'bandpass', f: 4200 + r() * 800, q: 4, peak: 0.12 * k * (1 - i * 0.2), decay: 0.02 }, r); life = 0.9; }
    else if (sound === 'rattle') { hit(ctx, out, t, { type: 'bandpass', f: 1500, f1: 1100, q: 5, peak: 0.12 * k, decay: 0.12 }, r); for (let i = 0; i < 3; i++) { const at = t + 0.09 + i * (0.075 + r() * 0.03); knock(at, 0.45 * k); click(at + 0.003, 0.8 * k); } }
    else if (sound === 'unlock') { click(t, 0.9 * k); click(t + 0.11, 1.0 * k); }
    setTimeout(() => { try { p.disconnect(); g.disconnect(); w.disconnect(); } catch { /* already gone */ } }, (life + 1.5) * 1000);
  }
  private creakAt(t: number, gain: number, to: AudioNode): number {
    const ctx = this.host.ctx, src = ctx.createBufferSource(); src.buffer = this.creakBuf(); src.playbackRate.value = 0.85 + this.rng() * 0.3;
    const g = ctx.createGain(); g.gain.value = gain; src.connect(g); g.connect(to); src.start(t); return src.buffer.duration / src.playbackRate.value;
  }
}
