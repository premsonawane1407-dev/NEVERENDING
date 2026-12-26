/**
 * Her sounds in the running game (stage 5c, docs/EXPANSION/STAGE5_SOUND.md): lets her come (`?hunt=now`) and checks that her recorded steps and breath
 * play where she is, that her state of mind is what her voice follows, that seeing her plays a sting (and the street comes back after it), and that
 * the thrown things and blocked doors have their sounds hooked. No console errors.
 *   node tools/audio/her-ingame.mjs        (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
process.env.PERF_PORT ??= '5239'; process.env.PERF_NO_HMR = '1';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night&explore=0' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(480, 270);
  await page.waitForFunction(() => window.__lab.app.hunt.body?.ready, null, { timeout: 60000 }).catch(() => {});
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, hh = app.hunt, H = hh.hunt, eng = hh.body.host;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    app.paused = true; play.input.locked = true; play.setPaused(false); app.settings.camera.view = 'first'; step(5); await eng.ctx.resume(); await new Promise((res) => setTimeout(res, 300)); step(30);
    const o = { minds: [] }; const her = () => hh.herSound;
    for (let k = 0; k < 60 * 200 && !(her()?.counts.steps > 6 && her()?.counts.cues > 2 && (hh.sting?.log.length ?? 0) > 0); k++) {
      if (H.visible) { const pl = play.player; pl.yaw = Math.atan2(-(H.x - pl.x), -(H.z - pl.z)); pl.pitch = 0; }
      step(1); if (k % 30 === 0) { await new Promise((res) => setTimeout(res, 0)); const m = H.visible ? H.mind : 'dormant'; if (o.minds.at(-1) !== m) o.minds.push(m); if (her() && !o.loaded && her().ready) o.loaded = k; }
      if (hh.sting?.log.length && o.duckAtSting === undefined) { o.duckAtSting = eng.streetDuckNow; o.stingAt = k; }
    }
    if (!hh.sting?.log.length && H.visible) { o.forced = true; H.pending.push('seen'); for (let k = 0; k < 30 && o.duckAtSting === undefined; k++) { step(1); if (hh.sting?.log.length) { o.duckAtSting = eng.streetDuckNow; } } }   // her sight check needs a drawn frame: the event itself, through the hunt's own path
    o.made = !!her(); o.ready = her()?.ready; o.counts = her()?.counts; o.said = her()?.voice.said; o.stings = hh.sting?.log; step(60 * 8); o.duckAfter = eng.streetDuckNow;
    o.hooks = { throwLand: typeof app.throwing?.onLand === 'function', throwThrow: typeof app.throwing?.onThrow === 'function', barricade: typeof app.barricade?.onChange === 'function', windows: typeof app.windows?.onChange === 'function', things: !!hh.things };
    return o;
  });
  console.log(JSON.stringify(r));
  check(r.made && r.ready, 'her recordings are loaded');
  check(r.counts?.steps > 6, `her recorded bare feet played (${r.counts?.steps} steps)`);
  check(r.counts?.cues > 2, `her breath and voice played (${JSON.stringify(r.said)}, states ${r.minds.join(' > ')})`);
  check((r.stings?.length ?? 0) > 0 && r.duckAtSting < 0.5 && r.duckAfter > 0.9, `a sting when she was seen${r.forced ? ' (the seen event sent through the hunt)' : ''} (${JSON.stringify(r.stings)}), the street down to ${r.duckAtSting?.toFixed(2)} and back to ${r.duckAfter?.toFixed(2)}`);
  check(r.hooks.throwLand && r.hooks.throwThrow && r.hooks.barricade && r.hooks.windows && r.hooks.things, `thrown things, blocked doors and windows make their sounds (${JSON.stringify(r.hooks)})`);
  check(messages.length === 0, `console clean${messages.length ? ': ' + messages.slice(0, 5).join(' | ') : ''}`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
