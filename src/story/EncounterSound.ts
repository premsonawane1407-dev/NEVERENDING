/**
 * Her footsteps behind a shut door (the first meeting, FirstEncounter.ts). Made the way the game's other sounds are, from noise and
 * resonators (Andy Farnell, "Designing Sound", MIT Press 2010, the footsteps chapter): a step on a timber floor is the heel's thud
 * (the boards and joists ringing at roughly 60 to 200 Hz), then the sole rolling off a few tens of milliseconds later, now and then a
 * board's creak as it takes the weight. Heard through a closed interior door the high part is mostly gone (a hollow-core door loses some
 * 20 to 25 dB, most of it above 1 kHz), so everything goes through a low-pass near 900 Hz. A slow, deliberate walk is about 80 steps a minute.
 * Each step is placed where it falls (an HRTF panner on the ambience bus, with the shared reverb), so the player hears where she is walking.
 */
import type { AudioHost } from '../audio/AudioEngine';
import { hit, tone, type Out } from '../audio/synth';
import { mulberry32, type Rng } from '../audio/rng';
import type { Pt } from '../characters/encounter/Sighting';

export class EncounterSound {
  private readonly rng: Rng = mulberry32(8123);
  constructor(private readonly host: AudioHost) {}

  /** Footsteps from path[0] to the last point, one every `every` s, at floor height `y`; `through`: heard through a shut door (muffled). */
  steps(path: readonly Pt[], every: number, y: number, n: number, through = true): void {
    const h = this.host; if (!h.running || path.length < 2) return; const ctx = h.ctx, r = this.rng, a = path[0]!, b = path[path.length - 1]!, t0 = h.now + 0.05;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 1 : i / (n - 1), side = i % 2 ? 1 : -1, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, dx = b.x - a.x, dz = b.z - a.z, dl = Math.hypot(dx, dz) || 1;
      const px = x - (dz / dl) * side * 0.1, pz = z + (dx / dl) * side * 0.1, t = t0 + i * every * (0.94 + r() * 0.12);        // each foot a little either side of the line; the pace not quite even
      const pan = ctx.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 1.6; pan.rolloffFactor = 1; pan.positionX.value = px; pan.positionY.value = y + 0.05; pan.positionZ.value = pz;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = through ? 900 : 5000; lp.Q.value = 0.5;
      const dry = ctx.createGain(); dry.gain.value = 1; const wet = ctx.createGain(); wet.gain.value = 0.55;
      lp.connect(pan); pan.connect(dry).connect(h.buses.ambience.dry); pan.connect(wet).connect(h.buses.ambience.wet);
      const out: Out = { dry: lp, wet: ctx.createGain() }, k = 0.75 + r() * 0.3 + u * 0.15;                                          // a little louder as she comes to the door
      tone(ctx, out, t, { f: 120 + r() * 30, f1: 62, peak: 0.55 * k, decay: 0.11 });                                                 // the heel: boards and joists
      hit(ctx, out, t, { kind: 'brown', type: 'lowpass', f: 420, q: 0.8, peak: 0.7 * k, decay: 0.07 }, r);
      hit(ctx, out, t + 0.05 + r() * 0.02, { kind: 'pink', type: 'bandpass', f: 700, q: 1.2, peak: 0.16 * k, decay: 0.06 }, r);        // the sole rolling off
      if (r() < 0.35) hit(ctx, out, t + 0.08, { type: 'bandpass', f: 520 + r() * 180, f1: 380, q: 9, peak: 0.12 * k, attack: 0.04, decay: 0.32 }, r);   // a board taking the weight
      setTimeout(() => { try { lp.disconnect(); pan.disconnect(); dry.disconnect(); wet.disconnect(); } catch { /* gone */ } }, ((t - h.now) + 1.5) * 1000);
    }
  }
}
