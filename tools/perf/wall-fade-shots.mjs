/**
 * The camera fade near walls (characters/DitherFade.ts): her back to a wall, the wall moved in closer each time so the camera is pushed in on her, from behind.
 * node tools/perf/wall-fade-shots.mjs [outDir]   (E2E_SOFTWARE=1 without a GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/wall-fade'); mkdirSync(out, { recursive: true });
await withPage({ width: 1280, height: 720, query: '?world=lab&play&nogui&nohud&preset=low' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 600000 });
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play; app.paused = true; app.settings.camera.view = 'third'; play.input.locked = true; play.setPaused(false);
    const three = await import('/node_modules/.vite/deps/three.js');
    const lab = app.lab, wallMat = new three.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.95 });
    const S = window.__g = {
      step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); app.lab.update(1 / 60, app.time); } },
      png() { for (let i = 0; i < 3; i++) app.renderer.render(app.lab.scene, app.lab.camera, 1 / 60, app.time, true, play.overlay); return app.renderer.gl.domElement.toDataURL('image/png'); },
      wall: null, mesh: null,
      /** a wall `behind` m behind her (she stands at z = 18 facing +z) */
      setWall(behind) {
        if (this.wall) lab.collision.remove(this.wall); if (this.mesh) lab.scene.remove(this.mesh);
        const z = 18 - behind - 0.1; this.wall = lab.collision.addBox(4.4, z, 2.5, 0.1, 0, 'wall');
        this.mesh = new three.Mesh(new three.BoxGeometry(5, 3, 0.2), wallMat); this.mesh.position.set(4.4, lab.groundY(4.4, z) + 1.5, z); this.mesh.castShadow = this.mesh.receiveShadow = true; lab.scene.add(this.mesh);
      },
      place(a = 0.15, pitch = -0.08) { const p = play.player, b = play.body; p.teleport(4.4, 18, Math.PI, pitch); b.loco.reset(0); b.orbit.reset(); const an = b.figure.animator; if (an.planter) an.planter.active = false; this.step(120); p.yaw = Math.PI + a; p.pitch = pitch; this.step(60); },
      info() { const b = play.body, fig = b.figure, cam = lab.camera; return { fade: fig.fade.value, camToHer: Math.hypot(cam.position.x - play.player.x, cam.position.z - play.player.z) }; },
    };
    for (let i = 0; i < 400 && !play.body.figure; i++) { S.step(1); await new Promise((r) => setTimeout(r, 25)); }
    S.step(60);
  });
  const save = async (n) => { const u = await page.evaluate(() => window.__g.png()); const f = resolve(out, `${n}.png`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; };
  const files = [], info = [];
  for (const behind of [3, 1.2, 0.75, 0.5, 0.3]) {
    const i = await page.evaluate((behind) => { const S = window.__g; S.setWall(behind); S.place(); return S.info(); }, behind);
    info.push({ wallBehind: behind, ...i }); const f = await save(`wall-${behind}`);
    execFileSync('convert', [f, '-gravity', 'NorthWest', '-pointsize', '30', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+10+10', `wall ${behind} m behind her, drawn ${Math.round(i.fade * 100)}%`, f]); files.push(f);
  }
  execFileSync('convert', [...files, '-resize', 'x360', '+append', '-quality', '86', resolve(out, '01-wall-fade-behind.jpg')]);
  // before: she was drawn solid however close the camera came (and dropped only once it was inside her)
  const pairs = [];
  for (const behind of [0.75, 0.5]) {
    await page.evaluate((behind) => { const S = window.__g; S.setWall(behind); S.place(); window.__lab.app.play.body.figure.fade.value = 1; }, behind);
    const b = await save(`before-${behind}`); execFileSync('convert', [b, '-gravity', 'NorthWest', '-pointsize', '30', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+10+10', `before: wall ${behind} m behind, solid`, b]);
    const a = resolve(out, `wall-${behind}.png`); pairs.push(b, a);
  }
  execFileSync('convert', [...pairs, '-resize', 'x360', '+append', '-quality', '86', resolve(out, '02-before-after.jpg')]);
  writeFileSync(resolve(out, 'wall-fade.json'), JSON.stringify({ info, messages: messages.slice(0, 20) }, null, 2));
  console.log(JSON.stringify(info, null, 1)); if (messages.length) console.log(messages.slice(0, 8).join('\n'));
});
