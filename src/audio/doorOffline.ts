/**
 * The doors' sounds rendered without speakers (DoorAudio.ts), for the owner to hear and for the checks (tools/audio/door-render.mjs): the live engine
 * in an OfflineAudioContext, in a room's reverb, a door 2 m in front. Each scene can be rendered with the recordings or with the built stand-ins, so
 * the two can be compared for level.
 */
import { AudioEngine } from './AudioEngine';
import { Ambience } from './Ambience';
import { SfxBank } from './SfxBank';
import { mulberry32 } from './rng';
import { take, type Rendered } from './offline';
import { defaultSettings } from '../core/Settings';
import { DOOR_BANKS, DoorAudio } from './DoorAudio';
import type { DoorSound } from '../world/interiors/Door';

export interface DoorScene { seconds: number; indoor: number; outer: boolean; at: Array<[number, DoorSound, number]> }
/** the levels are the ones the doors give (world/interiors/Door.ts) */
export const DOOR_SCENES: Record<string, DoorScene> = {
  door_opened_then_shut: { seconds: 5, indoor: 1, outer: false, at: [[0.5, 'creak', 0.25], [3, 'close', 0.22]] },
  front_door_opened_then_shut: { seconds: 5, indoor: 0.5, outer: true, at: [[0.5, 'open', 0.35], [3, 'close', 0.3]] },
  door_drifts_open: { seconds: 6, indoor: 1, outer: false, at: [[0.5, 'drift', 0.32]] },
  door_slammed: { seconds: 4, indoor: 1, outer: false, at: [[0.5, 'slam', 0.85]] },
  locked_then_unlocked: { seconds: 5, indoor: 1, outer: true, at: [[0.5, 'rattle', 0.45], [2.4, 'unlock', 0.15], [3.4, 'open', 0.35]] },
};

export async function renderDoor(name: string, built = false): Promise<Rendered & { log: unknown }> {
  const sc = DOOR_SCENES[name]; if (!sc) throw new Error(`no scene ${name}`);
  const SR = 44100, ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * SR), SR), engine = new AudioEngine(defaultSettings().audio, ctx as unknown as AudioContext);
  Object.defineProperty(engine, 'running', { get: () => true });
  engine.setSpace(sc.indoor, 0.001);
  const bed = new Ambience(engine, mulberry32(5)); bed.start(); bed.set({ presence: 1 - 0.6 * sc.indoor, wind: 1, hum: 0.5, rumble: 0 }, 0.001, 0);
  const sfx = new SfxBank(ctx, mulberry32(7), undefined, built ? null : undefined); if (!built) await Promise.all(DOOR_BANKS.map((b) => sfx.load(b)));
  const doors = new DoorAudio(engine, sfx);
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.6; l.positionZ.value = 0; l.forwardZ.value = -1;
  const dt = 1 / 60; let t = 0; const done = new Set<number>();
  const tick = (): void => { for (const [at, what, loud] of sc.at) if (t >= at && !done.has(at)) { done.add(at); doors.play(what, loud, sc.outer, 0.3, 1.1, -2); } bed.update(dt); };
  const chain = (at: number): void => { if (at >= sc.seconds - 0.1) return; void ctx.suspend(at).then(() => { t = at; tick(); chain(+(at + dt).toFixed(4)); void ctx.resume(); }); };
  chain(dt);
  const r = take(await ctx.startRendering());
  return { ...r, log: { ...doors.counts } };
}
