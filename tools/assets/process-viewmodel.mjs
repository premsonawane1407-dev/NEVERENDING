/**
 * Processes the two owner-supplied Sketchfab first-person models:
 *   flashlight  ("Flashlight" by Tristian Giles, CC BY 4.0)   -> public/assets/models/flashlight.glb
 *   hand        ("Rigged hand - Game model" by Lorenzo Drago, Sketchfab Free Standard) -> public/assets/models/hand.glb
 * Flashlight: transform baked, axis along Z with the LENS toward -Z, scaled to a real torch length, origin at the middle of the body;
 *             4096² PNG textures -> KTX2 (base/normal 2048, the rest 1024).
 * Hand:       test animation removed (we pose the fingers procedurally), rig and skin weights untouched, textures -> KTX2 1024.
 * Both then meshopt-compressed. Originals are never touched.   node tools/assets/process-viewmodel.mjs
 */
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds, prune, reorder, transformMesh } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

/** tiny column-major 4x4 helpers (no extra dependency) */
const mul = (A, B) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k]; return o; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scaleM = (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
const transM = (t) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1];

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const toktxDir = resolve(root, '.tools', 'ktx', 'bin');
const env = { ...process.env, PATH: toktxDir + ';' + process.env.PATH };
const cliEntry = resolve(root, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');
const cli = (...a) => { const r = spawnSync(process.execPath, [cliEntry, ...a], { cwd: root, env, encoding: 'utf8' }); if (r.status !== 0) { console.error(r.stdout, r.stderr); throw new Error('cli failed: ' + a[0]); } };
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const stage = resolve(root, 'perf-results', 'asset-stage'); mkdirSync(stage, { recursive: true });
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const mp = resolve(root, 'assets/manifest.json'); const manifest = JSON.parse(readFileSync(mp, 'utf8'));
const upsert = (rec) => { const i = manifest.assets.findIndex((a) => a.id === rec.id); if (i >= 0) manifest.assets[i] = rec; else manifest.assets.push(rec); };
const outDir = resolve(root, 'public/assets/models'); mkdirSync(outDir, { recursive: true });
const triCount = (doc) => Math.round(doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0));

// ------------------------------------------------------------------ flashlight
{
  const SRC = resolve(root, 'assets-src/sketchfab/flashlight/flashlight.glb'), OUT = resolve(outDir, 'flashlight.glb');
  const doc = await io.read(SRC); const R = doc.getRoot(); const before = triCount(doc);
  const mesh = R.listMeshes()[0]; const node = R.listNodes().find((n) => n.getMesh() === mesh);
  // bake the node chain (the Sketchfab export nests three rotations + scales) into the vertices
  const w = node.getWorldMatrix(); transformMesh(mesh, w);
  for (const n of R.listNodes()) { n.setTranslation([0, 0, 0]); n.setRotation([0, 0, 0, 1]); n.setScale([1, 1, 1]); }
  const { min, max } = getBounds(R.listScenes()[0]); const size = [0, 1, 2].map((i) => max[i] - min[i]); const axis = size.indexOf(Math.max(...size));
  // which end is the head (wider)? compare the cross-section radius in the first and last 12 % of the length
  const pos = mesh.listPrimitives()[0].getAttribute('POSITION'); const v = [0, 0, 0]; const ctr = [0, 1, 2].map((i) => (min[i] + max[i]) / 2); const L = size[axis];
  const radAt = (lo, hi) => { let r = 0; for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); const t = (v[axis] - min[axis]) / L; if (t >= lo && t <= hi) r = Math.max(r, Math.hypot(...[0, 1, 2].filter((k) => k !== axis).map((k) => v[k] - ctr[k]))); } return r; };
  const rLow = radAt(0, 0.25), rHigh = radAt(0.75, 1); const headIsHigh = rHigh > rLow;
  // rotation taking `axis` (head -> -Z): build the matrix columns explicitly (proper rotation, det = +1)
  const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; const fwdSrc = e[axis].map((x) => (headIsHigh ? x : -x));   // direction tail->head in source space
  const up = axis === 1 ? [0, 0, 1] : [0, 1, 0]; const right = cross(up, fwdSrc);   // source basis: right, up', fwd
  const up2 = cross(fwdSrc, right);
  // M maps source -> target where target (-Z) = fwdSrc, target X = right, target Y = up2
  const M = [right[0], up2[0], -fwdSrc[0], 0, right[1], up2[1], -fwdSrc[1], 0, right[2], up2[2], -fwdSrc[2], 0, 0, 0, 0, 1];
  const TARGET_LEN = 0.19, s = TARGET_LEN / L;
  const T = mul(mul(scaleM(s), M), transM(ctr.map((c) => -c)));
  transformMesh(mesh, T);
  console.log(`flashlight: long axis ${'XYZ'[axis]}, head at the ${headIsHigh ? 'high' : 'low'} end (r ${Math.max(rLow, rHigh).toFixed(3)} vs ${Math.min(rLow, rHigh).toFixed(3)}), scale ${s.toFixed(5)}`);
  await doc.transform(prune());
  const a = join(stage, 'fl_a.glb'), b = join(stage, 'fl_b.glb'), c = join(stage, 'fl_c.glb');
  await io.write(a, doc);
  cli('uastc', a, b, '--slots', 'normalTexture', '--level', '2', '--zstd', '18', '--resize', '1024');
  cli('etc1s', b, c, '--slots', 'baseColorTexture', '--quality', '190', '--compression', '2', '--resize', '2048');
  cli('etc1s', c, a, '--slots', '{metallicRoughnessTexture,occlusionTexture,emissiveTexture}', '--quality', '160', '--compression', '2', '--resize', '1024');
  cli('meshopt', a, OUT, '--level', 'medium');
  const fin = await io.read(OUT); const fb = getBounds(fin.getRoot().listScenes()[0]);
  console.log(`flashlight.glb: ${(statSync(OUT).size / 1048576).toFixed(2)} MB (from ${(statSync(SRC).size / 1048576).toFixed(1)} MB), ${triCount(fin)} tris; bounds ${fb.min.map((x) => x.toFixed(3))} → ${fb.max.map((x) => x.toFixed(3))}`);
  upsert({
    id: 'sketchfab/flashlight', name: 'Flashlight', source: 'sketchfab', role: 'first-person hand flashlight (Phase 2 view-model)',
    pageUrl: 'https://skfb.ly/otKpG', authors: ['Tristian Giles'], license: 'CC-BY-4.0', licenseUrl: 'http://creativecommons.org/licenses/by/4.0/',
    creditText: '"Flashlight" (https://skfb.ly/otKpG) by Tristian Giles is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).',
    licenseNote: 'CC BY 4.0: credit is REQUIRED in the in-game Credits screen. Supplied by the project owner (manual Sketchfab download); licence text as the owner pasted it.',
    providedBy: 'project owner (manual download)', downloadedAt: new Date().toISOString(), originalFormat: `glTF 2.0 (Sketchfab export), ${before.toLocaleString()} triangles, 4 textures 4096x4096 PNG`,
    processing: [{ at: new Date().toISOString(), step: 'bake node transforms; axis -> Z, lens -> -Z; scale to 0.19 m long, origin at body centre; textures 4096 -> KTX2 (normal UASTC 1024, base ETC1S 2048, ORM/emissive ETC1S 1024); meshopt -> flashlight.glb' }],
    origin: [{ url: 'https://skfb.ly/otKpG', note: 'owner-downloaded; original kept untouched at assets from user/flashlight.glb and assets-src/sketchfab/flashlight/flashlight.glb' }],
    files: [{ path: 'flashlight.glb', bytes: statSync(SRC).size, sha256: sha(SRC) }], totalBytes: statSync(SRC).size,
    outputs: [{ path: 'public/assets/models/flashlight.glb', bytes: statSync(OUT).size }], shippedBytes: statSync(OUT).size,
  });
}

// ------------------------------------------------------------------ hand
{
  const SRC = resolve(root, 'assets-src/sketchfab/rigged-hand/rigged_hand_-_game_model.glb'), OUT = resolve(outDir, 'hand.glb');
  const doc = await io.read(SRC); const R = doc.getRoot(); const before = triCount(doc); const clips = R.listAnimations().length;
  for (const a of R.listAnimations()) a.dispose();
  await doc.transform(prune());
  const a = join(stage, 'hd_a.glb'), b = join(stage, 'hd_b.glb');
  await io.write(a, doc);
  cli('uastc', a, b, '--slots', 'normalTexture', '--level', '2', '--zstd', '18', '--resize', '1024');
  cli('etc1s', b, a, '--quality', '190', '--compression', '2', '--resize', '1024');
  cli('meshopt', a, OUT, '--level', 'medium');
  const fin = await io.read(OUT);
  console.log(`hand.glb: ${(statSync(OUT).size / 1048576).toFixed(2)} MB (from ${(statSync(SRC).size / 1048576).toFixed(2)} MB), ${triCount(fin)} tris, skins ${fin.getRoot().listSkins().length}, animations ${fin.getRoot().listAnimations().length} (removed ${clips})`);
  upsert({
    id: 'sketchfab/rigged-hand', name: 'Rigged hand - Game model', source: 'sketchfab', role: 'first-person hand (Phase 2 view-model)',
    pageUrl: 'https://sketchfab.com/3d-models/rigged-hand-game-model-fc296f911fcd4da9ae8542805504fd60', authors: ['Lorenzo Drago'], authorUrl: 'https://sketchfab.com/LorenzoDrago',
    license: 'Sketchfab-Free-Standard', licenseUrl: 'https://sketchfab.com/licenses',
    creditRequired: true,
    creditText: '"Rigged hand - Game model" by Lorenzo Drago (https://sketchfab.com/3d-models/rigged-hand-game-model-fc296f911fcd4da9ae8542805504fd60) — Sketchfab Free Standard licence.',
    distribution: { status: 'blocked-pending-owner-decision', approvedByOwner: false },
    licenseNote: 'NOT a Creative Commons licence. Sketchfab Standard licence (https://sketchfab.com/licenses): clause 2.2(b)/(h) forbids making the asset available in a way that lets third parties download, extract or access it as a stand-alone file; clause 2.7 requires terms on the host site that prohibit republication of the asset. A web game serves this GLB to every player, so a PUBLIC release needs an owner decision (ship, replace the model, or obfuscate/convert and accept the residual risk). Local Lab/dev use is unaffected. Author also tags the model NoAI (may not be used in datasets/generative AI; not applicable to this project).',
    providedBy: 'project owner (manual download)', downloadedAt: new Date().toISOString(), originalFormat: `glTF 2.0 (Sketchfab export), ${before.toLocaleString()} triangles, 23-joint skin, 1 test animation, 3 textures 1024x1024 PNG`,
    processing: [{ at: new Date().toISOString(), step: 'test animation removed (fingers posed procedurally); rig and weights untouched; textures -> KTX2 1024 (normal UASTC, rest ETC1S); meshopt -> hand.glb' }],
    origin: [{ url: 'https://sketchfab.com/3d-models/rigged-hand-game-model-fc296f911fcd4da9ae8542805504fd60', note: 'owner-downloaded; original kept untouched at assets from user/rigged_hand_-_game_model.glb and assets-src/sketchfab/rigged-hand/' }],
    files: [{ path: 'rigged_hand_-_game_model.glb', bytes: statSync(SRC).size, sha256: sha(SRC) }], totalBytes: statSync(SRC).size,
    outputs: [{ path: 'public/assets/models/hand.glb', bytes: statSync(OUT).size }], shippedBytes: statSync(OUT).size,
  });
}
rmSync(stage, { recursive: true, force: true });
manifest.updated = new Date().toISOString();
writeFileSync(mp, JSON.stringify(manifest, null, 2) + '\n');
console.log('manifest updated:', manifest.assets.length, 'assets');
