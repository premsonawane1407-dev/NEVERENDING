import { describe, expect, it } from 'vitest';
import { EVIDENCE, evidenceAt, evidenceById } from '../../src/story/evidence';
import { StoryState, STORY_KEY, validateStory } from '../../src/story/StoryState';
import { furnish, type StoryItem } from '../../src/world/interiors/furnish';
import { planFor } from '../../src/world/interiors/plans';
import { houseShell } from '../../src/world/interiors/shell';
import { buildHouse, type HouseKind } from '../../src/world/House';

const mem = () => { const data: Record<string, string> = {}; return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } }; };

describe('evidence', () => {
  it('ids are unique; every piece has a journal note; a back always has its own note', () => {
    expect(new Set(EVIDENCE.map((e) => e.id)).size).toBe(EVIDENCE.length);
    for (const e of EVIDENCE) { expect(e.note.length, e.id).toBeGreaterThan(20); if (e.back) expect(e.backNote, e.id).toBeTruthy(); }
  });
  it('her house holds the plan\u2019s objects: photographs, a letter, a calendar, an invitation, a clipping, a diary', () => {
    const kinds = new Set(evidenceAt('A').map((e) => e.kind));
    for (const k of ['portrait', 'photo', 'letter', 'calendar', 'invitation', 'clipping', 'diary']) expect(kinds.has(k as never), k).toBe(true);
  });
  it('the corner holds the plan\u2019s three: a broken necklace, a damaged phone, a photograph; all lie on the ground', () => {
    const c = evidenceAt('C'); expect(c.map((e) => e.kind).sort()).toEqual(['necklace', 'phone', 'polaroid']); for (const e of c) expect(e.spot.on).toBe('ground');
  });
});

describe('the empty house he rented (place D)', () => {
  it('holds his notebook, an old clipping, an unsent card and the detective\u2019s page; three of them count for the Truth ending', () => {
    const d = evidenceAt('D'), ids = d.map((e) => e.id);
    expect(ids).toEqual(['D.notebook', 'D.clipping', 'D.card', 'D.detective']);
    expect(d.filter((e) => e.major).length).toBe(3); expect(d.every((e) => e.spot.on === 'surface' && e.takeable)).toBe(true);
    const c = evidenceById('D.clipping')!; expect(c.portrait).toBe(false); expect(c.dated).toMatch(/1993/);   // a follow-up story about another woman: not her photograph
    expect(evidenceById('D.detective')!.face.at(-1)).toMatch(/isn't$/);                                     // his last line stops mid-sentence
  });
});

describe('the final room, his house (place E)', () => {
  it('holds the place card, his name, his last pages and what became of him; all four count for the Truth ending', () => {
    const e = evidenceAt('E'), ids = e.map((x) => x.id);
    expect(ids).toEqual(['E.placecard', 'E.notice', 'E.pages', 'E.clipping']); expect(e.every((x) => x.major && x.takeable)).toBe(true);
    expect(evidenceById('E.placecard')!.spot.rooms).toEqual(['final']);                                     // on the table for two
    expect(evidenceById('E.notice')!.face.join(' ')).toMatch(/DALE FENWICK/);                               // his real name
  });
  for (const kind of ['colonial', 'cottage', 'ranch'] as HouseKind[]) it(`${kind}: furnished as his house, the place card is on a table for two with its candle`, () => {
    const parts = buildHouse({ kind, colorway: 0, seed: 101, garage: 'none', litWindows: 0 }, { hollow: true }), shell = houseShell(kind, parts.wallTop!, parts.windowList);
    const items: StoryItem[] = evidenceAt('E').map((x) => ({ model: `evidence:${x.id}`, w: 0.2, d: 0.2, h: 0.02, rooms: x.spot.rooms, on: 'surface' as const }));
    const out = furnish(planFor(kind), shell.glass, 4242, 0.55, items, 'final'), table = out.find((o) => o.model === 'round_wooden_table_02'), card = out.find((o) => o.model === 'evidence:E.placecard');
    expect(table).toBeTruthy(); expect(out.filter((o) => o.model === 'wooden_candlestick' && o.room === table!.room).length).toBe(1);
    expect(card!.room).toBe(table!.room); expect(Math.hypot(card!.x - table!.x, card!.z - table!.z)).toBeLessThan(0.45);
  });
});

describe('story progress', () => {
  it('finds, sees backs and keeps things, and remembers them on the next visit', () => {
    const st = mem(), a = new StoryState(st, 7001);
    expect(a.find('A.letter')).toBe(true); expect(a.find('A.letter')).toBe(false);
    expect(a.seeBack('A.letter')).toBe(false);                                   // the letter has nothing on its back
    a.find('A.photo'); expect(a.seeBack('A.photo')).toBe(true); expect(a.take('A.photo')).toBe(true);
    expect(a.take('A.calendar')).toBe(false);                                     // not found yet, and stays on the wall anyway
    const b = new StoryState(st, 7001); expect(b.has('A.letter')).toBe(true); expect(b.sawBack('A.photo')).toBe(true); expect(b.isTaken('A.photo')).toBe(true);
    expect(b.journal().map((j) => j.id)).toEqual(['A.letter', 'A.photo']); expect(b.journal()[1]!.back).toContain('Lake Ferris');
  });
  it('another city starts with nothing; damaged storage is nothing found', () => {
    const st = mem(); new StoryState(st, 7001).find('A.diary'); expect(new StoryState(st, 42).found.length).toBe(0);
    st.data[STORY_KEY] = '{oops'; expect(new StoryState(st, 7001).found.length).toBe(0);
    expect(validateStory({ version: 1, seed: 1, found: ['A.diary', 'nope', 5], backs: ['A.photo'], taken: ['A.calendar'] }, 1)).toEqual({ version: 1, seed: 1, found: ['A.diary'], backs: [], taken: [], events: [] });
  });
  it('counts the majors the Truth ending needs', () => {
    const s = new StoryState(null, 1); for (const e of evidenceAt('A')) s.find(e.id);
    const p = s.progress('A'); expect(p.found).toBe(p.total); expect(p.majors).toBe(p.majorTotal); expect(p.majorTotal).toBeGreaterThan(3);
  });
});

describe('evidence placed in her house', () => {
  const items: StoryItem[] = evidenceAt('A').map((e) => ({ model: `evidence:${e.id}`, w: e.kind === 'diary' ? 0.31 : 0.2, d: 0.2, h: e.spot.on === 'wall' ? 0.44 : 0.02, rooms: e.spot.rooms, on: e.spot.on === 'wall' ? 'wall' as const : 'surface' as const }));
  for (const kind of ['colonial', 'cottage', 'ranch'] as HouseKind[]) for (const key of [11, 12345, 987654]) {
    it(`${kind} #${key}: every piece is placed, on a surface or a wall, none on top of another`, () => {
      const parts = buildHouse({ kind, colorway: 0, seed: 101, garage: 'none', litWindows: 0 }, { hollow: true }), shell = houseShell(kind, parts.wallTop!, parts.windowList);
      const out = furnish(planFor(kind), shell.glass, key, 0.1, items), ev = out.filter((o) => o.model.startsWith('evidence:'));
      expect(ev.length).toBe(items.length);
      for (const e of ev) expect(e.y, e.model).toBeGreaterThanOrEqual(-0.01);
      for (let i = 0; i < ev.length; i++) for (let j = i + 1; j < ev.length; j++) { const a = ev[i]!, b = ev[j]!; if (Math.abs(a.y - b.y) < 0.05) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.model} / ${b.model}`).toBeGreaterThan(0.1); }
    });
  }
});
