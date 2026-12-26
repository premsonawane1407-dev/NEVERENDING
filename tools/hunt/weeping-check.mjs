/**
 * The weeping woman in a real browser (src/hunt/scares/Weeping.ts; docs/EXPANSION/PLAN.md, "Her three faces"): between hunts she is put
 * on the sidewalk down the street out of the player's sight, weeping (the crying model); the player walks up to her; close by she falls
 * silent and the hunt starts where she stood, the saw in her hands. Her sound (audio/her/WeepSound.ts): the crying plays at her while she weeps, stops
 * dead when she falls silent, the street goes quiet with it, and comes back once the hunt has begun.
 *   node tools/hunt/weeping-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/weeping'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=weeping&env=night&explore=0' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt?.scares?.scares.weeping, null, { timeout: 900000 });
  await page.mouse.click(640, 360); await page.waitForFunction(() => window.__lab.app.hunt.body?.ready, null, { timeout: 60000 }).catch(() => {});
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 0, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, S = app.hunt.scares, W = S.scares.weeping, p = play.player; app.paused = true; play.input.locked = true; play.setPaused(false); app.settings.camera.view = 'first';
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    await app.hunt.body?.host.ctx.resume(); H.retry(); H.met = true; H.wait = 1e9; step(20);
    for (let i = 0; i < 40 && !W.busy; i++) { await new Promise((r) => setTimeout(r, 300)); step(10); if (i % 8 === 7) p.teleport(p.x + 9, p.z + 3, p.yaw, 0); S.director.trigger(); }
    if (!W.busy) { const st = app.hunt.scares; return { placed: false, why: W.log.slice(-3) }; }
    for (let i = 0; i < 20 && app.stage.activeName !== 'huntress_crying'; i++) { await new Promise((r) => setTimeout(r, 250)); step(2); } const shown = app.stage.activeName;
    const active = S.director.active;
    const o = { placed: true, shown, at: { x: W.x, z: W.z }, d: Math.hypot(W.x - p.x, W.z - p.z), state: W.state, hunt: H.state, active };
    // stand 14 m off, looking at her, torch down: she goes on weeping
    const dx = W.x - p.x, dz = W.z - p.z, dd = Math.hypot(dx, dz); p.teleport(W.x - (dx / dd) * 14, W.z - (dz / dd) * 14, Math.atan2(-dx, -dz), 0.05); lab.flashlight.setOn(false);
    for (let k = 0; k < 40 && !app.hunt.weep?.ready; k++) { await new Promise((r) => setTimeout(r, 250)); step(1); }   // (the crying's recordings, loading)
    step(240); o.at14 = W.state; o.meter14 = +W.meter.toFixed(2); const ws = app.hunt.weep; o.sound = { ready: !!ws?.ready, weeping: !!ws?.weeping, stretches: ws?.counts.stretches ?? 0 };
    return o;
  });
  console.log(JSON.stringify(r));
  if (!r.placed) { check(false, 'she was put down the street out of sight'); return; }
  check(r.shown === 'huntress_crying' && r.state === 'weeping' && r.hunt === 'dormant', `she stands ${r.d.toFixed(0)} m down the street, weeping (${r.shown}), the hunt asleep`);
  check(r.at14 === 'weeping', `watched from 14 m with the torch off she goes on weeping (meter ${r.meter14})`);
  check(r.sound?.ready && r.sound.weeping && r.sound.stretches > 0, `her crying plays at her (${JSON.stringify(r.sound)})`);
  await shot('1-weeping-14m');
  const r2 = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, W = app.hunt.scares.scares.weeping, p = play.player;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const dx = W.x - p.x, dz = W.z - p.z, dd = Math.hypot(dx, dz); p.teleport(W.x - (dx / dd) * 3, W.z - (dz / dd) * 3, Math.atan2(-dx, -dz), 0.1);   // right up to her
    const at = { x: W.x, z: W.z }, eng = app.hunt.body.host; let hushAt = -1, duckAtHush = 1, i = 0; for (; i < 240 && W.busy; i++) { step(1); if (hushAt < 0 && W.state === 'hush') { hushAt = i / 60; step(1); duckAtHush = eng.streetDuckNow; } }
    const risen = { t: i / 60, state: H.state, d: Math.hypot(H.x - at.x, H.z - at.z), shown: app.stage.activeName, hushAt };
    lab.flashlight.setOn(true); step(90); risen.after = H.state; risen.duckAtHush = duckAtHush; risen.hushes = app.hunt.weep?.counts.hushes; step(60 * 6); risen.duckAfter = eng.streetDuckNow; risen.lift = +H.lift.toFixed(2); risen.shown = app.stage.activeName;
    return risen;
  });
  console.log(JSON.stringify(r2));
  check(r2.hushAt >= 0 && r2.hushAt < 1.5, `close by, she fell silent after ${r2.hushAt.toFixed(2)} s`);
  check(['startSaw', 'stalk', 'charge', 'attack'].includes(r2.state) && r2.d < 0.5 && r2.shown === 'huntress_armed', `then the hunt started where she stood (${r2.state}, ${r2.d.toFixed(2)} m from her place, ${r2.shown}; then ${r2.after})`);
  check(r2.hushes === 1 && r2.duckAtHush < 0.3 && r2.duckAfter > 0.9, `the crying stopped dead, the street fell to ${r2.duckAtHush?.toFixed(2)} and came back to ${r2.duckAfter?.toFixed(2)} once the hunt began`);
  await shot('2-risen');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
