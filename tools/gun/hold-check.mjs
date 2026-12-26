/**
 * The revolver in the hands, in a real browser (docs/EXPANSION/GUN_PLAN.md, stage G1): with ?gun the player has it from the start; 1 draws it
 * (the torch passes to the left hand), the right button raises it (the sights onto the line of sight, the torch under the gun hand), and 1 again puts
 * it away. Checked in first and third person, at night; pictures of each hold are saved.
 *   node tools/gun/hold-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/gun-hold'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&env=night&scares=0&gun' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.play?.view?.gun, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 0, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  // a picture from beside the player (the camera moved for one frame and put back)
  const side = async (name, ang = 1.2, dist = 1.9) => { const u = await page.evaluate(([ang, dist]) => { const app = window.__lab.app, cam = app.lab.camera, p = app.play.player, fig = app.play.body.figure; const keep = [cam.position.clone(), cam.quaternion.clone()];
      const yaw = fig ? fig.root.rotation.y : p.yaw, a = yaw + ang, gy = app.lab.groundY(p.x, p.z); cam.position.set(p.x + Math.sin(a) * dist, gy + 1.45, p.z + Math.cos(a) * dist); cam.lookAt(p.x, gy + 1.25, p.z); cam.updateMatrixWorld(true);
      app.renderer.render(app.lab.scene, cam, 0, app.time, false, undefined); const d = document.querySelector('canvas').toDataURL('image/png'); cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.updateMatrixWorld(true); return d; }, [ang, dist]);
    writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const run = (js) => page.evaluate(`(async () => { const app = window.__lab.app, play = app.play, lab = app.lab, p = play.player, G = play.gun;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const press = (code) => { play.input.pressedQ.push(code); };
    ${js} })()`);
  const r0 = await run(`app.paused = true; play.input.locked = true; play.setPaused(false); lab.flashlight.setOn(true); step(30); return { owned: G.state.owned, phase: G.state.phase, live: G.cylinder.live(), fired: G.cylinder.fired() };`);
  console.log(JSON.stringify(r0));
  check(r0.owned && r0.phase === 'away' && r0.live === 2 && r0.fired === 4, `?gun: the revolver is had, away, as found (${r0.live} live, ${r0.fired} fired)`);
  await shot('0-torch-only');
  const r1 = await run(`press('Digit1'); step(30); const mid = { phase: G.state.phase, drawn: +G.pose.drawn.toFixed(2) }; step(60); return { mid, phase: G.state.phase, drawn: G.pose.drawn, gunShown: play.view.gun.root.visible };`);
  console.log(JSON.stringify(r1));
  check(r1.mid.phase === 'drawing' && r1.phase === 'lowered' && r1.drawn === 1 && r1.gunShown, `1 draws it: drawing, then lowered, the gun in view`);
  await shot('1-first-person-lowered');
  const r2 = await run(`play.input.down.add('Mouse2'); step(40); const v = play.view.gun, rv = v.revolver; v.root.updateMatrixWorld(true); const rear = rv.rearSight.clone().applyMatrix4(v.root.matrixWorld), front = rv.frontSight.clone().applyMatrix4(v.root.matrixWorld);
    return { phase: G.state.phase, aim: G.pose.aim, onTrigger: +G.pose.onTrigger.toFixed(2), rear: rear.toArray().map((x) => +x.toFixed(3)), front: front.toArray().map((x) => +x.toFixed(3)), beam: play.view.headPos.toArray().map((x) => +x.toFixed(3)) };`);
  console.log(JSON.stringify(r2));
  const ang = Math.hypot(r2.front[0] / -r2.front[2], (r2.front[1] + 0.004) / -r2.front[2]) * 180 / Math.PI;
  check(r2.phase === 'aimed' && r2.aim === 1 && r2.onTrigger > 0.9, `the right button raises it, finger on the trigger`);
  check(ang < 3, `the sights are on the line of sight (front sight ${ang.toFixed(2)} degrees off the middle, the aim's wander included)`);
  await shot('2-first-person-aimed');
  const r3 = await run(`play.input.down.delete('Mouse2'); step(30); app.settings.camera.view = 'third'; step(120); for (let i = 0; i < 40 && !play.body.shown; i++) { step(10); await new Promise((r) => setTimeout(r, 200)); } step(60);
    const fig = play.body.figure; return { shown: play.body.shown, hasGun: !!fig?.revolver, gunVisible: !!fig?.revolver?.root.visible };`);
  console.log(JSON.stringify(r3));
  check(r3.shown && r3.hasGun && r3.gunVisible, `third person: the revolver is in their hand`);
  await shot('3-third-person-lowered'); await side('3b-third-person-lowered-side'); await side('3c-third-person-lowered-front', 0.4);
  const r4 = await run(`play.input.down.add('Mouse2'); step(60); const fig = play.body.figure; return { phase: G.state.phase, gunVisible: !!fig.revolver.root.visible };`);
  check(r4.phase === 'aimed' && r4.gunVisible, `third person: raised`);
  await shot('4-third-person-aimed'); await side('4b-third-person-aimed-side'); await side('4c-third-person-aimed-front', 0.4);
  const r5 = await run(`play.input.down.delete('Mouse2'); step(30); press('Digit1'); step(80); return { phase: G.state.phase, gunVisible: !!play.body.figure.revolver.root.visible };`);
  check(r5.phase === 'away' && !r5.gunVisible, `1 again puts it away`);
  await shot('5-third-person-away');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
