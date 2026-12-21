/**
 * Deterministic seeded randomness for the endless street (DECISIONS Q9).
 * Same (worldSeed, index, layer) always yields the same stream, so a revisited
 * segment is identical and nothing needs to be stored.
 */

/** 32-bit integer hash of three integers (murmur3-style finaliser mixing). */
export function hash32(worldSeed: number, index: number, layer: number): number {
  let h = (worldSeed | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (index | 0), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h ^ (layer | 0), 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** mulberry32 PRNG; returns a function producing floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Convenience: a PRNG stream for one layer of one street segment. */
export function segmentRng(worldSeed: number, segmentIndex: number, layer: number): () => number {
  return mulberry32(hash32(worldSeed, segmentIndex, layer));
}
