/**
 * Build a game-ready Huntress state from the owner's original GLB: retopology + bake, then rig, then free the hair that rests on her body (hairfree.mjs).
 *   node tools/characters/build.mjs calm|hunter|chainsaw|crying [--shoulder 0.018] [--skip-bake]
 * Output: public/assets/characters/huntress_<state>.glb (+ _masks.png). The baked, unrigged intermediate is kept in captures/char/baked/.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../perf/browser.mjs';

const SRC = { calm: 'calm version/calm version horror character 2.glb', hunter: 'hunter/horror character 2.glb', chainsaw: 'holding chainsaw/huntress with chainsaw , character 2.glb', crying: 'crying/crying character 2.glb' };
const a = process.argv.slice(2), state = a[0]; if (!SRC[state]) { console.error('usage: build.mjs calm|hunter|chainsaw|crying [--shoulder m] [--skip-bake]'); process.exit(1); }
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const baked = resolve(root, 'captures/char/baked', `huntress_${state}`), out = resolve(root, 'public/assets/characters', `huntress_${state}.glb`); mkdirSync(resolve(root, 'captures/char/baked'), { recursive: true });
const run = (args) => { const r = spawnSync('node', ['--max-old-space-size=6144', ...args], { cwd: root, stdio: 'inherit' }); if (r.status) process.exit(r.status); };
if (!a.includes('--skip-bake') || !existsSync(`${baked}.glb`)) run(['tools/characters/retopo.mjs', resolve(root, 'assets from user/horror character/the Huntress', SRC[state]), baked, '--name', `huntress_${state}`]);
run(['tools/characters/rig.mjs', `${baked}.glb`, out, ...(opt('--shoulder', null) != null ? ['--shoulder', opt('--shoulder')] : []), ...(opt('--fit', null) ? ['--fit', opt('--fit')] : state !== 'calm' && existsSync(resolve(root, `tools/characters/rigs/${state}.fit.json`)) ? ['--fit', resolve(root, `tools/characters/rigs/${state}.fit.json`)] : [])]);
run(['tools/characters/hairfree.mjs', out, out, ...(existsSync(resolve(root, `tools/characters/rigs/${state}.fit.json`)) ? ['--fit', resolve(root, `tools/characters/rigs/${state}.fit.json`)] : [])]);   // free the hair that rests on her body from the body's skin
copyFileSync(`${baked}_masks.png`, out.replace('.glb', '_masks.png'));
