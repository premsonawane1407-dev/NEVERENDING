/**
 * The torch's sounds rendered without speakers (TorchSound.ts, fx/TorchFault.ts), for the owner to hear and for the checks (tools/audio/torch-render.mjs):
 * the live engine in an OfflineAudioContext with the street's bed under it, the torch in the right hand where the first-person view holds it.
 */
import { AudioEngine } from '../AudioEngine';
import { Ambience } from '../Ambience';
import { SfxBank } from '../SfxBank';
import { mulberry32 } from '../rng';
import { take, type Rendered } from '../offline';
import { defaultSettings } from '../../core/Settings';
import { TORCH_BANKS, TorchSound } from './TorchSound';
import { TorchFault } from '../../fx/TorchFault';

export interface TorchScene { seconds: number; indoor: number; at: Array<[number, 'press' | 'flicker' | 'dies' | 'reseat']>; /** the slap is left to the body, or the switch is clicked */ reduced?: boolean }
export const TORCH_SCENES: Record<string, TorchScene> = {
  torch_on_then_off: { seconds: 6, indoor: 0, at: [[1, 'press'], [4, 'press']] },
  torch_flickers_on_a_jolt: { seconds: 5, indoor: 0, at: [[1, 'flicker']] },
  torch_dies_and_is_slapped: { seconds: 9, indoor: 0.3, at: [[1, 'dies']] },
  torch_dies_and_is_clicked: { seconds: 6, indoor: 1, at: [[1, 'dies'], [2.6, 'reseat']] },
};

export async function renderTorch(name: string): Promise<Rendered & { log: unknown }> {
  const sc = TORCH_SCENES[name]; if (!sc) throw new Error(`no scene ${name}`);
  const SR = 44100, ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * SR), SR), engine = new AudioEngine(defaultSettings().audio, ctx as unknown as AudioContext);
  Object.defineProperty(engine, 'running', { get: () => true });
  engine.setSpace(sc.indoor, 0.001);
  const bed = new Ambience(engine, mulberry32(5)); bed.start(); bed.set({ presence: 1 - 0.6 * sc.indoor, wind: 1, hum: 0.5, rumble: 0 }, 0.001, 0);
  const sfx = new SfxBank(ctx, mulberry32(7)); await Promise.all(TORCH_BANKS.map((b) => sfx.load(b)));
  const torch = new TorchSound(engine, sfx, 71), fault = new TorchFault(mulberry32(13)); fault.reducedFlashing = !!sc.reduced;
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.45; l.positionZ.value = 0; l.forwardZ.value = -1;
  const dt = 1 / 60; let t = 0; const done = new Set<number>(), beam: number[] = [];
  const tick = (): void => {
    torch.at(0.13, 1.33, -0.2);
    for (const [at, what] of sc.at) if (t >= at && !done.has(at)) { done.add(at);
      if (what === 'press') torch.press(); else if (what === 'reseat') { fault.reseat(); torch.reseat(); } else fault.start(what === 'dies');
    }
    fault.update(dt); for (const e of fault.drain()) torch.fault(e); beam.push(fault.beam); bed.update(dt);
  };
  const chain = (at: number): void => { if (at >= sc.seconds - 0.1) return; void ctx.suspend(at).then(() => { t = at; tick(); chain(+(at + dt).toFixed(4)); void ctx.resume(); }); };
  chain(dt);
  const r = take(await ctx.startRendering());
  return { ...r, log: { torch: torch.counts, faults: fault.count, darkest: Math.min(...beam), last: beam[beam.length - 1] } };
}
