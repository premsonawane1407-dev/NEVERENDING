/**
 * Moves that play a motion-capture clip in play (player/locomotion/Moves.ts): Space standing, Space running, Space by a picket fence (a vault), and
 * running at a low beam (a duck). Side on, five moments of each, plus where she ends up.
 * node tools/perf/moves-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/moves'); mkdirSync(out, { recursive: true });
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
    // a real picket fence (world/Fences.ts, its vault height on the collider) across x 2.4..6.4 at z 13, and a low beam (1.45 m) at z 31
    const three = await import('/node_modules/.vite/deps/three.js'); const { buildFences } = await import('/src/world/Fences.ts');
    const fb = buildFences([{ style: 'picket', x0: 2.0, z0: 13, x1: 6.8, z1: 13 }], 7, (x, z) => lab.groundY(x, z)); lab.scene.add(fb.group);
    for (const c of fb.colliders) { const b = lab.collision.addBox(c.cx, c.cz, c.hx, c.hz, 0, 'fence'); b.top = c.top; }
    const x = 4.4, z = 31, hx = 1.6, hz = 0.5, h = 1.45; lab.collision.addCeiling(x, z, hx, hz, 0, h);
    const m = new three.Mesh(new three.BoxGeometry(hx * 2, 0.12, hz * 2), new three.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.9 })); m.position.set(x, lab.groundY(x, z) + h + 0.06, z); lab.scene.add(m);
    for (const px of [-1, 1]) { const post = new three.Mesh(new three.BoxGeometry(0.12, h, 0.12), m.material); post.position.set(x + px * (hx - 0.06), lab.groundY(x, z) + h / 2, z); lab.scene.add(post); }
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const strip = (n, files, label) => execFileSync('convert', [...files, '-resize', 'x300', '+append', '-gravity', 'NorthWest', '-pointsize', '20', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+8+8', label, '-quality', '84', resolve(out, `${n}.jpg`)]);
  const info = {};
  /** run a move: start at z0, `run` (shift + A held, side view), wait until `until` says go, then (if `space`) Space; five frames across the clip */
  const take = async (name, label, { z0, run, space, at }) => {
    const r = await page.evaluate(async ({ z0, run, space, at }) => {
      const S = window.__g, play = window.__lab.app.play, b = play.body; S.place(4.4, z0, 0, -Math.PI / 2);
      if (run) { S.key('KeyA', true); S.key('ShiftLeft', true); }
      S.step(600, () => play.player.z < at && !b.clips?.active);
      if (space) b.jumpQueued = true;
      S.step(space ? 2 : 240, () => !b.clips?.active); const c = b.clips?.active; const dur = c && b.move ? (await b.mocap.get(b.move.clip)).duration : 0;
      return { started: !!c, dur, z: play.player.z, speed: play.player.speed, why: b.move?.why ?? null };
    }, { z0, run, space, at });
    const files = [], gap = Math.max(6, Math.round((r.dur * 60) / 5));
    for (let i = 0; i < 5; i++) { await page.evaluate((n) => window.__g.step(n), i === 0 ? 3 : gap); files.push(await save(`${name}-${i}`)); }
    const end = await page.evaluate(() => { const S = window.__g, play = window.__lab.app.play; S.step(80); S.key('KeyA', false); S.key('ShiftLeft', false); S.step(30); return { z: play.player.z, x: play.player.x }; });
    info[name] = { ...r, endZ: end.z, endX: end.x }; strip(name, files, `${label}: ${r.why ?? 'no move'}, started at z ${r.z.toFixed(2)}, ended at z ${end.z.toFixed(2)}`);
  };
  await take('01-space-standing', 'Space standing still', { z0: 6, run: false, space: true, at: -1 });
  await take('02-space-running', 'Space running in the open', { z0: 15, run: true, space: true, at: 19 });
  await take('03-vault-picket', 'Space running at a picket fence (z 13)', { z0: 6, run: true, space: true, at: 12.0 });
  await take('04-duck-beam', 'running at a 1.45 m beam (z 31)', { z0: 24, run: true, space: false, at: 99 });
  writeFileSync(resolve(out, 'moves.json'), JSON.stringify({ info, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify(info, null, 1)); if (messages.length) console.log(messages.slice(0, 6).join('\n'));
});
