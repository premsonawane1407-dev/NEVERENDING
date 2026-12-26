import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SFX_BANKS } from '../../src/audio/sfx.data';
import { gaitOf, mainBank, planLanding, planStep, planStop, planTakeoff, planBump, type Gait, type StepSurface } from '../../src/audio/body/Footsteps';
import { BREATH, BreathModel, HeartModel, type BreathInput } from '../../src/audio/body/Breathing';
import { CLIP_MOMENTS, clipFoley } from '../../src/audio/body/clipFoley';
import { SfxBank } from '../../src/audio/SfxBank';
import { mulberry32 } from '../../src/audio/rng';

const SURFACES: StepSurface[] = ['asphalt', 'concrete', 'grass', 'dirt', 'wood', 'tile'];
const GAITS: Gait[] = ['sneak', 'walk', 'run', 'sprint'];

describe('recorded sound banks (tools/assets/sfx.mjs)', () => {
  it('every bank has its sprite, and its clips are in order and do not overlap', () => {
    for (const [name, b] of Object.entries(SFX_BANKS)) {
      expect(existsSync(resolve('public/assets/audio', b.file)), name).toBe(true);
      expect(statSync(resolve('public/assets/audio', b.file)).size).toBeGreaterThan(1000);
      expect(b.clips.length, name).toBeGreaterThan(0);
      for (let i = 1; i < b.clips.length; i++) expect(b.clips[i]![0]).toBeGreaterThanOrEqual(b.clips[i - 1]![0] + b.clips[i - 1]![1]);
    }
  });
  it('every bank a footstep, a landing or a breath can ask for exists, with enough takes not to repeat audibly', () => {
    const r = mulberry32(1), used = new Set<string>();
    for (const s of SURFACES) for (const g of GAITS) for (let k = 0; k < 40; k++) for (const L of planStep(s, g, 1.5, (k % 2) as 0 | 1, k % 7 === 0, r)) used.add(L.bank);
    for (const s of SURFACES) for (const L of [...planTakeoff(s, r), ...planLanding(s, 1, r), ...planStop(s, r), ...planBump(2, r)]) used.add(L.bank);
    for (const v of ['f', 'm']) for (const k of ['calm', 'heavy', 'panic']) used.add(`breath_${v}_${k}`);
    used.add('gasp_f'); used.add('heart');
    for (const b of used) expect(SFX_BANKS[b], b).toBeDefined();
    for (const s of SURFACES) for (const g of GAITS) expect(SFX_BANKS[mainBank(s, g)]!.clips.length, `${s} ${g}`).toBeGreaterThanOrEqual(8);
  });
});

describe('footsteps', () => {
  it('the gait follows speed, sprint and crouch', () => {
    expect(gaitOf(1.5, false, 0)).toBe('walk'); expect(gaitOf(3, false, 0)).toBe('run'); expect(gaitOf(3.4, true, 0)).toBe('sprint'); expect(gaitOf(1, false, 0.8)).toBe('sneak');
  });
  it('running uses takes of running, creeping a soft-soled take, and each is louder or quieter in that order', () => {
    expect(mainBank('asphalt', 'run')).toBe('run_hard'); expect(mainBank('dirt', 'sprint')).toBe('run_gravel'); expect(mainBank('wood', 'sneak')).toBe('sneak_hard');
    const r = () => 0.5, lv = (g: Gait) => planStep('concrete', g, g === 'walk' ? 1.55 : 3, 0, false, r)[0]!.gain;
    expect(lv('sneak')).toBeLessThan(lv('walk') * 0.3); expect(lv('run')).toBeGreaterThan(lv('walk')); expect(lv('sprint')).toBeGreaterThan(lv('run'));
    expect(planStep('concrete', 'sneak', 0.8, 0, false, r)[0]!.lowpass).toBeDefined();
  });
  it('the two feet differ, and backwards the toe lands before the heel', () => {
    const a = planStep('concrete', 'walk', 1.5, 0, false, () => 0.5)[0]!, b = planStep('concrete', 'walk', 1.5, 1, false, () => 0.5)[0]!;
    expect(a.rate).not.toBe(b.rate);
    const back = planStep('concrete', 'walk', 1.2, 0, true, () => 0.9).filter((l) => l.bank === 'step_concrete');
    expect(back).toHaveLength(2); expect(back[0]!.delay).toBeLessThan(back[1]!.delay); expect(back[0]!.gain).toBeLessThan(back[1]!.gain);
  });
  it('no two steps in a row are the same take', () => {
    const bank = new SfxBank({} as BaseAudioContext, mulberry32(5)); let prev = -1;
    for (let i = 0; i < 300; i++) { const k = bank.pick('step_concrete'); expect(k).not.toBe(prev); prev = k; }
  });
  it('a heavy landing has the second, lower thud of the body; a light one does not', () => {
    expect(planLanding('concrete', 1, () => 0.5).filter((l) => l.bank === 'land')).toHaveLength(2);
    expect(planLanding('concrete', 0.3, () => 0.5).filter((l) => l.bank === 'land')).toHaveLength(1);
  });
  it('a jump is heard when the clip leaves the ground and when it lands', () => {
    const got: string[] = []; for (let t = 0; t < 2; t += 1 / 60) clipFoley({ name: 'jump-forward', t }, (m) => got.push(m)); clipFoley(null, () => {});
    expect(got).toEqual(['takeoff', 'land-heavy']); expect(CLIP_MOMENTS['run-jump-over']![0]![0]).toBeLessThan(CLIP_MOMENTS['run-jump-over']![1]![0]);
  });
});

describe('breathing and heart (Breathing.ts)', () => {
  const still: BreathInput = { effort: 0, fear: 0, hiding: false, near: false, alive: true };
  const run = (m: BreathModel, i: BreathInput, s: number, dt = 0.05) => { const ev = []; for (let t = 0; t < s; t += dt) { const e = m.update(dt, i); if (e) ev.push(e); } return ev; };
  it('at rest it breathes 12 - 16 times a minute, calmly and quietly', () => {
    const m = new BreathModel(mulberry32(2)), ev = run(m, still, 60);
    expect(ev.length / 2).toBeGreaterThan(11); expect(ev.length / 2).toBeLessThan(17); expect(ev.every((e) => e.kind === 'calm')).toBe(true);
  });
  it('a sprint leaves you out of breath for tens of seconds after it', () => {
    const m = new BreathModel(mulberry32(3)); run(m, { ...still, effort: 1 }, 15);
    expect(m.rate).toBeGreaterThan(36); expect(m.debt).toBeGreaterThan(0.6);
    const after = run(m, still, 10); expect(after.filter((e) => e.kind === 'heavy').length).toBeGreaterThan(after.length / 2);
    run(m, still, 80); expect(m.debt).toBeLessThan(0.15); expect(m.rate).toBeLessThan(22);
  });
  it('a fright stops the breath, then a gasp, then panting', () => {
    const m = new BreathModel(mulberry32(4)); run(m, still, 5); m.startle();
    const held = run(m, still, BREATH.holdMin * 0.9); expect(held).toHaveLength(0);
    const next = run(m, { ...still, fear: 0.7 }, 4); expect(next[0]!.kind).toBe('gasp'); expect(next.slice(1).some((e) => e.kind === 'panic')).toBe(true);
  });
  it('hidden, the breath is slow, quiet and muffled, held while she is right there, and let go after she goes', () => {
    const m = new BreathModel(mulberry32(6)), hid = { ...still, hiding: true, fear: 0.3 };
    const ev = run(m, hid, 30); expect(ev.every((e) => e.muffled)).toBe(true); expect(Math.max(...ev.map((e) => e.gain))).toBeLessThan(0.5);
    run(m, { ...hid, near: true }, 0.5); expect(run(m, { ...hid, near: true }, 0.8)).toHaveLength(0);
    run(m, hid, 3); expect(m.rate).toBeGreaterThan(BREATH.hidden + 6);
  });
  it('the heart is heard only when it pounds, and fades if it pounds for long', () => {
    const h = new HeartModel(); for (let t = 0; t < 10; t += 0.05) h.update(0.05, 0, 0, true); expect(h.level).toBeLessThan(0.02);
    for (let t = 0; t < 6; t += 0.05) h.update(0.05, 0.9, 0, true); const loud = h.level; expect(loud).toBeGreaterThan(0.6); expect(h.bpm).toBeGreaterThan(130);
    for (let t = 0; t < 45; t += 0.05) h.update(0.05, 0.9, 0, true); expect(h.level).toBeLessThan(loud * 0.6);
  });
});
