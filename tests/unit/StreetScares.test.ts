import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Frame, SightingHost, StreetFrame } from '../../src/characters/encounter/Sighting';
import { Silhouette, SILHOUETTE } from '../../src/hunt/scares/Silhouette';
import { BehindEvent, LAMP, LAMP_SPUTTER, LampEvent, worstFlashes, type EventWorld, type ScareSound } from '../../src/hunt/scares/StreetEvents';
import type { Lamp } from '../../src/world/Props';
import { buildHouse } from '../../src/world/House';
import { WINDOW, WindowSighting, type WindowHost, type WindowSite } from '../../src/hunt/scares/WindowSighting';

/** A straight street along +x (s = x, lat = z), flat, open; fog range `range`; a 110-degree view looking along +x. */
function street(range = 58) {
  const w = { px: 0, pz: 4.4, yaw: -Math.PI / 2, shown: false, pose: { x: 0, z: 0 }, last: null as null | { x: number; z: number }, maxStep: 0, hides: [] as Array<{ visible: boolean; exposed: boolean }>, back: false };
  const st: StreetFrame = { at: (s: number, l: number, out: Frame) => { out.x = s; out.z = l; out.tx = 1; out.tz = 0; }, sMin: 0, sMax: 600, s: 0, lat: 4.4, dir: 1 };
  const visible = (x: number, _y: number, z: number): boolean => {
    const dx = x - w.px, dz = z - w.pz, d = Math.hypot(dx, dz); if (d > range) return false; const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw);
    return d < 0.5 || (dx * fx + dz * fz) / d >= Math.cos((55 * Math.PI) / 180);
  };
  const exposed = (x: number, _y: number, z: number): boolean => Math.hypot(x - w.px, z - w.pz) <= range;
  const host: SightingHost = {
    player(o) { o.x = w.px; o.z = w.pz; o.yaw = w.yaw; }, street: () => { st.s = w.px; st.lat = w.pz; return st; }, visible, exposed, hidden: () => false, clear: () => true, ground: () => 0,
    show() { w.shown = true; }, hide() { w.shown = false; w.hides.push({ visible: visible(w.pose.x, 0, w.pose.z), exposed: exposed(w.pose.x, 0, w.pose.z) }); },
    place(x, _y, z) { if (w.last) w.maxStep = Math.max(w.maxStep, Math.hypot(x - w.last.x, z - w.last.z)); w.last = { x, z }; w.pose = { x, z }; },
    setSpeed() {}, setAfraid() {}, setGaze() {}, setBackwards(on) { w.back = on; },
  };
  return { w, host, visible };
}

describe('street scares: the far silhouette', () => {
  it('stands in the road beyond the fog, where she cannot be seen to appear', () => {
    const { w, host, visible } = street(); const s = new Silhouette(host);
    expect(s.start()).toBe(true); expect(w.pose.x).toBeCloseTo(SILHOUETTE.spawnDist, 0); expect(w.pose.z).toBeCloseTo(0, 5); expect(visible(w.pose.x, 0, w.pose.z)).toBe(false);
  });
  it('is not placed where the view reaches that far', () => {
    const { host } = street(80); expect(new Silhouette(host).start()).toBe(false);
  });
  it('backs away when you walk at her, turns and runs if you keep coming, and is gone only when the fog hides her', () => {
    const { w, host } = street(); const s = new Silhouette(host); s.start(); let backed = false, ran = false;
    for (let t = 0; t < 120 && s.busy; t += 1 / 60) { w.px += 1.6 / 60; s.update(1 / 60); backed ||= s.state === 'back' && w.back; ran ||= s.state === 'run'; }
    expect(backed).toBe(true); expect(ran).toBe(true); expect(s.busy).toBe(false);
    expect(w.hides.length).toBe(1); expect(w.hides[0]!.exposed).toBe(false); expect(w.maxStep).toBeLessThan(0.07);
  });
  it('backs away slowly when you only stand and stare (people walk backwards slower than forwards)', () => {
    const { w, host } = street(); const s = new Silhouette(host); s.start(); w.px = 10;              // she is now 52 m off, inside the fog's reach
    for (let t = 0; t < 4; t += 1 / 60) s.update(1 / 60);
    expect(s.state).toBe('back'); expect(s.v).toBeLessThanOrEqual(SILHOUETTE.backSpeed + 1e-9);
  });
  it('leaves quietly if she was never seen', () => {
    const { w, host } = street(); const s = new Silhouette(host); s.start(); w.yaw = Math.PI / 2;         // turned the other way, standing
    for (let t = 0; t < SILHOUETTE.patience + 2; t += 1 / 60) s.update(1 / 60);
    expect(s.busy).toBe(false); expect(w.hides[0]!.visible).toBe(false);
  });
});

describe('street scares: the lamp', () => {
  it('never changes more than three times in a second, and ends dark', () => {
    expect(worstFlashes(LAMP_SPUTTER)).toBeLessThanOrEqual(3); expect(LAMP_SPUTTER[LAMP_SPUTTER.length - 1]![1]).toBe(0);
    expect(worstFlashes([[0, 1], [0.1, 0], [0.2, 1], [0.3, 0], [0.4, 1], [0.5, 0], [0.6, 1], [0.7, 0], [0.8, 1]])).toBeGreaterThan(3);    // (the counter does catch a strobe)
  });
  const lampAt = (x: number, z: number, state: Lamp['state'] = 'on'): Lamp => ({ head: new Vector3(x, 6, z), state, flickerSeed: 1, halo: {} as Lamp['halo'], lens: {} as Lamp['lens'], pool: {} as Lamp['pool'] });
  const eventWorld = (lamps: Lamp[], reduced = false): EventWorld => ({
    player(o) { o.x = 0; o.z = 0; o.yaw = -Math.PI / 2; }, ground: () => 0, sees: (x) => x > 0 && x < 58, lamps: () => lamps, lampsOn: () => true, reducedFlashing: () => reduced,
    atmosphere: () => null, solids: () => [], sound: () => null,
  });
  it('picks a lit lamp ahead that you can see, then it goes out, strikes again after about a minute and warms up over minutes', () => {
    const near = lampAt(10, 0), behind = lampAt(-35, 0), ahead = lampAt(34, 2), dead = lampAt(30, 0, 'dead'); const lamps = [near, behind, ahead, dead];
    const e = new LampEvent(eventWorld(lamps), () => 0.5); expect(e.start()).toBe(true); expect(ahead.override).toBe(1);
    for (let t = 0; t < 5; t += 1 / 60) { e.update(1 / 60); e.tick(1 / 60); }
    expect(e.busy).toBe(false); expect(ahead.override).toBe(0);
    for (let t = 0; t < LAMP.coolMin - 6; t += 1 / 60) e.tick(1 / 60); expect(ahead.override).toBe(0);
    for (let t = 0; t < LAMP.coolMax - LAMP.coolMin + 10; t += 1 / 60) e.tick(1 / 60); expect(ahead.override).toBeGreaterThan(0); expect(ahead.override).toBeLessThan(0.2);
    for (let t = 0; t < LAMP.warmUp; t += 1 / 60) e.tick(1 / 60); expect(ahead.override).toBeUndefined();
    expect(near.override).toBeUndefined(); expect(behind.override).toBeUndefined();
  });
  it('only fades with reduced flashing', () => {
    const l = lampAt(34, 0), e = new LampEvent(eventWorld([l], true)); e.start(); let prev = 1;
    for (let t = 0; t < 3; t += 1 / 60) { e.update(1 / 60); expect(l.override!).toBeLessThanOrEqual(prev + 1e-9); prev = l.override!; }
  });
  it('does nothing with the street lamps off', () => {
    const w = eventWorld([lampAt(34, 0)]); w.lampsOn = () => false; expect(new LampEvent(w).start()).toBe(false);
  });
});

describe('street scares: behind you', () => {
  it('puts the noise behind you, out of view', () => {
    const at: Array<{ x: number; z: number }> = [];
    const sound = { behind: (x: number, _y: number, z: number) => at.push({ x, z }) } as unknown as ScareSound;
    const w: EventWorld = { player(o) { o.x = 0; o.z = 0; o.yaw = -Math.PI / 2; }, ground: () => 0, sees: (x) => x > 0, lamps: () => [], lampsOn: () => true, reducedFlashing: () => false, atmosphere: () => null, solids: () => [], sound: () => sound };
    for (let i = 0; i < 20; i++) { const e = new BehindEvent(w, Math.random); expect(e.start()).toBe(true); }
    for (const p of at) { expect(p.x).toBeLessThan(0); expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(6); expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(9); }
  });
});

describe('street scares: the window', () => {
  const site = (x: number, z: number, nx = -1, nz = 0): WindowSite => ({ x, y: 1.5, z, nx, nz, w: 1.0, h: 1.5, floor: -0.05, id: `${x}:${z}` });
  function rig(sites: WindowSite[], seesFn: (w: WindowSite, P: { x: number; z: number; yaw: number }) => boolean) {
    const P = { x: 0, z: 0, yaw: -Math.PI / 2 }, frames: Array<{ light: number; offset: number; seen: boolean }> = []; let shown = 0, disposed = 0, litWhileSeenAtStart = false;
    const host: WindowHost = {
      player(o) { o.x = P.x; o.z = P.z; o.yaw = P.yaw; }, windows: () => sites, sees: (w) => seesFn(w, P),
      show(w) { shown++; litWhileSeenAtStart = seesFn(w, P); return { set: (light, offset) => frames.push({ light, offset, seen: seesFn(w, P) }), dispose: () => { disposed++; } }; },
    };
    return { P, host, frames, get shown() { return shown; }, get disposed() { return disposed; }, get litWhileSeen() { return litWhileSeenAtStart; } };
  }
  it('every procedural house records its windows', () => {
    const parts = buildHouse({ kind: 'colonial', colorway: 0, seed: 3, garage: 'none', litWindows: 0 } as Parameters<typeof buildHouse>[0]);
    expect(parts.windowList.length).toBeGreaterThan(4); for (const w of parts.windowList) { expect(w.w).toBeGreaterThan(0.5); expect(w.h).toBeGreaterThan(0.5); }
  });
  it('lights a window only while you cannot see it, facing you, within reach', () => {
    const behind = site(-20, 0, -1, 0), ahead = site(24, 0), far = site(60, 0), away = site(20, 3, 1, 0);
    let looking = false; const r = rig([behind, ahead, far, away], (w) => looking && w === ahead);
    const s = new WindowSighting(r.host, () => 0.5); looking = true; expect(s.start()).toBe(false);       // the only window that fits is in view
    looking = false; expect(s.start()).toBe(true); expect(s.site).toBe(ahead); expect(r.litWhileSeen).toBe(false);
  });
  it('she holds when seen, steps out of the frame at a walking step, then the light goes off', () => {
    const ahead = site(24, 0); let looking = false; const r = rig([ahead], () => looking);
    const s = new WindowSighting(r.host, () => 0.5); s.start(); looking = true; let t = 0;
    for (; t < 20 && s.busy; t += 1 / 60) s.update(1 / 60);
    expect(s.busy).toBe(false); expect(r.disposed).toBe(1);
    const firstMove = r.frames.findIndex((f) => Math.abs(f.offset) > 0.01), out = r.frames.findIndex((f) => Math.abs(f.offset) >= 1);
    expect(firstMove / 60).toBeGreaterThanOrEqual(WINDOW.look + WINDOW.hold - 0.05);                     // noticed, held, then moved
    const metres = (out - firstMove) / 60 * WINDOW.step; expect(metres).toBeGreaterThan(0.6);               // she walked out of the frame rather than vanishing
    const dark = r.frames.findIndex((f) => f.light < 1); expect(dark).toBeGreaterThan(out);               // the light goes only after she has left the frame
  });
  it('goes dark unseen if you never look', () => {
    const r = rig([site(24, 0)], () => false); const s = new WindowSighting(r.host); s.start();
    for (let t = 0; t < WINDOW.patience + 2 && s.busy; t += 1 / 60) s.update(1 / 60);
    expect(s.busy).toBe(false); expect(r.frames.every((f) => !f.seen)).toBe(true);
  });
});
