/**
 * How the game decides whether to open on the cinematic opening and the main menu, and the small knobs the tools use. Pure (takes the query string), unit-tested.
 *
 * The menu is the default: a plain address (and one carrying anything unrelated, such as a sharing link's tracking tag) opens on it. The demo, the test
 * scenes and the developer tools keep going straight past it (`DEV_ENTRIES`), `?nomenu` and `?play` always do, and `?menu` asks for it over a developer address.
 */
export const GAME_TITLE = 'THE NEVERENDING';
export const MENU_IS_DEFAULT = true;
/** `?sighting` (the demo), `?world=` (test streets; the measurement tools always send one), `?hunt=` (try the hunt without the menu), `?nogui` (stills). */
const DEV_ENTRIES = ['sighting', 'world', 'hunt', 'nogui'];
/**
 * The time of day of the opening, the menu and the game that follows it: the existing `night` (src/atmosphere/Presets: cold moonlight, half-strength lamps, desaturated, the flashlight is what you see by).
 * The owner asked for a darker setting and look (2026-12-22). A time of day the player chose in the pause menu (saved) and `?env=` still win; `?env=dusk` is the old overcast dusk.
 */
export const MENU_ENV = 'night' as const;

export interface MenuFlags {
  /** the menu flow is on at all */ menu: boolean;
  /** play the cinematic opening before the menu (?intro=0 goes straight to the menu) */ intro: boolean;
  /** wait for "click to begin" (needed for sound; ?gate=0 is for tests, which have no user gesture) */ gate: boolean;
  /** which baked start place: an id or an index (?hero=dusk-glow), null = the default */ hero: string | null;
}

export function menuFlags(search: string, isDefault = MENU_IS_DEFAULT): MenuFlags {
  const q = new URLSearchParams(search), has = (k: string): boolean => q.has(k);
  const menu = has('nomenu') ? false : has('menu') || (isDefault && !DEV_ENTRIES.some(has));
  const off = (k: string): boolean => { const v = q.get(k); return v === '0' || v === 'off' || v === 'false'; };
  // `?play` is the older "straight into the street" entry used by the tools: it never opens the menu
  return { menu: menu && !has('play'), intro: !off('intro'), gate: !off('gate'), hero: q.get('hero') || null };
}
export const menuRequested = (search: string = typeof location === 'undefined' ? '' : location.search): boolean => menuFlags(search).menu;
