/**
 * How the one you play is shaded in each light. The values were measured against the street behind them (screenshots with them marked out): untouched, a white top
 * by moonlight came out two to four times as bright as its surroundings and looked lit from inside, and in a blackout they disappeared altogether.
 * `ambient` is the environment's character level: 1 dusk and day, 0.25 moonlight, 0.05 blackout (the dusk-to-night cycle passes through everything between).
 */
export interface BodyLook { /** cool fill in the shadows */ fill: number; /** edge light */ rim: number; /** how much of their pale colours is left (1 = all) */ tint: number }

const DUSK: BodyLook = { fill: 2.4, rim: 0.28, tint: 1 };
const NIGHT: BodyLook = { fill: 1.6, rim: 0.45, tint: 0.36 }, NIGHT_DARK: BodyLook = { fill: 1.6, rim: 0.45, tint: 0.29 };
/** with the torch on there is light coming back off the ground; without it only the faintest edge */
const BLACKOUT_LIT: BodyLook = { fill: 8, rim: 2, tint: 1 }, BLACKOUT_DARK: BodyLook = { fill: 6, rim: 1.6, tint: 1 };

const mix = (a: BodyLook, b: BodyLook, k: number): BodyLook => ({ fill: a.fill + (b.fill - a.fill) * k, rim: a.rim + (b.rim - a.rim) * k, tint: a.tint + (b.tint - a.tint) * k });
const between = (v: number, lo: number, hi: number): number => Math.max(0, Math.min(1, Math.log(Math.max(v, 1e-3) / lo) / Math.log(hi / lo)));

/** `lamp`: 0 away from any lit streetlamp .. 1 standing under one, where the lamp does the work and nothing is darkened */
export function bodyLook(ambient: number, torchOn: boolean, lamp = 0): BodyLook {
  const night = torchOn ? NIGHT : NIGHT_DARK;
  const out = ambient >= 0.25 ? mix(night, DUSK, between(ambient, 0.25, 1)) : mix(torchOn ? BLACKOUT_LIT : BLACKOUT_DARK, night, between(ambient, 0.05, 0.25));
  out.tint += (1 - out.tint) * Math.max(0, Math.min(1, lamp)) * 0.9;
  return out;
}

/** how much a surface needs darkening by night, from the brightness of its colours (linear): dark cloth none, pale skin and white cotton all of it */
export const paleness = (brightness: number): number => { const t = Math.max(0, Math.min(1, (brightness - 0.04) / 0.26)); return t * t * (3 - 2 * t); };
