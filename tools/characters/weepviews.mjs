/**
 * The crying woman's transitions as a contact sheet of frames, in the real street:
 *   node tools/characters/weepviews.mjs [--seq up|down|walk] [--dist 2.4] [--dur 1.4] [--frames 6] [--torch on|off] [--out captures/char/weep/up.jpg]
 *   up   : standing (weeper style) -> hands on the face (crying style), frames spread over the blend and a moment after
 *   down : hands on the face -> standing, the same
 *   walk : weeper walking at 1.0 m/s (frames 0.15 s apart), then running at 3.0 m/s
 * Also writes the wrist-to-face distance and arm-length drift per frame to the console (the arms must never stretch or snap).
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const style = opt('--style', 'weeper'), seq = opt('--seq', 'up'), dist = +opt('--dist', 2.4), dur = +opt('--dur', 1.4), N = +opt('--frames', 6), torch = opt('--torch', 'on') === 'on', out = resolve(root, opt('--out', `captures/char/weep/${seq}.jpg`));
mkdirSync(dirname(out), { recursive: true }); const sharp = (await import('sharp')).default; const tiles = [];
await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  await page.evaluate(async (o) => { const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(o.torch);
    await app.showCharacter('huntress_crying', o.dist); const sp = app.lab.spawn; app.lab.city.preload(sp.x, sp.z); play.enter(); play.setPaused(false); play.player.teleport(sp.x, sp.z, sp.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60);
    const m = app.stage.current; m.setStyle(o.seq === 'down' ? 'crying' : o.style); app.stage.gaze = false; app.stage.update = () => {};   // the game loop must not tick her: only advanceTo moves her clock
    app.stage.advanceTo(app.lab.camera, Math.max(m.animator.time, 4.5) + 1.0); window.__wv = { m, t0: m.animator.time };   // (L.stats() renders a still, which advances her clock to 4 s if it is behind: start past that so only advanceTo moves it)
    if (o.seq === 'walk') m.animator.speed = 1.0; else m.blendStyle(o.seq === 'down' ? 'weeper' : 'crying', o.dur); }, { dist, seq, dur, torch, style });
  const times = Array.from({ length: N }, (_, i) => (seq === 'walk' ? 1.2 + i * 0.15 + (i >= N / 2 ? 0 : 0) : (i / (N - 1)) * (dur + 0.4)));
  for (let i = 0; i < N; i++) {
    const info = await page.evaluate((o) => { const L = window.__lab, app = L.app, { m, t0 } = window.__wv; if (o.seq === 'walk' && o.i === Math.ceil(o.N / 2)) m.animator.speed = 3.0; app.stage.advanceTo(app.lab.camera, t0 + o.t); L.stats();
      const an = m.animator, r = an.rig; r.update(); const d = (n) => r.worldPos(n, new (r.root.position.constructor)());
      const len = (S) => [d(S + 'Arm').distanceTo(d(S + 'ForeArm')), d(S + 'ForeArm').distanceTo(d(S + 'Hand'))]; const head = d('Head');
      return { t: +an.time.toFixed(2), faceW: +an.faceW.toFixed(2), armL: len('Left').map((x) => +(x * 100).toFixed(2)), armR: len('Right').map((x) => +(x * 100).toFixed(2)), handHead: +d('LeftHand').distanceTo(head).toFixed(3) }; }, { seq, t: times[i], i, N });
    console.log(JSON.stringify(info));
    await page.waitForTimeout(140);
    tiles.push(await sharp(await page.screenshot({ clip: { x: 520, y: 70, width: 560, height: 780 } })).resize({ height: 560, kernel: 'lanczos3' }).toBuffer());
  }
  if (messages.length) console.log('console:', messages.slice(0, 3).join(' | '));
});
const w = (await sharp(tiles[0]).metadata()).width;
await sharp({ create: { width: w * tiles.length, height: 560, channels: 3, background: '#000' } }).composite(tiles.map((b, c) => ({ input: b, left: c * w, top: 0 }))).jpeg({ quality: 90 }).toFile(out); console.log('saved', out);
