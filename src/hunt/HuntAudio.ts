/**
 * The hunt's sound, built from oscillators and noise like the rest of the game (nothing downloaded). Her saw is a two-stroke motor placed in the world: its pitch,
 * brightness and chain rattle follow `rev`, it lopes unevenly at idle, and it is muffled when a building is between you. Also her feet, the pull cord, the blows, a
 * sting when you first catch sight of her, and your own heart, breath, feet and the wind.
 */
import type { AudioHost } from '../audio/AudioEngine';
import { noiseBuffer } from '../audio/synth';

export interface SawSound { /** 0 off, ~0.17 idle, 1 flat out */ rev: number; x: number; y: number; z: number; occluded: boolean }

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

function driveCurve(k: number): Float32Array<ArrayBuffer> {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x + 0.18 * k * x * x) / Math.tanh(k); }
  return c;
}

export class HuntAudio {
  private readonly ctx: BaseAudioContext;
  private readonly out: GainNode;
  private readonly wet: GainNode;
  // her, in the world
  private readonly panner: PannerNode;
  private readonly muffle: BiquadFilterNode;
  private readonly body: GainNode;
  // the motor
  private readonly oscs: OscillatorNode[] = [];
  private readonly ratios = [1, 2.01, 0.5, 3.02];
  private readonly fire: OscillatorNode;
  private readonly tone: BiquadFilterNode;
  private readonly engine: GainNode;
  private readonly chainGain: GainNode;
  private readonly chainBand: BiquadFilterNode;
  private readonly white: AudioBuffer;
  private readonly brown: AudioBuffer;
  private readonly loops: AudioBufferSourceNode[] = [];
  private readonly wind: GainNode;
  private rev = 0;
  private lope = 0;
  private beat = 0;
  private breath = 1.5;
  private inhale = true;
  private clock = 0;
  /** 0..1, the heart's push right now (the screen edge follows it) */
  pulse = 0;
  /** play the built heart and breath (true until your body's recorded ones, audio/body/PlayerSound, have loaded and take over) */
  ownBody = true;

  constructor(host: AudioHost) {
    const ctx = (this.ctx = host.ctx), bus = host.buses.ambience;
    this.out = ctx.createGain(); this.out.connect(bus.dry); this.wet = ctx.createGain(); this.wet.connect(bus.wet);
    this.white = noiseBuffer(ctx, 'white'); this.brown = noiseBuffer(ctx, 'brown');

    this.panner = ctx.createPanner(); this.panner.panningModel = 'HRTF'; this.panner.distanceModel = 'inverse'; this.panner.refDistance = 5; this.panner.rolloffFactor = 0.7;          // a saw carries: idling, it is heard well before she is seen this.panner.maxDistance = 120;
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 16000;
    this.body = ctx.createGain(); this.body.connect(this.muffle).connect(this.panner).connect(this.out);
    const send = ctx.createGain(); send.gain.value = 0.55; this.panner.connect(send).connect(this.wet);

    // motor: harmonics of the firing rate, driven hard, chopped at that rate, then opened by a filter as it revs
    const mix = ctx.createGain(); mix.gain.value = 0.22;
    for (const [i, r] of this.ratios.entries()) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = i === 2 ? 'square' : 'sawtooth'; o.frequency.value = 48 * r; g.gain.value = [1, 0.55, 0.8, 0.3][i]!; o.connect(g).connect(mix); this.oscs.push(o); }
    const grit = this.noise(this.white), gritBand = ctx.createBiquadFilter(), gritGain = ctx.createGain(); gritBand.type = 'bandpass'; gritBand.frequency.value = 900; gritBand.Q.value = 0.6; gritGain.gain.value = 0.35; grit.connect(gritBand).connect(gritGain).connect(mix);
    const drive = ctx.createWaveShaper(); drive.curve = driveCurve(3.4); drive.oversample = '2x';
    const chop = ctx.createGain(); chop.gain.value = 0.55; this.fire = ctx.createOscillator(); this.fire.type = 'sawtooth'; this.fire.frequency.value = 48; const depth = ctx.createGain(); depth.gain.value = -0.45; this.fire.connect(depth).connect(chop.gain);
    this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 700; this.tone.Q.value = 2.2;
    this.engine = ctx.createGain(); this.engine.gain.value = 0;
    mix.connect(drive).connect(chop).connect(this.tone).connect(this.engine).connect(this.body);
    const rattle = this.noise(this.white); this.chainBand = ctx.createBiquadFilter(); this.chainBand.type = 'bandpass'; this.chainBand.frequency.value = 3200; this.chainBand.Q.value = 1.4;
    this.chainGain = ctx.createGain(); this.chainGain.gain.value = 0; rattle.connect(this.chainBand).connect(this.chainGain).connect(this.body);
    for (const o of [...this.oscs, this.fire]) o.start();

    const air = this.noise(this.brown), airLow = ctx.createBiquadFilter(); airLow.type = 'lowpass'; airLow.frequency.value = 420; this.wind = ctx.createGain(); this.wind.gain.value = 0; air.connect(airLow).connect(this.wind).connect(this.out);
  }

  private noise(buffer: AudioBuffer): AudioBufferSourceNode { const s = this.ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(0, Math.random() * buffer.duration); this.loops.push(s); return s; }
  private get now(): number { return this.ctx.currentTime; }

  /** A burst of filtered noise on `to`. */
  private burst(to: AudioNode, at: number, type: BiquadFilterType, f: number, peak: number, decay: number, q = 0.9, f1 = f, attack = 0.004): void {
    const ctx = this.ctx, s = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.white; s.loop = true; band.type = type; band.Q.value = q; band.frequency.setValueAtTime(f, at); band.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + decay);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0005, at + attack + decay);
    s.connect(band).connect(g).connect(to); s.start(at, Math.random() * 3); s.stop(at + attack + decay + 0.05);
  }
  private thump(to: AudioNode, at: number, f: number, f1: number, peak: number, decay: number, type: OscillatorType = 'sine'): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), at + decay);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, at + decay);
    o.connect(g).connect(to); o.start(at); o.stop(at + decay + 0.05);
  }

  /** Once a frame. `fear` 0..1 and `effort` 0..1 (your running) drive the heart and breath. */
  frame(dt: number, saw: SawSound, fear: number, effort: number, alive: boolean): void {
    const t = this.now; this.clock += dt;
    const p = this.panner; if (p.positionX) { p.positionX.setTargetAtTime(saw.x, t, 0.02); p.positionY.setTargetAtTime(saw.y, t, 0.02); p.positionZ.setTargetAtTime(saw.z, t, 0.02); } else p.setPosition(saw.x, saw.y, saw.z);
    this.muffle.frequency.setTargetAtTime(saw.occluded ? 620 : 16000, t, 0.18); this.body.gain.setTargetAtTime(saw.occluded ? 0.5 : 1, t, 0.18);
    const rising = saw.rev > this.rev; this.rev = saw.rev;
    // the pitch: about 48 Hz of firing at idle, 175 flat out, never quite steady; a two-stroke at idle lopes
    this.lope += (Math.random() - 0.5) * dt * 90; this.lope *= Math.exp(-4 * dt);
    const open = clamp((saw.rev - 0.17) / 0.83, 0, 1), hz = 48 + 127 * Math.pow(open, 0.8) + this.lope * (1 - open) * 1.6 + Math.sin(this.clock * 23) * 2 * open, tc = rising ? 0.07 : 0.22;
    for (const [i, o] of this.oscs.entries()) o.frequency.setTargetAtTime(hz * this.ratios[i]!, t, tc);
    this.fire.frequency.setTargetAtTime(hz, t, tc);
    this.tone.frequency.setTargetAtTime(520 + 4200 * open, t, tc);
    this.engine.gain.setTargetAtTime(saw.rev > 0.02 ? (0.55 + 0.4 * open) * (alive ? 1 : 0) : 0, t, saw.rev > 0.02 ? 0.05 : 0.3);
    this.chainGain.gain.setTargetAtTime(alive ? 0.22 * open * open : 0, t, 0.08);
    this.chainBand.frequency.setTargetAtTime(2600 + 2200 * open, t, 0.1);
    this.wind.gain.setTargetAtTime(alive ? 0.042 + 0.018 * Math.sin(this.clock * 0.31) * Math.sin(this.clock * 0.13 + 2) : 0   /* (lowered 2026-12-27 with the street's wind: the music bed carries the background now) */, t, 0.8);
    // the heart: 58 beats a minute at ease, 150 with her on you, heard only when afraid
    this.pulse = Math.max(0, this.pulse - dt * 4.5);
    this.beat += dt * (58 + 92 * fear) / 60;
    if (this.beat >= 1) {
      this.beat -= 1; const level = alive ? clamp((fear - 0.12) * 1.25, 0, 1) : 0;
      if (level > 0.02 && this.ownBody) { this.thump(this.out, t, 68, 38, 0.5 * level, 0.17); this.thump(this.out, t + 0.16, 58, 34, 0.34 * level, 0.15); }
      this.pulse = 1;
    }
    this.breath -= dt;
    if (this.breath <= 0) {
      const hard = clamp(Math.max(effort, fear - 0.2), 0, 1), half = 1.7 - 1.25 * hard;
      this.breath = half; this.inhale = !this.inhale;
      if (alive && hard > 0.08 && this.ownBody) this.burst(this.out, t, 'bandpass', this.inhale ? 1500 : 950, 0.035 + 0.13 * hard * hard, half * 0.75, 1.1, this.inhale ? 2100 : 700, half * 0.3);
    }
  }

  /** One haul on the cord: the ratchet, then the motor coughing and not catching. */
  yank(): void {
    const t = this.now;
    for (let i = 0; i < 15; i++) this.burst(this.body, t + i * 0.021, 'bandpass', 1400 + i * 120, 0.55 - i * 0.022, 0.016, 5);
    this.burst(this.body, t, 'bandpass', 500, 0.3, 0.34, 1.5, 2400);
    for (let i = 0; i < 5; i++) this.thump(this.body, t + 0.3 + i * 0.062 * (1 + i * 0.12), 95, 40, 0.5 - i * 0.08, 0.06, 'square');
  }
  catches(): void { const t = this.now; this.burst(this.body, t, 'lowpass', 1800, 1.1, 0.3, 0.7, 200); this.thump(this.body, t, 120, 35, 0.9, 0.25); }
  /** her bare foot on wet road */
  step(speed: number): void { const t = this.now, v = clamp(speed / 4, 0.2, 1); this.burst(this.body, t, 'lowpass', 420, 0.9 * v + 0.15, 0.09, 0.8, 130); this.burst(this.body, t + 0.012, 'bandpass', 2300, 0.14 * v, 0.045, 1.2); }
  /** your own shoes, close and dry */
  playerStep(sprinting: boolean): void { const t = this.now, v = sprinting ? 1 : 0.55; this.burst(this.out, t, 'lowpass', 260 + Math.random() * 90, 0.3 * v, 0.07, 0.7, 110); this.burst(this.out, t + 0.02, 'bandpass', 1500 + Math.random() * 500, 0.045 * v, 0.06, 0.8); }
  swing(): void { const t = this.now; this.burst(this.body, t + 0.5, 'bandpass', 380, 0.9, 0.32, 1.1, 2600, 0.12); }
  wound(): void { const t = this.now; this.thump(this.out, t, 110, 30, 0.9, 0.35); this.burst(this.out, t, 'bandpass', 900, 0.85, 0.22, 0.8, 260); this.burst(this.out, t + 0.05, 'highpass', 4200, 0.2, 0.5, 0.5); }
  /** A door slammed behind you and bolted. */
  door(): void { const t = this.now; this.thump(this.out, t, 95, 42, 1.0, 0.4); this.burst(this.out, t, 'lowpass', 900, 0.8, 0.18, 0.8, 200); this.burst(this.out, t + 0.36, 'bandpass', 2400, 0.3, 0.05, 3); this.burst(this.out, t + 0.55, 'bandpass', 1800, 0.35, 0.07, 3); }
  /** The last blow: everything at once, then only a ringing that dies away. */
  kill(): void {
    const t = this.now; this.wound();
    for (let i = 0; i < 4; i++) this.burst(this.out, t + 0.7 + i * 0.22, 'bandpass', 700 + i * 130, 0.8, 0.2, 0.9, 200);
    this.thump(this.out, t + 1.75, 90, 22, 1.1, 1.4);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.value = 3150; g.gain.setValueAtTime(0, t + 1.8); g.gain.linearRampToValueAtTime(0.05, t + 2.2); g.gain.exponentialRampToValueAtTime(0.0005, t + 6); o.connect(g).connect(this.wet); o.start(t + 1.8); o.stop(t + 6.1);
  }
  /** The moment you make her out: a low swell and a cluster that does not resolve. */
  sting(): void {
    const t = this.now, ctx = this.ctx;
    for (const [i, f] of [196, 207.6, 277.2, 293.7, 554.4].entries()) {
      const o = ctx.createOscillator(), g = ctx.createGain(), low = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (i % 2 ? 1.012 : 0.988), t + 3.4);
      low.type = 'lowpass'; low.frequency.setValueAtTime(260, t); low.frequency.exponentialRampToValueAtTime(2400, t + 1.1); low.frequency.exponentialRampToValueAtTime(300, t + 3.4);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0005, t + 3.5); o.connect(low).connect(g); g.connect(this.out); g.connect(this.wet); o.start(t); o.stop(t + 3.6);
    }
    this.thump(this.out, t, 46, 28, 0.7, 1.6);
  }
  /** Gone, but not far: one rev somewhere off in the fog. */
  farRev(): void {
    const t = this.now + 1.6, ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), low = ctx.createBiquadFilter(); o.type = 'sawtooth'; low.type = 'lowpass'; low.frequency.value = 650;
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(165, t + 0.35); o.frequency.exponentialRampToValueAtTime(62, t + 1.7);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.9); o.connect(low).connect(g).connect(this.wet); o.start(t); o.stop(t + 2);
  }

  /** Silence the hunt's own sounds and leave the engine running (under the menu the engine is the menu's too). */
  mute(on: boolean): void { for (const g of [this.out, this.wet]) g.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.04); }

  dispose(): void {
    for (const o of [...this.oscs, this.fire]) { o.stop(); o.disconnect(); }
    for (const s of this.loops) { s.stop(); s.disconnect(); }
    this.out.disconnect(); this.wet.disconnect(); this.panner.disconnect();
  }
}
