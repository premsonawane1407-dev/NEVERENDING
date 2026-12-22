/**
 * Look-dev for an ingested model: places each named model on the ground near the spawn, prints its bounding box and renders four views (looking at it from +z, -z, +x, -x).
 *   PERF_PORT=5191 node tools/city/modelview.mjs out_prefix model_a [model_b ...] [--scale 1] [--dist 28]
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const flags = new Set(['--scale', '--dist']); const rest = a.filter((x, i) => !x.startsWith('--') && !flags.has(a[i - 1]));
const prefix = resolve(root, rest[0] ?? 'captures/city/mv'); mkdirSync(dirname(prefix), { recursive: true }); const names = rest.slice(1);
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const infos = await page.evaluate(async (o) => {
    const L = window.__lab, app = L.app, lab = app.lab, sp = lab.spawn; app.paused = true; app.setFog('light'); lab.flashlight.setOn(false); lab.city.preload(sp.x, sp.z);
    const out = {}; const THREE = lab.scene.constructor && null;
    for (const [i, n] of o.names.entries()) {
      const m = await lab.loader.model(n); const box = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; m.scale.setScalar(o.scale); m.updateMatrixWorld(true);
      m.traverse((c) => { if (!c.isMesh) return; c.geometry.computeBoundingBox(); const b = c.geometry.boundingBox.clone().applyMatrix4(c.matrixWorld); for (let k = 0; k < 3; k++) { box.min[k] = Math.min(box.min[k], [b.min.x, b.min.y, b.min.z][k]); box.max[k] = Math.max(box.max[k], [b.max.x, b.max.y, b.max.z][k]); } });
      const cx = (box.min[0] + box.max[0]) / 2, cz = (box.min[2] + box.max[2]) / 2; const px = sp.x + 60 + i * 0, pz = sp.z - 80 + i * 0;   // an open area is not guaranteed; the model sits on its own ground disc below
      m.position.set(-cx + px, 0, -cz + pz); m.position.y = lab.groundY(px, pz) - box.min[1]; lab.scene.add(m); out[n] = { size: box.max.map((v, k) => +(v - box.min[k]).toFixed(2)), min: box.min.map((v) => +v.toFixed(2)), at: [px, lab.groundY(px, pz), pz] };
      out[n].obj = m.uuid; window.__mv = window.__mv || {}; window.__mv[n] = { m, px, pz, h: box.max[1] - box.min[1], w: Math.max(box.max[0] - box.min[0], box.max[2] - box.min[2]) };
    }
    return out;
  }, { names, scale: +opt('--scale', 1) });
  for (const n of names) {
    console.log(n, JSON.stringify({ size: infos[n].size, min: infos[n].min }));
    for (const [k, v] of Object.entries({ pz: [0, 1], nz: [0, -1], px: [1, 0], nx: [-1, 0] })) {
      await page.evaluate((arg) => {
        const L = window.__lab, app = L.app, lab = app.lab, e = window.__mv; for (const k in e) e[k].m.visible = k === arg.n; const { px, pz, h, w } = e[arg.n]; const gy = lab.groundY(px, pz), d = Math.max(w * 1.6, +arg.dist);
        const cam = lab.camera; cam.fov = 45; cam.updateProjectionMatrix(); cam.position.set(px + arg.v[0] * d, gy + h * 0.55 + 3, pz + arg.v[1] * d); const dx = px - cam.position.x, dy = gy + h * 0.45 - cam.position.y, dz = pz - cam.position.z;
        cam.rotation.set(Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(-dx, -dz), 0, 'YXZ'); for (let i = 0; i < 2; i++) { lab.update(0.016, 12); app.renderer.render(lab.scene, cam, 0.016, 12, true); }
      }, { n, v, dist: +opt('--dist', 28) });
      await page.waitForTimeout(150); await page.screenshot({ path: `${prefix}_${n}_${k}.png` });
    }
  }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
