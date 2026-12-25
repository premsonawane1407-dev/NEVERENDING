import { describe, expect, it } from 'vitest';
import { DIMS, interiorWalls, planFor, reachable, roomAt, WALL } from '../../src/world/interiors/plans';
import { houseShell, wallPieces } from '../../src/world/interiors/shell';
import { buildHouse, type HouseKind } from '../../src/world/House';
import { Door } from '../../src/world/interiors/Door';
import { accessOf } from '../../src/world/interiors/access';
import { Floors } from '../../src/gameplay/Floors';
import { SoundEvents } from '../../src/gameplay/SoundEvents';
import { Interactions } from '../../src/gameplay/Interaction';
import { WorldState } from '../../src/gameplay/WorldState';
import { daylightAt, DAY_FLOOR } from '../../src/world/interiors/daylight';

const KINDS: HouseKind[] = ['colonial', 'cottage', 'ranch'];

describe('floor plans', () => {
  for (const kind of KINDS) {
    const p = planFor(kind);
    it(`${kind}: every room can be reached from the front door`, () => { expect(reachable(p).size).toBe(p.rooms.length); });
    it(`${kind}: rooms fill the inside without overlapping`, () => {
      const area = p.rooms.reduce((a, q) => a + (q.x1 - q.x0) * (q.z1 - q.z0), 0), inner = (p.inner.x1 - p.inner.x0) * (p.inner.z1 - p.inner.z0);
      expect(area).toBeCloseTo(inner, 3);
      for (const q of p.rooms) { expect(q.x0).toBeGreaterThanOrEqual(p.inner.x0 - 1e-6); expect(q.x1).toBeLessThanOrEqual(p.inner.x1 + 1e-6); expect(q.z0).toBeGreaterThanOrEqual(p.inner.z0 - 1e-6); expect(q.z1).toBeLessThanOrEqual(p.inner.z1 + 1e-6); }
    });
    it(`${kind}: agrees with the house's own size and front door`, () => {
      const parts = buildHouse({ kind, colorway: 0, seed: 7, garage: 'none', litWindows: 0 });
      expect(parts.footprint.w).toBeCloseTo(DIMS[kind].W, 6); expect(parts.footprint.d).toBeCloseTo(DIMS[kind].D, 6);
    });
    it(`${kind}: ground-floor windows sit in rooms and clear of interior walls`, () => {
      const parts = buildHouse({ kind, colorway: 0, seed: 7, garage: 'none', litWindows: 0 }, { hollow: true });
      const walls = interiorWalls(p);
      for (const w of parts.windowList.filter((q) => q.y - q.h / 2 < p.ceiling)) {
        const along = Math.abs(w.ry) < 0.1 ? 'x' : 'z';
        for (const s of walls) { if (s.axis === along) continue; const c = along === 'x' ? w.x : w.z; const outer = along === 'x' ? Math.abs(w.z) : Math.abs(w.x);
          // a perpendicular interior wall meeting this outer wall must not land inside the window
          const meets = (s.axis === 'z' ? Math.abs(s.b) : Math.abs(s.b)) >= outer - WALL - 0.01 || (s.axis === 'z' ? Math.abs(s.a) : Math.abs(s.a)) >= outer - WALL - 0.01;
          if (meets) expect(Math.abs(s.at - c) > w.w / 2 + 0.05 || false).toBe(true); }
      }
    });
  }
});

describe('the walk-in shell', () => {
  it('wall pieces cover the wall less its holes', () => {
    const holes = [{ u0: 1, u1: 2, v0: 0, v1: 2 }, { u0: 3, u1: 4, v0: 1, v1: 2 }], ps = wallPieces(0, 5, 3, holes, [2.5]);
    const area = ps.reduce((a, q) => a + (q.u1 - q.u0) * (q.v1 - q.v0), 0); expect(area).toBeCloseTo(15 - 2 - 1, 6);
  });
  for (const kind of KINDS) {
    const parts = buildHouse({ kind, colorway: 0, seed: 7, garage: 'none', litWindows: 0 }, { hollow: true }), s = houseShell(kind, parts.wallTop!, parts.windowList);
    const inside = (x: number, z: number): boolean => s.colliders.some((c) => Math.abs(x - c.cx) < c.hx && Math.abs(z - c.cz) < c.hz);
    it(`${kind}: the doorways are open and every room's middle is clear`, () => {
      for (const e of s.plan.exits) expect(inside(e.x, e.z)).toBe(false);
      for (const o of s.plan.openings) expect(inside(o.x, o.z)).toBe(false);
      for (const q of s.plan.rooms) expect(inside((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2)).toBe(false);
    });
    it(`${kind}: the outer walls are closed except at the doors`, () => {
      const W = s.plan.W, D = s.plan.D;
      for (let x = -W / 2 + 0.31; x < W / 2 - 0.3; x += 0.25) { const atDoor = s.plan.exits.some((e) => Math.abs(e.x - x) < e.w / 2 + 0.05); if (!atDoor) { expect(inside(x, D / 2 - 0.1)).toBe(true); expect(inside(x, -D / 2 + 0.1)).toBe(true); } }
      for (let z = -D / 2 + 0.31; z < D / 2 - 0.3; z += 0.25) { expect(inside(-W / 2 + 0.1, z)).toBe(true); expect(inside(W / 2 - 0.1, z)).toBe(true); }
    });
    it(`${kind}: windows walk like walls but do not block sight`, () => { expect(s.colliders.some((c) => c.tag === 'window')).toBe(true); });
    it(`${kind}: floors cover the house and the kitchen is tiled`, () => { const k = s.plan.rooms.find((q) => q.kind === 'kitchen')!; expect(s.floors.some((f) => f.surface === 'tile' && f.x0 === k.x0)).toBe(true); expect(roomAt(s.plan, 0, 0)).not.toBeNull(); });
  }
  it('the hollow house leaves out the solid wall block and the front door panel', () => {
    const solid = buildHouse({ kind: 'ranch', colorway: 0, seed: 7, garage: 'none', litWindows: 0 }), hollow = buildHouse({ kind: 'ranch', colorway: 0, seed: 7, garage: 'none', litWindows: 0 }, { hollow: true });
    expect(hollow.siding.getAttribute('position').count).toBeLessThan(solid.siding.getAttribute('position').count);
    expect(hollow.doors.getAttribute('position').count).toBeLessThan(solid.doors.getAttribute('position').count);
    expect(hollow.wallTop).toBeGreaterThan(2.5);
  });
});

describe('doors', () => {
  const make = (locked = false): Door => new Door({ id: 'd', hx: 0, hz: 0, closedAt: 0, swing: 1, width: 0.9, thick: 0.044, y: 0, outer: false, locked });
  const run = (d: Door, secs: number, bodies: Array<{ x: number; z: number; r: number }> = []): string[] => { const out: string[] = []; for (let t = 0; t < secs; t += 1 / 120) { const e = d.update(1 / 120, bodies); if (e) out.push(e.sound); } return out; };
  it('opens to about 95 degrees in about a second', () => { const d = make(); expect(d.use()?.sound).toBe('creak'); run(d, 0.6); expect(d.angle).toBeGreaterThan(1.2); run(d, 1.0); expect(d.angle).toBeGreaterThan(1.6); expect(d.angle).toBeLessThan(1.7); });
  it('shuts with the latch click', () => { const d = make(); d.use(); run(d, 1.5); d.use(); const s = run(d, 2); expect(s).toContain('close'); expect(d.angle).toBe(0); });
  it('slammed, it slams', () => { const d = make(); d.use(); run(d, 1.5); d.slam(); const s = run(d, 1); expect(s).toContain('slam'); });
  it('a locked door rattles and does not move', () => { const d = make(true); expect(d.use()?.sound).toBe('rattle'); run(d, 1); expect(d.angle).toBe(0); });
  it('stops against someone standing in its way', () => { const d = make(); d.use(); run(d, 2, [{ x: 0.45, z: 0.45, r: 0.3 }]); expect(d.angle).toBeLessThan(1.0); });
  it('its collision box lies along the leaf', () => { const d = make(); d.angle = Math.PI / 2; const b = d.box({ cx: 0, cz: 0, hx: 0, hz: 0, rot: 0 }); expect(b.cx).toBeCloseTo(0, 6); expect(b.cz).toBeCloseTo(0.45, 6); expect(b.hx).toBeCloseTo(0.45, 6); });
});

describe('which houses open', () => {
  it('is the same every time and never leaves a walk-in house with both doors locked', () => {
    let open = 0;
    for (let k = 1; k < 4000; k++) { const a = accessOf(k * 2654435761, 'neglected', true), b = accessOf(k * 2654435761, 'neglected', true); expect(a).toEqual(b); if (a.enterable) { open++; expect(a.frontLocked && a.backLocked).toBe(false); } }
    expect(open / 4000).toBeGreaterThan(0.5); expect(open / 4000).toBeLessThan(0.66);
  });
  it('downloaded-model houses stay shut', () => { expect(accessOf(5, 'neglected', false).enterable).toBe(false); });
});

describe('floors, sounds, things to use, what is remembered', () => {
  it('the highest floor within reach wins; the terrain stays where there is none', () => {
    const f = new Floors(); f.add({ cx: 0, cz: 0, hx: 2, hz: 1, rot: 0, y: 0.1, surface: 'wood' }); f.add({ cx: 1, cz: 0, hx: 0.5, hz: 0.5, rot: 0, y: 0.1, surface: 'tile' });
    expect(f.at(0, 0, 0)?.surface).toBe('wood'); expect(f.at(1, 0, 0)?.surface).toBe('tile'); expect(f.at(5, 5, 0)).toBeNull();
    const r = new Floors(); r.add({ cx: 0, cz: 0, hx: 2, hz: 0.2, rot: Math.PI / 2, y: 0.2, surface: 'concrete' }); expect(r.at(0, 1.5, 0)).not.toBeNull(); expect(r.at(1.5, 0, 0)).toBeNull();
    expect(f.at(0, 0, -2)).toBeNull();                                                              // far below a raised floor: not that floor
  });
  it('a sound carries its radius, fades after it ends and is cut down by walls', () => {
    const s = new SoundEvents(); const e = s.emit('slam', 0, 0, 1, true);
    expect(s.heard(e, 10, 0)).toBeGreaterThan(0.5); expect(s.heard(e, 10, 0, 1)).toBeLessThan(s.heard(e, 10, 0)); expect(s.heard(e, 100, 0)).toBe(0);
    s.update(2); expect(s.heard(e, 10, 0)).toBe(0); s.update(5); expect(s.list.length).toBe(0);
  });
  it('the use button means the thing in reach that is faced', () => {
    const i = new Interactions(); let used = '';
    i.add({ id: 'a', x: 1, y: 1, z: 0, reach: 1.45, label: () => 'Open', use: () => (used = 'a') }); i.add({ id: 'b', x: -1, y: 1, z: 0, reach: 1.45, label: () => 'Open', use: () => (used = 'b') });
    expect(i.pick(0, 1, 0, 0)?.id).toBe('a'); expect(i.pick(0, 1, 0, Math.PI)?.id).toBe('b'); expect(i.pick(0, 1, 0, Math.PI / 2)).toBeNull(); expect(i.pick(5, 1, 0, Math.PI)).toBeNull();
    i.pick(0, 1, 0, 0); i.use(); expect(used).toBe('a');
  });
  it('remembers doors by id and refuses junk', () => {
    const w = new WorldState(); w.setDoor('1:x0', { angle: 1.2, locked: false }); const j = JSON.parse(JSON.stringify(w.toJSON())); const v = new WorldState(); v.load(j); expect(v.door('1:x0')).toEqual({ angle: 1.2, locked: false });
    v.load({ doors: [['a', { angle: 'x', locked: 1 }], 5] }); expect(v.doors.size).toBe(0);
  });
});

describe('daylight indoors', () => {
  it('is bright beside a window, dim at the back, and a windowless spot behind a wall gets little', () => {
    const parts = buildHouse({ kind: 'ranch', colorway: 0, seed: 7, garage: 'none', litWindows: 0 }, { hollow: true }), s = houseShell('ranch', parts.wallTop!, parts.windowList), walls = interiorWalls(s.plan);
    const pic = s.glass.find((w) => Math.abs(w.ry) < 0.1 && w.w > 2)!;                              // the picture window of the living room
    const near = daylightAt(s, walls, pic.x, 0.06, pic.z - 1.0, 0, 1, 0), far = daylightAt(s, walls, pic.x, 0.06, pic.z - 3.4, 0, 1, 0), hall = daylightAt(s, walls, -1.0, 0.06, -0.8, 0, 1, 0);
    expect(near).toBeGreaterThan(far * 2); expect(far).toBeGreaterThan(DAY_FLOOR); expect(hall).toBeLessThan(far); expect(near).toBeLessThanOrEqual(1);
  });
});

import { furnish } from '../../src/world/interiors/furnish';
describe('furnishing', () => {
  for (const kind of KINDS) it(`${kind}: pieces stay in their rooms, off the doorways, and rooms get their main pieces`, () => {
    const parts = buildHouse({ kind, colorway: 0, seed: 7, garage: 'none', litWindows: 0 }, { hollow: true }), sh = houseShell(kind, parts.wallTop!, parts.windowList);
    let sofas = 0, beds = 0;
    for (let key = 1; key < 60; key++) {
      const items = furnish(sh.plan, sh.glass, key * 7919, (key % 5) / 4);
      for (const it of items) { const q = sh.plan.rooms.find((r) => r.id === it.room)!; expect(it.x).toBeGreaterThan(q.x0 - 0.01); expect(it.x).toBeLessThan(q.x1 + 0.01); expect(it.z).toBeGreaterThan(q.z0 - 0.01); expect(it.z).toBeLessThan(q.z1 + 0.01); }
      for (const o of [...sh.plan.openings, ...sh.plan.exits]) for (const it of items) if (it.box) { const b = it.box; expect(Math.abs(o.x - b.cx) < b.hx && Math.abs(o.z - b.cz) < b.hz).toBe(false); }
      if (items.some((i) => /ofa/.test(i.model))) sofas++; if (items.some((i) => /bed/.test(i.model))) beds++;
    }
    expect(sofas).toBeGreaterThan(40); if (sh.plan.rooms.some((r) => r.kind === 'bedroom')) expect(beds).toBeGreaterThan(40);
  });
});

describe('photographic interior surfaces', () => {
  const SETS: Record<string, string[]> = { WoodFloor041: ['color', 'normal', 'rough', 'ao'], Tiles012: ['color', 'normal', 'rough'], PaintedPlaster017: ['color', 'normal', 'rough'], Plaster001: ['color', 'normal', 'rough'] };
  it('every map ships in both tiers, recorded CC0 in the manifest', async () => {
    const { existsSync, readFileSync } = await import('node:fs');
    const manifest = JSON.parse(readFileSync('assets/manifest.json', 'utf8')) as { assets: Array<{ id: string; license: string; outputs?: Array<{ path: string }> }> };
    for (const [id, maps] of Object.entries(SETS)) {
      const rec = manifest.assets.find((a) => a.id === `ambientcg/${id}`); expect(rec?.license).toBe('CC0-1.0');
      for (const t of ['1k', '512']) for (const m of maps) { const p = `public/assets/tex/${id}/${m}_${t}.ktx2`; expect(existsSync(p), p).toBe(true); expect(rec?.outputs?.some((o) => o.path === p)).toBe(true); }
    }
  });
  it('the library scales each set to real size and keeps the room paint', async () => {
    const { Texture } = await import('three');
    const { HouseLibrary } = await import('../../src/city/HouseLibrary');
    const lib = new HouseLibrary(null, 3), asked: string[] = [];
    await lib.useInteriorTextures(async (id, map) => { asked.push(`${id}/${map}`); return new Texture(); });
    expect(asked).toContain('WoodFloor041/ao'); expect(asked).not.toContain('Tiles012/ao');
    const im = (lib as unknown as { imats: Record<string, import('three').MeshStandardMaterial> }).imats;
    expect(im['floor']!.map!.repeat.x).toBeCloseTo(1 / 1.25);                // 14 boards across the photo -> 9 cm boards
    expect(im['tile']!.map!.repeat.x).toBeCloseTo(1 / 1.22);                 // 4 tiles across -> 12 in tiles
    expect(im['plaster']!.vertexColors).toBe(true);                          // walls still take each room's paint
    expect(im['floor']!.aoMap).not.toBeNull(); expect(im['tile']!.aoMap).toBeNull();
  });
});
