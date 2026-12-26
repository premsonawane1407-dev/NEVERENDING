/**
 * Your body's recorded sounds in the running game (stage 5a, docs/EXPANSION/STAGE5_SOUND.md): starts sound with a click, walks on the street and inside a
 * walk-in house, sprints, rests, and checks that the recordings loaded, that the steps and breaths played, that the built stand-ins went quiet, and that the
 * reverb moved from the street's to the room's indoors and back. No console errors.
 *   node tools/audio/body-ingame.mjs        (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
process.env.PERF_PORT ??= '5234'; process.env.PERF_NO_HMR = '1';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(480, 270);                                                                  // the gesture that lets sound start
  await page.waitForFunction(() => window.__lab.app.hunt.body?.ready, null, { timeout: 60000 }).catch(() => {});
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, p = play.player, body = app.hunt.body, F = lab.furnisher;
    const keys = play.input.down, step = (n, fwd = 0, sprint = false) => { if (fwd) keys.add('KeyW'); else keys.delete('KeyW'); if (sprint) keys.add('ShiftLeft'); else keys.delete('ShiftLeft'); for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } keys.delete('KeyW'); keys.delete('ShiftLeft'); };
    const o = { ready: !!body?.ready, own: app.hunt.audio?.ownBody };
    app.paused = true; play.input.locked = true; play.setPaused(false); H.stop(); app.settings.camera.view = 'first'; step(5); await body.host.ctx.resume(); await new Promise((res) => setTimeout(res, 300)); step(2); o.running = body.host.ctx.state;
    const c0 = { ...body.counts }; step(240, 1); o.walkSteps = body.counts.steps - c0.steps; o.surface = p.surface; o.own = app.hunt.audio?.ownBody;
    const c1 = { ...body.counts }; step(600, 1, true); o.sprintSteps = body.counts.steps - c1.steps; o.debt = +body.breath.debt.toFixed(2); o.rate = +body.breath.rate.toFixed(0);
    const c2 = { ...body.counts }; step(600); o.restBreaths = body.counts.breaths - c2.breaths; o.rateAfter = +body.breath.rate.toFixed(0);
    o.spaceOut = body.host.spaceNow;
    const engine = body.host;
    const houses = [...(F?.houses.values() ?? [])].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    let inside = null; for (const h of houses.slice(0, 8)) { p.teleport(h.x, h.z, 0, 0); for (let i = 0; i < 30; i++) { step(10); await new Promise((res) => setTimeout(res, 200)); const f = lab.gameplay.floors.at(p.x, p.z, p.y + 0.3, 1); if (f && f.surface !== 'concrete') { inside = f.surface; break; } } if (inside) break; }
    o.inside = inside; step(60); o.spaceIn = engine?.spaceNow ?? null; o.indoorSurface = p.surface;
    const c3 = { ...body.counts }; for (const yaw of [0, 1.57, 3.14, 4.71]) { p.yaw = yaw; step(60, 1); } o.indoorSteps = body.counts.steps - c3.steps;
    return o;
  });
  console.log(JSON.stringify(r));
  check(r.ready, 'the recordings loaded');
  check(r.own === false, 'the built heart and breath stood down once the recordings were in');
  check(r.walkSteps >= 6, `walking 4 s on ${r.surface}: ${r.walkSteps} steps played`);
  check(r.sprintSteps >= 25 && r.debt > 0.3 && r.rate > 28, `sprinting 10 s: ${r.sprintSteps} steps, out of breath (debt ${r.debt}, ${r.rate} breaths a minute)`);
  check(r.restBreaths >= 6 && r.rateAfter < r.rate, `resting 10 s: ${r.restBreaths} breaths, slowing to ${r.rateAfter} a minute`);
  check(r.spaceOut < 0.05 && r.inside && r.spaceIn > 0.8, `the street's reverb outside (${r.spaceOut?.toFixed(2)}), the room's inside a house on ${r.inside} (${r.spaceIn?.toFixed(2)})`);
  check(!r.inside || r.indoorSteps >= 2, `walking indoors: ${r.indoorSteps} steps on ${r.indoorSurface}`);
  check(messages.length === 0, `console clean${messages.length ? ': ' + messages.slice(0, 5).join(' | ') : ''}`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
