import type { ZoneRegion } from '../atmosphere/Zones';
import { Z_FAR, Z_NEAR } from './Layout';

/**
 * Atmosphere zones of the straight Lab street (the demonstration map). Each zone is a soft-edged strip along the street; the neighbourhood generator will
 * hand out the same kind of region per chunk (tagged with the chunk key) so a procedural street gets its own variety.
 *
 *   clear        near end: thin air, hardly any visible scatter (most streets should look like this)
 *   tree-lined   leafy stretch: some dust and haze, key-light shafts show through the canopy gaps
 *   misty yards  low ground mist pockets behind the houses and in the yards, otherwise clear
 *   abandoned    far end: lamps dead, more dust, patchy fog that the few working lights pick out
 * Dense atmosphere is NOT a zone: it is an event (AtmosphereSystem.pushEvent) reserved for scripted horror moments.
 */
export function labStreetZones(groundY: (x: number, z: number) => number): ZoneRegion[] {
  const L = 48;   // lateral reach of the strips (m): street + front yards + backyards
  const strip = (z0: number, z1: number, feather: number): ZoneRegion['shape'] => ({ kind: 'box', x0: -L, z0: Math.min(z0, z1), x1: L, z1: Math.max(z0, z1), feather });
  const zones: ZoneRegion[] = [
    { id: 'clear', tag: 'lab', shape: strip(Z_NEAR + 20, -22, 26), params: { dust: 0.12, shafts: 0.18, scatter: 0.55, noise: 0.12 }, fog: { gain: 0.62, y: 3, height: 10 } },
    { id: 'tree-lined', tag: 'lab', shape: strip(-22, -98, 26), params: { dust: 0.55, shafts: 1.0, scatter: 0.9, noise: 0.35 }, fog: { gain: 1.08, y: 3, height: 10 } },
    { id: 'misty-yards', tag: 'lab', shape: strip(-98, -152, 24), params: { dust: 0.45, shafts: 0.4, scatter: 1.1, noise: 0.55 } },
    { id: 'abandoned', tag: 'lab', shape: strip(-152, Z_FAR - 20, 26), params: { dust: 0.8, shafts: 0.2, scatter: 1.4, noise: 0.7 }, fog: { gain: 1.65, y: 3, height: 10 } },
  ];
  // ground-hugging mist pockets in the backyards / yards of the misty stretch and one low pool at the abandoned end
  const pocket = (id: string, x: number, z: number, r: number, gain: number): ZoneRegion => {
    const y = groundY(x, z); return { id, tag: 'lab', shape: { kind: 'circle', x, z, r, feather: r * 0.7 }, fog: { gain, y: y + 0.7, height: 1.5 } };
  };
  zones.push(pocket('mist-left', -26, -118, 24, 3.4), pocket('mist-right', 24, -134, 26, 3.0), pocket('mist-road', 0, -176, 26, 2.6), pocket('mist-back', -30, -190, 24, 3.2));
  return zones;
}
