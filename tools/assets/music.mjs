/**
 * Music for the game (stage 5 of docs/EXPANSION/PLAN.md; how it is used: docs/EXPANSION/RE_REFERENCES.md, "Music").
 * For each item in tools/assets/music.json: download its file from OpenGameArt into assets-src/opengameart/<page>/ (the page is read first and
 * its licence must be CC0 or CC-BY 3.0/4.0, or the item is refused), then encode public/assets/audio/music/<id>.ogg with ffmpeg: Opus 96 kb/s
 * stereo (Ogg Opus carries its encoder delay, so a loop decodes gapless), loudness normalised to -24 LUFS integrated so the music sits under the
 * street's ambience, silence trimmed off the ends of loops. Writes each record into assets/manifest.json and the track list (duration, role, loop)
 * into src/audio/music.data.ts.
 *   node tools/assets/music.mjs [--force] [--only id[,id]]   (needs ffmpeg on the PATH; --only re-makes those items and keeps the other tracks as listed)
 * Sends a generic User-Agent only.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const force = process.argv.includes('--force');
const UA = { 'User-Agent': 'asset-fetch/1.0' };
const onlyArg = process.argv.find((a, i, all) => all[i - 1] === '--only'), only = onlyArg ? new Set(onlyArg.split(',')) : null;
const list = JSON.parse(readFileSync(resolve(root, 'tools/assets/music.json'), 'utf8')).items.filter((it) => !only || only.has(it.id));
const LICENSES = { 'CC0': ['CC0-1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'], 'CC-BY 4.0': ['CC-BY-4.0', 'https://creativecommons.org/licenses/by/4.0/'], 'CC-BY 3.0': ['CC-BY-3.0', 'https://creativecommons.org/licenses/by/3.0/'] };
const hashFile = (p, alg) => new Promise((res, rej) => { const h = createHash(alg); createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
async function download(url, dest) { mkdirSync(dirname(dest), { recursive: true }); for (let i = 1; i <= 3; i++) { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(240000) }); if (!r.ok) throw new Error('HTTP ' + r.status); await pipeline(Readable.fromWeb(r.body), createWriteStream(dest)); return; } catch (e) { if (i === 3) throw new Error(`download failed: ${url} (${e.message})`); } } }
const run = (args) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 64 << 20 }); if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.slice(-800)}`); return r.stderr; };
const duration = (p) => +spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], { encoding: 'utf8' }).stdout.trim();

const manifestPath = resolve(root, 'assets/manifest.json'), manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const dataPath = resolve(root, 'src/audio/music.data.ts'), old = readFileSync(dataPath, 'utf8'), at = old.indexOf('= {');
const tracks = only && at >= 0 ? JSON.parse(old.slice(at + 2, old.lastIndexOf('}') + 1)) : {};
for (const it of list) {
  const pageUrl = `https://opengameart.org/content/${it.page}`, html = await (await fetch(pageUrl, { headers: UA })).text();
  const lics = [...html.matchAll(/class='license-name'>([^<]+)</g)].map((m) => m[1].trim()), pick = ['CC0', 'CC-BY 4.0', 'CC-BY 3.0'].find((l) => lics.includes(l));
  if (!pick) { console.error(`${it.id}: refused, licence ${lics.join(' / ') || 'not stated'} on ${pageUrl}`); continue; }
  const fileUrl = [...html.matchAll(/href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+)"/g)].map((m) => m[1]).find((u) => decodeURIComponent(u.split('/').pop()) === it.file);
  if (!fileUrl) { console.error(`${it.id}: ${it.file} is not on ${pageUrl}`); continue; }
  const dir = resolve(root, 'assets-src/opengameart', it.page), src = join(dir, it.file);
  if (force || !existsSync(src)) await download(fileUrl, src);
  const out = resolve(root, 'public/assets/audio/music', `${it.id}.ogg`); mkdirSync(dirname(out), { recursive: true });
  // pass 1: measure loudness; pass 2: normalise to -24 LUFS (two-pass loudnorm), trim leading/trailing silence of a loop, Opus 96k
  const pre = it.filter ? `${it.filter},` : '';
  const meas = run(['-i', src, '-af', `${pre}loudnorm=I=-24:TP=-2:LRA=11:print_format=json`, '-f', 'null', '-']);
  const j = JSON.parse(meas.slice(meas.lastIndexOf('{'), meas.lastIndexOf('}') + 1));
  const trim = it.loop ? 'silenceremove=start_periods=1:start_threshold=-60dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-60dB:start_silence=0.02,areverse,' : '';
  run(['-i', src, '-af', `${trim}${pre}loudnorm=I=-24:TP=-2:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=48000`, '-ac', '2', '-c:a', 'libopus', '-b:a', '96k', '-vbr', 'on', out]);
  const dur = +duration(out).toFixed(2);
  tracks[it.id] = { role: it.role, loop: it.loop, duration: dur, title: (html.match(/<title>([^<|]+)/) || [])[1]?.trim() ?? it.page, author: it.author };
  const [license, licenseUrl] = LICENSES[pick];
  const rec = { id: `opengameart/${it.page}`, name: tracks[it.id].title, source: 'opengameart', role: `music (${it.role}): ${it.note}`, license, licenseUrl, downloadedAt: new Date().toISOString(), pageUrl, authors: [it.author],
    licenseNote: pick === 'CC0' ? 'CC0 1.0 as stated on the OpenGameArt page; credit given anyway.' : `${pick} as stated on the OpenGameArt page: credit required.`,
    files: [{ path: it.file, bytes: statSync(src).size, sha256: await hashFile(src, 'sha256') }], origin: [{ url: fileUrl }],
    processing: [{ at: new Date().toISOString(), step: `ffmpeg: ${it.loop ? 'silence trimmed, ' : ''}${it.filter ? `filtered (${it.filter}), ` : ''}two-pass loudnorm to -24 LUFS (measured ${j.input_i} LUFS), 48 kHz stereo, Opus 96 kb/s VBR (tools/assets/music.mjs)` }],
    outputs: [{ path: relative(root, out).replaceAll('\\', '/'), bytes: statSync(out).size }] };
  if (pick !== 'CC0') rec.creditText = `"${rec.name}" by ${it.author} (${pageUrl}), ${pick}. ${it.filter ? 'Treble softened, ' : ''}${it.loop ? 'silence trimmed, ' : ''}levelled and re-encoded.`.replace(/\. ([a-z])/, (_, c) => '. ' + c.toUpperCase());
  rec.totalBytes = rec.files[0].bytes; rec.shippedBytes = rec.outputs[0].bytes;
  const i = manifest.assets.findIndex((a) => a.id === rec.id); if (i >= 0) manifest.assets[i] = rec; else manifest.assets.push(rec);
  console.log(it.id.padEnd(22), pick.padEnd(9), `${dur}s`, `${(rec.shippedBytes / 1024).toFixed(0)} KB`, `(was ${j.input_i} LUFS)`);
}
manifest.updated = new Date().toISOString(); writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
writeFileSync(dataPath, `// Written by tools/assets/music.mjs: the music tracks in public/assets/audio/music/ (all from OpenGameArt; licences and credits in assets/manifest.json).
export type MusicRole = 'explore' | 'safe' | 'tension' | 'hunt' | 'story' | 'prologue' | 'menu' | 'credits';
export interface MusicTrack { role: MusicRole; loop: boolean; duration: number; title: string; author: string }
export const MUSIC_TRACKS: Record<string, MusicTrack> = ${JSON.stringify(tracks, null, 2)};
`);
