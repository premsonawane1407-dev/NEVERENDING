/**
 * Photographic PBR surfaces for the walk-in houses (stage 1b of docs/EXPANSION/PLAN.md), all from ambientCG (CC0, docs.ambientcg.com/license).
 * The same pipeline as the street's asphalt, concrete and lawn (tools/assets/fetch.mjs + process.mjs): the 1K-JPG set is downloaded into
 * assets-src/ambientcg/<id>/, then each map is encoded to KTX2 in two tiers (1k, 512) under public/assets/tex/<id>/, which AssetLoader.surfaceTexture
 * reads. Colour ETC1S q192 sRGB, roughness/AO ETC1S q160 linear, normal UASTC level 2 + zstd, mipmaps; the same settings process.mjs gives toktx.
 * Encodes with toktx when .tools/ktx/bin has it (the owner's Windows set-up), otherwise with the basis_universal WASM encoder from the npm package
 * ktx2-encoder (MIT), which is not a project dependency: `npm i --no-save ktx2-encoder` first.
 *   node tools/assets/interior-tex.mjs [--force]
 * Sends a generic User-Agent only.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const force = process.argv.includes('--force');
const UA = { 'User-Agent': 'asset-fetch/1.0' };

/** id -> maps shipped and what it is for. Scale (metres the texture covers) is set where the material is made, src/city/HouseLibrary.ts. */
const MATS = {
  WoodFloor041: { maps: ['color', 'normal', 'rough', 'ao'], role: 'walk-in houses: worn softwood strip floor (about 9 cm boards, random lengths)' },
  Tiles012: { maps: ['color', 'normal', 'rough'], role: 'walk-in houses: kitchen and bath floor, black and white 12 in marble checker' },
  PaintedPlaster017: { maps: ['color', 'normal', 'rough'], role: 'walk-in houses: painted plaster walls with hairline cracks (tinted per room in the shader)' },
  Plaster001: { maps: ['color', 'normal', 'rough'], role: 'walk-in houses: plaster ceiling' },
  Carpet016: { maps: ['color', 'normal', 'rough'], role: 'walk-in houses: bedroom carpet, beige loop pile (stained and flattened in the shader)' },
};
const SRC = { color: 'Color', normal: 'NormalGL', rough: 'Roughness', ao: 'AmbientOcclusion' };

const hashFile = (p, alg) => new Promise((res, rej) => { const h = createHash(alg); createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
async function download(url, dest) { mkdirSync(dirname(dest), { recursive: true }); for (let i = 1; i <= 3; i++) { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(240000) }); if (!r.ok) throw new Error('HTTP ' + r.status); await pipeline(Readable.fromWeb(r.body), createWriteStream(dest)); return; } catch (e) { if (i === 3) throw new Error(`download failed: ${url} (${e.message})`); } } }

// ---------- encoder: toktx if present, else basis_universal WASM
const toktx = [resolve(root, '.tools/ktx/bin/toktx.exe'), resolve(root, '.tools/ktx/bin/toktx')].find((p) => existsSync(p));
let wasm = null;
if (!toktx) { try { wasm = await import('ktx2-encoder'); } catch { throw new Error('no KTX2 encoder: put toktx in .tools/ktx/bin, or run `npm i --no-save ktx2-encoder`'); } }
const ENC = {
  color: { toktx: ['--encode', 'etc1s', '--qlevel', '192', '--assign_oetf', 'srgb'], wasm: { isUASTC: false, qualityLevel: 192, compressionLevel: 2, isPerceptual: true, isSetKTX2SRGBTransferFunc: true } },
  rough: { toktx: ['--encode', 'etc1s', '--qlevel', '160', '--assign_oetf', 'linear'], wasm: { isUASTC: false, qualityLevel: 160, compressionLevel: 2, isPerceptual: false, isSetKTX2SRGBTransferFunc: false } },
  ao: { toktx: ['--encode', 'etc1s', '--qlevel', '160', '--assign_oetf', 'linear'], wasm: { isUASTC: false, qualityLevel: 160, compressionLevel: 2, isPerceptual: false, isSetKTX2SRGBTransferFunc: false } },
  normal: { toktx: ['--encode', 'uastc', '--uastc_quality', '2', '--zcmp', '18', '--assign_oetf', 'linear', '--assign_primaries', 'none'], wasm: { isUASTC: true, uastcLDRQualityLevel: 2, needSupercompression: true, isNormalMap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false } },
};
async function encode(input, output, map, size) {
  mkdirSync(dirname(output), { recursive: true });
  if (toktx) {
    const tmp = output + '.png'; await sharp(input).resize(size, size).png().toFile(tmp);
    const r = spawnSync(toktx, ['--t2', '--genmipmap', ...ENC[map].toktx, output, tmp], { encoding: 'utf8' }); rmSync(tmp);
    if (r.status !== 0) throw new Error(`toktx failed on ${input}: ${r.stderr}`); return;
  }
  const { data, info } = await sharp(input).resize(size, size).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = await wasm.encodeToKTX2(new Uint8Array(data), { ...ENC[map].wasm, generateMipmap: true, imageDecoder: async () => ({ width: info.width, height: info.height, data: new Uint8Array(data) }) });
  writeFileSync(output, out);
}

const manifestPath = resolve(root, 'assets/manifest.json'), manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
for (const [id, item] of Object.entries(MATS)) {
  const dir = resolve(root, 'assets-src/ambientcg', id), mid = `ambientcg/${id}`, url = `https://ambientcg.com/get?file=${id}_1K-JPG.zip`;
  const origin = [];
  if (force || !existsSync(dir) || !readdirSync(dir).some((f) => f.endsWith('_Color.jpg'))) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const zip = join(dir, `${id}_1K-JPG.zip`); await download(url, zip);
    origin.push({ url, bytes: statSync(zip).size, sha256: await hashFile(zip, 'sha256'), note: 'zip, extracted then removed' });
    const ex = process.platform === 'win32' ? spawnSync('tar', ['-xf', zip, '-C', dir], { encoding: 'utf8' }) : spawnSync('unzip', ['-oq', zip, '-d', dir], { encoding: 'utf8' }); if (ex.status !== 0) throw new Error(`could not extract ${zip}: ${ex.stderr}`); rmSync(zip);
  }
  const outputs = [];
  for (const [tier, size] of [['1k', 1024], ['512', 512]]) for (const map of item.maps) {
    const o = resolve(root, 'public/assets/tex', id, `${map}_${tier}.ktx2`);
    await encode(join(dir, `${id}_1K-JPG_${SRC[map]}.jpg`), o, map, size);
    outputs.push({ path: relative(root, o).replaceAll('\\', '/'), bytes: statSync(o).size });
  }
  const files = []; for (const f of readdirSync(dir)) files.push({ path: f, bytes: statSync(join(dir, f)).size, sha256: await hashFile(join(dir, f), 'sha256') });
  const old = manifest.assets.find((a) => a.id === mid);
  const rec = { id: mid, name: id, source: 'ambientcg', role: item.role, license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', downloadedAt: old?.downloadedAt ?? new Date().toISOString(),
    pageUrl: `https://ambientcg.com/view?id=${id}`, licenseNote: 'All ambientCG assets are CC0 1.0 (docs.ambientcg.com/license). Credit optional: "Created using <asset> from ambientCG.com, licensed under CC0 1.0".',
    origin: origin.length ? origin : old?.origin ?? [{ url }], files, totalBytes: files.reduce((s, f) => s + f.bytes, 0),
    processing: [{ at: new Date().toISOString(), step: `KTX2 via ${toktx ? 'toktx' : 'basis_universal (ktx2-encoder)'}: color ETC1S q192 (sRGB) · rough/ao ETC1S q160 (linear) · normal UASTC lvl2 + zstd; mipmaps; tiers 1k + 512 (tools/assets/interior-tex.mjs)` }],
    outputs, shippedBytes: outputs.reduce((s, f) => s + f.bytes, 0) };
  const i = manifest.assets.findIndex((a) => a.id === mid); if (i >= 0) manifest.assets[i] = rec; else manifest.assets.push(rec);
  console.log(id, `${(rec.shippedBytes / 1024).toFixed(0)} KB shipped`);
}
manifest.updated = new Date().toISOString(); writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
