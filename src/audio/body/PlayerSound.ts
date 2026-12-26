/**
 * The sounds of your own body, from recordings (tools/assets/sfx.json): feet, clothes, landings, breath and heart. The plans are Footsteps.ts and
 * Breathing.ts; this plays them.
 *
 * Where they are heard from: each foot is a source of its own at the foot (a panner a hand's width either side of the body), so from behind the shoulder
 * the left foot is heard on the left; the breath and the heart are in the head (no panner: they move with the listener). The room's or the street's
 * reverb takes a little of the feet, more indoors (AudioEngine.setSpace picks which reverb). Hidden, the breath is muffled (a hand, a door in front of
 * the mouth: a low-pass) and quieter.
 * Until the recordings are loaded `ready` is false and the hunt's built sounds (HuntAudio) stand in.
 */
import type { AudioHost } from '../AudioEngine';
import { SfxBank } from '../SfxBank';
import { mulberry32, type Rng } from '../rng';
import { gaitOf, planBump, planLanding, planStep, planStop, planTakeoff, type StepLayer, type StepSurface } from './Footsteps';
import { BreathModel, HeartModel, type BreathKind } from './Breathing';

export type Voice = 'f' | 'm';
export interface BodyState { x: number; y: number; z: number; yaw: number; /** 0 street .. 1 in a room */ indoor: number; effort: number; fear: number; hiding: boolean; near: boolean; alive: boolean }

const FEET_BANKS = ['step_carpet', 'glass_crunch', 'step_wet', 'metal_clank', 'step_asphalt', 'step_concrete', 'run_hard', 'step_grass', 'step_gravel', 'run_gravel', 'step_wood', 'step_hollow', 'sneak_hard', 'step_tile', 'leaves', 'cloth', 'land'];
/** level of the whole of it, and of each part, against the street (set by measured loudness: a recorded step at -18 dBFS RMS here is about -26 LUFS at the listener, near the wind bed) */
const LEVEL = { feet: 1.25, voice: 0.9, heart: 0.5 };

export class PlayerSound {
  readonly sfx: SfxBank;
  readonly breath: BreathModel; readonly heart = new HeartModel();
  /** what has played (checks and tests): footsteps, breaths, heartbeats, landings */
  readonly counts = { steps: 0, breaths: 0, beats: 0, lands: 0, takeoffs: 0 };
  private readonly feet: PannerNode[] = []; private readonly feetIn: GainNode[] = []; private readonly feetWet: GainNode;
  private readonly voiceIn: GainNode; private readonly voiceLp: BiquadFilterNode; private readonly heartIn: GainNode; private readonly out: GainNode;
  private readonly rng: Rng; private voice: Voice = 'f';
  private lastSpeed = 0; private peakSpeed = 0; private sinceFast = 9; private bumpWait = 0;

  constructor(private readonly host: AudioHost, seed = 9157) {
    const ctx = host.ctx, bus = host.buses.ambience; this.rng = mulberry32(seed); this.sfx = new SfxBank(ctx, mulberry32(seed + 1)); this.breath = new BreathModel(mulberry32(seed + 2));
    this.out = ctx.createGain(); this.out.connect(bus.dry);
    this.feetWet = ctx.createGain(); this.feetWet.gain.value = 0.1; this.feetWet.connect(bus.wet);
    for (let k = 0; k < 2; k++) {
      const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 1.6; p.rolloffFactor = 0.6;
      const g = ctx.createGain(); g.gain.value = LEVEL.feet; g.connect(p); p.connect(this.out); p.connect(this.feetWet); this.feet.push(p); this.feetIn.push(g);
    }
    this.voiceIn = ctx.createGain(); this.voiceIn.gain.value = LEVEL.voice; this.voiceLp = ctx.createBiquadFilter(); this.voiceLp.type = 'lowpass'; this.voiceLp.frequency.value = 14000; this.voiceLp.Q.value = 0.5;
    this.voiceIn.connect(this.voiceLp); this.voiceLp.connect(this.out); const vw = ctx.createGain(); vw.gain.value = 0.05; this.voiceLp.connect(vw); vw.connect(bus.wet);
    const hl = ctx.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 340; this.heartIn = ctx.createGain(); this.heartIn.gain.value = 0; this.heartIn.connect(hl); hl.connect(this.out);
    this.sfx.preload(...FEET_BANKS, 'heart');
    this.setVoice('f');
  }

  /** female or male breath (the protagonist's build) */
  setVoice(v: Voice): void { this.voice = v; this.sfx.preload(`breath_${v}_calm`, `breath_${v}_heavy`, `breath_${v}_panic`, v === 'f' ? 'gasp_f' : 'breath_m_panic'); }
  /** the recordings for feet and breath are in */
  get ready(): boolean { return this.sfx.ready('step_concrete') && this.sfx.ready('step_asphalt') && this.sfx.ready(`breath_${this.voice}_calm`); }
  get pulse(): number { return this.heart.pulse; }

  private play(layers: StepLayer[], foot: 0 | 1): void {
    const h = this.host; if (!h.running) return; const ctx = h.ctx, t0 = h.now + 0.01, to = this.feetIn[foot]!;
    for (const L of layers) {
      let into: AudioNode = to; const chain: AudioNode[] = [];
      for (const [type, f] of [['lowpass', L.lowpass], ['highpass', L.highpass]] as const) if (f) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = 0.6; b.connect(into); into = b; chain.push(b); }
      const v = this.sfx.play(L.bank, into, Math.max(h.now, t0 + L.delay), { gain: L.gain, rate: L.rate, ...(L.length ? { length: L.length } : {}), ...(L.skip ? { skip: L.skip } : {}) });
      if (v && chain.length) v.src.addEventListener('ended', () => { for (const c of chain) c.disconnect(); });
    }
  }
  /** A foot lands (PlayerController.onFootstep, or the third-person figure's own foot plants). */
  step(foot: 0 | 1, surface: StepSurface, speed: number, sprinting: boolean, crouch: number, backward: boolean, glass = false, wet = 0): void {
    if (speed > 2.6) { this.peakSpeed = Math.max(this.peakSpeed, speed); this.sinceFast = 0; }
    this.counts.steps++; this.play(planStep(surface, gaitOf(speed, sprinting, crouch), speed, foot, backward, this.rng, this.indoor > 0.5 || surface === 'wood' || surface === 'tile' || surface === 'carpet', glass, wet), foot);
  }
  takeoff(surface: StepSurface): void { this.counts.takeoffs++; this.play(planTakeoff(surface, this.rng), 0); }
  land(surface: StepSurface, heavy: number): void { this.counts.lands++; this.play(planLanding(surface, heavy, this.rng), 1); }
  bump(impact: number): void { if (this.bumpWait > 0) return; this.bumpWait = 0.6; this.play(planBump(impact, this.rng), 0); }
  /** a fright: the breath stops and the heart jumps */
  startle(): void { this.breath.startle(); this.heart.startle(); }

  private indoor = 0;
  /** Once a frame: where the body is, and the inputs of breath and heart. `surface`/`speed` for the skid of a sudden stop. */
  frame(dt: number, s: BodyState, surface: StepSurface, speed: number): void {
    const h = this.host; this.bumpWait = Math.max(0, this.bumpWait - dt);
    this.indoor = s.indoor;
    const rx = Math.cos(s.yaw) * 0.12, rz = -Math.sin(s.yaw) * 0.12, t = h.now;                     // the body's right, a hand's width (the game faces -z at yaw 0, with +x to the right)
    for (const [k, p] of this.feet.entries()) { const side = k ? 1 : -1; p.positionX.setTargetAtTime(s.x + rx * side, t, 0.02); p.positionY.setTargetAtTime(s.y + 0.05, t, 0.02); p.positionZ.setTargetAtTime(s.z + rz * side, t, 0.02); }
    this.feetWet.gain.setTargetAtTime(0.1 + 0.22 * s.indoor, t, 0.3);
    // a sudden stop from a run: a skid
    this.sinceFast += dt;
    if (this.lastSpeed > 2.4 && speed < 0.7 && this.sinceFast < 0.5 && this.peakSpeed > 2.6) { this.play(planStop(surface, this.rng), 1); this.peakSpeed = 0; }
    this.lastSpeed = speed;
    if (!h.running) return;
    // breath
    const e = this.breath.update(dt, { effort: s.effort, fear: s.fear, hiding: s.hiding, near: s.near, alive: s.alive });
    this.voiceLp.frequency.setTargetAtTime(s.hiding ? 1400 : 14000, t, 0.2);
    if (e) { this.counts.breaths++; const bank = this.bankFor(e.kind); this.sfx.play(bank, this.voiceIn, t + 0.01, { gain: e.gain, length: e.length, rate: 0.97 + this.rng() * 0.06 }); }
    // heart
    if (this.heart.update(dt, s.fear, this.breath.debt, s.alive)) { this.counts.beats++; const r = 1 + (this.heart.bpm - 70) / 500; this.sfx.play('heart', this.heartIn, t + 0.01, { rate: r, gain: 1 }); }
    this.heartIn.gain.setTargetAtTime(LEVEL.heart * this.heart.level, t, 0.15);
  }
  private bankFor(kind: BreathKind): string {
    const v = this.voice;
    if (kind === 'gasp') return v === 'f' ? 'gasp_f' : 'breath_m_panic';
    return `breath_${v}_${kind}`;
  }

  /** silence it (the pause card, the menu) */
  mute(on: boolean): void { this.out.gain.setTargetAtTime(on ? 0 : 1, this.host.ctx.currentTime, 0.04); }
}
