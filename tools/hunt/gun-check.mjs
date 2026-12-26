/**
 * The revolver against her, in a real browser (docs/EXPANSION/GUN_PLAN.md, stage G3): she comes at the player with the saw running; a hit folds
 * her and the saw stalls; she pulls it into life again and comes on; a second hit within 15 s sends her walking away with the saw dead; the shot is
 * in the street's sound record, carrying about 400 m; a shot heard while she is away brings her back soon. Pictures of each moment.
 *   node tools/hunt/gun-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/hunt-gun'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&env=night&scares=0&gun&hunt' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.play?.view?.gun && window.__lab.app.play.flash && window.__lab.app.hunt, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const run = (js) => page.evaluate(`(async () => { const app = window.__lab.app, play = app.play, lab = app.lab, p = play.player, G = play.gun, H = app.hunt.hunt, gp = lab.gameplay;
    const aim = () => { const gy = lab.groundY(H.x, H.z); p.yaw = Math.atan2(-(H.x - p.x), -(H.z - p.z)); p.pitch = Math.atan2(gy + 1.15 - lab.camera.position.y, Math.max(0.5, Math.hypot(H.x - p.x, H.z - p.z))); };
    const step = (n, track = false) => { for (let i = 0; i < n; i++) { if (track && H.visible) aim(); app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const press = (code) => { play.input.pressedQ.push(code); };
    const pull = (n = 60) => { play.input.down.add('Mouse0'); for (let i = 0; i < n; i++) { step(1, true); if (G.shot) return G.shot.result; } return null; };
    const release = (n = 30) => { play.input.down.delete('Mouse0'); step(n, true); };
    const events = []; if (!window.__gunEv) { window.__gunEv = events; }
    ${js} })()`);
  const r0 = await run(`app.paused = true; play.input.locked = true; play.setPaused(false); lab.flashlight.setOn(true); step(30); press('Digit1'); step(80); play.input.down.add('Mouse2'); step(40);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); const rose = H.rise(p.x + fx * 11, p.z + fz * 11); step(60 * 4.2, true);
    return { rose, phase: G.state.phase, state: H.state, sawOn: H.sawOn, d: +H.distance.toFixed(1) };`);
  console.log(JSON.stringify(r0));
  check(r0.rose && r0.phase === 'aimed' && r0.sawOn, `she is up, the saw running, ${r0.d} m off (${r0.state}); the gun up`);
  await shot('0-she-comes');
  const r1 = await run(`const res = pull(); const o = play.lastShot?.outcome; step(2, true); return { res, stop: o?.stop, part: o?.part, t: o ? +o.t.toFixed(1) : null, state: H.state, sawOn: H.sawOn, anger: H.anger,
    heard: gp.sounds.list.filter((e) => e.kind === 'shot').map((e) => Math.round(e.radius)) };`);
  console.log(JSON.stringify(r1));
  check(r1.res === 'bang' && r1.stop === 'her', `the shot hits her (${r1.part}, ${r1.t} m)`);
  check(r1.state === 'stagger' && !r1.sawOn && r1.anger === 1, `she folds and the saw stalls`);
  check(r1.heard.length === 1 && r1.heard[0] === 400, `the shot is in the street's sound record, carrying ${r1.heard[0]} m`);
  await shot('1-hit');
  const r2 = await run(`step(50, true); return { state: H.state, rev: +H.rev.toFixed(2), lean: +H.lean.toFixed(1) };`);
  console.log(JSON.stringify(r2));
  check(r2.state === 'stagger' && r2.rev < 0.05, `a second on: still folded, the engine dead (rev ${r2.rev})`);
  await shot('2-folded-saw-dead');
  const r3 = await run(`release(10); let ok = false; for (let i = 0; i < 60 * 4 && !ok; i++) { step(1, true); ok = H.state === 'startSaw'; } const pulled = ok; for (let i = 0; i < 60 * 1.2; i++) step(1, true);
    return { pulled, state: H.state, yank: +H.yank.toFixed(2) };`);
  console.log(JSON.stringify(r3));
  check(r3.pulled, `she pulls the cord to start the saw again (${r3.state})`);
  await shot('3-pull-start');
  const r4 = await run(`let on = false; for (let i = 0; i < 60 * 4 && !on; i++) { step(1, true); on = H.sawOn; } step(20, true); const before = H.state; const res = pull(); const o = play.lastShot?.outcome; step(2, true);
    return { on, before, res, stop: o?.stop, state: H.state };`);
  console.log(JSON.stringify(r4));
  check(r4.on && r4.res === 'bang' && r4.stop === 'her', `the saw caught and she came on (${r4.before}); the second shot hits her`);
  const r5 = await run(`release(10); let left = false; for (let i = 0; i < 60 * 5 && !left; i++) { step(1, true); left = H.state === 'leave'; } step(60, false); return { left, state: H.state, sawOn: H.sawOn };`);
  console.log(JSON.stringify(r5));
  check(r5.left && !r5.sawOn, `the second hit within 15 s: she walks away with the saw dead (${r5.state})`);
  await shot('4-she-withdraws');
  const r6 = await run(`p.yaw += Math.PI; const log = []; for (let i = 0; i < 60 * 45 && H.state !== 'dormant'; i++) { step(1); if (i % 300 === 0) log.push([H.state, +H.distance.toFixed(1), +H.t.toFixed(1), H.speed.toFixed(2)]); } const away = H.returnIn;
    G.give(2); step(10); const res = pull(); release(10); return { log, state: H.state, away: +away.toFixed(1), res, after: +H.returnIn.toFixed(1) };`);
  console.log(JSON.stringify(r6));
  check(r6.state === 'dormant' && r6.away > 25, `she is gone, for longer than an ordinary absence (${r6.away} s)`);
  check(r6.res === 'bang' && r6.after <= 6, `a shot heard while she is away brings her back within ${r6.after} s`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
