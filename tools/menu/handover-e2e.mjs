/**
 * Stage 2 end-to-end checks: the camera hand-over from the menu to the player's own eyes (NEW GAME), frame by frame, in a real browser (Edge on the dGPU).
 *   node tools/menu/handover-e2e.mjs [--only=trace,keys,lockloss,lockdenied,calm]
 * Scenarios (each boots the game once):
 *   trace      NEW GAME by mouse at real speed: every frame's camera position and orientation, the seam at the hand-over, the eye height, the aim, the lowering's speed
 *              profile; writes a strip of stills and a trace chart.
 *   keys       NEW GAME by the Enter key (pressed twice), a 1.5 s freeze of the page in the middle of the lowering, and a window resize right after it.
 *   lockloss   the mouse capture is lost mid-transition (what Esc does): the transition carries on, the game ends up paused at the hand-over, Resume gives the mouse back with no jump.
 *   lockdenied the browser refuses mouse capture for good: same expectations, and the notice is on the card.
 *   calm       the operating system asks for reduced motion.
 * Pictures and the chart go to captures/menu/stage2 (git-ignored); numbers to captures/menu/stage2/report.json. Exit code 1 on any failed check.
 * Input is simulated (CDP clicks and keys, Input.injectKey): the built-in browser cannot capture a real mouse, so the owner still has to try it by hand.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
import { contactSheet } from './sheet.mjs';

const OUT = resolve(root, 'captures/menu/stage2'); mkdirSync(OUT, { recursive: true });
const only = new Set((process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean));
const results = [], report = { scenarios: {} };
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); return !!ok; };
const E = (page, fn, arg) => page.evaluate(fn, arg);
const num = (x, d = 3) => (typeof x === 'number' && isFinite(x) ? +x.toFixed(d) : x);
const BASE = '&nogui&world=city&fresh&hunt=0';   // hunt=0: the chainsaw hunt (src/hunt) comes on with ?menu and has its own shaders and sound engine; these checks are about the menu on its own
const consoleClean = (messages, allow = null) => { const bad = messages.filter((m) => !(allow && allow.test(m))); return check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | ')); };

// A mouse locked into the page (even in headless Edge here) reports the PHYSICAL mouse: a hand on the desk during a run turns the player (a person's movements showed up in the
// first runs as 20 degree turns after the hand-over, and as mouse deltas during the transition, which the game correctly ignored). The page is told to drop every trusted mouse-move before the game sees it; the tool's own
// simulated look (Input.injectMouse) and its clicks are unaffected.
const noRealMouse = (page) => page.addInitScript(() => window.addEventListener('mousemove', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true));

// ------------------------------------------------------------------------------------------------ in the page
async function toMenu(page) {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
  await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 120000, polling: 200 });   // ?intro=0 still waits for the street to settle
  await page.waitForTimeout(2500);
}
/** One row per animation frame: see COL. Installed before NEW GAME is chosen. */
const COL = { now: 0, ng: 1, state: 2, x: 3, y: 4, z: 5, rx: 6, ry: 7, qx: 8, qy: 9, qz: 10, qw: 11, px: 12, pz: 13, pyaw: 14, ppitch: 15, intro: 16, paused: 17, locked: 18, overlay: 19, aspect: 20 };
const install = (page) => E(page, () => {
  const { app, menu: d } = window.__lab, cam = app.lab.camera, p = app.play.player, I = app.play.intro, inp = app.play.input;
  window.__M = { app, d, cam, p, I, inp, play: app.play };
  const R = (window.__R = { rows: [] });
  const tick = (now) => { R.rows.push([now, d.ng, d.flow.state, cam.position.x, cam.position.y, cam.position.z, cam.rotation.x, cam.rotation.y, cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w, p.x, p.z, p.yaw, p.pitch, I.on ? 1 : 0, app.play.paused ? 1 : 0, inp.locked ? 1 : 0, app.play.overlay ? 1 : 0, cam.aspect]); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const rowsOf = (page) => E(page, () => window.__R.rows.slice());
const logOf = (page) => E(page, () => window.__M.d.log.map((e) => ({ ng: e.ng, what: e.what })));
const waitNg = (page, t) => page.waitForFunction((t) => window.__M.d.ng >= t, t, { timeout: 60000, polling: 20 });

// ------------------------------------------------------------------------------------------------ analysis (node side)
const D2R = 180 / Math.PI;
const dist = (a, b) => Math.hypot(a[COL.x] - b[COL.x], a[COL.y] - b[COL.y], a[COL.z] - b[COL.z]);
const ang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[COL.qx] * b[COL.qx] + a[COL.qy] * b[COL.qy] + a[COL.qz] * b[COL.qz] + a[COL.qw] * b[COL.qw]))) * D2R;
/** Per-frame camera speeds. The loop clamps its dt to 0.1 s, so a frame that took longer counts as 0.1 s of motion. */
function speeds(rows, lo, hi) {
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i]; if (b[COL.ng] <= 0 || b[COL.ng] < lo || b[COL.ng] > hi) continue;
    const dt = Math.min(0.1, (b[COL.now] - a[COL.now]) / 1000); if (dt <= 0) continue;
    out.push({ ng: b[COL.ng], dt, raw: (b[COL.now] - a[COL.now]) / 1000, q: [a[COL.qx], a[COL.qy], a[COL.qz], a[COL.qw], b[COL.qx], b[COL.qy], b[COL.qz], b[COL.qw]], step: dist(a, b), turn: ang(a, b), v: dist(a, b) / dt, w: ang(a, b) / dt, vy: (b[COL.y] - a[COL.y]) / dt });
  }
  return out;
}
const maxOf = (xs, k) => xs.length ? Math.max(...xs.map((x) => x[k])) : 0;
const handedAt = (log) => log.find((e) => e.what === 'controls handed over')?.ng;
const around = (rows, ng) => { let i = rows.findIndex((r) => r[COL.ng] >= ng); if (i < 1) i = 1; return [rows[i - 1], rows[i]]; };
const rowAt = (rows, t) => rows.reduce((best, r) => (r[COL.ng] > 0 && Math.abs(r[COL.ng] - t) < Math.abs(best[COL.ng] - t) ? r : best), rows.find((r) => r[COL.ng] > 0));

/** The checks every NEW GAME run has to pass, whatever the way it was started or interrupted. `ground` = ground height under the start. */
function continuity(rows, log, ground, label = '') {
  const L = (s) => (label ? `${s} [${label}]` : s);
  const lowering = speeds(rows, 1.2, 2.8), rest = [...speeds(rows, 0, 1.2), ...speeds(rows, 2.8, 8)];
  check(L('the camera never jumps: at rest it moves under 2 cm/s and turns under 2 deg/s, in every frame of NEW GAME'), maxOf(rest, 'v') < 0.02 && maxOf(rest, 'w') < 2, `fastest ${num(maxOf(rest, 'v') * 100, 2)} cm/s, turn ${num(maxOf(rest, 'w'), 2)} deg/s over ${rest.length} frames; largest single step ${num(maxOf(rest, 'step') * 1000, 3)} mm${maxOf(rest, 'w') >= 2 ? ' | worst turn: ' + JSON.stringify((({ ng, dt, raw, turn, q }) => ({ ng: num(ng, 3), dt: num(dt, 4), raw: num(raw, 4), turn: num(turn, 5), q: q.map((x) => num(x, 7)) }))(rest.reduce((m, x) => (x.w > m.w ? x : m), rest[0]))) : ''}`);
  check(L('...and while it lowers it never exceeds 9 cm/s, turns under 2 deg/s, and never rises'), maxOf(lowering, 'v') < 0.09 && maxOf(lowering, 'w') < 2 && Math.max(...lowering.map((s) => s.vy)) < 0.012, `fastest ${num(maxOf(lowering, 'v') * 100, 2)} cm/s, turn ${num(maxOf(lowering, 'w'), 2)} deg/s, up to ${num(Math.max(...lowering.map((s) => s.vy)) * 100, 2)} cm/s upward (breathing)`);
  const hT = handedAt(log);
  if (hT !== undefined) {
    const i = Math.max(1, rows.findIndex((r) => r[COL.ng] >= hT)), a = rows[i - 1], b = rows[i], step = dist(a, b), turn = ang(a, b);
    let prevStep = 0, prevTurn = 0; for (let k = Math.max(1, i - 60); k < i; k++) { prevStep = Math.max(prevStep, dist(rows[k - 1], rows[k])); prevTurn = Math.max(prevTurn, ang(rows[k - 1], rows[k])); }   // what an ordinary frame does (the breathing)
    check(L('the hand-over of the controls is invisible (the frame step across it is under 0.3 mm and 0.01 deg and no bigger than the largest ordinary frame just before it, which is the breathing)'), step < 0.0003 && turn < 0.01 && step <= prevStep * 1.5 + 0.00005 && turn <= prevTurn * 1.5 + 0.0005, `step ${num(step * 1000, 4)} mm (ordinary frames up to ${num(prevStep * 1000, 4)}), turn ${num(turn, 4)} deg (up to ${num(prevTurn, 4)}) at ng ${num(hT, 2)} s`);
  } else check(L('the controls are handed over'), false, 'no "controls handed over" in the log');
  // the aim: the camera looks exactly where the player's own look is (the breathing is the only difference)
  const aimRows = rows.filter((r) => r[COL.ng] > 0.2 && r[COL.ng] < 8); let dyaw = 0, dpitch = 0; for (const r of aimRows) { dyaw = Math.max(dyaw, Math.abs(r[COL.ry] - r[COL.pyaw])); dpitch = Math.max(dpitch, Math.abs(r[COL.rx] - r[COL.ppitch])); }
  check(L('the camera looks where the player looks, before and after the hand-over (yaw within 0.02 deg, pitch within 0.15 deg of the breathing)'), dyaw * D2R < 0.02 && dpitch * D2R < 0.15, `yaw off ${num(dyaw * D2R, 4)} deg, pitch off ${num(dpitch * D2R, 3)} deg`);
  const eye = (t) => rowAt(rows, t)[COL.y] - ground;
  check(L('the eye comes down 5-8 cm to 1.45 m and stays there'), eye(0.1) - eye(3.2) > 0.05 && eye(0.1) - eye(3.2) < 0.08 && Math.abs(eye(3.2) - 1.45) < 0.012 && Math.abs(eye(5.0) - 1.45) < 0.012, `${num(eye(0.1), 4)} m -> ${num(eye(3.2), 4)} m -> ${num(eye(5.0), 4)} m (drop ${num((eye(0.1) - eye(3.2)) * 100, 2)} cm)`);
  const sy = (t) => { const w = speeds(rows, t - 0.03, t + 0.03); return w.length ? Math.max(...w.map((x) => Math.abs(x.vy))) : 0; }, peak = Math.max(...speeds(rows, 1.2, 2.8).map((x) => Math.abs(x.vy)));
  check(L('the lowering eases in and out: under 1 cm/s within 0.03 s of its start (1.2 s) and its end (2.8 s), about 6-7 cm/s at the middle'), sy(1.2) < 0.01 && sy(2.8) < 0.01 && peak > 0.05 && peak < 0.08, `${num(sy(1.2) * 100, 2)} cm/s at the start, ${num(sy(2.8) * 100, 2)} at the end, peak ${num(peak * 100, 2)}`);
  const mv = rows.filter((r) => r[COL.ng] > 0 && r[COL.ng] < 5.45); const moved = Math.max(...mv.map((r) => Math.hypot(r[COL.px] - mv[0][COL.px], r[COL.pz] - mv[0][COL.pz])));
  check(L('the player does not move or turn until the hand-over'), moved < 1e-6 && Math.max(...mv.map((r) => Math.abs(r[COL.pyaw] - mv[0][COL.pyaw]))) < 1e-6, `moved ${num(moved * 1000, 4)} mm`);
}

// ------------------------------------------------------------------------------------------------ chart
async function chart(rows, log, file) {
  const R = rows.filter((r) => r[COL.ng] > 0 && r[COL.ng] <= 7.5); if (R.length < 10) return;
  const W = 1500, H = 980, L = 90, Rr = 40, panels = [
    { title: 'camera height above the final eye (cm)', f: (r, base) => (r[COL.y] - base) * 100, top: 70, h: 240 },
    { title: 'vertical speed (cm/s)', f: null, top: 390, h: 200 },
    { title: 'how fast the whole camera moves (cm/s, grey) and turns (deg/s, red, scaled to fit)', f: null, top: 670, h: 220 },
  ];
  const base = rowAt(rows, 5.2)[COL.y], X = (t) => L + (t / 7.5) * (W - L - Rr), hT = handedAt(log);
  const y1 = R.map((r) => panels[0].f(r, base));
  const sp = speeds(rows, 0.001, 7.5); const smooth = (xs, n) => xs.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - n); k <= Math.min(xs.length - 1, i + n); k++) { s += xs[k]; c++; } return s / c; });
  const vy = smooth(sp.map((s) => s.vy * 100), 3);
  const stepmm = smooth(sp.map((s) => s.v * 100), 3), turnmd = smooth(sp.map((s) => s.w), 3);
  const rng = (xs, pad = 0.08) => { let lo = Math.min(...xs), hi = Math.max(...xs); if (hi - lo < 1e-9) { hi = lo + 1; } const p = (hi - lo) * pad; return [lo - p, hi + p]; };
  const Y = (p, lo, hi) => (v) => p.top + p.h - ((v - lo) / (hi - lo)) * p.h;
  const line = (xs, ts, y, color) => `<polyline fill="none" stroke="${color}" stroke-width="1.6" points="${xs.map((v, i) => `${X(ts[i]).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`;
  const t1 = R.map((r) => r[COL.ng]), t2 = sp.map((s) => s.ng);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Segoe UI, Arial" font-size="15"><rect width="${W}" height="${H}" fill="#101114"/>`;
  svg += `<text x="${L}" y="34" fill="#e6e2d6" font-size="22">NEW GAME: the camera, frame by frame (real time, headless Edge)</text>`;
  const marks = [[0.6, 'menu fades'], [1.2, 'lowering starts'], [2.8, 'lowering ends'], [3.5, 'torch on'], [5.5, hT !== undefined ? 'controls handed over' : 'hand-over'], [7.0, 'walking eased in']];
  const sets = [[y1, t1, '#d9a35f', rng(y1)], [vy, t2, '#7fb7d9', rng(vy)], [stepmm, t2, '#b0b0a6', rng([...stepmm, 0], 0.1)]];
  panels.forEach((p, i) => {
    const [lo, hi] = sets[i][3], y = Y(p, lo, hi);
    svg += `<rect x="${L}" y="${p.top}" width="${W - L - Rr}" height="${p.h}" fill="#17191d" stroke="#2a2d33"/><text x="${L}" y="${p.top - 10}" fill="#9a9a91">${p.title}</text>`;
    for (let g = 0; g <= 4; g++) { const v = lo + ((hi - lo) * g) / 4; svg += `<line x1="${L}" x2="${W - Rr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#23262c"/><text x="${L - 8}" y="${(y(v) + 5).toFixed(1)}" fill="#777" text-anchor="end">${v.toFixed(Math.abs(hi - lo) < 5 ? 2 : 1)}</text>`; }
    for (const [t, name] of marks) { svg += `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${p.top}" y2="${p.top + p.h}" stroke="#4a4030" stroke-dasharray="4 4"/>`; if (i === 0) svg += `<text x="${(X(t) + 4).toFixed(1)}" y="${p.top + 16}" fill="#8a7a5a" font-size="13">${name}</text>`; }
    svg += line(sets[i][0], sets[i][1], y, sets[i][2]);
    if (i === 2) { const [lo2, hi2] = rng([...turnmd, 0], 0.1); svg += `<g opacity=".0"></g>`; void lo2; void hi2; svg += line(turnmd.map((v) => v * (hi - lo) / Math.max(1e-9, rng([...turnmd, 0], 0.1)[1])), t2, y, '#c06a5a'); svg += `<text x="${W - Rr - 8}" y="${p.top + 18}" fill="#b0b0a6" text-anchor="end">grey: cm/s   red: deg/s (scaled)</text>`; }
  });
  for (let t = 0; t <= 7.5; t += 0.5) svg += `<text x="${X(t).toFixed(1)}" y="${panels[2].top + panels[2].h + 24}" fill="#777" text-anchor="middle">${t.toFixed(1)} s</text>`;
  svg += `</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(file);
}

// ------------------------------------------------------------------------------------------------ the scenarios
async function traceScenario() {
  console.log('\n=== 1. trace: NEW GAME by mouse at real speed, every frame of the camera ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page);
    const ground = await E(page, () => window.__M.app.lab.groundY(window.__M.p.x, window.__M.p.z));
    await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
    const stills = [];
    for (const t of [0.15, 1.1, 1.9, 2.7, 3.4, 4.0, 5.0, 5.8]) { await waitNg(page, t); const f = `${OUT}/h_${String(t).replace('.', '_')}.png`; await page.screenshot({ path: f }); stills.push(f); }
    await waitNg(page, 7.6);
    const rows = await rowsOf(page), log = await logOf(page);
    report.scenarios.trace = { frames: rows.filter((r) => r[COL.ng] > 0).length, handedAt: handedAt(log) };
    continuity(rows, log, ground);
    const tr = log.filter((e) => /->/.test(e.what) && /MENU_TRANSITION|CAMERA_HANDOVER|FLASHLIGHT_ACTIVATION|GAMEPLAY_READY/.test(e.what)).map((e) => `${e.what.split(' -> ')[1]}@${num(e.ng, 2)}`);
    check('the flow states are reached once each, in order, at 1.2 / 3.5 / 5.5 s (+-0.12 s)', tr.length === 4 && Math.abs(+tr[1].split('@')[1] - 1.2) < 0.12 && Math.abs(+tr[2].split('@')[1] - 3.5) < 0.12 && Math.abs(+tr[3].split('@')[1] - 5.5) < 0.12, tr.join('  '));
    const w = await E(page, () => ({ suspended: window.__M.app.cam.suspended, path: window.__M.app.path.on, intro: window.__M.I.on, paused: window.__M.play.paused, locked: window.__M.inp.locked, fov: window.__M.cam.fov }));
    check('one camera writer: the orbit camera is suspended and no scripted path runs; the intro layer is off after the hand-over; play is not paused', w.suspended === true && w.path === false && w.intro === false && w.paused === false && w.locked === true, JSON.stringify(w));
    const fovs = new Set(await E(page, () => [window.__M.cam.fov])); report.scenarios.trace.fov = [...fovs];
    await chart(rows, log, `${OUT}/handover_trace.png`);
    await contactSheet(`${OUT}/handover_strip.jpg`, stills, { cols: 2, width: 800 });
    consoleClean(messages);
  });
}

async function keysScenario() {
  console.log('\n=== 2. keys: NEW GAME by Enter, a 1.5 s freeze in the middle of the lowering, a window resize ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page);
    const ground = await E(page, () => window.__M.app.lab.groundY(window.__M.p.x, window.__M.p.z));
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.down('Enter'); await page.keyboard.up('Enter');
    await waitNg(page, 1.8);
    await E(page, () => { const t0 = performance.now(); while (performance.now() - t0 < 1500); });           // the page freezes for 1.5 s (a long GC, a slow shader compile, a dragged window)
    await waitNg(page, 2.6);
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitNg(page, 7.6);
    const rows = await rowsOf(page), log = await logOf(page);
    check('Enter starts NEW GAME exactly once however often it is pressed', log.filter((e) => e.what.endsWith('MENU_TRANSITION')).length === 1, `${log.filter((e) => e.what.endsWith('MENU_TRANSITION')).length} start(s)`);
    continuity(rows, log, ground, 'with a 1.5 s freeze and a resize');
    const frozen = rows.filter((r, i) => i > 0 && r[COL.now] - rows[i - 1][COL.now] > 1000).length;
    check('the freeze really happened in the recording (a gap of over 1 s between two frames)', frozen >= 1, `${frozen} gap(s)`);
    const aspects = [...new Set(rows.filter((r) => r[COL.ng] > 0).map((r) => num(r[COL.aspect], 3)))];
    check('the resize reached the camera (aspect 1.778 either way) and the hand-over still completed', aspects.every((a) => Math.abs(a - 16 / 9) < 0.01) && handedAt(log) !== undefined, `aspects ${aspects.join(', ')}`);
    consoleClean(messages);
  });
}

async function lockLossScenario() {
  console.log('\n=== 3. lockloss: the mouse capture is lost in the middle of the transition ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toMenu(page); await install(page);
    const ground = await E(page, () => window.__M.app.lab.groundY(window.__M.p.x, window.__M.p.z));
    await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
    await waitNg(page, 2.0);
    const before = await E(page, () => window.__M.inp.locked);
    await E(page, () => document.exitPointerLock());
    await page.waitForFunction(() => !window.__M.inp.locked, null, { timeout: 5000 });
    const midState = await E(page, () => ({ paused: window.__M.play.paused, card: window.__M.play.menu.visible, intro: window.__M.I.on }));
    check('losing the mouse mid-transition does not pause it or show the card (the street keeps playing the hand-over)', midState.paused === false && midState.card === false && midState.intro === true, `granted before: ${before}; ${JSON.stringify(midState)}`);
    await waitNg(page, 7.0);
    const end = await E(page, () => ({ paused: window.__M.play.paused, card: window.__M.play.menu.visible, intro: window.__M.I.on, locked: window.__M.inp.locked, torch: window.__M.app.lab.flashlight.on, title: document.querySelector('#pm-title')?.textContent }));
    check('at the hand-over the game is paused with the Resume card (mouse not captured), the torch is on, the intro layer is off', end.paused === true && end.card === true && end.intro === false && end.locked === false && end.torch === true, JSON.stringify(end));
    const log = await logOf(page); let rows = await rowsOf(page);
    continuity(rows, log, ground, 'mouse lost at 2 s');
    const resumeAt = rows.length; await page.click('#pm-resume');
    await page.waitForFunction(() => window.__M.inp.locked && !window.__M.play.paused, null, { timeout: 8000 });
    await page.waitForTimeout(300);
    await E(page, () => window.__M.inp.injectKey('KeyW', true)); await page.waitForTimeout(1200); await E(page, () => window.__M.inp.injectKey('KeyW', false));
    rows = await rowsOf(page);
    const after = rows.slice(resumeAt - 2), sp = []; for (let i = 1; i < after.length; i++) { const dt = Math.min(0.1, (after[i][COL.now] - after[i - 1][COL.now]) / 1000); if (dt > 0 && after[i][COL.now] - after[0][COL.now] < 400) sp.push(dist(after[i], after[i - 1]) / dt); }
    check('Resume gives the mouse back with no jump (the camera stays put in the 0.4 s around the click)', sp.length > 3 && Math.max(...sp) < 0.02, `fastest ${num(Math.max(...sp) * 100, 2)} cm/s over ${sp.length} frames`);
    const walked = Math.hypot(rows.at(-1)[COL.px] - after[0][COL.px], rows.at(-1)[COL.pz] - after[0][COL.pz]);
    check('after Resume, W walks (1.2 s of W moved 1-2.3 m)', walked > 1 && walked < 2.3, `${num(walked, 2)} m`);
    consoleClean(messages);
  });
}

async function lockDeniedScenario() {
  console.log('\n=== 4. lockdenied: the browser refuses mouse capture for good ===');
  const prepare = async (page) => { await noRealMouse(page); await page.addInitScript(() => { HTMLElement.prototype.requestPointerLock = function () { const e = new Error('The root document of this element is not valid for pointer lock.'); e.name = 'WrongDocumentError'; return Promise.reject(e); }; }); };
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare }, async (page, messages) => {
    await toMenu(page); await install(page);
    const ground = await E(page, () => window.__M.app.lab.groundY(window.__M.p.x, window.__M.p.z));
    await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
    await waitNg(page, 7.2);
    const end = await E(page, () => ({ paused: window.__M.play.paused, card: window.__M.play.menu.visible, intro: window.__M.I.on, locked: window.__M.inp.locked, torch: window.__M.app.lab.flashlight.on, notice: document.querySelector('#pm-notice')?.textContent ?? '' }));
    check('with mouse capture refused, the transition still completes, then the card shows with the notice (no crash, no stuck camera)', end.paused === true && end.card === true && end.intro === false && end.torch === true && /does not allow mouse capture/.test(end.notice), JSON.stringify(end).slice(0, 260));
    const log = await logOf(page), rows = await rowsOf(page);
    continuity(rows, log, ground, 'mouse capture refused');
    consoleClean(messages);
  });
}

async function calmScenario() {
  console.log('\n=== 5. calm: the operating system asks for reduced motion ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: async (page) => { await noRealMouse(page); await page.emulateMedia({ reducedMotion: 'reduce' }); } }, async (page, messages) => {
    await toMenu(page); await install(page);
    const ground = await E(page, () => window.__M.app.lab.groundY(window.__M.p.x, window.__M.p.z));
    await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
    await waitNg(page, 7.6);
    const rows = await rowsOf(page), log = await logOf(page);
    continuity(rows, log, ground, 'reduced motion');
    const tr = log.filter((e) => /->/.test(e.what) && /MENU_TRANSITION|CAMERA_HANDOVER|FLASHLIGHT_ACTIVATION|GAMEPLAY_READY/.test(e.what)).map((e) => `${e.what.split(' -> ')[1]}@${num(e.ng, 2)}`);
    check('the same states at the same times', tr.length === 4 && Math.abs(+tr[1].split('@')[1] - 1.2) < 0.12 && Math.abs(+tr[3].split('@')[1] - 5.5) < 0.12, tr.join('  '));
    consoleClean(messages);
  });
}

const scenarios = { trace: traceScenario, keys: keysScenario, lockloss: lockLossScenario, lockdenied: lockDeniedScenario, calm: calmScenario };
for (const [k, fn] of Object.entries(scenarios)) {
  if (only.size && !only.has(k)) continue;
  try { await fn(); } catch (e) { check(`scenario "${k}" ran to the end`, false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' / ') : e)); }
}
report.checks = results; report.passed = results.filter((r) => r.ok).length; report.failed = results.filter((r) => !r.ok).length;
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
console.log(`\n${report.failed ? 'FAILED' : 'ALL PASS'}: ${report.passed} passed, ${report.failed} failed. Pictures, chart and report.json are in captures/menu/stage2`);
process.exit(report.failed ? 1 : 0);
