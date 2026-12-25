/**
 * The pause menu in the main menu's look, in a real browser (Edge on the dGPU).
 *   node tools/menu/pause-e2e.mjs [--only=look,use,sound,sizes]
 * Scenarios (the card is reached the way a player reaches it: NEW GAME, the hand-over, and the mouse is not captured in a headless browser, so the Resume card shows):
 *   look    the card is the main menu's family (serif title, the dull red accent, the same body font), nothing is missing from before (every id the other tools use is there: Resume, Back to the lab (hidden in a game from the menu), Back to main menu, the
 *           time-of-day and cycle controls, the camera look, the six comfort sliders, Reduce motion), the street is still visible behind the scrim, it fades in and hides at once.
 *   use     every control still does its job: time of day (a click on its choice AND the select the e2e tools drive), the cycle, camera look (Bodycam raises the strength and the mask), a switch, a slider
 *           (its fill follows), Reduce motion calms the card; the arrow keys move between Resume and Back to main menu; Resume asks for the mouse.
 *   sound   the same interface sounds as the main menu on the one sound engine: open, the hover tick (once per control, not while moving inside it), select, toggles, slider notches, confirm, back;
 *           the street (ambience bus) dips to 0.3 (-10 dB) while the card is up and comes back on resume, the interface bus untouched (gains and the real loudness at the master);
 *           nothing breaks without a sound engine (the plain lab).
 *   sizes   1600x900, 1280x720 and a phone (390x844): no sideways scrolling, nothing cut off at the left, everything reachable by scrolling; stills for the eye.
 * Pictures go to captures/menu/pause (git-ignored), numbers to captures/menu/pause/report.json. Exit code 1 on any failed check. Input is simulated (the built-in browser cannot capture a real mouse).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';
import { contactSheet } from './sheet.mjs';

const OUT = resolve(root, 'captures/menu/pause'); mkdirSync(OUT, { recursive: true });
const only = new Set((process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean));
const results = [], report = { scenarios: {} };
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); return !!ok; };
const E = (page, fn, arg) => page.evaluate(fn, arg);
const BASE = '&nogui&world=city&fresh&hunt=0';
const noRealMouse = (page) => page.addInitScript(() => window.addEventListener('mousemove', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true));

async function toMenu(page) {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.menu, null, { timeout: 240000 });
  await page.waitForFunction(() => window.__lab.menu.flow.state === 'MENU_IDLE', null, { timeout: 120000, polling: 200 });
  await page.waitForTimeout(2500);
}
/** NEW GAME, then wait for the hand-over: the game is paused with the Resume card (the headless browser never grants the mouse). */
async function toCard(page) {
  await toMenu(page);
  await E(page, () => { const { app, menu: d } = window.__lab; window.__M = { app, d, play: app.play, pm: app.play.menu }; });
  await page.click('[data-diff="normal"]'); await page.click('.nv-item[data-id="new"]');
  await page.waitForFunction(() => !window.__M.play.intro.on && window.__M.d.ng > 7, null, { timeout: 90000, polling: 100 });
  // headless Edge grants the mouse: let it go, as Esc does, so the card shows (and the card is the very first one: the mouse has not been 'ever captured')
  await E(page, () => { window.__M.play['everLocked'] = false; document.exitPointerLock(); });
  await page.waitForFunction(() => window.__M.play.paused && window.__M.pm.visible, null, { timeout: 15000, polling: 100 });
  await page.waitForTimeout(700);                                   // the fade-in has finished
}
const log = (page) => E(page, () => (window.__M.play.pauseSounds?.sounds.log ?? []).map((r) => r[0]));
const clearLog = (page) => E(page, () => { const l = window.__M.play.pauseSounds?.sounds.log; if (l) l.length = 0; });
const shot = (page, name) => page.screenshot({ path: resolve(OUT, name + '.png') });

// ------------------------------------------------------------------------------------------------ look
async function look() {
  console.log('\n=== 1. look: the main menu\'s family, nothing missing, the street behind ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page, messages) => {
    await toCard(page);
    const s = await E(page, () => {
      const q = (x) => document.querySelector(x), cs = (x) => getComputedStyle(q(x));
      const ids = ['pm-resume', 'pm-lab', 'pm-menu', 'pm-title', 'pm-sub', 'pm-notice', 'pm-tod', 'pm-cyc', 'pm-cyc-v', 'pm-cam', 'pm-int', 'pm-int-v', 'pm-mask', 'pm-lb', 'pm-sliders', 'pm-reduce'];
      const MAIN = { title: getComputedStyle(document.querySelector('.nv-title') ?? document.body).fontFamily };
      return {
        missing: ids.filter((i) => !document.getElementById(i)), sliders: document.querySelectorAll('#pm-sliders input[type=range]').length,
        title: q('#pm-title').textContent, resume: q('#pm-resume').textContent, sub: q('#pm-sub').textContent,
        titleFont: cs('#pm-title').fontFamily, mainTitleFont: MAIN.title, bodyFont: cs('#pause').fontFamily, itemColour: cs('#pm-resume').color, display: document.getElementById('pause').style.display,
        opacity: +cs('#pause').opacity, cls: document.getElementById('pause').className, focus: document.activeElement?.id,
        seg: [...document.querySelectorAll('#pm-tod-seg button')].map((b) => b.textContent + ':' + b.getAttribute('aria-pressed')),
        accentLine: getComputedStyle(document.querySelector('#pm-tod-seg button[aria-pressed=true] .pic'), '::after').backgroundColor,
        rectHead: q('.pm-head').getBoundingClientRect().toJSON(), rectSide: q('.pm-side').getBoundingClientRect().toJSON(),
        pictures: [...document.querySelectorAll('#pause .pm-card img')].map((i) => i.getAttribute('src') + ':' + (i.complete && i.naturalWidth > 0)),
        folded: [...document.querySelectorAll('#pause details.pm-more')].map((d) => d.id + ':' + d.open),
      };
    });
    check('every control the other tools and the player use is still there (15 ids, 6 comfort sliders)', s.missing.length === 0 && s.sliders === 6, JSON.stringify({ missing: s.missing, sliders: s.sliders }));
    check('the first card (before the mouse has ever been captured) says what it did before: title THE NEVERENDING, button Play', s.title === 'The Neverending' && s.resume === 'Play' && /Click Play/.test(s.sub), `${s.title} / ${s.resume} / ${s.sub}`);
    check('same type as the main menu: the serif title and the same body font', /Iowan|Palatino|Georgia|Book Antiqua/.test(s.titleFont) && /Bahnschrift|Segoe/.test(s.bodyFont), `${s.titleFont.slice(0, 40)} | ${s.bodyFont.slice(0, 40)}`);
    check('the accent line under the chosen time of day is the main menu\'s dull red (168, 67, 58)', s.accentLine === 'rgb(168, 67, 58)', s.accentLine);
    check('the card is faded in (opacity 1), the focus is on Resume/Play, and the settings start below the top bar (one column)', s.opacity === 1 && s.cls.includes('pm-in') && s.focus === 'pm-resume' && s.rectHead.bottom <= s.rectSide.top + 1, `opacity ${s.opacity}, focus ${s.focus}, head bottom ${Math.round(s.rectHead.bottom)} side top ${Math.round(s.rectSide.top)}`);
    check('a picture for each camera look and light (5), all loaded', s.pictures.length === 5 && s.pictures.every((x) => x.endsWith(':true')), s.pictures.join(' '));
    check('the fine-tuning starts folded away (2 closed sections)', s.folded.length === 2 && s.folded.every((x) => x.endsWith(':false')), s.folded.join(' '));
    await shot(page, 'card_first');
    // the street is still visible behind the scrim: the right half of the picture is not black and has some structure
    const png = await page.screenshot({ clip: { x: 1000, y: 0, width: 600, height: 900 } });
    const luma = await E(page, async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, sq = 0, n = 0; for (let i = 0; i < d.length; i += 40) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += l; sq += l * l; n++; } const m = sum / n; return { mean: m, sd: Math.sqrt(sq / n - m * m) }; }, png.toString('base64'));
    check('the street is still there behind the scrim (right side of the picture is dim, not black, and has detail)', luma.mean > 2 && luma.mean < 60 && luma.sd > 2, `mean ${luma.mean.toFixed(1)}, sd ${luma.sd.toFixed(1)}`);
    // later pause: the wording changes, hide is immediate, show fades in again
    const t = await E(page, async () => {
      const { play, pm } = window.__M; play['everLocked'] = true; play.setPaused(false); const hidden = document.getElementById('pause').style.display; play.setPaused(true);
      const at0 = { display: document.getElementById('pause').style.display, op: +getComputedStyle(document.getElementById('pause')).opacity };
      await new Promise((r) => setTimeout(r, 700));
      return { hidden, at0, op: +getComputedStyle(document.getElementById('pause')).opacity, title: document.getElementById('pm-title').textContent, btn: document.getElementById('pm-resume').textContent, eyebrow: document.getElementById('pm-eyebrow').textContent, visible: pm.visible };
    });
    check('Resume hides the card at once (display none), the next pause fades it in again and says PAUSED / Resume', t.hidden === 'none' && t.at0.display === 'flex' && t.at0.op < 0.5 && t.op === 1 && t.title === 'Paused' && t.btn === 'Resume' && t.eyebrow === 'The Neverending', JSON.stringify(t));
    await shot(page, 'card_paused');
    await E(page, () => window.__M.pm.setNotice('This window does not allow mouse capture, so mouse-look cannot work here. Open this page in Microsoft Edge or Google Chrome to play.'));
    const n = await E(page, () => ({ shown: getComputedStyle(document.getElementById('pm-notice')).display, text: window.__M.pm.notice.length }));
    check('the "this window cannot capture the mouse" notice shows in the same card', n.shown === 'block' && n.text > 40, JSON.stringify(n));
    await shot(page, 'card_notice'); await E(page, () => window.__M.pm.setNotice(null));
    const errs = messages.filter((m) => /error/i.test(m.type ?? m) && !/favicon|GPU stall|ReadPixels/i.test(String(m.text ?? m)));
    check('console clean', errs.length === 0, errs.slice(0, 3).map((m) => String(m.text ?? m).slice(0, 120)).join(' | '));
    report.scenarios.look = s;
  });
}

// ------------------------------------------------------------------------------------------------ use
async function use() {
  console.log('\n=== 2. use: every control still does its job ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page) => {
    await toCard(page);
    await E(page, () => { window.__M.play['everLocked'] = true; });
    await page.click('#pm-tod-seg button[data-v="night"]'); await page.waitForTimeout(250);
    let r = await E(page, () => ({ env: window.__M.app.lab.envName, sel: document.getElementById('pm-tod').value, pressed: [...document.querySelectorAll('#pm-tod-seg button')].map((b) => b.getAttribute('aria-pressed')).join() }));
    check('a click on Night sets the time of day (the world is night, the select follows, the choice is marked)', r.env === 'night' && r.sel === 'night' && r.pressed === 'false,true,false', JSON.stringify(r));
    await page.selectOption('#pm-tod', 'blackout'); await page.waitForTimeout(250);
    r = await E(page, () => ({ env: window.__M.app.lab.envName, pressed: [...document.querySelectorAll('#pm-tod-seg button')].map((b) => b.getAttribute('aria-pressed')).join() }));
    check('the select the other e2e tools drive (page.selectOption) still works and moves the visible choice', r.env === 'blackout' && r.pressed === 'false,false,true', JSON.stringify(r));
    await page.selectOption('#pm-tod', 'night'); await page.selectOption('#pm-cyc', 'fast'); await page.waitForTimeout(250);
    r = await E(page, () => ({ mode: window.__M.app.cycle.mode, pressed: [...document.querySelectorAll('#pm-cyc-seg button')].map((b) => b.getAttribute('aria-pressed')).join() }));
    check('the day / night cycle can be switched on (the app runs it, the visible choice follows)', r.mode === 'fast' && r.pressed === 'false,true,false,false', JSON.stringify(r));
    await page.click('#pm-cyc-seg button[data-v="slow"]'); await page.waitForTimeout(200);
    r = await E(page, () => ({ mode: window.__M.app.cycle.mode, sel: document.getElementById('pm-cyc').value }));
    check('a click on the cycle\'s Slow sets it (the select follows)', r.mode === 'slow' && r.sel === 'slow', JSON.stringify(r));
    await page.click('#pm-tod-seg button[data-v="dusk"]'); await page.waitForTimeout(250);
    r = await E(page, () => ({ mode: window.__M.app.cycle.mode, cyc: document.getElementById('pm-cyc').value, v: document.getElementById('pm-cyc-v').textContent }));
    check('choosing a time of day turns the cycle off again', r.mode === 'off' && r.cyc === 'off' && r.v === '', JSON.stringify(r));
    await page.click('#pm-cam-seg button[data-v="bodycam"]'); await page.waitForTimeout(150);
    r = await E(page, () => { const c = window.__M.app.settings.camera; return { preset: c.preset, intensity: c.intensity, mask: c.circularMask, box: document.getElementById('pm-mask').checked, int: document.getElementById('pm-int').value }; });
    check('Bodycam sets the camera preset, raises the strength and turns the round lens on (and the controls show it)', r.preset === 'bodycam' && r.intensity >= 60 && r.mask === true && r.box === true && +r.int === r.intensity, JSON.stringify(r));
    await page.click('#pm-more-look > summary'); await page.waitForTimeout(150);
    await page.click('label[for="pm-lb"]'); await page.waitForTimeout(100);
    r = await E(page, () => ({ lb: window.__M.app.settings.camera.letterbox, box: document.getElementById('pm-lb').checked, aria: getComputedStyle(document.getElementById('pm-lb'), '::after').transform }));
    check('a switch toggles the setting (Letterbox), by clicking its label too', r.lb === true && r.box === true, JSON.stringify(r));
    await E(page, () => { const i = document.getElementById('pm-bob'); i.value = '20'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    r = await E(page, () => ({ bob: window.__M.app.settings.camera.motion.bob, val: document.getElementById('pm-bob').nextElementSibling.textContent, fill: document.getElementById('pm-bob').style.getPropertyValue('--p') }));
    check('a comfort slider changes the setting, its number and its drawn fill', r.bob === 20 && r.val === '20%' && r.fill === '20%', JSON.stringify(r));
    await page.click('label[for="pm-reduce"]'); await page.waitForTimeout(100);
    r = await E(page, () => ({ reduce: window.__M.app.settings.camera.motion.reduceMotion, calm: document.getElementById('pause').classList.contains('pm-calm') }));
    check('Reduce motion switches on and calms the card itself', r.reduce === true && r.calm === true, JSON.stringify(r));
    await page.click('label[for="pm-reduce"]');
    // arrow keys
    await page.focus('#pm-resume'); await page.keyboard.press('ArrowDown');
    let f = await E(page, () => document.activeElement.id); await page.keyboard.press('ArrowDown'); const f2 = await E(page, () => document.activeElement.id); await page.keyboard.press('ArrowUp'); const f3 = await E(page, () => document.activeElement.id);
    check('the arrow keys move between Resume and Back to main menu (and wrap; Back to the lab is hidden in a game from the menu)', f === 'pm-menu' && f2 === 'pm-resume' && f3 === 'pm-menu' && (await E(page, () => getComputedStyle(document.getElementById('pm-lab')).display)) === 'none', `${f} ${f2} ${f3}`);
    await E(page, () => { document.getElementById('pm-more-motion').open = true; });
    await page.focus('#pm-bob'); await page.keyboard.press('ArrowDown'); f = await E(page, () => document.activeElement.id);
    check('on a slider the arrows keep their own job (focus stays on the slider)', f === 'pm-bob', f);
    // Resume asks for the mouse
    await E(page, () => { window.__M.asked = 0; const i = window.__M.play.input; const o = i.requestLock.bind(i); i.requestLock = () => { window.__M.asked++; return o(); }; });
    await page.click('#pm-resume'); await page.waitForTimeout(200);
    check('Resume asks for the mouse (the click is the gesture the browser needs)', (await E(page, () => window.__M.asked)) === 1);
    report.scenarios.use = { done: true };
  });
}

// ------------------------------------------------------------------------------------------------ sound
async function sound() {
  console.log('\n=== 3. sound: the main menu\'s interface sounds on the one engine ===');
  await withPage({ gpu: 'dgpu', width: 1600, height: 900, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page) => {
    await toCard(page);
    const first = await log(page);
    check('the card opening is a sound ("open")', first.includes('open'), JSON.stringify(first));
    await E(page, () => { window.__M.play['everLocked'] = true; }); await clearLog(page);
    const rb = await E(page, () => document.getElementById('pm-resume').getBoundingClientRect().toJSON());
    await page.mouse.move(300, 820); await page.waitForTimeout(80); await page.mouse.move(rb.left + 20, rb.top + rb.height / 2); await page.waitForTimeout(80); await page.mouse.move(rb.left + 60, rb.top + rb.height / 2 + 2); await page.mouse.move(rb.left + 100, rb.top + rb.height / 2); await page.waitForTimeout(80);
    let l = await log(page);
    check('moving onto Resume ticks once (the main menu\'s hover tick); moving about inside it does not repeat', l.filter((n) => n === 'hover').length === 1, JSON.stringify(l));
    await clearLog(page); await page.click('#pm-tod-seg button[data-v="dusk"]'); await page.waitForTimeout(80);
    l = await log(page); check('choosing a time of day plays "select"', l.includes('select'), JSON.stringify(l));
    await E(page, () => { document.getElementById('pm-more-look').open = true; }); await page.waitForTimeout(80);
    await clearLog(page); await page.click('label[for="pm-mask"]'); await page.waitForTimeout(80); const on = await log(page);
    await clearLog(page); await page.click('label[for="pm-mask"]'); await page.waitForTimeout(80); const off = await log(page);
    check('a switch sounds on and off differently (toggleOn, toggleOff)', on.includes('toggleOn') && off.includes('toggleOff'), JSON.stringify({ on, off }));
    await clearLog(page);
    for (const v of [10, 30, 50, 70]) { await E(page, (v) => { const i = document.getElementById('pm-sway'); i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); }, v); await page.waitForTimeout(40); }
    l = await log(page); check('a slider drag plays notches ("detent")', l.filter((n) => n === 'detent').length >= 3, JSON.stringify(l));
    await clearLog(page); await page.focus('#pm-resume'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80); l = await log(page);
    check('the arrow keys tick too', l.includes('hover'), JSON.stringify(l));
    await clearLog(page); await page.click('#pm-resume'); await page.waitForTimeout(100); l = await log(page);
    check('Resume plays the main menu\'s "confirm"', l.includes('confirm'), JSON.stringify(l));
    const eng = await E(page, () => ({ same: window.__M.play.pauseSounds?.engine === window.__M.d.audioEngine, running: !!window.__M.d.audioEngine?.running }));
    check('it is the menu\'s one sound engine (no second AudioContext)', eng.same && eng.running, JSON.stringify(eng));
    // the street dips while the card is up, on its own bus (the card's own sounds are on the interface bus and stay as loud as they were). Measured two ways: the bus gains, and the real
    // loudness at the master (an analyser tapped before the compressor), resumed / paused / resumed / paused so the slow gusts of the wind cancel out.
    const duck = await E(page, async () => {
      const { play, d } = window.__M, eng = d.audioEngine, an = eng.ctx.createAnalyser(); an.fftSize = 2048; eng.master.connect(an);
      const buf = new Float32Array(an.fftSize), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const rms = async (ms) => { let s = 0, n = 0; const t0 = performance.now(); while (performance.now() - t0 < ms) { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) { s += buf[i] * buf[i]; n++; } await sleep(40); } return Math.sqrt(s / n); };
      const gains = () => ({ amb: eng.buses.ambience.dry.gain.value, ambWet: eng.buses.ambience.wet.gain.value, ui: eng.buses.ui.dry.gain.value });
      const lv = eng.currentLevels, full = { amb: (lv.ambience / 100) ** 2, ui: (lv.ui / 100) ** 2 };
      const step = async (paused) => { play.setPaused(paused); await sleep(1500); const g = gains(); return { rms: await rms(1000), g, card: window.__M.pm.visible, k: eng.busDuckOf('ambience') }; };
      const r1 = await step(false), p1 = await step(true), r2 = await step(false), p2 = await step(true);
      const uiPlaying = (() => { const l = play.pauseSounds?.sounds.log; const n = l?.length ?? 0; play.menu.sound?.('select'); return (l?.length ?? 0) > n; })();
      eng.master.disconnect(an);
      return { full, r1, p1, r2, p2, ratio: (p1.rms + p2.rms) / (r1.rms + r2.rms), uiPlaying };
    });
    const near = (a, b, tol) => Math.abs(a - b) <= tol * b;
    const K = 0.3;                                                // PAUSE_STREET_DUCK.k in src/audio/AudioEngine.ts (about -10 dB)
    check(`paused: the street bus is at ${K} of its level (dry and reverb send); the interface bus is untouched`, [duck.p1, duck.p2].every((p) => p.card && near(p.k, K, 1e-6) && near(p.g.amb, duck.full.amb * K, 0.03) && near(p.g.ambWet, duck.full.amb * K, 0.03) && near(p.g.ui, duck.full.ui, 0.01)), JSON.stringify({ full: duck.full, p1: duck.p1.g, p2: duck.p2.g }));
    check('resumed: the street is back at its full level', [duck.r1, duck.r2].every((r) => !r.card && r.k === 1 && near(r.g.amb, duck.full.amb, 0.03) && near(r.g.ambWet, duck.full.amb, 0.03)), JSON.stringify({ r1: duck.r1.g, r2: duck.r2.g }));
    check('the real loudness drops to about 0.3 (-10 dB) while paused (0.18 to 0.45 accepted: gusts move the resumed level by themselves), and the street is audible when resumed', duck.r1.rms > 1e-4 && duck.r2.rms > 1e-4 && duck.ratio > 0.18 && duck.ratio < 0.45, `rms resumed ${duck.r1.rms.toFixed(5)}, ${duck.r2.rms.toFixed(5)}; paused ${duck.p1.rms.toFixed(5)}, ${duck.p2.rms.toFixed(5)}; ratio ${duck.ratio.toFixed(2)}`);
    check('the card\'s own sounds still play while the street is down', duck.uiPlaying);
    report.scenarios.duck = duck;
  });
  // no sound engine at all: the plain lab (no ?menu)
  await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh', prepare: noRealMouse }, async (page, messages) => {
    await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 240000 });
    const r = await E(page, () => { const { app } = window.__lab; const pm = app.play.menu; const out = { hasSoundHook: typeof pm.sound === 'function', threw: null, visible: null }; try { app.play.setPaused(true); pm.el.querySelector('#pm-resume').dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); pm.el.querySelector('#pm-resume').click(); out.visible = pm.visible; } catch (e) { out.threw = String(e); } return out; });
    check('without a sound engine (plain lab) the card still opens and every action is silent and harmless', r.hasSoundHook && r.threw === null, JSON.stringify(r));
  });
}

// ------------------------------------------------------------------------------------------------ sizes
async function sizes() {
  console.log('\n=== 4. sizes: a wide screen, a laptop, a phone ===');
  const files = [];
  for (const [name, w, h] of [['1600x900', 1600, 900], ['1280x720', 1280, 720], ['phone_390x844', 390, 844]]) {
    await withPage({ gpu: 'dgpu', width: w, height: h, query: `?menu&gate=0&intro=0${BASE}`, prepare: noRealMouse }, async (page) => {
      await toCard(page); await E(page, () => { window.__M.play['everLocked'] = true; window.__M.play.setPaused(false); window.__M.play.setPaused(true); }); await page.waitForTimeout(700);
      const m = await E(page, () => {
        const p = document.getElementById('pause'), side = document.querySelector('.pm-side'), col = document.querySelector('.pm-head'), r = (e) => e.getBoundingClientRect();
        const lastRow = [...document.querySelectorAll('#pause .row')].at(-1);
        return { sideways: p.scrollWidth - p.clientWidth, docSideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, colLeft: r(col).left, colRight: r(col).right, sideLeft: r(side).left, sideRight: r(side).right, vw: innerWidth, vh: innerHeight, sideScrolls: side.scrollHeight > side.clientHeight + 2, pScrolls: p.scrollHeight > p.clientHeight + 2, lastRowBottom: r(lastRow).bottom, resumeInView: r(document.getElementById('pm-resume')).bottom <= innerHeight };
      });
      check(`${name}: no sideways scrolling, nothing cut off at the left or right, Resume on screen`, m.sideways <= 1 && m.docSideways <= 1 && m.colLeft >= 0 && m.sideRight <= m.vw + 1 && m.resumeInView, JSON.stringify(m));
      check(`${name}: all of it can be reached (the settings column or the card scrolls when it does not fit)`, !(m.lastRowBottom > m.vh) || m.sideScrolls || m.pScrolls, `last row bottom ${Math.round(m.lastRowBottom)} / ${m.vh}, side scrolls ${m.sideScrolls}, card scrolls ${m.pScrolls}`);
      await shot(page, 'card_' + name); files.push(resolve(OUT, `card_${name}.png`));
      // the whole card is the scroller now; the top bar (Resume) stays in view all the way down
      await E(page, () => document.getElementById('pause').scrollTo(0, 99999)); await page.waitForTimeout(150);
      const stuck = await E(page, () => document.getElementById('pm-resume').getBoundingClientRect().top >= 0 && document.getElementById('pm-resume').getBoundingClientRect().bottom <= innerHeight);
      check(`${name}: scrolled to the end, Resume is still on screen`, stuck); await shot(page, `card_${name}_scrolled`);
    });
  }
  try { await contactSheet(resolve(OUT, 'sheet.jpg'), ['card_first', 'card_paused', 'card_notice', 'card_1280x720'].map((n) => resolve(OUT, n + '.png')), { cols: 2, width: 800 }); } catch (e) { console.log('(no contact sheet: ' + e.message + ')'); }
}

const all = { look, use, sound, sizes };
for (const [k, fn] of Object.entries(all)) if (!only.size || only.has(k)) await fn();
writeFileSync(resolve(OUT, 'report.json'), JSON.stringify({ ...report, results }, null, 1));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed ? 'FAILED' : 'ALL PASS'}: ${results.length - failed} passed, ${failed} failed. Pictures and report.json are in captures/menu/pause`);
process.exit(failed ? 1 : 0);
