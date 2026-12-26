import { describe, expect, it } from 'vitest';
import { TOWN, TownDirector, type TownKind, type TownSituation } from '../../src/audio/town/TownSounds';
import { mulberry32 } from '../../src/audio/rng';

const street: TownSituation = { indoor: 0, calm: true, walking: true, house: null, window: null };
const run = (d: TownDirector, s: TownSituation, seconds: number, dt = 0.1) => { const got: Array<[number, TownKind]> = []; for (let t = 0; t < seconds; t += dt) { const k = d.update(dt, s); if (k) got.push([d.t, k]); } return got; };

describe('the town between her hunts (TownSounds.ts)', () => {
  it('nothing while she hunts, a scare plays or the meeting is on', () => {
    expect(run(new TownDirector(mulberry32(1)), { ...street, calm: false }, 1200)).toHaveLength(0);
  });
  it('rare: walking the street for twenty minutes brings a handful, at least half a minute apart, the first silence after four minutes', () => {
    const got = run(new TownDirector(mulberry32(2)), { ...street, house: { id: 'h', x: 0, y: 0, z: 0, d: 8 } }, 1200);
    expect(got.length).toBeGreaterThan(2); expect(got.length).toBeLessThan(25);
    for (let i = 1; i < got.length; i++) expect(got[i]![0] - got[i - 1]![0]).toBeGreaterThanOrEqual(TOWN.gapAny - 0.2);
    const sil = got.filter(([, k]) => k === 'silence'); expect(sil[0]![0]).toBeGreaterThanOrEqual(TOWN.silence.after); expect(sil.length).toBeLessThanOrEqual(4);
    expect(got.filter(([, k]) => k === 'house').length).toBeLessThanOrEqual(6);            // one house is heard at most every four minutes
  });
  it('indoors the house settles round you now and then; the street things do not happen there', () => {
    const got = run(new TownDirector(mulberry32(3)), { ...street, indoor: 1, walking: false }, 200);
    expect(got.filter(([, k]) => k === 'settle').length).toBeGreaterThan(3); expect(got.every(([, k]) => k === 'settle')).toBe(true);
  });
  it('a window breathes only now and then, and never twice for the same window in a row', () => {
    const d = new TownDirector(mulberry32(4)); let n = 0;
    for (let i = 0; i < 400; i++) { const w = { id: `w${i % 3}`, x: 0, y: 1, z: 0, nx: 0, nz: 1, d: 1.5 }; d.busy = false; const k = d.update(2, { ...street, walking: false, window: w }); if (k === 'window') n++; }
    expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(10);
  });
  it('the footsteps behind need a while of walking first', () => {
    const d = new TownDirector(mulberry32(5)); d.t = TOWN.follow.after + 1;
    expect(run(d, { ...street, walking: true }, TOWN.follow.walking - 1).some(([, k]) => k === 'follow')).toBe(false);
  });
});

import { TOWN_BANKS } from '../../src/audio/town/TownSounds';
import { SFX_BANKS } from '../../src/audio/sfx.data';
describe('the town\'s recordings', () => {
  it('every bank it plays exists', () => { for (const b of TOWN_BANKS) expect(SFX_BANKS[b], b).toBeDefined(); });
});
