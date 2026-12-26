/**
 * Render your body's sound scenes (src/audio/body/bodyOffline.ts) in a real browser, save each as a WAV (with the street's bed under it, and the body alone),
 * and check the numbers, since nobody can listen to a test run: no clipping or NaN; footsteps stand out of the wind; the breath after a sprint is heard
 * and calms down; hiding is quiet and stops while she is near; a fright makes a gap then a gasp.
 *   PERF_PORT=5233 PERF_NO_HMR=1 node tools/audio/body-render.mjs [--out captures/audio/body]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/body'); mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const names = await page.evaluate(() => window.bodyLab.names), res = {};
  for (const n of names) {
    for (const bed of [1, 0]) {
      const r = await page.evaluate(({ n, bed }) => window.bodyLab.render(n, bed), { n, bed });
      writeFileSync(resolve(OUT, `${n}${bed ? '' : '_alone'}.wav`), Buffer.from(r.wav, 'base64'));
      if (bed) res[n] = r; else res[n + '_alone'] = r;
      const s = r.stats, bad = []; if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`);
      console.log(`${(n + (bed ? '' : ' (alone)')).padEnd(30)} peak ${s.peakDb.toFixed(1).padStart(6)} dB  loudness ${s.rmsDb.toFixed(1).padStart(6)} dB  ${check(!bad.length, `${n}: ${bad.join('; ')}`)} ${bad.join('; ')}`);
      console.log(`   per second, mean/loudest 50 ms (dB): ${r.seconds.map(([m, p]) => `${m.toFixed(0)}/${p.toFixed(0)}`).join(' ')}`);
    }
  }
  const sec = (n, i) => res[n].seconds[i], alone = (n, i) => res[n + '_alone'].seconds[i];
  // footsteps stand out of the wind: the loudest 50 ms of a walking second, body alone, is above the bed's mean
  const street = res['hide_she_passes'] && null; for (const n of ['walk_asphalt', 'walk_concrete', 'walk_grass', 'walk_dirt', 'run_asphalt']) { const st = alone(n, 4)[1], bedMean = 10 * Math.log10(Math.max(1e-12, 10 ** (res[n].seconds[4][0] / 10) - 10 ** (alone(n, 4)[0] / 10))); console.log(`${n}: steps ${st.toFixed(1)} dB against the street ${bedMean.toFixed(1)} dB  ${check(st > bedMean + 5 && st < bedMean + 22, `${n}: steps not well placed against the street`)}`); }
  { const w = alone('walk_wood_indoors', 4)[1], s = alone('sneak_wood_indoors', 4)[1]; console.log(`creeping is quieter than walking: ${s.toFixed(1)} vs ${w.toFixed(1)} dB  ${check(s < w - 8, 'creeping is not much quieter than walking')}`); }
  { const c = alone('walk_carpet_bedroom', 4)[1], w = alone('walk_wood_indoors', 4)[1]; console.log(`carpet is quieter than boards: ${c.toFixed(1)} vs ${w.toFixed(1)} dB  ${check(c < w - 2 && c > w - 12, 'carpet is not a little quieter than boards')}`); }
  { const g = Math.max(alone('walk_carpet_onto_glass', 5)[1], alone('walk_carpet_onto_glass', 6)[1]), c = Math.max(alone('walk_carpet_onto_glass', 1)[1], alone('walk_carpet_onto_glass', 2)[1]); console.log(`broken glass crunches over the carpet: ${g.toFixed(1)} vs ${c.toFixed(1)} dB  ${check(g > c + 1, 'the glass is not heard over the carpet')}`); }
  { const m = alone('walk_over_drain_grate', 4)[1], a = alone('walk_asphalt', 4)[1]; console.log(`the grate rings over the road: ${m.toFixed(1)} vs ${a.toFixed(1)} dB  ${check(m > a - 1 && m < a + 8, 'the grate is not placed against the road')}`); }
  { const during = alone('sprint_then_rest', 14)[0], late = alone('sprint_then_rest', 37)[0]; console.log(`breath after a sprint ${during.toFixed(1)} dB, 25 s later ${late.toFixed(1)} dB  ${check(during > late + 6 && during > -48, 'the breath after a sprint does not stand out or does not calm')}`); }
  { const near = Math.max(...[8, 9, 10].map((i) => alone('hide_she_passes', i)[0])), after = Math.max(...[13, 14, 15].map((i) => alone('hide_she_passes', i)[0])); console.log(`hidden: while she is near ${near.toFixed(1)} dB, after she goes ${after.toFixed(1)} dB  ${check(after > near + 4, 'holding the breath while she is near is not heard')}`); }
  { const gap = alone('fright', 3)[0], after = Math.max(alone('fright', 5)[0], alone('fright', 6)[0]); console.log(`fright: the second after ${gap.toFixed(1)} dB, then ${after.toFixed(1)} dB  ${check(after > gap + 3, 'the fright has no held breath then gasp')}`); }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall body sound checks passed');
