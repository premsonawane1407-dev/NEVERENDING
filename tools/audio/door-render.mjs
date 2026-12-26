/**
 * Render the doors' sound scenes (src/audio/doorOffline.ts) in a real browser, with the recordings and with the built stand-ins, save the recorded ones
 * as WAV and check them: no clipping; the recordings played (not the built ones); each scene within a few dB of the built version the game was
 * levelled with; a slam the loudest.
 *   PERF_PORT=5243 PERF_NO_HMR=1 node tools/audio/door-render.mjs [--out captures/audio/doors]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/doors'); mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
const loudest = (r) => Math.max(...r.seconds.map((x) => x[1]));
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const res = {};
  for (const n of await page.evaluate(() => window.bodyLab.doors)) {
    const r = await page.evaluate((n) => window.bodyLab.door(n, false), n), b = await page.evaluate((n) => window.bodyLab.door(n, true), n);
    writeFileSync(resolve(OUT, `${n}.wav`), Buffer.from(r.wav, 'base64')); res[n] = r;
    const s = r.stats, bad = []; if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`);
    const d = loudest(r) - loudest(b);
    console.log(`${n.padEnd(28)} peak ${s.peakDb.toFixed(1).padStart(6)} dB  loudest 50 ms ${loudest(r).toFixed(1)} (built ${loudest(b).toFixed(1)}, ${d >= 0 ? '+' : ''}${d.toFixed(1)})  ${check(!bad.length, `${n}: ${bad.join('; ')}`)} ${check(r.log.recorded > 0 && r.log.built === 0, `${n}: the recordings did not play`)} ${check(Math.abs(d) < 6, `${n}: ${d.toFixed(1)} dB from the built level`)} ${JSON.stringify(r.log)}`);
  }
  check(loudest(res.door_slammed) > loudest(res.door_opened_then_shut) + 4, 'a slam is not clearly the loudest');
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall door sound checks passed');
