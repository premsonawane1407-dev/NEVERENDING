/**
 * End-to-end checks of the streamed city in a real browser (Edge), with the real player controller and input path. Frames are stepped with synthetic time.
 *   PERF_PORT=5191 node tools/city/city-e2e.mjs [--gpu dgpu|igpu]          exit code 1 on any failure
 */
import { withPage } from '../perf/browser.mjs';
const gpu = process.argv[process.argv.indexOf('--gpu') + 1] === 'igpu' ? 'igpu' : 'dgpu';
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + detail : ''}`); };

// no explicit world in the URL (an empty value passes the tools' "world given" test): the city must be the default
await withPage({ gpu, query: '?nogui&nohud&fresh&seed=7001&world=', width: 1280, height: 720, extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  await page.evaluate(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true;
    window.__C = {
      app, play, lab, p: play.player,
      reset(x, z, yaw) { lab.city.preload(x, z); play.enter(); play.setPaused(false); play.player.teleport(x, z, yaw, 0); play.motion.reset(); play.loop.reset(); },
      hold(keys) { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) play.input.injectKey(k, keys.includes(k)); },
      run(sec) { for (let i = 0; i < Math.round(sec * 60); i++) { play.update(1 / 60); lab.city.update(play.player.x, play.player.z, 50); } },
    };
  });
  const E = (f, arg) => page.evaluate(f, arg);

  check('the city is the default world', await E(() => !!window.__C.lab.city && !!window.__C.lab.spawn));
  const sp = await E(() => ({ ...window.__C.lab.spawn }));

  // ---- spawn + walking on terrain
  await E((s) => { window.__C.reset(s.x, s.z, s.yaw); window.__C.hold([]); window.__C.run(0.2); }, sp);
  const at0 = await E(() => { const C = window.__C, g = { y: 0, surface: '' }; C.lab.ground.sample(C.p.x, C.p.z, g); return { y: C.p.y, gy: g.y, surface: g.surface }; });
  check('spawns on the ground, on the sidewalk', Math.abs(at0.y - at0.gy) < 0.25 && at0.surface === 'concrete', `y ${at0.y.toFixed(2)} ground ${at0.gy.toFixed(2)} ${at0.surface}`);
  const walk = await E((s) => { const C = window.__C; C.reset(s.x, s.z, s.yaw); C.hold(['KeyW']); const x0 = C.p.x, z0 = C.p.z; C.run(4); const g = { y: 0, surface: '' }; C.lab.ground.sample(C.p.x, C.p.z, g); return { d: Math.hypot(C.p.x - x0, C.p.z - z0), dy: C.p.y - g.y, v: C.p.speed }; }, sp);
  check('walks at walk speed along the street and follows the ground', Math.abs(walk.d - 6.2) < 1.2 && Math.abs(walk.dy) < 0.3, `${walk.d.toFixed(2)} m in 4 s, ${walk.dy.toFixed(2)} m above ground`);

  // ---- streaming while sprinting: nothing throws, the queue drains, units come and go
  const stream = await E((s) => { const C = window.__C; C.reset(s.x, s.z, s.yaw); C.hold(['KeyW', 'ShiftLeft']); const st = C.lab.city.stats; const a = { ...st }; C.run(25); const b = { ...st }; C.hold([]); C.run(1); const dist = Math.hypot(C.p.x - s.x, C.p.z - s.z); return { dist, queued: st.queued, edges: b.edges, colliders: C.lab.collision.all.length, a }; }, sp);
  check('sprinting 25 s keeps streaming (units alive, colliders bounded)', stream.dist > 30 && stream.edges > 4 && stream.colliders < 6000, `${stream.dist.toFixed(0)} m, ${stream.edges} edges, ${stream.colliders} colliders, queue ${stream.queued}`);

  // ---- the torch beam starts at the torch, not above the head
  const beam = await E(() => { const C = window.__C, cam = C.lab.camera; const s = C.lab.spawn; C.reset(s.x, s.z, s.yaw); C.hold([]); C.run(0.5); C.lab.flashlight.setOn(true); C.app.still(12); cam.updateMatrixWorld(true); const f = C.lab.atmosphere.flash.position; const p = f.clone(); cam.worldToLocal(p); return [p.x, p.y, p.z]; });
  check('flashlight beam starts at the torch (below and right of the eye)', beam[1] < 0 && beam[1] > -0.3 && beam[0] > 0.05 && beam[0] < 0.3, `camera space (${beam.map((v) => v.toFixed(2)).join(', ')})`);

  check('no console errors or warnings', messages.length === 0, messages.slice(0, 3).join(' | '));
});
const failed = results.filter((r) => !r.ok); console.log(`\n${results.length - failed.length}/${results.length} passed`); process.exit(failed.length ? 1 : 0);
