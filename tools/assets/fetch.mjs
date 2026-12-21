/**
 * Asset intake: downloads the items in tools/assets/sources.json into assets-src/<source>/<assetId>/,
 * verifies published checksums where the source provides them (Poly Haven: MD5), records SHA-256 of
 * every file, and upserts a record in assets/manifest.json (source, licence, authors, URLs, date, hashes).
 * Originals in assets-src/ are never edited; processed outputs go elsewhere. Sends a generic User-Agent only.
 *
 * Usage: node tools/assets/fetch.mjs [--force]
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const force = process.argv.includes('--force');
const UA = { 'User-Agent': 'asset-fetch/1.0' };
const CC0 = { id: 'CC0-1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };

const hashFile = (p, alg) => new Promise((res, rej) => { const h = createHash(alg); createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

async function download(url, dest, tries = 3) {
  mkdirSync(dirname(dest), { recursive: true });
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(240000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(dest));
      return;
    } catch (e) { if (i === tries) throw new Error(`download failed: ${url} (${e.message})`); console.log(`  retry ${i} for ${url}: ${e.message}`); }
  }
}

const manifestPath = resolve(root, 'assets', 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { version: 1, assets: [] };
const sources = JSON.parse(readFileSync(resolve(root, 'tools', 'assets', 'sources.json'), 'utf8'));

for (const item of sources.items) {
  const id = item.assetId;
  const srcName = item.type.startsWith('polyhaven') ? 'polyhaven' : 'ambientcg';
  const dir = resolve(root, 'assets-src', srcName, id);
  const mid = `${srcName}/${id}`;
  if (existsSync(dir) && readdirSync(dir).length && !force) { console.log(`skip ${mid} (already present; use --force)`); continue; }
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  console.log(`fetch ${mid}`);
  const record = { id: mid, name: id, source: srcName, role: item.role ?? '', license: CC0.id, licenseUrl: CC0.url, downloadedAt: new Date().toISOString(), processing: [], files: [], origin: [] };

  if (item.type === 'ambientcg') {
    record.pageUrl = `https://ambientcg.com/view?id=${id}`;
    record.authors = ['ambientCG'];
    record.licenseNote = 'All ambientCG assets are CC0 1.0 (docs.ambientcg.com/license). Credit optional: "Created using <asset> from ambientCG.com, licensed under CC0 1.0".';
    const url = `https://ambientcg.com/get?file=${id}_${item.variant}.zip`;
    const zip = join(dir, `${id}_${item.variant}.zip`);
    await download(url, zip);
    record.origin.push({ url, bytes: statSync(zip).size, sha256: await hashFile(zip, 'sha256'), note: 'zip, extracted then removed' });
    const ex = spawnSync('tar', ['-xf', zip, '-C', dir], { encoding: 'utf8' });
    if (ex.status !== 0) throw new Error('extract failed: ' + ex.stderr);
    rmSync(zip);
  } else {
    const api = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA })).json();
    record.pageUrl = `https://polyhaven.com/a/${id}`;
    record.authors = item.authors ?? [];
    record.licenseNote = 'Poly Haven: all assets CC0 (polyhaven.com/license). No credit required.';
    const todo = [];
    if (item.type === 'polyhaven-hdri') {
      const f = api.hdri[item.res][item.format];
      todo.push({ url: f.url, path: `${id}_${item.res}.${item.format}`, md5: f.md5 });
    } else {
      const g = api.gltf[item.res].gltf;
      todo.push({ url: g.url, path: `${id}_${item.res}.gltf`, md5: g.md5 });
      for (const [p, f] of Object.entries(g.include ?? {})) todo.push({ url: f.url, path: p, md5: f.md5 });
    }
    for (const t of todo) {
      const dest = join(dir, t.path);
      await download(t.url, dest);
      const md5 = await hashFile(dest, 'md5');
      if (t.md5 && md5 !== t.md5) throw new Error(`MD5 mismatch for ${t.path}: got ${md5}, published ${t.md5}`);
      record.origin.push({ url: t.url, publishedMd5: t.md5 ?? null, md5Verified: !!t.md5 });
    }
  }
  for (const f of walk(dir)) record.files.push({ path: relative(dir, f).replaceAll('\\', '/'), bytes: statSync(f).size, sha256: await hashFile(f, 'sha256') });
  record.totalBytes = record.files.reduce((s, f) => s + f.bytes, 0);
  const i = manifest.assets.findIndex((a) => a.id === mid);
  if (i >= 0) manifest.assets[i] = record; else manifest.assets.push(record);
  console.log(`  ok ${record.files.length} files, ${(record.totalBytes / 1048576).toFixed(2)} MB`);
}
manifest.updated = new Date().toISOString();
mkdirSync(dirname(manifestPath), { recursive: true });
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest: ${manifest.assets.length} assets -> assets/manifest.json`);
