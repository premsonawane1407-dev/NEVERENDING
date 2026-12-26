/**
 * Your body's sounds rendered offline, as scenes (a walk on each ground, a sprint and getting your breath back, a jump, hiding while she passes, a fright),
 * with the street's sound bed under them, so they can be measured and listened to as WAV files (tools/audio/body-render.mjs). The same code as in play:
 * PlayerSound is driven frame by frame over a host whose clock is the scene's.
 */
import { toGain, type AudioHost } from '../AudioEngine';
import { defaultSettings } from '../../core/Settings';
import { Ambience } from '../Ambience';
import { buildReverbIR, buildRoomIR } from '../synth';
import { mulberry32 } from '../rng';
import { take, type Rendered } from '../offline';
import { PlayerSound, type Voice } from './PlayerSound';
import { FOOTSTEPS, type StepSurface } from './Footsteps';

const SR = 44100;
export interface Scene { seconds: number; surface: StepSurface; indoor?: boolean; voice?: Voice; bed?: number;
  /** speed (m/s), sprinting, crouched, effort, fear, hiding, near: by the time (s) */ at: (t: number) => { speed: number; sprinting?: boolean; crouch?: number; fear?: number; hiding?: boolean; near?: boolean };
  /** jump at these times (s) */ jumps?: number[]; /** broken glass underfoot between these times (s) */ glass?: [number, number]; /** a fright at these times */ frights?: number[] }

export const SCENES: Record<string, Scene> = {
  walk_asphalt: { seconds: 8, surface: 'asphalt', at: () => ({ speed: 1.55 }) },
  walk_concrete: { seconds: 8, surface: 'concrete', at: () => ({ speed: 1.55 }) },
  walk_grass: { seconds: 8, surface: 'grass', at: () => ({ speed: 1.55 }) },
  walk_dirt: { seconds: 8, surface: 'dirt', at: () => ({ speed: 1.55 }) },
  walk_wood_indoors: { seconds: 8, surface: 'wood', indoor: true, at: () => ({ speed: 1.4 }) },
  walk_tile_indoors: { seconds: 8, surface: 'tile', indoor: true, at: () => ({ speed: 1.4 }) },
  sneak_wood_indoors: { seconds: 8, surface: 'wood', indoor: true, at: () => ({ speed: 0.8, crouch: 0.8 }) },
  run_asphalt: { seconds: 8, surface: 'asphalt', at: () => ({ speed: 3.4, sprinting: true }) },
  sprint_then_rest: { seconds: 40, surface: 'asphalt', at: (t) => (t < 12 ? { speed: 3.4, sprinting: true } : { speed: 0 }) },
  jump_asphalt: { seconds: 6, surface: 'asphalt', at: (t) => ({ speed: t > 1 && t < 2.6 ? 3 : 0 }), jumps: [1.6] },
  fright: { seconds: 14, surface: 'asphalt', at: (t) => ({ speed: t < 3 ? 1.55 : 0, fear: t < 3 ? 0 : Math.max(0, 0.85 - (t - 3) * 0.04) }), frights: [3] },
  hide_she_passes: { seconds: 24, surface: 'wood', indoor: true, at: (t) => ({ speed: 0, hiding: true, fear: 0.5, near: t > 6 && t < 12 }) },
  walk_carpet_bedroom: { seconds: 8, surface: 'carpet', indoor: true, at: () => ({ speed: 1.4 }) },
  walk_carpet_onto_glass: { seconds: 10, surface: 'carpet', indoor: true, glass: [4, 7], at: () => ({ speed: 1.4 }) },
  creep_over_glass: { seconds: 10, surface: 'wood', indoor: true, glass: [3, 8], at: () => ({ speed: 0.8, crouch: 0.8 }) },
  walk_over_drain_grate: { seconds: 8, surface: 'metal', at: () => ({ speed: 1.55 }) },
  walk_male_after_run: { seconds: 20, surface: 'concrete', voice: 'm', at: (t) => (t < 8 ? { speed: 3.4, sprinting: true } : { speed: 1.55 }) },
};

/** Render one scene. `bed`: the street's wind bed under it (1 = as in play; 0 = the body alone). */
export async function renderBody(name: string, bed = 1): Promise<Rendered> {
  const sc = SCENES[name]; if (!sc) throw new Error(`no scene ${name}`);
  const ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * SR), SR), master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.22; const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
  master.gain.value = toGain(defaultSettings().audio.master); master.connect(comp); comp.connect(lim); lim.connect(ctx.destination);   // as AudioEngine's master, at the default volume
  const verb = ctx.createConvolver(); verb.buffer = sc.indoor ? buildRoomIR(ctx) : buildReverbIR(ctx); const ret = ctx.createGain(); ret.gain.value = sc.indoor ? 0.75 : 0.9; verb.connect(ret); ret.connect(master);
  const lv = toGain(defaultSettings().audio.ambience), bus = (): { dry: AudioNode; wet: AudioNode } => { const dry = ctx.createGain(), wet = ctx.createGain(); dry.gain.value = wet.gain.value = lv; dry.connect(master); wet.connect(verb); return { dry, wet }; };
  let T = 0; const host: AudioHost = { ctx, buses: { ui: bus(), ambience: bus(), music: bus() }, get now() { return T; }, running: true };
  if (bed > 0) { const amb = new Ambience(host, mulberry32(5)); amb.start(); amb.set({ presence: bed * (sc.indoor ? 0.35 : 1), wind: sc.indoor ? 0.4 : 1, hum: 0.5, rumble: 0 }, 0.001, 0); }
  const body = new PlayerSound(host, 4242); body.setVoice(sc.voice ?? 'f');
  const banks = ['step_asphalt', 'step_concrete', 'run_hard', 'step_grass', 'step_gravel', 'run_gravel', 'step_wood', 'step_hollow', 'sneak_hard', 'step_tile', 'leaves', 'cloth', 'land', 'heart', 'gasp_f',
    ...['calm', 'heavy', 'panic'].map((k) => `breath_${sc.voice ?? 'f'}_${k}`), 'breath_m_panic'];
  await Promise.all(banks.map((b) => body.sfx.load(b)));
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.45; l.positionZ.value = 0; l.forwardZ.value = -1;
  const dt = 1 / 60; let phase = 0, foot: 0 | 1 = 0, lastSpeed = 0;
  for (; T < sc.seconds - 0.5; T += dt) {
    const s = sc.at(T), sprint = !!s.sprinting, stride = FOOTSTEPS.walk < s.speed ? 1.05 : 0.72;
    for (const j of sc.jumps ?? []) { if (T < j && T + dt >= j) body.takeoff(sc.surface); if (T < j + 0.5 && T + dt >= j + 0.5) body.land(sc.surface, 1); }
    for (const f of sc.frights ?? []) if (T < f && T + dt >= f) body.startle();
    const airborne = (sc.jumps ?? []).some((j) => T >= j && T < j + 0.5);
    if (!airborne) { phase += s.speed * dt / stride; if (phase >= 1) { phase -= 1; foot = foot ? 0 : 1; body.step(foot, sc.surface, s.speed, sprint, s.crouch ?? 0, false, !!sc.glass && T >= sc.glass[0] && T < sc.glass[1]); } }
    body.frame(dt, { x: 0, y: 0, z: 0, yaw: 0, indoor: sc.indoor ? 1 : 0, effort: sprint ? 1 : s.speed > 2.3 ? 0.6 : s.speed > 0.25 ? 0.15 : 0, fear: s.fear ?? 0, hiding: !!s.hiding, near: !!s.near, alive: true }, sc.surface, s.speed);
    lastSpeed = s.speed;
  }
  void lastSpeed;
  return take(await ctx.startRendering());
}
