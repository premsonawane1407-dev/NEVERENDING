import { root, withPage } from './browser.mjs';
await withPage({ gpu: 'dgpu', width: 800, height: 450, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const out = await page.evaluate(async () => {
    const app = window.__lab.app; const g = await app.loader.model('hand'); g.updateMatrixWorld(true);
    const rows = []; let skinned = null; g.traverse((o) => { if (o.isBone) { const p = o.getWorldPosition(new o.position.constructor()); rows.push([o.name, +p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)]); } if (o.isSkinnedMesh) skinned = o; });
    const sc = []; g.traverse((o) => { if (o.name === 'Sketchfab_model' || o.name === 'Armature' || o.name === 'RootNode' || o.isSkinnedMesh) sc.push([o.name, o.scale.toArray().map((x) => +x.toFixed(3)), o.quaternion.toArray().map((x) => +x.toFixed(2))]); });
    const bb = new (g.position.constructor)(); skinned.geometry.computeBoundingBox(); const b = skinned.geometry.boundingBox;
    return { rows, sc, geomBounds: [b.min.toArray(), b.max.toArray()].map((a) => a.map((x) => +x.toFixed(3))), mat: { map: !!skinned.material.map, normal: !!skinned.material.normalMap, rough: skinned.material.roughness, metal: skinned.material.metalness, color: skinned.material.color.getHexString() } };
  });
  console.log(JSON.stringify(out.sc)); console.log('geom bounds', JSON.stringify(out.geomBounds), JSON.stringify(out.mat)); for (const r of out.rows) console.log(r.join('\t'));
  console.log(messages.length ? messages.join('\n') : 'console clean');
});
