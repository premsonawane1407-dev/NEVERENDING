/**
 * The survivor you hunt when you play as her, and the first protagonist: "Realistic Female" by Biviyt (CC BY-SA 4.0), converted by humanoid.mjs.
 * The result is an adaptation of a ShareAlike work, so public/assets/models/survivor.glb is itself CC BY-SA 4.0 (survivor.LICENSE.txt beside it).
 *   node tools/characters/prey.mjs [out.glb]
 */
import { resolve } from 'node:path';
import { rebind, root } from './humanoid.mjs';

/** what this rig (Reallusion Character Creator) calls our bones */
const source = (name) => {
  const side = /^(Left|Right)(.*)$/.exec(name);
  if (!side) return { Hips: 'Hip', Spine: 'Waist', Spine1: 'Spine01', Spine2: 'Spine02', Neck: 'NeckTwist01', Head: 'Head' }[name];
  const s = side[1][0], rest = side[2], finger = /^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/.exec(rest);
  if (finger) return `${s}_${finger[1] === 'Middle' ? 'Mid' : finger[1]}${finger[2]}`;
  return `${s}_${{ Shoulder: 'Clavicle', Arm: 'Upperarm', ForeArm: 'Forearm', Hand: 'Hand', UpLeg: 'Thigh', Leg: 'Calf', Foot: 'Foot', ToeBase: 'ToeBase' }[rest]}`;
};
const cut = /Hair|Scalp|Brow|Eyelash/, cloth = /Shirt|shorts|Underwear/i, skinny = /Skin|Nails/;

await rebind({
  src: resolve(root, 'assets from user/horror character/the Huntress/holding chainsaw/realistic_female.glb'),
  out: process.argv[2] ?? resolve(root, 'public/assets/models/survivor.glb'),
  sourceName: source, bare: (n) => n.getName().replace(/^CC_Base_/, '').replace(/_\d+$/, ''), turn: true, drop: /Tongue|Teeth|Tearline|Occlusion|Cornea/,
  material: (name) => ({
    alpha: cut.test(name) ? 'MASK' : 'OPAQUE', double: cut.test(name) || cloth.test(name),
    roughness: cut.test(name) ? 0.65 : cloth.test(name) ? 0.85 : skinny.test(name) ? 0.55 : /Eye/.test(name) ? 0.2 : 0.45,
    px: /Skin_(Head|Body|Leg|Arm)|Shirt|shorts|Hair/.test(name) ? 1024 : /Eye/.test(name) ? 256 : 512,
    normal: skinny.test(name) || cloth.test(name) ? 512 : 0,
    simplify: skinny.test(name) || cloth.test(name) || /Heels/.test(name) ? 0.5 : 0,
  }),
  asset: { skin: 'survivor', generator: 'tools/characters/prey.mjs', extras: { title: 'Realistic Female (adapted)', author: 'Biviyt (https://sketchfab.com/Biviyt)', license: 'CC-BY-SA-4.0 (http://creativecommons.org/licenses/by-sa/4.0/)', source: 'https://skfb.ly/owqND', changes: 're-skeletoned, re-posed to the same pose, simplified, textures reduced, materials converted' } },
});
