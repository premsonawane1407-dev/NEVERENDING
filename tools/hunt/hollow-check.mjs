/**
 * The Hollow in the running game (hunt/hollow.ts, characters/animation/HollowPose.ts, audio/hollow/HollowSound.ts): a run that is his, checked and filmed.
 *   node tools/hunt/hollow-check.mjs [out dir] [--env dusk|night]     (E2E_SOFTWARE=1 on a machine with no GPU)
 * Checks: the run is his (his model on the stage, no saw), he comes, he holds still when looked at while stalking, he goes on when looked away from,
 * no saw event is ever raised, he takes the player in one grab. Stills: far in the fog, watching, stalking, paused under the torch, close, the reach.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

const a = process.argv.slice(2), env = a.includes('--env') ? a[a.indexOf('--env') + 1] : 'dusk';
const out = resolve(a[0] && !a[0].startsWith('--') ? a[0] : resolve(root, 'captures/hunt/hollow')); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: `?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&antagonist=hollow&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  const ev = (f, x) => page.evaluate(f, x);
  await ev(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    window.__log = [];
    window.__s = {
      step(n) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); for (const e of app.hunt.hunt.events) window.__log.push(e); } },
      png() { for (let i = 0; i < 2; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/jpeg', 0.92); },
      /** put him `d` m in front of the player, facing them, in state `s` (the hunt's own logic then runs on) */
      place(d, s, side = 0) {
        const H = app.hunt.hunt, p = play.player, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        H.x = p.x + fx * d - fz * side; H.z = p.z + fz * d + fx * side; H.yaw = Math.atan2(p.x - H.x, p.z - H.z); H.met = true; H.go(s); H.speed = 0;
      },
    };
  });
  const save = async (name) => { const u = await ev(() => window.__s.png()); writeFileSync(resolve(out, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64')); };

  const start = await ev(async () => {
    const app = window.__lab.app, H = app.hunt.hunt, step = window.__s.step; step(30); H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 900) step(1);
    // an open stretch: turn the player until the road ahead is clear for 25 m
    const p = app.play.player, W = app.hunt.world; for (let k = 0; k < 16; k++) { const yaw = p.yaw + k * Math.PI / 8, fx = -Math.sin(yaw), fz = -Math.cos(yaw); if (W.lineOfSight(p.x, p.z, p.x + fx * 25, p.z + fz * 25) && W.free(p.x + fx * 12, p.z + fz * 12)) { p.teleport(p.x, p.z, yaw, 0); break; } }
    for (let i = 0; i < 10; i++) { step(10); await new Promise((r) => setTimeout(r, 60)); }
    return { who: app.hunt.who, shown: app.stage.activeName, noSaw: H.cfg.noSaw, state: H.state, story: app.story ? app.story.off : null };
  });
  console.log('start', JSON.stringify(start));
  check(start.who === 'hollow' && start.noSaw === 1, 'the run is his (?antagonist=hollow): the hunt has no saw');
  check(start.shown === 'hollow', `his model is on the stage (${start.shown})`);
  check(start.story !== false, 'her story is off for his night');

  const shots = [['01-far-in-the-fog', 24, 'observe', 1.2], ['02-watching-12m', 12, 'observe', 2], ['03-stalking-8m', 8, 'stalk', 1.2], ['04-close-4m', 4, 'observe', 1.5]];
  for (const [name, d, s, secs] of shots) {
    await ev(({ d, s, secs }) => { const app = window.__lab.app; app.lab.flashlight.setOn(true); window.__s.place(d, s); window.__s.step(Math.round(secs * 60)); }, { d, s, secs });
    await save(name);
  }
  // the pause: stalking, looked at (the camera faces him): he stops dead; looked away: he goes on
  const pause = await ev(() => {
    const app = window.__lab.app, H = app.hunt.hunt, p = app.play.player, step = window.__s.step; Object.assign(H.cfg, { pauseSkip: 0, pauseMin: 4, pauseMax: 4, pauseBreak: 0, chargeWithin: 0, chargeRunnerWithin: 0, patience: 1e9 });
    window.__s.place(10, 'stalk'); H.sawOn = true; H.holdCool = 0; let n = 0; while (H.pausedFor < 0 && n++ < 300) step(1);
    const x = H.x, z = H.z; step(60); const still = Math.hypot(H.x - x, H.z - z), held = H.pausedFor;
    return { began: n < 300, still: +still.toFixed(3), held: +held.toFixed(2), pose: +H.pause.toFixed(2) };
  });
  await save('05-paused-under-your-eyes');
  const away = await ev(() => { const app = window.__lab.app, H = app.hunt.hunt, p = app.play.player, step = window.__s.step; p.teleport(p.x, p.z, p.yaw + Math.PI, 0); step(40); return { held: H.pausedFor, speed: +H.speed.toFixed(2), state: H.state }; });
  console.log('pause', JSON.stringify(pause), 'away', JSON.stringify(away));
  check(pause.began && pause.still < 0.02 && pause.pose > 0.9, `stalking, looked at, he stops dead (moved ${pause.still} m in 1 s)`);
  check(away.held === -1 && away.speed > 0.3, `looked away from, he goes on (${away.speed} m/s, ${away.state})`);
  // the attack: he lunges and takes the player in one grab
  const grab = await ev(() => {
    const app = window.__lab.app, H = app.hunt.hunt, p = app.play.player, step = window.__s.step; p.teleport(p.x, p.z, p.yaw + Math.PI, 0); step(2);
    window.__s.place(3.2, 'charge'); H.seeing = true; H.seenAge = 0; let n = 0; while (H.state !== 'capture' && n++ < 400) step(1); return { state: H.state, n };
  });
  await ev(() => window.__s.step(28)); await save('06-the-reach');
  await ev(() => window.__s.step(40)); await save('07-taken');
  const log = await ev(() => window.__log), saw = log.filter((e) => e === 'rev' || e === 'yank' || e === 'catch' || e === 'stall');
  console.log('grab', JSON.stringify(grab), 'events', [...new Set(log)].join(' '));
  check(grab.state === 'capture', 'close and seen, he lunges and takes the player in one grab');
  check(saw.length === 0, 'no saw event in the whole run');
  if (messages.length) console.log('console:', messages.filter((m) => !/GPU stall|WebGL/.test(m)).slice(0, 6).join(' | '));
});
console.log(failed ? `${failed} failed` : 'all ok'); process.exit(failed ? 1 : 0);
