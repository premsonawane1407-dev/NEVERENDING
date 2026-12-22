import { Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LightSlots, lightImportance } from '../../src/atmosphere/LightSlots';
import { ENV_PRESETS } from '../../src/atmosphere/Presets';
import { QUALITY, coneCos, makeLight } from '../../src/atmosphere/types';
import { ZONE_DEFAULT, ZoneField, shapeDistance, shapeWeight, toVolume } from '../../src/atmosphere/Zones';
import { AtmosphereSystem } from '../../src/atmosphere/AtmosphereSystem';
import { PerspectiveCamera } from 'three';

describe('zones: smooth, bounded, deterministic', () => {
  it('shape weight is 1 inside, 0 outside, continuous across the feather band', () => {
    const c = { kind: 'circle', x: 0, z: 0, r: 40, feather: 20 } as const;
    expect(shapeWeight(c, 0, 0)).toBe(1); expect(shapeWeight(c, 19.9, 0)).toBe(1); expect(shapeWeight(c, 40, 0)).toBe(0); expect(shapeWeight(c, 90, 0)).toBe(0);
    let prev = 1; for (let d = 20; d <= 40; d += 0.5) { const w = shapeWeight(c, d, 0); expect(w).toBeLessThanOrEqual(prev + 1e-12); expect(Math.abs(w - prev)).toBeLessThan(0.08); prev = w; }
    const b = { kind: 'box', x0: -10, z0: -50, x1: 10, z1: 50, feather: 8 } as const;
    expect(shapeWeight(b, 0, 0)).toBe(1); expect(shapeWeight(b, 11, 0)).toBe(0); expect(shapeWeight(b, 0, 49.9)).toBeLessThan(0.01); expect(shapeWeight(b, 0, 40)).toBeCloseTo(1, 5);
  });
  it('sampling blends parameters toward the region values and never leaves the value range', () => {
    const f = new ZoneField(); f.base = { ...ZONE_DEFAULT, dust: 0.2, shafts: 0.1 };
    f.add({ id: 'trees', shape: { kind: 'circle', x: 100, z: 0, r: 30, feather: 15 }, params: { shafts: 1, dust: 0.8 } });
    const out = { ...ZONE_DEFAULT };
    f.sample(100, 0, out); expect(out.shafts).toBe(1); expect(out.dust).toBe(0.8);
    f.sample(0, 0, out); expect(out.shafts).toBe(0.1); expect(out.dust).toBe(0.2);
    let last = 0.1; for (let x = 60; x <= 100; x += 1) { f.sample(x, 0, out); expect(out.shafts).toBeGreaterThanOrEqual(last - 1e-12); expect(out.shafts).toBeLessThanOrEqual(1); last = out.shafts; }
  });
  it('picks the nearest fog volumes, builds consistent volume geometry, and removes by tag', () => {
    const f = new ZoneField();
    for (let i = 0; i < 12; i++) f.add({ id: `m${i}`, tag: i < 6 ? 'chunkA' : 'chunkB', shape: { kind: 'circle', x: i * 100, z: 0, r: 20, feather: 10 }, fog: { gain: 3, y: 1, height: 2 } });
    const near = f.volumesNear(450, 0, 3, 500); expect(near.slice(0, 2).map((v) => v.id).sort()).toEqual(['m4', 'm5']);
    expect(near.length).toBe(3); expect(Math.abs(near[0]!.cx - 450)).toBeLessThanOrEqual(Math.abs(near[2]!.cx - 450));
    expect(f.volumesNear(450, 0, 8, 50).length).toBe(2);
    const v = toVolume({ id: 'b', shape: { kind: 'box', x0: 0, z0: 0, x1: 20, z1: 100, feather: 6 }, fog: { gain: 2, y: 3, height: 2 } }); expect(v).toMatchObject({ shape: 0, cx: 10, cz: 50, hx: 10, hz: 50, gain: 2 });
    expect(toVolume({ id: 'b', shape: { kind: 'box', x0: 0, z0: 0, x1: 20, z1: 100, feather: 6 }, fog: { gain: 3, y: 0, height: 1 }, strength: 0.5 }).gain).toBe(2);
    expect(shapeDistance({ kind: 'circle', x: 0, z: 0, r: 10, feather: 1 }, 25, 0)).toBe(15);
    expect(f.removeByTag('chunkA')).toBe(6); expect(f.regions.length).toBe(6);
  });
});

const lamp = (x: number, z: number, intensity = 40) => makeLight({ kind: 'luminaire', position: new Vector3(x, 5.8, z), intensity });

describe('light slots: nearest-N with fade, no popping', () => {
  it('importance: zero when off, dead, out of range or non-scattering; falls with distance', () => {
    const l = lamp(0, 0); expect(lightImportance(l, 0, 1.5, 5)).toBeGreaterThan(lightImportance(l, 0, 1.5, 20));
    expect(lightImportance(l, 0, 1.5, 200)).toBe(0); l.weight = 0; expect(lightImportance(l, 0, 1.5, 5)).toBe(0); l.weight = 1; l.enabled = false; expect(lightImportance(l, 0, 1.5, 5)).toBe(0); l.enabled = true; l.scatter = 0; expect(lightImportance(l, 0, 1.5, 5)).toBe(0);
  });
  it('keeps the closest N lights, fades newcomers in, fades leavers out, and swaps without exceeding N', () => {
    const lamps = Array.from({ length: 16 }, (_, i) => lamp(0, -i * 12)); const s = new LightSlots(3); const cam = new Vector3(0, 1.5, 0);
    for (let k = 0; k < 40; k++) s.update(lamps, cam, 1 / 60);
    expect(s.slots.map((x) => x.light).filter(Boolean).length).toBe(3); expect(s.slots.every((x) => x.fade === 1)).toBe(true);
    const held = s.slots.map((x) => x.light!); expect(held).toContain(lamps[0]); expect(held).toContain(lamps[1]); expect(held).toContain(lamps[2]);
    cam.set(0, 1.5, -150);   // walk down the street: lamps 12 and 13 are now nearest
    const fades: number[] = []; let maxLive = 0;
    for (let k = 0; k < 90; k++) { s.update(lamps, cam, 1 / 60); maxLive = Math.max(maxLive, s.slots.filter((x) => x.light).length); fades.push(...s.slots.filter((x) => x.light).map((x) => x.fade)); }
    expect(maxLive).toBeLessThanOrEqual(3);
    const now = s.slots.map((x) => x.light); for (const i of [12, 13]) expect(now).toContain(lamps[i]);
    // no pop: fade values change by at most one fade step per frame
    let prev = new Map<unknown, number>(); cam.set(0, 1.5, 0);
    for (let k = 0; k < 60; k++) { s.update(lamps, cam, 1 / 60); for (const x of s.slots) { if (!x.light) continue; const p = prev.get(x.light); if (p !== undefined) expect(Math.abs(x.fade - p)).toBeLessThanOrEqual(1 / 60 / 0.4 + 1e-9); prev.set(x.light, x.fade); } }
  });
  it('lights removed from the registry fade out instead of vanishing (streamed chunks)', () => {
    const a = lamp(0, 0), b = lamp(0, -36); const reg = new Set([a, b]); const s = new LightSlots(2); const cam = new Vector3(0, 1.5, -10);
    for (let k = 0; k < 40; k++) s.update(reg, cam, 1 / 60); reg.delete(a);
    s.update(reg, cam, 1 / 60); expect(s.slots.some((x) => x.light === a && x.fade < 1 && x.fade > 0)).toBe(true);
    for (let k = 0; k < 40; k++) s.update(reg, cam, 1 / 60); expect(s.slots.some((x) => x.light === a)).toBe(false);
  });
});

describe('atmosphere system', () => {
  it('registers/removes lights by tag and packs the nearest into uniforms with the quality budget', () => {
    const sys = new AtmosphereSystem(); const cam = new PerspectiveCamera(); cam.position.set(0, 1.5, 0); cam.updateMatrixWorld(true);
    for (let i = 0; i < 20; i++) sys.addLight({ kind: 'luminaire', position: new Vector3(0, 5.8, -i * 10), tag: i < 10 ? 'c1' : 'c2' });
    sys.setQuality('medium'); for (let k = 0; k < 60; k++) sys.update(cam, 1 / 60, k / 60);
    expect(sys.stats.liveLocal).toBe(QUALITY.medium.localLights); expect(sys.stats.lights).toBe(20);
    sys.setQuality('low'); for (let k = 0; k < 60; k++) sys.update(cam, 1 / 60, k / 60); expect(sys.stats.liveLocal).toBe(QUALITY.low.localLights);
    expect(sys.removeByTag('c1')).toBe(10); expect(sys.lights.size).toBe(10);
  });
  it('snap mode settles light slots at once and freezes events (deterministic stills)', () => {
    const sys = new AtmosphereSystem(); const cam = new PerspectiveCamera(); cam.position.set(0, 1.6, 0); cam.updateMatrixWorld(true);
    const l = sys.addLight({ kind: 'point', position: new Vector3(2, 3, -4), range: 20 });
    sys.pushEvent({ id: 'e', x: 0, z: -5, radius: 6, gain: 4, fadeIn: 1, hold: 5, fadeOut: 1 });
    sys.update(cam, 1 / 60, 0, true);
    expect(sys.stats.liveLocal).toBe(1);                              // fully faded in on the very first call
    const s0 = sys.zones.regions[0]!.strength; sys.update(cam, 1 / 60, 0, true); sys.update(cam, 1 / 60, 0, true);
    expect(sys.zones.regions[0]!.strength).toBe(s0);                  // the event did not advance
    expect(l.enabled).toBe(true);
  });
  it('events fade a fog pocket in, hold and remove themselves; presets stay distinct; cone packing handles omni lights', () => {
    const sys = new AtmosphereSystem(); const cam = new PerspectiveCamera(); cam.position.set(0, 1.5, 0); cam.updateMatrixWorld(true);
    sys.pushEvent({ id: 'fog1', x: 0, z: -20, radius: 30, gain: 6, fadeIn: 1, hold: 1, fadeOut: 1 });
    sys.update(cam, 0.5, 0); expect(sys.zones.regions[0]!.strength).toBeCloseTo(0.5, 5); sys.update(cam, 1, 1.5); expect(sys.zones.regions[0]!.strength).toBe(1);
    for (let k = 0; k < 6; k++) sys.update(cam, 0.5, 2 + k * 0.5); expect(sys.zones.regions.length).toBe(0);
    expect(ENV_PRESETS.dusk.lampsOn).toBe(true); expect(ENV_PRESETS.day.lampsOn).toBe(false); expect(ENV_PRESETS.day.shaft).toBeGreaterThan(ENV_PRESETS.dusk.shaft);
    expect(coneCos(makeLight({ kind: 'point', position: new Vector3() }))).toEqual({ cosOuter: -2, invCone: 1 });
    const spot = makeLight({ kind: 'spot', position: new Vector3(), color: new Color(1, 1, 1) }); const c = coneCos(spot); expect(c.cosOuter).toBeCloseTo(Math.cos(0.36), 6); expect(c.invCone).toBeGreaterThan(1);
  });
});
