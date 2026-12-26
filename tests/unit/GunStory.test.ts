import { describe, expect, it } from 'vitest';
import { EVIDENCE, GEAR, ROUNDS_SPOTS, evidenceAt, evidenceById } from '../../src/story/evidence';
import { StoryState, STORY_KEY, validateStory } from '../../src/story/StoryState';
import { Story } from '../../src/story/Story';
import { GunHost } from '../../src/gun/GunHost';
import { furnish, type StoryItem } from '../../src/world/interiors/furnish';
import { planFor } from '../../src/world/interiors/plans';
import { houseShell } from '../../src/world/interiors/shell';
import { buildHouse, type HouseKind } from '../../src/world/House';

const mem = () => { const data: Record<string, string> = {}; return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } }; };
const hooks = { load: async () => null, add: () => {}, remove: () => {}, examine: () => {}, inside: () => true };
const story = (st = mem()) => { const s = new Story(st, 7001, hooks); s.hideout = { key: 40, x: 0, z: 0, neglected: true }; s.marlowes = { key: 20 } as never; return s; };
const models = (s: Story, key: number) => s.itemsFor(key).map((i) => i.model);

describe('the revolver and the rounds in the story (GUN_PLAN G6)', () => {
  it('are gear: found by id and kept in the journal, but never counted among a place\u2019s pieces or the Truth ending\u2019s', () => {
    for (const g of GEAR) { expect(evidenceById(g.id)).toBe(g); expect(g.takeable && g.gear && !g.major).toBe(true); expect(EVIDENCE.includes(g)).toBe(false); }
    expect(evidenceAt('D').some((e) => e.gear)).toBe(false);
    const s = new StoryState(null, 1), before = s.progress('D'); s.find('D.revolver'); expect(s.take('D.revolver')).toBe(true);
    expect(s.progress('D')).toEqual(before); expect(s.journal().map((j) => j.id)).toEqual(['D.revolver']);
  });
  it('the revolver lies beside the detective\u2019s page, as one piece on a surface; alone once the page is taken; gone once taken', () => {
    const st = mem(), s = story(st);
    expect(models(s, 40)).toContain('evidence:D.detective+D.revolver'); expect(models(s, 40).filter((m) => m.includes('D.revolver')).length).toBe(1);
    const pair = s.itemsFor(40).find((i) => i.model.includes('+'))!; expect(pair.w).toBeGreaterThan(0.3); expect(pair.on).toBe('surface');
    s.state.find('D.detective'); s.state.take('D.detective'); expect(models(s, 40)).toContain('evidence:D.revolver');
    s.state.find('D.revolver'); s.state.take('D.revolver'); expect(models(s, 40).some((m) => m.includes('revolver'))).toBe(false);
    expect(models(story(st), 40).some((m) => m.includes('revolver'))).toBe(false);                       // taken stays taken on the next visit
  });
  it('the box of rounds is left only where it was chosen, and only when the level has a loose round', () => {
    const s = story(); expect([...models(s, 20), ...models(s, 40)].some((m) => m.includes('D.rounds'))).toBe(false);   // (no spot chosen: Difficult and Extreme)
    s.rounds = ROUNDS_SPOTS.find((r) => r.place === 'B')!; expect(models(s, 20)).toContain('evidence:D.rounds'); expect(models(s, 40)).not.toContain('evidence:D.rounds');
    expect(s.itemsFor(20).find((i) => i.model === 'evidence:D.rounds')!.rooms).toEqual(s.rounds.rooms);
    s.rounds = ROUNDS_SPOTS.find((r) => r.place === 'D')!; expect(models(s, 40)).toContain('evidence:D.rounds'); expect(models(s, 20)).not.toContain('evidence:D.rounds');
  });
  it('what is in the gun is kept between visits, and damaged or unowned records are dropped', () => {
    const st = mem(), a = new StoryState(st, 7001); a.find('D.revolver'); a.take('D.revolver'); a.keepGun({ chambers: 'feelff', top: 3, loose: 1 });
    expect(new StoryState(st, 7001).gun).toEqual({ chambers: 'feelff', top: 3, loose: 1 });
    const raw = JSON.parse(st.data[STORY_KEY]!);
    expect(validateStory({ ...raw, gun: { chambers: 'xxxxxx', top: 0, loose: 0 } }, 7001).gun).toBeUndefined();
    expect(validateStory({ ...raw, gun: { chambers: 'llllll', top: 9, loose: 0 } }, 7001).gun).toBeUndefined();
    expect(validateStory({ ...raw, taken: [] }, 7001).gun).toBeUndefined();                              // a kept gun needs the revolver taken
  });
  it('the gun\u2019s chambers, hammer position and pocket go out and come back the same', () => {
    const g = new GunHost(); g.give(2, 1); const s = g.saved(); expect(s.chambers.split('').filter((c) => c === 'l').length).toBe(2); expect(s.loose).toBe(1);
    const h = new GunHost(); h.restore({ chambers: 'lfelfe', top: 4, loose: 3 }); expect(h.state.owned).toBe(true); expect(h.saved()).toEqual({ chambers: 'lfelfe', top: 4, loose: 3 });
    expect(h.cylinder.live()).toBe(2); expect(h.cylinder.open || h.cylinder.cocked).toBe(false);
  });
});

describe('the revolver with the page, placed in the empty house', () => {
  const D = evidenceAt('D'), size = { 'D.detective+D.revolver': { w: 0.36, d: 0.28 }, 'D.notebook': { w: 0.31, d: 0.22 } } as Record<string, { w: number; d: number }>;
  const items: StoryItem[] = [...D.filter((e) => e.id !== 'D.detective').map((e) => e.id), 'D.detective+D.revolver'].map((id) => ({ model: `evidence:${id}`, w: size[id]?.w ?? 0.2, d: size[id]?.d ?? 0.2, h: 0.04, rooms: ['hall', 'living', 'kitchen'], on: 'surface' as const }));
  for (const kind of ['colonial', 'cottage', 'ranch'] as HouseKind[]) for (const key of [11, 12345]) {
    it(`${kind} #${key}: the pair is placed with the rest`, () => {
      const parts = buildHouse({ kind, colorway: 0, seed: 101, garage: 'none', litWindows: 0 }, { hollow: true }), shell = houseShell(kind, parts.wallTop!, parts.windowList);
      const out = furnish(planFor(kind), shell.glass, key, 0.85, items), ev = out.filter((o) => o.model.startsWith('evidence:'));
      expect(ev.map((e) => e.model)).toContain('evidence:D.detective+D.revolver'); expect(ev.length).toBe(items.length);
    });
  }
});

describe('the revolver waits for the final pursuit (GUN_PLAN: "only once the final pursuit has begun")', () => {
  it('its place beside the page is kept empty until then, and it is put there when the pursuit begins', async () => {
    const { vi } = await import('vitest');
    vi.doMock('../../src/story/EvidenceProps', async () => { const { Group } = await import('three'); return { buildEvidence: async () => ({ root: new Group(), w: 0.2, h: 0.2, rest: 'stand', dispose: () => {} }) }; });
    vi.resetModules(); const { Story: S } = await import('../../src/story/Story'); const { Group } = await import('three');
    let ready = false; const added: string[] = [];
    const s = new S(null, 7001, { ...hooks, add: (i: { id: string }) => { added.push(i.id); }, gunReady: () => ready }); s.hideout = { key: 40, x: 0, z: 0, neglected: true };
    const it = s.itemsFor(40).find((i) => i.model.includes('+'))!; expect(it.model).toBe('evidence:D.detective+D.revolver');
    await s.placed('h40', new Group(), [{ model: it.model, x: 1, y: 0.7, z: 2, ry: 0.4, room: 'living' } as never]);
    expect([...s.objects().keys()]).toEqual(['D.detective']); expect(added).toEqual(['D.detective']);
    ready = true; await s.reveal();
    expect([...s.objects().keys()].sort()).toEqual(['D.detective', 'D.revolver']); expect(added).toContain('D.revolver');
    await s.reveal(); expect(added.filter((a) => a === 'D.revolver').length).toBe(1);                                 // only once
    vi.doUnmock('../../src/story/EvidenceProps'); vi.resetModules();
  });
});
