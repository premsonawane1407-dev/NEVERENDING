/**
 * The motion of the curtain in the lit upstairs window: a panel of cloth hung from a rod across the top of the window, pinned along one side, lifted out of the window and swung
 * sideways by the wind. Pure (no three.js): `curtainPoint` says where one point of the cloth is, so a test can check that it behaves like cloth (the rod does not move, the hem and
 * the free edge move most, a stronger wind moves it more, nothing jumps) and the mesh just asks for every vertex each frame.
 *
 * Frame of the window (metres): x along the window's width from the pinned side, y up with 0 at the rod, z out of the window (toward the street).
 */
export const CURTAIN = {
  /** vertices across and down */
  cols: 8, rows: 14,
  /** the part of the window's width the curtain covers, from the pinned side */
  cover: 0.5,
  /** how far past the window's own height it hangs (the rod sits a little above the glass) */
  over: 0.1,
  /** biggest lift out of the window at full wind, and the swing of the free edge toward the pinned side */
  lift: 0.27, swing: 0.11,
} as const;

export interface CurtainPoint { x: number; y: number; z: number; /** how bright this bit of cloth is: 1 facing straight out, less on a steep fold */ shade: number }

const TAU = Math.PI * 2;
/** Out-of-window displacement at (u, v): u 0..1 from the pinned side to the free edge, v 0..1 from the rod to the hem, `s` the wind 0..1. */
function zAt(u: number, v: number, t: number, s: number): number {
  const pleat = 0.014 * Math.sin(TAU * 4 * u + 0.6) * (0.3 + 0.7 * v);                       // the pleats of the cloth, always there
  const body = (0.3 + 0.7 * u) * Math.pow(v, 1.4);                                              // nothing moves at the rod, the hem and the free edge move most
  const wave = 0.62 + 0.38 * Math.sin(TAU * (0.29 * t - 0.65 * v + 0.35 * u) + 1.1);         // a slow billow that runs down the cloth
  const flutter = 0.18 * Math.sin(TAU * (1.25 * t - 1.7 * v - 1.0 * u)) * s;                  // the quick ripple that only a strong wind has
  return pleat + CURTAIN.lift * Math.pow(s, 1.2) * body * (wave + flutter) + 0.01 * body;    // 0.01: it hangs a little off the glass even in no wind
}

/** Where the cloth point (u, v) is at time t with the wind at strength s (0..1), in a window `w` wide and `h` high. Writes into `out` (no allocation). */
export function curtainPoint(u: number, v: number, t: number, s: number, w: number, h: number, out: CurtainPoint): CurtainPoint {
  const cw = CURTAIN.cover * w, ch = h + CURTAIN.over, z = zAt(u, v, t, s);
  // the edge toward the room is drawn in toward the pinned side as the cloth billows, and the whole panel sways a little
  const swing = CURTAIN.swing * s * u * v * (0.55 + 0.45 * Math.sin(TAU * 0.23 * t + 2 * v));
  const sway = 0.025 * s * v * Math.sin(TAU * 0.41 * t + 3 * u);
  out.x = u * cw - swing + sway; out.z = z;
  out.y = -v * ch + 0.45 * z * z / ch;                                                          // cloth that bellies out is a little shorter
  // brightness from the slope of the surface (finite differences): a fold that turns away from the street is darker
  const e = 0.04, su = (zAt(Math.min(1, u + e), v, t, s) - zAt(Math.max(0, u - e), v, t, s)) / (Math.min(1, u + e) - Math.max(0, u - e)) / cw, sv = (zAt(u, Math.min(1, v + e), t, s) - zAt(u, Math.max(0, v - e), t, s)) / (Math.min(1, v + e) - Math.max(0, v - e)) / ch;
  const k = 1 - 0.9 * Math.hypot(su, 0.6 * sv); out.shade = k < 0.35 ? 0.35 : k > 1 ? 1 : k;
  return out;
}
