/**
 * The street scares in the real game (to-do item 3): a long walk through the streamed city in New game's hunt, stepped at 60 Hz without waiting for the clock,
 * on each difficulty. Checks: several scares in ten minutes, never the same kind twice in a row, NO frame with a scare running while she is out there,
 * she is never placed in view and never removed in view, she never stands inside a solid, and the cost of the first frame of each scare.
 *   node tools/hunt/scares-e2e.mjs [--minutes 10] [--levels easy,normal,difficult,extreme] [--env night]
 * Not yet run on the owner's machine (written in a cloud session without a browser): the first run may need small fixes.
 */
import { root, withPage } from '../perf/browser.mjs';

process.env.PERF_PORT ??= '5193'; process.env.PERF_NO_HMR = '1'; void root;
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const minutes = +arg('minutes', '10'), levels = arg('levels', 'easy,normal,difficult,extreme').split(','), env = arg('env', 'night');
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failed++; };

for (const lvl of levels) await withPage({ gpu: 'igpu', width: 1280, height: 720, query: `?nogui&nohud&fresh&world=city&hunt&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.hunt && window.__lab.app.hunt.scares, null, { timeout: 240000 });
  const r = await page.evaluate(async ({ lvl, minutes }) => {
    const app = window.__lab.app, lab = app.lab, play = app.play, H = app.hunt, h = H.hunt, S = H.scares, D = S.director, col = lab.collision, world = lab.city.world, stage = app.stage;
    const { project, pointAt } = await import('/src/city/Net.ts');
    app.paused = true; app.settings.play.difficulty = lvl; play.enter(); play.setPaused(false); lab.flashlight.setOn(true);
    const step = (dt) => { play.update(dt); app.time += dt; lab.update(dt, app.time); for (const f of app.onFrame) f(dt); };
    const gl = document.querySelector('canvas').getContext('webgl2'), render = () => app.renderer.render(lab.scene, lab.camera, 1 / 60, app.time, true, play.view);
    const timed = () => { const t = performance.now(); render(); gl.finish(); return performance.now() - t; };
    const TALL = new Set(['house', 'garage', 'wall', 'tree']), eye = () => lab.camera.position;
    const inView = (x, y, z) => { const p = lab.camera.position.clone().set(x, y + 1, z).project(lab.camera); return p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1; };
    const seen = (x, z) => { const e = eye(), d = Math.hypot(x - e.x, z - e.z); return d <= 58 && inView(x, lab.groundY(x, z), z) && !(d >= 1 && col.raycast(e.x, e.z, (x - e.x) / d, (z - e.z) / d, d, TALL) < d - 0.5); };
    const inside = (x, z) => { for (const c of col.query(x, z, 1.2)) { if (c.tag === 'edge' || c.tag === 'bush' || c.tag === 'porch') continue; if (c.kind === 'circle') { if (Math.hypot(x - c.x, z - c.z) < c.r + 0.15) return c.tag; } else { const px = x - c.cx, pz = z - c.cz, lx = px * c.cos - pz * c.sin, lz = px * c.sin + pz * c.cos; if (Math.abs(lx) < c.hx + 0.15 && Math.abs(lz) < c.hz + 0.15) return c.tag; } } return ''; };
    // her placements and removals by a scare, judged independently of the scares' own checks
    const out = { starts: [], overlap: 0, placedInView: 0, removedInView: 0, inside: 0, firstFrame: [], retries: 0, spawns: 0 };
    let pose = null, wasShown = false; const setPose0 = stage.setPose.bind(stage), hide0 = stage.hide.bind(stage);
    stage.setPose = (x, y, z, yaw) => { pose = { x, z }; return setPose0(x, y, z, yaw); };
    stage.hide = () => { if (S.herShown && pose && seen(pose.x, pose.z)) out.removedInView++; return hide0(); };
    // the walk: along the street the player is on, turning at its ends; W held
    const cand = [], pr = { s: 0, lat: 0, dist: 0, k: 0 }, tg = { x: 0, z: 0, tx: 0, tz: 0 }; let dir = 1, turnT = 0;
    const steer = (dt) => {
      const p = play.player; world.index.query(p.x, p.z, 30, cand); let best = null; for (const c of cand) if (!best || c.d2 < best.d2) best = c; if (!best) return;
      const e = best.e; project(e, p.x, p.z, pr); const s = Math.min(e.len - 1, Math.max(1, pr.s + dir * 6)); pointAt(e, s, 4.0 * dir, tg);
      if (pr.s < 3 || pr.s > e.len - 3) { turnT += dt; if (turnT > 2) { dir = Math.random() < 0.5 ? -dir : dir; turnT = 0; } }
      p.yaw = Math.atan2(-(tg.x - p.x), -(tg.z - p.z));
    };
    play.input.injectKey('KeyW', true);
    let count = 0, last = '';
    for (let i = 0; i < minutes * 3600; i++) {
      if (!h.met && h.state !== 'dormant') { const p = play.player; p.yaw = Math.atan2(-(h.x - p.x), -(h.z - p.z)); }                  // first meeting: look at her
      else steer(1 / 60);
      step(1 / 60);
      if (h.events.includes('spawn')) out.spawns++;
      if (h.state === 'dead' && H.overlay.ready) { H.retry(); out.retries++; }
      if (H.won) H.again();
      if (D.busy && h.state !== 'dormant') out.overlap++;
      if (S.herShown && pose && inside(pose.x, pose.z)) out.inside++;
      if (S.herShown && !wasShown && pose && seen(pose.x, pose.z)) out.placedInView++;
      wasShown = S.herShown;
      if (D.count !== count) { count = D.count; out.starts.push({ t: +(i / 60).toFixed(1), kind: D.active, state: h.state }); out.firstFrame.push(+timed().toFixed(1)); if (D.active === last) out.repeat = (out.repeat ?? 0) + 1; last = D.active; }
    }
    play.input.injectKey('KeyW', false);
    out.log = D.log.slice(-60); return out;
  }, { lvl, minutes });
  console.log(`\n${lvl}: ${r.starts.length} scares in ${minutes} min, her ${r.spawns} returns, ${r.retries} retries`); console.log('      ' + r.starts.map((s) => `${s.t}s ${s.kind}`).join(', '));
  check(r.starts.length >= (lvl === 'normal' ? 4 : 2), `${lvl}: several scares (${r.starts.length})`);
  check(!r.repeat, `${lvl}: never the same kind twice in a row`);
  check(r.overlap === 0, `${lvl}: no frame with a scare while she is out there (${r.overlap})`);
  check(r.placedInView === 0 && r.removedInView === 0, `${lvl}: never appears or vanishes in view (${r.placedInView} / ${r.removedInView})`);
  check(r.inside === 0, `${lvl}: never inside a solid (${r.inside} frames)`);
  check(Math.max(0, ...r.firstFrame) < 50, `${lvl}: first frame of a scare under 50 ms (worst ${Math.max(0, ...r.firstFrame)} ms)`);
  check(!messages.some((m) => m.startsWith('error') || m.startsWith('pageerror')), `${lvl}: console clean`);
});
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed'); process.exit(failed ? 1 : 0);
