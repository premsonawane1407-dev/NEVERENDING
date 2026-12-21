/**
 * Processes the owner-supplied CC BY "Small Trees" model (assets-src/sketchfab/small-trees/small_trees.glb):
 *   - converts the legacy specular-glossiness materials to metal-rough (Three r187 no longer loads spec-gloss)
 *   - decimates the BARK meshes; LEAF cards are processed in a separate document and merged back so they are never decimated
 *   - leaf material: alpha BLEND -> MASK (cutout; no sorting, cheaper)
 *   - regroups into three independent trees (tree_a/b/c), each re-centred so its origin is the trunk base on the ground
 *   - textures resized to 1024 and compressed to KTX2 (normal UASTC, rest ETC1S), then meshopt
 * Output: public/assets/models/small_trees.glb + manifest record.   node tools/assets/process-trees.mjs
 */
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, getBounds, mergeDocuments, metalRough, meshopt, prune, quantize, reorder, simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = resolve(root, 'assets-src/sketchfab/small-trees/small_trees.glb');
const OUT = resolve(root, 'public/assets/models/small_trees.glb');
const toktxDir = resolve(root, '.tools', 'ktx', 'bin');
const env = { ...process.env, PATH: toktxDir + ';' + process.env.PATH };
const cliEntry = resolve(root, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');
const cli = (...a) => { const r = spawnSync(process.execPath, [cliEntry, ...a], { cwd: root, env, encoding: 'utf8' }); if (r.status !== 0) { console.error(r.stdout, r.stderr); throw new Error('cli failed: ' + a[0]); } };
const BARK_RATIO = Number(process.env.BARK_RATIO ?? 0.14);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const tris = (doc, rx) => Math.round(doc.getRoot().listNodes().filter((n) => n.getMesh() && rx.test(n.getName())).reduce((s, n) => s + n.getMesh().listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0));

const bark = await io.read(SRC); const leaf = await io.read(SRC);
const before = { bark: tris(bark, /Pine Bark/), leaf: tris(leaf, /Leaf/) };
for (const n of bark.getRoot().listNodes()) if (/Leaf/.test(n.getName()) || /^leaves\./.test(n.getName())) n.dispose();
for (const n of leaf.getRoot().listNodes()) if (/Pine Bark/.test(n.getName()) || /^tree(\.\d+)?$/.test(n.getName())) { if (n.getMesh()) n.dispose(); }
await bark.transform(prune(), metalRough(), flatten(), prune(), dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: BARK_RATIO, error: 0.03, lockBorder: false }), prune());
await leaf.transform(prune(), metalRough(), flatten(), prune(), dedup());
for (const m of leaf.getRoot().listMaterials()) m.setAlphaMode('MASK').setAlphaCutoff(0.45).setDoubleSided(true);
mergeDocuments(bark, leaf);
const R = bark.getRoot(); const scenes = R.listScenes(); const main = scenes[0];
for (const s of scenes.slice(1)) { for (const c of s.listChildren()) { s.removeChild(c); main.addChild(c); } s.dispose(); }

// regroup into three independent trees, each re-centred on its trunk base
const nodes = R.listNodes().filter((n) => n.getMesh());
const pairs = [['tree_Pine Bark_0', 'leaves.004'], ['tree.001_Pine Bark_0', 'leaves.005'], ['tree.002_Pine Bark_0', 'leaves.006']];
const names = ['tree_a', 'tree_b', 'tree_c']; const report = [];
pairs.forEach(([b, l], k) => {
  const bn = nodes.find((n) => n.getName() === b); const ln = nodes.find((n) => n.getName().startsWith(l));
  if (!bn || !ln) throw new Error('missing node for ' + b + ' / ' + l);
  const { min, max } = getBounds(bn); const off = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  const g = bark.createNode(names[k]); main.addChild(g);
  for (const c of [bn, ln]) { main.removeChild(c); const t = c.getTranslation(); c.setTranslation([t[0] - off[0], t[1] - off[1], t[2] - off[2]]); g.addChild(c); }
  report.push(`${names[k]}: height ${(max[1] - min[1]).toFixed(2)} m, width ${(max[0] - min[0]).toFixed(2)} m`);
});
await bark.transform(prune(), unpartition(), reorder({ encoder: MeshoptEncoder }), quantize());
const stage = resolve(root, 'perf-results', 'asset-stage'); mkdirSync(stage, { recursive: true });
const a = join(stage, 'trees_a.glb'), b = join(stage, 'trees_b.glb');
await io.write(a, bark);
cli('uastc', a, b, '--slots', 'normalTexture', '--level', '2', '--zstd', '18', '--resize', '1024');
cli('etc1s', b, a, '--quality', '176', '--compression', '2', '--resize', '1024');
mkdirSync(dirname(OUT), { recursive: true });
cli('meshopt', a, OUT, '--level', 'medium');
const fin = await io.read(OUT);
const after = { bark: tris(fin, /Pine Bark/), leaf: tris(fin, /Leaf/) };
rmSync(stage, { recursive: true, force: true });

const mp = resolve(root, 'assets/manifest.json'); const m = JSON.parse(readFileSync(mp, 'utf8')); const r = m.assets.find((x) => x.id === 'sketchfab/small-trees');
r.processing.push({ at: new Date().toISOString(), step: `spec-gloss->metal-rough; bark simplify ratio ${BARK_RATIO} (leaf cards separate, untouched); leaf alpha BLEND->MASK 0.45; regroup 3 trees at trunk base; textures 2048->1024, KTX2 (normal UASTC, rest ETC1S); meshopt -> small_trees.glb` });
r.outputs = [{ path: relative(root, OUT).replaceAll('\\', '/'), bytes: statSync(OUT).size }]; r.shippedBytes = statSync(OUT).size;
writeFileSync(mp, JSON.stringify(m, null, 2) + '\n');
console.log(`bark ${before.bark.toLocaleString()} -> ${after.bark.toLocaleString()} tris | leaf cards ${before.leaf.toLocaleString()} -> ${after.leaf.toLocaleString()} tris`);
console.log(report.join('\n'));
console.log(`small_trees.glb: ${(statSync(OUT).size / 1048576).toFixed(2)} MB (from ${(statSync(SRC).size / 1048576).toFixed(1)} MB)`);
