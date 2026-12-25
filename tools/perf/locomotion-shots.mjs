/**
 * Third-person movement and camera, checked in a real browser: the person you play standing, walking, starting, stopping, turning and reversing, seen from behind,
 * from the side and from in front, plus how far the planted feet slide. Steps the game by hand (fixed 60 fps of game time) so every run is the same.
 *   node tools/perf/locomotion-shots.mjs [outDir] [--who survivor|daren|suit] [--env dusk|night]      (E2E_SOFTWARE=1 on a machine with no GPU)
 * Writes PNG frames and JPEG strips to outDir (default captures/locomotion) and prints the foot-slide numbers.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const out = resolve(root, args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'captures/locomotion');
const who = flag('--who', 'survivor'), env = flag('--env', 'dusk'), W = Number(flag('--w', 1280)), H = Number(flag('--h', 720));
mkdirSync(out, { recursive: true });

await withPage({ width: W, height: H, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  const ok = await page.evaluate(async ({ who, env }) => {
    const L = window.__lab, app = L.app, play = app.play;
    app.paused = true;                                                                  // the page's own loop stops; we step by hand
    if (env !== 'dusk') await app.setTimeOfDay?.(env);
    app.settings.play.protagonist = who; app.settings.camera.view = 'third';
    play.input.locked = true; play.setPaused(false);
    const S = window.__shot = {
      dt: 1 / 60,
      step(n = 1, render = false) { for (let i = 0; i < n; i++) { app.time += this.dt; play.update(this.dt); app.lab.update(this.dt, app.time); } if (render) app.renderer.render(app.lab.scene, app.lab.camera, this.dt, app.time, false, play.overlay); },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, this.dt, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      key(code, down) { play.input.injectKey(code, down); },
      /** turn the view by `rad` (mouse) */ turn(rad, pitch = 0) { const s = play.player.cfg.mouseSensitivity; play.input.injectMouse(-rad / s, -pitch / s); this.step(1); },
      body: () => play.body, fig: () => play.body.figure, p: () => play.player,
      /** put the view at an angle round her: 0 = behind, PI/2 her left side, PI in front */
      around(a, pitch = -0.1) { const b = play.body, p = play.player; p.yaw = Math.atan2(Math.sin(b.heading + Math.PI + a), Math.cos(b.heading + Math.PI + a)); p.pitch = pitch; },
      /** both ankles: x, height above the ground under it, z */ feet() { const r = play.body.figure.animator.rig, g = (v) => v.y - app.lab.groundY(v.x, v.z), l = r.worldPos('LeftFoot'), q = r.worldPos('RightFoot'); return [l.x, g(l), l.z, q.x, g(q), q.z]; },
    };
    // let the figure load and settle
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(90); return !!play.body.figure;
  }, { who, env });
  if (!ok) throw new Error('the protagonist never loaded');

  const save = async (name) => { const url = await page.evaluate(() => window.__shot.png()); writeFileSync(resolve(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); return resolve(out, `${name}.png`); };
  const ev = (fn, a) => page.evaluate(fn, a);
  const strip = (name, files, label) => { execFileSync('convert', [...files, '-resize', 'x360', '+append', '-gravity', 'NorthWest', '-pointsize', '22', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '86', resolve(out, `${name}.jpg`)]); };
  const grid = (name, files, cols) => { execFileSync('montage', [...files, '-tile', `${cols}x`, '-geometry', '+2+2', '-background', 'black', '-quality', '86', resolve(out, `${name}.jpg`)]); };

  // ------------------------------------------------------------------ standing, four sides
  const views = [['behind', 0], ['left', Math.PI / 2], ['front', Math.PI], ['right', -Math.PI / 2]];
  const still = [];
  for (const [n, a] of views) { await ev((a) => { window.__shot.around(a); window.__shot.step(2); }, a); still.push(await save(`stand-${n}`)); }
  grid('01-standing-four-sides', still, 2);

  // The keys move her against the view, so a held key is swapped whenever the camera is swung round, to keep her going the same way:
  // camera behind -> W, camera at her left side -> D, camera in front -> S.
  const release = () => ev(() => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) window.__shot.key(k, false); });
  const frameStrip = async (name, label, frames, act) => {
    const files = []; await ev(act); for (const [i, n] of frames.entries()) { await ev((n) => window.__shot.step(n), n); files.push(await save(`${name}-${i}`)); }
    strip(name, files, label);
  };
  // ------------------------------------------------------------------ walking, seen from behind, the side and the front
  await ev(() => { const S = window.__shot; S.around(0); S.key('KeyW', true); S.step(90); });
  const walk = [await save('walk-behind')];
  await ev(() => { const S = window.__shot; S.around(Math.PI / 2); S.key('KeyW', false); S.key('KeyD', true); S.step(30); });
  walk.push(await save('walk-side'));
  await ev(() => { const S = window.__shot; S.around(Math.PI); S.key('KeyD', false); S.key('KeyS', true); S.step(30); });
  walk.push(await save('walk-front'));
  strip('02-walking-behind-side-front', walk, 'walking: behind, side, front');
  await release(); await ev(() => window.__shot.step(90));

  // ------------------------------------------------------------------ running
  await ev(() => { const S = window.__shot; S.around(0); S.key('ShiftLeft', true); S.key('KeyW', true); S.step(120); });
  const run = [await save('run-behind')];
  await ev(() => { const S = window.__shot; S.around(Math.PI / 2, -0.05); S.key('KeyW', false); S.key('KeyD', true); S.step(20); });
  run.push(await save('run-side'));
  await ev(() => { const S = window.__shot; S.around(Math.PI, -0.05); S.key('KeyD', false); S.key('KeyS', true); S.step(20); });
  run.push(await save('run-front'));
  strip('03-sprinting-behind-side-front', run, 'sprinting: behind, side, front');

  // ------------------------------------------------------------------ the strips are drawn further out, so the legs and feet show
  await ev(() => { window.__shot.body().orbit.zoom = 2.3; });
  // ------------------------------------------------------------------ the stop from a sprint, from her side
  await ev(() => { const S = window.__shot; S.around(Math.PI / 2); S.key('KeyS', false); S.key('KeyD', true); S.step(30); });
  await frameStrip('04-sprint-stop-side', 'sprint released: 0, .15, .3, .45, .6, 1.0 s', [1, 9, 9, 9, 9, 24], () => { const S = window.__shot; S.key('KeyD', false); S.key('ShiftLeft', false); });
  await ev(() => window.__shot.step(60));
  // ------------------------------------------------------------------ the start, from her side
  await frameStrip('05-start-walk-side', 'walk start: 0, .1, .2, .3, .45, .7 s', [1, 6, 6, 6, 9, 15], () => { const S = window.__shot; S.around(Math.PI / 2); S.step(1); S.key('KeyD', true); });
  await release(); await ev(() => window.__shot.step(80));
  // ------------------------------------------------------------------ turning on the spot, 180, from her side (A is straight behind her from there)
  await frameStrip('06-turn-on-the-spot-180', 'told to go back the way she faces (turn on the spot): 0, .2, .4, .6, .8, 1.0 s', [1, 12, 12, 12, 12, 12], () => { const S = window.__shot; S.around(Math.PI / 2); S.step(1); S.key('KeyA', true); });
  await release(); await ev(() => window.__shot.step(80));
  // ------------------------------------------------------------------ a sprint reversed, from her side
  await ev(() => { const S = window.__shot; S.around(Math.PI / 2, -0.05); S.step(1); S.key('ShiftLeft', true); S.key('KeyD', true); S.step(150); S.around(Math.PI / 2 + 0.25, -0.05); S.step(1); });
  await frameStrip('07-sprint-reversal', 'sprint reversed: 0, .15, .3, .45, .6, .75, .9, 1.1 s', [1, 9, 9, 9, 9, 9, 9, 12], () => { const S = window.__shot; S.key('KeyD', false); S.key('KeyA', true); });
  await release(); await ev(() => window.__shot.step(90));
  // ------------------------------------------------------------------ the shoulder swap and the camera against a wall are numbers in the unit tests; the zoom range here
  const zoom = []; await ev(() => { window.__shot.body().orbit.zoom = 1.3; });
  await ev(() => { const S = window.__shot; S.around(0.3); S.step(1); });
  for (const n of [-3, 0, 5]) { await ev((n) => { const S = window.__shot, b = S.body(); b.orbit.zoom = 1.3; b.orbit.zoomBy(n); b.orbit.swapShoulder(); S.step(40); }, n); zoom.push(await save(`zoom-${n}`)); }
  strip('08-zoom-and-shoulders', zoom, 'mouse wheel in / default / out, shoulder swapped each time (Q)');

  // ------------------------------------------------------------------ numbers: foot slide while on the ground, and the cost of a frame of play
  const measure = await ev(() => {
    const S = window.__shot, res = {};
    const run = (name, frames, act) => {
      act(); const r = S.fig().animator.rig; let prev = null, lo = [9, 9], sum = 0, n = 0, worst = 0, t0 = performance.now();
      const samples = [];
      for (let i = 0; i < frames; i++) { S.step(1); const f = S.feet(); samples.push(f); }
      const ms = (performance.now() - t0) / frames;
      // a foot counts as on the ground while its ankle is at its standing height above the ground under it (within 6 mm) and not rising or falling
      if (name === 'standing') { S.ankle = [samples.at(-1)[1], samples.at(-1)[4]]; }
      const on = (a, b, k) => Math.abs(a[k * 3 + 1] - S.ankle[k]) < 0.006 && Math.abs(b[k * 3 + 1] - S.ankle[k]) < 0.006 && Math.abs(b[k * 3 + 1] - a[k * 3 + 1]) < 0.002;
      for (let i = 1; i < samples.length; i++) for (const k of [0, 1]) {
        const a = samples[i - 1], b = samples[i]; if (!on(a, b, k)) continue;
        const v = Math.hypot(b[k * 3] - a[k * 3], b[k * 3 + 2] - a[k * 3 + 2]) / S.dt; sum += v; n++; worst = Math.max(worst, v);
      }
      res[name] = { meanSlide: +(sum / Math.max(1, n)).toFixed(3), worstSlide: +worst.toFixed(3), grounded: n, msPerFrame: +ms.toFixed(2) };
    };
    const release = () => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) S.key(k, false); };
    release(); S.step(120);
    run('standing', 120, () => {});
    run('walk straight', 180, () => { S.key('KeyW', true); });
    run('walk to stop', 90, () => { release(); });
    S.step(60);
    run('turn on the spot 180', 90, () => { S.p().yaw = Math.atan2(Math.sin(S.body().heading), Math.cos(S.body().heading)); S.key('KeyW', true); });
    release(); S.step(60);
    run('sprint', 150, () => { S.key('ShiftLeft', true); S.key('KeyW', true); });
    run('sprint reversed', 120, () => { S.key('KeyW', false); S.key('KeyS', true); });
    release(); S.step(60);
    run('sprint circle', 180, () => { S.key('ShiftLeft', true); S.key('KeyW', true); S.key('KeyD', true); });
    release();
    return res;
  });
  console.log(JSON.stringify(measure, null, 1));
  writeFileSync(resolve(out, 'measure.json'), JSON.stringify(measure, null, 1));
  if (messages.length) console.log(messages.slice(0, 20).join('\n'));
});
