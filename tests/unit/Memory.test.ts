import { describe, expect, it } from 'vitest';
import { MEMORY, memoryAt, memoryBeat, type MemoryPlace } from '../../src/story/Memory';

const P: MemoryPlace = { table: { x: 10, y: 0.76, z: 5 }, floor: 0.02, toward: { x: 0, z: 1 }, room: 3, back: 2 };

describe('the memory in the final room', () => {
  it('opens from black on the room as it was: the candle lit, her by the table, drained of colour', () => {
    const a = memoryAt(MEMORY.room + 1.2, P, 1);
    expect(a.cam).not.toBeNull(); expect(a.her).not.toBeNull(); expect(a.candle).toBe(1); expect(a.sat).toBeLessThan(0.5); expect(a.black).toBe(0);
    expect(a.her!.z).toBeLessThan(P.table.z); expect(a.cam!.z).toBeGreaterThan(P.table.z);                  // she across the table from the way in, the camera on that side
  });
  it('cuts hard to black between its shots, and she looks at whoever came in only in the close shot', () => {
    for (const t of [MEMORY.cut1 + 0.05, MEMORY.cut2 + 0.05]) expect(memoryAt(t, P, 1).black).toBe(1);
    expect(memoryAt(MEMORY.room + 1, P, 1).her!.gaze).toBe(false); expect(memoryAt(MEMORY.cut2 - 0.2, P, 1).her!.gaze).toBe(true);
    expect(memoryAt(MEMORY.door + 1, P, 1).her).toBeNull();
  });
  it('the candle goes out, and the view comes back as it was', () => {
    expect(memoryAt(MEMORY.out + 0.5, P, 1).candle).toBe(0);
    const e = memoryAt(MEMORY.end, P, 1); expect(e.cam).toBeNull(); expect(e.black).toBe(0); expect(e.sat).toBeCloseTo(1); expect(e.blur).toBeCloseTo(0);
    expect(memoryBeat(0.1)).toBe('in'); expect(memoryBeat(MEMORY.out + 0.1)).toBe('out'); expect(memoryBeat(MEMORY.back + 0.1)).toBe('back');
  });
  it('lasts about ten seconds: brief fragments, not a long cutscene', () => { expect(MEMORY.end).toBeGreaterThan(8); expect(MEMORY.end).toBeLessThan(13); });
});
