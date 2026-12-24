/**
 * Stage 3 end-to-end checks: the hand and the (unlit) torch coming up into view during NEW GAME (2.0 - 3.5 s), in a real browser (Edge on the dGPU).
 *   node tools/menu/reveal-e2e.mjs [--only=trace,stills,freeze]
 * Scenarios (each boots the game once):
 *   trace   NEW GAME by mouse at real speed, nothing else running: every frame's hand position, the torch head, how many of the hand's vertices are on screen, whether the
 *           torch is lit, the shader program count and the frame time. Checks: nothing is on screen the moment the hand starts to be drawn; the hand comes in smoothly
 *           (speed bound), arrives at its resting grip, overshoots it by a few millimetres at most; the torch stays OFF the whole way (no beam, no halo) and is lit at 3.5 s;
 *           no shader is compiled, no frame hitch.
 *   stills  the same run with screenshots at fixed moments: the strip of the reveal for the eye (the numbers come from the other runs: a screenshot costs a frame).
 *   freeze  the page freezes for 1.5 s in the middle of the reveal: the hand moves at most what the loop's 0.1 s step allows, and still ends in the grip.
 * Pictures go to captures/menu/stage3 (git-ignored); numbers to captures/menu/stage3/report.json. Exit code 1 on any failed check.
 * Input is simulated: the built-in browser cannot capture a real mouse, so the owner still has to try it by hand.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
import { contactSheet } from './sheet.mjs';

const OUT = resolve(root, 'captures/menu/stage3'); mkdirSync(OUT, { recursive: true });
const only = new Set((process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean));
const results = [], report = { scenarios: {} };
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); return !!ok; };
const E = (page, fn, arg) => page.evaluate(fn, arg);
const num = (x, d = 3) => (typeof x === 'number' && isFinite(x) ? +x.toFixed(d) : x);
const BASE = '&nogui&world=city&fresh&hunt=0';   // hunt=0: the chainsaw hunt (src/hunt) comes on with ?menu and has its own shaders and sound engine; these checks are about the menu on its own
const noRealMouse = (page) => page.addInitScript(() => window.addEventListener('mousemove', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true));   // see handover-e2e.mjs

async function toMenu(page) {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
  await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 120000, polling: 200 });
  await page.waitForTimeout(2500);
}
/** Freeze the loop on the first frame at or after ng = t (decided INSIDE the frame, before it is drawn, so the picture is that frame exactly: a screenshot takes far longer than a frame, and
 *  one taken after waiting for a time shows a moment up to a second later). Resume with `thaw`. Returns the ng the frame was drawn at. */
const freezeAt = (page, t) => page.evaluate((t) => new Promise((res) => { const { app, d } = window.__V; const hook = () => { if (d.ng >= t) { app.paused = true; const i = app.onFrame.indexOf(hook); if (i >= 0) app.onFrame.splice(i, 1); res(d.ng); } }; app.onFrame.push(hook); }), t);
const thaw = (page) => page.evaluate(() => { window.__V.app.paused = false; });
const waitNg = (page, t) => page.waitForFunction((t) => window.__V.d.ng >= t, t, { timeout: 60000, polling: 20 });
// hx..hz = the RIG's position in view-camera space (the translation the reveal drives); rx..rz = the hand root's world position (recorded for diagnosis only: the root sits far from the
// grip, so the wrist's turn swings it about; it is not a meaningful point to measure); tx..tz = the torch head
const COL = { now: 0, ng: 1, k: 2, overlay: 3, hx: 4, hy: 5, hz: 6, tx: 7, ty: 8, tz: 9, on: 10, glow: 11, progs: 12, vOn: 13, vAll: 14, camY: 15, rx: 16, ry: 17, rz: 18, pitch: 19 };

/** One row per animation frame (see COL), installed before NEW GAME is chosen. `vOn` = how many of the hand's and torch's vertices are inside the view camera's frustum
 *  (only counted while the hand is still coming in: it costs a few ms), -1 when not counted. */
const install = (page) => E(page, () => {
  const { app, menu: d } = window.__lab, play = app.play, view = play.view, I = play.intro, cam = app.lab.camera;
  window.__V = { app, d, play, view, I };
  const vcam = view.camera, vec = view.headPos.clone(), hp = view.headPos.clone(), R = (window.__R = { rows: [], meshes: 0 });
  const meshes = []; view.scene.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && !o.isSprite) meshes.push(o); }); R.meshes = meshes.length;
  const countOn = () => {
    vcam.updateMatrixWorld(true); let on = 0, all = 0;
    for (const m of meshes) {
      if (!m.visible) continue; m.updateWorldMatrix(true, false); const pos = m.geometry.attributes.position, n = pos.count;
      for (let i = 0; i < n; i++) {
        if (m.isSkinnedMesh) m.getVertexPosition(i, vec); else vec.fromBufferAttribute(pos, i);
        vec.applyMatrix4(m.matrixWorld).applyMatrix4(vcam.matrixWorldInverse); all++;
        if (vec.z >= -vcam.near) continue; vec.applyMatrix4(vcam.projectionMatrix); if (Math.abs(vec.x) <= 1 && Math.abs(vec.y) <= 1) on++;
      }
    }
    return [on, all];
  };
  const tick = (now) => {
    const ng = d.ng, over = !!app.play.overlay; let vOn = -1, vAll = 0;
    if (over && I.on && I.viewK < 0.35) [vOn, vAll] = countOn();
    const h = view.hands[0].root; h.getWorldPosition(hp); const rg = view.rig.position;
    R.rows.push([now, ng, I.viewK, over ? 1 : 0, rg.x, rg.y, rg.z, view.headPos.x, view.headPos.y, view.headPos.z, app.lab.flashlight.on ? 1 : 0, view.glow.visible ? 1 : 0, app.renderer.gl.info.programs ? app.renderer.gl.info.programs.length : -1, vOn, vAll, cam.position.y, hp.x, hp.y, hp.z, view.rig.rotation.x]);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const rowsOf = (page) => E(page, () => window.__R.rows.slice());

const between = (rows, a, b) => rows.filter((r) => r[COL.ng] >= a && r[COL.ng] <= b);
const frameDt = (rows) => rows.map((r, i) => (i ? (r[COL.now] - rows[i - 1][COL.now]) / 1000 : 0)).slice(1);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const dist3 = (a, b, c) => Math.hypot(a[c] - b[c], a[c + 1] - b[c + 1], a[c + 2] - b[c + 2]);

/** The checks that hold however NEW GAME was run. `win` = the frames from 1.9 s to 3.7 s. */
function analyse(rows, label = '', { freeze = false } = {}) {
  const L = (s) => (label ? `${s} [${label}]` : s), ng = rows.filter((r) => r[COL.ng] > 0);
  const drawn = ng.filter((r) => r[COL.overlay] === 1), first = drawn[0];
  check(L('the hand is not drawn at all before 2.0 s and first drawn within 0.12 s after it'), !!first && first[COL.ng] >= 2.0 - 1e-6 && first[COL.ng] < 2.12 && ng.filter((r) => r[COL.ng] < 2.0).every((r) => r[COL.overlay] === 0), `first drawn at ng ${num(first?.[COL.ng], 3)} s`);
  const counted = drawn.filter((r) => r[COL.vOn] >= 0);
  check(L('when it is first drawn nothing of the hand or the torch is on screen (every vertex is outside the view)'), counted.length > 0 && counted[0][COL.vOn] === 0, `${counted[0]?.[COL.vOn]} of ${counted[0]?.[COL.vAll]} vertices on screen at k = ${num(counted[0]?.[COL.k], 4)}`);
  const pops = counted.findIndex((r) => r[COL.vOn] > 0); const popK = pops >= 0 ? counted[pops][COL.k] : 1, popAt = pops >= 0 ? counted[pops][COL.ng] : NaN, vAtPop = pops >= 0 ? counted[pops][COL.vOn] : -1, vAll = counted[0]?.[COL.vAll] ?? 1;
  check(L('it comes into the frame gradually (the first frame that shows any of it shows under 3 % of it) and does so well before it has arrived'), pops >= 0 && vAtPop / vAll < 0.03 && popAt < 3.0, `first visible at ng ${num(popAt, 2)} s (k ${num(popK, 3)}), ${vAtPop} of ${vAll} vertices`);
  // motion
  const win = between(ng, 2.0, 3.55), sp = [];
  for (let i = 1; i < win.length; i++) { const dt = Math.min(0.1, (win[i][COL.now] - win[i - 1][COL.now]) / 1000); if (dt > 0) sp.push({ ng: win[i][COL.ng], v: dist3(win[i], win[i - 1], COL.hx) / dt, vt: dist3(win[i], win[i - 1], COL.tx) / dt, step: dist3(win[i], win[i - 1], COL.hx) }); }
  const vmax = Math.max(...sp.map((s) => s.v)), vtmax = Math.max(...sp.map((s) => s.vt)), smax = Math.max(...sp.map((s) => s.step));
  check(L(freeze ? 'the hand never moves more in one frame than the loop\'s 0.1 s step allows (under 4 cm)' : 'the hand comes in smoothly: neither it nor the torch head is ever faster than 0.3 m/s'), freeze ? smax < 0.04 && vmax < 0.45 : (vmax < 0.3 && vtmax < 0.3), `fastest ${num(vmax, 3)} m/s (torch head ${num(vtmax, 3)}), largest frame step ${num(smax * 1000, 2)} mm over ${sp.length} frames`);
  const early = sp.filter((s) => s.ng < 2.8), late = sp.filter((s) => s.ng > 3.3);
  if (!freeze) check(L('quick off the mark, gentle at the end: the last 0.2 s moves at under a third of the early speed'), mean(late.map((s) => s.v)) < mean(early.map((s) => s.v)) / 3, `${num(mean(early.map((s) => s.v)), 3)} m/s early, ${num(mean(late.map((s) => s.v)), 3)} m/s at the end`);
  // arrival
  const rest = between(ng, 4.6, 5.4), rx = mean(rest.map((r) => r[COL.hx])), ry = mean(rest.map((r) => r[COL.hy])), rz = mean(rest.map((r) => r[COL.hz]));
  const at35 = between(ng, 3.5, 3.6), off35 = Math.max(...at35.map((r) => Math.hypot(r[COL.hx] - rx, r[COL.hy] - ry, r[COL.hz] - rz)));
  check(L('it has arrived in the grip by 3.5 s (within 4 mm of where it rests afterwards, which is the breathing)'), off35 < 0.004, `${num(off35 * 1000, 2)} mm off at 3.5 - 3.6 s`);
  const over = Math.max(...between(ng, 2.0, 3.5).map((r) => r[COL.hy] - ry));
  check(L('it overshoots the grip by 3 - 11 mm at most, then settles'), over > 0.003 && over < 0.011, `${num(over * 1000, 2)} mm above the resting height`);
  // the torch stays off
  const before = between(ng, 0, 3.49), after = between(ng, 3.56, 5.4);
  check(L('the torch is OFF the whole way in: not lit, no halo, until the click at 3.5 s'), before.every((r) => r[COL.on] === 0 && r[COL.glow] === 0) && after.every((r) => r[COL.on] === 1 && r[COL.glow] === 1), `before: ${before.filter((r) => r[COL.on] || r[COL.glow]).length} lit frames; after: ${after.filter((r) => !r[COL.on] || !r[COL.glow]).length} unlit frames`);
  // no hitch
  const progs = between(ng, 1.9, 3.7).map((r) => r[COL.progs]);
  check(L('no shader is compiled while the hand arrives (the program count does not change from 1.9 to 3.7 s)'), progs.length > 0 && Math.min(...progs) === Math.max(...progs), `${Math.min(...progs)} .. ${Math.max(...progs)} programs`);
  if (!freeze) {
    const dtIn = frameDt(between(ng, 2.0, 3.5)), dtBefore = frameDt(between(ng, 0.7, 1.8)), stalls100 = frameDt(ng).filter((d) => d > 0.1).length, stalls300 = frameDt(ng).filter((d) => d > 0.3).length;
    check(L('the reveal costs no frame time: the median frame while it moves is within 1.35x (or 3 ms) of the frames before it'), median(dtIn) <= Math.max(median(dtBefore) * 1.35, median(dtBefore) + 0.003), `median ${num(median(dtIn) * 1000, 1)} ms in, ${num(median(dtBefore) * 1000, 1)} ms before`);
    check(L('no stall in the whole NEW GAME run (at most 3 frames over 100 ms, none over 300 ms)'), stalls100 <= 3 && stalls300 === 0, `${stalls100} over 100 ms, ${stalls300} over 300 ms`);
  }
  return { first: first?.[COL.ng], popAt, popK, vAtPop, vAll, vmax, smax, off35, over };
}

async function traceScenario() {
  console.log('\n=== 1. trace: the hand comes up into view, every frame ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page);
    await page.click('.nv-item[data-id="new"]'); await page.click('[data-diff="normal"]'); await waitNg(page, 6.0);
    const rows = await rowsOf(page); report.scenarios.trace = analyse(rows); report.scenarios.trace.rows = between(rows, 1.9, 3.7).map((r) => r.map((x) => num(x, 5)));
    const bad = messages.filter(Boolean); check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

async function stillsScenario() {
  console.log('\n=== 2. stills: the reveal for the eye ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page);
    await page.click('.nv-item[data-id="new"]'); await page.click('[data-diff="normal"]');
    const times = [1.9, 2.25, 2.5, 2.8, 3.1, 3.4, 3.7, 4.8], files = [], crops = [], got = [];
    for (const t of times) { got.push(num(await freezeAt(page, t), 3)); const f = `${OUT}/r_${String(t).replace('.', '_')}.png`; await page.screenshot({ path: f }); files.push(f); const c = `${OUT}/c_${String(t).replace('.', '_')}.jpg`; await sharp(f).extract({ left: 700, top: 360, width: 900, height: 540 }).resize(800).jpeg({ quality: 86 }).toFile(c); crops.push(c); await thaw(page); }
    report.scenarios.stills = { asked: times, frozenAt: got };
    await contactSheet(`${OUT}/reveal_strip.jpg`, files, { cols: 2, width: 800 });
    await contactSheet(`${OUT}/reveal_hand_strip.jpg`, crops, { cols: 4, width: 600, height: 360 });
    const bad = messages.filter(Boolean); check('every still is the frame asked for (within 2 frames) and the console is clean', files.length === times.length && got.every((g, i) => g >= times[i] && g - times[i] < 0.06) && bad.length === 0, `frozen at ${got.join(', ')} s; ` + bad.slice(0, 4).join(' | '));
  });
}

async function freezeScenario() {
  console.log('\n=== 3. freeze: the page freezes for 1.5 s while the hand is coming in ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page);
    await page.click('.nv-item[data-id="new"]'); await page.click('[data-diff="normal"]'); await waitNg(page, 2.5);
    await E(page, () => { const t0 = performance.now(); while (performance.now() - t0 < 1500); });
    await waitNg(page, 6.0);
    const rows = await rowsOf(page); report.scenarios.freeze = analyse(rows, 'with a 1.5 s freeze', { freeze: true }); report.scenarios.freeze.rows = between(rows, 2.3, 4.2).map((r) => r.map((x) => num(x, 5)));
    const gaps = rows.filter((r, i) => i > 0 && r[COL.now] - rows[i - 1][COL.now] > 1000).length; check('the freeze really happened in the recording (a gap of over 1 s between two frames)', gaps >= 1, `${gaps} gap(s)`);
    const bad = messages.filter(Boolean); check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

const scenarios = { trace: traceScenario, stills: stillsScenario, freeze: freezeScenario };
for (const [name, fn] of Object.entries(scenarios)) { if (only.size && !only.has(name)) continue; try { await fn(); } catch (e) { check(`scenario "${name}" ran to the end`, false, String(e.message).split('\n').slice(0, 3).join(' / ')); } }
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed ? 'FAILED' : 'ALL PASS'}: ${results.length - failed} passed, ${failed} failed. Pictures and report.json are in captures/menu/stage3`);
process.exit(failed ? 1 : 0);
