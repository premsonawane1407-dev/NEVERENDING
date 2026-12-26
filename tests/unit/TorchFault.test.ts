import { describe, expect, it } from 'vitest';
import { TORCH_FAULT, TorchFault } from '../../src/fx/TorchFault';
import { TORCH_BANKS } from '../../src/audio/body/TorchSound';
import { SFX_BANKS } from '../../src/audio/sfx.data';
import { mulberry32 } from '../../src/audio/rng';

const run = (f: TorchFault, secs: number, dt = 1 / 60) => { const ev: string[] = []; for (let t = 0; t < secs; t += dt) { f.update(dt); for (const e of f.drain()) ev.push(e.kind); } return ev; };

describe('the torch\'s loose contact (fx/TorchFault.ts)', () => {
  it('no fault before a few minutes of play, and never two close together', () => {
    const f = new TorchFault(mulberry32(1));
    for (let i = 0; i < 500; i++) f.jolt('blow'); expect(f.count).toBe(0);
    f.t = TORCH_FAULT.firstAfter + 1; let n = 0; for (let i = 0; i < 500 && !n; i++) if (f.jolt('blow')) n++;
    expect(n).toBe(1); run(f, 5); for (let i = 0; i < 500; i++) f.jolt('blow'); expect(f.count).toBe(1);
  });
  it('only a jolt starts one: a calm walk with the torch on never does', () => {
    const f = new TorchFault(mulberry32(2)); run(f, 1200); expect(f.count).toBe(0); expect(f.beam).toBe(1);
  });
  it('sprinting for minutes brings one now and then, not constantly', () => {
    const f = new TorchFault(mulberry32(3)); f.t = TORCH_FAULT.firstAfter;
    for (let s = 0; s < 600 * 3; s++) { f.jolt('sprintStep'); run(f, 1 / 3); }
    expect(f.count).toBeGreaterThan(0); expect(f.count).toBeLessThanOrEqual(Math.ceil(600 / TORCH_FAULT.gap) + 1);
  });
  it('a flicker breaks and makes, ticking at each break, and ends lit', () => {
    const f = new TorchFault(mulberry32(4)); f.start(false); const lv: number[] = []; const ev: string[] = [];
    for (let t = 0; t < 2; t += 1 / 120) { f.update(1 / 120); lv.push(f.beam); for (const e of f.drain()) ev.push(e.kind); }
    expect(Math.min(...lv)).toBeLessThan(0.35); expect(ev.filter((k) => k === 'tick').length).toBeGreaterThan(0); expect(f.state).toBe('ok'); expect(f.beam).toBe(1);
  });
  it('out, the body slaps it after a second or two and it comes back; a click of the switch brings it back at once', () => {
    const f = new TorchFault(mulberry32(5)); f.start(true); const ev = run(f, 1.3);
    expect(f.out).toBe(true); expect(f.beam).toBe(0); expect(ev).not.toContain('tap');
    const later = run(f, 6); expect(later).toContain('tap'); expect(later).toContain('back'); expect(f.state).toBe('ok'); expect(f.beam).toBe(1);
    const g = new TorchFault(mulberry32(6)); g.start(true); run(g, 1.2); expect(g.out).toBe(true); g.reseat(); run(g, 0.5); expect(g.beam).toBe(1);
  });
  it('reduced flashing: one smooth dip, no strobe', () => {
    const f = new TorchFault(mulberry32(7)); f.reducedFlashing = true; f.start(false); let turns = 0, prev = 1, dir = 0;
    for (let t = 0; t < 2; t += 1 / 120) { f.update(1 / 120); const d = Math.sign(f.beam - prev); if (d && d !== dir) { turns++; dir = d; } prev = f.beam; }
    expect(turns).toBeLessThanOrEqual(2);
  });
  it('switched off, the fault goes with it', () => { const f = new TorchFault(mulberry32(8)); f.start(true); run(f, 2); f.clear(); expect(f.beam).toBe(1); expect(f.busy).toBe(false); });
});

describe('the torch\'s recordings', () => {
  it('every bank it plays exists, with enough clicks to never repeat', () => { for (const b of TORCH_BANKS) expect(SFX_BANKS[b], b).toBeDefined(); expect(SFX_BANKS.torch_click!.clips.length).toBeGreaterThanOrEqual(20); });
});

import { DOOR_BANKS, DOOR_LAYERS, DOOR_TRIM } from '../../src/audio/DoorAudio';
describe('the doors\' recordings (DoorAudio.ts)', () => {
  it('every door sound has recorded layers from banks that exist, and a level trim', () => {
    for (const b of DOOR_BANKS) expect(SFX_BANKS[b], b).toBeDefined();
    for (const [s, layers] of Object.entries(DOOR_LAYERS)) { expect(layers.length, s).toBeGreaterThan(0); for (const [b] of layers) expect(DOOR_BANKS).toContain(b); expect(DOOR_TRIM[s as keyof typeof DOOR_TRIM]).toBeDefined(); }
  });
});

import { drawerAt } from '../../src/gameplay/Drawers';
import { THING_BANKS } from '../../src/audio/her/ThingSounds';
describe('drawers (gameplay/Drawers.ts)', () => {
  it('pulled, fast then slowed at the end; pushed, faster all the way into the knock', () => {
    expect(drawerAt(0, true)).toBe(0); expect(drawerAt(1, true)).toBe(1); expect(drawerAt(0.5, true)).toBeGreaterThan(0.75);
    expect(drawerAt(0, false)).toBe(1); expect(drawerAt(1, false)).toBe(0);
    const v = (u: number) => drawerAt(u, false) - drawerAt(u + 0.05, false); expect(v(0.9)).toBeGreaterThan(v(0.1));
  });
  it('its recordings exist', () => { for (const b of ['drawer_open', 'drawer_close']) { expect(THING_BANKS).toContain(b); expect(SFX_BANKS[b], b).toBeDefined(); } });
});
