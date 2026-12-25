/**
 * Furniture and household props for the walk-in houses (stage 1b of docs/EXPANSION/PLAN.md), all from Poly Haven (CC0, polyhaven.com/license).
 * For each item in tools/assets/furniture.json: download the 1k glTF from the Poly Haven API into assets-src/polyhaven/<id>/ (checked against
 * the published MD5), then optimise it into public/assets/models/furniture/<id>.glb: prune, dedup, weld, simplify to the item's triangle
 * budget, textures down to its size (JPEG q82; WebP where a cut-out needs alpha), meshopt. Each item's record goes into assets/manifest.json,
 * and its size (metres, after processing) into src/world/interiors/furniture.data.ts for the room layout.
 *   node tools/assets/furniture.mjs [--force] [--only id,id]
 * Sends a generic User-Agent only.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, flatten, meshopt, prune, quantize, reorder, simplify, weld, join as joinMeshes, getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2), force = argv.includes('--force'), only = argv.includes('--only') ? new Set(argv[argv.indexOf('--only') + 1].split(',')) : null;
const UA = { 'User-Agent': 'asset-fetch/1.0' };
const list = JSON.parse(readFileSync(resolve(root, 'tools/assets/furniture.json'), 'utf8')).items;
const hashFile = (p, alg) => new Promise((res, rej) => { const h = createHash(alg); createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
async function download(url, dest) { mkdirSync(dirname(dest), { recursive: true }); for (let i = 1; i <= 3; i++) { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(240000) }); if (!r.ok) throw new Error('HTTP ' + r.status); await pipeline(Readable.fromWeb(r.body), createWriteStream(dest)); return; } catch (e) { if (i === 3) throw new Error(`download failed: ${url} (${e.message})`); } } }

function fitTextures(px) {
  return async (document) => {
    const cut = new Set(); for (const m of document.getRoot().listMaterials()) if (m.getAlphaMode() !== 'OPAQUE') { const t = m.getBaseColorTexture(); if (t) cut.add(t); }
    let webp = false;
    for (const t of document.getRoot().listTextures()) {
      const img = t.getImage(); if (!img) continue; const keep = cut.has(t), isNormal = /nor/i.test(t.getName() + (t.getURI() ?? ''));
      const pipe = sharp(Buffer.from(img)).resize({ width: isNormal ? Math.min(px, 1024) : px, height: isNormal ? Math.min(px, 1024) : px, fit: 'inside', withoutEnlargement: true });
      const out = keep ? await pipe.webp({ quality: 82, alphaQuality: 90 }).toBuffer() : await pipe.jpeg({ quality: isNormal ? 90 : 82 }).toBuffer();
      t.setImage(new Uint8Array(out)); t.setMimeType(keep ? 'image/webp' : 'image/jpeg'); t.setURI(''); if (keep) webp = true;
    }
    if (webp && !document.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_texture_webp')) document.createExtension(EXTTextureWebP).setRequired(true);
  };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const manifestPath = resolve(root, 'assets/manifest.json'), manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const tris = (d) => d.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((q, p) => q + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const sizes = {};
const dataPath = resolve(root, 'src/world/interiors/furniture.data.ts');
if (existsSync(dataPath)) { const m = readFileSync(dataPath, 'utf8').match(/= (\{[\s\S]*\});/); if (m) Object.assign(sizes, JSON.parse(m[1])); }

for (const item of list) {
  if (only && !only.has(item.id)) continue;
  const id = item.id, dir = resolve(root, 'assets-src/polyhaven', id), mid = `polyhaven/${id}`;
  const info = await (await fetch(`https://api.polyhaven.com/info/${id}`, { headers: UA })).json();
  if (!existsSync(dir) || !readdirSync(dir).length || force) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const api = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA })).json();
    const g = api.gltf['1k'].gltf, todo = [{ url: g.url, path: `${id}_1k.gltf`, md5: g.md5 }, ...Object.entries(g.include ?? {}).map(([p, f]) => ({ url: f.url, path: p, md5: f.md5 }))];
    for (const t of todo) { const dest = join(dir, t.path); await download(t.url, dest); const md5 = await hashFile(dest, 'md5'); if (t.md5 && md5 !== t.md5) throw new Error(`MD5 mismatch for ${id}/${t.path}`); }
  }
  const src = join(dir, `${id}_1k.gltf`), doc = await io.read(src), T0 = Math.round(tris(doc)), ratio = Math.min(1, item.maxTris / Math.max(1, T0));
  await doc.transform(prune(), flatten(), dedup(), joinMeshes(), weld(), ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 })] : []), prune(), fitTextures(item.tex), reorder({ encoder: MeshoptEncoder }), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const b = getBounds(doc.getRoot().listScenes()[0]);
  const out = resolve(root, 'public/assets/models/furniture', `${id}.glb`); mkdirSync(dirname(out), { recursive: true }); await io.write(out, doc);
  const T1 = Math.round(tris(await io.read(out)));
  sizes[id] = { w: +(b.max[0] - b.min[0]).toFixed(3), h: +(b.max[1] - b.min[1]).toFixed(3), d: +(b.max[2] - b.min[2]).toFixed(3), y0: +b.min[1].toFixed(3), tris: T1 };
  const files = []; for (const f of walk(dir)) files.push({ path: relative(dir, f).replaceAll('\\', '/'), bytes: statSync(f).size, sha256: await hashFile(f, 'sha256') });
  const rec = { id: mid, name: info.name ?? id, source: 'polyhaven', role: item.role, license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', downloadedAt: new Date().toISOString(),
    pageUrl: `https://polyhaven.com/a/${id}`, authors: Object.keys(info.authors ?? {}), licenseNote: 'Poly Haven: all assets CC0 (polyhaven.com/license). No credit required.',
    files, totalBytes: files.reduce((s, f) => s + f.bytes, 0),
    processing: [{ at: new Date().toISOString(), step: `prune/dedup/join/weld, simplify ${T0} -> ${T1} tris, textures <= ${item.tex}px (jpeg), meshopt (tools/assets/furniture.mjs)` }],
    outputs: [{ path: relative(root, out).replaceAll('\\', '/'), bytes: statSync(out).size }] };
  rec.shippedBytes = rec.outputs[0].bytes;
  const i = manifest.assets.findIndex((a) => a.id === mid); if (i >= 0) manifest.assets[i] = rec; else manifest.assets.push(rec);
  console.log(`${id.padEnd(28)} ${String(T0).padStart(6)} -> ${String(T1).padStart(6)} tris  ${(rec.shippedBytes / 1024).toFixed(0).padStart(5)} KB  ${sizes[id].w}x${sizes[id].h}x${sizes[id].d} m`);
}
manifest.updated = new Date().toISOString(); writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
writeFileSync(dataPath, `/** Sizes (metres: width x, height y, depth z, and the lowest point y0) of the processed furniture models, written by tools/assets/furniture.mjs. Do not edit by hand. */\nexport const FURNITURE_SIZE: Record<string, { w: number; h: number; d: number; y0: number; tris: number }> = ${JSON.stringify(sizes, null, 1)};\n`);
