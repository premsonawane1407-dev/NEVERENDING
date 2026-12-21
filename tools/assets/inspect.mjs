/**
 * Prints what is really inside the downloaded originals (assets-src/): glTF triangle counts, node/mesh names,
 * materials, texture sizes; ambientCG map files. Read-only. Usage: node tools/assets/inspect.mjs
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const io = new NodeIO();
const tris = (prim) => { const idx = prim.getIndices(); const pos = prim.getAttribute('POSITION'); const n = idx ? idx.getCount() : pos.getCount(); return prim.getMode() === 4 ? n / 3 : 0; };
const fmt = (n) => Math.round(n).toLocaleString('en-US');

for (const id of ['modular_electricity_poles', 'covered_car', 'shrub_03']) {
  const dir = join(root, 'assets-src', 'polyhaven', id);
  const doc = await io.read(join(dir, `${id}_1k.gltf`));
  const R = doc.getRoot();
  let total = 0; const per = [];
  for (const mesh of R.listMeshes()) { const t = mesh.listPrimitives().reduce((s, p) => s + tris(p), 0); total += t; per.push([mesh.getName(), t]); }
  console.log(`\n== ${id}: ${R.listNodes().length} nodes, ${R.listMeshes().length} meshes, ${fmt(total)} triangles, ${R.listMaterials().length} materials`);
  per.sort((a, b) => b[1] - a[1]);
  console.log('   largest meshes: ' + per.slice(0, 8).map(([n, t]) => `${n} ${fmt(t)}`).join(' | '));
  console.log('   textures: ' + R.listTextures().map((t) => `${t.getName() || t.getURI()} ${t.getSize()?.join('x')}`).join(' | '));
  const b = R.listScenes()[0] && null; void b;
}
for (const id of ['Asphalt033', 'Concrete034', 'Grass001']) {
  const dir = join(root, 'assets-src', 'ambientcg', id);
  const files = readdirSync(dir).filter((f) => !f.endsWith('.usdc') && !f.endsWith('.mtlx'));
  console.log(`\n== ${id}: ${files.join(', ')}`);
}
const hdr = join(root, 'assets-src', 'polyhaven', 'beach_parking', 'beach_parking_1k.hdr');
const head = readFileSync(hdr).subarray(0, 120).toString('latin1');
console.log('\n== beach_parking HDR header:', head.split('\n').filter((l) => /FORMAT|EXPOSURE|[-+]Y/.test(l)).join(' | '), `| ${(statSync(hdr).size / 1048576).toFixed(2)} MB`);
