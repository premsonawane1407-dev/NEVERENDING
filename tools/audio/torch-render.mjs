/**
 * Render the torch's sound scenes (src/audio/body/torchOffline.ts) in a real browser, save each as a WAV and check them: no clipping; the switch is
 * heard over the street but stays small; a flicker ticks; a dead torch is slapped or clicked and comes back.
 *   PERF_PORT=5241 PERF_NO_HMR=1 node tools/audio/torch-render.mjs [--out captures/audio/torch]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/torch'); mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const res = {};
  for (const n of await page.evaluate(() => window.bodyLab.torches)) {
    const r = await page.evaluate((n) => window.bodyLab.torch(n), n); writeFileSync(resolve(OUT, `${n}.wav`), Buffer.from(r.wav, 'base64')); res[n] = r;
    const s = r.stats, bad = []; if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`);
    console.log(`${n.padEnd(28)} peak ${s.peakDb.toFixed(1).padStart(6)} dB  loudness ${s.rmsDb.toFixed(1).padStart(6)} dB  ${check(!bad.length, `${n}: ${bad.join('; ')}`)} ${bad.join('; ')}\n   ${JSON.stringify(r.log)}\n   per second, mean/loudest 50 ms (dB): ${r.seconds.map(([m, p]) => `${m.toFixed(0)}/${p.toFixed(0)}`).join(' ')}`);
  }
  { const S = res.torch_on_then_off.seconds, bed = S[0][1], click = S[1][1]; console.log(`switch: bed's loudest 50 ms ${bed.toFixed(1)}, the click's second ${click.toFixed(1)} dB  ${check(click > bed + 1.5 && click < bed + 20, 'the switch is lost in the street, or too loud')}`); }
  { const g = res.torch_flickers_on_a_jolt.log; console.log(`flicker: ${JSON.stringify(g)}  ${check(g.torch.ticks >= 2 && g.last === 1, 'the flicker has no ticks or does not end lit')}`); }
  { const g = res.torch_dies_and_is_slapped.log; console.log(`dies, slapped: ${JSON.stringify(g)}  ${check(g.torch.taps >= 1 && g.darkest === 0 && g.last === 1, 'not slapped back to life')}`); }
  { const g = res.torch_dies_and_is_clicked.log; console.log(`dies, clicked: ${JSON.stringify(g)}  ${check(g.torch.clicks >= 2 && g.last === 1 && g.torch.taps === 0, 'not clicked back to life')}`); }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall torch sound checks passed');
