/**
 * The town's sounds rendered offline as scenes, for listening (tools/audio/town-render.mjs): the real AudioEngine (its street path, walls and reverbs) on an
 * OfflineAudioContext, the street's bed, and TownSounds forced to play one kind, driven every 50 ms by suspending the render.
 */
import { AudioEngine } from '../AudioEngine';
import { Ambience } from '../Ambience';
import { SfxBank } from '../SfxBank';
import { mulberry32 } from '../rng';
import { take, type Rendered } from '../offline';
import { defaultSettings } from '../../core/Settings';
import { TOWN_BANKS, TownSounds, type TownKind, type TownSituation } from './TownSounds';

export interface TownScene { seconds: number; kind: TownKind; at: number | number[]; indoor: number; walk?: (t: number) => boolean; house?: boolean; window?: boolean }
export const TOWN_SCENES: Record<string, TownScene> = {
  street_then_silence: { seconds: 26, kind: 'silence', at: 4, indoor: 0 },
  inside_a_house_settling: { seconds: 22, kind: 'settle', at: [3, 9, 15], indoor: 1 },
  passing_a_house: { seconds: 14, kind: 'house', at: 3, indoor: 0, house: true },
  steps_behind_you: { seconds: 18, kind: 'follow', at: 1, indoor: 0, walk: (t) => t < 11 },
  breath_at_a_window: { seconds: 16, kind: 'window', at: 2, indoor: 0, window: true },
};

export async function renderTown(name: string): Promise<Rendered> {
  const sc = TOWN_SCENES[name]; if (!sc) throw new Error(`no scene ${name}`);
  const SR = 44100, ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * SR), SR), engine = new AudioEngine(defaultSettings().audio, ctx as unknown as AudioContext);
  Object.defineProperty(engine, 'running', { get: () => true });                           // (offline the context reads 'suspended' at each step)
  engine.setSpace(sc.indoor, 0.001);
  const bed = new Ambience(engine, mulberry32(5)); bed.start(); bed.set({ presence: 1, wind: 1, hum: 0.5, rumble: 0 }, 0.001, 0);
  const sfx = new SfxBank(ctx, mulberry32(7)); await Promise.all([...TOWN_BANKS, 'step_asphalt', 'step_concrete'].map((b) => sfx.load(b)));
  const town = new TownSounds(engine, sfx, 99), D = town.director;
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.45; l.positionZ.value = 0; l.forwardZ.value = -1;
  const dt = 0.05; let t = 0, walked = 0, lastStep = 0, x = 0;
  const tick = (): void => {
    const walking = sc.walk?.(t) ?? false; if (walking) { x -= 1.4 * dt; walked += 1.4 * dt; }
    for (const at of Array.isArray(sc.at) ? sc.at : [sc.at]) if (t >= at && t < at + dt) { D.forced = sc.kind; D.t = 1e4; D.busy = false; }
    const view = { x: 0, y: 0, z: x, fx: 0, fz: -1, speed: walking ? 1.4 : 0, surface: 'asphalt' as const };
    if (walking && walked - lastStep >= 0.72) { lastStep = walked; town.playerStep(view); }
    const s: TownSituation = { indoor: sc.indoor, calm: true, walking, house: sc.house ? { id: 'h', x: 7, y: 0, z: -2, d: 6 } : null, window: sc.window ? { id: 'w', x: 1.6, y: 1.3, z: -0.5, nx: -1, nz: 0, d: 1.7 } : null };
    town.frame(dt, view, s); bed.update(dt);
  };
  const chain = (at: number): void => { if (at >= sc.seconds - 0.1) return; void ctx.suspend(at).then(() => { t = at; tick(); chain(+(at + dt).toFixed(3)); void ctx.resume(); }); };
  chain(dt);
  return take(await ctx.startRendering());
}
