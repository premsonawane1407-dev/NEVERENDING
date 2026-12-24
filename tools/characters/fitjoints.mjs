/** Write the joints of a fit file as JSON for the rig viewer overlay:  node tools/characters/fitjoints.mjs tools/characters/rigs/crying.fit.json captures/char/crying_joints.json */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildJoints, CALM_FIT } from './joints.mjs';
const [fitPath, out] = process.argv.slice(2); const fit = { ...CALM_FIT, ...JSON.parse(readFileSync(fitPath, 'utf8')) };
writeFileSync(out, JSON.stringify({ joints: buildJoints(fit) })); console.log('wrote', out);
