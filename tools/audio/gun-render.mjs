/**
 * Render the revolver's sound scenes (src/audio/gun/gunOffline.ts) in a real browser, save each as a WAV and check them: no clipping; the shot is
 * the loudest thing by far; after it the world is muffled and quieter and comes back (indoors over about 8 s, outdoors about 4), her steps with it;
 * the dry clicks, the hammer and the cylinder's sounds are heard and stay quiet.
 *   PERF_PORT=5239 PERF_NO_HMR=1 node tools/audio/gun-render.mjs [--out captures/audio/gun]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/gun'); mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const res = {};
  for (const n of await page.evaluate(() => window.bodyLab.guns)) {
    const r = await page.evaluate((n) => window.bodyLab.gun(n), n); writeFileSync(resolve(OUT, `${n}.wav`), Buffer.from(r.wav, 'base64')); res[n] = r;
    const s = r.stats, bad = []; if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`);
    console.log(`${n.padEnd(24)} peak ${s.peakDb.toFixed(1).padStart(6)} dB  loudness ${s.rmsDb.toFixed(1).padStart(6)} dB  ${check(!bad.length, `${n}: ${bad.join('; ')}`)} ${bad.join('; ')}\n   ${JSON.stringify(r.log)}\n   per second, mean/loudest 50 ms (dB): ${r.seconds.map(([m, p]) => `${m.toFixed(0)}/${p.toFixed(0)}`).join(' ')}`);
  }
  const S = (n, i) => res[n].seconds[i];
  for (const [n, back, quieter] of [['shot_in_a_room_bed_only', 11, 2], ['shot_on_the_street_bed_only', 8, -2]]) {   // (outdoors the street's long echo of the shot fills the first seconds: only no louder than the bed is asked)
    const before = S(n, 0)[0], shot = S(n, 1)[1], muffled = S(n, 3)[0], later = S(n, back)[0];
    console.log(`${n}: bed ${before.toFixed(1)}, shot ${shot.toFixed(1)}, two seconds after ${muffled.toFixed(1)}, at ${back} s ${later.toFixed(1)} dB  ${check(shot - before > 18, `${n}: the shot does not stand far out of the bed`)} ${check(muffled < before - quieter, `${n}: the world is not muffled after the shot`)} ${check(Math.abs(later - before) < 1.5, `${n}: the hearing does not come back`)}`);
  }
  { const g = res.two_shots_then_empty.log.gun; console.log(`empty: ${JSON.stringify(g)}  ${check(g.shots === 2 && g.clicks === 2, 'the clicks are not heard')}`); }
  { const g = res.check_then_reload.log.gun, pk = Math.max(...res.check_then_reload.seconds.map((x) => x[1])); console.log(`reload: ${JSON.stringify(g)} loudest ${pk.toFixed(1)} dB  ${check(g.mech >= 5 && g.casings >= 3 && pk < -6, 'the reload is not heard, or is too loud')}`); }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall gun sound checks passed');
