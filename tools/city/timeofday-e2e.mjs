/**
 * End-to-end check of the pause menu's "Time of day" switch (headless Edge, the real streamed city):
 * open the pause menu, choose Night then Blackout then Dusk through the <select>, and check the world follows (preset, lamps, windows, lens cap, hand level), the choice is saved,
 * and a reload without ?fresh brings it back. Also that ?env=blackout still works and ?fresh ignores a saved choice.
 *   PERF_PORT=5203 PERF_NO_HMR=1 node tools/city/timeofday-e2e.mjs
 */
import { withPage } from '../perf/browser.mjs';
let failed = 0; const check = (ok, name, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + detail : ''}`); if (!ok) failed++; };
const state = () => { const L = window.__lab, app = L.app, lab = app.lab; return { env: lab.envName, maxEv: app.renderer.maxEv, ev: lab.envExposureEv, sat: lab.envSaturation, saved: localStorage.getItem('neverending.timeOfDay'), menuValue: document.querySelector('#pm-tod')?.value, menuShown: document.querySelector('#pause')?.style.display }; };

// 1. choose through the menu, in a profile that starts empty
let savedAfter = null;
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&world=city' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  await page.evaluate(() => { const app = window.__lab.app; app.paused = true; app.play.enter(); app.play.setPaused(true); });     // the pause menu shows
  await page.waitForTimeout(400);
  let s = await page.evaluate(state); check(s.menuShown === 'flex', 'the pause menu is open', s.menuShown); check(s.env === 'dusk' && s.menuValue === 'dusk', 'it starts at dusk and the switch shows it', `${s.env} / ${s.menuValue}`);
  for (const [pick, maxEv, sat] of [['night', 0.8, 0.62], ['blackout', 0.9, 0.5], ['dusk', 3, 1]]) {
    await page.selectOption('#pm-tod', pick); await page.waitForTimeout(250);
    s = await page.evaluate(state);
    check(s.env === pick && Math.abs(s.maxEv - maxEv) < 1e-6 && Math.abs(s.sat - sat) < 1e-6, `choosing "${pick}" in the menu sets the preset, the exposure cap (${maxEv} EV) and the grade (${sat})`, JSON.stringify({ env: s.env, maxEv: s.maxEv, sat: s.sat }));
    check(s.saved === pick, `"${pick}" is saved`, String(s.saved));
  }
  // the blackout opens the torch cone; dusk and night keep the approved one
  const ang = async (pick) => { await page.selectOption('#pm-tod', pick); await page.waitForTimeout(200); return page.evaluate(() => { const l = window.__lab.app.lab.flashlight.light; return { angle: l.angle, power: l.intensity }; }); };
  const a0 = await ang('dusk'), a1 = await ang('blackout'), a2 = await ang('night'), approved = (t) => Math.abs(t.angle - 0.36) < 1e-9 && t.power === 150; check(approved(a0) && approved(a2) && a1.angle > 0.55 && a1.power < 90, 'the blackout widens the torch and turns it down (dusk and night keep the approved beam)', JSON.stringify({ dusk: a0, blackout: a1, night: a2 }));
  // the cycle: a separate control; choosing it starts from the current time of day; the fixed choice ends it
  await page.selectOption('#pm-tod', 'dusk'); await page.waitForTimeout(150); await page.selectOption('#pm-cyc', 'fast'); await page.waitForTimeout(250);
  s = await page.evaluate(() => { const a = window.__lab.app; return { mode: a.cycle.mode, t: a.cycle.t, saved: localStorage.getItem('neverending.timeCycle'), todSaved: localStorage.getItem('neverending.timeOfDay') }; });
  check(s.mode === 'fast' && s.t === 0 && s.saved === 'fast', 'choosing a cycle in the menu starts it from dusk, and saves it', JSON.stringify(s));
  const phase = (f) => page.evaluate((f) => { const a = window.__lab.app, L = 120; a.cycle.t = L * f; a.tickCycle(0); const lab = a.lab; return { k: +a.cycle.k.toFixed(3), maxEv: +a.renderer.maxEv.toFixed(3), sat: +lab.envSaturation.toFixed(3), fog: +window.__labFog?.toFixed?.(4) || null, label: a.cycleLabel(), angle: lab.flashlight.light.angle, lamp: lab.atmosphere.preset.lampLevel }; }, f);
  const d0 = await phase(0.05), d1 = await phase(0.4), d2 = await phase(0.65), d3 = await phase(0.9);
  check(d0.k === 0 && d0.maxEv === 3 && d0.sat === 1, 'cycle at dusk = the approved dusk (exposure cap 3, grade 1)', JSON.stringify(d0));
  check(d1.k > 0.2 && d1.k < 0.8 && d1.maxEv < 3 && d1.maxEv > 0.8 && /dusk to night/.test(d1.label), 'mid-fade is between dusk and night and says so', JSON.stringify(d1));
  check(d2.k === 1 && Math.abs(d2.maxEv - 0.8) < 1e-9 && d2.label === 'night', 'the night hold is the night preset', JSON.stringify(d2));
  check(d3.k > 0 && d3.k < 1 && d3.maxEv > 0.8 && /night to dusk/.test(d3.label), 'it fades back toward dusk', JSON.stringify(d3));
  await page.evaluate(() => { const a = window.__lab.app; a.cycle.t = 120 * 0.4; a.tickCycle(0); a.play.setPaused(false); a.play.setPaused(true); }); await page.waitForTimeout(250);
  const txt = await page.evaluate(() => ({ v: document.querySelector('#pm-cyc').value, t: document.querySelector('#pm-cyc-v').textContent }));
  check(txt.v === 'fast' && /dusk to night/.test(txt.t), 'the menu shows the cycle and its phase', JSON.stringify(txt));
  await page.selectOption('#pm-tod', 'night'); await page.waitForTimeout(250);
  s = await page.evaluate(() => { const a = window.__lab.app; return { mode: a.cycle.mode, env: a.lab.envName, cycSaved: localStorage.getItem('neverending.timeCycle'), menu: document.querySelector('#pm-cyc').value }; });
  check(s.mode === 'off' && s.env === 'night' && s.cycSaved === 'off' && s.menu === 'off', 'picking a fixed time of day turns the cycle off (menu, app and storage)', JSON.stringify(s));
  await page.selectOption('#pm-cyc', 'normal'); await page.waitForTimeout(200); await page.selectOption('#pm-cyc', 'off'); await page.waitForTimeout(200);
  s = await page.evaluate(() => { const a = window.__lab.app; return { mode: a.cycle.mode, env: a.lab.envName }; }); check(s.mode === 'off' && (s.env === 'night' || s.env === 'dusk'), 'turning the cycle off settles on dusk or night, not a half blend', JSON.stringify(s));
  await page.selectOption('#pm-tod', 'night'); await page.waitForTimeout(250); savedAfter = await page.evaluate(() => localStorage.getItem('neverending.timeOfDay'));
  // the frame still renders and is dark but not black (night) after the change
  const lum = await page.evaluate(() => { const app = window.__lab.app; app.play.setPaused(false); app.lab.flashlight.setOn(false); return window.__lab.stats().meanLuma; });
  check(lum > 0.004 && lum < 0.15, 'the night frame is dark but not black', 'mean luma ' + lum.toFixed(3));
  check(messages.length === 0, 'console is clean (menu run)', messages.slice(0, 3).join(' | '));
});
console.log('saved choice at the end of run 1:', savedAfter);

// 2. restore: a page that has the key already (set before the app starts), without ?fresh
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&world=city', prepare: (page) => page.addInitScript(() => localStorage.setItem('neverending.timeOfDay', 'night')) }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const s = await page.evaluate(state); check(s.env === 'night', 'a saved "night" is restored on the next visit', s.env);
  check(messages.length === 0, 'console is clean (restore run)', messages.slice(0, 3).join(' | '));
});
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&world=city', prepare: (page) => page.addInitScript(() => localStorage.setItem('neverending.timeCycle', 'fast')) }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  let s = await page.evaluate(() => { const a = window.__lab.app; return { mode: a.cycle.mode, t: a.cycle.t }; }); check(s.mode === 'fast', 'a saved cycle is restored on the next visit', JSON.stringify(s));
  // it advances with play time, and only while playing
  await page.evaluate(() => { const a = window.__lab.app; a.play.enter(); a.play.setPaused(false); }); const t0 = (await page.evaluate(() => window.__lab.app.cycle.t)); await page.waitForTimeout(1500); const t1 = await page.evaluate(() => window.__lab.app.cycle.t);
  await page.evaluate(() => window.__lab.app.play.setPaused(true)); await page.waitForTimeout(300); const t2 = await page.evaluate(() => window.__lab.app.cycle.t); await page.waitForTimeout(1200); const t3 = await page.evaluate(() => window.__lab.app.cycle.t);
  check(t1 - t0 > 0.8 && t1 - t0 < 2.5, 'the cycle clock runs while playing (about real time)', `+${(t1 - t0).toFixed(2)} s in 1.5 s`); check(t3 === t2, 'and stops while the game is paused', `${t2} -> ${t3}`);
  check(messages.length === 0, 'console is clean (cycle run)', messages.slice(0, 3).join(' | '));
});
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh&cycle=normal&world=city' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const s = await page.evaluate(() => window.__lab.app.cycle.mode); check(s === 'normal', '?cycle=normal starts the cycle (also with ?fresh)', s);
});
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh&world=city', prepare: (page) => page.addInitScript(() => localStorage.setItem('neverending.timeOfDay', 'night')) }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const s = await page.evaluate(state); check(s.env === 'dusk', '?fresh ignores the saved choice (tools and look-dev stay at dusk)', s.env);
});
await withPage({ gpu: 'dgpu', width: 1280, height: 720, query: '?nogui&nohud&fresh&world=city&env=blackout' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  const s = await page.evaluate(state); check(s.env === 'blackout' && Math.abs(s.maxEv - 0.9) < 1e-6, '?env=blackout starts in the blackout with its exposure cap', JSON.stringify({ env: s.env, maxEv: s.maxEv }));
});
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed'); process.exit(failed ? 1 : 0);
