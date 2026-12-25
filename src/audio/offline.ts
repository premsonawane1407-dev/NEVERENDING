/**
 * Render sounds to samples without speakers: the same synth code, run in an OfflineAudioContext, so each sound can be measured (analyze.ts), saved as a WAV
 * for the owner to audition, and regression-checked. Exposed to the test harness as window.__lab.audioLab (src/main.ts).
 */
import type { AudioHost } from './AudioEngine';
import { Ambience, LampVoices, type AmbienceLevels } from './Ambience';
import { mulberry32 } from './rng';
import { SOUNDS, SOUND_NAMES, buildReverbIR, type SoundName } from './synth';

export interface Rendered { sampleRate: number; channels: Float32Array[] }
const SR = 44100;
/** Seconds to render for each sound (its length plus the reverb tail). */
const LENGTH: Partial<Record<SoundName, number>> = { boom: 7, riser: 5.5, breath: 4.2, confirm: 3.5, lampStrike: 2.5, farCar: 8, farChime: 6, farThud: 3, farClank: 3.5 };

/** A stereo OfflineAudioContext wired like the live engine: a dry path, and a wet path through the same fog reverb. */
export function offlineHost(seconds: number, sampleRate = SR): { ctx: OfflineAudioContext; host: AudioHost } {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const master = ctx.createGain(); master.connect(ctx.destination);
  const reverb = ctx.createConvolver(); reverb.buffer = buildReverbIR(ctx); const ret = ctx.createGain(); ret.gain.value = 0.9; reverb.connect(ret); ret.connect(master);
  const bus = (): { dry: AudioNode; wet: AudioNode } => { const dry = ctx.createGain(), wet = ctx.createGain(); dry.connect(master); wet.connect(reverb); return { dry, wet }; };
  return { ctx, host: { ctx, buses: { ui: bus(), ambience: bus(), music: bus() }, get now() { return ctx.currentTime; }, running: true } };
}
export const take = (b: AudioBuffer): Rendered => ({ sampleRate: b.sampleRate, channels: Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).slice()) });

/** One sound, played once at t = 0.05 s on an otherwise silent bus. `seed` fixes its random variation. */
export async function renderSound(name: SoundName, o: { seed?: number; value?: number; gain?: number; seconds?: number } = {}): Promise<Rendered> {
  const { ctx, host } = offlineHost(o.seconds ?? LENGTH[name] ?? 2.5);
  const opts: { rng: () => number; value?: number; gain?: number } = { rng: mulberry32(o.seed ?? 1) }; if (o.value !== undefined) opts.value = o.value; if (o.gain !== undefined) opts.gain = o.gain;
  SOUNDS[name](ctx, host.buses.ui, 0.05, opts); return take(await ctx.startRendering());
}

/** The ambience bed alone, held at the given levels for `seconds`, with one spatialised lamp lighting at 2 s, 12 m ahead and slightly right. */
export async function renderBed(seconds: number, levels: Partial<AmbienceLevels> = {}, withLamp = true): Promise<Rendered> {
  const { ctx, host } = offlineHost(seconds);
  const amb = new Ambience(host, mulberry32(5)); amb.start(); amb.set({ presence: 1, wind: 1, hum: 0.5, rumble: 0, ...levels }, 0.001);
  const lamps = new LampVoices(host, mulberry32(6)); const id = lamps.add(2, 4.8, -12);
  if (withLamp) { ctx.suspend(2).then(() => { lamps.setLit(id, true); void ctx.resume(); }).catch(() => undefined); }
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.5; l.positionZ.value = 0; l.forwardX.value = 0; l.forwardY.value = 0; l.forwardZ.value = -1;
  return take(await ctx.startRendering());
}

export const audioLab = { names: SOUND_NAMES, renderSound, renderBed };
