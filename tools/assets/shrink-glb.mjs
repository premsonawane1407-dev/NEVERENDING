/**
 * Make GLB files smaller without changing anything that is drawn. Two steps, both lossless:
 *   1. PNG textures are stored as lossless WebP (EXT_texture_webp, `exact`, so even the colour under fully transparent pixels is kept);
 *   2. the buffers are packed with meshopt (EXT_meshopt_compression) without quantizing: the same float vertices, the same triangles.
 * Each output is read back and compared with the input: every vertex attribute value and every texture pixel must be identical, and every
 * triangle the same (meshopt may start a triangle at another of its three corners; the winding is kept). Only then, and only when it is smaller,
 * is the file replaced. JPEG and KTX2 textures are left as they are (re-encoding them would lose quality).
 *   node tools/assets/shrink-glb.mjs public/assets/characters/*.glb [--dry]
 * References: KHR glTF registry, EXT_texture_webp and EXT_meshopt_compression; WebP lossless format (Google, "WebP Lossless Bitstream");
 * three.js GLTFLoader supports both (r126+). This is the usual last step of a glTF pipeline (gltf-transform's `webp` and `meshopt` commands).
 */
import { renameSync, statSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const dry = process.argv.includes('--dry');
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const pixels = async (bytes) => (await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));
/** a triangle list as a set of triangles, each starting at its smallest index (the winding is kept) */
const triangles = (a) => { const out = []; for (let j = 0; j < a.length; j += 3) { const t = [a[j], a[j + 1], a[j + 2]], k = t.indexOf(Math.min(...t)); out.push(`${t[k]},${t[(k + 1) % 3]},${t[(k + 2) % 3]}`); } return out.join(';'); };

async function same(srcDoc, outBytes) {
  const out = await io.readBinary(outBytes);
  const A = srcDoc.getRoot().listAccessors(), B = out.getRoot().listAccessors();
  if (A.length !== B.length) return 'accessor count';
  const indexOf = new Set(); for (const m of srcDoc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); if (i) indexOf.add(A.indexOf(i)); }
  for (let i = 0; i < A.length; i++) {
    const x = A[i].getArray(), y = B[i].getArray();
    if (x.constructor !== y.constructor || x.length !== y.length) return `accessor ${i} type`;
    if (indexOf.has(i)) { if (triangles(x) !== triangles(y)) return `accessor ${i} triangles`; continue; }
    for (let j = 0; j < x.length; j++) if (x[j] !== y[j] && !(Number.isNaN(x[j]) && Number.isNaN(y[j]))) return `accessor ${i} value`;
  }
  const TA = srcDoc.getRoot().listTextures(), TB = out.getRoot().listTextures();
  if (TA.length !== TB.length) return 'texture count';
  for (let i = 0; i < TA.length; i++) {
    if (TA[i].getMimeType() === 'image/ktx2') { if (Buffer.compare(Buffer.from(TA[i].getImage()), Buffer.from(TB[i].getImage())) !== 0) return `texture ${i} bytes`; continue; }
    const [p, q] = await Promise.all([pixels(TA[i].getImage()), pixels(TB[i].getImage())]);
    if (p.info.width !== q.info.width || p.info.height !== q.info.height || Buffer.compare(p.data, q.data) !== 0) return `texture ${i} pixels`;
  }
  return null;
}

let saved = 0;
for (const file of files) {
  const before = statSync(file).size, src = await io.read(file), doc = await io.read(file);
  let webp = 0;
  for (const t of doc.getRoot().listTextures()) {
    if (t.getMimeType() !== 'image/png') continue;
    t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).webp({ lossless: true, exact: true, effort: 6 }).toBuffer())).setMimeType('image/webp'); webp++;
  }
  if (webp) doc.createExtension(EXTTextureWebP).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const bytes = await io.writeBinary(doc), after = bytes.byteLength, name = file.split('/').pop();
  if (after >= before * 0.99) { console.log(`${name}: kept (${(before / 1e6).toFixed(2)} MB, nothing to gain)`); continue; }
  const why = await same(src, bytes);
  if (why) { console.log(`${name}: kept, the packed file was not identical (${why})`); continue; }
  console.log(`${name}: ${(before / 1e6).toFixed(2)} -> ${(after / 1e6).toFixed(2)} MB, identical (${webp} PNG to lossless WebP, meshopt)`);
  saved += before - after;
  if (!dry) { writeFileSync(`${file}.tmp`, bytes); renameSync(`${file}.tmp`, file); }
}
console.log(`saved ${(saved / 1e6).toFixed(2)} MB${dry ? ' (dry run, nothing written)' : ''}`);
