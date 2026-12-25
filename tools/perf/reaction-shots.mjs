/**
 * Reactions with no key (player/locomotion/Moves.ts Reactions): the look round after standing still, the flinch at the first sight of the Huntress. Five
 * moments of each.
 * node tools/perf/reaction-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/reactions'); mkdirSync(out, { recursive: true });
await withPage({ width: 1280, height: 720, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const S = window.__g = {
      step(n = 1, each) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); if (each?.() === false) return; } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      key: (c, d) => play.input.injectKey(c, d),
      place(x, z, heading, a, pitch = -0.08) { const p = play.player, b = play.body; p.teleport(x, z, Math.atan2(Math.sin(heading + Math.PI), Math.cos(heading + Math.PI)), pitch); b.loco.reset(heading); b.orbit.reset(); const an = b.figure.animator; if (an.planter) an.planter.active = false; this.step(120); this.view(a, heading, pitch); this.step(30); },
      view(a, heading, pitch = -0.08) { const p = play.player; p.yaw = Math.atan2(Math.sin(heading + Math.PI + a), Math.cos(heading + Math.PI + a)); p.pitch = pitch; },
    };
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(60); play.body.orbit.zoom = 3.0;
    const { MOCAP } = await import('/src/player/MocapClips.ts'); for (const m of MOCAP) await play.body.mocap.get(m.name); S.step(5);
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const strip = (n, files, label) => execFileSync('convert', [...files, '-resize', 'x300', '+append', '-gravity', 'NorthWest', '-pointsize', '20', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '84', resolve(out, `${n}.jpg`)]);
  const info = {};
  const take = async (name, label, a, what) => {
    const r = await page.evaluate(async ({ a, what }) => {
      const S = window.__g, play = window.__lab.app.play, b = play.body; S.place(4.4, 8, 0, a); let waited = 0;
      if (what === 'idle') S.step(20 * 60, () => { waited++; return !b.clips?.active; }); else { b.reactions.happen(what); S.step(2); }
      const z = play.player.z; return { started: !!b.clips?.active, waitedS: waited / 60, z };
    }, { a, what });
    const clip = what === 'idle' ? 'look-around' : 'startle-duck';
    const dur = await page.evaluate(async (c) => (await window.__lab.app.play.body.mocap.get(c)).duration, clip);
    const files = [], gap = Math.max(6, Math.round((dur * 60) / 5));
    for (let i = 0; i < 5; i++) { await page.evaluate((n) => window.__g.step(n), i === 0 ? 6 : gap); files.push(await save(`${name}-${i}`)); }
    const end = await page.evaluate(() => { window.__g.step(60); return window.__lab.app.play.player.z; });
    info[name] = { ...r, clip, seconds: dur, moved: end - r.z }; strip(name, files, `${label} (${clip}, CMU mocap, ${dur.toFixed(1)} s)${what === 'idle' ? `, after ${r.waitedS.toFixed(1)} s still` : ''}`);
  };
  await take('01-idle-look-round', 'standing still: she looks round', Math.PI / 2 + 0.6, 'idle');
  await take('02-flinch-at-sight', 'first sight of the Huntress: a flinch', Math.PI / 2 + 0.2, 'seen');
  writeFileSync(resolve(out, 'reactions.json'), JSON.stringify({ info, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify(info, null, 1)); if (messages.length) console.log(messages.slice(0, 6).join('\n'));
});
