/**
 * Playing as her, in a headless browser on the streamed city: the camera sits behind her, a survivor walks to the lit house on their own, they get away if left alone,
 * a swing from behind takes them, they run from the saw, and leaving the street puts everything back. Stills go to captures/hunt/asher/.
 *   node tools/hunt/asher-e2e.mjs       (PERF_PORT to choose the port)
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

process.env.PERF_PORT ??= '5192'; process.env.PERF_NO_HMR = '1';
const out = resolve(root, 'captures/hunt/asher'); mkdirSync(out, { recursive: true });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failed++; };

await withPage({ gpu: 'igpu', width: 1280, height: 720, query: '?nogui&nohud&fresh&world=city&hunt&env=night' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.hunt, null, { timeout: 240000 });
  const still = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: resolve(out, `${name}.png`) }); };
  const started = await page.evaluate(async () => { const app = window.__lab.app; app.play.enter(); app.play.setPaused(false); return app.playAsHer(); });
  check(started === true, 'she can be played');
  await page.keyboard.press('KeyQ');                                                            // any key: sound may start
  await page.waitForTimeout(2500);
  const s = await page.evaluate(() => {
    const app = window.__lab.app, p = app.play.player, a = app.asHer, cam = app.lab.camera.position;
    return { back: Math.hypot(cam.x - p.x, cam.z - p.z), up: cam.y - app.lab.groundY(p.x, p.z), hand: !!app.play.overlay, torch: app.lab.flashlight.on, prey: a.prey.distanceTo(p.x, p.z), house: Math.hypot(a.goal.x - p.x, a.goal.z - p.z), hunting: app.hunt.hunt.state, shown: app.stage.activeName };
  });
  check(s.back > 0.5 && s.back < 3.6 && s.up > 0.9 && s.up < 3, `the camera is behind her (${s.back.toFixed(1)} m back, ${s.up.toFixed(1)} m up)`);
  check(!s.hand && !s.torch && s.shown && s.hunting === 'dormant', 'no first-person hand or torch, she is on the street, nothing hunts you');
  check(s.prey > 12 && s.prey < 32 && s.house > 80, `the survivor starts ${s.prey.toFixed(0)} m ahead, the house ${s.house.toFixed(0)} m off`);
  await still('1-start');

  // walking: she moves, and stays out of walls
  const from = await page.evaluate(() => ({ x: window.__lab.app.play.player.x, z: window.__lab.app.play.player.z }));
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2600); await still('2-walking'); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(1500); await still('3-charging'); await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
  const walked = await page.evaluate((f) => Math.hypot(window.__lab.app.play.player.x - f.x, window.__lab.app.play.player.z - f.z), from);
  check(walked > 4, `she walks and charges (${walked.toFixed(1)} m)`);

  // left alone, they reach the house
  const alone = await page.evaluate(() => {
    const app = window.__lab.app, a = app.asHer, p = app.play.player, col = app.lab.collision;
    a.again(); p.teleport(p.x + 400, p.z + 400, p.yaw, 0);                                   // (far out of their hearing)
    let t = 0, inside = 0, stuck = 0;
    while (!a.over && t < 420) {
      a.update(1 / 30); t += 1 / 30; const y = a.prey;
      for (const c of col.query(y.x, y.z, 0.4)) { const d = c.kind === 'circle' ? Math.hypot(y.x - c.x, y.z - c.z) - c.r : Math.hypot(Math.max(0, Math.abs((y.x - c.cx) * c.cos + (y.z - c.cz) * c.sin) - c.hx), Math.max(0, Math.abs(-(y.x - c.cx) * c.sin + (y.z - c.cz) * c.cos) - c.hz)); if (d < 0.1) inside++; }
    }
    return { over: a.over, t, inside, stuck, left: Math.hypot(a.goal.x - a.prey.x, a.goal.z - a.prey.z) };
  });
  check(alone.over === 'escaped', `left alone they get in (${alone.over}, after ${alone.t.toFixed(0)} s, ${alone.left.toFixed(1)} m short)`);
  check(alone.inside === 0, `never inside a solid (${alone.inside} steps)`);
  await page.waitForTimeout(3200); await still('4-got-away');

  // another hunt; come up behind them and swing
  const fresh = await page.evaluate(() => { const app = window.__lab.app; const ok = app.asHer.again(); return { ok, over: app.asHer.over, state: app.asHer.prey.state }; });
  check(fresh.ok && !fresh.over && fresh.state === 'walk', 'and another hunt begins');
  await page.waitForTimeout(600);
  const behind = () => page.evaluate((d) => { const app = window.__lab.app, y = app.asHer.prey, p = app.play.player, x = y.x - Math.sin(y.yaw) * d, z = y.z - Math.cos(y.yaw) * d; p.teleport(x, z, Math.atan2(-(y.x - x), -(y.z - z)), -0.1); return y.distanceTo(x, z); }, 1.7);
  await behind(); await page.waitForTimeout(350); await still('5-behind-them');
  await behind(); check(await page.evaluate(() => window.__lab.app.asHer.swing()), 'she swings');
  await page.waitForTimeout(420); await still('6-raised');
  await page.waitForTimeout(700); await still('7-struck');
  const hit = await page.evaluate(() => ({ over: window.__lab.app.asHer.over, state: window.__lab.app.asHer.prey.state }));
  check(hit.over === 'caught' && hit.state === 'down', `the swing takes them (${hit.over}, ${hit.state})`);
  await page.waitForTimeout(3000); await still('8-caught');

  // they run from the saw
  const ran = await page.evaluate(() => {
    const app = window.__lab.app, a = app.asHer, p = app.play.player; a.again();
    const y = a.prey, x = y.x - Math.sin(y.yaw) * 14, z = y.z - Math.cos(y.yaw) * 14; p.teleport(x, z, Math.atan2(-(y.x - x), -(y.z - z)), 0);
    window.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
    for (let i = 0; i < 60; i++) a.update(1 / 30);
    window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
    return { state: y.state, speed: y.speed };
  });
  check(ran.state === 'run' && ran.speed > 2.5, `revving the saw sends them running (${ran.state}, ${ran.speed.toFixed(1)} m/s)`);
  await page.waitForTimeout(900); await still('9-running');

  // leaving the street puts everything back
  await page.evaluate(() => window.__lab.app.play.exit()); await page.waitForTimeout(600);
  const after = await page.evaluate(() => { const app = window.__lab.app; return { asHer: !!app.asHer, third: !!app.play.thirdPerson, shown: app.stage.activeName, figure: !!app.lab.scene.getObjectByName('survivor'), walk: app.play.player.cfg.walkSpeed }; });
  check(!after.asHer && !after.third && !after.shown && !after.figure && after.walk === 1.55, 'leaving the street clears it all');
  const bad = messages.filter((m) => !/GPU stall|ReadPixels|autoplay|AudioContext|pointer ?lock/i.test(m));
  check(bad.length === 0, `no console errors or warnings${bad.length ? `: ${bad.slice(0, 5).join(' | ')}` : ''}`);
});
console.log(failed ? `${failed} check(s) FAILED` : 'all checks passed'); process.exit(failed ? 1 : 0);
