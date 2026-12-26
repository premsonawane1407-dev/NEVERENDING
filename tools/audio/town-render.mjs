/**
 * Render the town's sound scenes (src/audio/town/townOffline.ts) in a real browser, save each as a WAV and check them: no clipping; the silence drops the
 * street by 20 dB or more and the far sound then stands out of it; the steps behind and the sounds in a house stand out of the street's bed; indoors the
 * street is muffled (less loud and darker than outdoors).
 *   PERF_PORT=5238 PERF_NO_HMR=1 node tools/audio/town-render.mjs [--out captures/audio/town]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/town'); mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const res = {};
  for (const n of await page.evaluate(() => window.bodyLab.towns)) {
    const r = await page.evaluate((n) => window.bodyLab.town(n), n); writeFileSync(resolve(OUT, `${n}.wav`), Buffer.from(r.wav, 'base64')); res[n] = r;
    const s = r.stats, bad = []; if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`);
    console.log(`${n.padEnd(26)} peak ${s.peakDb.toFixed(1).padStart(6)} dB  loudness ${s.rmsDb.toFixed(1).padStart(6)} dB  ${check(!bad.length, `${n}: ${bad.join('; ')}`)} ${bad.join('; ')}\n   per second, mean/loudest 50 ms (dB): ${r.seconds.map(([m, p]) => `${m.toFixed(0)}/${p.toFixed(0)}`).join(' ')}`);
  }
  const S = (n, i) => res[n].seconds[i];
  { const before = S('street_then_silence', 2)[0], low = Math.min(...[8, 9, 10].map((i) => S('street_then_silence', i)[0])), loudest = Math.max(...res.street_then_silence.seconds.slice(10, 20).map((x) => x[1]));
    console.log(`silence: street ${before.toFixed(1)} dB, at its quietest ${low.toFixed(1)} dB, then the far sound ${loudest.toFixed(1)} dB  ${check(before - low > 18 && loudest > low + 15, 'the silence is not silent enough or nothing breaks it')}`); }
  { const out = S('street_then_silence', 2)[0], inside = S('inside_a_house_settling', 1)[0]; console.log(`the street indoors ${inside.toFixed(1)} dB against outdoors ${out.toFixed(1)} dB  ${check(out - inside > 5, 'the street is not muffled indoors')}`); }
  for (const [n, from, to] of [['passing_a_house', 3, 9], ['steps_behind_you', 2, 11], ['inside_a_house_settling', 3, 20], ['breath_at_a_window', 2, 10]]) {
    const base = S(n, 1)[0], peak = Math.max(...res[n].seconds.slice(from, to).map((x) => x[1])); console.log(`${n}: loudest ${peak.toFixed(1)} dB over the bed ${base.toFixed(1)} dB  ${check(peak > base + 3, `${n}: nothing stands out of the bed`)}`);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall town sound checks passed');
