/**
 * Gait contact sheets from the real game renderer (streamed city, no flashlight): front / side / rear / in-game views of one stride.
 *   node tools/characters/gaitviews.mjs [--model calm|hunter|chainsaw] [--speed 1.2] [--views front,side,rear,game] [--phases 8] [--legs] [--flash] [--out captures/char/gait]
 * --legs  crop to the legs (1.5x); --flash  torch on (she is lit; without it the dusk leaves her nearly black)
 * The character stands still while the gait pose is set at evenly spaced phases of the stride (left heel strike = phase 0, right = 0.5).
 * view: front = she faces the camera at 3.4 m; side = her left side to the camera; rear = her back; game = 9 m away, the player's own eye height, walking toward the player.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const model = opt('--model', 'calm'), speed = +opt('--speed', 1.2), views = opt('--views', 'front,side,rear,game').split(','), N = +opt('--phases', 8), outDir = resolve(root, opt('--out', 'captures/char/gait'));
const legs = a.includes('--legs'), flash = a.includes('--flash'), gaitStyle = opt('--style', null);   // (optional) distressed | hunter : CharacterModel style names for the calm model
mkdirSync(outDir, { recursive: true });
const sharp = (await import('sharp')).default;
const VIEW = { front: { d: 3.4, yaw: 0 }, side: { d: 3.4, yaw: Math.PI / 2 }, rear: { d: 3.4, yaw: Math.PI }, game: { d: 9, yaw: 0.35 } };
await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  for (const view of views) {
    const V = VIEW[view]; const tiles = [];
    for (let i = 0; i < N; i++) {
      const ph = i / N;
      await page.evaluate(async (o) => {
        const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(o.flash);
        await app.showCharacter('huntress_' + o.model, o.d);
        const sp = app.lab.spawn; app.lab.city.preload(sp.x, sp.z); play.enter(); play.setPaused(false); play.player.teleport(sp.x, sp.z, sp.yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60);
        const st = app.stage, m = st.current, A = m.animator; st.anchor.rotation.y = o.yaw; st.anchor.updateMatrixWorld(true);
        if (o.style) m.setStyle?.(o.style);
        A.speed = o.speed; A.gaitV = o.speed; A.gaitW = 1; A.gaitPhase = o.ph; for (let k = 0; k < 3; k++) m.update(app.lab.camera, 1e-4);
        L.stats();
      }, { model, d: V.d, yaw: V.yaw, speed, ph, style: gaitStyle, flash });
      await page.waitForTimeout(120);
      const clip = view === 'game' ? (legs ? { x: 700, y: 560, width: 200, height: 220 } : { x: 620, y: 360, width: 360, height: 480 }) : legs ? { x: 640, y: 540, width: 320, height: 330 } : { x: 560, y: 200, width: 480, height: 660 };
      const buf = await page.screenshot({ clip }); tiles.push(await sharp(buf).resize({ width: legs ? 450 : view === 'game' ? 400 : 360, kernel: 'lanczos3' }).toBuffer());
    }
    const meta = await sharp(tiles[0]).metadata(), cols = Math.min(N, 4), rows = Math.ceil(N / cols);
    await sharp({ create: { width: meta.width * cols, height: meta.height * rows, channels: 3, background: '#000' } }).composite(tiles.map((b, i) => ({ input: b, left: (i % cols) * meta.width, top: Math.floor(i / cols) * meta.height }))).jpeg({ quality: 90 }).toFile(`${outDir}/${model}_${view}${legs ? "_legs" : ""}_v${speed}.jpg`);
    console.log('saved', `${outDir}/${model}_${view}${legs ? "_legs" : ""}_v${speed}.jpg`);
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
