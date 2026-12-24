/**
 * The sound of the opening, as data: a time-ordered list of events computed from the same plan as the picture (IntroShots), so what you hear can never drift
 * from what you see. No audio and no DOM in here: the live director plays the events as its clock passes them, the offline renderer plays them all into a
 * file (src/audio/offline.ts), and the unit tests read them directly.
 *
 * Events:  sound  = a one-shot from synth.ts      lamp = a street lamp comes on / flickers out (the spatial hum + strike follow it)
 *          bed    = move a layer of the ambience bed (wind, hum, rumble) to a new level
 */
import type { SoundName } from '../audio/synth';
import type { AmbienceLevels } from '../audio/Ambience';
import { lampEdges, outageEdges, type IntroPlan } from './IntroShots';

export type IntroEvent =
  | { t: number; kind: 'sound'; name: SoundName; bus: 'ui' | 'ambience'; value?: number; gain?: number }
  | { t: number; kind: 'lamp'; lamp: number; lit: boolean }
  | { t: number; kind: 'bed'; levels: Partial<AmbienceLevels>; tc: number };

/** The mains hum of the wires when every lamp is lit, 0..1 of the hum layer. */
export const HUM_FULL = 0.55;

export function buildIntroScript(plan: IntroPlan, lampCount: number, outageRank: readonly number[] = []): IntroEvent[] {
  const ev: IntroEvent[] = [], calm = plan.reduceMotion, [g0, g1] = plan.glide, letters = plan.letterAt.length;
  const push = (e: IntroEvent): void => { ev.push(e); };
  // the bed comes up out of silence while the screen is still black
  push({ t: 0, kind: 'bed', levels: { presence: 1, wind: 1, hum: 0, rumble: 0 }, tc: calm ? 1.2 : 2.2 });
  // every lamp: its ignition and flicker edges, and the hum of the wires growing as the street lights up
  const lastOn: number[] = [];
  for (let k = 0; k < lampCount; k++) { const e = lampEdges(plan, k, lampCount); for (const x of e) push({ t: x.t, kind: 'lamp', lamp: k, lit: x.lit }); lastOn.push(e.at(-1)!.t); for (const x of outageEdges(plan, outageRank[k] ?? -1)) push({ t: x.t, kind: 'lamp', lamp: k, lit: x.lit }); }
  [...lastOn].sort((a, b) => a - b).forEach((t, i) => push({ t, kind: 'bed', levels: { hum: HUM_FULL * ((i + 1) / lampCount) }, tc: 1.4 }));
  // the dark walking toward you: the wind drops and the wires fall quiet as the lamps ahead go out, and the street breathes again when they are back
  const ranks = outageRank.filter((r) => r >= 0).length;
  if (plan.outage && ranks > 0) { const o = plan.outage; push({ t: o.at - 0.45, kind: 'bed', levels: { hum: HUM_FULL * 0.3, wind: 0.5 }, tc: 0.5 }); push({ t: o.backAt + (ranks - 1) * o.backStep + 0.7, kind: 'bed', levels: { hum: HUM_FULL, wind: 1.2 }, tc: 1.8 }); }
  // the camera's own weight: a deep rumble and a little more wind while it travels
  if (!calm) {
    push({ t: g0 - 0.2, kind: 'bed', levels: { rumble: 0.8, wind: 1.2 }, tc: 2.2 });
    push({ t: g1 - 3.0, kind: 'bed', levels: { rumble: 0, wind: 1 }, tc: 3.0 });
  }
  // bars slide away
  push({ t: plan.bars.out[0], kind: 'sound', name: 'open', bus: 'ui', gain: 0.4 });
  // the title: each letter catches like a tube (two ticks while it flickers, one if flashing is reduced), under a rising tone that breaks on a deep boom
  const riserAt = plan.title[0] - 0.4, boomAt = plan.title[1] - 0.2;
  push({ t: riserAt, kind: 'sound', name: 'riser', bus: 'ui', value: boomAt - riserAt });
  plan.letterAt.forEach((at, i) => {
    const v = letters > 1 ? i / (letters - 1) : 0;
    if (plan.reducedFlashing || calm) push({ t: at, kind: 'sound', name: 'letterTick', bus: 'ui', value: v, gain: 0.5 });
    else { push({ t: at, kind: 'sound', name: 'letterTick', bus: 'ui', value: v }); push({ t: at + 0.106, kind: 'sound', name: 'letterTick', bus: 'ui', value: v, gain: 0.6 }); }
  });
  push({ t: boomAt, kind: 'sound', name: 'boom', bus: 'ui' });
  // tagline, then the five menu items, each with a soft tick as it appears
  push({ t: plan.tagline[0], kind: 'sound', name: 'hover', bus: 'ui', gain: 0.4 });
  for (let i = 0; i < 5; i++) push({ t: plan.menu[0] + i * 0.14, kind: 'sound', name: 'hover', bus: 'ui', gain: 0.3 });
  // the first human sound
  push({ t: plan.breath[0] + 1.0, kind: 'sound', name: 'breath', bus: 'ui' });
  return ev.sort((a, b) => a.t - b.t);
}

/** The bed as it stands when the opening is over (also what a skipped opening jumps to). */
export const BED_AT_REST: AmbienceLevels = { presence: 1, wind: 1, hum: HUM_FULL, rumble: 0 };
