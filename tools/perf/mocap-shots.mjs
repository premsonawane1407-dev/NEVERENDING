/**
 * The motion-capture clips (player/MocapClips.ts, CMU Graphics Lab database) on the person you play, each side on, five moments across it.
 * node tools/perf/mocap-shots.mjs [outDir] [clip ...]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/mocap'); mkdirSync(out, { recursive: true });
const only = process.argv.slice(3);
await withPage({ width: 1280, height: 720, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  const names = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const S = window.__g = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      place(x, z, heading, a, pitch = -0.1) { const p = play.player, b = play.body; p.teleport(x, z, Math.atan2(Math.sin(heading + Math.PI), Math.cos(heading + Math.PI)), pitch); b.loco.reset(heading); b.orbit.reset(); const an = b.figure.animator; if (an.planter) an.planter.active = false; this.step(120); p.yaw = Math.atan2(Math.sin(heading + Math.PI + a), Math.cos(heading + Math.PI + a)); p.pitch = pitch; this.step(40); },
    };
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(60); play.body.orbit.zoom = 2.6;
    const { MOCAP } = await import('/src/player/MocapClips.ts');
    for (const m of MOCAP) await play.body.mocap.get(m.name);                                    // load and fit them all first
    return MOCAP.map((m) => m.name);
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const info = {};
  for (const name of names.filter((n) => !only.length || only.includes(n))) {
    const dur = await page.evaluate(async (name) => { const S = window.__g, b = window.__lab.app.play.body; S.place(4.4, 6, 0, Math.PI / 2 + 0.15); const c = await b.mocap.get(name); await b.mocap.play(name); return c.duration; }, name);
    const z0 = await page.evaluate(() => window.__lab.app.play.player.z), files = [], gap = Math.max(6, Math.round((dur * 60) / 5));
    for (let i = 0; i < 5; i++) { await page.evaluate((n) => window.__g.step(n), i === 0 ? 4 : gap); files.push(await save(`${name}-${i}`)); }
    await page.evaluate(() => window.__g.step(60)); const z1 = await page.evaluate(() => window.__lab.app.play.player.z);
    info[name] = { seconds: dur, moved: z1 - z0 };
    execFileSync('convert', [...files, '-resize', 'x300', '+append', '-gravity', 'NorthWest', '-pointsize', '20', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', `${name} (CMU mocap), side on, ${dur.toFixed(1)} s`, '-quality', '84', resolve(out, `${name}.jpg`)]);
  }
  writeFileSync(resolve(out, 'mocap.json'), JSON.stringify({ info, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify(info, null, 1)); if (messages.length) console.log(messages.slice(0, 6).join('\n'));
});
