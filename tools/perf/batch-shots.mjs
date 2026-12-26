/**
 * The draw-call batching of stage 8 (src/city/TreeLod.ts TreePool, src/city/CityBatch.ts) must not change the picture. Renders the same
 * views with the batching on (and the street again after going 450 m off and back, so its houses sit in space freed by others) and with `?batch=0` (every street and woods square on its own, as before), by day and by night, and compares
 * them pixel by pixel. Writes the PNGs side by side and the draw calls of each.
 *   node tools/perf/batch-shots.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from './browser.mjs';

const out = resolve(root, process.argv[2] ?? 'captures/batch'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const VIEWS = ['street', 'behind', 'left', 'right', 'woods', 'marlowes', 'return'];
const shots = {};
for (const env of ['day', 'night']) for (const batch of ['1', '0']) {
  await withPage({ width: 960, height: 540, query: `?world=city&play&nogui&nohud&preset=high&fresh&hunt=0&scares=0&explore=0&env=${env}&rain=0&batch=${batch}` }, async (page) => {
    await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
    const r = await page.evaluate(async (VIEWS) => {
      const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; play.input.locked = true; play.setPaused(false);
      const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
      const settle = async () => { for (let i = 0; i < 200; i++) { step(2); await new Promise((r) => setTimeout(r, 15)); } };
      const p = play.player, x0 = p.x, z0 = p.z, out = {};
      const shot = (name) => { app.time = 1000; step(1); app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); out[name] = { png: app.renderer.gl.domElement.toDataURL('image/png'), calls: app.renderer.lastScene.calls, tris: app.renderer.lastScene.triangles }; };
      await settle(); const y0 = p.yaw;
      for (const [name, dy] of [['street', 0], ['behind', Math.PI], ['left', Math.PI / 2], ['right', -Math.PI / 2]]) { p.yaw = y0 + dy; p.pitch = 0.05; step(2); shot(name); }
      // the edge of the woods nearest the start, and Marlowe's from the road
      const S = app.story.story;
      const woods = [...lab.scene.getObjectByName('city').children].find((c) => c.name?.startsWith('w'));
      if (woods) { p.teleport(woods.position.x + 24, woods.position.z + 24, 0.7, 0); play.body.fresh = true; await settle(); p.pitch = 0.08; shot('woods'); }
      if (S.marlowes) { const h = S.marlowes; p.teleport(h.x + 14, h.z + 14, Math.atan2(14, 14), 0); play.body.fresh = true; await settle(); p.yaw = Math.atan2(14, 14); p.pitch = 0.05; step(2); shot('marlowes'); }
      // back at the start after going 450 m off and back: the streets there are rebuilt into the space freed by the ones on the way
      for (const [dx, dz] of [[450, 0], [450, 450], [0, 450], [0, 0]]) { p.teleport(x0 + dx, z0 + dz, y0, 0); play.body.fresh = true; lab.city.preload(x0 + dx, z0 + dz); step(4); }
      await settle(); p.yaw = y0; p.pitch = 0.05; step(2); shot('return');
      return out;
    }, VIEWS);
    shots[`${env}-${batch}`] = r;
    for (const [v, s] of Object.entries(r)) { writeFileSync(resolve(out, `${env}-${v}-${batch === '1' ? 'batched' : 'separate'}.png`), Buffer.from(s.png.split(',')[1], 'base64')); }
  });
}
// compare in a page (canvas decodes the PNGs)
await withPage({ width: 200, height: 200, query: '?world=lab&nogui' }, async (page) => {
  for (const env of ['day', 'night']) for (const v of VIEWS) {
    const a = shots[`${env}-1`]?.[v], b = shots[`${env}-0`]?.[v]; if (!a || !b) { check(false, `${env} ${v}: both shots taken`); continue; }
    const d = await page.evaluate(async ([pa, pb]) => {
      const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; });
      const [ia, ib] = await Promise.all([load(pa), load(pb)]); const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height; const g = c.getContext('2d');
      g.drawImage(ia, 0, 0); const A = g.getImageData(0, 0, c.width, c.height).data; g.drawImage(ib, 0, 0); const B = g.getImageData(0, 0, c.width, c.height).data;
      let sum = 0, big = 0; for (let i = 0; i < A.length; i += 4) { const e = (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2])) / 3; sum += e; if (e > 24) big++; }
      return { mean: sum / (A.length / 4), big: big / (A.length / 4) };
    }, [a.png, b.png]);
    console.log(`${env} ${v}: calls ${b.calls} -> ${a.calls}, triangles ${(b.tris / 1000).toFixed(0)}k -> ${(a.tris / 1000).toFixed(0)}k, mean difference ${d.mean.toFixed(2)}/255, pixels changed ${(d.big * 100).toFixed(2)}%`);
    check(d.mean < 1.5 && d.big < 0.01, `${env} ${v}: the same picture with the batching`);
  }
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
