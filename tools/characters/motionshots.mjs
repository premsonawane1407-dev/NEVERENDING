/**
 * Frames of a REAL continuous walk / run from the game renderer: the character actually travels (so hair, dress and soft tissue get true inertia, unlike gaitviews.mjs,
 * which teleports between phases), the camera travels with her, frames are taken across one stride after a warm-up.
 *   node tools/characters/motionshots.mjs [--model hunter] [--speed 0.95] [--views side,front,rear,three] [--frames 8] [--stride 1] [--warm 3] [--close] [--flash] [--env dusk] [--out captures/char/motion]
 * --stride  how many strides the frames span (1 = one full stride); --warm  seconds of simulation before the first frame; --close  crop to the hips and legs (dress and legs);
 * --start   accelerate from standing during the warm-up (shows the first steps)
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const model = opt('--model', 'hunter'), speed = +opt('--speed', 0.95), views = opt('--views', 'side,front').split(','), N = +opt('--frames', 8), strides = +opt('--stride', 1), warm = +opt('--warm', 3), env = opt('--env', 'dusk');
const dist = +opt('--dist', 3.6), close = a.includes('--close'), flash = a.includes('--flash'), start = a.includes('--start'), outDir = resolve(root, opt('--out', 'captures/char/motion')), style = opt('--style', null), limp = opt('--limp', null);   // --limp 0..1 overrides the character's own (A/B)
mkdirSync(outDir, { recursive: true });
const sharp = (await import('sharp')).default;
await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?nogui&nohud&fresh&world=city&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  for (const view of views) {
    const tiles = [];
    const setup = await page.evaluate(async (o) => {
      const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(o.flash);
      await app.showCharacter('huntress_' + o.model, o.dist);
      const sp = app.lab.spawn; app.lab.city.preload(sp.x, sp.z); play.enter(); play.setPaused(false); play.player.teleport(sp.x, sp.z, sp.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60);
      const st = app.stage, m = st.current, A = m.animator; if (o.style) m.setStyle?.(o.style); if (o.limp !== null) A.style = { ...A.style, gait: { ...A.style.gait, limp: +o.limp } };
      const cam = app.lab.camera, P = st.anchor.position.clone(), C = cam.position.clone(); let ux = P.x - C.x, uz = P.z - C.z; const l = Math.hypot(ux, uz); ux /= l; uz /= l;   // camera -> character
      const rot = (x, z, ang) => [x * Math.cos(ang) + z * Math.sin(ang), -x * Math.sin(ang) + z * Math.cos(ang)];
      const h = o.view === 'side' ? rot(ux, uz, Math.PI / 2) : o.view === 'front' ? [-ux, -uz] : o.view === 'rear' ? [ux, uz] : rot(-ux, -uz, Math.PI / 4);   // heading (x, z)
      window.__mo = { app, st, m, A, cam, h, yaw: Math.atan2(h[0], h[1]), x: P.x, z: P.z, off: [P.x - C.x, P.z - C.z], sp };
      A.time = 5; A.speed = o.start ? 0 : o.speed; A.gaitV = o.start ? 0 : o.speed; A.gaitW = o.start ? 0 : 1; A.gaitPhase = 0;
      return { ok: true };
    }, { model, view, speed, flash, style, start, dist, limp });
    void setup;
    const step = async (seconds, vNow) => page.evaluate(({ seconds, vNow }) => {
      const M = window.__mo, n = Math.round(seconds * 60), dt = 1 / 60;
      for (let i = 0; i < n; i++) {
        M.x += M.h[0] * vNow * dt; M.z += M.h[1] * vNow * dt; M.A.speed = vNow;
        M.st.setPose(M.x, M.app.lab.groundY(M.x, M.z), M.z, M.yaw); M.st.update(M.cam, dt, false);
      }
    }, { seconds, vNow });
    // warm-up (optionally accelerating from rest)
    if (start) { for (let i = 0; i < Math.round(warm * 10); i++) await step(0.1, speed * Math.min(1, (i + 1) / (warm * 10 * 0.5))); } else await step(warm, speed);
    const T = 2 * (await page.evaluate((v) => { const s = (x) => (x < 2 ? 0.12 + 0.34 * x : Math.min(1.45, 0.8 + 0.22 * (x - 2))); return s(v); }, speed)) / speed;   // one stride in seconds
    for (let i = 0; i < N; i++) {
      await page.evaluate(() => { const M = window.__mo, play = M.app.play; play.player.teleport(M.x - M.off[0], M.z - M.off[1], M.sp.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60); window.__lab.stats(); }); await page.waitForTimeout(90);   // (the camera travels with her: the player is the camera)
      const clip = close ? { x: 480, y: 420, width: 640, height: 440 } : { x: 500, y: 130, width: 600, height: 760 };
      const buf = await page.screenshot({ clip }); tiles.push(await sharp(buf).resize({ width: close ? 450 : 330, kernel: 'lanczos3' }).toBuffer());
      await step(strides * T / N, speed);
    }
    console.log('skirt terms (m):', await page.evaluate(() => { const b = window.__mo.m.soft?.body; return b ? JSON.stringify({ ...Object.fromEntries(Object.entries(b.skirtTerms).map(([k, v]) => [k, +v.toFixed(4)])), lag: b.uniform.value[6].toArray().map((v) => +v.toFixed(4)) }) : 'no soft body'; }));
    const meta = await sharp(tiles[0]).metadata(), cols = Math.min(N, 4), rows = Math.ceil(N / cols);
    const file = `${outDir}/${model}_${view}${close ? '_close' : ''}_v${speed}${limp !== null ? '_limp' + limp : ''}.jpg`;
    await sharp({ create: { width: meta.width * cols, height: meta.height * rows, channels: 3, background: '#000' } }).composite(tiles.map((b, i) => ({ input: b, left: (i % cols) * meta.width, top: Math.floor(i / cols) * meta.height }))).jpeg({ quality: 88 }).toFile(file);
    console.log('saved', file);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
