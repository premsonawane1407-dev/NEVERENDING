import { describe, expect, it } from 'vitest';
import { SOUND_NAMES } from '../../src/audio/synth';
import { lampEdges, makePlan, outageEdges, type IntroOptions } from '../../src/menu/IntroShots';
import { BED_AT_REST, HUM_FULL, buildIntroScript, type IntroEvent } from '../../src/menu/IntroScript';

const FULL: IntroOptions = { reduceMotion: false, reducedFlashing: false };
const CALM: IntroOptions = { reduceMotion: true, reducedFlashing: true };
const sounds = (ev: IntroEvent[], name: string) => ev.filter((e): e is Extract<IntroEvent, { kind: 'sound' }> => e.kind === 'sound' && e.name === name);

describe('the sound of the opening (a script computed from the same plan as the picture)', () => {
  for (const [label, o] of [['full', FULL], ['calm', CALM]] as const) {
    const plan = makePlan(o, 14), N = 5, ev = buildIntroScript(plan, N);
    it(`${label}: events are in time order and all inside the opening`, () => {
      for (let i = 1; i < ev.length; i++) expect(ev[i]!.t).toBeGreaterThanOrEqual(ev[i - 1]!.t);
      for (const e of ev) { expect(e.t).toBeGreaterThanOrEqual(0); expect(e.t).toBeLessThanOrEqual(plan.duration); }
    });
    it(`${label}: only real sounds are used, each with a sensible level`, () => {
      for (const e of ev) if (e.kind === 'sound') { expect(SOUND_NAMES).toContain(e.name); expect(e.gain ?? 1).toBeGreaterThan(0); expect(e.gain ?? 1).toBeLessThanOrEqual(1); }
    });
    it(`${label}: the bed starts from silence at time zero and reaches full presence`, () => {
      const first = ev[0]!; expect(first.kind).toBe('bed'); expect(first.t).toBe(0); if (first.kind === 'bed') { expect(first.levels.presence).toBe(1); expect(first.levels.hum).toBe(0); expect(first.tc).toBeGreaterThan(0.5); }
    });
    it(`${label}: each lamp comes on first, alternates, and ends lit; the events match the plan's lamp edges exactly`, () => {
      for (let k = 0; k < N; k++) {
        const mine = ev.filter((e): e is Extract<IntroEvent, { kind: 'lamp' }> => e.kind === 'lamp' && e.lamp === k), edges = lampEdges(plan, k, N);
        expect(mine.map((e) => [e.t, e.lit])).toEqual(edges.map((e) => [e.t, e.lit])); expect(mine[0]!.lit).toBe(true); expect(mine.at(-1)!.lit).toBe(true);
      }
    });
    it(`${label}: the hum of the wires only grows, one step per lamp, to its full level`, () => {
      const hum = ev.flatMap((e) => (e.kind === 'bed' && e.levels.hum !== undefined && e.t > 0 ? [e.levels.hum] : [])); expect(hum).toHaveLength(N);
      for (let i = 1; i < hum.length; i++) expect(hum[i]!).toBeGreaterThan(hum[i - 1]!); expect(hum.at(-1)).toBeCloseTo(HUM_FULL, 9);
    });
    it(`${label}: the riser leads into the boom, which lands after every letter has caught; one breath; one soft tick per menu item`, () => {
      const [riser] = sounds(ev, 'riser'), [boom] = sounds(ev, 'boom'); expect(sounds(ev, 'riser')).toHaveLength(1); expect(sounds(ev, 'boom')).toHaveLength(1);
      expect(riser!.t).toBeLessThan(plan.letterAt[0]!); expect(riser!.t + riser!.value!).toBeCloseTo(boom!.t, 9); expect(boom!.t).toBeGreaterThan(Math.max(...plan.letterAt));
      expect(sounds(ev, 'breath')).toHaveLength(1); expect(sounds(ev, 'breath')[0]!.t).toBeCloseTo(plan.breath[0] + 1, 9);
      const items = sounds(ev, 'hover').filter((e) => e.t >= plan.menu[0] - 1e-9); expect(items).toHaveLength(5); expect(items[0]!.t).toBeGreaterThanOrEqual(plan.tagline[0]);
    });
    it(`${label}: one set of ticks per title letter, at the moment that letter catches, pitched by its place in the title`, () => {
      const ticks = sounds(ev, 'letterTick'); const per = o.reducedFlashing || o.reduceMotion ? 1 : 2; expect(ticks).toHaveLength(14 * per);
      for (let i = 0; i < 14; i++) { const mine = ticks.filter((e) => Math.abs(e.value! - i / 13) < 1e-9); expect(mine).toHaveLength(per); expect(mine[0]!.t).toBeCloseTo(plan.letterAt[i]!, 9); if (per === 2) expect(mine[1]!.t).toBeCloseTo(plan.letterAt[i]! + 0.106, 9); }
    });
  }
  it('only the full opening has the camera rumble; the calm one never moves, so it never rumbles', () => {
    const rumble = (ev: IntroEvent[]) => ev.filter((e) => e.kind === 'bed' && e.levels.rumble !== undefined && e.t > 0);
    expect(rumble(buildIntroScript(makePlan(FULL), 4)).length).toBe(2); expect(rumble(buildIntroScript(makePlan(CALM), 4)).length).toBe(0);
    const full = rumble(buildIntroScript(makePlan(FULL), 4)); const [a, b] = full as Array<Extract<IntroEvent, { kind: 'bed' }>>; expect(a!.levels.rumble!).toBeGreaterThan(0.5); expect(b!.levels.rumble).toBe(0); expect(b!.t).toBeGreaterThan(a!.t);
  });
  it('a street with no lamps still gets its bed, title and breath, and does not fail', () => {
    const ev = buildIntroScript(makePlan(FULL), 0); expect(ev.some((e) => e.kind === 'lamp')).toBe(false); expect(ev.some((e) => e.kind === 'bed' && e.levels.hum !== undefined && e.t > 0)).toBe(false); expect(sounds(ev, 'boom')).toHaveLength(1);
  });
  it('the rest state of the bed matches where the script ends', () => {
    const ev = buildIntroScript(makePlan(FULL), 4); const last = (key: 'wind' | 'hum' | 'rumble') => { let v: number | undefined; for (const e of ev) if (e.kind === 'bed' && e.levels[key] !== undefined) v = e.levels[key]; return v; };
    expect(last('wind')).toBe(BED_AT_REST.wind); expect(last('hum')).toBeCloseTo(BED_AT_REST.hum, 9); expect(last('rumble')).toBe(BED_AT_REST.rumble); expect(BED_AT_REST.presence).toBe(1);
  });
});

describe('the sound of the outage', () => {
  const plan = makePlan(FULL, 14), N = 7, rank = [-1, -1, -1, -1, 0, 1, 2];
  const ev = buildIntroScript(plan, N, rank), lampEv = (k: number) => ev.filter((e): e is Extract<IntroEvent, { kind: 'lamp' }> => e.kind === 'lamp' && e.lamp === k);
  it('stays in time order and each ranked lamp also follows the outage edges, ending lit', () => {
    for (let i = 1; i < ev.length; i++) expect(ev[i]!.t).toBeGreaterThanOrEqual(ev[i - 1]!.t);
    for (const k of [4, 5, 6]) { const want = [...lampEdges(plan, k, N), ...outageEdges(plan, rank[k]!)]; expect(lampEv(k).map((e) => [e.t, e.lit])).toEqual(want.map((e) => [e.t, e.lit])); expect(lampEv(k).at(-1)!.lit).toBe(true); }
    for (const k of [0, 1, 2, 3]) expect(lampEv(k).map((e) => e.t)).toEqual(lampEdges(plan, k, N).map((e) => e.t));
  });
  it('the wind drops and the wires fall quiet before the first lamp fails, and come back after the last returns', () => {
    const beds = ev.filter((e): e is Extract<IntroEvent, { kind: 'bed' }> => e.kind === 'bed'), o = plan.outage!;
    const down = beds.find((b) => b.levels.wind === 0.5)!, up = beds.find((b) => b.t > down.t && b.levels.hum === HUM_FULL)!;
    expect(down.t).toBeLessThan(outageEdges(plan, 0)[0]!.t); expect(down.levels.hum).toBeLessThan(HUM_FULL * 0.5); expect(up.t).toBeGreaterThan(outageEdges(plan, 2).at(-1)!.t); expect(up.t).toBeLessThan(plan.duration); expect(o.at).toBeGreaterThan(0);
  });
  it('without ranked lamps there is no outage in the script', () => { const none = buildIntroScript(plan, N); expect(none.filter((e) => e.kind === 'bed' && e.levels.wind === 0.5)).toHaveLength(0); expect(none.length).toBeLessThan(ev.length); });
});
