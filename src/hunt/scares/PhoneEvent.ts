/**
 * A telephone ringing inside a house nearby (the owner's plan, Act II: "A telephone rings inside an abandoned house."), then stopping, with
 * nobody to answer it. A street event of the scares (ScareDirector kind 'phone').
 *
 * How it sounds, from how a period telephone works: the electromechanical ringer of a desk or wall phone (Western Electric 500 type and its
 * kind) is a clapper driven by the 20 Hz ringing current striking two small bells about 1 kHz and 1.5 kHz apart in pitch, 20 strikes a second
 * alternating between them; the North American cadence is 2 s of ringing, 4 s of silence (Bell System, "Notes on the Network"). Through a
 * house's wall and window the highs are cut (a low-pass about 2 kHz) and it is quiet: heard, not loud. It rings 4 to 7 times and stops in the
 * middle of a silence, as when the caller gives up.
 */
import type { AudioHost } from '../../audio/AudioEngine';
import type { Collider, BoxCollider } from '../../physics/Collision2D';
import type { Scare } from './ScareDirector';

export interface PhoneWorld {
  player(out: { x: number; z: number; yaw: number }): void;
  ground(x: number, z: number): number;
  solids(x: number, z: number, r: number): readonly Collider[];
  audio(): AudioHost | null;
}
const isBox = (c: Collider): c is BoxCollider & Collider => c.kind === 'box';
export const RING = { on: 2, off: 4, strikesPerSecond: 20, bells: [1060, 1480] as const, minRings: 4, maxRings: 7, near: 14, far: 40 } as const;

export class PhoneEvent implements Scare {
  busy = false; readonly log: string[] = []; private t = 0; private len = 0; private nodes: AudioNode[] = []; private readonly P = { x: 0, z: 0, yaw: 0 };
  constructor(private readonly w: PhoneWorld, private readonly rnd: () => number = Math.random) {}
  start(): boolean {
    if (this.busy) return false; const P = this.P; this.w.player(P); const host = this.w.audio(); if (!host || !host.running) return false;
    const houses: Array<{ x: number; z: number; d: number }> = [];
    for (const c of this.w.solids(P.x, P.z, RING.far)) {
      if (!isBox(c) || c.tag !== 'house') continue;
      const d = Math.hypot(c.cx - P.x, c.cz - P.z); if (d >= RING.near && d <= RING.far) houses.push({ x: c.cx, z: c.cz, d });   // (the middle of the house: the phone is inside, in the hall or the kitchen)
    }
    if (!houses.length) return false;
    const h = houses[Math.floor(this.rnd() * houses.length)]!, rings = RING.minRings + Math.floor(this.rnd() * (RING.maxRings - RING.minRings + 1));
    this.len = this.ring(host, h.x, this.w.ground(h.x, h.z) + 1.0, h.z, rings) + 1; this.t = 0; this.busy = true; this.next = 1; this.rings = rings;
    this.log.push(`a phone rings ${rings} times in a house ${h.d.toFixed(0)} m away`); return true;
  }
  private next = 0; private rings = 0; private host: AudioHost | null = null; private t0 = 0;
  update(dt: number): void {
    this.t += dt;
    if (this.host && this.next < this.rings && this.t >= this.next * (RING.on + RING.off) - 0.3) { this.ringOnce(this.host, this.t0 + this.next * (RING.on + RING.off)); this.next++; }   // each ring scheduled just before it (not all 200+ strikes at once)
    if (this.t >= this.len) { this.busy = false; this.nodes = []; this.host = null; }
  }
  stop(): void { for (const n of this.nodes) { try { n.disconnect(); } catch { /* gone */ } } this.nodes = []; this.busy = false; this.host = null; this.lp = null; }

  private lp: AudioNode | null = null;
  /** One ring: the clapper striking the two bells in turn for `RING.on` seconds from `at`. Each strike is a decaying pair of partials (a bell's strike note and its first overtone). */
  private ringOnce(host: AudioHost, at0: number): void {
    const ctx = host.ctx, lp = this.lp; if (!lp) return; const n = RING.on * RING.strikesPerSecond;
    for (let i = 0; i < n; i++) {
      const at = at0 + i / RING.strikesPerSecond, ramp = Math.min(1, i / 4) * Math.min(1, (n - i) / 3), f = RING.bells[i % 2]!;
      for (const [mul, amp, dec] of [[1, 1, 0.09], [2.76, 0.35, 0.05]] as const) {
        const o = ctx.createOscillator(), e = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * mul * (0.998 + this.rnd() * 0.004);
        e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(0.16 * ramp * amp, at + 0.002); e.gain.exponentialRampToValueAtTime(0.0005, at + dec);
        o.connect(e).connect(lp); o.start(at); o.stop(at + dec + 0.02);
      }
    }
  }
  /** Start the rings (the first now, the rest from update); returns how long it lasts (s). */
  private ring(host: AudioHost, x: number, y: number, z: number, rings: number): number {
    const ctx = host.ctx, t0 = host.now + 0.05, pan = ctx.createPanner(), lp = ctx.createBiquadFilter(), out = ctx.createGain(), wet = ctx.createGain();
    pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 4; pan.rolloffFactor = 1; pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z;
    lp.type = 'lowpass'; lp.frequency.value = 2100; lp.Q.value = 0.6; out.gain.value = 0.55; wet.gain.value = 0.5;
    lp.connect(pan); pan.connect(out).connect(host.buses.ambience.dry); pan.connect(wet).connect(host.buses.ambience.wet); this.nodes.push(pan, lp, out, wet);
    this.host = host; this.t0 = t0; this.lp = lp; this.ringOnce(host, t0);
    const period = RING.on + RING.off;
    const len = rings * period - RING.off + 0.3;
    if (typeof setTimeout === 'function') setTimeout(() => { for (const nd of [pan, lp, out, wet]) { try { nd.disconnect(); } catch { /* gone */ } } }, (len + 2) * 1000);
    return len;
  }
}
