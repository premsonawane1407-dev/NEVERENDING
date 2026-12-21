/**
 * Asset-pipeline self-test (Phase 1 preparation). Uses NO downloaded assets.
 * Generates a tiny GLB (quad + 512x512 PNG texture), then runs it through the same CLI steps the real
 * pipeline will use: KTX2 (ETC1S via toktx) and meshopt compression, and inspects the result.
 * Proves: @gltf-transform/cli works, toktx is found, outputs carry the expected glTF extensions.
 *
 * Usage: npm run assets:selftest
 */
import { mkdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { Document, NodeIO } from '@gltf-transform/core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const work = resolve(root, 'perf-results', 'asset-selftest');
mkdirSync(work, { recursive: true });
const toktxDir = resolve(root, '.tools', 'ktx', 'bin');
if (!existsSync(resolve(toktxDir, 'toktx.exe')) && !existsSync(resolve(toktxDir, 'toktx'))) {
  console.error('toktx not found in .tools/ktx/bin'); process.exit(2);
}

// --- minimal PNG encoder (RGB, 8-bit) so no image library is needed
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const image = png(512, 512, (x, y) => [(x * 255) / 511, (y * 255) / 511, ((x ^ y) & 63) * 4]);

// --- build a GLB with a textured quad
const doc = new Document();
const buf = doc.createBuffer();
const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0])).setBuffer(buf);
const uv = doc.createAccessor().setType('VEC2').setArray(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0])).setBuffer(buf);
const idx = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2, 0, 2, 3])).setBuffer(buf);
const tex = doc.createTexture('selftest').setImage(new Uint8Array(image)).setMimeType('image/png');
const mat = doc.createMaterial('m').setBaseColorTexture(tex);
const prim = doc.createPrimitive().setAttribute('POSITION', pos).setAttribute('TEXCOORD_0', uv).setIndices(idx).setMaterial(mat);
const mesh = doc.createMesh('quad').addPrimitive(prim);
doc.createScene('s').addChild(doc.createNode('n').setMesh(mesh));
const input = resolve(work, 'in.glb'), ktx = resolve(work, 'ktx2.glb'), out = resolve(work, 'out.glb');
await new NodeIO().write(input, doc);

// --- run the CLI steps (toktx on PATH for this process only)
const env = { ...process.env, PATH: toktxDir + ';' + process.env.PATH };
// Run the CLI's JS entry with Node directly: no shell, so paths containing spaces survive intact.
const cliEntry = resolve(root, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');
const cli = (args) => {
  const r = spawnSync(process.execPath, [cliEntry, ...args], { cwd: root, env, encoding: 'utf8' });
  if (r.status !== 0) { console.error(r.stdout, r.stderr); throw new Error('gltf-transform ' + args[0] + ' failed'); }
  return r;
};
cli(['etc1s', input, ktx]);            // colour texture -> KTX2/ETC1S (UASTC is used for normal maps in the real pipeline)
cli(['meshopt', ktx, out, '--level', 'medium']);

// --- inspect: read the GLB's JSON chunk directly (header 12 bytes, then chunk length + type + JSON)
const glb = readFileSync(out);
const jsonLen = glb.readUInt32LE(12);
const exts = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8')).extensionsUsed ?? [];
const kb = (p) => (statSync(p).size / 1024).toFixed(1) + ' KB';
console.log(`in.glb ${kb(input)} -> ktx2.glb ${kb(ktx)} -> out.glb ${kb(out)}`);
console.log('extensionsUsed:', exts.join(', '));
const ok = exts.includes('KHR_texture_basisu') && exts.includes('EXT_meshopt_compression');
console.log(ok ? 'PIPELINE SELFTEST OK' : 'PIPELINE SELFTEST FAILED');
process.exit(ok ? 0 : 1);
