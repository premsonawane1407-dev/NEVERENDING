/**
 * Her sounds rendered offline as scenes, for listening (tools/audio/her-render.mjs): the real AudioEngine on an OfflineAudioContext with the street's
 * bed, and HerSound, Stinger and ThingSounds driven every 50 ms by suspending the render, as HuntHost drives them in play.
 */
import { AudioEngine } from '../AudioEngine';
import { Ambience } from '../Ambience';
import { SfxBank } from '../SfxBank';
import { mulberry32 } from '../rng';
import { take, type Rendered } from '../offline';
import { defaultSettings } from '../../core/Settings';
import type { Mind } from '../../hunt/Perception';
import { HerSound, type Cover } from './HerSound';
import { HER_BANKS, HUM } from './HerVoice';
import { MEMORY_LINE, PLEAD } from './HerSpeech';
import { STING_BANKS, Stinger, type StingKind } from './Stinger';
import { WeepSound } from './WeepSound';
import { THING_BANKS, ThingSounds, type BlockSound, type WindowSound } from './ThingSounds';

interface Her { x: number; z: number; speed: number; mind: Mind; surface: string }
export interface HerScene {
  seconds: number; indoor: number; cover?: Cover;
  /** where she is and what she is doing at t */ her?: (t: number) => Her | null;
  /** one-shots: [t, what] */ at?: Array<[number, string]>;
  /** her weeping (WeepSound): where she weeps and how disturbed she is at t; the hush and the rising are one-shots `hush`, `rise` */ weep?: (t: number) => { x: number; z: number; meter: number };
  /** hidden: the street falls away as she comes near (as HuntHost does) */ hidden?: boolean;
  /** no street bed (to measure her alone) */ quiet?: boolean;
}
const lerp = (a: number, b: number, k: number): number => a + (b - a) * Math.max(0, Math.min(1, k));
export const HER_SCENES: Record<string, HerScene> = {
  she_wanders_past: { seconds: 22, indoor: 0, her: (t) => ({ x: lerp(-16, 16, t / 22), z: -7, speed: 1.3, mind: 'wandering', surface: 'asphalt' }) },
  she_hums_far_off: { seconds: 16, indoor: 0, her: (t) => ({ x: lerp(-22, -10, t / 16), z: -24, speed: 1.1, mind: 'wandering', surface: 'grass' }), at: [[1.5, 'hum']] },
  she_searches_a_house: { seconds: 24, indoor: 1, her: (t) => ({ x: 3 * Math.sin(t * 0.35), z: -3 - 2 * Math.cos(t * 0.35), speed: t < 5 ? 0 : 0.9, mind: t < 5 ? 'suspicious' : t < 11 ? 'investigating' : 'searching', surface: 'wood' }) },
  the_charge: { seconds: 12, indoor: 0, her: (t) => (t < 2 ? { x: 0, z: -26, speed: 0, mind: 'stalking', surface: 'asphalt' } : { x: 0, z: lerp(-26, -2, (t - 2) / 7), speed: t < 9 ? 3.8 : 0, mind: t < 9 ? 'pursuing' : 'attacking', surface: 'asphalt' }), at: [[2, 'seen'], [9.3, 'swing']] },
  hiding_she_comes_and_goes: { seconds: 30, indoor: 1, cover: 'cupboard', hidden: true, her: (t) => {
    const z = t < 9 ? lerp(-10, -1.6, t / 9) : t < 15 ? -1.6 : lerp(-1.6, -12, (t - 15) / 10); return { x: 1, z, speed: t < 9 || (t > 15 && t < 25) ? 1.0 : 0, mind: 'searching', surface: 'wood' }; } },
  found_in_the_cupboard: { seconds: 14, indoor: 1, cover: 'cupboard', hidden: true, her: (t) => ({ x: 0.5, z: lerp(-7, -1.2, t / 6), speed: t < 6 ? 1.0 : 0, mind: t < 7 ? 'investigating' : 'attacking', surface: 'wood' }), at: [[7.5, 'found']] },
  three_stings: { seconds: 26, indoor: 0, at: [[3, 'seen'], [7, 'seen'], [17, 'close']] },
  struck_by_a_door: { seconds: 9, indoor: 1, her: (t) => ({ x: 0, z: -2.5, speed: 0, mind: t < 1.5 ? 'pursuing' : t < 6 ? 'recovering' : 'searching', surface: 'wood' }), at: [[1.5, 'shove']] },
  thrown_things: { seconds: 16, indoor: 1, at: [[1, 'throw:standing_picture_frame_01'], [4, 'throw:vintage_electric_kettle'], [7, 'throw:pot_enamel_01'], [10, 'throw:alarm_clock_01'], [13, 'throw:wooden_candlestick']] },
  weeping_then_the_silence: { seconds: 30, indoor: 0, weep: (t) => ({ x: -2, z: lerp(-24, -3, t / 21), meter: Math.max(0, Math.min(1, (t - 15) / 6)) }), at: [[0.2, 'weep'], [21, 'hush'], [22.4, 'rise'], [22.6, 'seen']] },
  weeping_alone: { seconds: 12, indoor: 0, quiet: true, weep: () => ({ x: -1, z: -3, meter: 0 }), at: [[0.2, 'weep']] },
  out_of_a_window: { seconds: 8, indoor: 1, at: [[0.5, 'window:open'], [4, 'window:out']] },
  // her few words (HerSpeech.ts)
  where_are_you: { seconds: 22, indoor: 0, her: (t) => ({ x: -9 + 4 * Math.sin(t * 0.2), z: -10 + 3 * Math.cos(t * 0.25), speed: 0.9, mind: 'searching', surface: 'asphalt' }) },
  i_know_youre_here: { seconds: 22, indoor: 1, cover: 'cupboard', hidden: true, her: (t) => { const z = t < 6 ? lerp(-10, -3.5, t / 6) : -3.5 + 0.6 * Math.sin(t * 0.6); return { x: 1 + 0.8 * Math.sin(t * 0.4), z, speed: t < 6 ? 1.0 : 0.5, mind: 'searching', surface: 'wood' }; } },
  dont_be_afraid: { seconds: 16, indoor: 0, her: (t) => ({ x: 1, z: lerp(-10, -3.5, t / 16), speed: 0.7, mind: 'stalking', surface: 'asphalt' }) },
  weeping_please: { seconds: 30, indoor: 0, weep: () => ({ x: -1.5, z: -5, meter: 0 }), at: [[0.2, 'weep'], [3, 'plead']] },
  escape_ending_please: { seconds: 6.4, indoor: 0, weep: () => ({ x: 6, z: -15, meter: 0 }), at: [[0.05, 'weep'], [0.05, 'plead:escape']] },
  memory_yes: { seconds: 4, indoor: 1, quiet: true, at: [[0.3, 'memory']] },
  a_blocked_door_gives: { seconds: 14, indoor: 1, at: [[0.5, 'block:block'], [4, 'block:shove'], [6.5, 'block:shove'], [9, 'block:shove'], [11.5, 'block:gave']] },
};

export async function renderHer(name: string): Promise<Rendered & { log: unknown }> {
  const sc = HER_SCENES[name]; if (!sc) throw new Error(`no scene ${name}`);
  const SR = 44100, ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * SR), SR), engine = new AudioEngine(defaultSettings().audio, ctx as unknown as AudioContext);
  Object.defineProperty(engine, 'running', { get: () => true });                           // (offline the context reads 'suspended' at each step)
  engine.setSpace(sc.indoor, 0.001);
  const bed = new Ambience(engine, mulberry32(5)); if (!sc.quiet) bed.start(); bed.set({ presence: 1, wind: 1, hum: 0.5, rumble: 0 }, 0.001, 0);
  const sfx = new SfxBank(ctx, mulberry32(7)); await Promise.all([...HER_BANKS, ...STING_BANKS, ...THING_BANKS, 'creak', 'her_sob'].map((b) => sfx.load(b)));
  const her = new HerSound(engine, sfx, 31), sting = new Stinger(engine, sfx, 32), things = new ThingSounds(engine, sfx, 33), weep = new WeepSound(engine, sfx, 34);
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.45; l.positionZ.value = 0; l.forwardZ.value = -1;
  const dt = 0.05; let t = 0, stepIn = 0, duck = 1;
  const tick = (): void => {
    const h = sc.her?.(t) ?? null;
    if (h) {
      const d = Math.hypot(h.x, h.z); her.at(h.x, 0, h.z, sc.cover ?? 'none'); her.frame(dt, h.mind, d, 999, !!sc.hidden);
      if (h.speed > 0.2) { stepIn -= dt; if (stepIn <= 0) { stepIn = 0.75 / (0.75 + 0.35 * h.speed); her.step(h.speed, h.surface); } } else stepIn = 0.1;
      if (sc.hidden && !sting.holding) { const want = d < 9 ? 0.15 + 0.85 * Math.max(0, Math.min(1, (d - 2.5) / 6.5)) : 1; if (Math.abs(want - duck) > 0.03) { duck = want; engine.setStreetDuck(duck, 0.8); } }
    }
    const w = sc.weep?.(t); if (w) { weep.at(w.x, 0, w.z, false); weep.frame(dt, w.meter); }
    for (const [at, what] of sc.at ?? []) if (t >= at && !done.has(at + what)) { done.add(at + what);
      const [k, arg] = what.split(':');
      if (k === 'weep') weep.weep(); else if (k === 'plead') weep.plead(arg === 'escape' ? PLEAD.escape : 0); else if (k === 'memory') her.remembered(MEMORY_LINE.bank, MEMORY_LINE.db, 0); else if (k === 'hush') weep.hush(); else if (k === 'rise') weep.risen();
      else if (k === 'seen' || k === 'close' || k === 'found') sting.play(k as StingKind, k === 'found' ? () => her.shout('her_growl') : k === 'close' ? () => her.shout('her_hiss', -2) : undefined);
      else if (k === 'swing') her.effort('swing');
      else if (k === 'shove') { her.effort('shove'); things.block('shove', 0.8, 1, -2, false); }
      else if (k === 'hum') her.shout('her_hum', HUM.db);
      else if (k === 'throw') { things.thrown(); const m = arg!; pending.push([t + 0.8, () => things.land(m, 2.5, 0.1, -6, 0.9, false)]); }
      else if (k === 'window') things.window(arg as WindowSound, 0.3, 1.1, -0.6);
      else if (k === 'block') things.block(arg as BlockSound, -1, 1, -3, false);
    }
    for (let i = pending.length - 1; i >= 0; i--) if (t >= pending[i]![0]) { pending[i]![1](); pending.splice(i, 1); }
    sting.frame(dt); bed.update(dt);
  };
  const pending: Array<[number, () => void]> = []; const done = new Set<string>();
  const chain = (at: number): void => { if (at >= sc.seconds - 0.1) return; void ctx.suspend(at).then(() => { t = at; tick(); chain(+(at + dt).toFixed(3)); void ctx.resume(); }); };
  chain(dt);
  const r = take(await ctx.startRendering());
  return { ...r, log: { her: her.counts, said: her.voice.said, words: her.voice.speech.said, stings: sting.log, things: things.counts, weep: weep.counts } };
}
