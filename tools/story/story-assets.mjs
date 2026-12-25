/**
 * Paper and type for the evidence (src/story/paper.ts): two ambientCG paper sets (CC0) and four typefaces from Fontsource (npm), saved where
 * the game loads them and recorded in assets/manifest.json.
 *   Paper003  creased white paper: letters, the card, the diary pages        Paper006  aged beige paper: the newspaper clipping, the calendar
 *   Caveat (OFL 1.1)           her handwriting                               Great Vibes (OFL 1.1)  his card
 *   Old Standard TT (OFL 1.1)  the newspaper's type, regular and bold        Special Elite (Apache 2.0)  typed labels
 * Paper: colour and normal at 1024 px as JPEG (drawn under the writing in a canvas, so not KTX2). Fonts: the latin woff2 files.
 *   node tools/story/story-assets.mjs        (needs unzip and npm on the PATH)
 */
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const UA = { 'User-Agent': 'asset-fetch/1.0' };
const hashFile = (p) => new Promise((res, rej) => { const h = createHash('sha256'); createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
async function download(url, dest) { mkdirSync(dirname(dest), { recursive: true }); const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(240000) }); if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`); await pipeline(Readable.fromWeb(r.body), createWriteStream(dest)); }
const manifestPath = resolve(root, 'assets/manifest.json'), manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const put = (rec) => { const i = manifest.assets.findIndex((a) => a.id === rec.id); if (i >= 0) manifest.assets[i] = rec; else manifest.assets.push(rec); };
const texOut = resolve(root, 'public/assets/textures/story'); mkdirSync(texOut, { recursive: true });

for (const [id, role] of [['Paper003', 'evidence paper: letters, the card, diary pages (creased white)'], ['Paper006', 'evidence paper: newspaper clipping, calendar (aged beige)']]) {
  const dir = resolve(root, 'assets-src/ambientcg', id), url = `https://ambientcg.com/get?file=${id}_1K-JPG.zip`;
  if (!existsSync(dir) || !readdirSync(dir).some((f) => f.endsWith('_Color.jpg'))) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); const zip = join(dir, `${id}.zip`); await download(url, zip);
    const ex = process.platform === 'win32' ? spawnSync('tar', ['-xf', zip, '-C', dir]) : spawnSync('unzip', ['-oq', zip, '-d', dir]); if (ex.status !== 0) throw new Error('unzip failed'); rmSync(zip);
  }
  const outputs = [];
  for (const [map, src] of [['color', 'Color'], ['normal', 'NormalGL']]) { const o = join(texOut, `${id.toLowerCase()}_${map}.jpg`); await sharp(join(dir, `${id}_1K-JPG_${src}.jpg`)).resize(1024, 1024).jpeg({ quality: map === 'normal' ? 92 : 86 }).toFile(o); outputs.push({ path: relative(root, o).replaceAll('\\', '/'), bytes: statSync(o).size }); }
  const files = []; for (const f of readdirSync(dir)) files.push({ path: f, bytes: statSync(join(dir, f)).size, sha256: await hashFile(join(dir, f)) });
  put({ id: `ambientcg/${id}`, name: id, source: 'ambientcg', role, license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', downloadedAt: new Date().toISOString(), pageUrl: `https://ambientcg.com/view?id=${id}`,
    licenseNote: 'All ambientCG assets are CC0 1.0 (docs.ambientcg.com/license). Credit optional: "Created using <asset> from ambientCG.com, licensed under CC0 1.0".', origin: [{ url }], files, totalBytes: files.reduce((s, f) => s + f.bytes, 0),
    processing: [{ at: new Date().toISOString(), step: 'colour and normal resized to 1024 px JPEG (tools/story/story-assets.mjs)' }], outputs, shippedBytes: outputs.reduce((s, f) => s + f.bytes, 0) });
}

const fontOut = resolve(root, 'public/assets/fonts'); mkdirSync(fontOut, { recursive: true });
const FONTS = [
  { pkg: '@fontsource/caveat', files: ['caveat-latin-400-normal.woff2'], name: 'Caveat', role: "evidence: her handwriting", license: 'OFL-1.1', url: 'https://openfontlicense.org', authors: ['Impallari Type'] },
  { pkg: '@fontsource/great-vibes', files: ['great-vibes-latin-400-normal.woff2'], name: 'Great Vibes', role: 'evidence: his card', license: 'OFL-1.1', url: 'https://openfontlicense.org', authors: ['TypeSETit'] },
  { pkg: '@fontsource/old-standard-tt', files: ['old-standard-tt-latin-400-normal.woff2', 'old-standard-tt-latin-700-normal.woff2'], name: 'Old Standard TT', role: 'evidence: newspaper type', license: 'OFL-1.1', url: 'https://openfontlicense.org', authors: ['Alexey Kryukov'] },
  { pkg: '@fontsource/special-elite', files: ['special-elite-latin-400-normal.woff2'], name: 'Special Elite', role: 'evidence: typed labels', license: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0', authors: ['Astigmatic'] },
];
const tmp = resolve(root, 'assets-src/fontsource'); mkdirSync(tmp, { recursive: true });
for (const f of FONTS) {
  const r = spawnSync('npm', ['pack', f.pkg, '--silent', '--pack-destination', tmp], { encoding: 'utf8', shell: process.platform === 'win32' }); if (r.status !== 0) throw new Error(`npm pack ${f.pkg} failed`);
  const tgz = join(tmp, r.stdout.trim().split('\n').pop()), dir = tgz.replace(/\.tgz$/, ''); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  spawnSync('tar', ['-xzf', tgz, '-C', dir]); const pj = JSON.parse(readFileSync(join(dir, 'package/package.json'), 'utf8'));
  const outputs = []; for (const file of f.files) { const o = join(fontOut, file); copyFileSync(join(dir, 'package/files', file), o); outputs.push({ path: relative(root, o).replaceAll('\\', '/'), bytes: statSync(o).size }); }
  { const lic = join(dir, 'package/LICENSE'), o = join(fontOut, `${f.pkg.split('/')[1]}.LICENSE.txt`); if (existsSync(lic)) { copyFileSync(lic, o); outputs.push({ path: relative(root, o).replaceAll('\\', '/'), bytes: statSync(o).size }); } }   // the OFL and Apache licences travel with the font files
  put({ id: `fontsource/${f.pkg.split('/')[1]}`, name: f.name, source: 'fontsource (npm)', role: f.role, license: f.license, licenseUrl: f.url, downloadedAt: new Date().toISOString(), pageUrl: `https://fontsource.org/fonts/${f.pkg.split('/')[1]}`, authors: f.authors,
    licenseNote: `${f.license} (package ${f.pkg}@${pj.version}, license field "${pj.license}"). Font files may be bundled and served with the game.`, files: [{ path: `${f.pkg}@${pj.version}.tgz`, bytes: statSync(tgz).size, sha256: await hashFile(tgz) }],
    processing: [{ at: new Date().toISOString(), step: 'latin woff2 copied unchanged (tools/story/story-assets.mjs)' }], outputs, shippedBytes: outputs.reduce((s, o) => s + o.bytes, 0) });
}
manifest.updated = new Date().toISOString(); writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log('paper and fonts done');
