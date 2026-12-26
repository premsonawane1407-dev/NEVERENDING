/**
 * The revolver's sounds rendered without speakers (src/audio/GunSound.ts), for the owner to hear and for the checks (tools/audio/gun-render.mjs):
 * the live engine (its buses, room and street reverb, compressor and the ears' deafening) in an OfflineAudioContext, with the street's bed, and her
 * steps after a shot so that the muffling can be heard on them.
 */
import { AudioEngine } from '../AudioEngine';
import { Ambience } from '../Ambience';
import { SfxBank } from '../SfxBank';
import { mulberry32 } from '../rng';
import { take, type Rendered } from '../offline';
import { defaultSettings } from '../../core/Settings';
import { HerSound } from '../her/HerSound';
import { HER_BANKS } from '../her/HerVoice';
import { GUN_BANKS, GunSound } from '../GunSound';

export interface GunScene { seconds: number; indoor: number; at: Array<[number, string]>; /** her walking past from this time, 7 m off */ herFrom?: number }
export const GUN_SCENES: Record<string, GunScene> = {
  shot_on_the_street: { seconds: 12, indoor: 0, at: [[1, 'shot']], herFrom: 2 },
  shot_in_a_room: { seconds: 14, indoor: 1, at: [[1, 'shot']], herFrom: 2 },
  shot_on_the_street_bed_only: { seconds: 10, indoor: 0, at: [[1, 'shot']] },
  shot_in_a_room_bed_only: { seconds: 12, indoor: 1, at: [[1, 'shot']] },
  two_shots_then_empty: { seconds: 8, indoor: 0.5, at: [[0.8, 'shot'], [2.6, 'shot'], [4.6, 'dry'], [5.6, 'dry']] },
  cock_and_fire: { seconds: 6, indoor: 0, at: [[0.6, 'cock'], [1.8, 'shot']] },
  check_then_reload: { seconds: 11, indoor: 1, at: [[0.5, 'open'], [1.6, 'close'], [3, 'open'], [4.2, 'eject'], [5.6, 'round'], [6.8, 'round'], [8.2, 'close']] },
};

export async function renderGun(name: string): Promise<Rendered & { log: unknown }> {
  const sc = GUN_SCENES[name]; if (!sc) throw new Error(`no scene ${name}`);
  const SR = 44100, ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * SR), SR), engine = new AudioEngine(defaultSettings().audio, ctx as unknown as AudioContext);
  Object.defineProperty(engine, 'running', { get: () => true });
  engine.setSpace(sc.indoor, 0.001);
  const bed = new Ambience(engine, mulberry32(5)); bed.start(); bed.set({ presence: 1, wind: 1, hum: 0.5, rumble: 0 }, 0.001, 0);
  const sfx = new SfxBank(ctx, mulberry32(7)); await Promise.all([...GUN_BANKS, ...HER_BANKS].map((b) => sfx.load(b)));
  const gun = new GunSound(engine, 41, sfx), her = new HerSound(engine, sfx, 31);
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.45; l.positionZ.value = 0; l.forwardZ.value = -1;
  const dt = 0.05; let t = 0, stepIn = 0; const done = new Set<number>();
  const tick = (): void => {
    if (sc.herFrom !== undefined && t >= sc.herFrom) {
      const x = -6 + (t - sc.herFrom) * 1.1, z = -7; her.at(x, 0, z, 'none'); her.frame(dt, 'searching', Math.hypot(x, z), 999);
      stepIn -= dt; if (stepIn <= 0) { stepIn = 0.62; her.step(1.1, 'asphalt'); }
    }
    for (const [at, what] of sc.at) if (t >= at && !done.has(at)) { done.add(at);
      if (what === 'shot') gun.shot(sc.indoor); else if (what === 'dry') gun.dry(); else if (what === 'cock') gun.cock(); else if (what === 'eject') { gun.eject(); gun.casings(4); }
      else if (what === 'open' || what === 'close' || what === 'round') gun.mech(what);
    }
    bed.update(dt);
  };
  const chain = (at: number): void => { if (at >= sc.seconds - 0.1) return; void ctx.suspend(at).then(() => { t = at; tick(); chain(+(at + dt).toFixed(3)); void ctx.resume(); }); };
  chain(dt);
  const r = take(await ctx.startRendering());
  return { ...r, log: { gun: gun.counts, her: her.counts } };
}
