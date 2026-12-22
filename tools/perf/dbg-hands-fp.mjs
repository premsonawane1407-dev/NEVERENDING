/** Inspect the first-person hands model (meshes, skin colours, which bones each mesh uses, rest-pose geometry of the right hand):  PERF_PORT=5192 node tools/perf/dbg-hands-fp.mjs [model=hands_fp] */
import { withPage } from './browser.mjs';
const model = process.argv[2] ?? 'hands_fp';
await withPage({ gpu: 'dgpu', width: 800, height: 450, query: '?nogui&nohud&fresh' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate(async (model) => {
    const app = window.__lab.app, m = await app.loader.model(model); const THREE = Object.getPrototypeOf(m.position).constructor; m.updateMatrixWorld(true);
    const v = (o) => o.getWorldPosition(new THREE()).toArray().map((x) => +x.toFixed(4)); const out = { meshes: [], bones: {}, rootScale: m.scale.toArray() };
    const bones = new Map(); m.traverse((o) => { if (o.isBone) bones.set(o.name, o); });
    m.traverse((o) => { if (!o.isSkinnedMesh) return; const g = o.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), names = o.skeleton.bones.map((b) => b.name), hist = {}; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      const p = new THREE(); for (let i = 0; i < si.count; i++) { let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } } const n = names[best]; hist[n] = (hist[n] ?? 0) + 1; o.getVertexPosition(i, p); p.applyMatrix4(o.matrixWorld); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.getComponent(a)); hi[a] = Math.max(hi[a], p.getComponent(a)); } }
      out.meshes.push({ name: o.name, mat: o.material.name, color: o.material.color.toArray().map((x) => +x.toFixed(2)), verts: si.count, lo: lo.map((x) => +x.toFixed(3)), hi: hi.map((x) => +x.toFixed(3)), top: Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 6), skeletonBones: names.length }); });
    for (const n of bones.keys()) if (/R(_end)?_\d+$/.test(n) && /(hand|palm|f_|thumb|forearm)/.test(n)) out.bones[n] = v(bones.get(n));
    const idx = bones.get('f_index01R_027'); out.indexLocalQuat = idx?.quaternion.toArray().map((x) => +x.toFixed(4)); out.indexChildPos = idx?.children[0]?.position.toArray().map((x) => +x.toFixed(4));
    return out;
  }, model);
  console.log(JSON.stringify(r.meshes, null, 1)); console.log('root scale', r.rootScale, 'index local quat', r.indexLocalQuat, 'index child offset', r.indexChildPos); console.log(Object.entries(r.bones).map(([k, p]) => `${k.padEnd(28)} ${p.join(', ')}`).join('\n'));
});
