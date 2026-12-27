/**
 * The score in a real browser (src/audio/Music.ts, rules in docs/EXPANSION/RE_REFERENCES.md): starts the hunt with her close (`?hunt=now`), clicks
 * so the page may make sound, steps the game and prints, every few seconds, her state and closeness and the level of each music layer, then
 * whether each track's <audio> element loaded and is playing. Nothing is listened to: it checks the plan reaches the speakers.
 *   node tools/perf/music-check.mjs [seconds]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from './browser.mjs';
const seconds = Number(process.argv[2] ?? 90);
await withPage({ width: 960, height: 540, query: '?world=city&play&hunt=now&nogui&nohud&preset=low', extraArgs: ['--autoplay-policy=no-user-gesture-required'] }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(480, 270);
  const rows = await page.evaluate(async (seconds) => {
    const app = window.__lab.app, lab = app.lab, play = app.play, h = app.hunt; app.paused = true; play.input.locked = true; play.setPaused(false);
    window.dispatchEvent(new PointerEvent('pointerdown'));
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const out = [];
    for (let t = 0; t < seconds; t += 3) {
      step(180); await new Promise((r) => setTimeout(r, 120));
      const m = h.music?.plan.mix; out.push({ t: t + 3, state: h.hunt.state, fear: +h.hunt.fear.toFixed(2), ...(m ? Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => +x.toFixed(2)) : +(+v).toFixed(2)])) : { music: 'none' }) });
    }
    const voices = h.music ? [...h.music.voices.entries()].map(([id, v]) => ({ id, ready: v.el.readyState, error: v.el.error?.code ?? null, paused: v.el.paused, time: +v.el.currentTime.toFixed(1), gain: +v.gain.gain.value.toFixed(2) })) : [];
    return { out, voices, ctx: h.music ? app.menu?.audioEngine?.ctx.state ?? 'own' : 'none' };
  }, seconds);
  for (const r of rows.out) console.log(JSON.stringify(r));
  console.log('voices', JSON.stringify(rows.voices, null, 1));
});
