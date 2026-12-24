/**
 * Connects the baked hero place (HeroPlace.ts, pure) to the real city: installed on the Lab BEFORE it builds, so the city is generated, preloaded and the
 * camera put at the hero place in one go (no second preload at the old spawn). If the place no longer matches the live city it is refused and the game
 * falls back to its old spawn: the menu then plays its calm opening without the glide.
 */
import type { Spawn } from '../city/CityScene';
import type { CityWorld } from '../city/CityWorld';
import { GLIDE_DISTANCE } from './IntroShots';
import { heroSpawn, resolveHero, type HeroData } from './HeroPlace';

export interface HeroResolution { hero: HeroData | null; refused: string | null }
let last: HeroResolution = { hero: null, refused: 'not resolved yet' };
/** What the last call to the hook found. The director reads it once the Lab has been built. */
export const resolvedHero = (): HeroResolution => last;

/** The function to put in `lab.spawnOverride` for the start place `want` (an id, an index, or null for the default). */
export function heroSpawnOverride(want: string | null): (world: CityWorld) => Spawn | null {
  return (world) => {
    last = resolveHero(world, want, GLIDE_DISTANCE);
    if (!last.hero) { console.warn(`[menu] start place refused (${last.refused}); using the old spawn without the opening glide`); return null; }
    console.info(`[menu] start place: ${last.hero.id}`);
    return heroSpawn(last.hero);
  };
}
