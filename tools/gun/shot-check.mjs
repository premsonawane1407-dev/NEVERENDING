/**
 * The revolver's shot, in a real browser (docs/EXPANSION/GUN_PLAN.md, stage G2): drawn and raised, the left button pulls the trigger through its
 * double-action stroke and the gun fires; the flash lights the street for that frame, the view jolts and the gun flips, the dark-adapted eyes are set
 * back and the flash's afterimage hangs for a couple of seconds; the shot stops on her, on a wall or the ground; the empties stay in the cylinder and
 * the third pull clicks. Pictures of the flash and what it leaves, first and third person, at night.
 *   node tools/gun/shot-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/gun-shot'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&env=night&scares=0&gun&hunt' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.play?.view?.gun && window.__lab.app.play.flash && window.__lab.app.hunt, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const run = (js) => page.evaluate(`(async () => { const app = window.__lab.app, play = app.play, lab = app.lab, p = play.player, G = play.gun, H = app.hunt.hunt;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const press = (code) => { play.input.pressedQ.push(code); };
    /** hold the trigger until the hammer falls (or n frames): the frame it fell on is the last one stepped */
    const pull = (n = 40) => { play.input.down.add('Mouse0'); for (let i = 0; i < n; i++) { step(1); if (G.shot) return G.shot.result; } return null; };
    const release = (n = 40) => { play.input.down.delete('Mouse0'); step(n); };
    ${js} })()`);
  // drawn and raised, the torch on, first person
  const r0 = await run(`app.paused = true; play.input.locked = true; play.setPaused(false); lab.flashlight.setOn(true); step(30); press('Digit1'); step(80); play.input.down.add('Mouse2'); step(60);
    return { phase: G.state.phase, live: G.cylinder.live(), huntState: H.state };`);
  console.log(JSON.stringify(r0));
  check(r0.phase === 'aimed' && r0.live === 2, `drawn and up, two live rounds (hunt ${r0.huntState})`);
  await shot('0-aimed');
  // her, six metres ahead, the sights on her chest
  const r1 = await run(`const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); let rose = H.rise(p.x + fx * 6, p.z + fz * 6); if (!rose) { H.retry?.(); rose = H.rise(p.x + fx * 6, p.z + fz * 6); }
    step(2); const gy = lab.groundY(H.x, H.z); p.yaw = Math.atan2(-(H.x - p.x), -(H.z - p.z)); p.pitch = Math.atan2(gy + 1.2 - lab.camera.position.y, Math.hypot(H.x - p.x, H.z - p.z)); step(30);
    const t0 = G.triggerTravel; const res = pull(); const flashLight = play.flash.light.intensity, pose = { flash: G.pose.flash, recoil: +G.pose.recoil.toFixed(2), hammer: +G.pose.hammer.toFixed(2) };
    const o = play.lastShot?.outcome; return { rose, visible: H.visible, res, t0, flashLight, pose, stop: o?.stop, part: o?.part, t: o ? +o.t.toFixed(2) : null, live: G.cylinder.live() };`);
  console.log(JSON.stringify(r1));
  check(r1.rose && r1.res === 'bang' && r1.live === 1, `a double-action pull fires the next round (one left)`);
  check(r1.flashLight > 100 && r1.pose.flash === 1, `the flash lights the world on the shot's frame (${r1.flashLight})`);
  check(r1.stop === 'her' && Math.abs(r1.t - 5.76) < 0.6, `the shot at her chest from six metres hits her (${r1.stop}, ${r1.part}, ${r1.t} m)`);
  await shot('1-the-flash');
  const r2 = await run(`step(3); const a = { recoil: +G.pose.recoil.toFixed(2), kick: +G.kick.pitch.toFixed(2), light: play.flash.light.intensity, dip: +app.renderer.flash.dip.toFixed(2), after: +app.renderer.flash.after.toFixed(2) }; return a;`);
  console.log(JSON.stringify(r2));
  check(r2.recoil > 0.5 && r2.kick > 0.5 && r2.light === 0, `three frames on: the gun near the top of its flip, the view jolted, the flash's light gone`);
  check(r2.dip > 0.4 && r2.after > 0.3, `the eyes set back (${r2.dip} EV) and the afterimage up (${r2.after})`);
  await shot('2-flip-and-afterimage');
  const r3 = await run(`step(30); const a = { recoil: +G.pose.recoil.toFixed(3), dip: +app.renderer.flash.dip.toFixed(2), after: +app.renderer.flash.after.toFixed(2) }; return a;`);
  check(r3.recoil < 0.1 && r3.after > 0.1, `half a second on: the gun back on target, the afterimage fading (${r3.after})`);
  await shot('3-half-a-second-on');
  const r4 = await run(`step(120); return { dip: +app.renderer.flash.dip.toFixed(2), after: +app.renderer.flash.after.toFixed(2) };`);
  console.log(JSON.stringify(r4));
  check(r4.after < 0.12, `two and a half seconds on: the afterimage nearly gone (${r4.after}, dip ${r4.dip} EV)`);
  await shot('4-two-and-a-half-seconds-on');
  // she is held reeling where she is (a stun, as a door's blow gives; G3 gives the shot its own); the second round at the ground in front, then the third pull clicks on a fired case
  const r5 = await run(`H.stun(60); step(2); release(40); p.pitch = -0.5; step(30); const a = pull(); const o = play.lastShot?.outcome; release(40); const b = pull(); release(20);
    return { a, stop: o?.stop, b, live: G.cylinder.live(), fired: G.cylinder.fired(), clicks: G.clicks, shots: G.shots };`);
  console.log(JSON.stringify(r5));
  check(r5.a === 'bang' && r5.stop === 'ground', `the second round, at the ground ahead, stops on it`);
  check(r5.b === 'click' && r5.live === 0 && r5.fired === 6, `the third pull clicks: six fired cases still in the cylinder`);
  // third person: the same flash from behind
  const r6 = await run(`play.input.down.delete('Mouse2'); release(30); G.give(2); p.pitch = 0.02; app.settings.camera.view = 'third'; step(120); for (let i = 0; i < 40 && !play.body.shown; i++) { step(10); await new Promise((r) => setTimeout(r, 200)); } step(60);
    if (!G.state.inHand) { press('Digit1'); step(80); } play.input.down.add('Mouse2'); step(60); const res = pull(); return { shown: play.body.shown, res, sprite: play.flash.sprite.visible, light: play.flash.light.intensity };`);
  console.log(JSON.stringify(r6));
  check(r6.shown && r6.res === 'bang' && r6.sprite && r6.light > 100, `third person: it fires, the flash at the figure's muzzle`);
  await shot('5-third-person-flash');
  await run(`step(4);`); await shot('6-third-person-after');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
