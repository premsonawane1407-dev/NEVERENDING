/**
 * Deterministic capture set for the Camera Lab review (one browser session, fixed pose/time/seed):
 *   01-06 the six mandated comparisons · intensity ladders 0/25/50/75/100 for both presets · fog presets ·
 *   Bodycam extras (mask, letterbox, timestamp) · stand-in creature at distance.
 * Writes captures/*.png + captures/STATS.md/json (mean luma, saturation, percentiles, crushed/clipped %, measured per frame).
 *   node tools/perf/captures.mjs [--gpu dgpu|igpu] [--pose 1]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const gpu = opt('--gpu', 'dgpu'); const pose = +opt('--pose', 1);
const dir = resolve(root, 'captures'); mkdirSync(dir, { recursive: true });

const set = [
  ['01_raw', 'RAW: scene straight to screen (Three ACES), no post', { mode: 'raw' }],
  ['02_final', 'FINAL: Documentary @60% (default look)', { cam: 'documentary', intensity: 60 }],
  ['03_fx_off', 'FX OFF: exposure+tone-map+grade only, no lens artefacts', { cam: 'documentary', intensity: 0 }],
  ['04_fx_on', 'FX ON: Documentary @100%', { cam: 'documentary', intensity: 100 }],
  ['05_low', 'LOW preset (70% res, no shadows, 512 textures, low fog) + final look', { preset: 'low', cam: 'documentary', intensity: 60 }],
  ['06_high', 'HIGH preset + final look', { preset: 'high', cam: 'documentary', intensity: 60 }],
];
for (const [name, k] of [['doc', 'documentary'], ['body', 'bodycam']]) for (const i of [0, 25, 50, 75, 100]) set.push([`ladder_${name}_${String(i).padStart(3, '0')}`, `${k} @${i}%`, { preset: 'high', cam: k, intensity: i }]);
for (const f of ['light', 'medium', 'heavy']) set.push([`fog_${f}`, `fog ${f}`, { preset: 'high', fog: f }]);
set.push(['bodycam_mask', 'Bodycam @100% + circular mask', { cam: 'bodycam', intensity: 100, mask: true }], ['bodycam_letterbox', 'Bodycam @100% + letterbox', { cam: 'bodycam', intensity: 100, letterbox: true }], ['bodycam_both', 'Bodycam @100% + mask + letterbox', { cam: 'bodycam', intensity: 100, mask: true, letterbox: true }], ['timestamp_overlay', 'Documentary + timestamp/REC overlay', { timestamp: true }]);
for (const d of [20, 40, 80, 120]) set.push([`creature_${d}m`, `stand-in creature at ${d} m`, { pose: 0, creature: d }]);
for (const fx of ['distortion', 'chromaticAberration', 'vignette', 'grain', 'dust', 'autoExposure']) set.push([`only_no_${fx}`, `Documentary @100% with ${fx} OFF`, { cam: 'documentary', intensity: 100, fx: { [fx]: false } }]);

const rows = [];
await withPage({ gpu, query: '?nogui&nohud&fresh', width: 1920, height: 1080 }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  console.log('GPU:', await page.evaluate(() => window.__lab.gpu));
  for (const [name, desc, st] of set) {
    const state = { pose, preset: 'high', ...st };
    const stats = await page.evaluate((s) => window.__lab.setState(s), state);
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(dir, `${name}.png`) });
    rows.push({ name, desc, state, stats });
    console.log(`${name.padEnd(28)} luma ${stats.meanLuma.toFixed(3)} sat ${stats.meanSat.toFixed(3)} p95 ${stats.p95.toFixed(3)} crushed ${stats.crushedPct.toFixed(1)}%`);
  }
  if (messages.length) console.log('console:\n  ' + messages.slice(0, 10).join('\n  ')); else console.log('console: clean');
});
writeFileSync(resolve(dir, 'stats.json'), JSON.stringify({ when: new Date().toISOString(), gpu, pose, rows }, null, 2));
const f = (n, d = 3) => n.toFixed(d);
writeFileSync(resolve(dir, 'STATS.md'), `# Camera Lab capture statistics\n\nPose ${pose}, frozen time, snapped exposure, ${gpu}. Luma = Rec.709 weights on sRGB-coded values; saturation = HSV S; crushed = luma < 8 %; clipped = luma > 95 %.\n\n| image | description | mean luma | mean sat | p5 | p50 | p95 | crushed % | clipped % |\n|---|---|---|---|---|---|---|---|---|\n` + rows.map((r) => `| ${r.name} | ${r.desc} | ${f(r.stats.meanLuma)} | ${f(r.stats.meanSat)} | ${f(r.stats.p5)} | ${f(r.stats.p50)} | ${f(r.stats.p95)} | ${f(r.stats.crushedPct, 1)} | ${f(r.stats.clippedPct, 1)} |`).join('\n') + '\n');
console.log(`wrote ${rows.length} images + captures/STATS.md`);
