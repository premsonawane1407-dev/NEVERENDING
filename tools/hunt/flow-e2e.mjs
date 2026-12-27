/**
 * The whole way through, from the main menu: NEW GAME starts the hunt, the lit house is chosen a few streets away, reaching it ends the game, the end credits roll
 * (a held Enter skips them) and the game goes back to the main menu, where CONTINUE is not offered and NEW GAME starts a fresh run. Stills go to captures/hunt/flow/.   node tools/hunt/flow-e2e.mjs
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

process.env.PERF_PORT = process.env.PERF_PORT || '5194'; process.env.PERF_NO_HMR = '1';
const out = resolve(root, 'captures/hunt/flow'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failed++; };

await withPage({ gpu: 'igpu', width: 1280, height: 720, query: '?menu&intro=0&gate=0&fresh&world=city' }, async (page, messages) => {
  const shot = (name) => page.screenshot({ path: resolve(out, `${name}.png`) });
  const state = () => page.evaluate(() => {
    const app = window.__lab.app, h = app.hunt, p = app.play.player, g = h.goal;
    return { active: app.play.active, intro: app.play.intro.on, state: h.hunt.state, enabled: h.hunt.enabled, won: h.won, ready: h.overlay.ready, p: { x: p.x, z: p.z }, goal: g && { x: g.x, z: g.z, yaw: g.house.yaw }, metres: g ? Math.hypot(g.x - p.x, g.z - p.z) : null };
  });
  /** put the player `d` metres out from the front of the lit house, looking at it */
  const before = (d) => page.evaluate((d) => {
    const app = window.__lab.app, g = app.hunt.goal, x = g.x + Math.sin(g.house.yaw) * d, z = g.z + Math.cos(g.house.yaw) * d;
    app.hunt.hunt.enabled = false; app.play.player.teleport(x, z, Math.atan2(x - g.x, z - g.z), 0.06);
  }, d);

  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.hunt && window.__lab.app.menu, null, { timeout: 300000 });
  await page.waitForFunction(() => window.__lab.app.menu.flow.state === 'MENU_IDLE', null, { timeout: 240000 });     // the city is built a slice at a time under the menu
  await page.waitForTimeout(2500); await shot('1-menu');
  let s = await state();
  check(s.intro && s.goal === null && s.state === 'dormant', 'nothing hunts while the menu is up');
  check(await page.evaluate(() => window.__lab.app.menu.startNewGame()), 'NEW GAME is accepted');
  await page.waitForFunction(() => !window.__lab.app.play.intro.on, null, { timeout: 180000 });
  await page.evaluate(() => window.__lab.app.play.setPaused(false));       // headless: there is no mouse to capture
  await page.waitForTimeout(2500); await shot('2-new-game');
  s = await state();
  check(s.goal !== null && s.metres > 85 && s.metres < 335, `NEW GAME gives a lit house ${s.metres?.toFixed(0)} m away`);
  const first = s.goal, home = s.p;
  await page.waitForFunction(() => window.__lab.app.hunt.hunt.state !== 'dormant', null, { timeout: 90000 });
  check(true, 'she comes');

  await before(24); await page.waitForTimeout(6000); await shot('3-house-24m');
  await before(9); await page.waitForTimeout(3000); await shot('4-house-9m');
  s = await state(); check(!s.won, 'not inside yet at 9 m');
  await page.evaluate(() => { window.__lab.app.hunt.hunt.enabled = true; });
  await before(0.5); await page.waitForTimeout(600);
  s = await state(); check(s.won && !s.enabled && s.state === 'dormant', 'reaching the house ends the hunt');
  await page.waitForTimeout(4000); await shot('5-got-inside');
  s = await state(); check(s.ready, 'the card is up');
  // the end credits (src/ui/CreditsRoll.ts), then back to the main menu: Enter on the card does nothing now, a held Enter skips the roll
  await page.keyboard.press('Enter'); await page.waitForTimeout(800);
  const roll = await page.evaluate(() => ({ credits: !!window.__lab.app.hunt.credits, won: window.__lab.app.hunt.won, saved: localStorage.getItem('neverending.save') }));
  check(roll.credits && roll.won, 'the end credits roll after the card (a press of Enter does not start another run)');
  check(!roll.saved, 'and the run is over: nothing is left for CONTINUE');
  await page.waitForTimeout(9000); await shot('6-credits');
  await page.keyboard.down('Enter'); await page.waitForTimeout(2200); await page.keyboard.up('Enter');
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.menu && window.__lab.app.menu.flow.state === 'MENU_IDLE', null, { timeout: 300000 });   // (the page loads again, straight to the menu)
  await page.waitForTimeout(2500); await shot('7-back-at-the-menu');
  const menu = await page.evaluate(() => { const c = [...document.querySelectorAll('.nv-item, button')].find((b) => /continue/i.test(b.textContent ?? '')); return { intro: window.__lab.app.menu.flow.history.includes('INTRO'), cont: c ? getComputedStyle(c).display !== 'none' && !c.hasAttribute('disabled') && c.getAttribute('aria-disabled') !== 'true' : false }; });
  check(!menu.intro, 'held Enter skips the credits, and the game goes back to the main menu (no opening)');
  check(!menu.cont, 'where CONTINUE is not offered');

  check(await page.evaluate(() => window.__lab.app.menu.startNewGame()), 'NEW GAME again');
  await page.waitForFunction(() => !window.__lab.app.play.intro.on, null, { timeout: 180000 });
  await page.evaluate(() => window.__lab.app.play.setPaused(false)); await page.waitForTimeout(2500);
  s = await state(); check(!s.won && s.enabled && s.goal !== null, `a fresh run with a lit house ${s.metres?.toFixed(0)} m away`);

  const bad = messages.filter((m) => !/GPU stall|ReadPixels|autoplay|AudioContext|pointer ?lock|Pointer Lock/i.test(m));
  check(bad.length === 0, 'no console errors or warnings'); for (const m of bad.slice(0, 8)) console.log('      ' + m.slice(0, 220));
});
console.log(failed ? `${failed} check(s) FAILED` : 'all checks passed'); process.exit(failed ? 1 : 0);
