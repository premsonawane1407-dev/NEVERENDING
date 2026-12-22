/** Where does the volumetric torch beam start and point?  PERF_PORT=5191 node tools/city/beamprobe.mjs [x,z,yaw] [pitch] */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2); const at = (a[0] ?? '273,-11.5,-1.396').split(',').map(Number); const pitch = +(a[1] ?? 0.02);
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  await page.evaluate(([at, pitch]) => {
    const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(true); app.lab.city.preload(at[0], at[1]);
    play.enter(); play.setPaused(false); play.player.teleport(at[0], at[1], at[2], pitch); play.motion.reset(); play.loop.reset(); for (let i = 0; i < 90; i++) play.update(1 / 60);
  }, [at, pitch]);
  await page.waitForTimeout(1200);
  const r = await page.evaluate(([at, pitch]) => {
    const L = window.__lab, app = L.app; app.still(12);
    const lab = app.lab, cam = lab.camera; cam.updateMatrixWorld(true); lab.scene.updateMatrixWorld(true);
    const f = lab.atmosphere.flash, sp = lab.flashlight.light; const V = cam.position.constructor; const fw = new V(); cam.getWorldDirection(fw);
    const proj = (p) => { const q = new V(p.x, p.y, p.z).project(cam); return [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(4)]; };
    const aim = new V(f.position.x + f.direction.x * 8, f.position.y + f.direction.y * 8, f.position.z + f.direction.z * 8);
    const rel = (p) => { const q = new V(p.x, p.y, p.z); cam.worldToLocal(q); return [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3)]; };
    const d = new V(f.direction.x, f.direction.y, f.direction.z); const dl = d.clone().transformDirection(cam.matrixWorldInverse);
    const gp = lab.flashlight.group, hp = app.play.view.headPos; const lp = sp.position, tp = sp.target.position; const r3 = (v) => [v.x, v.y, v.z].map((n) => +n.toFixed(3));
    return { groupLocal: r3(gp.position), groupScale: r3(gp.scale), viewHeadPos: r3(hp), spotLocal: r3(lp), targetLocal: r3(tp), targetParent: sp.target.parent === gp, camScale: r3(cam.scale), camParent: cam.parent ? cam.parent.type : null, fov: cam.fov, aspect: +cam.aspect.toFixed(3), camPos: [cam.position.x, cam.position.y, cam.position.z].map((v) => +v.toFixed(2)), camFwd: [fw.x, fw.y, fw.z].map((v) => +v.toFixed(3)),
      apexWorld: [f.position.x, f.position.y, f.position.z].map((v) => +v.toFixed(2)), apexInCamSpace: rel(f.position), apexNDC: proj(f.position), dirWorld: [f.direction.x, f.direction.y, f.direction.z].map((v) => +v.toFixed(3)), dirInCamSpace: [dl.x, dl.y, dl.z].map((v) => +v.toFixed(3)),
      aim8mNDC: proj(aim), spotVisible: sp.visible, flashWeight: f.weight, flashRange: f.range, flashOuter: +f.outerAngle.toFixed(3), flashlightIsChildOfCamera: lab.flashlight.group.parent === cam, quality: lab.atmosphere.stats };
  }, [at, pitch]);
  console.log(JSON.stringify(r, null, 1)); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 5).join('\n  ') : 'console: clean');
});
