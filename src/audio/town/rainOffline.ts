/**
 * The rain's sound rendered offline as scenes, for listening and measuring (tools/audio/rain-render.mjs): the real AudioEngine (its street path,
 * walls and reverbs) on an OfflineAudioContext, the street's wind bed, your own steps (PlayerSound) and RainSound, driven every 50 ms by
 * suspending the render, as in play.
 */
import { AudioEngine } from '../AudioEngine';
import { Ambience } from '../Ambience';
import { mulberry32 } from '../rng';
import { take, type Rendered } from '../offline';
import { defaultSettings } from '../../core/Settings';
import { PlayerSound } from '../body/PlayerSound';
import type { StepSurface } from '../body/Footsteps';
import { RAIN_BANKS, RainSound, type RainPlace } from './RainSound';

export interface RainScene { seconds: number;
  /** by the time (s): how hard it rains, how wet the road is, how far indoors, walking speed (m/s), the window's distance (m), whether a house stands 4 m off */
  at: (t: number) => { rain: number; wet?: number; indoor?: number; speed?: number; window?: number; house?: boolean } }
export const RAIN_SCENES: Record<string, RainScene> = {
  drizzle_walking_in_the_street: { seconds: 16, at: () => ({ rain: 0.22, wet: 0.55, speed: 1.55 }) },
  the_rain_builds: { seconds: 48, at: (t) => ({ rain: 0.22 + 0.78 * Math.min(1, Math.max(0, (t - 4) / 32)), wet: 0.55 + 0.4 * Math.min(1, t / 40) }) },
  downpour_walking_in_the_street: { seconds: 16, at: () => ({ rain: 1, wet: 1, speed: 1.55 }) },
  downpour_going_indoors: { seconds: 18, at: (t) => ({ rain: 1, wet: 1, indoor: Math.min(1, Math.max(0, (t - 7) / 1.2)), speed: t < 9 ? 1.4 : 0 }) },
  drizzle_indoors: { seconds: 16, at: () => ({ rain: 0.22, indoor: 1 }) },
  downpour_indoors_by_a_window: { seconds: 18, at: (t) => ({ rain: 1, indoor: 1, window: Math.max(0.6, 3.6 - t * 0.35) }) },
  by_a_downspout: { seconds: 16, at: () => ({ rain: 0.7, wet: 0.9, house: true }) },
};

/** `bed`: the street's wind under it (1 = as in play; 0 = the rain and steps alone) */
export async function renderRain(name: string, bed0 = 1): Promise<Rendered & { log: string[] }> {
  const sc = RAIN_SCENES[name]; if (!sc) throw new Error(`no scene ${name}`);
  const SR = 44100, ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * SR), SR), engine = new AudioEngine(defaultSettings().audio, ctx as unknown as AudioContext);
  Object.defineProperty(engine, 'running', { get: () => true });                           // (offline the context reads 'suspended' at each step)
  const s0 = sc.at(0); engine.setSpace(s0.indoor ?? 0, 0.001);
  const bed = new Ambience(engine, mulberry32(5)); bed.start(); bed.set({ presence: bed0, wind: 1, hum: 0.5, rumble: 0 }, 0.001, 0);
  const body = new PlayerSound(engine, 4242), surface: StepSurface = 'asphalt';
  await Promise.all([...RAIN_BANKS, 'step_wet', 'step_asphalt', 'step_wood', 'step_hollow', 'step_gravel', 'cloth'].map((b) => body.sfx.load(b)));
  const rain = new RainSound(engine, body.sfx, 7), log: string[] = [];
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.45; l.positionZ.value = 0; l.forwardZ.value = -1;
  const dt = 0.05; let walked = 0, lastStep = 0, foot: 0 | 1 = 0;
  if (name === 'by_a_downspout') rain.flow = 0.7;
  const tick = (t: number): void => {
    const s = sc.at(t), indoor = s.indoor ?? 0, speed = s.speed ?? 0; engine.setSpace(indoor, 0.2);
    if (speed > 0) { walked += speed * dt; if (walked - lastStep >= 0.72) { lastStep = walked; foot = foot ? 0 : 1; const floor: StepSurface = indoor > 0.5 ? 'wood' : surface; body.step(foot, floor, speed, false, 0, false, false, indoor > 0.5 ? 0 : s.wet ?? 0); } }
    const place: RainPlace = { rain: s.rain, indoor, x: 0, y: 0, z: 0, window: s.window !== undefined ? { x: s.window, y: 1.3, z: -0.5, nx: 1, nz: 0, d: s.window } : null, house: s.house ? { x: 9, y: 0, z: -3, r: 5 } : null };
    rain.frame(dt, place);
    if (Math.abs(t % 4) < dt / 2 && rain.levels) log.push(`${t.toFixed(0)} s: ` + Object.entries(rain.levels).filter(([, v]) => v > 1e-3).map(([k, v]) => `${k} ${(20 * Math.log10(v)).toFixed(0)} dB`).join(', '));
    bed.update(dt);
  };
  const chain = (at: number): void => { if (at >= sc.seconds - 0.1) return; void ctx.suspend(at).then(() => { tick(at); chain(+(at + dt).toFixed(3)); void ctx.resume(); }); };
  chain(dt);
  return { ...take(await ctx.startRendering()), log };
}
