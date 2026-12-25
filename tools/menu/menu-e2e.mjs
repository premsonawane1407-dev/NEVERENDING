/**
 * Stage 1 end-to-end checks of the cinematic opening + main menu, in a real browser (Edge on the dGPU), and the stills the owner looks at.
 *   node tools/menu/menu-e2e.mjs [--only=stills,realtime,skip,gate,calm,nointro]
 * Scenarios (each boots the game once): stills (frame strips, camera smoothness, lamps, every menu screen and its sounds), realtime (the opening at real speed with
 * frame times, then NEW GAME with the guards), skip (autoplay refused until a key, then skip), gate (the click-to-begin gate), calm (reduced motion), nointro (?intro=0).
 * Pictures go to captures/menu/stage1 (git-ignored); numbers to captures/menu/stage1/report.json. Exit code 1 on any failed check.
 * Input is simulated (CDP clicks and keys, and Input.injectKey for held keys): the built-in browser cannot capture a real mouse, so the owner still has to try it by hand.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root, withPage } from '../perf/browser.mjs';
import { contactSheet } from './sheet.mjs';

const OUT = resolve(root, 'captures/menu/stage1'); mkdirSync(`${OUT}/frames`, { recursive: true });
const only = new Set((process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean));
const results = [], report = { scenarios: {} };
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); return !!ok; };
const E = (page, fn, arg) => page.evaluate(fn, arg);
const num = (x, d = 3) => (typeof x === 'number' && isFinite(x) ? +x.toFixed(d) : x);
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : NaN; };
const lumaOf = async (buf) => { const st = await sharp(buf).stats(); return +(0.2126 * st.channels[0].mean + 0.7152 * st.channels[1].mean + 0.0722 * st.channels[2].mean).toFixed(1); };
// hunt=0: the chainsaw hunt (src/hunt) switches itself on with ?menu and builds its own AudioEngine, which would be a second AudioContext; these checks are about the menu and the opening on their own
const BASE = '&nogui&world=city&fresh&hunt=0' + (process.env.MENU_QUERY ?? '');   // MENU_QUERY="&nodetails" for A/B runs
const countAudioContexts = (page) => page.addInitScript(() => { window.__ctxCount = 0; const A = window.AudioContext; if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); window.__ctxCount++; } }; });
// A strict autoplay policy cannot be forced in this headless Edge (it starts sound anyway), so the refusal is simulated: a new AudioContext starts suspended and resume() stays pending until the page has had a key or a click, as in a real browser.
const refuseAudioUntilGesture = (page) => page.addInitScript(() => {
  window.__ctxCount = 0; window.__gesture = false; for (const g of ['keydown', 'pointerdown', 'mousedown']) window.addEventListener(g, () => { window.__gesture = true; }, true);
  const A = window.AudioContext; if (!A) return;
  window.AudioContext = class extends A { constructor(...a) { super(...a); window.__ctxCount++; if (!window.__gesture) { this.suspend(); const real = this.resume.bind(this); this.resume = () => (window.__gesture ? real() : new Promise(() => {})); } } };
});
const EXPECTED_WARNING = /AudioContext was not allowed to start/;   // what Chrome says when the autoplay policy is strict and nobody has clicked yet: the very thing the gate is for
const consoleClean = (messages, allow = null) => { const bad = messages.filter((m) => !(allow && allow.test(m))); return check('console is clean (no errors, no warnings)', bad.length === 0, bad.slice(0, 4).join(' | ')); };

async function ready(page, idle) {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
  await E(page, () => { const lab = window.__lab, app = lab.app, d = lab.menu; window.__M = { lab, app, d, play: app.play, cam: app.lab.camera, ui: d.ui, inp: app.play.input, p: app.play.player }; });
  if (idle) {   // pump the streamer by hand: the loop is paused so the opening stays at its start
    await E(page, () => { const { app } = window.__M; app.paused = true; });
    await E(page, () => { const { app } = window.__M; for (let i = 0; i < 6000 && app.lab.city.stats.queued > 0; i++) app.still(12); for (let i = 0; i < 40; i++) app.still(12); window.__M.d.seek(0); });   // seek prepares the opening on the settled street
  }
}
const names = (page) => E(page, () => window.__M.d.audioLog.ui.map((e) => e[0]));
const shot = async (page, name) => { const file = `${OUT}/${name}.png`; const buf = await page.screenshot({ path: file }); return { file, buf }; };

// =========================================================================================================== A. stills
async function stills() {
  console.log('\n=== A. stills: the opening frame by frame, the menu and every screen of it ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0${BASE}` }, async (page, messages) => {
    await ready(page, true);
    const info = await E(page, () => { const { d } = window.__M; return { hero: d.hero && d.hero.id, lamps: d.lamps.length, duration: d.plan.duration, interactiveAt: d.plan.interactiveAt, calm: d.plan.reduceMotion }; });
    report.scenarios.stills = { info };
    check('the start place (lamp-street) was accepted by the live city', info.hero === 'lamp-street', `hero=${info.hero}`);
    check('the opening is the full one (not calm) and 20-26 s long', !info.calm && info.duration > 20 && info.duration < 26, `duration ${num(info.duration, 1)} s, menu at ${num(info.interactiveAt, 1)} s`);
    check('lamps around the start were found', info.lamps >= 3, `${info.lamps} lamps`);

    // ---- the frame strip
    const times = [0, 1.5, 3.0, 3.4, 4.5, 6.5, 8, 9.5, 11, 12.5, 14, 15.5, 17, 18.5, 19.5, 20.6, 21.5, 22.5, 24], lum = {};
    const fname = (t) => `${OUT}/frames/t${t.toFixed(1).replace('.', '_')}.png`;
    for (const t of times) {
      await E(page, (t) => { const { app, d } = window.__M; d.seek(t); app.still(12); }, t); await page.waitForTimeout(160);
      const buf = await page.screenshot({ path: fname(t) }); lum[t] = await lumaOf(buf);
    }
    report.scenarios.stills.lum = lum;
    await contactSheet(`${OUT}/strip_1.jpg`, [0, 1.5, 3.0, 3.4, 4.5, 6.5, 8, 9.5].map(fname), { cols: 2, width: 640 });
    await contactSheet(`${OUT}/strip_2.jpg`, [11, 12.5, 14, 15.5, 17, 18.5, 19.5, 20.6].map(fname), { cols: 2, width: 640 });
    await contactSheet(`${OUT}/strip_3.jpg`, [21.5, 22.5, 24].map(fname), { cols: 2, width: 640 });
    check('the opening starts in black', lum[0] < 1.5 && lum[1.5] < 1.5, `luma t=0 ${lum[0]}, t=1.5 ${lum[1.5]}`);
    check('it brightens like an eye adjusting (6.5 < 9.5 < 12.5 < 15.5)', lum[6.5] < lum[9.5] && lum[9.5] < lum[12.5] && lum[12.5] < lum[15.5], [6.5, 9.5, 12.5, 15.5].map((t) => `${t}s:${lum[t]}`).join('  '));
    check('the street has emerged from the black by 8 s (mean luma > 1.2: the night is dark, but the lamps and the windows are in the picture)', Math.min(...times.filter((t) => t >= 8).map((t) => lum[t])) > 1.2, `darkest from 8 s on: ${Math.min(...times.filter((t) => t >= 8).map((t) => lum[t]))}`);
    check('the finished menu is dark but readable (mean luma 8..60 of 255; the dusk version was about 75)', lum[24] > 8 && lum[24] < 60, `${lum[24]}`);

    // ---- the title: letters catching one by one
    const tt = []; for (let t = 15.2; t <= 19.4001; t += 0.35) tt.push(+t.toFixed(2));
    const crops = [];
    for (const t of tt) { await E(page, (t) => { const { app, d } = window.__M; d.seek(t); app.still(12); }, t); await page.waitForTimeout(120); const buf = await page.screenshot(); const f = `${OUT}/frames/title_${t.toFixed(2).replace('.', '_')}.png`; await sharp(buf).extract({ left: 90, top: 190, width: 900, height: 170 }).toFile(f); crops.push(f); }
    await contactSheet(`${OUT}/title_strip.jpg`, crops, { cols: 2, width: 900, height: 170 });

    // ---- the camera: smooth everywhere, exactly the gameplay pose (plus the 6.5 cm lift) at the end, nothing lit that should be dark
    const sweep = await E(page, () => {
      const { app, d, cam } = window.__M, dt = 1 / 60, rows = [];
      for (let t = 0; t <= 26 + 1e-9; t += dt) { d.seek(t); app.play.update(0); const q = cam.quaternion; rows.push([t, cam.position.x, cam.position.y, cam.position.z, q.x, q.y, q.z, q.w, app.grade.exposureBias]); }
      return rows;
    });
    let maxDp = 0, maxDa = 0, maxAt = 0, endDp = 0, endDa = 0;
    for (let i = 1; i < sweep.length; i++) {
      const a = sweep[i - 1], b = sweep[i], dp = Math.hypot(b[1] - a[1], b[2] - a[2], b[3] - a[3]), dot = Math.min(1, Math.abs(a[4] * b[4] + a[5] * b[5] + a[6] * b[6] + a[7] * b[7])), da = 2 * Math.acos(dot);
      if (dp > maxDp) { maxDp = dp; maxAt = b[0]; } maxDa = Math.max(maxDa, da); if (b[0] > 21) { endDp = Math.max(endDp, dp); endDa = Math.max(endDa, da); }
    }
    report.scenarios.stills.camera = { maxDp: num(maxDp, 4), maxAt: num(maxAt, 2), maxDa: num(maxDa, 5), endDp: num(endDp, 5), endDa: num(endDa, 6) };
    check('the camera glides with no jump (max step <= 6 cm per 1/60 s)', maxDp < 0.06, `max step ${num(maxDp * 100, 2)} cm at t=${num(maxAt, 2)} s`);
    check('and turns with no jump (max step <= 0.4 degrees per frame)', maxDa < 0.007, `max ${num((maxDa * 180) / Math.PI, 3)} deg`);
    check('at rest after the glide, the hand-over into the menu is invisible (step <= 1 mm, <= 0.01 deg per frame after 21 s)', endDp < 0.001 && endDa < 0.00018, `${num(endDp * 1000, 3)} mm, ${num((endDa * 180) / Math.PI, 4)} deg`);
    const end = await E(page, () => {
      const { app, d, cam, p } = window.__M; d.seek(24); app.still(12); const h = d.hero, v = cam.getWorldDirection(new (cam.position.constructor)()), ground = app.lab.groundY(h.x, h.z);
      return { dx: cam.position.x - h.x, dz: cam.position.z - h.z, dy: cam.position.y - (ground + 1.45 + 0.065), yaw: Math.atan2(-v.x, -v.z), heroYaw: p.yaw, ev: app.grade.exposureBias, pitch: Math.asin(v.y) - p.pitch };
    });
    let dyaw = end.yaw - end.heroYaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    report.scenarios.stills.endPose = { ...end, dyaw };
    check('the menu looks from the start place at the gameplay eye height + 6.5 cm (within 2 cm)', Math.hypot(end.dx, end.dz) < 0.02 && Math.abs(end.dy) < 0.02, `off by ${num(Math.hypot(end.dx, end.dz) * 100, 2)} cm sideways, ${num(end.dy * 100, 2)} cm in height`);
    check('and looking exactly where the player will look when play begins (aim within 0.4 degrees)', Math.abs(dyaw) < 0.007 && Math.abs(end.pitch) < 0.007, `heading off ${num((dyaw * 180) / Math.PI, 3)} deg, pitch off ${num((end.pitch * 180) / Math.PI, 3)} deg`);
    check('the exposure is back to the base at the end', Math.abs(end.ev) < 0.02, `bias ${num(end.ev, 4)}`);
    const lampsEnd = await E(page, () => { const { d } = window.__M; return { restored: d.lamps.every((m) => m.lamp.state === m.orig), late: d.late.size }; });
    check('every lamp is back in the state the street gave it after the opening, none still held', lampsEnd.restored && lampsEnd.late === 0, JSON.stringify(lampsEnd));
    const out = await E(page, () => {
      const { app, d } = window.__M, ranks = d.outageRank, picks = ranks.map((r, k) => [r, k]).filter((x) => x[0] >= 0).sort((a, b) => a[0] - b[0]).map((x) => x[1]), st = (t) => { d.seek(t); return picks.map((k) => d.lamps[k].lamp.state); };
      const before = st(12.0), mid = st(14.8), after = st(19.0); return { ranked: picks.length, before, mid, after, orig: picks.map((k) => d.lamps[k].orig) };
    });
    check('the dark walks toward you: the lamps ahead are out together around 14.8 s and all back by 19 s', out.ranked >= 1 && out.mid.every((x) => x === 'dead') && out.before.every((x, i) => x === out.orig[i]) && out.after.every((x, i) => x === out.orig[i]), `${out.ranked} lamps; at 12 s ${out.before.join('/')}, 14.8 s ${out.mid.join('/')}, 19 s ${out.after.join('/')}`);
    const dark = await E(page, () => {
      const { app, d, cam } = window.__M; d.seek(0); app.still(12); const cx = cam.position.x, cz = cam.position.z; d.seek(2.9); app.still(12);
      const litNear = app.lab.lamps.filter((l) => l.state !== 'dead' && Math.hypot(l.head.x - cx, l.head.z - cz) < 260).length; return { litNear, managed: d.lamps.length, total: app.lab.lamps.length };
    });
    check('no street lamp within 260 m is lit before the first one ignites', dark.litNear === 0, `${dark.litNear} lit of ${dark.total} (${dark.managed} managed)`);

    // a dead lamp must not show a lit lens (the lenses are one merged mesh; the director stands a dark plate in): the nearest lamp in the outage, dark, then the same lamp forced on
    const lens = await E(page, () => {
      const { app, d, cam } = window.__M; d.seek(14.8); app.still(12); cam.updateMatrixWorld();
      let best = null; d.lamps.forEach((m, k) => { if (d.outageRank[k] < 0) return; const v = m.lamp.head.clone().project(cam); if (v.z >= 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95) return; const dist = cam.position.distanceTo(m.lamp.head); if (!best || dist < best.dist) best = { k, dist, x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight }; });
      return best ? { ...best, inFront: true, state: d.lamps[best.k].lamp.state, cap: d.caps[best.k].visible } : { x: 0, y: 0, inFront: false, dist: 0, k: -1 };
    });
    const darkShot = await page.screenshot({ path: `${OUT}/lamp_outage_dark.png` });
    await E(page, (k) => { const { app, d } = window.__M; if (k >= 0) { d.lamps[k].lamp.state = d.lamps[k].orig; d.caps[k].visible = false; } app.still(12); }, lens.k);
    await page.waitForTimeout(150); const litShot = await page.screenshot({ path: `${OUT}/lamp_outage_lit.png` });
    const win = { left: Math.max(0, Math.round(lens.x - 26)), top: Math.max(0, Math.round(lens.y - 10)), width: 52, height: 14 };   // the lens is about 40 x 5 px at this distance; a wider window would catch a lit house window or a firefly
    const maxOf = async (buf) => Math.max(...(await sharp(buf).extract(win).greyscale().raw().toBuffer()));
    const litMax = await maxOf(litShot), darkMax = await maxOf(darkShot);
    report.scenarios.stills.lens = { at: [num(lens.x, 0), num(lens.y, 0)], dist: num(lens.dist, 1), litMax, darkMax };
    check('a lamp that is out shows a dark lens (the brightest pixel on it stays below 150 of 255; lit it is much brighter)', lens.inFront && lens.state === 'dead' && lens.cap && darkMax < 150 && litMax > darkMax + 60, `${num(lens.dist, 0)} m away: window max lit ${litMax}, dark ${darkMax}`);
    await E(page, () => { const { app, d } = window.__M; d.seek(14.8); app.still(12); });
    { const buf = await page.screenshot({ path: `${OUT}/frames/outage_14_8.png` }); void buf; }
    for (const t of [12.2, 13.2, 14.2, 15.6, 16.4, 17.2]) { await E(page, (t) => { const { app, d } = window.__M; d.seek(t); app.still(12); }, t); await page.waitForTimeout(120); await page.screenshot({ path: `${OUT}/frames/outage_${t.toFixed(1).replace('.', '_')}.png` }); }
    await contactSheet(`${OUT}/outage_strip.jpg`, [12.2, 13.2, 14.2, 14.8, 15.6, 16.4, 17.2].map((t) => `${OUT}/frames/outage_${t.toFixed(1).replace('.', '_')}.png`), { cols: 2, width: 640 });

    // ---- the menu: keyboard, hover, every item, every panel, and the sounds that go with them
    await E(page, () => { const { app, d } = window.__M; d.seek(24); app.still(12); }); await page.waitForTimeout(300);
    const flowOk = await E(page, () => ({ state: window.__M.d.flow.state, interactive: window.__M.d.flow.acceptsMenuInput }));
    check('the menu is interactive (MENU_IDLE)', flowOk.state === 'MENU_IDLE' && flowOk.interactive, flowOk.state);
    await shot(page, 'menu_default');
    const sel = () => E(page, () => window.__M.ui.selected);
    check('NEW GAME starts selected', (await sel()) === 'new', `selected ${await sel()}`);
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    check('arrow keys move the selection (4 down = SETTINGS)', (await sel()) === 'settings', `selected ${await sel()}`);
    await page.keyboard.press('ArrowUp'); check('arrow up moves back (ANTAGONISTS)', (await sel()) === 'antagonists', `selected ${await sel()}`);
    await page.hover('.nv-item[data-id="credits"]'); await page.waitForTimeout(250);
    check('hovering an item selects it', (await sel()) === 'credits', `selected ${await sel()}`);
    await page.hover('.nv-item[data-id="settings"]'); await page.waitForTimeout(450); await shot(page, 'menu_hover_settings');
    let n = await names(page);
    check('hover makes the hover tick', n.includes('hover'), `${n.filter((x) => x === 'hover').length} ticks so far`);

    await page.click('.nv-item[data-id="settings"]'); await page.waitForTimeout(900);
    check('SETTINGS opens its panel and plays "open"', (await E(page, () => window.__M.ui.panel)) === 'settings' && (await names(page)).includes('open'));
    await shot(page, 'settings_panel');
    const before = await E(page, () => ({ master: window.__M.app.settings.audio.master, motion: window.__M.app.settings.camera.motion.reduceMotion, preset: window.__M.app.settings.graphics.preset }));
    await page.focus('#nv-master'); for (let i = 0; i < 10; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(95); }
    const after = await E(page, () => ({ master: window.__M.app.settings.audio.master, engine: window.__M.d.engine && window.__M.d.engine.currentLevels.master }));
    check('the Master slider changes the setting and the live audio level', after.master === before.master - 10 && after.engine === after.master, `${before.master} -> ${after.master}, engine ${after.engine}`);
    n = await names(page); check('sliders click like a detent', n.filter((x) => x === 'detent').length >= 5, `${n.filter((x) => x === 'detent').length} detents`);
    await page.click('#nv-motion'); await page.waitForTimeout(200);
    const t1 = await E(page, () => ({ on: window.__M.app.settings.camera.motion.reduceMotion, aria: document.querySelector('#nv-motion').getAttribute('aria-checked') }));
    await page.click('#nv-motion'); await page.waitForTimeout(200);
    const t2 = await E(page, () => ({ on: window.__M.app.settings.camera.motion.reduceMotion, aria: document.querySelector('#nv-motion').getAttribute('aria-checked') }));
    n = await names(page);
    check('a toggle flips the setting and its state, and clicks on and off', t1.on === !before.motion && t1.aria === String(!before.motion) && t2.on === before.motion && n.includes('toggleOn') && n.includes('toggleOff'), `${before.motion} -> ${t1.on} -> ${t2.on}`);
    const other = before.preset === 'low' ? 'medium' : 'low';
    await page.click(`#nv-preset button[data-q="${other}"]`); await page.waitForTimeout(600);
    const pre1 = await E(page, () => window.__M.app.settings.graphics.preset);
    await page.click(`#nv-preset button[data-q="${before.preset}"]`); await page.waitForTimeout(600);
    const pre2 = await E(page, () => window.__M.app.settings.graphics.preset);
    check('the graphics preset buttons change the preset and back', pre1 === other && pre2 === before.preset, `${before.preset} -> ${pre1} -> ${pre2}`);
    await page.waitForTimeout(1500); await shot(page, 'settings_panel_changed');
    await page.keyboard.press('Escape'); await page.waitForTimeout(700);
    check('Escape leaves the panel and plays "close"', (await E(page, () => window.__M.ui.panel)) === null && (await names(page)).includes('close'));
    const dsig = JSON.parse(await E(page, () => JSON.stringify(window.__M.app.settings.audio))); check('(the slider change is kept: master is still lowered)', dsig.master === before.master - 10);
    await E(page, () => { const { app, ui } = window.__M; app.settings.audio.master = 90; ui.syncSettings && ui.syncSettings(); app.settings.camera.motion.reduceMotion = false; });

    await page.click('.nv-item[data-id="credits"]'); await page.waitForTimeout(1200); await shot(page, 'credits_panel');
    const credits = JSON.parse(readFileSync(resolve(root, 'public/credits.json'), 'utf8'));
    const ct = await E(page, () => document.querySelector('#nv-credit-list').innerText);
    const firstTitle = credits.required[0].title;
    check('CREDITS lists the licensed work (from credits.json)', ct.includes(firstTitle) && ct.length > 1500, `"${firstTitle}" ${ct.includes(firstTitle) ? 'found' : 'MISSING'}, ${ct.length} characters`);
    await page.click('.nv-panel.show .nv-backitem'); await page.waitForTimeout(700);
    check('Back closes the panel with the "back" sound', (await E(page, () => window.__M.ui.panel)) === null && (await names(page)).includes('back'));

    await page.click('.nv-item[data-id="continue"]', { force: true }); await page.waitForTimeout(300);   // aria-disabled, so Playwright's actionability check would wait forever
    const live = await E(page, () => document.querySelector('[data-k="live"]').textContent + ' ' + document.querySelector('.nv-list').innerText);
    check('CONTINUE says there is no saved game, with the "denied" knock', /saved game/i.test(live) && (await names(page)).includes('denied'), live.replace(/\s+/g, ' ').slice(0, 90));
    await shot(page, 'menu_continue_denied');

    await page.click('.nv-item[data-id="antagonists"]');
    await page.waitForFunction(() => document.querySelector('[data-gallery=root].on') && document.querySelector('[data-gallery=root] .gl-load').textContent === '' && document.querySelector('[data-gallery=root] [data-k=moves] button'), null, { timeout: 180000 });
    await page.waitForTimeout(1500); await shot(page, 'antagonists');
    check('ANTAGONISTS opens the studio and puts the menu away', await E(page, () => document.querySelector('#nv').style.display === 'none'));
    await page.keyboard.press('Escape'); await page.waitForTimeout(900); await shot(page, 'antagonists_closed');
    check('Esc closes the studio and the menu answers again', await E(page, () => !document.querySelector('[data-gallery=root].on') && document.querySelector('#nv').style.display === '' && window.__M.d.flow.acceptsMenuInput));

    await page.click('.nv-item[data-id="exit"]'); await page.waitForTimeout(1800); await shot(page, 'exit_screen');
    const ex = await E(page, () => ({ visible: window.__M.ui.exitVisible, gain: window.__M.d.engine.master.gain.value, cfg: window.__M.d.engine.currentLevels.master }));
    check('EXIT fades to black with its message, and the sound fades out', ex.visible && ex.gain < 0.02, `visible ${ex.visible}, master gain ${num(ex.gain, 4)}`);
    await page.click('[data-k="exitBack"]'); await page.waitForTimeout(1800);
    const back = await E(page, () => ({ visible: window.__M.ui.exitVisible, gain: window.__M.d.engine.master.gain.value, interactive: window.__M.d.flow.acceptsMenuInput }));
    check('"Return" brings the menu and the sound back', !back.visible && back.gain > 0.3 && back.interactive, `visible ${back.visible}, gain ${num(back.gain, 3)}`);

    // ---- responsive
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(400); await E(page, () => window.__M.app.still(12)); await page.waitForTimeout(250); await shot(page, 'menu_1280x720');
    await page.setViewportSize({ width: 800, height: 1100 }); await page.waitForTimeout(400); await E(page, () => window.__M.app.still(12)); await page.waitForTimeout(250); await shot(page, 'menu_portrait_800x1100');
    await page.setViewportSize({ width: 1600, height: 900 });
    consoleClean(messages);
    await E(page, (o) => { window.__M.app.paused = false; }, 0);
  });
}

// =========================================================================================================== B. real time + NEW GAME
async function realtime() {
  console.log('\n=== B. real time: the opening at full speed, then NEW GAME and its guards ===');
  await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: `?menu&gate=0${BASE}`, prepare: countAudioContexts }, async (page, messages) => {
    await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
    await E(page, () => {
      const lab = window.__lab, app = lab.app, d = lab.menu; window.__M = { lab, app, d, play: app.play, cam: app.lab.camera, ui: d.ui, inp: app.play.input, p: app.play.player };
      const acc = { menu: 0, lab: 0, render: 0 }, wrap = (obj, name, key) => { const fn = obj[name].bind(obj); obj[name] = (...a) => { const t0 = performance.now(); const r = fn(...a); acc[key] += performance.now() - t0; return r; }; };
      wrap(d, 'update', 'menu'); wrap(app.lab, 'update', 'lab'); wrap(app.renderer, 'render', 'render');   // where does a slow frame spend its time (CPU side)?
      const rec = (window.__rec = { marks: [] }); const tick = (now) => { rec.marks.push([now, d.t, d.ng, d.flow.state, app.lab.city ? app.lab.city.stats.worstSliceMs : 0, acc.menu, acc.lab, acc.render, d.audioLog.ui.length, app.renderer.gl.info.programs ? app.renderer.gl.info.programs.length : 0, getComputedStyle(document.querySelector('#nv .nv-cover')).display]); acc.menu = acc.lab = acc.render = 0; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
    await page.waitForFunction(() => window.__M.d.flow.state === 'MENU_IDLE', null, { timeout: 120000, polling: 200 });
    await page.waitForTimeout(2500);
    const marks = await E(page, () => window.__rec.marks.slice());
    const dts = [], dtsIntro = [], hitch = [];
    for (let i = 1; i < marks.length; i++) { const dt = marks[i][0] - marks[i - 1][0]; dts.push(dt); if (marks[i][3] === 'INTRO') dtsIntro.push(dt); if (dt > 33.4) hitch.push([num(marks[i][1], 2), num(dt, 1), `menu ${num(marks[i][5], 0)} / lab ${num(marks[i][6], 0)} / render ${num(marks[i][7], 0)} ms${marks[i][4] > marks[i - 1][4] ? ' (streamer slice ' + num(marks[i][4], 0) + ')' : ''}${marks[i][8] > marks[i - 1][8] ? ' +ui sound' : ''}${marks[i][9] > marks[i - 1][9] ? ' +' + (marks[i][9] - marks[i - 1][9]) + ' shader program(s)' : ''}${marks[i][10] !== marks[i - 1][10] ? ' cover ' + marks[i][10] : ''}`]); }
    const firstIntro = marks.find((m) => m[3] === 'INTRO'), firstMenu = marks.find((m) => m[3] === 'MENU_IDLE'), plan = await E(page, () => ({ interactiveAt: window.__M.d.plan.interactiveAt, duration: window.__M.d.plan.duration }));
    const wall = (firstMenu[0] - firstIntro[0]) / 1000;
    const onBattery = await E(page, async () => { const b = await navigator.getBattery?.(); return b ? !b.charging : false; });
    const stats = { frames: dts.length, p50: pct(dts, 50), p95: pct(dts, 95), p99: pct(dts, 99), max: Math.max(...dts), introP99: pct(dtsIntro, 99), introMax: Math.max(...dtsIntro), over33: hitch.length, over50: dts.filter((x) => x > 50).length, wallToMenu: wall };
    report.scenarios.realtime = { stats, worstFrames: hitch.slice(0, 12), plan };
    console.log(`      frame intervals over ${dts.length} frames (headless Edge, dGPU, 1920x1080, as fast as it will go): p50 ${num(stats.p50, 1)} ms, p95 ${num(stats.p95, 1)}, p99 ${num(stats.p99, 1)}, max ${num(stats.max, 1)}; ${hitch.length} frames over 33 ms ${hitch.length ? JSON.stringify(hitch.slice(0, 8)) : ''}`);
    // On battery the laptop throttles the GPU and CPU (the same run is about 3x slower), so the budgets are only a stall detector there. The strict numbers are for AC power.
    check(`the opening takes as long as its script says (within ${onBattery ? 3 : 1} s)`, Math.abs(wall - plan.interactiveAt) < (onBattery ? 3 : 1), `${num(wall, 2)} s on the wall clock vs ${num(plan.interactiveAt, 1)} s`);
    check(onBattery ? 'frame times hold during the opening, ON BATTERY (p95 <= 45 ms, p99 <= 70 ms; AC budget is 20 / 34)' : 'frame times hold during the opening (p95 <= 20 ms, p99 <= 34 ms)', onBattery ? stats.p95 <= 45 && stats.introP99 <= 70 : stats.p95 <= 20 && stats.introP99 <= 34, `p95 ${num(stats.p95, 1)}, intro p99 ${num(stats.introP99, 1)} ms${onBattery ? ' (the laptop is on battery)' : ''}`);
    report.scenarios.realtime.onBattery = onBattery;
    const late = hitch.filter((h) => h[0] > 0.5), startup = hitch.filter((h) => h[0] <= 0.5), stalls = late.filter((h) => h[1] > 100);
    // A single frame of 140-160 ms turns up now and then at a different place each run (4.5 s, 10 s, 20.7 s); it is not a shader compile (the program count does not move), not the cover and not the streamer's build slice, and the JS side of that frame is about 12 ms. Cause not identified (a GC pause or the compositor are the suspects).
    check('after the first 0.5 s there are at most 3 frames over 100 ms and none over 300 ms (the loop clamps dt to 100 ms, so a stall shows as at most a 0.1 s step)', stalls.length <= 3 && late.every((h) => h[1] <= 300), `${stalls.length} frame(s) over 100 ms after 0.5 s: ${JSON.stringify(stalls.map((h) => [h[0], h[1]]))}; during the first 0.5 s (screen black, sound engine and lamp voices being built): ${startup.length ? Math.max(...startup.map((h) => h[1])) : 0} ms`);

    // ---------------- NEW GAME
    const pre = await E(page, () => { const { app, d, p, play, inp } = window.__M; return { x: p.x, z: p.z, yaw: p.yaw, y: app.lab.camera.position.y, ground: app.lab.groundY(p.x, p.z), flash: app.lab.flashlight.on, ctx: window.__ctxCount, uiBefore: d.audioLog.ui.length }; });
    check('before NEW GAME the flashlight is off', pre.flash === false);
    await shot(page, 'newgame_0_menu');
    await E(page, () => {
      const { app, d, play, inp, p } = window.__M, S = (window.__ng = { rows: [], done: {}, finished: false });
      const step = (now) => {
        const ng = d.ng; S.rows.push([now, ng, d.flow.state, app.lab.camera.position.y, p.x, p.z, p.yaw, play.overlay ? 1 : 0, app.lab.flashlight.on ? 1 : 0, play.intro.moveGain, play.intro.on ? 1 : 0, inp.locked ? 1 : 0, play.intro.viewK]);
        const once = (k, c, f) => { if (!S.done[k] && c) { S.done[k] = ng; f(); } };
        once('f1', ng >= 1.5, () => { inp.injectKey('KeyF', true); inp.injectKey('KeyF', false); });
        once('w', ng >= 1.0, () => inp.injectKey('KeyW', true));
        once('m', ng >= 2.0, () => inp.injectMouse(400, 0));
        once('f2', ng >= 4.6, () => { inp.injectKey('KeyF', true); inp.injectKey('KeyF', false); });
        once('wup', ng >= 5.0, () => inp.injectKey('KeyW', false));
        once('wdown', ng >= 7.4, () => { S.p0 = [p.x, p.z]; inp.injectKey('KeyW', true); });
        once('wup2', ng >= 8.6, () => { S.p1 = [p.x, p.z]; inp.injectKey('KeyW', false); });
        if (ng < 9.2) requestAnimationFrame(step); else S.finished = true;
      };
      requestAnimationFrame(step);
    });
    await page.click('[data-diff="normal"]'); await page.dblclick('.nv-item[data-id="new"]');
    await page.waitForTimeout(1400); await shot(page, 'newgame_1_handover_start');
    await page.waitForTimeout(1600); await shot(page, 'newgame_2_lowered_hand');
    await page.waitForTimeout(1400); await shot(page, 'newgame_3_torch_on');
    await page.waitForTimeout(1500); await shot(page, 'newgame_4_beam_settling');
    await page.waitForFunction(() => window.__ng.finished, null, { timeout: 60000, polling: 200 });
    await shot(page, 'newgame_5_playing');
    const ng = await E(page, () => ({ rows: window.__ng.rows, done: window.__ng.done, p0: window.__ng.p0, p1: window.__ng.p1, log: window.__M.d.log, ctx: window.__ctxCount, ui: window.__M.d.audioLog.ui.map((e) => e[0]), lockAsked: window.__M.d.lockAsked, locked: window.__M.inp.locked, col: Math.max(...[...document.querySelectorAll('#nv .nv-l, #nv .nv-item, #nv [data-k=tagline], #nv [data-k=eyebrow], #nv [data-k=scrim], #nv [data-k=foot]')].filter((e) => e.getClientRects().length > 0).map((e) => Number(getComputedStyle(e).opacity))), colEvents: getComputedStyle(document.querySelector('#nv .nv-col')).pointerEvents, active: window.__M.play.active, paused: window.__M.play.paused, introOn: window.__M.play.intro.on, pathOn: window.__M.app.path.on, hud: window.__M.app.lab.flashlight.on }));
    const rows = ng.rows, at = (t) => rows.reduce((best, r) => (Math.abs(r[1] - t) < Math.abs(best[1] - t) ? r : best), rows[0]);
    const trans = ng.log.filter((e) => e.what.includes('->') && e.ng >= 0 && /MENU_TRANSITION|CAMERA_HANDOVER|FLASHLIGHT_ACTIVATION|GAMEPLAY_READY/.test(e.what));
    report.scenarios.realtime.newGame = { transitions: trans.map((e) => `${e.what} @ ng ${num(e.ng, 2)}`), done: ng.done };
    console.log('      ' + trans.map((e) => `${e.what.split(' -> ')[1]} @${num(e.ng, 2)}s`).join('  '));
    check('double-clicking NEW GAME starts it once (one MENU_TRANSITION, one confirm sound)', trans.filter((e) => e.what.endsWith('MENU_TRANSITION')).length === 1 && ng.ui.slice(pre.uiBefore).filter((x) => x === 'confirm').length === 1, `confirm x${ng.ui.slice(pre.uiBefore).filter((x) => x === 'confirm').length}`);
    const order = trans.map((e) => e.what.split(' -> ')[1]);
    check('the states run in the specified order, once each', JSON.stringify(order) === JSON.stringify(['MENU_TRANSITION', 'CAMERA_HANDOVER', 'FLASHLIGHT_ACTIVATION', 'GAMEPLAY_READY']), order.join(' > '));
    const tOf = (s) => trans.find((e) => e.what.endsWith(s))?.ng;
    check('...at the specified times (1.2 s, 3.5 s, 5.5 s, +-0.12 s)', Math.abs(tOf('CAMERA_HANDOVER') - 1.2) < 0.12 && Math.abs(tOf('FLASHLIGHT_ACTIVATION') - 3.5) < 0.12 && Math.abs(tOf('GAMEPLAY_READY') - 5.5) < 0.12, `${num(tOf('CAMERA_HANDOVER'), 2)}, ${num(tOf('FLASHLIGHT_ACTIVATION'), 2)}, ${num(tOf('GAMEPLAY_READY'), 2)}`);
    const maxMove = Math.max(...rows.filter((r) => r[1] < 5.4).map((r) => Math.hypot(r[4] - pre.x, r[5] - pre.z))), maxYaw = Math.max(...rows.filter((r) => r[1] < 5.4).map((r) => Math.abs(r[6] - pre.yaw)));
    check('nothing moves during the transition: a held W and a mouse swing are ignored until the hand-over', maxMove < 1e-6 && maxYaw < 1e-6, `moved ${num(maxMove * 1000, 4)} mm, turned ${num(maxYaw, 6)} rad`);
    const flashRows = rows.filter((r) => r[1] >= 0), torchOnAt = flashRows.find((r) => r[8] === 1)?.[1], torchOffAfter = flashRows.some((r) => r[1] > (torchOnAt ?? 99) && r[8] === 0);
    check('the flashlight switches on exactly once at 3.5 s (the F presses before and after are ignored)', ng.log.filter((e) => e.what === 'flashlight on').length === 1 && Math.abs(torchOnAt - 3.5) < 0.12 && !torchOffAfter, `on at ng ${num(torchOnAt, 2)} s, switched off again: ${torchOffAfter}`);
    const eye = (t) => at(t)[3] - pre.ground;
    check('the camera lowers 5-8 cm to the gameplay eye height (1.45 m)', Math.abs(eye(0.1) - 1.515) < 0.012 && Math.abs(eye(3.2) - 1.45) < 0.012 && eye(0.1) - eye(3.2) > 0.05 && eye(0.1) - eye(3.2) < 0.08, `${num(eye(0.1), 4)} m -> ${num(eye(3.2), 4)} m (drop ${num((eye(0.1) - eye(3.2)) * 100, 2)} cm)`);
    const lowering = rows.filter((r) => r[1] >= 1.2 && r[1] <= 2.8); let up = 0; for (let i = 1; i < lowering.length; i++) up = Math.max(up, lowering[i][3] - lowering[i - 1][3]);
    check('the lowering is one smooth descent (never rises more than 0.5 mm per frame)', up < 0.0005, `largest rise ${num(up * 1000, 3)} mm`);
    const ovOn = rows.find((r) => r[7] === 1)?.[1], ovOff = rows.some((r) => r[1] > (ovOn ?? 99) && r[7] === 0);
    check('the hand and torch appear at 2.0 s and stay', Math.abs(ovOn - 2.0) < 0.12 && !ovOff, `first drawn at ng ${num(ovOn, 2)} s`);
    check('the player gets control at 5.5 s, with walking eased in until 7.0 s', ng.log.some((e) => e.what === 'controls handed over' && Math.abs(e.ng - 5.5) < 0.12) && at(6.25)[9] > 0.2 && at(6.25)[9] < 0.8 && at(7.2)[9] === 1 && at(5.0)[10] === 1 && at(7.2)[10] === 0, `moveGain 6.25 s: ${num(at(6.25)[9], 2)}, 7.2 s: ${num(at(7.2)[9], 2)}`);
    const walked = ng.p0 && ng.p1 ? Math.hypot(ng.p1[0] - ng.p0[0], ng.p1[1] - ng.p0[1]) : 0;
    check('afterwards W walks (about 1.5 m/s: 1.2 s of W moved 1-2.3 m)', walked > 1 && walked < 2.3, `${num(walked, 2)} m`);
    check('the game is in plain play at the end: active, not paused, no scripted camera path', ng.active && !ng.paused && !ng.introOn && !ng.pathOn);
    check('the menu is gone (every part of it fully faded) and no longer takes the mouse', ng.col < 0.02 && ng.colEvents === 'none', `highest opacity ${ng.col}, pointer-events ${ng.colEvents}`);
    check('one AudioContext for the whole session (the sound never restarted)', ng.ctx === 1 && pre.ctx === 1, `contexts: ${pre.ctx} before, ${ng.ctx} after`);
    check('one flashlight click, no stray menu sounds after NEW GAME', ng.ui.slice(pre.uiBefore).filter((x) => x === 'torchClick').length === 1, ng.ui.slice(pre.uiBefore).join(','));
    report.scenarios.realtime.pointerLock = { asked: ng.lockAsked, granted: ng.locked };
    console.log(`      pointer lock asked at the click: ${ng.lockAsked}; granted in this headless run: ${ng.locked} (the owner must try the real thing)`);
    const cs = await E(page, () => window.__M.app.lab.city.stats); report.scenarios.realtime.city = { worstSliceMs: num(cs.worstSliceMs, 1), worstSliceKey: cs.worstSliceKey };
    console.log(`      streamer worst single build slice during the run: ${num(cs.worstSliceMs, 1)} ms (${cs.worstSliceKey})`);
    consoleClean(messages);
  });
}

// =========================================================================================================== C. skip, with the browser refusing sound until a key
async function skipScenario() {
  console.log('\n=== C. skip: the browser refuses sound until a key, then that key skips the opening ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0${BASE}`, prepare: refuseAudioUntilGesture }, async (page, messages) => {
    await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
    await E(page, () => {
      const lab = window.__lab, app = lab.app, d = lab.menu; window.__M = { lab, app, d, play: app.play, cam: app.lab.camera, ui: d.ui, inp: app.play.input, p: app.play.player };
      const rec = (window.__rec = { rows: [] }); const tick = (now) => { const c = app.lab.camera.position; rec.rows.push([now, d.t, c.x, c.y, c.z, d.mf.cover, d.flow.state]); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
    await page.waitForFunction(() => window.__M.d.t > 3.5, null, { timeout: 60000, polling: 100 });
    const pre = await E(page, () => ({ state: window.__M.d.info().audio, t: window.__M.d.t, ctx: window.__ctxCount }));
    check('with sound refused until a gesture, the opening still plays (no stall)', pre.t > 3.4 && pre.ctx === 1, `AudioContext is "${pre.state}" at t=${num(pre.t, 1)} s`);
    check('...and the browser really did refuse it (suspended: the policy test is meaningful)', pre.state === 'suspended', pre.state);
    await page.keyboard.press('KeyK'); await page.keyboard.press('KeyL'); await page.keyboard.press('Space');
    await page.waitForFunction(() => window.__M.d.flow.state === 'MENU_IDLE', null, { timeout: 8000, polling: 100 });
    await page.waitForTimeout(1500);
    const post = await E(page, () => { const { d } = window.__M; return { state: d.flow.state, ctx: d.info().audio, t: d.t, dur: d.plan.duration, restored: d.lamps.every((m) => m.lamp.state === m.orig), interactive: d.flow.acceptsMenuInput, skips: d.log.filter((e) => e.what === 'skip requested').length, ui: d.audioLog.ui.map((e) => e[0]), cover: getComputedStyle(document.querySelector('#nv .nv-cover')).opacity, hint: getComputedStyle(document.querySelector('#nv .nv-skip')).opacity }; });
    check('a key skips the opening (once, however many keys) and lands in the finished menu', post.state === 'MENU_IDLE' && post.skips === 1 && post.t >= post.dur && post.interactive, `skip requests ${post.skips}, t=${num(post.t, 1)} of ${num(post.dur, 1)} s`);
    check('that same key let the browser start the sound', post.ctx === 'running', post.ctx);
    check('the lamps are back in their own states and the screen is clear (cover 0, skip hint gone)', post.restored && Number(post.cover) < 0.02 && Number(post.hint) < 0.02, `cover ${post.cover}, hint ${post.hint}`);
    check('the skip made its one soft "open"', post.ui.filter((x) => x === 'open').length === 1, post.ui.join(','));
    const rows = await E(page, () => window.__rec.rows.slice()); let jump = 0, jumpCover = 1;
    for (let i = 1; i < rows.length; i++) { const dp = Math.hypot(rows[i][2] - rows[i - 1][2], rows[i][3] - rows[i - 1][3], rows[i][4] - rows[i - 1][4]); if (dp > jump) { jump = dp; jumpCover = rows[i][5]; } }
    check('the skip\'s camera jump happens only while the screen is fully black', jump < 0.06 || jumpCover >= 0.98, `largest step ${num(jump, 2)} m at cover ${num(jumpCover, 3)}`);
    await shot(page, 'skip_result');
    consoleClean(messages, EXPECTED_WARNING);
  });
}

// =========================================================================================================== D. the gate
async function gateScenario() {
  console.log('\n=== D. the gate: nothing sounds until the click; the click starts the sound and the opening ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu${BASE}`, prepare: refuseAudioUntilGesture }, async (page, messages) => {
    await page.waitForTimeout(400);
    const early = await E(page, () => { const g = document.querySelector('#nv .nv-gate'); return g ? { shown: getComputedStyle(g).opacity, go: getComputedStyle(g.querySelector('.g-go')).display, ctx: window.__ctxCount, text: g.innerText.replace(/\s+/g, ' ') } : null; });
    await shot(page, 'gate_loading');
    check('the black gate is up while the street loads, and it is not clickable yet', !!early && Number(early.shown) > 0.9 && early.go === 'none' && early.ctx === 0, early ? `gate opacity ${early.shown}, button display ${early.go}, "${early.text}"` : 'no gate');
    await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
    await E(page, () => { const lab = window.__lab, app = lab.app, d = lab.menu; window.__M = { lab, app, d, play: app.play, cam: app.lab.camera, ui: d.ui, inp: app.play.input, p: app.play.player }; });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#nv .nv-gate .g-go')).display !== 'none', null, { timeout: 90000, polling: 200 });   // the gate offers the click once the street has settled
    await page.waitForTimeout(300);
    const ready = await E(page, () => { const g = document.querySelector('#nv .nv-gate .g-go'); return { state: window.__M.d.flow.state, ctx: window.__ctxCount, go: getComputedStyle(g).opacity, text: g.innerText, t: window.__M.d.t }; });
    await shot(page, 'gate_ready');
    check('loaded: the gate offers "CLICK TO BEGIN", nothing has played, no AudioContext exists yet', ready.state === 'GATE' && ready.ctx === 0 && Number(ready.go) > 0.9 && /click to begin/i.test(ready.text) && ready.t === 0, `state ${ready.state}, contexts ${ready.ctx}, button "${ready.text}"`);
    await page.click('.nv-gate .g-go');
    await page.waitForFunction(() => window.__M.d.flow.state === 'INTRO', null, { timeout: 4000, polling: 50 });
    await page.waitForFunction(() => window.__M.d.info().audio === 'running', null, { timeout: 4000, polling: 50 });
    const after = await E(page, () => ({ ctx: window.__ctxCount, audio: window.__M.d.info().audio }));
    check('the click starts the opening and the sound (one AudioContext, running) even under a strict autoplay policy', after.ctx === 1 && after.audio === 'running', `contexts ${after.ctx}, state ${after.audio}`);
    await page.waitForTimeout(1800);
    const gone = await E(page, () => { const g = document.querySelector('#nv .nv-gate'); return { o: getComputedStyle(g).opacity, e: getComputedStyle(g).pointerEvents, v: getComputedStyle(g).visibility }; });
    check('the gate fades away and stops blocking', Number(gone.o) < 0.02 || gone.v === 'hidden' || gone.e === 'none', JSON.stringify(gone));
    await page.waitForTimeout(2200); await shot(page, 'gate_then_opening_t4');
    const bed = await E(page, () => ({ t: window.__M.d.t, lamps: window.__M.d.audioLog.lamps.length, ui: window.__M.d.audioLog.ui.map((e) => e[0]) }));
    check('the opening is running in time with the sound', bed.t > 3.5 && bed.t < 7, `t=${num(bed.t, 1)} s`);
    consoleClean(messages, EXPECTED_WARNING);
  });
}

// =========================================================================================================== E. calm
async function calmScenario() {
  console.log('\n=== E. calm: the operating system asks for reduced motion ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0${BASE}`, prepare: (page) => page.emulateMedia({ reducedMotion: 'reduce' }) }, async (page, messages) => {
    await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
    await E(page, () => {
      const lab = window.__lab, app = lab.app, d = lab.menu; window.__M = { lab, app, d, play: app.play, cam: app.lab.camera, ui: d.ui };
      const rec = (window.__rec = { rows: [] }); const tick = () => { const c = app.lab.camera.position; rec.rows.push([c.x, c.y, c.z, d.t]); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
    const plan = await E(page, () => ({ calm: window.__M.d.plan.reduceMotion, duration: window.__M.d.plan.duration, at: window.__M.d.plan.interactiveAt, cls: document.querySelector('#nv').classList.contains('nv-calm') }));
    check('reduced motion picks the calm opening (about 10-12 s, no glide)', plan.calm && plan.duration < 13 && plan.duration > 9, `${num(plan.duration, 1)} s, menu at ${num(plan.at, 1)} s`);
    await page.waitForFunction(() => window.__M.d.flow.state === 'MENU_IDLE', null, { timeout: 60000, polling: 200 });
    await page.waitForTimeout(1200);
    const rows = await E(page, () => window.__rec.rows.slice()), r0 = rows.find((r) => r[3] > 0.2) ?? rows[0]; let far = 0; for (const r of rows) if (r[3] > 0.2) far = Math.max(far, Math.hypot(r[0] - r0[0], r[1] - r0[1], r[2] - r0[2]));
    check('the camera does not travel in the calm opening (stays within 1 cm of where it began)', far < 0.01, `max ${num(far * 100, 2)} cm`);
    const cls = await E(page, () => document.querySelector('#nv').classList.contains('nv-calm')); check('the menu uses its calm styling (no letter flicker, soft fades)', cls);
    await shot(page, 'calm_menu'); consoleClean(messages);
  });
}

// =========================================================================================================== F. no intro
async function nointroScenario() {
  console.log('\n=== F. ?intro=0: straight to the menu ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: countAudioContexts }, async (page, messages) => {
    await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
    await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 90000, polling: 200 });   // the street has to finish loading first
    await page.waitForTimeout(1500);
    const s = await E(page, () => { const { lab } = window.__lab, d = window.__lab.menu, app = window.__lab.app, h = d.hero, c = app.lab.camera.position; return { state: d.flow.state, t: d.t, dur: d.plan.duration, restored: d.lamps.every((m) => m.lamp.state === m.orig), dx: c.x - h.x, dz: c.z - h.z, dy: c.y - (app.lab.groundY(h.x, h.z) + 1.515), interactive: d.flow.acceptsMenuInput, ctx: window.__ctxCount, ev: app.grade.exposureBias }; });
    check('?intro=0 opens the menu at once, at the final pose, lamps lit, sound on', s.state === 'MENU_IDLE' && s.t >= s.dur && s.restored && Math.hypot(s.dx, s.dz) < 0.02 && Math.abs(s.dy) < 0.02 && s.interactive && s.ctx === 1 && Math.abs(s.ev) < 0.02, JSON.stringify({ state: s.state, off: num(Math.hypot(s.dx, s.dz) * 100, 2) + ' cm', ctx: s.ctx }));
    const env = await E(page, () => ({ name: window.__lab.app.lab.envName, ev: window.__lab.app.lab.envMaxEv }));
    check('the opening and the menu are at night by default (the darker setting)', env.name === 'night', `time of day "${env.name}", auto-exposure may lift at most ${env.ev} EV`);
    await shot(page, 'nointro_menu'); consoleClean(messages);
  });
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0&env=dusk${BASE}`, prepare: countAudioContexts }, async (page, messages) => {
    await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
    await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 90000, polling: 200 });
    await page.waitForTimeout(1500);
    const env = await E(page, () => window.__lab.app.lab.envName);
    check('?env=dusk still gives the old overcast dusk', env === 'dusk', `time of day "${env}"`);
    await shot(page, 'nointro_menu_dusk'); consoleClean(messages);
  });
}

// =========================================================================================================== run
const scenarios = { stills, realtime, skip: skipScenario, gate: gateScenario, calm: calmScenario, nointro: nointroScenario };
for (const [k, fn] of Object.entries(scenarios)) {
  if (only.size && !only.has(k)) continue;
  try { await fn(); } catch (e) { check(`scenario "${k}" ran to the end`, false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' / ') : e)); }
}
report.checks = results; report.passed = results.filter((r) => r.ok).length; report.failed = results.filter((r) => !r.ok).length;
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
console.log(`\n${report.failed ? 'FAILED' : 'ALL PASS'}: ${report.passed} passed, ${report.failed} failed. Pictures and report.json are in captures/menu/stage1`);
process.exit(report.failed ? 1 : 0);
