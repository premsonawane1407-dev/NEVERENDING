/**
 * The quiet at the start of a run in a real browser (src/story/Exploration.ts, ScareDirector QUIET_KINDS): starts a new game with the hunt on,
 * lets a few minutes of game time pass in the street, and checks that she never hunted, that the subtle street events still came (the
 * telephone in a house among them), and that none of her close appearances (peek, tree, doorway) did. `?scares=phone,lamp,door,behind` with
 * quick pacing, so it takes minutes, not a quarter of an hour.
 *   node tools/story/quiet-check.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=1&scares=phone,lamp,door,behind,peek&env=night', extraArgs: ['--autoplay-policy=no-user-gesture-required'] }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story && window.__lab.app.hunt, null, { timeout: 900000 });
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    await app.menu?.audioEngine?.resume?.();
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 30; play.update(1 / 30); lab.update(1 / 30, app.time); for (const f of app.onFrame) f(1 / 30); } };
    const states = new Set(); let walked = 0; const p = play.player;
    for (let s = 0; s < 240; s++) { step(30); states.add(app.hunt.hunt.state); if (s % 20 === 0) { p.teleport(p.x + Math.sin(s) * 6, p.z + Math.cos(s) * 6, p.yaw, 0); walked++; } await new Promise((r) => setTimeout(r, 2)); }
    const d = app.hunt.scares.director; return { states: [...states], met: app.hunt.hunt.met, log: d.log.map((l) => `${l.t.toFixed(0)} ${l.kind ?? ''} ${l.note}`), quietLeft: app.story.quietLeft, phone: app.hunt.scares.scares.phone?.log ?? [] };
  });
  console.log('director:', r.log.join(' | ')); console.log('phone:', r.phone.join(' | '));
  check(r.states.length === 1 && r.states[0] === 'dormant' && !r.met, `she never hunted in the quiet (states ${r.states.join(', ')})`);
  check(r.log.some((l) => / (lamp|door|behind|phone) started/.test(l)), 'subtle events came');
  check(r.phone.length > 0, 'a telephone rang in a house');
  check(!r.log.some((l) => / peek started/.test(l)), 'she did not appear close in the street');
  check(r.quietLeft > 0, `still in the quiet (${r.quietLeft.toFixed(0)} s left)`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
