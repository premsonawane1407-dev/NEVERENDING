/**
 * What the player has found (stage 2 of docs/EXPANSION/PLAN.md): every piece of evidence examined, every hidden back seen, what was taken,
 * kept across visits in the browser's storage per city (a piece found stays found; the directive's "persistent story progression").
 * Pure and hand-validated like Settings and SaveGame: damaged storage is "nothing found yet", never an exception.
 * The endings read this (PLAN Act VII): the Truth ending needs every major piece.
 */
import { EVIDENCE, evidenceById, type PlaceId } from './evidence';

export const STORY_KEY = 'neverending.story';
export interface StoryStorage { getItem(k: string): string | null; setItem(k: string, v: string): void }
export interface StoryData { version: 1; seed: number; found: string[]; backs: string[]; taken: string[]; /** story events that have happened (the first encounter...) */ events: string[]; /** the revolver once taken (GUN_PLAN G6): what is in it and in the pocket */ gun?: GunKept }
/** The six chambers as l(ive), f(ired), e(mpty) from chamber 0, the chamber under the hammer, the loose rounds carried. */
export interface GunKept { chambers: string; top: number; loose: number }

const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!evidenceById(x)))] : []);

export function validateStory(raw: unknown, seed: number): StoryData {
  const r = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!r || r['version'] !== 1 || r['seed'] !== seed) return { version: 1, seed, found: [], backs: [], taken: [], events: [] };
  const found = ids(r['found']), backs = ids(r['backs']).filter((b) => found.includes(b)), taken = ids(r['taken']).filter((t) => found.includes(t) && evidenceById(t)!.takeable);
  const events = Array.isArray(r['events']) ? [...new Set(r['events'].filter((x): x is string => typeof x === 'string' && /^[a-z0-9.:-]{1,40}$/i.test(x)))] : [];
  const g = r['gun'] as Record<string, unknown> | undefined, gun: GunKept | null = g && typeof g === 'object' && typeof g['chambers'] === 'string' && /^[lfe]{6}$/.test(g['chambers']) && Number.isInteger(g['top']) && (g['top'] as number) >= 0 && (g['top'] as number) < 6 && Number.isInteger(g['loose']) && (g['loose'] as number) >= 0 && (g['loose'] as number) <= 50
    ? { chambers: g['chambers'], top: g['top'] as number, loose: g['loose'] as number } : null;
  return { version: 1, seed, found, backs, taken, events, ...(gun && taken.includes('D.revolver') ? { gun } : {}) };
}

export class StoryState {
  private data: StoryData;
  /** something changed (the journal redraws, the save is written) */
  onChange: ((what: 'found' | 'back' | 'taken', id: string) => void) | null = null;
  constructor(private readonly storage: StoryStorage | null, readonly seed: number) {
    let raw: unknown = null; try { raw = storage ? JSON.parse(storage.getItem(STORY_KEY) ?? 'null') : null; } catch { raw = null; }
    this.data = validateStory(raw, seed);
  }
  private save(): void { try { this.storage?.setItem(STORY_KEY, JSON.stringify(this.data)); } catch { /* storage full or blocked: progress lives for this visit */ } }
  has(id: string): boolean { return this.data.found.includes(id); }
  sawBack(id: string): boolean { return this.data.backs.includes(id); }
  isTaken(id: string): boolean { return this.data.taken.includes(id); }
  get found(): readonly string[] { return this.data.found; }
  /** Examined for the first time: true when it is new. */
  find(id: string): boolean { if (!evidenceById(id) || this.has(id)) return false; this.data.found.push(id); this.save(); this.onChange?.('found', id); return true; }
  seeBack(id: string): boolean { const e = evidenceById(id); if (!e?.back || !this.has(id) || this.sawBack(id)) return false; this.data.backs.push(id); this.save(); this.onChange?.('back', id); return true; }
  take(id: string): boolean { const e = evidenceById(id); if (!e?.takeable || !this.has(id) || this.isTaken(id)) return false; this.data.taken.push(id); this.save(); this.onChange?.('taken', id); return true; }
  /** How much of a place has been found, majors and all. */
  progress(place?: PlaceId): { found: number; total: number; majors: number; majorTotal: number } {
    const list = EVIDENCE.filter((e) => !place || e.place === place), got = list.filter((e) => this.has(e.id));
    return { found: got.length, total: list.length, majors: got.filter((e) => e.major).length, majorTotal: list.filter((e) => e.major).length };
  }
  /** The journal, in the order things were found. */
  journal(): Array<{ id: string; title: string; note: string; back: string | null; taken: boolean }> {
    return this.data.found.map((id) => { const e = evidenceById(id)!; return { id, title: e.title, note: e.note, back: this.sawBack(id) ? e.backNote ?? null : null, taken: this.isTaken(id) }; });
  }
  /** The revolver as it was last kept (null until it is taken). */
  get gun(): GunKept | null { return this.data.gun ?? null; }
  keepGun(k: GunKept): void { const o = this.data.gun; if (o && o.chambers === k.chambers && o.top === k.top && o.loose === k.loose) return; this.data.gun = { ...k }; this.save(); }
  happened(ev: string): boolean { return this.data.events.includes(ev); }
  happen(ev: string): void { if (this.happened(ev)) return; this.data.events.push(ev); this.save(); }
  forget(ev: string): void { const i = this.data.events.indexOf(ev); if (i < 0) return; this.data.events.splice(i, 1); this.save(); }
  reset(): void { this.data = { version: 1, seed: this.seed, found: [], backs: [], taken: [], events: [] }; this.save(); }
}
