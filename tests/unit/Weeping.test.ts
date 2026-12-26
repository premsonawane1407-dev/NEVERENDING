import { describe, expect, it } from 'vitest';
import { Weeping, WEEPING, type WeepingHost } from '../../src/hunt/scares/Weeping';
import type { Frame } from '../../src/characters/encounter/Sighting';

/** A straight street along +z, the player at the origin looking down it; she can be seen only when `seen` says so. */
function world(o: { seen?: () => boolean; torch?: boolean; loud?: number } = {}) {
  const P = { x: 0, z: 0, yaw: Math.PI };   // looking along +z
  let shown = false;
  const host: WeepingHost = {
    player(out) { out.x = P.x; out.z = P.z; out.yaw = P.yaw; },
    street: () => ({ at: (s: number, lat: number, out: Frame) => { out.x = lat; out.z = s; out.tx = 0; out.tz = 1; }, sMin: -200, sMax: 200, s: P.z, lat: P.x, dir: 1 }),
    visible: () => (o.seen ? o.seen() : false), exposed: () => (o.seen ? o.seen() : false), hidden: () => false, clear: () => true, ground: () => 0,
    show() { shown = true; }, hide() { shown = false; }, place() {}, setSpeed() {}, setAfraid() {}, setGaze() {},
    torchOn: () => !!o.torch, solids: () => [], loudNear: () => o.loud ?? 0,
  };
  return { P, host, get shown() { return shown; } };
}
const run = (w: Weeping, secs: number, each?: () => void): void => { for (let t = 0; t < secs; t += 1 / 30) { each?.(); w.update(1 / 30); } };

describe('the weeping woman', () => {
  it('stands out of sight down the street, turned toward the houses, and stays while nobody comes', () => {
    const W = world(), w = new Weeping(W.host, () => 0.5);
    expect(w.start()).toBe(true); expect(W.shown).toBe(true);
    expect(w.z).toBeGreaterThan(WEEPING.ahead[0] - 1); expect(Math.abs(w.x)).toBeCloseTo(WEEPING.sidewalk);
    expect(Math.sign(Math.sin(w.yaw))).toBe(Math.sign(w.x));            // facing away from the road, toward her side's houses
    run(w, 30); expect(w.state).toBe('weeping');
  });
  it('never appears where the player can see', () => {
    const W = world({ seen: () => true }), w = new Weeping(W.host);
    expect(w.start()).toBe(false); expect(W.shown).toBe(false);
  });
  it('someone coming close startles her: the weeping stops, then the hunt starts where she stood', () => {
    const W = world(), w = new Weeping(W.host, () => 0.5); w.start(); let rose: { x: number; z: number } | null = null; const what: string[] = [];
    w.onStartle = (x, z) => { rose = { x, z }; }; w.onChange = (k) => what.push(k);
    W.P.x = w.x; W.P.z = w.z - 3;                                           // 3 m from her
    run(w, 1.2); expect(w.state).toBe('hush'); expect(rose).toBeNull();
    run(w, WEEPING.hush + 0.1); expect(w.state).toBe('off'); expect(W.shown).toBe(false);
    expect(rose).toEqual({ x: w.x, z: w.z }); expect(what).toEqual(['hush', 'startle']);
  });
  it('a torch on her from across the street takes longer than standing over her; a bang beside her is enough at once', () => {
    const far = world({ torch: true }), a = new Weeping(far.host, () => 0.5); a.start(); far.P.x = a.x; far.P.z = a.z - 11;
    run(a, 1.5); expect(a.state).toBe('weeping'); run(a, 2.5); expect(a.state).toBe('hush');
    const bang = world({ loud: 0.8 }), b = new Weeping(bang.host, () => 0.5); b.start(); run(b, 0.4); expect(b.state).toBe('hush');
  });
  it('left alone she is gone after a while, only while out of sight', () => {
    let seen = false; const W = world({ seen: () => seen }), w = new Weeping(W.host, () => 0.5); w.start(); seen = true;
    run(w, WEEPING.stay[1] + 5); expect(w.state).toBe('weeping');            // in view: still there
    seen = false; run(w, WEEPING.hidden + 0.2); expect(w.state).toBe('off');
  });
});
