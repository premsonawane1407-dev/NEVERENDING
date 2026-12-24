/**
 * Where do the draw calls go?  PERF_PORT=5192 node tools/city/drawprof.mjs [--poses N] [--seed 7001]
 * Walks to several viewpoints (the spawn street plus streets across the city), renders a frame at each and reports, per category:
 * visible draw calls, triangles, and the passes (main / shadow / overlay) as counted by three's renderer.info.
 */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: '?nogui&nohud&fresh&world=city' + (opt('--seed', null) ? '&seed=' + opt('--seed') : '') }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const res = await page.evaluate((n) => {
    const L = window.__lab, app = L.app, lab = app.lab, city = lab.city, gl = app.renderer.gl, sp = lab.spawn; app.paused = true;
    const play = app.play; play.enter(); play.setPaused(false);
    const poses = [[0, 0, 0], [180, -60, 1.0], [-250, 140, 2.2], [330, 260, 0.4], [-120, -330, 3.6], [90, 410, 5.2], [-380, -40, 1.5], [450, -300, 4.1]].slice(0, n);
    const out = [];
    const cat = (o) => { let p = o, unit = ''; while (p) { if (/^[elfncw]:/.test(p.name)) { unit = p.name[0]; break; } p = p.parent; } const nm = o.name || '';
      if (/^pack:/.test(nm)) return 'props pack'; if (/^car:/.test(nm)) return 'cars (instanced)'; if (/^pine:/.test(nm)) return 'pines'; if (/^coll:/.test(nm)) return 'collection trees'; if (/^g-/.test(nm)) return 'ground cover'; if (/^tree:/.test(nm)) return unit === 'w' ? 'woods trees (proc/scanned)' : 'lot trees';
      if (unit) return { e: 'street surface', l: 'lots (houses, fences, props, cars, bushes)', f: 'poles / wires / lamps', n: 'junctions', c: 'lawn chunks', w: 'woods (bushes, other)' }[unit]; return 'other (sky, view-model, atmosphere ...)'; };
    for (const [dx, dz, yaw] of poses) {
      const x = sp.x + dx, z = sp.z + dz; city.preload(x, z); for (const r of city.recs.values()) r.unit.tick?.(x, z); city.group.updateMatrixWorld(true);
      play.player.teleport(x, z, yaw, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60);
      // per render call
      const passes = []; const orig = gl.render.bind(gl); gl.info.autoReset = false; gl.info.reset();
      gl.render = (sc, cam) => { const c0 = gl.info.render.calls, t0 = gl.info.render.triangles; orig(sc, cam); passes.push({ what: `${sc.name || sc.type}`, calls: gl.info.render.calls - c0, tris: gl.info.render.triangles - t0 }); };
      app.still(12); gl.render = orig; gl.info.autoReset = true;
      // visible renderables by category (main camera frustum)
      const cam = lab.camera; cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      // frustum planes (Gribb-Hartmann) from projection * view, then a sphere test per renderable (what three's frustum culling does)
      const pm = cam.projectionMatrix.elements, vm = cam.matrixWorldInverse.elements, M = new Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let sum = 0; for (let k = 0; k < 4; k++) sum += pm[k * 4 + r] * vm[c * 4 + k]; M[c * 4 + r] = sum; }
      const planes = []; for (const [sg, row] of [[1, 0], [-1, 0], [1, 1], [-1, 1], [1, 2], [-1, 2]]) { const a = M[3] + sg * M[row], b = M[7] + sg * M[row + 4], c = M[11] + sg * M[row + 8], d = M[15] + sg * M[row + 12], l = Math.hypot(a, b, c); planes.push([a / l, b / l, c / l, d / l]); }
      const inView = (o) => { const g = o.geometry; if (o.frustumCulled === false) return true; if (!g.boundingSphere) g.computeBoundingSphere(); const bs = o.isInstancedMesh ? (o.boundingSphere ?? (o.computeBoundingSphere(), o.boundingSphere)) : g.boundingSphere; if (!bs) return true; const e = o.matrixWorld.elements, c = bs.center, wx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], wy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], wz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14], sc = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])), r = bs.radius * sc; for (const pl of planes) if (pl[0] * wx + pl[1] * wy + pl[2] * wz + pl[3] < -r) return false; return true; };
      const subs = {}; const cats = {}; const add = (k, calls, tris, caster, o) => { if (o && /^(lots|poles|woods \(bushes)/.test(k)) { const m = Array.isArray(o.material) ? o.material.map((q) => q.name || q.type).join('+') : (o.material.name || o.material.type); const key = k.split(' ')[0] + ' | ' + (o.isInstancedMesh ? 'inst ' : o.isSkinnedMesh ? 'skin ' : 'mesh ') + m + (o.name ? ' [' + o.name + ']' : ''); const q = (subs[key] ??= { calls: 0, tris: 0 }); q.calls += calls; q.tris += tris; } const c = (cats[k] ??= { calls: 0, tris: 0, casters: 0 }); c.calls += calls; c.tris += tris; if (caster) c.casters += calls; };
      lab.scene.traverseVisible((o) => {
        if (!(o.isMesh || o.isInstancedMesh || o.isPoints || o.isLine || o.isSprite)) return; const g = o.geometry; if (!g) return; if (o.isInstancedMesh && o.count === 0) return; if (!inView(o)) return; if (!inView(o)) return;
        const groups = Array.isArray(o.material) ? Math.max(1, g.groups.length || 1) : 1; const per = g.index ? g.index.count / 3 : g.getAttribute('position') ? g.getAttribute('position').count / 3 : 0; const inst = o.isInstancedMesh ? o.count : 1;
        add(cat(o), groups, per * inst, o.castShadow, o);
      });
      out.push({ pose: [dx, dz, yaw], passes, cats, subs, info: { calls: passes.reduce((s, p) => s + p.calls, 0), tris: passes.reduce((s, p) => s + p.tris, 0) } });
    }
    return out;
  }, +opt('--poses', 6));
  const tot = {}; for (const r of res) { console.log(`\npose ${JSON.stringify(r.pose)}  total calls ${r.info.calls}  tris ${(r.info.tris / 1e6).toFixed(2)} M   passes: ` + r.passes.map((p) => `${p.what}=${p.calls}/${(p.tris / 1000).toFixed(0)}k`).join('  '));
    for (const [k, v] of Object.entries(r.cats).sort((x, y) => y[1].calls - x[1].calls)) { console.log(`   ${k.padEnd(44)} ${String(v.calls).padStart(4)} draws  ${(v.tris / 1000).toFixed(0).padStart(6)}k tris  (${v.casters} cast shadows)`); const t = (tot[k] ??= { calls: 0, tris: 0, casters: 0 }); t.calls += v.calls; t.tris += v.tris; t.casters += v.casters; } }
  const subTot = {}; for (const r of res) for (const [k, v] of Object.entries(r.subs)) { const t = (subTot[k] ??= { calls: 0, tris: 0 }); t.calls += v.calls; t.tris += v.tris; }
  console.log('\n== lots / poles / woods-other draws by material (avg per pose) =='); for (const [k, v] of Object.entries(subTot).sort((x, y) => y[1].calls - x[1].calls).slice(0, 34)) console.log(`${(v.calls / res.length).toFixed(1).padStart(6)} draws ${(v.tris / res.length / 1000).toFixed(0).padStart(5)}k tris  ${k.slice(0, 110)}`);
  console.log('\n== average over poses (visible draws before shadows) =='); for (const [k, v] of Object.entries(tot).sort((x, y) => y[1].calls - x[1].calls)) console.log(`${k.padEnd(44)} ${(v.calls / res.length).toFixed(0).padStart(5)} draws  ${(v.tris / res.length / 1000).toFixed(0).padStart(6)}k tris  ${(v.casters / res.length).toFixed(0)} casters`);
  console.log(messages.length ? 'console:\n  ' + messages.slice(0, 5).join('\n  ') : 'console: clean');
});
