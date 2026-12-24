/** Deep look at a character GLB (any, raw or optimised): node tree, primitives, attributes, bounds, textures (dims + saved previews), skins, animations.  node tools/city/glbinfo.mjs file.glb [outDir] */
import { writeFileSync, mkdirSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { KHRONOS_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS).registerExtensions([EXTMeshoptCompression, EXTTextureWebP]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const file = process.argv[2], out = process.argv[3]; const doc = await io.read(file); const R = doc.getRoot();
console.log('scenes', R.listScenes().length, 'nodes', R.listNodes().length, 'meshes', R.listMeshes().length, 'skins', R.listSkins().length, 'animations', R.listAnimations().length, 'materials', R.listMaterials().length);
for (const n of R.listNodes()) console.log('  node', JSON.stringify(n.getName()), 'mesh', !!n.getMesh(), 't', n.getTranslation().map((v) => +v.toFixed(3)), 'r', n.getRotation().map((v) => +v.toFixed(3)), 's', n.getScale().map((v) => +v.toFixed(3)));
for (const m of R.listMeshes()) for (const p of m.listPrimitives()) {
  const pos = p.getAttribute('POSITION'); const mn = pos.getMin([]), mx = pos.getMax([]);
  console.log('  primitive: verts', pos.getCount(), 'tris', (p.getIndices()?.getCount() ?? pos.getCount()) / 3, 'attrs', p.listSemantics().join(','), 'mode', p.getMode());
  console.log('    bounds min', mn.map((v) => +v.toFixed(3)), 'max', mx.map((v) => +v.toFixed(3)), 'size', mx.map((v, i) => +(v - mn[i]).toFixed(3)));
  const mat = p.getMaterial(); console.log('    material', JSON.stringify(mat?.getName()), 'base', mat?.getBaseColorFactor().map((v) => +v.toFixed(2)), 'rough', mat?.getRoughnessFactor(), 'metal', mat?.getMetallicFactor(), 'alpha', mat?.getAlphaMode(), 'doubleSided', mat?.getDoubleSided());
}
let i = 0; for (const t of R.listTextures()) { const img = Buffer.from(t.getImage()); const meta = await sharp(img).metadata(); console.log('  texture', i, JSON.stringify(t.getName()), t.getMimeType(), `${meta.width}x${meta.height}`, `${meta.channels}ch`, meta.hasAlpha ? 'alpha' : '', `${(img.length / 1048576).toFixed(1)} MB`);
  if (out) { mkdirSync(out, { recursive: true }); writeFileSync(`${out}/tex${i}.png`, await sharp(img).resize(1024, 1024, { fit: 'inside' }).png().toBuffer()); } i++; }
for (const m of R.listMaterials()) console.log('  slots: base', !!m.getBaseColorTexture(), 'normal', !!m.getNormalTexture(), 'mr', !!m.getMetallicRoughnessTexture(), 'occ', !!m.getOcclusionTexture(), 'emissive', !!m.getEmissiveTexture());
