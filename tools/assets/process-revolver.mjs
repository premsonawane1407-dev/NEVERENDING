/**
 * The revolver (docs/EXPANSION/GUN_PLAN.md): "Detective Special Revolver" by LonesomeDucky, OpenGameArt, CC0.
 *   1. python tools/assets/revolver.py -- assets-src/opengameart/detective-special/detectivespecial46.blend perf-results/revolver_raw.glb   (Blender's Python, bpy 4.2)
 *   2. node tools/assets/process-revolver.mjs   -> public/assets/models/revolver.glb, manifest entry
 * Step 2: the colour and AO-roughness-metal maps to JPEG (quality 90; the gun is seen close, at 1024), the gun's normal map kept as PNG at 1024, the
 * cartridges' maps halved to 512 (a cartridge's rim is 11 mm across on screen), then meshopt. The bones (Hammer, Trigger, Hinge = the crane, Cylinder)
 * and the six cartridges round_0..round_5 (children of the Cylinder bone, round_0 at the top, then 60 degrees apart) are kept by name.
 * The gun is 0.19 m long with the barrel along -Z and its top +Y, as exported (a real Colt Detective Special is 6.75 in, 0.171 m).
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = resolve(root, 'assets-src/opengameart/detective-special/detectivespecial46.blend');
const RAW = resolve(root, 'perf-results/revolver_raw.glb'), OUT = resolve(root, 'public/assets/models/revolver.glb');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(RAW);
const tris = () => Math.round(doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0), 0));
const before = tris();
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', quality: 90, slots: /^(baseColorTexture|metallicRoughnessTexture|occlusionTexture)$/, pattern: /^Revolver|^AO/ }),
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', quality: 88, resize: [512, 512], slots: /^(baseColorTexture|metallicRoughnessTexture)$/, pattern: /^Bullet/ }),
  textureCompress({ encoder: sharp, targetFormat: 'png', resize: [512, 512], slots: /^normalTexture$/, pattern: /^Bullet/ }),
  prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
await io.write(OUT, doc);
const names = doc.getRoot().listNodes().map((n) => n.getName());
for (const want of ['Hammer', 'Trigger', 'Hinge', 'Cylinder', 'round_0', 'round_5']) if (!names.includes(want)) throw new Error(`missing node ${want}`);
console.log(`revolver.glb: ${(statSync(OUT).size / 1048576).toFixed(2)} MB (raw ${(statSync(RAW).size / 1048576).toFixed(2)} MB), ${tris()} tris (from ${before})`);

const mp = resolve(root, 'assets/manifest.json'), manifest = JSON.parse(readFileSync(mp, 'utf8'));
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const rec = {
  id: 'opengameart/detective-special-revolver', name: 'Detective Special Revolver', source: 'opengameart', role: 'the detective\'s revolver (GUN_PLAN.md): first and third person',
  pageUrl: 'https://opengameart.org/content/detective-special-revolver', authors: ['LonesomeDucky'], license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  creditText: '"Detective Special Revolver" (https://opengameart.org/content/detective-special-revolver) by LonesomeDucky, CC0.',
  downloadedAt: '2026-12-26T04:51:00.000Z', originalFormat: `Blender 4.3 .blend, ${before.toLocaleString()} triangles, bones Hammer / Trigger / Hinge / Cylinder, PBR textures 1024x1024 PNG (packed)`,
  processing: [{ at: new Date().toISOString(), step: 'tools/assets/revolver.py (bpy 4.2): six cartridges split out as round_0..5 under the Cylinder bone, GLB export (barrel -Z, top +Y); process-revolver.mjs: colour/ORM -> JPEG 1024, cartridge maps 512, meshopt' }],
  origin: [{ url: 'https://opengameart.org/sites/default/files/detectivespecial46.blend', note: 'downloaded 2026-12-26; original kept untouched at assets-src/opengameart/detective-special/' }],
  files: [{ path: 'detectivespecial46.blend', bytes: statSync(SRC).size, sha256: sha(SRC) }], totalBytes: statSync(SRC).size,
  outputs: [{ path: 'public/assets/models/revolver.glb', bytes: statSync(OUT).size }], shippedBytes: statSync(OUT).size,
};
const i = manifest.assets.findIndex((a) => a.id === rec.id); if (i >= 0) manifest.assets[i] = rec; else manifest.assets.push(rec);
manifest.updated = new Date().toISOString(); writeFileSync(mp, JSON.stringify(manifest, null, 2) + '\n');
console.log('manifest updated:', manifest.assets.length, 'assets');
