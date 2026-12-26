import { describe, expect, it } from 'vitest';
import { rainRequested, Weather, WEATHER } from '../../src/atmosphere/Weather';

const run = (w: Weather, secs: number): void => { for (let i = 0; i < secs * 10; i++) w.update(0.1); };

describe('the rain over the night', () => {
  it('a drizzle while exploring, heavier while she is out, heaviest in the final pursuit', () => {
    const w = new Weather(); run(w, 120); expect(w.rain).toBeCloseTo(WEATHER.explore, 3);
    w.mood.hunting = true; run(w, 5); expect(w.rain).toBeLessThan(0.5);                 // it builds, it does not switch
    run(w, 60); expect(w.rain).toBeCloseTo(WEATHER.hunt, 3);
    w.mood.final = true; run(w, 60); expect(w.rain).toBeCloseTo(1, 3);
    w.mood.hunting = false; run(w, 10); expect(w.rain).toBeGreaterThan(0.8);           // and eases off slower than it came
  });
  it('the ground wets with steady rain and dries far slower', () => {
    const w = new Weather(1); run(w, 60); expect(w.wet).toBeCloseTo(1, 3);
    const d = new Weather(); d.wet = 1; run(d, 60); expect(d.wet).toBeGreaterThan(0.85);
  });
  it('a rewound frame moves nothing; ?rain= holds it', () => {
    const w = new Weather(0); w.update(-5); expect(w.rain).toBe(0); expect(rainRequested('?rain=heavy')).toBe(1); expect(rainRequested('')).toBeNull();
  });
});
