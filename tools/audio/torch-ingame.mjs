/**
 * The torch in the running game (stage 5d, docs/EXPANSION/STAGE5_SOUND.md "The torch"): F turns it on and off with a click from the recorded switch;
 * from behind the shoulder T does it and F does not; a loose contact forced on it flickers the light down to dark and back; a click of the switch
 * brings a dead torch back. No console errors.
 *   node tools/audio/torch-ingame.mjs        (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
process.env.PERF_PORT ??= '5242'; process.env.PERF_NO_HMR = '1';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(480, 270);
  await page.waitForFunction(() => window.__lab.app.hunt.body?.ready, null, { timeout: 60000 }).catch(() => {});
  const setup = () => page.evaluate(async () => {
    const app = window.__lab.app, play = app.play; window.__step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); } };
    app.paused = true; play.input.locked = true; play.setPaused(false); app.hunt.hunt.stop(); app.settings.camera.view = 'first'; window.__step(5);
    await app.hunt.body.host.ctx.resume(); await new Promise((r) => setTimeout(r, 300)); window.__step(30); await new Promise((r) => setTimeout(r, 1500));   // the banks load on the first use
  });
  await setup();
  const state = () => page.evaluate(() => { const a = window.__lab.app; return { on: a.lab.flashlight.on, gain: a.lab.flashlight.gain, fault: a.play.torchFault.state, clicks: a.hunt.torchSound?.counts?.clicks ?? null }; });
  const press = async (key) => { await page.keyboard.down(key); await page.evaluate(() => window.__step(2)); await page.keyboard.up(key); await page.evaluate(() => window.__step(2)); };
  const s0 = await state(); await press('KeyF'); const s1 = await state(); await press('KeyF'); const s2 = await state(); await press('KeyF');
  console.log(JSON.stringify({ s0, s1, s2 }));
  check(s1.on !== s0.on && s2.on === s0.on, `F turns the torch ${s1.on ? 'on' : 'off'} and back (${s0.on} -> ${s1.on} -> ${s2.on})`);
  check(s2.clicks >= 4, `each press clicks the recorded switch, down and back up (${s2.clicks} clicks)`);
  const f = await page.evaluate(async () => {
    const a = window.__lab.app, F = a.lab.flashlight, T = a.play.torchFault; if (!F.on) { F.setOn(true); }
    T.start(true); const lv = []; for (let i = 0; i < 90; i++) { window.__step(1); lv.push(F.gain); }
    const dead = T.out; T.reseat(); window.__step(30); return { min: Math.min(...lv), dead, after: F.gain, state: T.state };
  });
  console.log(JSON.stringify(f));
  check(f.min < 0.35 && f.dead, `a loose contact flickers the light (lowest ${f.min.toFixed(2)}) and leaves it dark`);
  check(f.after === 1 && f.state === 'ok', 'a click of the switch brings it back');
  const t = await page.evaluate(() => { const a = window.__lab.app; a.settings.camera.view = 'third'; window.__step(90); return a.lab.flashlight.on; });
  await press('KeyF'); const afterF = await page.evaluate(() => window.__lab.app.lab.flashlight.on); await press('KeyT'); const afterT = await page.evaluate(() => window.__lab.app.lab.flashlight.on);
  check(afterF === t && afterT !== t, `behind the shoulder F leaves the torch alone (${t} -> ${afterF}) and T switches it (${afterT})`);
  check(messages.length === 0, `console clean${messages.length ? ': ' + messages.slice(0, 5).join(' | ') : ''}`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
