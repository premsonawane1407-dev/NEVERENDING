/**
 * Render the rain's sound scenes (src/audio/town/rainOffline.ts) in a real browser, save each as a WAV and check them, since nobody can listen to a
 * test run: no clipping; the rain grows as it builds; your steps still stand out of a drizzle and are just heard in a downpour (heavy rain is 50 to
 * 60 dB at the ear, footsteps 40 to 50 dB a metre off); indoors the street's rain is muffled and the roof is heard; the pane grows as you near the
 * window; a downspout stands out of the rain beside a house.
 *   PERF_PORT=5242 PERF_NO_HMR=1 node tools/audio/rain-render.mjs [--out captures/audio/rain]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/rain'); mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const res = {};
  for (const n of await page.evaluate(() => window.bodyLab.rains)) {
    const r = await page.evaluate((n) => window.bodyLab.rain(n), n); writeFileSync(resolve(OUT, `${n}.wav`), Buffer.from(r.wav, 'base64')); res[n] = r;
    const s = r.stats, bad = []; if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`);
    console.log(`${n.padEnd(32)} peak ${s.peakDb.toFixed(1).padStart(6)} dB  loudness ${s.rmsDb.toFixed(1).padStart(6)} dB  ${check(!bad.length, `${n}: ${bad.join('; ')}`)} ${bad.join('; ')}\n   per second, mean/loudest 50 ms (dB): ${r.seconds.map(([m, p]) => `${m.toFixed(0)}/${p.toFixed(0)}`).join(' ')}\n   ${r.log.join('\n   ')}`);
  }
  for (const n of ['the_rain_builds', 'drizzle_indoors', 'downpour_indoors_by_a_window']) { const r = await page.evaluate((n) => window.bodyLab.rain(n, 0), n); res[n + '_alone'] = r; writeFileSync(resolve(OUT, `${n}_alone.wav`), Buffer.from(r.wav, 'base64')); console.log(`${(n + ' (rain alone)').padEnd(32)} per second: ${r.seconds.map(([m, p]) => `${m.toFixed(0)}/${p.toFixed(0)}`).join(' ')}`); }
  const S = (n, i) => res[n].seconds[i], mean = (n, a, b) => 10 * Math.log10(res[n].seconds.slice(a, b).reduce((s, x) => s + 10 ** (x[0] / 10), 0) / (b - a));
  { const A = (n, a, b) => 10 * Math.log10(res[n].seconds.slice(a, b).reduce((s, x) => s + 10 ** (x[0] / 10), 0) / (b - a)), lo = A('the_rain_builds_alone', 2, 5), hi = A('the_rain_builds_alone', 40, 46), wind = mean('the_rain_builds', 1, 4);
    // light rain is about 40 dB at the ear, heavy 50 to 60: 10 to 18 dB between them; a drizzle about as loud as the quiet street's wind
    console.log(`the rain builds (rain alone): ${lo.toFixed(1)} dB to ${hi.toFixed(1)} dB, with the street ${wind.toFixed(1)} dB  ${check(hi > lo + 10 && hi < lo + 18 && Math.abs(lo - (wind - 3)) < 4, 'the rain does not grow by 10 to 18 dB, or a drizzle is not about as loud as the street')}`); }
  { const d = mean('drizzle_walking_in_the_street', 3, 14), dp = Math.max(...res.drizzle_walking_in_the_street.seconds.slice(3, 14).map((x) => x[1])); console.log(`a drizzle: steps ${dp.toFixed(1)} dB over the street ${d.toFixed(1)} dB  ${check(dp > d + 6, 'steps do not stand out of a drizzle')}`); }
  { const d = mean('downpour_walking_in_the_street', 3, 14), dp = Math.max(...res.downpour_walking_in_the_street.seconds.slice(3, 14).map((x) => x[1])); console.log(`a downpour: steps ${dp.toFixed(1)} dB over the street ${d.toFixed(1)} dB  ${check(dp > d + 1.5 && dp < d + 10, 'steps are not just heard in a downpour')}`); }
  { const out = mean('downpour_going_indoors', 2, 6), inn = mean('downpour_going_indoors', 12, 17); console.log(`a downpour outdoors ${out.toFixed(1)} dB, indoors ${inn.toFixed(1)} dB  ${check(out - inn > 4 && out - inn < 20, 'indoors is not quieter than the street by 4 to 20 dB')}`); }
  { const di = mean('drizzle_indoors', 2, 14), hi = mean('downpour_indoors_by_a_window', 1, 4); console.log(`indoors: a drizzle ${di.toFixed(1)} dB, a downpour ${hi.toFixed(1)} dB  ${check(hi > di + 6, 'heavy rain on the roof is not louder than a drizzle')}`); }
  { const far = mean('downpour_indoors_by_a_window', 0, 3), near = mean('downpour_indoors_by_a_window', 10, 17); console.log(`at the window: ${far.toFixed(1)} dB far, ${near.toFixed(1)} dB near  ${check(near > far + 1.5, 'the pane does not grow as you near it')}`); }
  { const sp = mean('by_a_downspout', 2, 14), st = mean('the_rain_builds', 22, 26); console.log(`by a downspout ${sp.toFixed(1)} dB against the rain alone ${st.toFixed(1)} dB  ${check(sp > st + 1.5, 'the downspout is not heard over the rain')}`); }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall rain sound checks passed');
