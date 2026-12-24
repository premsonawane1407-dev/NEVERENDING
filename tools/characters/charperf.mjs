/**
 * What does a rigged, soft-tissue character cost in the streamed street?   node tools/characters/charperf.mjs [huntress_hunter|huntress_chainsaw|huntress_calm|huntress_crying] [--frames 240]
 * CPU: milliseconds per `CharacterModel.update` (animator + gait + correctives + springs), standing and walking, with the soft-tissue layer on and off.
 * Render: wall-clock milliseconds per full frame (gl.finish after each) with the character visible and hidden, at 4 m (LOD0) and 40 m (LOD2).
 * Headless Chromium on this machine's dedicated GPU: the numbers are comparisons, not a promise for the player's laptop.
 */
import { withPage } from '../perf/browser.mjs';
const a = process.argv.slice(2), name = a.find((x) => x.startsWith('huntress_')) ?? 'huntress_hunter', N = a.includes('--frames') ? +a[a.indexOf('--frames') + 1] : 240;
await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: '?nogui&nohud&fresh&world=city' + (a.includes('--nocharlook') ? '&nocharlook' : '') }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate(async ({ name, N }) => {
    const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.setFog('medium'); app.lab.flashlight.setOn(true);
    const sp = app.lab.spawn; app.lab.city.preload(sp.x, sp.z); play.enter(); play.setPaused(false); play.player.teleport(sp.x, sp.z, sp.yaw, 0.02); play.update(1 / 60);
    const out = { name };
    const t0 = performance.now(); await app.showCharacter(name, 4.2); out.loadMs = +(performance.now() - t0).toFixed(0);
    const m = app.stage.current, cam = app.lab.camera, anim = m.animator, soft = m.soft; out.soft = !!soft; out.bakeMs = soft?.bakeMs ?? null; out.correctives = soft?.driver?.samples.length ?? 0;
    const cpu = (speed, withSoft) => { m.soft = withSoft ? soft : null; anim.speed = speed; for (let i = 0; i < 60; i++) m.update(cam, 1 / 60); const t = performance.now(); for (let i = 0; i < N; i++) m.update(cam, 1 / 60); return +((performance.now() - t) / N).toFixed(3); };
    out.cpuMs = { standing_soft: cpu(0, true), standing_plain: cpu(0, false), walking_soft: cpu(0.9, true), walking_plain: cpu(0.9, false) }; m.soft = soft; anim.speed = 0.9;
    const gl = document.querySelector('canvas').getContext('webgl2'); const frame = () => { m.update(cam, 1 / 60); app.lab.update(0.016, 12); app.renderer.render(app.lab.scene, cam, 0.016, 12, true, play.view); gl?.finish?.(); };
    const wall = (visible) => { m.root.visible = visible; for (let i = 0; i < 20; i++) frame(); const t = performance.now(); for (let i = 0; i < N / 2; i++) frame(); return +((performance.now() - t) / (N / 2)).toFixed(2); };
    out.frameMs = { near_visible: wall(true), near_hidden: wall(false) };
    m.root.visible = true; app.stage.place(sp.x - Math.sin(sp.yaw) * 40, app.lab.groundY(sp.x, sp.z), sp.z - Math.cos(sp.yaw) * 40, cam.position.clone().set(sp.x, 0, sp.z)); out.frameMs.far_visible = wall(true); out.frameMs.far_hidden = wall(false);
    out.triangles = m.triangles; return out;
  }, { name, N });
  console.log(JSON.stringify(r, null, 1)); console.log(messages.length ? 'console:\n  ' + messages.slice(0, 6).join('\n  ') : 'console: clean');
});
