import { BoxGeometry, Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { CURTAIN, curtainPoint, type CurtainPoint } from '../../src/details/curtainSim';
import { chooseMailbox, chooseWindow, forward, mailboxes, windowQuads, type Spot } from '../../src/details/find';
import { PHOTO, photoBend, photoPath } from '../../src/details/photoPath';
import { GUST, WindModel, breezeAt, gustEnvelope } from '../../src/details/wind';
import { buildHouse } from '../../src/world/House';
import { buildMailboxes } from '../../src/world/Props';

describe('the wind', () => {
  it('a gust rises over 2.4 s, falls over 4.1 s and is 0 outside that', () => {
    expect(gustEnvelope(-1)).toBe(0); expect(gustEnvelope(0)).toBe(0); expect(gustEnvelope(GUST.rise)).toBeCloseTo(1, 9); expect(gustEnvelope(GUST.rise + GUST.fall)).toBe(0); expect(gustEnvelope(30)).toBe(0);
    let prev = 0; for (let t = 0; t <= GUST.rise; t += 0.01) { const g = gustEnvelope(t); expect(g).toBeGreaterThanOrEqual(prev - 1e-12); prev = g; }
    for (let t = GUST.rise; t <= GUST.rise + GUST.fall; t += 0.01) { const g = gustEnvelope(t); expect(g).toBeLessThanOrEqual(prev + 1e-12); prev = g; }
  });
  it('the breeze never stops and never gets strong', () => { for (let t = 0; t < 300; t += 0.1) { const b = breezeAt(t); expect(b).toBeGreaterThan(0.0); expect(b).toBeLessThan(0.28); } });
  it('is deterministic: the same seed gives the same gusts, at any frame rate', () => {
    const run = (dt: number): number[] => { const w = new WindModel(5), at: number[] = []; w.onGust = () => at.push(+w.t.toFixed(1)); for (let t = 0; t < 200; t += dt) w.update(dt); return at; };
    const a = run(1 / 60), b = run(1 / 20); expect(a.length).toBeGreaterThan(8); expect(a.length).toBe(b.length); a.forEach((t, i) => expect(Math.abs(t - b[i]!)).toBeLessThan(0.11));
  });
  it('gusts are 9 to 21 s apart, 0.6 to 1 in power, and the strength stays in 0..1', () => {
    const w = new WindModel(3); const at: number[] = [], pw: number[] = []; w.onGust = (p) => { at.push(w.t); pw.push(p); }; let lo = 1, hi = 0;
    for (let t = 0; t < 1200; t += 1 / 60) { w.update(1 / 60); lo = Math.min(lo, w.strength); hi = Math.max(hi, w.strength); }
    for (let i = 1; i < at.length; i++) { const gap = at[i]! - at[i - 1]!; expect(gap).toBeGreaterThanOrEqual(GUST.minGap - 0.05); expect(gap).toBeLessThanOrEqual(GUST.maxGap + 0.05); }
    expect(Math.min(...pw)).toBeGreaterThanOrEqual(0.6); expect(Math.max(...pw)).toBeLessThanOrEqual(1); expect(lo).toBeGreaterThanOrEqual(0); expect(hi).toBeLessThanOrEqual(1); expect(hi).toBeGreaterThan(0.6);
  });
  it('can be held at a strength for stills', () => { const w = new WindModel(); w.held = 0.8; w.update(5); expect(w.strength).toBe(0.8); w.held = null; expect(w.strength).not.toBe(0.8); });
});

describe('the curtain moves like cloth', () => {
  const W = 1.0, H = 1.5, p: CurtainPoint = { x: 0, y: 0, z: 0, shade: 1 }, q: CurtainPoint = { x: 0, y: 0, z: 0, shade: 1 };
  const at = (u: number, v: number, t: number, s: number): CurtainPoint => ({ ...curtainPoint(u, v, t, s, W, H, p) });
  it('the rod does not move: the top row is the same at every time and in every wind', () => {
    for (const u of [0, 0.3, 0.7, 1]) { const a = at(u, 0, 1.3, 0), b = at(u, 0, 17.9, 1); expect(Math.abs(a.x - b.x)).toBeLessThan(1e-9); expect(Math.abs(a.y - b.y)).toBeLessThan(1e-9); expect(Math.abs(a.z - b.z)).toBeLessThan(1e-9); }
  });
  it('is nearly still in a light breeze and lifts out of the window in a strong wind, the hem and free edge most', () => {
    const range = (s: number, u: number, v: number): number => { let lo = 9, hi = -9; for (let t = 0; t < 40; t += 0.05) { const z = at(u, v, t, s).z; lo = Math.min(lo, z); hi = Math.max(hi, z); } return hi - lo; };
    expect(range(0.15, 1, 1)).toBeLessThan(0.05); expect(range(1, 1, 1)).toBeGreaterThan(0.12); expect(range(1, 1, 1)).toBeLessThan(CURTAIN.lift * 1.6);
    expect(range(1, 1, 1)).toBeGreaterThan(range(1, 1, 0.3)); expect(range(1, 1, 1)).toBeGreaterThan(range(1, 0.1, 1) * 0.99); expect(range(1, 0.5, 0.1)).toBeLessThan(range(1, 0.5, 1));
  });
  it('a stronger wind moves it more (average lift over a minute grows with the wind)', () => {
    const mean = (s: number): number => { let a = 0, n = 0; for (let t = 0; t < 60; t += 0.1) for (let v = 0.2; v <= 1; v += 0.2) for (let u = 0.2; u <= 1; u += 0.2) { a += Math.abs(at(u, v, t, s).z); n++; } return a / n; };
    const m = [0, 0.25, 0.5, 0.75, 1].map(mean); for (let i = 1; i < m.length; i++) expect(m[i]!).toBeGreaterThan(m[i - 1]!);
  });
  it('nothing jumps: at full wind no point moves more than 2.5 cm in a 60th of a second', () => {
    let worst = 0; for (const u of [0, 0.25, 0.5, 0.75, 1]) for (const v of [0, 0.25, 0.5, 0.75, 1]) for (let t = 0; t < 30; t += 1 / 60) { const a = { ...curtainPoint(u, v, t, 1, W, H, p) }, b = curtainPoint(u, v, t + 1 / 60, 1, W, H, q); worst = Math.max(worst, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)); }
    expect(worst).toBeLessThan(0.025);
  });
  it('stays inside a sensible box, with finite numbers, and the shade is between 0.35 and 1', () => {
    // sample widely, keep the extremes in plain numbers, and check them once (tens of thousands of expect() calls made this test slow enough to time out on a busy machine)
    let finite = true, minShade = 9, maxShade = -9, minX = 9, maxX = -9, minY = 9, maxY = -9, minZ = 9, maxZ = -9;
    for (let t = 0; t < 60; t += 0.37) for (let v = 0; v <= 1; v += 0.1) for (let u = 0; u <= 1; u += 0.125) for (const s of [0, 0.5, 1]) {
      const r = at(u, v, t, s); if (!Number.isFinite(r.x + r.y + r.z + r.shade)) finite = false;
      minShade = Math.min(minShade, r.shade); maxShade = Math.max(maxShade, r.shade); minX = Math.min(minX, r.x); maxX = Math.max(maxX, r.x); minY = Math.min(minY, r.y); maxY = Math.max(maxY, r.y); minZ = Math.min(minZ, r.z); maxZ = Math.max(maxZ, r.z);
    }
    expect(finite).toBe(true); expect(minShade).toBeGreaterThanOrEqual(0.35); expect(maxShade).toBeLessThanOrEqual(1);
    expect(minX).toBeGreaterThan(-0.2); expect(maxX).toBeLessThan(CURTAIN.cover * W + 0.1); expect(maxY).toBeLessThan(0.001); expect(minY).toBeGreaterThan(-(H + CURTAIN.over) - 0.05); expect(minZ).toBeGreaterThan(-0.05); expect(maxZ).toBeLessThan(CURTAIN.lift * 1.4);
  });
});

describe('the photograph in the mailbox', () => {
  it('keeps its length, leaves the door sideways and ends below it, at any wind', () => {
    const o = new Float32Array(2 * 11);
    for (const wind of [0, 0.5, 1]) for (let t = 0; t < 20; t += 0.7) {
      photoPath(10, t, wind, o); let len = 0; for (let j = 1; j <= 10; j++) len += Math.hypot(o[2 * j]! - o[2 * j - 2]!, o[2 * j + 1]! - o[2 * j - 1]!);
      expect(len).toBeCloseTo(PHOTO.visible, 5); expect(o[0]).toBe(0); expect(o[1]).toBe(0); expect(o[2]!).toBeGreaterThan(0); expect(o[21]!).toBeLessThan(-0.03); expect(o[20]!).toBeGreaterThan(0.02);   // out first, then down
    }
  });
  it('flutters more in a stronger wind, and the free end more than the door end', () => {
    const spread = (s: number, wind: number): number => { let lo = 9, hi = -9; for (let t = 0; t < 30; t += 0.02) { const a = photoBend(s, t, wind); lo = Math.min(lo, a); hi = Math.max(hi, a); } return hi - lo; };
    expect(spread(1, 1)).toBeGreaterThan(spread(1, 0.1)); expect(spread(1, 1)).toBeGreaterThan(spread(0.2, 1)); expect(spread(1, 1)).toBeLessThan(0.9);
  });
});

describe('finding the details in the city\'s geometry', () => {
  it('finds the mailboxes the city builds, with the door end toward the flag, after any turn and move of the tile', () => {
    const spots = [{ x: 4, z: 10, face: 1, y: 0 }, { x: -3, z: 25, face: -1, y: 0.2 }], geo = buildMailboxes(spots).geometry;
    for (const [yaw, dx, dz] of [[0, 0, 0], [1.1, 50, -30], [-2.3, 259, 4]] as const) {
      const g = geo.clone().applyMatrix4(new Matrix4().makeRotationY(yaw).setPosition(dx, 0, dz)), found = mailboxes(g.getAttribute('position').array);
      expect(found).toHaveLength(2);
      for (const [i, m] of found.entries()) {
        const s = spots[i]!, c = Math.cos(yaw), sn = Math.sin(yaw); expect(m.cx).toBeCloseTo(s.x * c + s.z * sn + dx, 2); expect(m.cz).toBeCloseTo(-s.x * sn + s.z * c + dz, 2); expect(m.cy).toBeCloseTo(s.y + 1.12, 2);
        expect(Math.hypot(m.ax, m.az)).toBeCloseTo(1, 5);
        // the flag is on +z in the tile's own space (z + 0.14): the door end points along the tile's +z, turned with the tile
        expect(m.ax * sn + m.az * c).toBeGreaterThan(0.99);
      }
    }
  });
  it('finds the lit windows of a house (6-vertex quads), their size, and which way they face', () => {
    const parts = buildHouse({ kind: 'colonial', colorway: 0, seed: 101, garage: 'none', litWindows: 3 }), lit = parts.windows.lit; expect(lit).not.toBeNull();
    const q = windowQuads(lit!.getAttribute('position').array); expect(q.length).toBeGreaterThanOrEqual(1);
    for (const w of q) { expect(w.w).toBeGreaterThan(0.7); expect(w.w).toBeLessThan(2.3); expect(w.h).toBeGreaterThan(0.85); expect(w.h).toBeLessThan(1.6); expect(Math.abs(w.ny)).toBeLessThan(1e-6); expect(Math.hypot(w.nx, w.nz)).toBeCloseTo(1, 5); expect(w.cy).toBeGreaterThan(1); }
    // the card's normal points out of the wall: for a window on the front (z = D / 2) it is +z
    expect(q.some((w) => w.nz > 0.99)).toBe(true);
  });
  const spot: Spot = { x: 259.469, z: -4.157, yaw: -2.87879 + 0.2, groundY: 0.086 };
  it('chooses the real window of the baked place (35 m ahead, upstairs, seen down the street) and passes over the ones that do not fit', () => {
    const real = { x: 281.04, y: 4.21, z: 22.89, nx: -0.96, nz: 0.27, w: 1, h: 1.5 };
    const cands = [{ ...real, y: 1.7 }, { ...real, x: 270.43, y: 4.15, z: -15.17, nx: -0.97, nz: 0.24 }, { ...real, x: 152.26, z: 20.36 }, { ...real, w: 0.8, h: 0.9 }, real, { ...real, nx: 0.96, nz: -0.27 }];
    expect(chooseWindow(cands, spot)).toBe(4); expect(chooseWindow([], spot)).toBe(-1); expect(chooseWindow([cands[0]!, cands[1]!, cands[5]!], spot)).toBe(-1);
  });
  it('chooses the nearest mailbox ahead (9 m, left), not the ones behind or too near or far', () => {
    const c = [{ x: 264.078, y: 1.18, z: -9.2 }, { x: 266.813, y: 1.16, z: 0.873 }, { x: 258.848, y: 1.12, z: 14.908 }, { x: 261, y: 1.1, z: -3 }, { x: 266, y: 1.1, z: 80 }];
    expect(chooseMailbox(c, spot)).toBe(1); expect(chooseMailbox([c[0]!, c[3]!, c[4]!], spot)).toBe(-1);
    const [fx, fz] = forward(spot.yaw); expect(Math.hypot(fx, fz)).toBeCloseTo(1, 9); expect(fz).toBeGreaterThan(0.85);   // this place looks toward +z (and a little to +x, the left of the camera)
  });
});
void BoxGeometry;
