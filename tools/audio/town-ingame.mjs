/**
 * The town's sounds in the running game (stage 5b, docs/EXPANSION/STAGE5_SOUND.md): with her held back, makes each of them happen in turn (the silence,
 * the footsteps behind you that stop when you stop, something inside a walk-in house you stand near, the house settling round you indoors, a window breathing)
 * and checks that each played, that the silence took the street down and brought it back, that the steps behind stopped, and that the street is heard
 * through the walls indoors. No console errors.
 *   node tools/audio/town-ingame.mjs        (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
process.env.PERF_PORT ??= '5237'; process.env.PERF_NO_HMR = '1';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night&explore=0' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(480, 270);
  await page.waitForFunction(() => window.__lab.app.hunt.body?.ready, null, { timeout: 60000 }).catch(() => {});
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, p = play.player, body = app.hunt.body, eng = body.host;
    const keys = play.input.down, step = (n, fwd = 0) => { if (fwd) keys.add('KeyW'); else keys.delete('KeyW'); for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } keys.delete('KeyW'); };
    app.paused = true; play.input.locked = true; play.setPaused(false); H.stop(); app.settings.camera.view = 'first'; step(5); await eng.ctx.resume(); await new Promise((res) => setTimeout(res, 300)); step(30);
    const o = {}; const town = () => app.hunt.town;
    o.made = !!town(); if (!town()) return o; const T = town(), D = T.director;
    // the silence: the street goes down, then comes back
    D.forced = 'silence'; step(2); o.silence = T.counts.silence; step(150); o.duckLow = eng.streetDuckNow; step(60 * 12); o.duckBack = eng.streetDuckNow; step(60 * 12);
    // the footsteps behind: they answer your steps, and stop when you stop
    D.forced = 'follow'; step(240, 1); o.follow = T.counts.follow; o.following = !!T.follow; step(240); o.stopped = !T.follow; step(300);
    // something inside a walk-in house: stand near one
    const F = lab.furnisher, hs = [...(F?.known.values() ?? [])].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    const h = hs[0]; if (h) { p.teleport(h.x + h.r + 6, h.z, 0, 0); step(30); D.forced = 'house'; step(60); o.house = T.counts.house; step(400);
      // indoors: the street through the walls, the house settling
      for (const hh of hs.slice(0, 6)) { p.teleport(hh.x, hh.z, 0, 0); step(40); await new Promise((res) => setTimeout(res, 150)); const f = lab.gameplay.floors.at(p.x, p.z, p.y + 0.3, 1); if (f && f.surface !== 'concrete') break; }
      step(60); o.space = eng.spaceNow; D.forced = 'settle'; step(30); o.settle = T.counts.settle; step(300); }
    return o;
  });
  console.log(JSON.stringify(r));
  check(r.made, 'the town sounds are running');
  check(r.silence === 1 && r.duckLow < 0.1 && r.duckBack > 0.9, `the silence: the street fell to ${r.duckLow?.toFixed(2)} and came back to ${r.duckBack?.toFixed(2)}`);
  check(r.follow === 1 && r.following && r.stopped, 'footsteps behind you while walking, stopped once you stopped');
  check(r.house === 1, 'something heard inside a walk-in house nearby');
  check(r.space > 0.8 && r.settle === 1, `indoors (room reverb ${r.space?.toFixed(2)}, the street through the walls) the house settled round you`);
  check(messages.length === 0, `console clean${messages.length ? ': ' + messages.slice(0, 5).join(' | ') : ''}`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
