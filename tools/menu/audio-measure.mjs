/**
 * Render every sound of the menu and the opening offline (the same code the game runs), measure them, save them as WAV files for listening, and check the
 * numbers. Nobody can listen to a test run, so this is what stands in for ears: it catches silence, clipping, NaN, DC offset, clicks at noise-loop seams,
 * sounds that ring far too long, and a sound that is nothing like its design (a boom with no bass, a tick with no treble).
 * Shares of energy are A-weighted, i.e. as the ear hears them: raw energy would call every sound "all bass", because a 100 Hz thump holds ~90x the energy of an
 * equally loud 3 kHz click.
 *   PERF_PORT=5232 PERF_NO_HMR=1 node tools/menu/audio-measure.mjs [--out captures/menu/audio]
 * Exit code 1 if a check fails.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

const a = process.argv.slice(2); const OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/menu/audio'); mkdirSync(OUT, { recursive: true });
const fails = [], note = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok  ' : 'FAIL'; };
const pad = (x, w, d = 1) => (typeof x === 'number' ? x.toFixed(d) : String(x)).padStart(w);

/**
 * What each sound is meant to be. peak: dBFS before the volume sliders. lowA / midA / highA: [min, max] share of the A-weighted energy below 250 Hz, 250-2500 Hz and
 * above 2500 Hz. tail: seconds until it has died away 50 dB. Small sounds (hover, slider notch, a letter) are quiet on purpose; the ones that mean something are loud.
 */
const SMALL = { lowA: [0, 0.2] };
const EXPECT = {
  hover:      { peak: [-24, -14], tail: [0.02, 0.2],  highA: [0.45, 1], ...SMALL },
  select:     { peak: [-9, -2],   tail: [0.1, 0.9],   highA: [0.2, 1], lowA: [0, 0.4] },
  back:       { peak: [-14, -6],  tail: [0.15, 1.2],  midA: [0.4, 1], lowA: [0, 0.4] },
  toggleOn:   { peak: [-14, -6],  tail: [0.05, 0.5],  highA: [0.15, 1], lowA: [0, 0.3] },
  toggleOff:  { peak: [-14, -6],  tail: [0.05, 0.5],  midA: [0.35, 1], lowA: [0, 0.35] },
  torchClick: { peak: [-14, -6],  tail: [0.1, 0.6],   highA: [0.2, 1], lowA: [0, 0.3] },
  detent:     { peak: [-26, -16], tail: [0.01, 0.2],  highA: [0.3, 1], ...SMALL },
  open:       { peak: [-12, -4],  tail: [0.4, 2.2],   midA: [0.4, 1], lowA: [0, 0.5] },
  close:      { peak: [-12, -4],  tail: [0.3, 2.0],   midA: [0.4, 1], lowA: [0, 0.5] },
  denied:     { peak: [-10, -3],  tail: [0.1, 0.9],   midA: [0.4, 1], lowA: [0, 0.4] },
  confirm:    { peak: [-8, -1],   tail: [0.8, 3.2],   midA: [0.3, 1], lowA: [0, 0.5] },
  letterTick: { peak: [-26, -14], tail: [0.01, 0.2],  highA: [0.35, 1], ...SMALL },
  lampTick:   { peak: [-20, -8],  tail: [0.01, 0.2],  highA: [0.35, 1], ...SMALL },
  lampStrike: { peak: [-16, -4],  tail: [0.15, 1.6],  highA: [0.25, 1], lowA: [0, 0.4] },
  riser:      { peak: [-18, -4],  tail: [2.5, 5.2],   midA: [0.3, 1], lowA: [0, 0.5] },
  boom:       { peak: [-8, -1],   tail: [1.5, 6.2],   midA: [0.3, 1], lowA: [0, 0.6] },
  breath:     { peak: [-32, -16], tail: [1.0, 3.8],   midA: [0.4, 1], lowA: [0, 0.3] },
  // Stage 5. The far-off ones are written at their level before distance: in the street they are 70 - 180 m away (panner: -11 to -19 dB, plus the air taking the highs), so about -33 dBFS and quieter.
  cloth:      { peak: [-27, -18], tail: [0.2, 0.9],   midA: [0.6, 1], lowA: [0, 0.25] },
  farCar:     { peak: [-24, -14], tail: [3.0, 6.5],   midA: [0.35, 0.8], lowA: [0.25, 0.65] },
  farThud:    { peak: [-22, -12], tail: [0.6, 2.2],   lowA: [0.55, 0.9] },
  farClank:   { peak: [-24, -13], tail: [0.6, 2.2],   midA: [0.8, 1] },
  farChime:   { peak: [-34, -22], tail: [2.5, 6.0],   midA: [0.8, 1] },
};
const inRange = (v, [lo, hi]) => v >= lo && v <= hi;

const results = [];
await withPage({ gpu: 'igpu', width: 800, height: 600, query: 'tools/menu/audiolab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.audioLab && window.audioLab.ready, null, { timeout: 60000 });
  const names = await page.evaluate(() => window.audioLab.names);
  console.log('sound        peak dB  SEL(A) dB  bright(A) Hz  lasts s  | heard:  low  mid high |');
  for (const n of names) {
    const { stats: s, wav } = await page.evaluate((n) => window.audioLab.sound(n, { seed: 1 }), n); writeFileSync(resolve(OUT, n + '.wav'), Buffer.from(wav, 'base64'));
    const e = EXPECT[n], bad = [];
    if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`); if (Math.abs(s.dc) > 0.01) bad.push(`DC ${s.dc.toFixed(3)}`);
    if (e) {
      if (!inRange(s.peakDb, e.peak)) bad.push(`peak ${s.peakDb.toFixed(1)} not in ${e.peak}`);
      if (!inRange(s.tailS, e.tail)) bad.push(`tail ${s.tailS.toFixed(2)} not in ${e.tail}`);
      for (const b of ['low', 'mid', 'high']) if (e[b + 'A'] && !inRange(s.bandsA[b], e[b + 'A'])) bad.push(`${b} (as heard) ${(s.bandsA[b] * 100).toFixed(0)}% not in ${e[b + 'A'].map((x) => x * 100)}%`);
    } else bad.push('no expectation written for this sound');
    const tag = note(bad.length === 0, `${n}: ${bad.join('; ')}`);
    console.log(`${n.padEnd(11)} ${pad(s.peakDb, 7)}  ${pad(s.selDb, 9)}  ${pad(s.centroidAHz, 12, 0)}  ${pad(s.tailS, 7, 2)}  |        ${pad(s.bandsA.low * 100, 3, 0)}  ${pad(s.bandsA.mid * 100, 3, 0)}  ${pad(s.bandsA.high * 100, 3, 0)} | ${tag} ${bad.join('; ')}`);
    results.push({ name: n, ...s });
  }
  // the same sound with different seeds must differ a little (no machine-gun) but never wander much in level
  for (const n of ['hover', 'select', 'toggleOn', 'denied', 'letterTick', 'torchClick', 'cloth', 'farThud', 'farClank']) {
    const runs = []; for (const seed of [1, 2, 3, 4]) runs.push(await page.evaluate(({ n, seed }) => window.audioLab.sound(n, { seed }), { n, seed }));
    const peaks = runs.map((r) => r.stats.peakDb), sels = runs.map((r) => r.stats.selDb), wavs = new Set(runs.map((r) => r.wav));
    const spread = Math.max(...peaks) - Math.min(...peaks), selSpread = Math.max(...sels) - Math.min(...sels), tag = note(wavs.size === 4 && selSpread < 3 && spread < 5, `${n}: variation (distinct ${wavs.size}/4, peak spread ${spread.toFixed(1)} dB, loudness spread ${selSpread.toFixed(1)} dB)`);
    console.log(`variation   ${n.padEnd(10)} distinct renders ${wavs.size}/4, peak spread ${spread.toFixed(1)} dB, loudness spread ${selSpread.toFixed(1)} dB  ${tag}`);
  }
  // noise loops wrap without a click
  const seams = await page.evaluate(() => window.audioLab.seams());
  for (const [k, v] of Object.entries(seams)) { const tag = note(v.seam <= v.p999 * 1.5, `noise loop seam ${k}`); console.log(`loop seam   ${k.padEnd(6)} jump ${v.seam.toFixed(4)} vs biggest normal step ${v.p999.toFixed(4)}  ${tag}`); }

  // the street bed, layer by layer: render with only that layer up, take the room tone away (powers of unrelated noises add)
  const bedAt = (levels, lamp = false) => page.evaluate(({ levels, lamp }) => window.audioLab.bed(10, levels, lamp), { levels, lamp });
  const P = (s) => Math.pow(10, s.rmsDb / 10), room = (await bedAt({ presence: 1, wind: 0, hum: 0, rumble: 0 })).stats;
  const layer = async (label, levels, target, lamp = false) => { const s = (await bedAt({ presence: 1, wind: 0, hum: 0, rumble: 0, ...levels }, lamp)).stats, db = 10 * Math.log10(Math.max(1e-12, P(s) - P(room))), tag = note(db >= target[0] && db <= target[1], `bed layer ${label}: ${db.toFixed(1)} dB not in ${target}`); console.log(`bed layer   ${label.padEnd(24)} ${pad(db, 6)} dB  (aim ${target[0]} to ${target[1]})  ${tag}`); };
  console.log(`bed layer   room tone + air             ${pad(room.rmsDb, 6)} dB  (aim -40 to -32)  ${note(room.rmsDb >= -40 && room.rmsDb <= -32, 'bed room tone')}`);
  await layer('wind (level 1)', { wind: 1 }, [-34, -26]); await layer('wind (gust, level 1.5)', { wind: 1.5 }, [-31, -23]);
  await layer('mains hum (level 0.55)', { hum: 0.55 }, [-44, -34]); await layer('camera rumble (level 0.8)', { rumble: 0.8 }, [-34, -26]);

  // the whole street, then the whole opening
  const long = [['street at rest (10 s)', 'bed', () => window.audioLab.bed(10, { presence: 1, wind: 1, hum: 0.55, rumble: 0 }, false), { rms: [-34, -24], peak: [-24, -8] }],
                ['opening, full (24 s, 4 lamps)', 'opening_full', () => window.audioLab.intro({ calm: false, lamps: 4 }), { rms: [-38, -22], peak: [-14, -2] }],
                ['opening, calm (11.5 s)', 'opening_calm', () => window.audioLab.intro({ calm: true, lamps: 4 }), { rms: [-38, -22], peak: [-14, -2] }]];
  for (const [label, file, run, want] of long) {
    const r = await page.evaluate(({ file }) => (file === 'bed' ? window.audioLab.bed(10, { presence: 1, wind: 1, hum: 0.55, rumble: 0 }, false) : window.audioLab.intro({ calm: file === 'opening_calm', lamps: 4 })), { file });
    const buf = Buffer.from(r.wav, 'base64'); writeFileSync(resolve(OUT, file + '.wav'), buf); const s = r.stats, bad = [];
    if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`); if (Math.abs(s.dc) > 0.01) bad.push(`DC ${s.dc.toFixed(3)}`);
    if (!inRange(s.peakDb, want.peak)) bad.push(`peak ${s.peakDb.toFixed(1)} not in ${want.peak}`); if (!inRange(s.rmsDb, want.rms)) bad.push(`loudness ${s.rmsDb.toFixed(1)} not in ${want.rms}`);
    // loudness second by second (16-bit stereo, 44-byte header)
    const sr = s.sampleRate, n = (buf.length - 44) / 4, secs = []; for (let k = 0; k < Math.floor(n / sr); k++) { let e = 0; for (let i = k * sr; i < (k + 1) * sr; i++) { const l = buf.readInt16LE(44 + i * 4) / 32768, rr = buf.readInt16LE(46 + i * 4) / 32768; e += (l * l + rr * rr) / 2; } secs.push(10 * Math.log10(e / sr + 1e-12)); }
    console.log(`${label}: peak ${s.peakDb.toFixed(1)} dB, loudness ${s.rmsDb.toFixed(1)} dB (${s.rmsDbA.toFixed(1)} A), ${note(bad.length === 0, `${label}: ${bad.join('; ')}`)} ${bad.join('; ')}\n   per second (dB): ${secs.map((x) => x.toFixed(0)).join(' ')}`);
    if (file !== 'bed') { const quiet = secs.map((x, i) => [x, i]).filter(([x, i]) => i >= 2 && i < secs.length - 3 && x < -60); note(quiet.length === 0, `${label}: dead air at seconds ${quiet.map((q) => q[1])}`); if (quiet.length) console.log('   dead air at seconds', quiet.map((q) => q[1]).join(', ')); }
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
  if (messages.length) fails.push('console messages: ' + messages.length);
});
writeFileSync(resolve(OUT, 'measurements.json'), JSON.stringify(results, null, 1));
console.log(`\nWAV files and measurements.json in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall audio checks passed');
