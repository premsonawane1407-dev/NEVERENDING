/** Every ground mesh under (x, z), top to bottom, next to the sampled ground height.  PERF_PORT=5192 node tools/city/groundhits.mjs 47.1,5.8 40.2,18.4 ... */
import { withPage } from '../perf/browser.mjs';
const pts = process.argv.slice(2).map((s) => s.split(',').map(Number));
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const res = await page.evaluate((pts) => {
    const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; city.preload(sp.x, sp.z); const V3 = lab.camera.position.constructor, rc = lab.downRay, gs = { y: 0, surface: '' }; const out = [];
    for (const [x, z] of pts) { city.preload(x, z); city.group.updateMatrixWorld(true); lab.ground.sample(x, z, gs); rc.set(new V3(x, 300, z), new V3(0, -1, 0)); const hits = rc.intersectObjects(city.group.children.filter((c) => /^[enc]:/.test(c.name)), true);
      const kind = (m) => (m === city.mats.asphalt ? 'asphalt' : m === city.mats.concrete ? 'concrete' : m === city.mats.grass ? 'grass' : 'other');
      let p = null; out.push({ at: [x, z], sample: +gs.y.toFixed(3), surface: gs.surface, hits: hits.map((h) => { let g = h.object; while (g && !/^[enc]:/.test(g.name)) g = g.parent; return `${g ? g.name : '?'} ${kind(h.object.material)} y=${h.point.y.toFixed(3)} ny=${h.face ? h.face.normal.y.toFixed(2) : '?'}`; }) }); void p; }
    return out;
  }, pts);
  for (const r of res) console.log(JSON.stringify(r.at), 'sample', r.sample, r.surface, '\n   ' + r.hits.join('\n   ')); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
