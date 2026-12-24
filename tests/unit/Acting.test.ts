import { describe, expect, it } from 'vitest';
import { Performer, type Acting, type Moment } from '../../src/player/acting';

const still: Moment = { speed: 0, sprinting: false, turn: 0, threat: null, wounded: false };
const run = (p: Performer, seconds: number, m: Partial<Moment> = {}): Acting => { let a = p.update(1 / 60, { ...still, ...m }); for (let t = 0; t < seconds; t += 1 / 60) a = p.update(1 / 60, { ...still, ...m }); return a; };

describe('how the one you play carries themselves', () => {
  it('is calm with nothing about: slow breath, empty hand down, no limp', () => {
    const a = run(new Performer(), 3);
    expect(a.breathHz).toBeLessThan(0.3); expect(a.guard).toBeLessThan(0.05); expect(a.clutch).toBeLessThan(0.05); expect(a.limp).toBe(0);
  });
  it('draws the free hand in and breathes faster when she is close', () => {
    const a = run(new Performer(), 3, { threat: { distance: 6, bearing: 0 } });
    expect(a.guard).toBeGreaterThan(0.9); expect(a.breathHz).toBeGreaterThan(0.4); expect(a.tremble).toBeGreaterThan(0.2);
  });
  it('stays frightened for a while after she is gone', () => {
    const p = new Performer(); run(p, 3, { threat: { distance: 6, bearing: 0 } }); run(p, 2);
    expect(p.fear).toBeGreaterThan(0.6); run(p, 12); expect(p.fear).toBeLessThan(0.05);
  });
  it('is out of breath after a sprint and gets it back', () => {
    const p = new Performer(); const after = run(p, 7, { speed: 3.5, sprinting: true });
    expect(after.pump).toBeGreaterThan(0.9); expect(after.breathDepth).toBeGreaterThan(1.9);
    expect(run(p, 15).breathDepth).toBeLessThan(1.2);
  });
  it('holds their side and limps when hurt', () => {
    const a = run(new Performer(), 3, { wounded: true, speed: 1 });
    expect(a.clutch).toBeGreaterThan(0.9); expect(a.limp).toBeGreaterThan(0.5); expect(a.guard).toBeLessThan(0.05);
  });
  it('looks back over the shoulder she is behind, again and again', () => {
    const p = new Performer(); let left = 0, right = 0;
    for (let t = 0; t < 30; t += 1 / 60) { const a = p.update(1 / 60, { ...still, threat: { distance: 12, bearing: 2.9 } }); if (a.lookYaw > 1) left++; if (a.lookYaw < -1) right++; }
    expect(left).toBeGreaterThan(200); expect(right).toBe(0);
  });
  it('glances about now and then when standing', () => {
    const p = new Performer(); let looked = 0;
    for (let t = 0; t < 40; t += 1 / 60) if (Math.abs(p.update(1 / 60, still).lookYaw) > 0.3) looked++;
    expect(looked).toBeGreaterThan(200); expect(looked).toBeLessThan(1800);
  });
  it('steps round when turning on the spot, not while walking', () => {
    expect(run(new Performer(), 0.2, { turn: 3 }).step).toBeGreaterThan(0.3);
    expect(run(new Performer(), 0.2, { turn: 3, speed: 1.5 }).step).toBe(0);
  });
});
