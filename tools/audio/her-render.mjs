/**
 * Render her sound scenes (src/audio/her/herOffline.ts) in a real browser, save each as a WAV and check them: no clipping; each state's sounds
 * play; she stands out of the street's bed; the stings rise well over the bed without clipping, and the second and third come down; hidden in a
 * cupboard the street falls away as she comes near and comes back when she goes; the thrown things and the blocked door are heard.
 *   PERF_PORT=5238 PERF_NO_HMR=1 node tools/audio/her-render.mjs [--out captures/audio/her]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), OUT = resolve(root, a.includes('--out') ? a[a.indexOf('--out') + 1] : 'captures/audio/her'); mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x' }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const res = {};
  for (const n of await page.evaluate(() => window.bodyLab.hers)) {
    const r = await page.evaluate((n) => window.bodyLab.her(n), n); writeFileSync(resolve(OUT, `${n}.wav`), Buffer.from(r.wav, 'base64')); res[n] = r;
    const s = r.stats, bad = []; if (s.hasNaN) bad.push('NaN'); if (s.clipped > 0) bad.push(`clipped ${s.clipped}`);
    console.log(`${n.padEnd(28)} peak ${s.peakDb.toFixed(1).padStart(6)} dB  loudness ${s.rmsDb.toFixed(1).padStart(6)} dB  ${check(!bad.length, `${n}: ${bad.join('; ')}`)} ${bad.join('; ')}\n   ${JSON.stringify(r.log)}\n   per second, mean/loudest 50 ms (dB): ${r.seconds.map(([m, p]) => `${m.toFixed(0)}/${p.toFixed(0)}`).join(' ')}`);
  }
  const S = (n, i) => res[n].seconds[i], peak = (n, a, b) => Math.max(...res[n].seconds.slice(a, b).map((x) => x[1])), L = (n) => res[n].log;
  { const said = L('she_searches_a_house').said; console.log(`searching a house: ${JSON.stringify(said)}  ${check(said.her_sniff > 0 && said.her_breath > 2, 'she does not sniff and breathe as she searches')}`); }
  { const said = L('the_charge').said; console.log(`the charge: ${JSON.stringify(said)}  ${check(said.her_growl > 0 && said.her_pant > 5, 'no growl or panting in the charge')}`); }
  { const st = L('three_stings').stings; console.log(`stings: ${JSON.stringify(st)}  ${check(st.length === 3 && st[1].db < st[0].db, 'stings do not come down when close together')}`); }
  { const bed = S('three_stings', 1)[0], hit = peak('three_stings', 3, 5); console.log(`sting over the bed: ${hit.toFixed(1)} against ${bed.toFixed(1)} dB  ${check(hit - bed > 15, 'the sting does not stand out of the bed')}`); }
  { const far = S('hiding_she_comes_and_goes', 1)[0], near = Math.min(...[12, 13, 14].map((i) => S('hiding_she_comes_and_goes', i)[0])), after = S('hiding_she_comes_and_goes', 29)[0];
    console.log(`hiding: bed ${far.toFixed(1)} dB far, ${near.toFixed(1)} dB as she stands by you, ${after.toFixed(1)} dB after  ${check(L('hiding_she_comes_and_goes').her.steps > 10, 'no steps while hiding')}`); }
  { const th = L('thrown_things').things; console.log(`thrown: ${JSON.stringify(th)}  ${check(th.landed === 5 && th.thrown === 5, 'not every thrown thing was heard')}`); }
  { const b = L('a_blocked_door_gives').things; console.log(`blocked door: ${JSON.stringify(b)}  ${check(b.blocks === 5, 'not every shove was heard')}`); }
  { const w = L('out_of_a_window').things; console.log(`window: ${JSON.stringify(w)}  ${check(w.windows === 2, 'the window was not heard')}`); }
  { const n = 'weeping_then_the_silence', far = peak(n, 1, 7), near = peak(n, 15, 21), hush = Math.min(...[21, 22].map((i) => S(n, i)[0])), wl = L(n).weep;
    console.log(`weeping: ${far.toFixed(1)} dB far off, ${near.toFixed(1)} dB close, the silence ${hush.toFixed(1)} dB, ${JSON.stringify(wl)}  ${check(wl.stretches > 2 && near > S(n, 3)[0] + 6 && near - hush > 15, 'the weeping is not heard over the street or the silence is not silent')}`); }
  { const n = 'weeping_alone', pk = peak(n, 1, 12); console.log(`weeping alone at 3 m: loudest ${pk.toFixed(1)} dB  ${check(pk > -20 && pk < -3, 'the weeping alone is too quiet or too loud')}`); }
  for (const [n, from, to] of [['she_wanders_past', 6, 16], ['she_hums_far_off', 2, 9], ['struck_by_a_door', 1, 6]]) { const base = S(n, 0)[0], pk = peak(n, from, to); console.log(`${n}: loudest ${pk.toFixed(1)} over ${base.toFixed(1)} dB  ${check(pk > base + 3, `${n}: she does not stand out`)}`); }
  // her few words (src/audio/her/HerSpeech.ts)
  { const w = L('where_are_you').words; console.log(`searching: ${JSON.stringify(w)}  ${check((w.where ?? 0) === 1, 'she does not ask where you are, once')}`); }
  { const w = L('i_know_youre_here').words; console.log(`hidden: ${JSON.stringify(w)}  ${check((w.know ?? 0) === 1 && !w.where, 'she does not say she knows you are here, once')}`); }
  { const w = L('dont_be_afraid').words; console.log(`stalking: ${JSON.stringify(w)}  ${check((w.afraid ?? 0) === 1, 'she does not say "don\'t be afraid", once')}`); }
  { const w = L('weeping_please').weep, e = L('escape_ending_please').weep; console.log(`pleading: weeping ${w.pleas}, escape ${e.pleas}  ${check(w.pleas >= 1 && w.pleas <= 3 && e.pleas === 1, 'the pleading in the weeping is missing or too often')}`); }
  { const pk = peak('memory_yes', 0, 2); console.log(`the memory's word: loudest ${pk.toFixed(1)} dB  ${check(pk > -26 && pk < -3, 'the memory\'s word is too quiet or too loud')}`); }
  for (const [n, a, b] of [['where_are_you', 0, 22], ['i_know_youre_here', 0, 22], ['dont_be_afraid', 0, 16], ['weeping_please', 0, 30]]) console.log(`${n}: per second loudest ${res[n].seconds.slice(a, b).map((x) => x[1].toFixed(0)).join(' ')}`);
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
console.log(`\nWAV files in ${OUT}`);
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall her sound checks passed');
