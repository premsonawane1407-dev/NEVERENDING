import { describe, expect, it } from 'vitest';
import { GAME_TITLE, MENU_IS_DEFAULT, menuFlags, menuRequested } from '../../src/menu/entry';

describe('menu entry flags', () => {
  it('the title is THE NEVERENDING, in one place', () => { expect(GAME_TITLE).toBe('THE NEVERENDING'); });
  it('the plain address opens on the main menu, also with a tag a shared link picked up', () => {
    expect(MENU_IS_DEFAULT).toBe(true); expect(menuFlags('').menu).toBe(true); expect(menuFlags('?utm_source=x').menu).toBe(true); expect(menuFlags('?intro=0').menu).toBe(true);
  });
  it('the demo, the test scenes and the developer tools still go straight past it', () => {
    for (const s of ['?sighting', '?sighting=hunter', '?world=lab', '?hunt=now', '?nogui&nohud&fresh']) expect(menuFlags(s).menu, s).toBe(false);
  });
  it('?menu asks for it anywhere, and ?nomenu turns it off (the old Camera Lab)', () => {
    expect(menuFlags('?menu&world=lab').menu).toBe(true); expect(menuRequested('?menu&intro=0')).toBe(true); expect(menuFlags('?nomenu').menu).toBe(false); expect(menuFlags('?menu&nomenu').menu).toBe(false);
  });
  it('the older ?play entry never opens the menu', () => { expect(menuFlags('?menu&play').menu).toBe(false); expect(menuFlags('?play', true).menu).toBe(false); });
  it('intro and gate are on unless switched off with 0 / off / false', () => {
    expect(menuFlags('?menu')).toEqual({ menu: true, intro: true, gate: true, hero: null });
    expect(menuFlags('?menu&intro=0&gate=0')).toEqual({ menu: true, intro: false, gate: false, hero: null });
    expect(menuFlags('?menu&intro=off&gate=false')).toMatchObject({ intro: false, gate: false }); expect(menuFlags('?menu&intro=1&gate=yes')).toMatchObject({ intro: true, gate: true });
  });
  it('picks a start place by id or index, and an empty value means the default', () => {
    expect(menuFlags('?menu&hero=dusk-glow').hero).toBe('dusk-glow'); expect(menuFlags('?menu&hero=2').hero).toBe('2'); expect(menuFlags('?menu&hero=').hero).toBeNull();
  });
});
