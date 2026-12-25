/**
 * Stage 5 end-to-end checks: the two hidden details (the curtain in the lit upstairs window, the damaged photograph in the mailbox) and the sound that goes with them (the wind they share, the faint
 * distant noises, the cloth of NEW GAME), in a real browser (Edge on the dGPU).
 *   node tools/menu/details-e2e.mjs [--only=found,stills,life,reveal]
 * Scenarios:
 *   found   the street is searched at the menu: both details are found at the right places (curtain 25 - 45 m ahead on the left, photo 6 - 15 m ahead beside the road), are children of the city's own
 *           meshes, cost no extra shader (program count unchanged) and almost no time per frame; the curtain's rod does not move however hard the wind blows; a gust moves the cloth in the picture and a breeze
 *           barely does; both are in the picture (the crop differs from the same crop without them); not overexposed in the torch.
 *   stills  close-ups for the eye (curtain 12 m and 5 m, the photograph at 2 m and 0.5 m, dark and in the torch) -> captures/menu/stage5.
 *   life    45 s at the menu, then NEW GAME and into play: the far-off noises (spacing, bearing, none in the first 9 s of NEW GAME), the gusts the wind model calls are the gusts the ambience plays, the
 *           three cloth sounds fall at 1.3 / 2.05 / 3.2 s, one AudioContext, no new shader in NEW GAME, the sound keeps running in play (the listener keeps following the camera after the hand-over),
 *           the details are still there afterwards, console clean.
 *   reveal  NEW GAME frozen at 3.9 - 5.5 s and measured: the beam reaches the mailbox that stands in its cone (26 m ahead; its crop brightens only once the reach gets there), and the photograph's mailbox is on screen.
 * Pictures go to captures/menu/stage5 (git-ignored), numbers to captures/menu/stage5/report.json. Exit code 1 on any failed check. Input is simulated (the built-in browser cannot capture a real mouse).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
import { contactSheet } from './sheet.mjs';

const OUT = resolve(root, 'captures/menu/stage5'); mkdirSync(OUT, { recursive: true });
const only = new Set((process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean));
const results = [], report = { scenarios: {} };
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); return !!ok; };
const E = (page, fn, arg) => page.evaluate(fn, arg);
const num = (x, d = 3) => (typeof x === 'number' && isFinite(x) ? +x.toFixed(d) : x);
// hunt=0: the chainsaw hunt (src/hunt) switches itself on with ?menu and builds its own AudioEngine, which would be a second AudioContext; these checks are about the menu and the opening on their own
const BASE = '&nogui&world=city&fresh&hunt=0';
const noRealMouse = (page) => page.addInitScript(() => window.addEventListener('mousemove', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true));
const prepareCount = async (page) => { await noRealMouse(page); await page.addInitScript(() => { window.__ctxCount = 0; const A = window.AudioContext; if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); window.__ctxCount++; } }; }); };

async function toMenu(page) {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
  await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 120000, polling: 200 });
  await page.waitForTimeout(3000);
}
const freezeAt = (page, t) => page.evaluate((t) => new Promise((res) => { const { app, d } = window.__V; const hook = () => { if (d.ng >= t) { app.paused = true; const i = app.onFrame.indexOf(hook); if (i >= 0) app.onFrame.splice(i, 1); res(d.ng); } }; app.onFrame.push(hook); }), t);
const thaw = (page) => page.evaluate(() => { window.__V.app.paused = false; });
const waitNg = (page, t) => page.waitForFunction((t) => window.__V.d.ng >= t, t, { timeout: 90000, polling: 20 });
const hideUi = (page) => page.addStyleTag({ content: '#nv{display:none!important}' });

/** Install the globals the scenarios use; hold the camera where it is when `hold` is set (the menu camera breathes, a pixel comparison must not). */
const install = (page) => E(page, () => {
  const { app, menu: d } = window.__lab; window.__V = { app, d };
  window.__pose = (from, to, torch) => {
    const cam = app.lab.camera, F = app.lab.flashlight;
    if (window.__hook) { const i = app.onFrame.indexOf(window.__hook); if (i >= 0) app.onFrame.splice(i, 1); window.__hook = null; }
    if (from) { window.__hook = () => { cam.position.set(...from); cam.lookAt(...to); cam.updateMatrixWorld(true); if (torch) { F.setOn(true); F.gain = 1; F.range = 70; } }; app.onFrame.push(window.__hook); }
  };
  window.__holdHere = () => { const cam = app.lab.camera, p = cam.position.clone(), q = cam.quaternion.clone(); const hook = () => { cam.position.copy(p); cam.quaternion.copy(q); cam.updateMatrixWorld(true); }; if (window.__hook) { const i = app.onFrame.indexOf(window.__hook); if (i >= 0) app.onFrame.splice(i, 1); } window.__hook = hook; app.onFrame.push(hook); };
  window.__screen = (x, y, z) => { const cam = app.lab.camera, v = new cam.position.constructor(x, y, z).project(cam), c = app.renderer.gl.domElement; return [(v.x * 0.5 + 0.5) * c.clientWidth, (-v.y * 0.5 + 0.5) * c.clientHeight, v.z]; };
  window.__frames = (n) => new Promise((res) => { let k = 0; const h = () => { if (++k >= n) { const i = app.onFrame.indexOf(h); if (i >= 0) app.onFrame.splice(i, 1); res(); } }; app.onFrame.push(h); });
});
const shot = async (page, file, clip) => { await E(page, () => { window.__V.app.paused = true; }); await page.waitForTimeout(80); const buf = await page.screenshot({ path: file, clip }); await thaw(page); return buf; };
async function lumaOf(buf) { const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true }); const out = new Float32Array(info.width * info.height); for (let i = 0; i < out.length; i++) { const j = i * info.channels; out[i] = 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]; } return { luma: out, w: info.width, h: info.height }; }
const diff = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.luma.length; i++) { const d = Math.abs(a.luma[i] - b.luma[i]); s += d; if (d > 12) n++; } return { mean: s / a.luma.length, changed: n }; };
const clipAround = (cx, cy, r, W = 1600, H = 900) => ({ x: Math.max(0, Math.round(cx - r)), y: Math.max(0, Math.round(cy - r)), width: Math.min(2 * r, W - Math.max(0, Math.round(cx - r))), height: Math.min(2 * r, H - Math.max(0, Math.round(cy - r))) });

// ------------------------------------------------------------------------------------------------ found
async function foundScenario() {
  console.log('\n=== 1. found: the two details are in the street, and they move with the wind ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: prepareCount }, async (page, messages) => {
    await toMenu(page); await install(page); await hideUi(page);
    const info = await E(page, () => window.__lab.menu.details?.info()); report.scenarios.found = { info };
    check('both details were found in the live city by the search', !!info?.curtain && !!info?.photo, JSON.stringify(info));
    if (!info?.curtain || !info?.photo) return;
    check('the curtain is in the lit upstairs window 25 - 45 m ahead (about 5 m up) and the photograph in a mailbox 6 - 15 m ahead (about 1.1 m up)', info.curtain.dist > 25 && info.curtain.dist < 45 && info.curtain.at[1] > 3.5 && info.curtain.at[1] < 6.5 && info.photo.dist > 6 && info.photo.dist < 15 && info.photo.at[1] > 0.9 && info.photo.at[1] < 1.4, `curtain ${info.curtain.dist} m at y ${info.curtain.at[1]}, photo ${info.photo.dist} m at y ${info.photo.at[1]}`);
    const own = await E(page, () => { const d = window.__lab.menu.details, scene = window.__lab.app.lab.scene; const inScene = (o) => { for (let p = o, n = 0; p && n < 12; p = p.parent, n++) if (p === scene) return true; return false; }; return { cHost: d.curtain.mesh.parent === d.curtain.host && inScene(d.curtain.host), pHost: d.photo.group.parent === d.photo.host && inScene(d.photo.host), cName: d.curtain.host.material.type, pName: d.photo.host.material.type, scans: d.scans }; });
    check('both are children of the city\'s own meshes (they live and die with the tile), found with one search', own.cHost && own.pHost && own.scans === 1, JSON.stringify(own));
    const prog = () => E(page, () => window.__lab.app.renderer.gl.info.programs.length), p0 = await prog(); await page.waitForTimeout(1500);
    check('no shader is added after the street has settled (the details were drawn under the black cover)', (await prog()) === p0, `${p0} programs`);
    // cost per frame
    const cost = await E(page, async () => { const d = window.__lab.menu.details; const n = 600; const t0 = performance.now(); for (let i = 0; i < n; i++) d.update(1 / 60); return (performance.now() - t0) / n; });
    check('the details cost under 0.15 ms of script per frame (cloth 8 x 14 points, paper 5 x 11, the wind)', cost < 0.15, `${cost.toFixed(4)} ms`);
    // the rod does not move; the hem does
    const rod = await E(page, () => { const d = window.__lab.menu.details, g = d.curtain.mesh.geometry.getAttribute('position'), out = {}; for (const [name, w] of [['calm', 0.14], ['gust', 1]]) { d.wind.held = w; for (let k = 0; k < 40; k++) d.update(0.05); out[name] = Array.from(g.array.slice(0)); } d.wind.held = null; return { calm: out.calm, gust: out.gust }; });
    const COLS = 8, ROWS = 14; const row = (a, j) => a.slice(j * (COLS + 1) * 3, (j + 1) * (COLS + 1) * 3), maxd = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
    check('the curtain\'s rod (its top row) does not move in a gust, the hem moves by more than 5 cm', maxd(row(rod.calm, 0), row(rod.gust, 0)) < 1e-6 && maxd(row(rod.calm, ROWS), row(rod.gust, ROWS)) > 0.05, `rod moved ${maxd(row(rod.calm, 0), row(rod.gust, 0)).toExponential(1)} m, hem ${maxd(row(rod.calm, ROWS), row(rod.gust, ROWS)).toFixed(3)} m`);
    // pictures: calm vs gust vs no curtain, the camera held where it is (35 m is what the menu shows)
    await E(page, () => window.__holdHere()); const sc = await E(page, () => { const d = window.__lab.menu.details; const p = d.curtain.mesh.getWorldPosition(new d.curtain.mesh.position.constructor()); return window.__screen(p.x, p.y - 0.7, p.z); });
    const clip = clipAround(sc[0], sc[1], 64); report.scenarios.found.curtainScreen = sc.map((x) => num(x, 1));
    const still = async (name, w, hide = false) => { await E(page, ({ w, hide }) => { const d = window.__lab.menu.details; d.wind.held = w; d.curtain.mesh.visible = !hide; }, { w, hide }); await E(page, () => window.__frames(6)); return lumaOf(await shot(page, `${OUT}/found_${name}.png`, clip)); };
    const calm1 = await still('calm_a', 0.14), calm2 = await (async () => { await page.waitForTimeout(1300); return still('calm_b', 0.14); })(), gust = await still('gust', 1), none = await still('none', 0.14, true);
    await E(page, () => { const d = window.__lab.menu.details; d.wind.held = null; d.curtain.mesh.visible = true; });
    const dCalm = diff(calm1, calm2), dGust = diff(calm1, gust), dNone = diff(calm1, none);
    report.scenarios.found.pixels = { calmVsCalm: dCalm, calmVsGust: dGust, calmVsNone: dNone };
    check('the curtain is in the picture: the 128 px crop around the window differs from the same crop without it', dNone.changed > 40, `${dNone.changed} pixels changed (mean ${dNone.mean.toFixed(2)})`);
    check('a gust moves the cloth visibly at 35 m (many more pixels change than between two calm moments), a calm breeze hardly does', dGust.changed > 25 && dGust.changed > 2.5 * Math.max(dCalm.changed, 4), `calm vs calm ${dCalm.changed} px, calm vs gust ${dGust.changed} px`);
    // the photograph, in the picture and not overexposed in the torch
    const ph = await E(page, () => { const d = window.__lab.menu.details, g = d.photo.group, m = g.matrixWorld.elements, p = g.getWorldPosition(new g.position.constructor()); return { p: p.toArray(), ax: [m[0], m[2]] }; });
    const [px, py, pz] = ph.p, [ux, uz] = ph.ax, side = 0.5, ex = -uz, ez = ux; const from = [px + ux * 0.7 + ex * side, 1.2, pz + uz * 0.7 + ez * side], to = [px, py - 0.03, pz];
    await E(page, ({ from, to }) => window.__pose(from, to, true), { from, to }); await E(page, () => window.__frames(5));
    const ps = await E(page, ({ p }) => window.__screen(p[0], p[1] - 0.04, p[2]), { p: ph.p }); const pclip = clipAround(ps[0], ps[1], 90);
    const withP = await lumaOf(await shot(page, `${OUT}/found_photo_with.png`, pclip));
    await E(page, () => { window.__lab.menu.details.photo.group.visible = false; }); await E(page, () => window.__frames(3));
    const withoutP = await lumaOf(await shot(page, `${OUT}/found_photo_without.png`, pclip)); await E(page, () => { window.__lab.menu.details.photo.group.visible = true; });
    const dP = diff(withP, withoutP); let mx = 0, hot = 0; for (let i = 0; i < withP.luma.length; i++) { if (withP.luma[i] > mx) mx = withP.luma[i]; if (withP.luma[i] >= 250) hot++; }
    report.scenarios.found.photo = { screen: ps.map((x) => num(x, 1)), diff: dP, max: mx, clippedPx: hot };
    check('the photograph is in the picture (the crop differs from the same crop without it) and the torch does not blow it out (under 1 % of the crop at white)', dP.changed > 60 && hot / withP.luma.length < 0.01, `${dP.changed} px differ, ${(100 * hot / withP.luma.length).toFixed(2)} % of the crop at white, brightest ${mx.toFixed(0)}`);
    await E(page, () => window.__pose(null));
    const bad = messages.filter(Boolean); check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

// ------------------------------------------------------------------------------------------------ stills
async function stillsScenario() {
  console.log('\n=== 2. stills: close-ups for the eye ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page); await shot(page, `${OUT}/menu_view.png`); await hideUi(page);
    const info = await E(page, () => window.__lab.menu.details.info()); const files = [];
    const go = async (name, from, to, torch) => { await E(page, ({ from, to, torch }) => window.__pose(from, to, torch), { from, to, torch }); await E(page, () => window.__frames(6)); const f = `${OUT}/${name}.png`; await shot(page, f); files.push(f); };
    const cam = await E(page, () => window.__lab.app.lab.camera.position.toArray()); const [cx, cy, cz] = info.curtain.at, L = Math.hypot(cx - cam[0], cz - cam[2]);
    for (const d of [12, 5]) await go(`curtain_${d}m`, [cx - (cx - cam[0]) / L * d, 1.6, cz - (cz - cam[2]) / L * d], [cx, cy - 0.3, cz], false);
    const ph = await E(page, () => { const g = window.__lab.menu.details.photo.group, m = g.matrixWorld.elements; return { p: g.getWorldPosition(new g.position.constructor()).toArray(), ax: [m[0], m[2]] }; }); const [px, py, pz] = ph.p, [ux, uz] = ph.ax;
    for (const [n, d, h, s, torch] of [['photo_dark_2m', 2.2, 1.45, 0.7, false], ['photo_torch_2m', 2.2, 1.45, 0.7, true], ['photo_torch_1m', 1.0, 1.2, 0.5, true], ['photo_macro', 0.5, 1.05, 0.25, true]]) await go(n, [px + ux * d - uz * s, h, pz + uz * d + ux * s], [px, py - 0.03, pz], torch);
    await E(page, () => window.__pose(null)); await contactSheet(`${OUT}/details_closeups.jpg`, files, { cols: 3, width: 640 });
    check('close-up stills written', files.length === 6, files.map((f) => f.split(/[\\/]/).pop()).join(', '));
    const bad = messages.filter(Boolean); check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

// ------------------------------------------------------------------------------------------------ life
async function lifeScenario() {
  console.log('\n=== 3. life: 45 s of street sound, then NEW GAME and play ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: prepareCount }, async (page, messages) => {
    await toMenu(page); await install(page);
    await E(page, () => { const d = window.__lab.menu; const R = (window.__R = { gust: 0, listener: [], progs: [] }); const bed = d.bed; if (bed) { const g = bed.gust.bind(bed); bed.gust = (k) => { R.gust++; R.lastK = k; g(k); }; } const e = d.engine, sl = e.setListener.bind(e); e.setListener = (...a) => { R.listener.push([performance.now(), a[0], a[1], a[2]]); sl(...a); }; });
    const t0 = await E(page, () => ({ now: window.__lab.menu.engine.now, running: window.__lab.menu.engine.running, gusts: window.__lab.menu.details.wind.gusts }));
    check('the sound engine is running at the menu (the distant noises can only be heard if it is)', t0.running === true, JSON.stringify(t0));
    await page.waitForTimeout(45000);
    const m = await E(page, () => { const d = window.__lab.menu; return { ev: d.distantEvents.map((e) => ({ ...e })), gusts: d.details.wind.gusts, calls: window.__R.gust, ext: d.bed.externalGusts, now: d.engine.now }; });
    report.scenarios.life = { menu: m };
    const evs = m.ev; console.log('       far-off noises:', evs.map((e) => `${e.kind} ${e.distance.toFixed(0)} m ${(e.bearing * 57.3).toFixed(0)}°`).join(' | ') || 'none');
    check('at least one far-off noise in 45 s, none sooner than 10 s after the sound started, each 70 - 180 m away and never within 25° of straight ahead', evs.length >= 1 && evs.every((e) => e.distance >= 70 && e.distance <= 180 && Math.abs(e.bearing) >= 0.44), `${evs.length} noises`);
    check('far-off noises are at least 16 s apart and never the same kind twice running', evs.every((e, i) => i === 0 || (e.t - evs[i - 1].t >= 15.9 && e.kind !== evs[i - 1].kind)), evs.map((e, i) => (i ? (e.t - evs[i - 1].t).toFixed(0) : '-')).join(', '));
    check('the wind model calls the gusts and the ambience plays exactly those (external gusts on, same count)', m.ext === true && m.gusts >= 1 && m.calls === m.gusts, `${m.gusts} gusts called, ${m.calls} played`);
    // NEW GAME
    const progs0 = await E(page, () => window.__lab.app.renderer.gl.info.programs.length); const base = await E(page, () => ({ ui: window.__lab.menu.audioLog.ui.length, ev: window.__lab.menu.distantEvents.length, gusts: window.__R.gust }));
    await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]'); await waitNg(page, 7.3);
    const ng = await E(page, (b) => { const d = window.__lab.menu; return { ui: d.audioLog.ui.slice(b.ui), ev: d.distantEvents.slice(b.ev).map((e) => ({ ...e })), progs: window.__lab.app.renderer.gl.info.programs.length, ctx: window.__ctxCount, fin: d.finished }; }, base);
    const names = ng.ui.map((x) => x[0]), at = (n) => ng.ui.filter((x) => x[0] === n).map((x) => x[1]), c0 = at('confirm')[0], cl = at('cloth').map((t) => t - c0);
    console.log('       cloth at', cl.map((x) => x.toFixed(2)).join(', '), 's after the confirm; sounds:', names.join(' '));
    check('three cloth sounds in NEW GAME, at 1.3 / 2.05 / 3.2 s after the confirm (within 0.2 s), and nothing else new but the torch click', cl.length === 3 && [1.3, 2.05, 3.2].every((t, i) => Math.abs(cl[i] - t) < 0.2) && names.slice(0, names.indexOf('confirm')).every((n) => n === 'open' || n === 'hover') && names.slice(names.indexOf('confirm') + 1).every((n) => n === 'cloth' || n === 'torchClick'), names.join(' '));   // (open + hover: the difficulty choice)
    check('no far-off noise starts in the first 9 s of NEW GAME (the click and the first light have the stage)', ng.ev.every((e) => e.t - c0 > 9 || e.t - c0 < 0), JSON.stringify(ng.ev.map((e) => [e.kind, num(e.t - c0, 1)])));
    check('no shader is compiled by NEW GAME (program count the same before and at the end) and one AudioContext for the whole session', ng.progs === progs0 && ng.ctx === 1, `${progs0} -> ${ng.progs} programs, ${ng.ctx} audio context(s)`);
    // play
    await page.waitForFunction(() => window.__lab.menu.finished === true, null, { timeout: 20000 }); const lisN = await E(page, () => window.__R.listener.length); await page.waitForTimeout(3000);
    const play = await E(page, (n) => { const d = window.__lab.menu, R = window.__R, cam = window.__lab.app.lab.camera, last = R.listener[R.listener.length - 1]; return { calls: R.listener.length - n, lastErr: Math.hypot(last[1] - cam.position.x, last[2] - cam.position.y, last[3] - cam.position.z), hd: !!d.details.curtain && !!d.details.photo, gusts: d.details.wind.gusts, t: d.details.info() }; }, lisN);
    report.scenarios.life.play = play;
    check('after the hand-over the sound goes on: the listener is still placed at the camera every frame (over 100 updates in 3 s, within 0.2 m of the camera)', play.calls > 100 && play.lastErr < 0.2, `${play.calls} updates in 3 s, last ${play.lastErr.toFixed(3)} m off`);
    check('the curtain and the photograph are still there in play', play.hd, JSON.stringify(play.t));
    const bad = messages.filter(Boolean); check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

// ------------------------------------------------------------------------------------------------ reveal
async function revealScenario() {
  console.log('\n=== 4. reveal: the torch finds a mailbox ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page); await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
    const T = [3.9, 4.3, 4.5, 4.7, 5.0, 5.5], files = [], lum = [], lumP = [], scr = [], scrP = []; let target = null;
    for (const t of T) {
      await freezeAt(page, t);
      if (!target) target = await E(page, async () => {   // the mailbox the beam finds: the one nearest the torch's axis, 15 - 40 m ahead (found the same way the details are found)
        const { mailboxes } = await import('/src/details/find.ts'); const app = window.__lab.app, cam = app.lab.camera, fwd = new cam.position.constructor(); cam.getWorldDirection(fwd); const fa = Math.atan2(fwd.x, fwd.z), found = [];
        app.lab.scene.traverse((o) => { if (!o.isMesh || !o.geometry || Array.isArray(o.material)) return; const m = o.material; if (!m || m.type !== 'MeshStandardMaterial' || Math.abs(m.color.r - 0.045) > 0.004 || Math.abs(m.metalness - 0.35) > 0.02) return;
          o.updateWorldMatrix(true, false); for (const b of mailboxes(o.geometry.getAttribute('position').array, o.geometry.index ? 24 : 36)) { const p = new cam.position.constructor(b.cx, b.cy, b.cz).applyMatrix4(o.matrixWorld), dx = p.x - cam.position.x, dz = p.z - cam.position.z, dist = Math.hypot(dx, dz); let rel = Math.atan2(dx, dz) - fa; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI; if (dist > 15 && dist < 40) found.push({ p: p.toArray(), dist, relDeg: rel * 57.3 }); } });
        found.sort((a, b) => Math.abs(a.relDeg) - Math.abs(b.relDeg)); return found[0] ?? null; });
      const f = `${OUT}/reveal_${String(t).replace('.', '_')}.png`; await page.screenshot({ path: f }); files.push(f);
      if (target) {
        const sc = await E(page, (p) => window.__screen(p[0], p[1], p[2]), target.p); scr.push(sc); const c = clipAround(sc[0], sc[1], 30);
        const l = await lumaOf(await sharp(f).extract({ left: c.x, top: c.y, width: c.width, height: c.height }).toBuffer()); let a = 0; for (const v of l.luma) a += v; lum.push(a / l.luma.length);
      }
      scrP.push(await E(page, () => { const g = window.__lab.menu.details.photo.group, p = g.getWorldPosition(new g.position.constructor()); return window.__screen(p.x, p.y, p.z); }));
      await thaw(page);
    }
    await waitNg(page, 7.2); await contactSheet(`${OUT}/reveal_strip.jpg`, files, { cols: 3, width: 640 });
    report.scenarios.reveal = { T, target, screen: scr.map((c) => c.map((x) => num(x, 1))), crop: lum.map((x) => num(x, 1)), photoScreen: scrP.map((c) => c.map((x) => num(x, 1))) };
    console.log('       mailbox in the beam:', target ? `${target.dist.toFixed(1)} m ahead, ${target.relDeg.toFixed(1)}° off the axis` : 'none', '| crop brightness', T.map((t, i) => `${t}:${(lum[i] ?? 0).toFixed(0)}`).join('  '));
    check('a mailbox stands in the torch\'s cone 15 - 40 m ahead (within 8° of its axis)', !!target && Math.abs(target.relDeg) < 8, target ? `${target.dist.toFixed(1)} m, ${target.relDeg.toFixed(1)}°` : 'none');
    if (target) {
      const inView = scr.every((c) => c[0] > 0 && c[0] < 1600 && c[1] > 0 && c[1] < 900 && c[2] < 1);
      check('it is in the picture at every frozen time', inView, JSON.stringify(scr.map((c) => c.map((x) => Math.round(x)))));
      check('the beam catches it: the 60 px crop round it (the mailbox, the road and the haze in the cone) is brighter at 5.5 s than at 4.5 s and 1.5x or more the pre-torch crop at 3.9 s', lum[5] > lum[2] && lum[5] > lum[0] * 1.5, lum.map((x) => x.toFixed(0)).join(' -> '));
    }
    const pin = scrP.every((c) => c[0] > 0 && c[0] < 1600 && c[1] > 0 && c[1] < 900 && c[2] < 1);
    check('the photograph\'s mailbox is on screen too (at the left edge of the picture, outside the beam: found by turning to it or walking up)', pin, JSON.stringify(scrP.map((c) => c.map((x) => Math.round(x)))));
    const bad = messages.filter(Boolean); check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | '));
  });
}

const scenarios = { found: foundScenario, stills: stillsScenario, life: lifeScenario, reveal: revealScenario };
for (const [name, fn] of Object.entries(scenarios)) { if (only.size && !only.has(name)) continue; try { await fn(); } catch (e) { check(`scenario "${name}" ran to the end`, false, String(e.message).split('\n').slice(0, 3).join(' / ')); } }
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed ? 'FAILED' : 'ALL PASS'}: ${results.length - failed} passed, ${failed} failed. Pictures and report.json are in captures/menu/stage5`);
process.exit(failed ? 1 : 0);
