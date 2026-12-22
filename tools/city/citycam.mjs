/**
 * Free-camera still of the streamed city (debug / look-dev): node tools/city/citycam.mjs out.png [--pos x,y,z --look x,y,z] [--fov 62] [--seed 7001] [--env dusk]
 *   default: bird's-eye 140 m above the spawn street looking straight down.  --eye 1.6  places the camera at ground height + eye above --pos x,_,z.
 *   --report  print a triangle / draw-call breakdown of what the streamer has loaded
 *   --flash off|on  --keep  (keep the Lab street's fog/flashlight as in play)   --js "code"  run JS before the shot (L = window.__lab, lab = app.lab)
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const out = resolve(root, a[0] ?? 'captures/city/cam.png'); mkdirSync(dirname(out), { recursive: true });
const pos = opt('--pos', null)?.split(',').map(Number), look = opt('--look', null)?.split(',').map(Number);
await withPage({ gpu: opt('--gpu', 'dgpu'), width: +opt('--w', 1600), height: +opt('--h', 900), query: '?nogui&nohud&fresh&world=city' + (opt('--seed', null) ? '&seed=' + opt('--seed') : '') + (opt('--env', null) ? '&env=' + opt('--env') : '') }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const info = await page.evaluate((o) => {
    const L = window.__lab, app = L.app, lab = app.lab, city = lab.city, sp = lab.spawn; app.paused = true; app.setFog(o.fog); lab.flashlight.setOn(o.flash === 'on');
    let p = o.pos ?? [sp.x, 140, sp.z], t = o.look ?? (o.pos ? [p[0] - Math.sin(sp.yaw) * 30, p[1] - 3, p[2] - Math.cos(sp.yaw) * 30] : [sp.x, 0, sp.z]);
    if (o.eye != null && o.pos) { p = [p[0], lab.groundY(p[0], p[2]) + o.eye, p[2]]; }
    city.preload(p[0], p[2]);
    if (o.js) new Function('L', 'lab', 'app', o.js)(L, lab, app);
    const cam = lab.camera; cam.fov = o.fov; cam.updateProjectionMatrix(); cam.position.set(p[0], p[1], p[2]);
    const dx = t[0] - p[0], dy = t[1] - p[1], dz = t[2] - p[2]; const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    cam.rotation.set(pitch, yaw, 0, 'YXZ'); if (Math.abs(pitch) > 1.5) cam.rotation.set(pitch, sp.yaw, 0, 'YXZ');
    for (let i = 0; i < 2; i++) { lab.update(0.016, 12); app.renderer.render(lab.scene, cam, 0.016, 12, true); }
    let report = null;
    if (o.report) {
      const groups = {}, top = []; const tris = (m) => { const g = m.geometry; const n = g.index ? g.index.count : g.getAttribute('position').count; return (n / 3) * (m.isInstancedMesh ? m.count : 1); };
      city.group.traverse((m) => { if (!m.isMesh) return; const t = tris(m), mat = m.material, mn = Array.isArray(mat) ? 'multi' : (mat.name || mat.type); const k = (m.isInstancedMesh ? 'instanced ' : 'mesh ') + (mat.map ? 'textured ' : '') + mn; const g = (groups[k] ??= { tris: 0, meshes: 0 }); g.tris += t; g.meshes++; top.push([Math.round(t), k]); });
      top.sort((x, y) => y[0] - x[0]); report = { groups: Object.entries(groups).sort((x, y) => y[1].tris - x[1].tris).slice(0, 14).map(([k, v]) => k + ': ' + Math.round(v.tris / 1000) + 'k tris in ' + v.meshes + ' meshes'), top: top.slice(0, 8) };
    }
    return { report, spawn: sp, stats: city.stats, units: city.unitCount, tris: app.renderer.gl.info.render.triangles, calls: app.renderer.gl.info.render.calls };
  }, { pos, look, fov: +opt('--fov', 62), fog: opt('--fog', 'medium'), flash: opt('--flash', 'off'), js: opt('--js', null), eye: opt('--eye', null) != null ? +opt('--eye') : null, report: a.includes('--report') });
  await page.waitForTimeout(300); await page.screenshot({ path: out });
  if (info.report) { console.log(info.report.groups.join('\n')); console.log('largest meshes', JSON.stringify(info.report.top)); delete info.report; }
  console.log('saved', out); console.log(JSON.stringify(info)); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 8).join('\n  ') : 'console: clean');
});
