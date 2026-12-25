/**
 * The street events of New game's scares (plan of 2026-12-25; the references behind each choice are in docs/CHARACTER_REALISM/STREET_SCARES.md):
 *   lamp    a sodium street lamp ahead loses its arc: a few unsteady dips, the ballast's hum and a click, dark; about a minute later it strikes again, faint, and takes minutes to warm up
 *   door    a door shut hard, or a loose gate knocking, at a house 14 to 32 m away
 *   behind  a twig snapping or a scuff on gravel 6 to 9 m behind you, out of view (never her footsteps: those always mean she is really there)
 *   fog     a bank of fog drifts over the street around you, thickens, holds and thins
 * Each is a `Scare` for the director (ScareDirector.ts). The light never changes more than three times in a second (WCAG 2.3.1), and with reduced flashing the lamp simply fades.
 */
import { Color, DoubleSide, Mesh, MeshStandardMaterial, PlaneGeometry, type Material } from 'three';
import type { AtmosphereSystem } from '../../atmosphere/AtmosphereSystem';
import type { AudioHost } from '../../audio/AudioEngine';
import { noiseBuffer, SOUNDS } from '../../audio/synth';
import { mulberry32 } from '../../audio/rng';
import type { Collider } from '../../physics/Collision2D';
import type { Lamp } from '../../world/Props';
import { lampLensMaterial } from '../../city/Furniture';
import { patchMaterial } from '../../world/materials';
import type { Scare } from './ScareDirector';

export interface EventWorld {
  player(out: { x: number; z: number; yaw: number }): void;
  ground(x: number, z: number): number;
  /** would the player's camera see the point (in view, in range, nothing tall between)? */
  sees(x: number, y: number, z: number): boolean;
  lamps(): readonly Lamp[];
  /** the street lamps are on in this light (not dusk's daylight end, not the blackout) */
  lampsOn(): boolean;
  reducedFlashing(): boolean;
  /** null when the atmosphere has no fog zones (quality off) */
  atmosphere(): AtmosphereSystem | null;
  solids(x: number, z: number, r: number): readonly Collider[];
  sound(): ScareSound | null;
}

// ------------------------------------------------------------------------------------------------ sound
/** One-shot sounds placed in the world, on the ambience bus (so the pause duck and the sliders apply). Built from noise and oscillators like the rest of the game. */
export class ScareSound {
  private readonly white: AudioBuffer; private readonly rng = mulberry32(4242);
  constructor(private readonly host: AudioHost) { this.white = noiseBuffer(host.ctx, 'white'); }
  /** A panner at (x, y, z) feeding the ambience bus; HRTF, so a sound behind is heard behind. Disconnected after `life` s. */
  private at(x: number, y: number, z: number, ref: number, life: number, lowpass = 16000): AudioNode {
    const ctx = this.host.ctx, pan = ctx.createPanner(), lp = ctx.createBiquadFilter(), send = ctx.createGain();
    pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = ref; pan.rolloffFactor = 1; pan.maxDistance = 300;
    pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; lp.type = 'lowpass'; lp.frequency.value = lowpass;
    lp.connect(pan); pan.connect(this.host.buses.ambience.dry); send.gain.value = 0.35; pan.connect(send).connect(this.host.buses.ambience.wet);
    if (typeof setTimeout === 'function') setTimeout(() => { lp.disconnect(); pan.disconnect(); send.disconnect(); }, life * 1000);
    return lp;
  }
  private burst(to: AudioNode, at: number, type: BiquadFilterType, f: number, peak: number, decay: number, q = 0.9, f1 = f, attack = 0.003): void {
    const ctx = this.host.ctx, s = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.white; s.loop = true; band.type = type; band.Q.value = q; band.frequency.setValueAtTime(f, at); band.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + decay);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0005, at + attack + decay);
    s.connect(band).connect(g).connect(to); s.start(at, Math.random() * 2); s.stop(at + attack + decay + 0.05);
  }
  /** The ballast's hum wavering as the arc fails (`dur` s), and the contactor's click as it goes out. */
  lampOut(x: number, y: number, z: number, dur: number): void {
    if (!this.host.running) return; const ctx = this.host.ctx, t = this.host.now + 0.02, to = this.at(x, y, z, 6, dur + 3);
    const o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 100;          // mains hum (100 Hz on 50 Hz mains: India)
    bp.type = 'bandpass'; bp.frequency.value = 300; bp.Q.value = 2.5; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.15);
    for (let k = 0.3; k < dur; k += 0.22 + 0.2 * this.rng()) g.gain.setTargetAtTime(0.02 + 0.06 * this.rng(), t + k, 0.05);
    g.gain.setTargetAtTime(0, t + dur, 0.03); o.connect(bp).connect(g).connect(to); o.start(t); o.stop(t + dur + 0.4);
    this.burst(to, t + dur, 'bandpass', 3200, 0.22, 0.03, 2); this.burst(to, t + dur + 0.012, 'lowpass', 600, 0.12, 0.06);
  }
  /** A door shut hard, or a loose gate knocking, through the street air. */
  door(x: number, y: number, z: number, gate: boolean): number {
    if (!this.host.running) return 0; const t = this.host.now + 0.02, to = this.at(x, y, z, 7, 6, 7000);
    return SOUNDS[gate ? 'farClank' : 'farThud'](this.host.ctx, { dry: to, wet: this.host.buses.ambience.wet }, t, { rng: this.rng, gain: 1.6 });
  }
  /** A dry twig snapping, or a scuff on gravel: broadband and longer than 50 ms, so the ear can tell it is behind (short low sounds are heard in front as often as behind). */
  behind(x: number, y: number, z: number, twig: boolean): void {
    if (!this.host.running) return; const t = this.host.now + 0.02, to = this.at(x, y, z, 3, 4);
    if (twig) { this.burst(to, t, 'highpass', 2600, 0.5, 0.06, 0.8); this.burst(to, t + 0.03, 'bandpass', 5200, 0.35, 0.08, 1.5); this.burst(to, t + 0.11, 'highpass', 3400, 0.18, 0.07, 0.8); this.burst(to, t, 'lowpass', 400, 0.15, 0.05); }
    else { this.burst(to, t, 'bandpass', 1800, 0.28, 0.22, 0.7, 5500, 0.04); this.burst(to, t + 0.05, 'highpass', 4500, 0.12, 0.2, 0.6, 3000, 0.03); }
  }
}

// ------------------------------------------------------------------------------------------------ the lamp
/** Brightness over the first seconds as the arc fails: three dips at most, never more than three changes in any second; then out. */
export const LAMP_SPUTTER: ReadonlyArray<readonly [number, number]> = [[0, 1], [0.3, 0.5], [0.55, 1], [1.05, 0.35], [1.3, 0.85], [1.75, 0.15], [1.95, 0]];
export const LAMP = { near: 22, far: 50, coolMin: 45, coolMax: 65, warmUp: 200, restrikeLevel: 0.07 } as const;
const lerpKeys = (keys: ReadonlyArray<readonly [number, number]>, t: number): number => {
  for (let i = 1; i < keys.length; i++) { const [t1, v1] = keys[i]!, [t0, v0] = keys[i - 1]!; if (t <= t1) return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0); }
  return keys[keys.length - 1]![1];
};
/** Flashes (opposing pairs of brightness changes of at least 10 %) in the worst one-second window of a key list: for the photosensitivity test. */
export function worstFlashes(keys: ReadonlyArray<readonly [number, number]>): number {
  const ext: number[] = []; let dir = 0;
  for (let i = 1; i < keys.length; i++) { const d = keys[i]![1] - keys[i - 1]![1]; if (Math.abs(d) < 0.1) continue; const s = Math.sign(d); if (s !== dir) { ext.push(keys[i - 1]![0]); dir = s; } }
  let worst = 0; for (let i = 0; i < ext.length; i++) { let n = 0; for (let j = i; j < ext.length && ext[j]! - ext[i]! < 1; j++) n++; worst = Math.max(worst, Math.floor(n / 2)); }
  return worst;
}
interface Failing { lamp: Lamp; t: number; cool: number; cover: Mesh | null; out: boolean; /** the lens's own lit material, and a dark one for while it is out (an unlit black lens still takes the fog's glow) */ lit: Material | null; dark: Material }

export class LampEvent implements Scare {
  busy = false; readonly log: string[] = [];
  private cur: Failing | null = null; private readonly recovering: Failing[] = []; private readonly P = { x: 0, z: 0, yaw: 0 };
  constructor(private readonly w: EventWorld, private readonly rnd: () => number = Math.random) {}
  start(): boolean {
    if (this.busy || !this.w.lampsOn()) return false; const P = this.P; this.w.player(P);
    let best: Lamp | null = null, score = Infinity;
    for (const l of this.w.lamps()) {
      if (l.state === 'dead' || l.override !== undefined || !l.pool || !l.halo) continue;
      const d = Math.hypot(l.head.x - P.x, l.head.z - P.z); if (d < LAMP.near || d > LAMP.far) continue;
      if (!this.w.sees(l.head.x, l.head.y - 1.0, l.head.z)) continue;                                 // ahead of you, where you can see it go
      const s = Math.abs(d - 34) + 6 * this.rnd(); if (s < score) { score = s; best = l; }
    }
    if (!best) return false;
    const cover = this.cover(best), dark = patchMaterial(new MeshStandardMaterial({ color: new Color(0.03, 0.03, 0.03), roughness: 0.4, side: DoubleSide }), { feature: 'none', fog: 'normal' });
    this.cur = { lamp: best, t: 0, cool: LAMP.coolMin + (LAMP.coolMax - LAMP.coolMin) * this.rnd(), cover, out: false, lit: (best.lens?.material as Material | undefined) ?? null, dark }; best.override = 1; this.busy = true;
    const dur = LAMP_SPUTTER[LAMP_SPUTTER.length - 1]![0]; this.w.sound()?.lampOut(best.head.x, best.head.y, best.head.z, dur);
    this.log.push(`lamp ${Math.hypot(best.head.x - P.x, best.head.z - P.z).toFixed(0)} m ahead`); return true;
  }
  update(dt: number): void {
    this.after -= dt; const c = this.cur; if (!c) { if (this.after <= 0) this.busy = false; return; }
    c.t += dt; const dur = LAMP_SPUTTER[LAMP_SPUTTER.length - 1]![0];
    c.lamp.override = this.w.reducedFlashing() ? Math.max(0, 1 - c.t / dur) : lerpKeys(LAMP_SPUTTER, c.t);
    this.shade(c); if (c.t >= dur) { this.out(c); this.after = 1.5; }                                                   // dark; a moment for it to sink in, then the director may go on
  }
  private after = 0;
  private out(c: Failing): void { c.lamp.override = 0; c.out = true; c.t = 0; this.recovering.push(c); this.cur = null; this.shade(c); }
  /** dark glass while it gives no light, its own lit glass otherwise */
  private shade(c: Failing): void { const lens = c.lamp.lens; if (!lens || !c.lit) return; lens.material = (c.lamp.override ?? 1) < 0.02 ? c.dark : c.lit; }
  stop(): void { if (this.cur) this.out(this.cur); this.busy = false; }
  /** Every frame, scare or not: the lamps that went out cool for about a minute, strike again faint and warm up over minutes (a sodium lamp's restrike and warm-up). */
  tick(dt: number): void {
    const live = this.w.lamps();
    for (let i = this.recovering.length - 1; i >= 0; i--) {
      const r = this.recovering[i]!; if (!live.includes(r.lamp)) { this.recovering.splice(i, 1); continue; }        // streamed out (its unit and our cover went with it)
      r.t += dt; const warm = r.t - r.cool;
      r.lamp.override = warm < 0 ? 0 : LAMP.restrikeLevel + (1 - LAMP.restrikeLevel) * Math.min(1, (warm / LAMP.warmUp) ** 1.6); this.shade(r);
      if (warm >= LAMP.warmUp) { if (r.lamp.lens && r.lit) r.lamp.lens.material = r.lit; r.dark.dispose(); delete r.lamp.override; if (r.cover) { r.cover.removeFromParent(); r.cover.geometry.dispose(); (r.cover.material as Material).dispose(); r.lamp.lens = null; } this.recovering.splice(i, 1); }
    }
  }
  /** A lamp that is simply on shares one lit lens with its street; give it its own, laid just under the shared one, so it alone can go dark. */
  private cover(l: Lamp): Mesh | null {
    if (l.lens) return null; const halo = l.halo!, root = halo.parent; if (!root) return null;
    const lit = lampLensMaterial().clone(); patchMaterial(lit, { fog: 'normal' });
    lit.polygonOffset = true; lit.polygonOffsetFactor = -4; lit.polygonOffsetUnits = -4;                        // drawn over the shared lens it covers, at any distance                   // as the street's own flickering lamps are made (Furniture.ts)
    const m = new Mesh(new PlaneGeometry(0.94, 0.32).rotateX(Math.PI / 2), lit); m.rotation.y = l.pool!.rotation.y; m.position.copy(halo.position); m.position.y += 0.1 + 0.01 - 0.03;
    root.add(m); m.updateMatrix(); m.matrixWorld.multiplyMatrices(root.matrixWorld, m.matrix); m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;   // (the street's units do not update their matrices each frame: CityStreamer.ts)
    l.lens = m; return m;
  }
}

// ------------------------------------------------------------------------------------------------ a door or a gate
const isBox = (c: Collider): c is Extract<Collider, { kind: 'box' }> => c.kind === 'box';
export class DoorEvent implements Scare {
  busy = false; readonly log: string[] = []; private t = 0; private len = 0; private readonly P = { x: 0, z: 0, yaw: 0 };
  constructor(private readonly w: EventWorld, private readonly rnd: () => number = Math.random) {}
  start(): boolean {
    if (this.busy) return false; const P = this.P; this.w.player(P); const s = this.w.sound(); if (!s) return false;
    const houses: Array<{ x: number; z: number }> = [], gates: Array<{ x: number; z: number }> = [];
    for (const c of this.w.solids(P.x, P.z, 34)) {
      if (!isBox(c) || (c.tag !== 'house' && c.tag !== 'fence')) continue;
      const px = P.x - c.cx, pz = P.z - c.cz, lx = Math.max(-c.hx, Math.min(c.hx, px * c.cos - pz * c.sin)), lz = Math.max(-c.hz, Math.min(c.hz, px * c.sin + pz * c.cos));   // the box's point nearest you
      const x = c.cx + lx * c.cos + lz * c.sin, z = c.cz - lx * c.sin + lz * c.cos, d = Math.hypot(x - P.x, z - P.z);
      if (c.tag === 'house' && d >= 14 && d <= 32) houses.push({ x, z }); else if (c.tag === 'fence' && d >= 10 && d <= 28) gates.push({ x, z });
    }
    const gate = gates.length > 0 && (houses.length === 0 || this.rnd() < 0.4), list = gate ? gates : houses; if (!list.length) return false;
    const at = list[Math.floor(this.rnd() * list.length)]!; this.len = Math.max(2.5, s.door(at.x, this.w.ground(at.x, at.z) + (gate ? 0.9 : 1.6), at.z, gate) + 1.5);
    this.t = 0; this.busy = true; this.log.push(`${gate ? 'gate' : 'door'} ${Math.hypot(at.x - P.x, at.z - P.z).toFixed(0)} m away`); return true;
  }
  update(dt: number): void { this.t += dt; if (this.t >= this.len) this.busy = false; }
  stop(): void { this.busy = false; }
}

// ------------------------------------------------------------------------------------------------ behind you
export class BehindEvent implements Scare {
  busy = false; readonly log: string[] = []; private t = 0; private readonly P = { x: 0, z: 0, yaw: 0 };
  constructor(private readonly w: EventWorld, private readonly rnd: () => number = Math.random) {}
  start(): boolean {
    if (this.busy) return false; const P = this.P; this.w.player(P); const s = this.w.sound(); if (!s) return false;
    for (let i = 0; i < 6; i++) {
      const a = P.yaw + (this.rnd() - 0.5) * 1.0, d = 6 + 3 * this.rnd(), x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d, y = this.w.ground(x, z) + 0.05;   // (the view looks along (-sin yaw, -cos yaw): this is behind it)
      if (this.w.sees(x, y, z)) continue;
      const twig = this.rnd() < 0.5; s.behind(x, y, z, twig); this.t = 0; this.busy = true; this.log.push(`${twig ? 'twig' : 'scuff'} ${d.toFixed(1)} m behind`); return true;
    }
    return false;
  }
  update(dt: number): void { this.t += dt; if (this.t >= 3) this.busy = false; }
  stop(): void { this.busy = false; }
}

// ------------------------------------------------------------------------------------------------ fog
export const FOG = { ahead: 9, radius: 24, gain: 4.0, height: 4.5, fadeIn: 11, hold: 14, fadeOut: 15 } as const;
export class FogEvent implements Scare {
  busy = false; readonly log: string[] = []; private t = 0; private n = 0; private readonly P = { x: 0, z: 0, yaw: 0 };
  constructor(private readonly w: EventWorld) {}
  start(): boolean {
    if (this.busy) return false; const atmo = this.w.atmosphere(); if (!atmo) return false; const P = this.P; this.w.player(P);
    const x = P.x - Math.sin(P.yaw) * FOG.ahead, z = P.z - Math.cos(P.yaw) * FOG.ahead;                // a little ahead: you walk into it as it thickens
    atmo.pushEvent({ id: `scare-fog-${++this.n}`, x, z, radius: FOG.radius, gain: FOG.gain, y: this.w.ground(x, z) + 1.4, height: FOG.height, fadeIn: FOG.fadeIn, hold: FOG.hold, fadeOut: FOG.fadeOut });
    this.t = 0; this.busy = true; this.log.push('fog bank'); return true;
  }
  update(dt: number): void { this.t += dt; if (this.t >= FOG.fadeIn + FOG.hold) this.busy = false; }       // (it thins on its own; the next scare may come while it does)
  stop(): void { this.w.atmosphere()?.clearEvents(); this.busy = false; }
}
