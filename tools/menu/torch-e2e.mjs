/**
 * Stage 4 end-to-end checks: the real flashlight coming on during NEW GAME (3.5 - 5.5 s), in a real browser (Edge on the dGPU).
 *   node tools/menu/torch-e2e.mjs [--only=trace,stills,freeze,calm]
 * Scenarios (each boots the game once):
 *   trace   NEW GAME by mouse at real speed, nothing else running. Every frame: the torch's state, gain, reach and the light's real strength and cut-off. Checks: one activation and one click;
 *           dark until the press, the contacts meet 34 ms later; the light is exactly power x gain and its cut-off exactly the reach, every frame; the reach only grows, from the near road to the full
 *           70 m at 5.5 s; the torch ends as the ordinary torch; no shader is compiled; no stall.
 *   stills  the same run frozen INSIDE chosen frames (a screenshot takes longer than a frame) and measured from the pictures: the flicker is in the picture (the dips are darker than the frames
 *           beside them), near road first (the road at your feet is lit before the far road), fog visible in the cone (the air in the beam is lighter than without the torch), and not overexposed
 *           (the torch adds almost no clipped pixels; the brightest part of the beam stays below white). Writes the strips for the eye.
 *   freeze  the page freezes for 1.5 s in the middle of the flicker: the beam still ends as the ordinary torch.
 *   calm    "reduced flashing": the beam rises once, without a single dip.
 * Pictures go to captures/menu/stage4 (git-ignored); numbers to captures/menu/stage4/report.json. Exit code 1 on any failed check.
 * Input is simulated: the built-in browser cannot capture a real mouse, so the owner still has to try it by hand.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
import { contactSheet } from './sheet.mjs';

const OUT = resolve(root, 'captures/menu/stage4'); mkdirSync(OUT, { recursive: true });
const only = new Set((process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean));
const results = [], report = { scenarios: {} };
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); return !!ok; };
const E = (page, fn, arg) => page.evaluate(fn, arg);
const num = (x, d = 3) => (typeof x === 'number' && isFinite(x) ? +x.toFixed(d) : x);
const ENV = process.argv.find((a) => a.startsWith('--env='))?.slice(6) ?? '';   // e.g. --env=dusk: run the scenarios in another time of day (the menu's default is night)
const BASE = '&nogui&world=city&fresh&hunt=0' + (ENV ? `&env=${ENV}` : '');
const noRealMouse = (page) => page.addInitScript(() => window.addEventListener('mousemove', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true));   // see handover-e2e.mjs

async function toMenu(page) {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
  await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 120000, polling: 200 });
  await page.waitForTimeout(2500);
}
/** Freeze the loop on the first frame at or after ng = t, decided INSIDE the frame before it is drawn (see reveal-e2e.mjs). Resume with `thaw`. */
const freezeAt = (page, t) => page.evaluate((t) => new Promise((res) => { const { app, d } = window.__V; const hook = () => { if (d.ng >= t) { app.paused = true; const i = app.onFrame.indexOf(hook); if (i >= 0) app.onFrame.splice(i, 1); res(d.ng); } }; app.onFrame.push(hook); }), t);
const thaw = (page) => page.evaluate(() => { window.__V.app.paused = false; });
const waitNg = (page, t) => page.waitForFunction((t) => window.__V.d.ng >= t, t, { timeout: 60000, polling: 20 });
const COL = { now: 0, ng: 1, on: 2, gain: 3, range: 4, power: 5, inten: 6, dist: 7, weight: 8, glow: 9, progs: 10, camY: 11, nfBeam: 12, nfReach: 13 };

const install = (page) => E(page, () => {
  const { app, menu: d } = window.__lab, F = app.lab.flashlight, view = app.play.view, A = app.lab.atmosphere;
  window.__V = { app, d, F };
  const R = (window.__R = { rows: [] });
  const tick = (now) => {
    const nf = d.ngFrame;
    R.rows.push([now, d.ng, F.on ? 1 : 0, F.gain, F.range, F.power, F.light.intensity, F.light.distance, A.flash.weight, view.glow.visible ? view.glow.material.opacity : 0, app.renderer.gl.info.programs ? app.renderer.gl.info.programs.length : -1, app.lab.camera.position.y, nf ? nf.beam : -1, nf ? nf.reach : -1]);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const rowsOf = (page) => E(page, () => window.__R.rows.slice());
const between = (rows, a, b) => rows.filter((r) => r[COL.ng] >= a && r[COL.ng] <= b);
const frameDt = (rows) => rows.map((r, i) => (i ? (r[COL.now] - rows[i - 1][COL.now]) / 1000 : 0)).slice(1);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

// ------------------------------------------------------------------------------------------------ analysis
function analyse(rows, label, { freeze = false, calm = false, d } = {}) {
  const L = (s) => (label ? `${s} [${label}]` : s), ng = rows.filter((r) => r[COL.ng] > 0);
  const press = 3.5, contact = 3.534;
  check(L('the torch is off until the press at 3.5 s and on from then, and stays on'), ng.filter((r) => r[COL.ng] < press).every((r) => r[COL.on] === 0) && ng.filter((r) => r[COL.ng] >= press + 0.12 && r[COL.ng] < 7).every((r) => r[COL.on] === 1), `first on at ng ${num(ng.find((r) => r[COL.on] === 1)?.[COL.ng], 3)}`);
  const lit = ng.filter((r) => r[COL.on] === 1 && r[COL.gain] > 0), first = lit[0];
  check(L('the beam has no light while the switch travels: the first light is at the contact, 34 ms after the press (within one frame)'), !!first && first[COL.ng] >= contact - 1e-6 && ng.filter((r) => r[COL.on] === 1 && r[COL.ng] < contact - 1e-6).every((r) => r[COL.gain] === 0), `first light at ng ${num(first?.[COL.ng], 4)} s`);
  const withTorch = ng.filter((r) => r[COL.on] === 1 && r[COL.ng] >= press + 0.02 && r[COL.ng] < 7), bad = withTorch.filter((r) => Math.abs(r[COL.inten] - r[COL.power] * r[COL.gain]) > 1e-6 || Math.abs(r[COL.dist] - r[COL.range]) > 1e-9 || r[COL.gain] !== r[COL.nfBeam] || Math.abs(r[COL.range] - r[COL.nfReach]) > 1e-9);
  check(L('the real light is exactly power x gain and its cut-off exactly the reach, every frame, and both are what the sequence asked for'), withTorch.length > 100 && bad.length === 0, `${withTorch.length} frames, ${bad.length} off`);
  const reach = withTorch.map((r) => r[COL.range]); let mono = true; for (let i = 1; i < reach.length; i++) if (reach[i] < reach[i - 1] - 1e-9) mono = false;
  const at = (t) => withTorch.reduce((b, r) => (Math.abs(r[COL.ng] - t) < Math.abs(b[COL.ng] - t) ? r : b), withTorch[0]);
  check(L('near road first: the reach starts at 5.5 m, only ever grows, is 7 - 14 m when the click is over (4.2 s), and is the full 70 m at 5.5 s'), mono && Math.abs(reach[0] - 5.5) < 0.5 && at(4.2)[COL.range] > 6.2 && at(4.2)[COL.range] < 14 && Math.abs(at(5.55)[COL.range] - 70) < 0.5, `${num(reach[0], 2)} m at the start, ${num(at(4.2)[COL.range], 1)} m at 4.2 s, ${num(at(4.85)[COL.range], 1)} m at 4.85 s, ${num(at(5.55)[COL.range], 1)} m at 5.5 s`);
  const gains = withTorch.filter((r) => r[COL.ng] >= contact + 1e-6).map((r) => r[COL.gain]), seen = new Set(gains.map((g) => num(g, 3)));
  if (calm) { let up = true; for (let i = 1; i < gains.length; i++) if (gains[i] < gains[i - 1] - 1e-9) up = false; check(L('with reduced flashing the beam only rises: no dip at all, steady at 1 by 5.5 s'), up && gains.at(-1) === 1 && Math.abs(at(5.55)[COL.gain] - 1) < 1e-9, `${seen.size} distinct levels`); }
  else if (!freeze) { let dips = 0; for (let i = 1; i < gains.length; i++) if (gains[i] < gains[i - 1] - 0.15) dips++; check(L('the flicker is subtle: no frame is dark once the light has come on (never below 0.2), at most two dips, steady at 1 from 4.0 s'), Math.min(...gains) >= 0.2 && dips <= 2 && between(withTorch, 4.0, 7).every((r) => r[COL.gain] === 1), `lowest ${num(Math.min(...gains), 2)}, ${dips} dip(s) seen at this frame rate`); }
  check(L('the torch ends as the ordinary torch: gain 1, reach 70 m, the light at full power'), withTorch.at(-1)[COL.gain] === 1 && withTorch.at(-1)[COL.range] === 70 && Math.abs(withTorch.at(-1)[COL.inten] - withTorch.at(-1)[COL.power]) < 1e-9, `power ${withTorch.at(-1)[COL.power]}`);
  const progs = between(ng, 3.0, 6.0).map((r) => r[COL.progs]);
  check(L('no shader is compiled while the torch comes on (the program count does not change from 3.0 to 6.0 s)'), progs.length > 0 && Math.min(...progs) === Math.max(...progs), `${Math.min(...progs)} .. ${Math.max(...progs)} programs`);
  if (!freeze) {
    const dtOn = frameDt(between(ng, 3.6, 5.5)), dtBefore = frameDt(between(ng, 2.0, 3.4)), stalls100 = frameDt(ng).filter((x) => x > 0.1).length, stalls300 = frameDt(ng).filter((x) => x > 0.3).length;
    check(L('frame times stay playable with the torch lit: the median frame from 3.6 s to 5.5 s is under 25 ms (40 fps); the cost against the frames before it is reported, not bounded (this laptop swings 2x between runs)'), median(dtOn) < 0.025, `median ${num(median(dtOn) * 1000, 1)} ms with the torch coming on, ${num(median(dtBefore) * 1000, 1)} ms before it (x${num(median(dtOn) / median(dtBefore), 2)})`);
    check(L('no stall in the whole NEW GAME run (at most 3 frames over 100 ms, none over 300 ms)'), stalls100 <= 3 && stalls300 === 0, `${stalls100} over 100 ms, ${stalls300} over 300 ms`);
  }
  return { firstLight: first?.[COL.ng], reach0: reach[0], reach42: at(4.2)[COL.range], reach485: at(4.85)[COL.range], levels: [...seen] };
}

async function oneRun(name, title, { query = '', prepare = noRealMouse, calm = false, freeze = false } = {}) {
  console.log(`\n=== ${title} ===`);
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}${query}`, prepare }, async (page, messages) => {
    await toMenu(page); await install(page);
    if (calm) await E(page, () => { window.__lab.app.settings.accessibility.reducedFlashing = true; });   // the setting of the Comfort panel; NEW GAME reads it when it starts
    const clicks0 = await E(page, () => window.__lab.menu.audioLog.ui.length);
    await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
    if (freeze) { await waitNg(page, 3.6); await E(page, () => { const t0 = performance.now(); while (performance.now() - t0 < 1500); }); }
    await waitNg(page, 7.1);
    const rows = await rowsOf(page);
    report.scenarios[name] = analyse(rows, calm ? 'reduced flashing' : freeze ? 'with a 1.5 s freeze' : '', { freeze, calm });
    const o = await E(page, (c0) => { const d = window.__lab.menu; return { ui: d.audioLog.ui.slice(c0), notes: d.log.filter((e) => e.what === 'flashlight on').length }; }, clicks0);
    const names = o.ui.map((x) => (Array.isArray(x) ? x[0] : x)), clickAt = o.ui.find((x) => Array.isArray(x) && x[0] === 'torchClick')?.[1], confirmAt = o.ui.find((x) => Array.isArray(x) && x[0] === 'confirm')?.[1];
    check(`exactly one flashlight activation and one torch click (no stray menu sounds)${calm ? ' [reduced flashing]' : ''}`, o.notes === 1 && names.filter((x) => x === 'torchClick').length === 1 && names.filter((x) => x === 'toggleOn').length === 0, `${o.notes} activation(s); sounds: ${names.join(', ')}`);
    if (!freeze) check(`the click is on the press: 3.5 s after the NEW GAME confirm on the audio clock (within 0.2 s)${calm ? ' [reduced flashing]' : ''}`, typeof clickAt === 'number' && typeof confirmAt === 'number' && Math.abs(clickAt - confirmAt - 3.5) < 0.2, `${num(clickAt - confirmAt, 3)} s after the confirm`);
    if (freeze) { const gaps = rows.filter((r, i) => i > 0 && r[COL.now] - rows[i - 1][COL.now] > 1000).length; check('the freeze really happened in the recording (a gap of over 1 s between two frames)', gaps >= 1, `${gaps} gap(s)`); }
    const bad = messages.filter(Boolean); check(`console is clean (no errors, no warnings)${calm ? ' [reduced flashing]' : ''}`, bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

// ------------------------------------------------------------------------------------------------ stills
const TIMES = [3.48, 3.537, 3.605, 3.65, 3.725, 3.78, 4.0, 4.4, 4.9, 5.45, 6.2];
async function stillsScenario() {
  console.log('\n=== 2. stills: the torch coming on, measured from the pictures ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page);
    await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
    const files = [], got = [], info = [];
    for (const t of TIMES) {
      got.push(num(await freezeAt(page, t), 3));
      info.push(await E(page, () => ({ gain: window.__V.F.gain, range: window.__V.F.range, on: window.__V.F.on })));
      const f = `${OUT}/t_${String(t).replace('.', '_')}.png`; await page.screenshot({ path: f }); files.push(f); await thaw(page);
    }
    report.scenarios.stills = { asked: TIMES, frozenAt: got, info };
    await contactSheet(`${OUT}/torch_strip.jpg`, files.map((f, i) => f), { cols: 3, width: 640 });
    // measure
    const px = []; for (const f of files) { const { data, info: inf } = await sharp(f).raw().toBuffer({ resolveWithObject: true }); px.push({ data, w: inf.width, h: inf.height, ch: inf.channels }); }
    const luma = (p, x, y) => { const i = (y * p.w + x) * p.ch; return 0.2126 * p.data[i] + 0.7152 * p.data[i + 1] + 0.0722 * p.data[i + 2]; };
    const region = (p, x0, y0, x1, y1) => { let s = 0, n = 0, mx = 0; const all = []; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const v = luma(p, x, y); s += v; n++; all.push(v); if (v > mx) mx = v; } all.sort((a, b) => a - b); return { mean: s / n, p95: all[Math.floor(all.length * 0.95)], max: mx }; };
    const clipped = (p) => { let n = 0, t = 0; for (let y = 0; y < p.h; y += 2) for (let x = 0; x < p.w; x += 2) { t++; if (luma(p, x, y) >= 250) n++; } return n / t; };
    // regions in the 1600 x 900 frame (the beam lands on the road ahead at the middle of the picture)
    const R = { haze: [640, 300, 960, 450], near: [560, 640, 920, 760], far: [700, 455, 900, 520] };
    const M = px.map((p) => ({ haze: region(p, ...R.haze), near: region(p, ...R.near), far: region(p, ...R.far), clip: clipped(p) }));
    report.scenarios.stills.measure = M.map((m, i) => ({ t: TIMES[i], haze: num(m.haze.mean, 1), near: num(m.near.mean, 1), far: num(m.far.mean, 1), nearP95: num(m.near.p95, 1), hazeMax: num(m.haze.max, 1), clip: num(m.clip * 100, 3) }));
    console.log('       t      haze   near   far   nearP95  clip%   |  ' + M.map((m, i) => `${TIMES[i]}:${m.near.mean.toFixed(0)}`).join('  '));
    const ix = (t) => TIMES.indexOf(t);
    check('every still is the frame asked for (within 2 frames)', got.every((g, i) => g >= TIMES[i] && g - TIMES[i] < 0.06), `frozen at ${got.join(', ')} s`);
    check('the frozen frames carry the gains the sequence asked for (torch still off at 3.48 s, then 0.62, the dips at 0.24 and 0.46, steady 1 by 4.0 s)', info[ix(3.48)].on === false && info[ix(3.537)].gain === 0.62 && info[ix(3.605)].gain === 0.24 && info[ix(3.725)].gain === 0.46 && info[ix(4.0)].gain === 1, info.map((x) => num(x.gain, 2)).join(' '));
    const base = M[ix(3.48)], dip1 = M[ix(3.605)], up1 = M[ix(3.65)], dip2 = M[ix(3.725)], up2 = M[ix(3.78)];
    check('the flicker is in the picture: the lit road is darker in each dip than in the frame after it', dip1.near.mean < up1.near.mean * 0.8 && dip2.near.mean < up2.near.mean * 0.9 && up1.near.mean > base.near.mean * 1.3, `near road ${base.near.mean.toFixed(1)} off, ${dip1.near.mean.toFixed(1)} dip, ${up1.near.mean.toFixed(1)} up, ${dip2.near.mean.toFixed(1)} dip 2, ${up2.near.mean.toFixed(1)} up`);
    const m42 = M[ix(4.4)], m55 = M[ix(5.45)], m40 = M[ix(4.0)];
    check('near road first: once the beam is steady (4.0 s) the road ahead of you has gained more, relatively, than the far road; the far road then comes up by 5.45 s', m40.near.mean / base.near.mean > 1.5 && m40.near.mean / base.near.mean > m40.far.mean / base.far.mean && m55.far.mean > m40.far.mean * 1.25, `near ${base.near.mean.toFixed(1)} -> ${m40.near.mean.toFixed(1)} -> ${m55.near.mean.toFixed(1)}; far ${base.far.mean.toFixed(1)} -> ${m40.far.mean.toFixed(1)} -> ${m55.far.mean.toFixed(1)}`);
    check('fog visible in the cone: the air in the beam is lighter than without the torch (by 3 - 70 grey levels on average), without becoming white', m55.haze.mean - base.haze.mean > 3 && m55.haze.mean - base.haze.mean < 70 && m55.haze.p95 < 215, `haze ${base.haze.mean.toFixed(1)} -> ${m55.haze.mean.toFixed(1)} (95th percentile ${m55.haze.p95.toFixed(0)}, brightest ${m55.haze.max.toFixed(0)})`);
    check('not overexposed: the torch adds under 0.3 % of clipped pixels, and the road it lights stays below 215 at its brightest 5 %', M.slice(ix(4.0)).every((m) => m.clip - base.clip < 0.003 && m.near.p95 < 215), `clipped ${(base.clip * 100).toFixed(3)} % before; after ${M.slice(ix(4.0)).map((m) => (m.clip * 100).toFixed(3)).join(', ')} %; near road p95 ${M.slice(ix(4.0)).map((m) => m.near.p95.toFixed(0)).join(', ')}`);
    const bad = messages.filter(Boolean); check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

/** The same NEW GAME frames with the Stage 3 look put back (haze core 0.4 m, scatter 1.8, halo 0.30) and with the new look, to show what the Stage 4 look changes did. */
async function lookScenario() {
  console.log('\n=== 5. look: before / after the beam-look change ===');
  const T = [4.4, 5.45, 6.6], files = [], meas = {};
  for (const variant of ['before', 'after']) {
    await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page) => {
      await toMenu(page); await install(page);
      if (variant === 'before') await E(page, () => { const { app } = window.__V, A = app.lab.atmosphere, g = app.play.view.glow; A.flash.coreRadius = 0.4; A.flash.scatter = 1.8; app.onFrame.push(() => { g.material.opacity *= 0.30 / 0.14; }); });   // the Stage 3 values, put back after the director has set the frame
      await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
      for (const t of T) { await freezeAt(page, t); const f = `${OUT}/look${ENV ? '_' + ENV : ''}_${variant}_${String(t).replace('.', '_')}.png`; await page.screenshot({ path: f }); files.push(f); await thaw(page); }
    });
  }
  const order = [...files.filter((f) => f.includes('_before_')), ...files.filter((f) => f.includes('_after_'))];
  const tag = ENV ? `_${ENV}` : ''; await contactSheet(`${OUT}/look_before_after${tag}.jpg`, order, { cols: 3, width: 640 });
  const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  for (const f of order) {
    const { data, info } = await sharp(f).raw().toBuffer({ resolveWithObject: true }); const reg = (x0, y0, x1, y1) => { const v = []; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) v.push(luma(data, (y * info.width + x) * info.channels)); v.sort((p, q) => p - q); return { mean: v.reduce((p, q) => p + q, 0) / v.length, p95: v[Math.floor(v.length * 0.95)], p50: v[v.length >> 1] }; };
    meas[f.split(/[\\/]/).pop().replace('.png', '').replace(`look_${ENV}_`, 'look_')] = { pool: reg(500, 420, 1000, 780), halo: reg(1240, 760, 1400, 900) };
  }
  report.scenarios.look = meas;
  for (const [k, v] of Object.entries(meas)) console.log(`  ${k.padEnd(18)} pool mean ${v.pool.mean.toFixed(1)}  median ${v.pool.p50.toFixed(1)}  95th ${v.pool.p95.toFixed(1)} | lens halo area mean ${v.halo.mean.toFixed(1)}`);
  const b = meas.look_before_5_45, a = meas.look_after_5_45;
  check('the new look is calmer than the old one at the settled beam: the pale pool in front of you is no brighter on average, and the halo round the lens is dimmer', a.pool.mean <= b.pool.mean && a.halo.mean < b.halo.mean, `pool ${b.pool.mean.toFixed(1)} -> ${a.pool.mean.toFixed(1)}, halo ${b.halo.mean.toFixed(1)} -> ${a.halo.mean.toFixed(1)}`);
}
const scenarios = {
  trace: () => oneRun('trace', '1. trace: the real flashlight comes on, every frame'),
  stills: stillsScenario,
  freeze: () => oneRun('freeze', '3. freeze: the page freezes for 1.5 s in the middle of the flicker', { freeze: true }),
  look: lookScenario,
  calm: () => oneRun('calm', '4. calm: reduced flashing', { calm: true }),
};
for (const [name, fn] of Object.entries(scenarios)) { if (only.size && !only.has(name)) continue; try { await fn(); } catch (e) { check(`scenario "${name}" ran to the end`, false, String(e.message).split('\n').slice(0, 3).join(' / ')); } }
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed ? 'FAILED' : 'ALL PASS'}: ${results.length - failed} passed, ${failed} failed. Pictures and report.json are in captures/menu/stage4`);
process.exit(failed ? 1 : 0);
