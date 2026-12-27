/**
 * The menu loop and the explore bed in a real browser, through the live classes (src/audio/Music.ts: Music and MenuMusic on a real AudioEngine):
 * the menu piano fades in and plays; then, with nothing about, the explore bed comes in after its few calm seconds and plays; when she comes it gets
 * out of the way and the tension layer rises. Checks that each <audio> element loads, moves forward and reaches the gain the plan asks for.
 *   PERF_PORT=5242 PERF_NO_HMR=1 node tools/audio/music-play-check.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'FAIL'; };
await withPage({ gpu: 'igpu', width: 640, height: 480, query: 'tools/audio/bodylab.html?world=x', extraArgs: ['--autoplay-policy=no-user-gesture-required'] }, async (page, messages) => {
  await page.waitForFunction(() => window.bodyLab && window.bodyLab.ready, null, { timeout: 60000 });
  const r = await page.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts'), { Music, MenuMusic } = await import('/src/audio/Music.ts');
    const engine = new AudioEngine({ master: 90, ui: 85, ambience: 80, music: 70 }); await engine.resume();
    const wait = (ms) => new Promise((res) => setTimeout(res, ms)), out = {};
    const el = (m) => { const v = m.el ?? null; return v ? { ready: v.readyState, error: v.error?.code ?? null, paused: v.paused, time: +v.currentTime.toFixed(2) } : null; };
    const menu = new MenuMusic(engine); menu.start(); await wait(5000);
    out.menu = { ...el(menu), gain: +menu.gain.gain.value.toFixed(2), ctx: engine.ctx.state };
    menu.stop(1); await wait(1800); out.menuAfterStop = { ...el(menu), gain: +menu.gain.gain.value.toFixed(3) };
    const music = new Music(engine); let t = 0;
    const run = async (sec, input) => { for (const end = t + sec; t < end; t += 0.1) { music.frame(0.1, input); await wait(100); } };
    await run(14, { fear: 0, state: 'dormant', safe: false });
    const voices = () => Object.fromEntries([...music.voices.entries()].map(([id, v]) => [id, { ready: v.el.readyState, error: v.el.error?.code ?? null, paused: v.el.paused, time: +v.el.currentTime.toFixed(2), gain: +v.gain.gain.value.toFixed(2) }]));
    out.explore = { mix: { explore: +music.plan.mix.explore.toFixed(2), track: music.plan.mix.exploreTrack }, voices: voices() };
    await run(6, { fear: 0.7, state: 'stalk', safe: false });
    out.stalk = { mix: { explore: +music.plan.mix.explore.toFixed(2), tension: +music.plan.mix.tension.toFixed(2) }, voices: voices() };
    music.dispose(); menu.dispose(); engine.dispose(); return out;
  });
  console.log(JSON.stringify(r, null, 1));
  const m = r.menu; console.log(`menu loop plays: ${check(m.ready >= 2 && !m.paused && m.time > 2 && m.gain > 0.4, 'the menu loop did not play')}`);
  console.log(`menu loop fades out on New Game: ${check(r.menuAfterStop.gain < 0.05, 'the menu loop did not fade out')}`);
  const bed = Object.entries(r.explore.voices).find(([id]) => id.startsWith('explore_'));
  console.log(`explore bed comes in and plays: ${check(!!bed && bed[1].ready >= 2 && !bed[1].paused && bed[1].time > 4 && r.explore.mix.explore > 0.4, 'the explore bed did not play')}`);
  console.log(`she comes: the bed gets out of the way, tension rises: ${check(r.stalk.mix.explore < 0.05 && r.stalk.mix.tension > 0.4 && (r.stalk.voices.tension_insistent?.time ?? 0) > 1, 'the bed did not give way to the tension layer')}`);
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
if (fails.length) { console.log(`\n${fails.length} check(s) failed:\n  ` + fails.join('\n  ')); process.exit(1); } else console.log('\nall music play checks passed');
