/**
 * Plants cut out of the downloaded vegetation models (pure data, no three.js: LotDress / Woods decide where they grow, Flora.ts turns the same names into meshes).
 * Node names are those of the ingested files (tools/city/nodes.mjs lists them); the loader sanitises them (spaces -> _, dots removed) before they are matched.
 */
export type GroundPiece = 'tuft' | 'daisies' | 'willow' | 'fern_a' | 'fern_b' | 'fern_c' | 'fern_d' | 'fern_e' | 'fern_f';
export interface GroundSpec { source: 'grass_tufts' | 'daisies' | 'willow_shrub' | 'vegetation_pack'; /** [] = the whole model */ nodes: string[]; normals: 'up' | 'crown'; /** albedo gain of the leaf cards */ gain: number; /** distance up to which it is drawn */ reach: number }
export const GROUND: Record<GroundPiece, GroundSpec> = {
  tuft: { source: 'grass_tufts', nodes: ['Object_8', 'Object_10', 'Object_12'], normals: 'up', gain: 0.55, reach: 30 },
  daisies: { source: 'daisies', nodes: [], normals: 'up', gain: 0.8, reach: 34 },
  willow: { source: 'willow_shrub', nodes: [], normals: 'crown', gain: 1.0, reach: 42 },
  fern_a: { source: 'vegetation_pack', nodes: ['Object_84'], normals: 'up', gain: 1.0, reach: 26 },
  fern_b: { source: 'vegetation_pack', nodes: ['Object_90'], normals: 'up', gain: 1.0, reach: 26 },
  fern_c: { source: 'vegetation_pack', nodes: ['Object_92'], normals: 'up', gain: 1.0, reach: 26 },
  fern_d: { source: 'vegetation_pack', nodes: ['Object_94'], normals: 'up', gain: 1.0, reach: 26 },
  fern_e: { source: 'vegetation_pack', nodes: ['Object_96'], normals: 'up', gain: 1.0, reach: 26 },
  fern_f: { source: 'vegetation_pack', nodes: ['Object_98'], normals: 'up', gain: 1.0, reach: 26 },
};
export const FERNS: GroundPiece[] = ['fern_a', 'fern_b', 'fern_c', 'fern_d', 'fern_e', 'fern_f'];
/** only the willow is solid (a shrub you cannot walk through); grass, flowers and ferns are walked over */
export const GROUND_SOLID: Partial<Record<GroundPiece, number>> = { willow: 0.32 };

export interface GroundItem { piece: GroundPiece; x: number; z: number; ry: number; s: number }
export interface TreeSource { /** mesh names of the branches / trunk and of the leaf cards */ branches: string[]; leaves: string[]; /** model units -> metres */ scale: number; /** colour multiplier of the leaf cards (autumn olive / yellow / orange: the model's own greens are far brighter than the street) */ tint: [number, number, number]; trunkR: number }
/** Trees of "Realistic Trees Collection" (the 41 k-triangle Large001 and the 2 m Bush006 are left out: too heavy / too small). */
export const COLLECTION_TREES: TreeSource[] = [
  { branches: ['Tree EZTree0.Large_branches_0'], leaves: ['Tree EZTree0.Large_leaves_0'], scale: 0.1, tint: [0.62, 0.50, 0.26], trunkR: 0.34 },
  { branches: ['Tree EZTree0.Medium010_branches.010_0'], leaves: ['Tree EZTree0.Medium010_leaves.010_0'], scale: 0.1, tint: [0.48, 0.52, 0.26], trunkR: 0.26 },
  { branches: ['Tree EZTree0.Medium011_branches.011_0'], leaves: ['Tree EZTree0.Medium011_leaves.011_0'], scale: 0.1, tint: [0.70, 0.46, 0.22], trunkR: 0.22 },
  { branches: ['Tree EZTree1.Large009_branches.009_0'], leaves: ['Tree EZTree1.Large009_leaves.009_0'], scale: 0.1, tint: [0.46, 0.50, 0.28], trunkR: 0.34 },
  { branches: ['Tree EZTree1.Medium002_branches.002_0'], leaves: ['Tree EZTree1.Medium002_leaves.002_0'], scale: 0.1, tint: [0.58, 0.48, 0.26], trunkR: 0.24 },
];
export const PINE: TreeSource & { groundY: number } = { branches: ['Pine01_LOD0_M_Bark.003_0'], leaves: ['Pine01_LOD0_M_Branch.003_0'], scale: 1, tint: [0.62, 0.68, 0.5], trunkR: 0.24, groundY: 0.45 };   // the model's exposed roots are buried: the ground sits 45 cm up its trunk
