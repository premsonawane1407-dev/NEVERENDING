import { describe, expect, it } from 'vitest';
import { CameraMotion, MOTION, multipliersFrom, type MotionInput } from '../../src/camera/CameraMotion';
import { defaultSettings, type MotionSettings } from '../../src/core/Settings';
import { mulberry32 } from '../../src/core/Rng';

const DT = 1 / 120, WALK = 1.55, DEG = Math.PI / 180;
const base = (): MotionSettings => ({ ...defaultSettings().camera.motion });
const walkInput = (i: number, o: Partial<MotionInput> = {}): MotionInput => ({ dt: DT, speed: WALK, walkSpeed: WALK, sprintFactor: 0, stepPhase: (i * DT * WALK) / 0.72, moving: true, fwdSpeed: WALK, lateralSpeed: 0, yawRate: 0, stepDelta: 0, bumpImpact: 0, ...o });
const sim = (m: MotionSettings, secs: number, f: (i: number) => MotionInput): { maxY: number; maxX: number; maxRoll: number; maxPitch: number; cm: CameraMotion } => {
  const cm = new CameraMotion(); const mult = multipliersFrom(m); let maxY = 0, maxX = 0, maxRoll = 0, maxPitch = 0;
  for (let i = 0; i < Math.round(secs / DT); i++) { cm.update(f(i), mult); maxY = Math.max(maxY, Math.abs(cm.offY)); maxX = Math.max(maxX, Math.abs(cm.offX)); maxRoll = Math.max(maxRoll, Math.abs(cm.roll)); maxPitch = Math.max(maxPitch, Math.abs(cm.pitch)); }
  return { maxY, maxX, maxRoll, maxPitch, cm };
};
const chaos = (rnd: () => number) => (i: number): MotionInput => walkInput(i, { sprintFactor: rnd(), speed: rnd() * 3.5, fwdSpeed: (rnd() - 0.3) * 3.5, lateralSpeed: (rnd() - 0.5) * 3, yawRate: (rnd() - 0.5) * 100, bumpImpact: rnd() < 0.02 ? rnd() * 8 : 0, stepDelta: rnd() < 0.005 ? (rnd() - 0.5) * 0.3 : 0 });

describe('CameraMotion comfort controls', () => {
  it('master = 0 gives EXACTLY zero offsets/angles under the most violent input (a motion-free camera)', () => {
    const m = base(); m.master = 0; const f = chaos(mulberry32(1)); const r = sim(m, 20, (i) => ({ ...f(i), stepDelta: 0 }));
    expect(r.maxY).toBe(0); expect(r.maxX).toBe(0); expect(r.maxRoll).toBe(0); expect(r.maxPitch).toBe(0);
  });
  it('...except curb-step smoothing, which is intentionally NOT a slider: even at master = 0 a 15 cm step glides instead of snapping', () => {
    const m = base(); m.master = 0; const cm = new CameraMotion(); const mult = multipliersFrom(m);
    cm.update({ ...walkInput(0), speed: 0, moving: false, fwdSpeed: 0, stepDelta: -0.15 }, mult); expect(cm.offY).toBeGreaterThan(0.1);
    for (let i = 0; i < 120; i++) cm.update({ ...walkInput(0), speed: 0, moving: false, fwdSpeed: 0 }, mult); expect(Math.abs(cm.offY)).toBeLessThan(0.005);
  });
  it('each source can be turned to 0 individually (bob/breathing/sway/roll/impacts)', () => {
    const steady = (m: MotionSettings): ReturnType<typeof sim> => sim(m, 10, (i) => walkInput(i));
    const off = (k: keyof MotionSettings): MotionSettings => { const m = base(); (m as unknown as Record<string, number>)[k] = 0; return m; };
    const all = base(); expect(steady(all).maxY).toBeGreaterThan(0.005);
    const noBobBreath = base(); noBobBreath.bob = 0; noBobBreath.breathing = 0; noBobBreath.impacts = 0; expect(steady(noBobBreath).maxY).toBeLessThan(1e-3);
    expect(steady(off('sway')).maxX).toBe(0); expect(steady(off('roll')).maxRoll).toBe(0);
  });
  it('roll NEVER exceeds the configured limit, whatever the input (3° normal, 0.5° reduce-motion)', () => {
    const rnd = mulberry32(5); const n = sim(base(), 60, chaos(rnd)); expect(n.maxRoll).toBeLessThanOrEqual(MOTION.rollLimitDeg * DEG + 1e-9);
    const rm = base(); rm.reduceMotion = true; const r = sim(rm, 60, chaos(mulberry32(5))); expect(r.maxRoll).toBeLessThanOrEqual(MOTION.rollLimitReducedDeg * DEG + 1e-9);
  });
  it('reduce-motion is strictly calmer than the default (smaller bob, no sway, far less roll)', () => {
    const normal = sim(base(), 10, (i) => walkInput(i, { sprintFactor: 1, speed: 3.5, fwdSpeed: 3.5, yawRate: 2 })); const rm = base(); rm.reduceMotion = true;
    const calm = sim(rm, 10, (i) => walkInput(i, { sprintFactor: 1, speed: 3.5, fwdSpeed: 3.5, yawRate: 2 }));
    expect(calm.maxY).toBeLessThan(normal.maxY * 0.6); expect(calm.maxX).toBe(0); expect(calm.maxRoll).toBeLessThan(normal.maxRoll * 0.4);
  });
  it('the slider is proportional: 50 % bob gives about half the vertical bob', () => {
    const full = base(); full.breathing = 0; full.impacts = 0; const half = { ...full, bob: 50 };
    const a = sim(full, 8, (i) => walkInput(i)).maxY, b = sim(half, 8, (i) => walkInput(i)).maxY; expect(b / a).toBeGreaterThan(0.4); expect(b / a).toBeLessThan(0.6);
  });
});

describe('CameraMotion behaviour', () => {
  it('has no yaw output: the camera can never be rotated sideways away from the player aim', () => { expect(Object.keys(new CameraMotion())).not.toContain('yaw'); });
  it('bob is locked to the footsteps: one vertical dip per step', () => {
    const m = base(); m.breathing = 0; m.impacts = 0; const cm = new CameraMotion(); const mult = multipliersFrom(m); const T = 12; let dips = 0, prev = 0, prev2 = 0;
    for (let i = 0; i < T / DT; i++) { cm.update(walkInput(i), mult); if (i > 240 && prev < prev2 && prev < cm.offY) dips++; prev2 = prev; prev = cm.offY; }
    const steps = ((T - 2) * WALK) / 0.72; expect(Math.abs(dips - steps)).toBeLessThan(3);
  });
  it('settles to rest after movement stops (all layers decay)', () => {
    const m = base(); m.breathing = 0; const cm = new CameraMotion(); const mult = multipliersFrom(m);
    for (let i = 0; i < 600; i++) cm.update(walkInput(i, { sprintFactor: 1, speed: 3.5, fwdSpeed: 3.5, yawRate: 3 }), mult);
    for (let i = 0; i < 1200; i++) cm.update({ dt: DT, speed: 0, walkSpeed: WALK, sprintFactor: 0, stepPhase: 100, moving: false, fwdSpeed: 0, lateralSpeed: 0, yawRate: 0, stepDelta: 0, bumpImpact: 0 }, mult);
    expect(Math.hypot(cm.offX, cm.offY, cm.offZ)).toBeLessThan(2e-4); expect(Math.abs(cm.roll) + Math.abs(cm.pitch)).toBeLessThan(2e-4);
  });
  it('a curb step glides: stepping DOWN 15 cm starts the camera at the old height and eases to the new one (no snap)', () => {
    const m = base(); m.breathing = 0; const cm = new CameraMotion(); const mult = multipliersFrom(m);
    cm.update({ ...walkInput(0), speed: 0, moving: false, fwdSpeed: 0, stepDelta: -0.15 }, mult); expect(cm.offY).toBeGreaterThan(0.1);
    for (let i = 0; i < 90; i++) cm.update({ ...walkInput(0), speed: 0, moving: false, fwdSpeed: 0 }, mult); expect(Math.abs(cm.offY)).toBeLessThan(0.01);
  });
  it('a collision bump dips the camera then recovers; impacts = 0 removes it', () => {
    const run = (impacts: number): number => { const m = base(); m.breathing = 0; m.impacts = impacts; m.bob = 0; const cm = new CameraMotion(); const mult = multipliersFrom(m); let min = 0;
      cm.update({ ...walkInput(0), speed: 0, moving: false, fwdSpeed: 0, bumpImpact: 3.5 }, mult); for (let i = 0; i < 240; i++) { cm.update({ ...walkInput(0), speed: 0, moving: false, fwdSpeed: 0 }, mult); min = Math.min(min, cm.offY); } expect(Math.abs(cm.offY)).toBeLessThan(5e-4); return min; };
    expect(run(100)).toBeLessThan(-0.004); expect(run(0)).toBe(0);
  });
  it('exertion rises while sprinting and recovers at rest, staying within 0..1', () => {
    const cm = new CameraMotion(); const mult = multipliersFrom(base());
    for (let i = 0; i < 120 * 8; i++) cm.update(walkInput(i, { sprintFactor: 1, speed: 3.5, fwdSpeed: 3.5 }), mult); const hi = cm.exertion; expect(hi).toBeGreaterThan(0.5); expect(hi).toBeLessThanOrEqual(1);
    for (let i = 0; i < 120 * 20; i++) cm.update(walkInput(i, { sprintFactor: 0, speed: 0, moving: false, fwdSpeed: 0 }), mult); expect(cm.exertion).toBeLessThan(hi * 0.2);
  });
  it('10-minute chaotic soak: everything stays finite and inside the comfort caps', () => {
    const cm = new CameraMotion(); const mult = multipliersFrom(base()); const f = chaos(mulberry32(99)); let bad = 0;
    for (let i = 0; i < 120 * 600; i++) { cm.update(f(i), mult); for (const v of [cm.offX, cm.offY, cm.offZ, cm.pitch, cm.roll, cm.exertion]) if (!Number.isFinite(v)) bad++; if (Math.abs(cm.roll) > MOTION.rollLimitDeg * DEG + 1e-9 || Math.abs(cm.offX) > MOTION.posLimit + 1e-9) bad++; }
    expect(bad).toBe(0);
  });
});
