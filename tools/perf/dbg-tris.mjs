import { withPage } from './browser.mjs';
await withPage({ gpu: 'dgpu', width: 640, height: 360, query: '?nogui&nohud&fresh' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const scene = window.__lab.app.lab.scene; const rows = [];
    scene.traverse((o) => { if (!o.isMesh) return; const g = o.geometry; const t = (g.index ? g.index.count : g.attributes.position.count) / 3; const n = o.isInstancedMesh ? o.count : 1; rows.push({ name: o.type + ':' + (o.material.type || '') + ':' + (o.material.map ? 'map' : '') + (o.material.vertexColors ? 'vc' : '') + ':' + g.attributes.position.count, tri: t * n, inst: n, shadow: o.castShadow }); });
    rows.sort((a, b) => b.tri - a.tri); const total = rows.reduce((s, r) => s + r.tri, 0);
    return { total, meshes: rows.length, top: rows.slice(0, 22), shadowTri: rows.filter((r) => r.shadow).reduce((s, r) => s + r.tri, 0) };
  });
  console.log('total tris', r.total, 'meshes', r.meshes, 'shadow-casting tris', r.shadowTri);
  for (const x of r.top) console.log(String(x.tri).padStart(8), 'x' + x.inst, x.name, x.shadow ? 'S' : '');
});
