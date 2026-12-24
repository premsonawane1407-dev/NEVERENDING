import { describe, expect, it } from 'vitest';
import { GAME_TITLE, MENU_IS_DEFAULT, menuFlags, menuRequested } from '../../src/menu/entry';

describe('menu entry flags', () => {
  it('the title is THE NEVERENDING, in one place', () => { expect(GAME_TITLE).toBe('THE NEVERENDING'); });
  it('while the menu is built behind the current entry it is off unless asked for', () => {
    expect(MENU_IS_DEFAULT).toBe(false); expect(menuFlags('').menu).toBe(false); expect(menuFlags('?world=lab').menu).toBe(false); expect(menuFlags('?menu').menu).toBe(true); expect(menuRequested('?menu&intro=0')).toBe(true);
  });
  it('once it is the default, ?nomenu turns it off again (the measurement tools use that)', () => {
    expect(menuFlags('', true).menu).toBe(true); expect(menuFlags('?nomenu', true).menu).toBe(false); expect(menuFlags('?menu&nomenu', false).menu).toBe(false);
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
