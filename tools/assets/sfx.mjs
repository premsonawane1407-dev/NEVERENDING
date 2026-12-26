/**
 * Recorded sound effects for the game (the sound brief of 2026-12-26; design and references: docs/EXPANSION/STAGE5_SOUND.md).
 * For each source in tools/assets/sfx.json: read its page first (OpenGameArt or Freesound) and refuse it unless the page states CC0 or CC BY 3.0 / 4.0,
 * then download it into assets-src/<site>/<id>/ (Freesound: the public high-quality preview, which needs no account; an archive is unpacked).
 * Each bank is then built from its clips: long takes (a walk, a run of breaths) are cut into single events where the level rises out of the floor,
 * each event starts at its own onset (so a footstep lands on the frame it is played), is trimmed, faded out and levelled (RMS of its first part to the
 * bank's target, peak held under -1 dBFS), and all of a bank's events go end to end into one file (a "sprite": public/assets/audio/sfx/<bank>.ogg, Opus,
 * mono unless the bank says stereo) with 80 ms of silence between them. The events' places in the sprite go into src/audio/sfx.data.ts and every source
 * into assets/manifest.json (then run tools/assets/credits.mjs).
 *   node tools/assets/sfx.mjs [--force] [bank ...]      (needs ffmpeg on the PATH; .7z archives need 7z or python's py7zr)
 * Sends a generic User-Agent only.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2), force = args.includes('--force'), only = args.filter((a) => !a.startsWith('--'));
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; asset-fetch/1.0)' };
const cfg = JSON.parse(readFileSync(resolve(root, 'tools/assets/sfx.json'), 'utf8'));
const SR = 48000;
const LICENSES = {
  'CC0': ['CC0-1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  'CC-BY 4.0': ['CC-BY-4.0', 'https://creativecommons.org/licenses/by/4.0/'],
  'CC-BY 3.0': ['CC-BY-3.0', 'https://creativecommons.org/licenses/by/3.0/'],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchRetry(url, binary) {
  for (let i = 0; i < 6; i++) {
    try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(600000) }); if (r.ok) return binary ? Buffer.from(await r.arrayBuffer()) : { text: await r.text(), url: r.url }; if (r.status !== 403 && r.status !== 429 && r.status < 500) throw new Error('HTTP ' + r.status); }
    catch (e) { if (i === 5) throw new Error(`fetch failed: ${url} (${e.message})`); }
    await sleep(8000 * (i + 1));
  }
  throw new Error(`fetch failed: ${url}`);
}
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const unesc = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#(0?39|x27);/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// ------------------------------------------------------------------------------------------------ sources
/** Read the page, check the licence, download (and unpack). Returns { dir, files: [abs paths], meta } */
async function getSource(key, s) {
  const dir = resolve(root, 'assets-src', s.via, String(s.id ?? s.page));
  const metaPath = join(dir, 'source.json');
  if (!force && existsSync(metaPath)) return { dir, meta: JSON.parse(readFileSync(metaPath, 'utf8')) };
  mkdirSync(dir, { recursive: true });
  let meta;
  if (s.via === 'freesound') {
    const { text: page, url } = await fetchRetry(`https://freesound.org/s/${s.id}/`);
    const lic = (page.match(/creativecommons\.org\/(publicdomain\/zero\/1\.0|licenses\/by\/[34]\.0)\//) || [])[1];
    const other = (page.match(/creativecommons\.org\/licenses\/([a-z-]+)\/[0-9.]+/) || [])[1];
    const pick = lic ? (lic.startsWith('publicdomain') ? 'CC0' : `CC-BY ${lic.slice(-3)}`) : null;
    if (!pick) throw new Error(`${key}: refused, licence ${other ?? 'not found'} on ${url}`);
    const ogg = page.match(/data-ogg="([^"]*)"/)[1].replace('-lq.ogg', '-hq.ogg');
    const file = join(dir, `${s.id}.ogg`), data = await fetchRetry(ogg, true); writeFileSync(file, data);
    meta = { key, site: 'freesound', license: pick, pageUrl: url, title: unesc(page.match(/data-title="([^"]*)"/)[1]), authors: [page.match(/data-username="([^"]*)"/)[1]], origin: ogg, files: [{ path: `${s.id}.ogg`, bytes: data.length, sha256: sha(data) }] };
    await sleep(2500);
  } else {
    const { text: page, url } = await fetchRetry(`https://opengameart.org/content/${s.page}`);
    const lics = [...page.matchAll(/class='license-name'>([^<]+)</g)].map((m) => m[1].trim()), pick = ['CC0', 'CC-BY 4.0', 'CC-BY 3.0'].find((l) => lics.includes(l));
    if (!pick) throw new Error(`${key}: refused, licence ${lics.join(' / ') || 'not stated'} on ${url}`);
    const links = [...page.matchAll(/href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+)"/g)].map((m) => m[1]);
    meta = { key, site: 'opengameart', license: pick, pageUrl: url, title: unesc((page.match(/<title>([^<|]+)/) || [])[1]?.trim() ?? s.page), authors: [s.author ?? (page.match(/href="\/users\/([^"]+)"/) || [])[1]], files: [] };
    for (const want of s.files) {
      const link = links.find((u) => decodeURIComponent(u.split('/').pop()) === want); if (!link) throw new Error(`${key}: ${want} is not on ${url}`);
      const data = await fetchRetry(link, true), file = join(dir, want); writeFileSync(file, data); meta.files.push({ path: want, bytes: data.length, sha256: sha(data), url: link });
      if (/\.zip$/i.test(want)) { const r = spawnSync('unzip', ['-q', '-o', file, '-d', join(dir, 'x')]); if (r.status !== 0) throw new Error(`unzip failed: ${file}`); }
      if (/\.7z$/i.test(want)) {
        let r = spawnSync('7z', ['x', '-y', `-o${join(dir, 'x')}`, file]);
        if (r.error || r.status !== 0) r = spawnSync('python3', ['-I', '-c', 'import sys, py7zr; py7zr.SevenZipFile(sys.argv[1]).extractall(sys.argv[2])', file, join(dir, 'x')]);
        if (r.status !== 0) throw new Error(`cannot unpack ${file}: install 7-Zip or python py7zr`);
      }
    }
    await sleep(1000);
  }
  meta.author = s.author ?? meta.authors[0]; if (s.derivedFrom) meta.derivedFrom = s.derivedFrom; meta.note = s.note ?? '';
  writeFileSync(metaPath, JSON.stringify(meta, null, 1)); return { dir, meta };
}

/** Files of a clip: a source's single file, or the members of its archive matched by a glob (`*` within one folder). */
function clipFiles(src, clip) {
  if (!clip.member) return src.meta.files.map((f) => join(src.dir, f.path)).filter((p) => !/\.(zip|7z)$/i.test(p));
  const pat = new RegExp('^' + clip.member.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$');
  const out = [], walk = (d, rel) => { for (const n of readdirSync(d).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) { const p = join(d, n), r = rel ? `${rel}/${n}` : n; if (statSync(p).isDirectory()) walk(p, r); else if (pat.test(r)) out.push(p); } };
  walk(join(src.dir, 'x'), ''); if (!out.length) throw new Error(`no file matches ${clip.member} in ${src.dir}`); return out;
}

// ------------------------------------------------------------------------------------------------ signal
function decode(path, channels, from = 0, to = 0) {
  const a = ['-v', 'error', '-i', path]; if (from) a.splice(2, 0, '-ss', String(from)); if (to) a.push('-t', String(to - from));
  const r = spawnSync('ffmpeg', [...a, '-ac', String(channels), '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg could not read ${path}: ${r.stderr}`);
  const b = r.stdout; return new Float32Array(b.buffer, b.byteOffset, b.length >> 2).slice();
}
/** smoothed level (RMS over `win` s) of an interleaved signal, one value per sample frame */
function envelope(x, ch, win = 0.005) {
  const n = x.length / ch, w = Math.max(1, Math.round(win * SR)), e = new Float32Array(n); let acc = 0; const sq = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < ch; c++) s += x[i * ch + c] ** 2; sq[i] = s / ch; }
  for (let i = 0; i < n; i++) { acc += sq[i]; if (i >= w) acc -= sq[i - w]; e[i] = Math.sqrt(Math.max(0, acc) / Math.min(w, i + 1)); }
  return e;
}
const pct = (a, p) => { const s = Float32Array.from(a).sort(); return s[Math.floor((s.length - 1) * p)]; };
const db = (v) => 20 * Math.log10(Math.max(1e-9, v));

/**
 * Cut a take into events: an event starts where the level rises above both `ratio` x the noise floor and `rel` of the take's loudest level, after the
 * level has stayed below that for `gap` s; it ends at the next event (less 10 ms) or once the level has sat near the floor for `tail` s, and is never longer
 * than `max` s. Each starts `pre` s before its onset.
 */
function split(x, ch, o) {
  const e = envelope(x, ch), n = e.length, floor = pct(e, 0.2), peak = pct(e, 0.999), th = Math.max(floor * (o.ratio ?? 5), peak * (o.rel ?? 0.12)), gap = Math.round((o.gap ?? 0.25) * SR);
  const on = []; let below = gap;
  for (let i = 0; i < n; i++) { if (e[i] > th) { if (below >= gap) on.push(i); below = 0; } else below++; }
  const pre = Math.round((o.pre ?? 0.004) * SR), maxN = Math.round((o.max ?? 0.6) * SR), tail = Math.round((o.tail ?? 0.06) * SR), quiet = Math.max(floor * 2, th * 0.25);
  return on.map((s, k) => {
    const start = Math.max(0, s - pre), limit = Math.min(n, start + maxN, k + 1 < on.length ? on[k + 1] - Math.round(0.01 * SR) : n);
    let end = limit, run = 0; for (let i = s + Math.round(0.03 * SR); i < limit; i++) { if (e[i] < quiet) { if (++run >= tail) { end = i; break; } } else run = 0; }
    return [start, end];
  });
}
/** One event: trimmed, levelled to `target` dBFS RMS over its first `probe` s (peak kept under -1 dBFS), a 2 ms fade in and a fade out over its last `fade` s. */
function shape(x, ch, a, b, o) {
  const ev = x.slice(a * ch, b * ch), n = ev.length / ch;
  if (o.compress) squash(ev, ch, o.compress);
  const probe = Math.min(n, Math.round((o.probe ?? 0.15) * SR));
  let s = 0, pk = 0; for (let i = 0; i < probe * ch; i++) s += ev[i] * ev[i]; for (let i = 0; i < ev.length; i++) pk = Math.max(pk, Math.abs(ev[i]));
  const rms = Math.sqrt(s / Math.max(1, probe * ch)); let g = 10 ** ((o.target ?? -18) / 20) / Math.max(1e-6, rms); g = Math.min(g, 10 ** (-1 / 20) / Math.max(1e-6, pk));
  const fin = Math.round(0.002 * SR), fout = Math.min(n, Math.round((o.fade ?? 0.03) * SR));
  for (let i = 0; i < n; i++) { const k = (i < fin ? i / fin : 1) * (i > n - fout ? Math.max(0, (n - i) / fout) : 1); for (let c = 0; c < ch; c++) ev[i * ch + c] *= g * k; }
  return { ev, gainDb: db(g), peakDb: db(pk * g) };
}

/**
 * Take `db` off an event's loudest peaks with a look-ahead limiter (1.5 ms ahead, 40 ms release), as Foley is limited in the mix: a footstep's first
 * millisecond is far above its body (a crest factor above 20 dB), so without this the steps either click or are too quiet to hear over the wind.
 */
function squash(ev, ch, db) {
  const n = ev.length / ch; let pk = 0; for (let i = 0; i < ev.length; i++) pk = Math.max(pk, Math.abs(ev[i]));
  const ceil = pk * 10 ** (-db / 20), ahead = Math.round(0.0015 * SR), rel = 1 - Math.exp(-1 / (0.04 * SR)), want = new Float32Array(n), g = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; for (let c = 0; c < ch; c++) m = Math.max(m, Math.abs(ev[i * ch + c])); want[i] = m > ceil ? ceil / m : 1; }
  let cur = 1; for (let i = 0; i < n; i++) { let lo = 1; for (let j = i; j < Math.min(n, i + ahead); j++) lo = Math.min(lo, want[j]); cur = lo < cur ? cur + (lo - cur) * 0.5 : cur + (lo - cur) * rel; g[i] = Math.min(cur, want[i]); }
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) ev[i * ch + c] *= g[i];
}

/**
 * Whether a cut-out is one clean event: its main hit comes within `late` s of the start (so it lands when played), and nothing later is more than `second`
 * times as loud as the first 60 ms (two steps run together). Off for banks whose sounds swell after their start (gravel crunch, leaves): `late`/`second` null.
 */
function clean(x, ch, a, b, o) {
  const e = envelope(x.subarray(a * ch, b * ch), ch, 0.002); let pk = 0; for (const v of e) pk = Math.max(pk, v);
  if (o.late !== null) { const lim = Math.round((o.late ?? 0.05) * SR); let i = 0; while (i < e.length && e[i] < 0.3 * pk) i++; if (i > lim) return false; }
  if (o.second !== null && o.second !== undefined) { let f = 0, l = 0; const n1 = Math.round(0.06 * SR), n2 = Math.round(0.15 * SR); for (let i = 0; i < e.length; i++) { if (i < n1) f = Math.max(f, e[i]); else if (i >= n2) l = Math.max(l, e[i]); } if (l > o.second * f) return false; }
  return true;
}

function encode(samples, ch, out, kbps) {
  const tmp = out + '.f32'; writeFileSync(tmp, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', String(ch), '-i', tmp, '-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'on', '-application', 'audio', out], { encoding: 'utf8' });
  spawnSync('rm', ['-f', tmp]); if (r.status !== 0) throw new Error(`ffmpeg encode failed: ${r.stderr.slice(-600)}`);
}

// ------------------------------------------------------------------------------------------------ banks
const sources = {};
// with banks named, only their sources are fetched and only their records in the manifest are rewritten (the others stay as they were)
const wanted = only.length ? new Set(only.flatMap((b) => (cfg.banks[b]?.clips ?? []).map((c) => c.src))) : null;
for (const [key, s] of Object.entries(cfg.sources)) if (!wanted || wanted.has(key)) sources[key] = await getSource(key, s);
const dataPath = resolve(root, 'src/audio/sfx.data.ts');
const prev = existsSync(dataPath) ? JSON.parse((readFileSync(dataPath, 'utf8').match(/= (\{[\s\S]*\});\s*$/) || [])[1] ?? '{}') : {};
const banks = { ...prev }, used = {};
for (const [name, bank] of Object.entries(cfg.banks)) {
  for (const c of bank.clips) (used[c.src] ??= new Set()).add(name);
  if (only.length && !only.includes(name)) continue;
  const ch = bank.stereo ? 2 : 1, parts = [], clips = [], gapN = Math.round(0.08 * SR), o = { ...cfg.defaults, ...bank };
  let at = 0, rejected = 0; const report = [];
  for (const clip of bank.clips) {
    const src = sources[clip.src]; if (!src) throw new Error(`${name}: no source ${clip.src}`);
    for (const f of clipFiles(src, clip)) {
      const x = decode(f, ch, clip.from ?? 0, clip.to ?? 0), co = { ...o, ...clip };
      let evs = co.split ? split(x, ch, co) : (() => { const [r] = split(x, ch, { ...co, gap: 1e9 }); return r ? [[r[0], Math.min(x.length / ch, r[0] + Math.round((co.max ?? 1e9) * SR))]] : []; })();
      if (co.whole) evs = [[0, x.length / ch]];
      if (co.pick) evs = co.pick.map((i) => evs[i]).filter(Boolean);
      for (const [a, b] of evs) {
        if ((b - a) / SR < (co.min ?? 0.05)) continue;
        if (!clean(x, ch, a, b, co)) { rejected++; continue; }
        const { ev, gainDb } = shape(x, ch, a, b, co);
        parts.push(ev, new Float32Array(gapN * ch)); clips.push([+(at / SR).toFixed(4), +((b - a) / SR).toFixed(4)]); at += b - a + gapN;
        report.push(`${relative(root, f).slice(-38).padStart(38)} ${((b - a) / SR).toFixed(2)}s ${gainDb >= 0 ? '+' : ''}${gainDb.toFixed(1)} dB`);
        if (co.limit && clips.length >= co.limit) break;
      }
    }
  }
  const all = new Float32Array(parts.reduce((s, p) => s + p.length, 0)); let k = 0; for (const p of parts) { all.set(p, k); k += p.length; }
  const out = resolve(root, 'public/assets/audio/sfx', `${name}.ogg`); mkdirSync(dirname(out), { recursive: true }); encode(all, ch, out, bank.kbps ?? (ch === 2 ? 96 : 64));
  banks[name] = { file: `sfx/${name}.ogg`, role: bank.role, clips };
  console.log(`${name.padEnd(18)} ${String(clips.length).padStart(3)} clips (${rejected} cut-outs rejected)  ${(all.length / ch / SR).toFixed(1)}s  ${(statSync(out).size / 1024).toFixed(0)} KB`);
  if (process.env.SFX_VERBOSE) for (const r of report) console.log('   ', r);
}
for (const n of Object.keys(banks)) if (!cfg.banks[n]) delete banks[n];

// ------------------------------------------------------------------------------------------------ data, manifest
writeFileSync(dataPath, `// Written by tools/assets/sfx.mjs from tools/assets/sfx.json: recorded sound effects, one sprite file per bank in public/assets/audio/sfx/;
// each clip is [start s, length s] in its sprite. Sources, licences and credits: assets/manifest.json.
export interface SfxBankData { file: string; role: string; clips: Array<[number, number]> }
export const SFX_BANKS: Record<string, SfxBankData> = ${JSON.stringify(banks, null, 1).replace(/\[\n\s+([0-9.]+),\n\s+([0-9.]+)\n\s+\]/g, '[$1, $2]')};
`);
const manifestPath = resolve(root, 'assets/manifest.json'), manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
for (const [key, { meta }] of Object.entries(sources)) {
  const [license, licenseUrl] = LICENSES[meta.license], id = `${meta.site}/${key.split(':')[1]}`, outs = [...(used[key] ?? [])];
  const by = meta.license !== 'CC0', derived = meta.derivedFrom ? ` Derived from ${meta.derivedFrom}.` : '';
  const rec = { id, name: meta.title, source: meta.site, role: `sound effect: ${meta.note || outs.join(', ')}`, license, licenseUrl, downloadedAt: new Date().toISOString(), pageUrl: meta.pageUrl, authors: [meta.author],
    licenseNote: by ? `${meta.license} as stated on the ${meta.site} page: credit required.${derived}` : `CC0 1.0 as stated on the ${meta.site} page; credit given anyway.${derived}`,
    ...(by ? { creditText: `"${meta.title}" by ${meta.author} (${meta.pageUrl}), ${meta.license}.${derived} Cut into single sounds, levelled and re-encoded.` } : {}),
    files: meta.files.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 })), origin: meta.site === 'freesound' ? [{ url: meta.origin, note: 'the public high-quality preview' }] : meta.files.map((f) => ({ url: f.url })),
    processing: [{ at: new Date().toISOString(), step: 'tools/assets/sfx.mjs: cut into single events at their onsets, levelled, faded, joined into one Opus sprite per bank' }],
    outputs: outs.map((b) => ({ path: `public/assets/audio/sfx/${b}.ogg` })) };
  rec.totalBytes = rec.files.reduce((s, f) => s + f.bytes, 0);
  const i = manifest.assets.findIndex((a) => a.id === rec.id); if (i >= 0) manifest.assets[i] = rec; else manifest.assets.push(rec);
}
manifest.updated = new Date().toISOString(); writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
