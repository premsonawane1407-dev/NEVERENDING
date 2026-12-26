/**
 * The rain's sound in the running game (docs/EXPANSION/STAGE5_SOUND.md "Rain"), in a downpour (?rain=heavy): out in the street the downpour's
 * bed plays and your steps on the wet road splash; by a house its downspout runs; inside a house the roof drums over you and the street's rain
 * is behind the walls. Steps the game by hand.
 *   node tools/audio/rain-ingame.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
process.env.PERF_PORT ??= '5246'; process.env.PERF_NO_HMR = '1';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&hunt=now&scares=0&rain=heavy' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  await page.mouse.click(480, 270);
  await page.waitForFunction(() => window.__lab.app.hunt.body?.ready, null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab;
    app.paused = true; app.hunt.hunt.stop(); app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    const body = app.hunt.body, played = window.__played = [], ever = window.__ever = new Set();
    const was = body.sfx.play.bind(body.sfx); body.sfx.play = (name, ...a) => { played.push(name); ever.add(name); return was(name, ...a); };
    window.__S = {
      async step(n = 1) { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); if (i % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } },
      async walk(secs) { const k = play.input.down; k.add('KeyW'); await this.step(secs * 60); k.delete('KeyW'); await this.step(10); },
      lv() { const L = app.hunt.rain?.levels; return L ? Object.fromEntries(Object.entries(L).filter(([, v]) => v > 1e-3).map(([k, v]) => [k, +(20 * Math.log10(v)).toFixed(1)])) : null; },
    };
    await body.host.ctx.resume(); await window.__S.step(30); await new Promise((r) => setTimeout(r, 2500)); await window.__S.step(60);
  });
  // 1. the street in a downpour, walking
  const st = await page.evaluate(async () => {
    const app = window.__lab.app, S = window.__S, lab = app.lab; window.__played.length = 0;
    const f = lab.furnisher, p = app.play.player; for (const h of f.known.values()) if (Math.hypot(h.x - p.x, h.z - p.z) < h.r + 18) { const a = Math.atan2(p.x - h.x, p.z - h.z); p.teleport(h.x + Math.sin(a) * (h.r + 22), h.z + Math.cos(a) * (h.r + 22), p.yaw, 0); break; }
    await S.step(120); await new Promise((r) => setTimeout(r, 1500)); await S.walk(3);
    return { rain: lab.weather.rain, wet: lab.weather.wet, levels: S.lv(), played: [...new Set([...window.__played, ...window.__ever])], surface: app.play.player.surface, indoor: app.hunt.body.host.spaceNow ?? null };
  });
  console.log('street', JSON.stringify(st));
  check(st.rain > 0.95 && st.levels?.rain_heavy !== undefined, `the downpour's bed is set in the street (${JSON.stringify(st.levels)})`);
  check(st.played.includes('rain_heavy') && st.played.includes('rain_mid'), `the street's rain recordings play (${st.played.filter((n) => n.startsWith('rain')).join(', ')})`);
  check(!st.levels?.rain_roof, 'no roof heard in the street');
  check(['asphalt', 'concrete'].includes(st.surface) ? st.played.includes('step_wet') : true, `steps on the wet ${st.surface} splash (${st.played.filter((n) => n.startsWith('step')).join(', ')})`);
  // 2. by a house, then inside it
  const h = await page.evaluate(async () => {
    const app = window.__lab.app, S = window.__S, lab = app.lab, f = lab.furnisher, p = app.play.player;
    const hs = [...f.known.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const hh of hs.slice(0, 10)) {
      const ov = lab.city.world.lib.open(hh.variant); const room = ov?.shell.plan.rooms.find((q) => q.kind === 'living' || q.kind === 'bedroom' || q.kind === 'kitchen'); if (!room) continue;
      const a = Math.atan2(p.x - hh.x, p.z - hh.z); p.teleport(hh.x + Math.sin(a) * (hh.r + 6), hh.z + Math.cos(a) * (hh.r + 6), p.yaw, 0); await S.step(150);
      const by = { ...S.lv(), space: app.hunt.body.host.spaceNow }; if (by.space > 0.3) continue;
      const c = Math.cos(hh.yaw), s = Math.sin(hh.yaw), w = (lx, lz) => [hh.x + lx * c + lz * s, hh.z - lx * s + lz * c], [ix, iz] = w((room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2);
      p.teleport(ix, iz, p.yaw, 0); for (let i = 0; i < 30; i++) { await S.step(4); await new Promise((r) => setTimeout(r, 50)); if (f.furnished(hh.key)) break; }
      window.__played.length = 0; await S.step(180); await new Promise((r) => setTimeout(r, 1200)); await S.step(60);
      const inside = S.lv(); if (!inside?.rain_roof) continue;
      return { house: hh.id, by, inside, played: [...window.__ever], space: app.hunt.body.host.spaceNow };
    }
    return { error: 'no house to go into' };
  });
  console.log('house', JSON.stringify(h));
  if (h.error) check(false, h.error);
  else {
    check(h.by?.downspout !== undefined, `by the house its downspout runs (${JSON.stringify(h.by)})`);
    check(h.inside?.rain_roof !== undefined && h.played.includes('rain_roof'), `inside, the roof drums over you (${h.played.filter((n) => n.startsWith('rain')).join(', ')})`);
    check(h.inside?.downspout === undefined, 'no downspout heard as one inside');
  }
  check(!messages.some((m) => /error/i.test(m)), 'console clean');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exit(failed ? 1 : 0);
