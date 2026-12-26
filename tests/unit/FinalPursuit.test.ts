import { describe, expect, it } from 'vitest';
import { EVIDENCE } from '../../src/story/evidence';
import { beginsFinal, FINAL, finalReached } from '../../src/story/FinalPursuit';

const majors = (place: string): string[] => EVIDENCE.filter((e) => e.major && e.place === place).map((e) => e.id);
const before = [...majors('A'), ...majors('B'), ...majors('C')];

describe('the final pursuit begins', () => {
  it('with a major piece found in place D, once most of her night is pieced together', () => {
    expect(before.length).toBeGreaterThanOrEqual(FINAL.majors);
    const found = [...before.slice(0, FINAL.majors), 'D.notebook'];
    expect(beginsFinal(found, 'D.notebook')).toBe(true); expect(finalReached(found)).toBe(true);
  });
  it('not with too little of her night found, and not with a minor piece or a piece elsewhere', () => {
    expect(beginsFinal([...before.slice(0, FINAL.majors - 1), 'D.notebook'], 'D.notebook')).toBe(false);
    expect(beginsFinal([...before, 'D.card'], 'D.card')).toBe(false);                 // the unsent card is not a major piece
    expect(beginsFinal(before, before[0]!)).toBe(false);                               // nothing from D yet
    expect(finalReached(before)).toBe(false);
  });
});
