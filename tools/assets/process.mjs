/**
 * Asset processing: assets-src/ (untouched originals) -> public/assets/ (what ships).
 *  - textures: toktx -> KTX2 (colour ETC1S, roughness/AO ETC1S linear, normal UASTC), mipmaps, tiers 1k + 512
 *  - models:   extract pieces, weld, simplify (meshopt), join per material, quantize, texture KTX2, meshopt compress
 *  - env:      HDR copied as-is (PMREM happens at load)
 *  - basis transcoder copied from three for KTX2Loader
 * Records outputs + processing steps in assets/manifest.json. Usage: node tools/assets/process.mjs [--only models|textures]
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup, join as joinMeshes, flatten, quantize, reorder, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : 'all';
const toktxDir = resolve(root, '.tools', 'ktx', 'bin');
const toktx = join(toktxDir, 'toktx.exe');
const cliEntry = resolve(root, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');
const env = { ...process.env, PATH: toktxDir + ';' + process.env.PATH };
const out = (...p) => resolve(root, 'public', 'assets', ...p);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
const manifestPath = resolve(root, 'assets', 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const rec = (id) => manifest.assets.find((a) => a.id === id);
const addOutput = (id, step, files) => { const r = rec(id); r.outputs ??= []; r.processing ??= []; r.processing.push({ at: new Date().toISOString(), step }); for (const f of files) { const rel = relative(root, f).replaceAll('\\', '/'); const o = { path: rel, bytes: statSync(f).size }; const i = r.outputs.findIndex((x) => x.path === rel); if (i >= 0) r.outputs[i] = o; else r.outputs.push(o); } r.shippedBytes = r.outputs.reduce((s, x) => s + x.bytes, 0); };
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, env, encoding: 'utf8' }); if (r.status !== 0) { console.error(cmd, args.join(' '), '\n', r.stdout, r.stderr); throw new Error('command failed'); } return r; };
const cli = (...args) => run(process.execPath, [cliEntry, ...args]);

// ---------- basis transcoder + env
mkdirSync(resolve(root, 'public', 'basis'), { recursive: true });
for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) copyFileSync(resolve(root, 'node_modules/three/examples/jsm/libs/basis', f), resolve(root, 'public/basis', f));
mkdirSync(out('env'), { recursive: true });
copyFileSync(resolve(root, 'assets-src/polyhaven/beach_parking/beach_parking_1k.hdr'), out('env', 'beach_parking_1k.hdr'));
addOutput('polyhaven/beach_parking', 'copied unchanged (PMREM at load)', [out('env', 'beach_parking_1k.hdr')]);

// ---------- textures
if (only === 'all' || only === 'textures') {
  const MATS = { Asphalt033: ['color', 'normal', 'rough', 'ao'], Concrete034: ['color', 'normal', 'rough'], Grass001: ['color', 'normal', 'rough', 'ao'] };
  const SRC = { color: 'Color', normal: 'NormalGL', rough: 'Roughness', ao: 'AmbientOcclusion' };
  for (const [id, maps] of Object.entries(MATS)) {
    const produced = [];
    mkdirSync(out('tex', id), { recursive: true });
    for (const tier of ['1k', '512']) for (const m of maps) {
      const input = resolve(root, 'assets-src/ambientcg', id, `${id}_1K-JPG_${SRC[m]}.jpg`);
      const o = out('tex', id, `${m}_${tier}.ktx2`);
      const a = ['--t2', '--genmipmap'];
      if (tier === '512') a.push('--resize', '512x512');
      if (m === 'normal') a.push('--encode', 'uastc', '--uastc_quality', '2', '--zcmp', '18', '--assign_oetf', 'linear', '--assign_primaries', 'none');
      else if (m === 'color') a.push('--encode', 'etc1s', '--qlevel', '192', '--clevel', '2', '--assign_oetf', 'srgb', '--assign_primaries', 'bt709');
      else a.push('--encode', 'etc1s', '--qlevel', '160', '--clevel', '2', '--assign_oetf', 'linear', '--assign_primaries', 'none');
      run(toktx, [...a, o, input]); produced.push(o);
    }
    addOutput(`ambientcg/${id}`, 'toktx KTX2: color ETC1S q192 (sRGB) · rough/ao ETC1S q160 (linear) · normal UASTC lvl2 + zstd18; mipmaps; tiers 1k + 512', produced);
    const t = produced.filter((f) => f.includes('_1k')).reduce((s, f) => s + statSync(f).size, 0);
    console.log(`textures ${id}: ${maps.length} maps, 1k tier ${kb(t)} (src jpg zip ${kb(rec('ambientcg/' + id).files.reduce((s, f) => s + (f.path.endsWith('.jpg') ? f.bytes : 0), 0))} of jpgs)`);
  }
}

// ---------- models
const triCount = (doc) => doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((a, p) => a + ((p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3), 0), 0);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

async function model({ id, srcFile, outName, keep, centerOnNode, ratio, error, lockBorder = false }) {
  const doc = await io.read(resolve(root, 'assets-src', id, srcFile));
  const before = triCount(doc);
  const R = doc.getRoot();
  let pivot = [0, 0, 0];
  if (centerOnNode) pivot = R.listNodes().find((n) => n.getName() === centerOnNode).getTranslation();
  for (const n of R.listNodes()) { if (n.getMesh() && !keep(n.getName())) n.dispose(); }
  for (const n of R.listNodes()) { if (n.getMesh()) { const t = n.getTranslation(); n.setTranslation([t[0] - pivot[0], t[1] - pivot[1], t[2] - pivot[2]]); } }
  await doc.transform(prune(), dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder }), flatten(), joinMeshes({ keepMeshes: false, keepNamed: false }), prune(), reorder({ encoder: MeshoptEncoder }), quantize());
  const after = triCount(doc);
  const stage = resolve(root, 'perf-results', 'asset-stage'); mkdirSync(stage, { recursive: true });
  const a = join(stage, `${outName}_a.glb`), b = join(stage, `${outName}_b.glb`), c = out('models', `${outName}.glb`);
  await io.write(a, doc);
  cli('uastc', a, b, '--slots', 'normalTexture', '--level', '2', '--zstd', '18');
  cli('etc1s', b, a, '--quality', '192', '--compression', '2');
  cli('meshopt', a, c, '--level', 'medium');
  const dc = R.listNodes().length; void dc;
  const d2 = await io.read(c);
  const draws = d2.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().length, 0);
  addOutput(id.replace('polyhaven/', 'polyhaven/'), `extract+weld+simplify(ratio ${ratio}, err ${error})+join+quantize+KTX2(normal UASTC, rest ETC1S)+meshopt -> ${outName}.glb`, [c]);
  console.log(`model ${outName}: ${Math.round(before)} -> ${Math.round(after)} tris, ${draws} primitives (draw calls), ${kb(statSync(c).size)}`);
  return { tris: after, draws, bytes: statSync(c).size };
}

const want = (n) => !process.env.ONLY_MODEL || process.env.ONLY_MODEL === n;   // ONLY_MODEL=torch re-processes a single model
if (only === 'all' || only === 'models') {
  const partKeep = (prefix, dropRx) => (name) => (prefix ? name.startsWith(prefix) : false) && !dropRx.test(name);
  const drop = /(bolt|nail|nut|ring_small|fastener_loop)/;
  if (want('torch')) await model({ id: 'polyhaven/small_plastic_torch', srcFile: 'small_plastic_torch_1k.gltf', outName: 'torch', keep: () => true, ratio: 0.22, error: 0.01 });
  if (want('pole_transformer')) await model({ id: 'polyhaven/modular_electricity_poles', srcFile: 'modular_electricity_poles_1k.gltf', outName: 'pole_transformer', keep: partKeep('preset_03_', drop), centerOnNode: 'preset_03_pole', ratio: 0.22, error: 0.02 });
  if (want('pole_plain')) await model({ id: 'polyhaven/modular_electricity_poles', srcFile: 'modular_electricity_poles_1k.gltf', outName: 'pole_plain', keep: partKeep('preset_02_', drop), centerOnNode: 'preset_02_pole', ratio: 0.22, error: 0.02 });
  if (want('covered_car')) await model({ id: 'polyhaven/covered_car', srcFile: 'covered_car_1k.gltf', outName: 'covered_car', keep: () => true, ratio: 0.4, error: 0.02 });
  if (want('shrub')) await model({ id: 'polyhaven/shrub_03', srcFile: 'shrub_03_1k.gltf', outName: 'shrub', keep: () => true, ratio: 0.6, error: 0.01 });
}
rmSync(resolve(root, 'perf-results', 'asset-stage'), { recursive: true, force: true });
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
let total = 0; for (const a of manifest.assets) total += a.shippedBytes ?? 0;
console.log(`\nshipped total (all outputs recorded in manifest): ${(total / 1048576).toFixed(2)} MB`);
