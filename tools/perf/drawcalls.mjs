/**
 * Draw calls and triangles of the scene pass where the game is played now (stage 8 of docs/EXPANSION/PLAN.md): the street at the start,
 * inside a furnished house, and at the story's houses. Counts, not timings, so it means the same with no GPU. Breaks the scene down by
 * what draws: per top-level group, the meshes visible and the materials they use.
 *   node tools/perf/drawcalls.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from './browser.mjs';
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=high&fresh&hunt=0&scares=0&explore=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.story, null, { timeout: 900000 });
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true; play.input.locked = true; play.setPaused(false);
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const gl = app.renderer.gl, rbd = gl.renderBufferDirect.bind(gl); let tally = null;
    gl.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      if (tally) { let q = object, path = []; while (q && q.parent) { if (q.name) path.unshift(q.name.replace(/[-0-9:.,_#]+/g, '#')); q = q.parent; } const k = (camera.isOrthographicCamera || camera.isPerspectiveCamera && camera !== lab.camera ? 'shadow/' : '') + path.slice(0, 3).join('/'); tally[k] = (tally[k] ?? 0) + 1; }
      return rbd(camera, scene, geometry, material, object, group);
    };
    const measure = (name) => {
      tally = {}; app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.overlay); const s = { ...app.renderer.lastScene }; const calls = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 16); tally = null;
      const by = {}; lab.camera.updateMatrixWorld();
      for (const top of lab.scene.children) { let m = 0, mats = new Set(); top.traverseVisible((o) => { if (o.isMesh || o.isInstancedMesh || o.isPoints || o.isLine) { m++; (Array.isArray(o.material) ? o.material : [o.material]).forEach((x) => mats.add(x)); } }); if (m) by[top.name || top.type] = (by[top.name || top.type] ?? 0) + m; }
      const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const kinds = {}; const city = lab.scene.children.find((c) => c.name === 'city');
      if (city) city.traverseVisible((o) => { if (!(o.isMesh || o.isInstancedMesh)) return; let q = o; const path = []; while (q && q !== city) { if (q.name) path.unshift(q.name.replace(/[0-9:._-]+$/g, '').replace(/[0-9]+/g, '#')); q = q.parent; } const k = path.slice(0, 2).join('/') || o.name || 'unnamed'; kinds[k] = (kinds[k] ?? 0) + 1; });
      const cityTop = Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 14);
      return { name, calls: s.calls, tris: s.triangles, top, cityTop, by: calls };
    };
    const out = []; step(60); out.push(measure('street at the start'));
    const S = app.story.story, p = play.player;
    for (const [name, h] of [["her house (inside)", S.her], ["Marlowe's (inside)", S.marlowes], ['place D (inside)', S.hideout]]) {
      if (!h) continue; p.teleport(h.x, h.z, p.yaw, 0); play.body.fresh = true;
      for (let i = 0; i < 300; i++) { step(2); await new Promise((r) => setTimeout(r, 20)); }
      out.push(measure(name));
    }
    return out;
  });
  for (const m of r) console.log(`${m.name}: ${m.calls} draw calls, ${(m.tris / 1000).toFixed(0)}k triangles | meshes by group: ${m.top.map(([k, v]) => `${k} ${v}`).join(', ')}\n   calls by: ${m.by.map(([k, v]) => `${k} ${v}`).join(', ')}`);
});
