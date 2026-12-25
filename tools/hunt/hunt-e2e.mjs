/**
 * The chainsaw hunt, played through in a headless browser on the streamed city: she appears out of sight, comes for a player who stands still, wounds, kills, the
 * retry works, and a player who gets out of sight is given up on. Also: no walking through solids, no jumps, no console errors. Stills go to captures/hunt/e2e/.
 *   node tools/hunt/hunt-e2e.mjs            (PERF_PORT to choose the port; runs on the integrated GPU so that a game on the other one is not disturbed)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from '../perf/browser.mjs';

process.env.PERF_PORT ??= '5191'; process.env.PERF_NO_HMR = '1';
const out = resolve(root, 'captures/hunt/e2e'); mkdirSync(out, { recursive: true });
const env = process.argv.includes('--blackout') ? 'blackout' : 'dusk';
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failed++; };

await withPage({ gpu: 'igpu', width: 1280, height: 720, query: `?nogui&nohud&fresh&world=city&hunt=now&env=${env}` }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.hunt, null, { timeout: 240000 });
  await page.evaluate(() => {
    const app = window.__lab.app, play = app.play, h = app.hunt.hunt;
    play.enter(); play.setPaused(false);
    const log = (window.__hunt = { states: [], events: [], worstStep: 0, inside: 0, maxSpeed: 0, nearest: 1e9, spawn: null });
    let px = 0, pz = 0, was = 'dormant';
    app.onFrame.push((dt) => {
      if (h.state !== was) { log.states.push([h.state, Math.round(h.distance * 10) / 10]); if (was === 'dormant') { log.spawn = { distance: h.distance, seen: app.hunt.world.playerSees(h.x, h.z) }; px = h.x; pz = h.z; } was = h.state; }
      for (const e of h.events) log.events.push(e);
      if (h.state !== 'dormant') {
        const step = Math.hypot(h.x - px, h.z - pz); if (h.state !== 'capture' && dt > 0) log.worstStep = Math.max(log.worstStep, step - 4.3 * Math.min(dt, 0.1));
        if (h.state !== 'capture' && h.state !== 'dead') { log.nearest = Math.min(log.nearest, h.distance); for (const c of app.lab.collision.query(h.x, h.z, 0.4)) { const d = c.kind === 'circle' ? Math.hypot(h.x - c.x, h.z - c.z) - c.r : (() => { const dx = h.x - c.cx, dz = h.z - c.cz; return Math.hypot(Math.max(0, Math.abs(dx * c.cos + dz * c.sin) - c.hx), Math.max(0, Math.abs(-dx * c.sin + dz * c.cos) - c.hz)); })(); if (d < 0.15) log.inside++; } }
        px = h.x; pz = h.z;
      }
    });
  });
  await page.keyboard.press('KeyQ');                                                            // any key: sound may start
  // With no GPU (E2E_SOFTWARE=1) a frame of the city takes seconds to draw, so the page's own loop gives a fraction of a second of game time a
  // minute and she never comes. Then the game is stepped by hand at 60 fps of game time (as tools/story/*.mjs do), drawn only for the stills.
  const soft = !!process.env.E2E_SOFTWARE;
  if (soft) await page.evaluate(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab; app.paused = true;
    setInterval(() => { for (let i = 0; i < 2; i++) { app.time += 1 / 60; play.update(1 / 60); if (!play.paused) app.tickCycle?.(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } }, 10);
  });
  const still = async (name) => {
    if (soft) {                                                                                 // the canvas just drawn (a page screenshot waits for a frame the busy page never gives)
      const url = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 0, app.lab.frozenTime ?? app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); });
      writeFileSync(resolve(out, `${env}-${name}.png`), Buffer.from(url.split(',')[1], 'base64')); return;
    }
    await page.screenshot({ path: resolve(out, `${env}-${name}.png`) });
  };
  const faceHer = () => page.evaluate(() => { const app = window.__lab.app, h = app.hunt.hunt, p = app.play.player; p.yaw = Math.atan2(-(h.x - p.x), -(h.z - p.z)); p.pitch = 0; });
  const until = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: soft ? ms * 3 : ms, polling: soft ? 50 : 'raf' });   // (stepped by hand, frames are not drawn: poll on a timer)
  // stepped by hand, a short state can come and go between two polls: then any visit since the last one waited for counts
  let seenUpTo = 0;
  const state = async (s, ms) => {
    if (!soft) return until((s) => window.__lab.app.hunt.hunt.state === s, s, ms);
    await until(([s, from]) => window.__hunt.states.slice(from).some((x) => x[0] === s), [s, seenUpTo], ms);
    seenUpTo = await page.evaluate(([s, from]) => from + window.__hunt.states.slice(from).findIndex((x) => x[0] === s) + 1, [s, seenUpTo]);
  };

  // 1. she appears
  await until(() => window.__lab.app.hunt.hunt.state !== 'dormant', null, 30000);
  const spawn = await page.evaluate(() => window.__hunt.spawn);
  check(!!spawn && spawn.distance >= 19 && spawn.distance <= 33 && !spawn.seen, `appears out of the player's view, ${spawn?.distance.toFixed(1)} m away`);
  await faceHer(); await page.waitForTimeout(500); await still('1-watching');

  // 2. she comes for someone who does not move
  await state('startSaw', 30000); await page.waitForTimeout(900); await faceHer(); await page.waitForTimeout(150); await still('2-cord');
  await state('stalk', 15000); await page.waitForTimeout(1200); await faceHer(); await page.waitForTimeout(150); await still('3-stalking');
  await until(() => { const h = window.__lab.app.hunt.hunt; return h.state === 'charge' && h.distance < 7; }, null, 60000); await faceHer(); await page.waitForTimeout(60); await still('4-charging');
  await state('attack', 20000); await faceHer(); await page.waitForTimeout(420); await still('5-raised');
  await until(() => window.__lab.app.hunt.hunt.wounds >= 1, null, 20000); await page.waitForTimeout(160); await still('6-wounded');
  await state('capture', 40000); await page.waitForTimeout(650); await still('7-caught'); await page.waitForTimeout(600); await still('8-blow');
  await state('dead', 10000); await until(() => window.__lab.app.hunt.overlay.ready, null, 15000); await page.waitForTimeout(900); await still('9-card');
  const dead = await page.evaluate(() => ({ lock: window.__lab.app.play.grab.lock, events: window.__hunt.events, states: window.__hunt.states.map((s) => `${s[0]}@${s[1]}`) }));
  check(dead.lock, 'the player is held while caught');
  console.log('      states:', dead.states.join(' > '));
  for (const e of ['spawn', 'yank', 'catch', 'charge', 'windup', 'strike', 'wound', 'kill', 'dead']) if (!dead.events.includes(e)) check(false, `event "${e}" happened`);

  // 3. try again
  await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  const back = await page.evaluate(() => { const app = window.__lab.app, h = app.hunt.hunt, p = app.play.player, g = app.play.grab; return { state: h.state, off: Math.hypot(p.x - h.checkpoint.x, p.z - h.checkpoint.z), clean: !g.lock && g.slow === 1 && g.oy === 0 && g.roll === 0 && g.yaw === 0, black: [...document.querySelectorAll('[data-hunt=overlay] > div:not([data-hunt=aim]):not([data-hunt=mark])')].every((d) => +d.style.opacity === 0), house: !!app.hunt.goal && +document.querySelector('[data-hunt=aim]').style.opacity > 0 }; });
  check(back.state === 'dormant' && back.off < 0.3 && back.clean && back.black && back.house, `retry puts the player back with a clean view and the house still to reach (${back.state}, ${back.off.toFixed(2)} m from the checkpoint)`);
  await still('10-retry');

  // 4. get out of her sight: she searches, patrols the area a while (stage 3), gives up and goes
  await page.evaluate(() => { window.__hunt.states.length = 0; window.__lab.app.hunt.hunt.summon(0); }); seenUpTo = 0;
  await until(() => window.__lab.app.hunt.hunt.state !== 'dormant', null, 30000); await faceHer();
  await until(() => ['stalk', 'charge'].includes(window.__lab.app.hunt.hunt.state), null, 60000);
  const hid = await page.evaluate(() => {
    const app = window.__lab.app, h = app.hunt.hunt, w = app.hunt.world, p = app.play.player;
    // hidden from where she is AND from where she last saw them (she walks there first), and further than she hears
    for (let r = 26; r <= 48; r += 2) for (let a = 0; a < 6.28; a += 0.1) { const x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r, s = h.lastSeen; if (Math.hypot(x - s.x, z - s.z) > 22 && w.free(x, z) && !w.lineOfSight(h.x, h.z, x, z) && !w.lineOfSight(s.x, s.z, x, z) && !w.lineOfSight((h.x + s.x) / 2, (h.z + s.z) / 2, x, z)) { p.teleport(x, z, p.yaw, 0); return r; } }
    return 0;
  });
  check(hid > 0, `found somewhere out of her sight, ${hid} m away`);
  const where = () => page.evaluate(() => { const app = window.__lab.app, h = app.hunt.hunt, p = app.play.player; return `${h.state} t=${h.t.toFixed(1)} d=${h.distance.toFixed(1)} seeing=${h.seeing} hearing=${h.hearing} seenByPlayer=${app.hunt.world.playerSees(h.x, h.z)} speed=${h.speed.toFixed(2)} at=${h.x.toFixed(1)},${h.z.toFixed(1)} player=${p.x.toFixed(1)},${p.z.toFixed(1)} states=${window.__hunt.states.map((s) => s[0] + '@' + s[1]).join(' > ')}`; });
  await state('search', 40000).catch(async () => check(false, `searches: ${await where()}`));
  await state('dormant', 100000).catch(async () => check(false, `gives up: ${await where()}`));
  const lost = await page.evaluate(() => window.__hunt.states.map((s) => s[0]));
  check(lost.includes('search') && lost.includes('leave') && lost[lost.length - 1] === 'dormant', `loses the player, searches and leaves: ${lost.join(' > ')}`);

  const log = await page.evaluate(() => window.__hunt);
  check(log.worstStep < 0.12, `never jumps (worst extra step ${log.worstStep.toFixed(3)} m)`);
  check(log.inside === 0, `never inside a solid (${log.inside} frames)`);
  const bad = messages.filter((m) => !/GPU stall|ReadPixels|autoplay|AudioContext/i.test(m));
  check(bad.length === 0, `no console errors or warnings${bad.length ? `: ${bad.slice(0, 4).join(' | ')}` : ''}`);
});
console.log(failed ? `${failed} check(s) FAILED` : 'all checks passed');
process.exitCode = failed ? 1 : 0;
