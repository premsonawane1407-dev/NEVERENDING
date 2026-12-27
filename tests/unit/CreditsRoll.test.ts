import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROLL, niceLicence, rollAt, rollSections, rollTiming, type CreditsFile } from '../../src/ui/CreditsRoll';
import { MUSIC_TRACKS } from '../../src/audio/music.data';

const file = JSON.parse(readFileSync(new URL('../../public/credits.json', import.meta.url), 'utf8')) as CreditsFile;

describe('end credits (src/ui/CreditsRoll.ts)', () => {
  it('lists every credit in the game\'s credits file, every CC BY one with its licence', () => {
    const all = [...(file.required ?? []), ...(file.courtesy ?? [])], s = rollSections(file), items = s.flatMap((x) => x.items);
    const sounders = new Set(all.filter((e) => e.group === 'sound').map((e) => (e.authors ?? []).join(', ')));
    expect(items.length).toBe(all.filter((e) => e.group !== 'sound').length + sounders.size + 1);   // each recordist once (+ the motion capture, which is not in the file)
    for (const e of file.required ?? []) if (/^CC-BY/.test(e.license ?? '')) {
      const title = (e.title ?? '').replace(/\.(wav|aiff?|mp3|ogg|flac)$/i, '').trim(), lic = niceLicence(e.license)!;
      expect(items.some((i) => i.what.includes(title) && (i.licence === lic || i.what.includes(lic))), e.title).toBe(true);
    }
    for (const e of all) expect(items.some((i) => i.who.includes((e.authors ?? [])[0] ?? '') || i.who === e.title), e.id).toBe(true);
    expect(s.map((x) => x.heading)).toEqual(expect.arrayContaining(['The Huntress', 'Music', 'Sound', 'The town', 'Inside the houses']));
  });
  it('the piece under the credits leads the music', () => {
    const music = rollSections(file).find((x) => x.heading === 'Music')!;
    expect(music.items[0]!.what).toBe('I Want to go Home');
    expect(MUSIC_TRACKS['credits_home']?.role).toBe('credits');
  });
  it('is timed to the music: the last card comes as it ends, at a readable speed', () => {
    const music = MUSIC_TRACKS['credits_home']!.duration, vh = 1080;
    const T = rollTiming(9000, vh, music);
    expect(T.speed).toBeGreaterThanOrEqual(ROLL.minSpeed); expect(T.speed).toBeLessThanOrEqual(ROLL.maxSpeed);
    expect(T.end).toBeCloseTo(music, 0); expect(T.settle + ROLL.endHold).toBeLessThanOrEqual(T.fade + 1e-6);
    const fast = rollTiming(60000, vh, music); expect(fast.speed).toBe(ROLL.maxSpeed); expect(fast.end).toBeGreaterThan(music);   // too many names: never faster than readable, the roll runs on
    expect(rollTiming(9000, 540, music).speed).toBeLessThan(T.speed);                           // a smaller screen: slower in pixels, the same in lines
  });
  it('goes to black after the ending card, rolls, and fades out', () => {
    const T = rollTiming(9000, 1080, 194), travel = 9000 + 540;
    expect(rollAt(1, T, travel)).toMatchObject({ black: 0, scroll: 0, alpha: 1, done: false });
    expect(rollAt(ROLL.lead + ROLL.toBlack, T, travel).black).toBe(1);
    expect(rollAt(T.settle, T, travel).scroll).toBeCloseTo(travel, 0);
    expect(rollAt(T.end - 0.01, T, travel).alpha).toBeLessThan(0.01); expect(rollAt(T.end, T, travel).done).toBe(true);
  });
});
