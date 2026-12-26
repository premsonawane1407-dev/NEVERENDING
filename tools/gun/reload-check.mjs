/**
 * Checking and reloading the revolver, in a real browser (docs/EXPANSION/GUN_PLAN.md, stage G4): drawn and lowered, a short press of R swings the
 * cylinder out by the torch hand, the light on the chambers, and shuts it again; held, R reloads: the torch goes under the left arm, the muzzle up
 * and the ejector rod knocks the fired cases out, the muzzle down and the loose round is pushed into the next chamber, the cylinder shut and the
 * torch back in the hand. Pictures of each step, first and third person, at night.
 *   node tools/gun/reload-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/gun-reload'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&env=night&scares=0&gun' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.play?.view?.gun, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const run = (js) => page.evaluate(`(async () => { const app = window.__lab.app, play = app.play, lab = app.lab, p = play.player, G = play.gun, R = G.reload;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const press = (code) => { play.input.pressedQ.push(code); };
    /** step until the reload is in phase ph and u >= at (or n frames) */
    const until = (ph, at = 0.5, n = 900) => { for (let i = 0; i < n; i++) { step(1); if (R.phase === ph && R.u >= at) return true; } return false; };
    ${js} })()`);
  const r0 = await run(`app.paused = true; play.input.locked = true; play.setPaused(false); lab.flashlight.setOn(true); step(30); press('Digit1'); step(90);
    return { phase: G.state.phase, live: G.cylinder.live(), fired: G.cylinder.fired(), loose: G.loose };`);
  console.log(JSON.stringify(r0));
  check(r0.phase === 'lowered' && r0.live === 2 && r0.fired === 4 && r0.loose === 1, `drawn and lowered: two live, four fired, one round in the pocket`);
  const r1 = await run(`press('KeyR'); play.input.down.add('KeyR'); step(4); play.input.down.delete('KeyR'); const a = until('look', 0.4); return { a, mode: R.mode, open: G.cylinder.open, crane: +play.view.look?.crane?.toFixed?.(2) };`);
  console.log(JSON.stringify(r1));
  check(r1.a && r1.mode === 'check' && r1.open, `a short press of R: the cylinder out for a look`);
  await shot('1-check-look');
  const r2 = await run(`for (let i = 0; i < 120 && R.active; i++) step(1); return { active: R.active, open: G.cylinder.open, live: G.cylinder.live(), fired: G.cylinder.fired() };`);
  check(!r2.active && !r2.open && r2.live === 2 && r2.fired === 4, `the check ends shut, nothing changed`);
  const r3 = await run(`press('KeyR'); play.input.down.add('KeyR'); step(30); const mode = R.mode; const a = until('tuck', 0.9); return { a, mode };`);
  check(r3.a && r3.mode === 'reload', `held, R reloads: the torch goes under the arm`);
  await shot('2-reload-torch-tucked');
  const r4 = await run(`const a = until('eject', 0.6); return { a, fired: G.cylinder.fired(), dropped: R.dropped };`);
  console.log(JSON.stringify(r4));
  check(r4.a && r4.fired === 0 && r4.dropped === 4, `muzzle up, the rod knocks the four fired cases out`);
  await shot('3-reload-eject');
  const r5 = await run(`const a = until('fetch', 0.8); return { a };`); check(r5.a, `the round from the pocket`);
  await shot('4-reload-round-from-pocket');
  const r6 = await run(`const a = until('insert', 0.6); return { a, chamber: R.chamber };`); check(r6.a && r6.chamber >= 0, `pushed into the next chamber (${r6.chamber})`);
  await shot('5-reload-insert');
  const r7 = await run(`const a = until('close', 0.5); return { a, live: G.cylinder.live(), loose: G.loose };`); check(r7.a && r7.live === 3 && r7.loose === 0, `three live in the cylinder, the pocket empty; shutting it`);
  await shot('6-reload-close');
  const r8 = await run(`play.input.down.delete('KeyR'); for (let i = 0; i < 120 && R.active; i++) step(1); step(20); play.input.down.add('Mouse2'); step(40); return { active: R.active, open: G.cylinder.open, phase: G.state.phase };`);
  check(!r8.active && !r8.open && r8.phase === 'aimed', `done: the torch back in the hand, and the gun comes up`);
  await shot('7-after-reload-aimed');
  // third person: a check from behind
  const r9 = await run(`play.input.down.delete('Mouse2'); step(40); app.settings.camera.view = 'third'; step(120); for (let i = 0; i < 40 && !play.body.shown; i++) { step(10); await new Promise((r) => setTimeout(r, 200)); } step(60);
    press('KeyR'); play.input.down.add('KeyR'); step(4); play.input.down.delete('KeyR'); const a = until('look', 0.5); return { shown: play.body.shown, a };`);
  check(r9.shown && r9.a, `third person: the check`);
  await shot('8-third-person-check');
  // and a reload from behind, seen from the side too
  const side = async (name, ang = 1.2, dist = 1.7) => { const u = await page.evaluate(([ang, dist]) => { const app = window.__lab.app, cam = app.lab.camera, p = app.play.player, fig = app.play.body.figure; const keep = [cam.position.clone(), cam.quaternion.clone()];
      const yaw = fig ? fig.root.rotation.y : p.yaw, a = yaw + ang, gy = app.lab.groundY(p.x, p.z); cam.position.set(p.x + Math.sin(a) * dist, gy + 1.45, p.z + Math.cos(a) * dist); cam.lookAt(p.x, gy + 1.2, p.z); cam.updateMatrixWorld(true);
      app.renderer.render(app.lab.scene, cam, 0, app.time, false, undefined); const d = document.querySelector('canvas').toDataURL('image/png'); cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.updateMatrixWorld(true); return d; }, [ang, dist]);
    writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const r10 = await run(`for (let i = 0; i < 120 && R.active; i++) step(1); G.give(2, 1); step(5); press('KeyR'); play.input.down.add('KeyR'); const a = until('eject', 0.6); return { a };`);
  check(r10.a, `third person: the reload, the cases knocked out`);
  await side('9-third-person-eject-side', 0.5);
  const r11 = await run(`const a = until('insert', 0.6); return { a };`); check(r11.a, `third person: a round in`);
  await side('10-third-person-insert-side', 0.5); await shot('11-third-person-insert');
  await run(`play.input.down.delete('KeyR'); for (let i = 0; i < 200 && R.active; i++) step(1);`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
