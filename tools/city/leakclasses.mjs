/** Live object counts by class after each lap of a render-while-streaming walk (heap leak hunt).  PERF_PORT=5191 node tools/city/leakclasses.mjs */
import { withPage } from '../perf/browser.mjs';
await withPage({ gpu: 'dgpu', width: 960, height: 540, query: '?nogui&nohud&fresh&world=city', extraArgs: ['--js-flags=--expose-gc'] }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    const lab = window.__lab.app.lab; let mesh = null, inst = null, geo = null, mat = null, tex = null; lab.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; if (o.isInstancedMesh && !inst) inst = o; });
    if (mesh) { geo = mesh.geometry; mat = mesh.material; if (Array.isArray(mat)) mat = mat[0]; tex = mat.map ?? null; }
    window.__protos = { Mesh: Object.getPrototypeOf(mesh), InstancedMesh: inst ? Object.getPrototypeOf(inst) : null, Group: Object.getPrototypeOf(lab.city.group), BufferGeometry: Object.getPrototypeOf(geo), BufferAttribute: Object.getPrototypeOf(geo.getAttribute('position')), Material: Object.getPrototypeOf(Object.getPrototypeOf(mat)), Float32Array: Float32Array.prototype, Uint16Array: Uint16Array.prototype, Uint32Array: Uint32Array.prototype, Texture: tex ? Object.getPrototypeOf(tex) : null, Object3D: Object.getPrototypeOf(Object.getPrototypeOf(lab.city.group)), Matrix4: Object.getPrototypeOf(lab.camera.matrix), Vector3: Object.getPrototypeOf(lab.camera.position), Array: Array.prototype, Map: Map.prototype, Set: Set.prototype, Function: Function.prototype };
  });
  const count = async (name) => { const { result: p } = await cdp.send('Runtime.evaluate', { expression: `window.__protos[${JSON.stringify(name)}]` }); if (!p.objectId) return null; const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: p.objectId });
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function(){ let b = 0; for (const o of this) if (o && o.byteLength !== undefined && o.buffer) b += o.byteLength; return [this.length, b]; }', returnByValue: true }); await cdp.send('Runtime.releaseObject', { objectId: objects.objectId }); return result.value; };
  const names = ['Mesh', 'InstancedMesh', 'Group', 'Object3D', 'BufferGeometry', 'BufferAttribute', 'Float32Array', 'Uint16Array', 'Uint32Array', 'Material', 'Texture', 'Matrix4', 'Vector3', 'Map', 'Set'];
  const snap = async () => { await page.evaluate(() => { gc(); gc(); }); const o = {}; for (const n of names) o[n] = await count(n); return o; };
  const lap = () => page.evaluate(() => { const app = window.__lab.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; const dx = -Math.sin(0.5), dz = -Math.cos(0.5);
    for (let i = 0; i < 60; i++) { const k = i < 30 ? i : 59 - i; const x = sp.x + dx * 10 * k, z = sp.z + dz * 10 * k; lab.camera.position.set(x, lab.groundY(x, z) + 1.45, z); for (let u = 0; u < 12; u++) city.update(x, z, 5); if (i % 10 === 0) app.still(12); } while (city.stats.queued > 0) city.update(sp.x, sp.z, 50); });
  await lap(); const a = await snap(); await lap(); await lap(); const b = await snap();
  console.log('class'.padEnd(16), 'after lap1'.padStart(20), 'after lap3'.padStart(20), '   growth');
  for (const n of names) { const x = a[n], y = b[n]; if (!x || !y) { console.log(n.padEnd(16), 'n/a'); continue; } console.log(n.padEnd(16), `${x[0]} (${(x[1] / 1048576).toFixed(1)} MB)`.padStart(20), `${y[0]} (${(y[1] / 1048576).toFixed(1)} MB)`.padStart(20), `   ${y[0] - x[0] >= 0 ? '+' : ''}${y[0] - x[0]} objs ${((y[1] - x[1]) / 1048576).toFixed(1)} MB`); }
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
