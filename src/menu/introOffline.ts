/** The whole sound of the opening rendered offline, for measuring and for the sound lab (tools/menu). Not part of the game bundle. */
import { Ambience, LampVoices } from '../audio/Ambience';
import { offlineHost, take, type Rendered } from '../audio/offline';
import { mulberry32 } from '../audio/rng';
import { buildIntroScript } from './IntroScript';
import type { IntroPlan } from './IntroShots';
import { scheduleScript } from './scheduleScript';

/** Where the sound lab and the offline render stand the street lamps: on the right of a straight road, 38 m apart, the FARTHEST first (lamp 0), the nearest 24 m ahead. */
export function labLampPositions(n: number): Array<[number, number, number]> { return Array.from({ length: n }, (_, k) => [3.8, 5.2, -(24 + 38 * (n - 1 - k))] as [number, number, number]); }

/** The whole sound of an opening, rendered offline (static listener at the origin facing -z). */
export async function renderIntro(plan: IntroPlan, lampCount: number, seconds = plan.duration + 3): Promise<Rendered> {
  const { ctx, host } = offlineHost(seconds);
  const ambience = new Ambience(host, mulberry32(5)); ambience.start(); ambience.set({ presence: 0, wind: 0, hum: 0, rumble: 0 }, 0.001, 0);
  const lamps = new LampVoices(host, mulberry32(6)); for (const [x, y, z] of labLampPositions(lampCount)) lamps.add(x, y, z);
  const l = ctx.listener; l.positionX.value = 0; l.positionY.value = 1.5; l.positionZ.value = 0; l.forwardX.value = 0; l.forwardY.value = 0; l.forwardZ.value = -1;
  scheduleScript(host, buildIntroScript(plan, lampCount), 0.05, { ambience, lamps, rng: mulberry32(7) });
  return take(await ctx.startRendering());
}
