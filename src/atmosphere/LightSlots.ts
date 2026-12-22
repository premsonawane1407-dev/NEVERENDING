import type { Vector3 } from 'three';
import type { AtmoLight } from './types';

/** How much a light matters to the camera: luminous intensity x scatter x weight over (distance^2 + 25). 0 outside range or when off. */
export function lightImportance(l: AtmoLight, cx: number, cy: number, cz: number): number {
  if (!l.enabled || l.weight <= 0.001 || l.scatter <= 0) return 0;
  const dx = l.position.x - cx, dy = l.position.y - cy, dz = l.position.z - cz, d2 = dx * dx + dy * dy + dz * dz, reach = l.range + 6;
  if (d2 > reach * reach) return 0;
  return ((l.color.r * 0.2126 + l.color.g * 0.7152 + l.color.b * 0.0722) * l.intensity * l.scatter * l.weight) / (d2 + 25);
}

export interface Slot { light: AtmoLight | null; fade: number }

/**
 * Keeps the N most important lights in fixed shader slots. A light that enters the top N fades IN over `fadeTime` once a slot is free, a light that
 * leaves fades OUT before its slot is reused, so lights never pop when the player walks past a street lamp.
 */
export class LightSlots {
  readonly slots: Slot[];
  private readonly scored: Array<{ l: AtmoLight; s: number }> = [];
  constructor(readonly count: number) { this.slots = Array.from({ length: count }, () => ({ light: null, fade: 0 })); }

  update(all: Iterable<AtmoLight>, cam: Vector3, dt: number, active = this.count, fadeTime = 0.4): void {
    const sc = this.scored; sc.length = 0;
    for (const l of all) { const s = lightImportance(l, cam.x, cam.y, cam.z); if (s > 1e-7) sc.push({ l, s }); }
    sc.sort((a, b) => b.s - a.s || a.l.position.x - b.l.position.x || a.l.position.z - b.l.position.z);
    const want = new Set<AtmoLight>(); for (let i = 0; i < Math.min(active, sc.length); i++) want.add(sc[i]!.l);
    const step = fadeTime > 0 ? dt / fadeTime : 1;
    this.slots.forEach((s, i) => {
      if (!s.light) return;
      if (i < active && want.has(s.light)) s.fade = Math.min(1, s.fade + step);
      else { s.fade -= step; if (s.fade <= 0) { s.light = null; s.fade = 0; } }
    });
    const held = new Set<AtmoLight>(); for (const s of this.slots) if (s.light) held.add(s.light);
    for (const l of want) {
      if (held.has(l)) continue;
      const free = this.slots.findIndex((s, i) => i < active && !s.light); if (free < 0) break;
      this.slots[free]!.light = l; this.slots[free]!.fade = fadeTime > 0 ? 0 : 1;   // fadeTime 0 = settle at once (deterministic stills)
    }
  }
  /** Slots whose light is currently contributing. */
  get live(): number { return this.slots.reduce((n, s) => n + (s.light && s.fade > 0 ? 1 : 0), 0); }
}
