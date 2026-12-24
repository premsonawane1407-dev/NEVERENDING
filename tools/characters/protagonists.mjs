/**
 * The other playable people, converted by humanoid.mjs. Both are CC BY 4.0 (credited in assets/manifest.json and the game's Credits).
 *   node tools/characters/protagonists.mjs [daren|suit]
 * To add another Mixamo-rigged person: put the GLB in the folder below, add an entry here and one in src/player/protagonists.ts.
 */
import { resolve } from 'node:path';
import { rebind, root } from './humanoid.mjs';

const FOLDER = 'assets from user/horror character/the Huntress/holding chainsaw';
const mixamo = { sourceName: (name) => name, bare: (n) => n.getName().replace(/^mixamorig[:_]?/, '').replace(/_\d+$/, '') };
const by = (title, author, profile, source) => ({ title: `${title} (adapted)`, author: `${author} (${profile})`, license: 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)', source, changes: 're-skeletoned, simplified, textures reduced, materials converted' });
const solid = (roughness, px, extra = {}) => ({ alpha: 'OPAQUE', double: false, roughness, px, normal: 512, simplify: 0, ...extra });

const PEOPLE = {
  daren: {
    ...mixamo, src: 'daren_-_lod_man_character.glb', scale: 0.01, drop: /(?!)/,
    material: (name) => (/Body/.test(name) ? solid(0.6, 1024, { alpha: 'MASK', cutoff: 0.5 }) : /Shoes/.test(name) ? solid(0.5, 512, { alpha: 'MASK', cutoff: 0.5, double: true }) : solid(0.85, 1024, { double: true })),
    extras: by('Daren - LOD Man character', 'Egunoff', 'https://sketchfab.com/egunoff', 'https://sketchfab.com/3d-models/daren-lod-man-character-682af9b4e83b4bcbba145b2596ba2abe'),
  },
  suit: {
    ...mixamo, src: 'male_character_in_suit.glb', scale: 1, drop: /Teeth/,
    material: (name) => (/Eyeball/.test(name) ? solid(0.2, 256, { normal: 0 }) : /Eyelash/.test(name) ? solid(0.8, 256, { normal: 0 }) : /haircut/.test(name) ? solid(0.65, 1024, { normal: 0, simplify: 0.55, double: true }) : /outfit/.test(name) ? solid(0.8, 1024, { double: true, simplify: 0.55 }) : solid(0.55, 1024)),
    extras: by('Male Character in Suit', 'sthaarpit', 'https://sketchfab.com/sthaarpit', 'https://skfb.ly/pzrBP'),
  },
};

for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(PEOPLE)) {
  const p = PEOPLE[id]; if (!p) throw new Error(`no such person: ${id}`);
  await rebind({ ...p, src: resolve(root, FOLDER, p.src), out: resolve(root, `public/assets/models/${id}.glb`), asset: { skin: id, generator: 'tools/characters/protagonists.mjs', extras: p.extras } });
}
