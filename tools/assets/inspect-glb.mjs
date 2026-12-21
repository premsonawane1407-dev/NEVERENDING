/**
 * Read-only inspection of any GLB/glTF: triangles, nodes, skins/joints, animations, materials, textures, bounds, extensions.
 *   node tools/assets/inspect-glb.mjs <file.glb> [more files...]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { statSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const fmt = (n) => Math.round(n).toLocaleString('en-US');
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file); const R = doc.getRoot();
  console.log(`\n=== ${file} (${(statSync(file).size / 1048576).toFixed(2)} MB)`);
  console.log('extensions used:', R.listExtensionsUsed().map((e) => e.extensionName).join(', ') || 'none');
  let tris = 0, verts = 0; const meshInfo = [];
  for (const mesh of R.listMeshes()) for (const p of mesh.listPrimitives()) {
    const idx = p.getIndices(), pos = p.getAttribute('POSITION'); const t = (idx ? idx.getCount() : pos.getCount()) / 3; tris += t; verts += pos.getCount();
    meshInfo.push(`${mesh.getName()} [${p.getMaterial()?.getName() ?? 'no mat'}] ${fmt(t)} tris, attrs: ${p.listSemantics().join(',')}${p.listTargets().length ? ', morph targets ' + p.listTargets().length : ''}`);
  }
  console.log(`nodes ${R.listNodes().length} | meshes ${R.listMeshes().length} | triangles ${fmt(tris)} | vertices ${fmt(verts)} | skins ${R.listSkins().length} | animations ${R.listAnimations().length} | materials ${R.listMaterials().length} | textures ${R.listTextures().length}`);
  for (const m of meshInfo.slice(0, 14)) console.log('  mesh:', m);
  if (meshInfo.length > 14) console.log(`  … ${meshInfo.length - 14} more primitives`);
  for (const s of R.listSkins()) console.log(`  skin "${s.getName()}": ${s.listJoints().length} joints; first: ${s.listJoints().slice(0, 8).map((j) => j.getName()).join(', ')}`);
  for (const a of R.listAnimations()) { let dur = 0; for (const smp of a.listSamplers()) { const t = smp.getInput(); const arr = t.getArray(); dur = Math.max(dur, arr[arr.length - 1]); } console.log(`  animation "${a.getName()}": ${a.listChannels().length} channels, ${dur.toFixed(2)} s`); }
  for (const m of R.listMaterials()) console.log(`  material "${m.getName()}": base ${m.getBaseColorFactor().map((x) => +x.toFixed(2))}, metal ${m.getMetallicFactor()}, rough ${m.getRoughnessFactor()}, alpha ${m.getAlphaMode()}, maps: ${['BaseColor', 'Normal', 'MetallicRoughness', 'Occlusion', 'Emissive'].filter((k) => m[`get${k}Texture`]?.()).join('/') || 'none'}`);
  for (const t of R.listTextures()) console.log(`  texture "${t.getName() || t.getURI()}" ${t.getMimeType()} ${t.getSize()?.join('x')} ${(t.getImage().byteLength / 1048576).toFixed(2)} MB`);
  // bounds from POSITION accessors in node space (identity assumed for a quick size; also reports scene-level scale)
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const mesh of R.listMeshes()) for (const p of mesh.listPrimitives()) { const pos = p.getAttribute('POSITION'); const lo = pos.getMin([]), hi = pos.getMax([]); for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], lo[i]); mx[i] = Math.max(mx[i], hi[i]); } }
  console.log('  raw mesh bounds (unscaled):', mn.map((v) => +v.toFixed(3)), '→', mx.map((v) => +v.toFixed(3)), 'size', mx.map((v, i) => +(v - mn[i]).toFixed(3)));
  const tops = R.listScenes()[0]?.listChildren() ?? []; console.log('  scene roots:', tops.map((n) => `${n.getName()} (scale ${n.getScale().map((x) => +x.toFixed(3))}, rot ${n.getRotation().map((x) => +x.toFixed(2))})`).join(' | '));
  console.log('  asset.generator/copyright:', R.getAsset().generator, '|', R.getAsset().copyright ?? '');
  console.log('  extras:', JSON.stringify(R.getExtras() ?? {}).slice(0, 300));
}
