/**
 * Her perception in a real browser (stage 3, src/hunt/Perception.ts): once met, she comes back knowing only the area; a loud noise makes her
 * stop, turn and go to look; a shut door on her way she opens with her hand; someone standing in plain view ahead of her she sees, watches
 * and starts the saw for. Steps the game by hand at 60 fps of game time.
 *   node tools/hunt/perception-check.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, gp = lab.gameplay, p = play.player; app.paused = true; app.settings.camera.view = 'first'; play.input.locked = true; play.setPaused(false);
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    const out = {}; lab.flashlight.on = false; step(30);
    // A: she comes back, met, knowing only the area
    H.retry(); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 600) step(1);
    out.a = { state: H.state, mind: H.mind, hint: Math.hypot(H.lastSeen.x - p.x, H.lastSeen.z - p.z), by: H.memory.known.by, dist: H.distance };
    // B: a loud noise 9 m to her side, which she cannot see the source of
    const side = H.yaw + Math.PI / 2, nx = H.x + Math.sin(side) * 9, nz = H.z + Math.cos(side) * 9; gp.sounds.emit('slam', nx, nz, 1, true);
    const seen = new Set(); let turnMax = 0, y = H.yaw;
    let first = null; for (let i = 0; i < 360; i++) { step(1); seen.add(H.state); if (!first && H.state === 'investigate') { const q = H.memory.target ?? H.lastSeen; first = Math.hypot(q.x - nx, q.z - nz); } const d = Math.abs(Math.atan2(Math.sin(H.yaw - y), Math.cos(H.yaw - y))) * 60 * 180 / Math.PI; if (H.state !== 'observe') turnMax = Math.max(turnMax, d); y = H.yaw; }
    const t = H.memory.target ?? H.lastSeen; out.b = { states: [...seen], toNoise: first ?? Math.hypot(t.x - nx, t.z - nz), turnMax, sawOn: H.sawOn };
    // C: a shut, unlocked door between her and where she is going
    const doors = [...gp.doors.values()].filter((d) => !d.door.locked && !d.door.open); const c = { x: 0, z: 0 };
    doors.sort((a, b) => { const ma = a.door.centre({ x: 0, z: 0 }), mb = b.door.centre({ x: 0, z: 0 }); return Math.hypot(ma.x - p.x, ma.z - p.z) - Math.hypot(mb.x - p.x, mb.z - p.z); });
    let door = null;
    for (const d of doors.slice(0, 12)) {
      const m = d.door.centre(c), nrm = d.door.dir + Math.PI / 2, a = { x: m.x + Math.cos(nrm) * 2.2, z: m.z + Math.sin(nrm) * 2.2 }, b = { x: m.x - Math.cos(nrm) * 2.2, z: m.z - Math.sin(nrm) * 2.2 };
      if (app.hunt.world.free(a.x, a.z) && app.hunt.world.free(b.x, b.z)) { door = { d, m: { ...m }, a, b }; break; }
    }
    if (door) {
      p.teleport(door.m.x + 40, door.m.z + 40, 0, 0); step(5);
      H.retry(); H.met = true; H.summon(0); n = 0; while (H.state === 'dormant' && n++ < 600) step(1);
      H.x = door.a.x; H.z = door.a.z; H.yaw = Math.atan2(door.b.x - door.a.x, door.b.z - door.a.z); H.memory.told(door.b.x, door.b.z); H.route = [{ ...door.b }]; H.ri = 0; H.path = []; H.pathAge = 9;
      let opened = false, crossed = false;
      const cs = new Set(); for (let i = 0; i < 900 && !crossed; i++) { step(1); cs.add(H.state); if (door.d.door.target > 0) opened = true; if (Math.hypot(H.x - door.b.x, H.z - door.b.z) < 1.2) crossed = true; }
      out.c = { a: [door.a.x - door.m.x, door.a.z - door.m.z].map((v) => v.toFixed(2)), b: [door.b.x - door.m.x, door.b.z - door.m.z].map((v) => v.toFixed(2)), dir: door.d.door.dir.toFixed(2), found: true, opened, crossed, id: door.d.door.spec.id, states: [...cs], at: [H.x - door.b.x, H.z - door.b.z].map((v) => v.toFixed(1)) };
    } else out.c = { found: false };
    // D: someone standing in plain view ahead of her
    H.retry(); H.met = true; H.summon(0); n = 0; while (H.state === 'dormant' && n++ < 600) step(1);
    let ax = 0, az = 0, ok = false;
    for (let k = 0; k < 400 && !ok; k++) {
      if (k && k % 40 === 0) { H.retry(); H.met = true; H.summon(0); n = 0; while (H.state === 'dormant' && n++ < 600) step(1); }
      const a = H.yaw + (Math.random() - 0.5) * 0.6, d = 6 + Math.random() * 5; ax = H.x + Math.sin(a) * d; az = H.z + Math.cos(a) * d;
      ok = app.hunt.world.free(ax, az) && app.hunt.world.lineOfSight(H.x, H.z, ax, az) && !lab.furnisher?.houseAt(ax, az);
    }
    p.teleport(ax, az, Math.atan2(H.x - ax, H.z - az) + Math.PI, 0); H.aware = 0; H.route = [{ x: ax, z: az }]; H.ri = 0; H.path = []; H.pathAge = 9;   // she is walking their way
    const ds = new Set(); let at = -1; const trace = []; for (let i = 0; i < 360; i++) { step(1); ds.add(H.state); if (at < 0 && H.seeing) at = i / 60; if (i % 30 === 0) { const P = {}; app.hunt.world.player(P); trace.push([H.aware.toFixed(2), H.distance.toFixed(1), (Math.abs(Math.atan2(Math.sin(Math.atan2(P.x - H.x, P.z - H.z) - H.yaw), Math.cos(Math.atan2(P.x - H.x, P.z - H.z) - H.yaw))) * 57.3).toFixed(0), app.hunt.world.lineOfSight(H.x, H.z, P.x, P.z), app.hunt.world.darkness(), P.torch, P.speed.toFixed(2), P.crouch].join(' ')); } }
    out.trace = trace;
    out.d = { states: [...ds], at, los: app.hunt.world.lineOfSight(H.x, H.z, p.x, p.z), ok, pd: H.distance };
    return out;
  });
  console.log(JSON.stringify(r));
  check(r.a.state === 'wander' && r.a.mind === 'wandering', `back, met: she wanders (${r.a.state})`);
  check(r.a.by === 'told' && r.a.hint > 3, `she knows only the area (${r.a.hint.toFixed(1)} m off the player)`);
  check(r.b.states.includes('suspicious') && (r.b.states.includes('investigate') || r.b.states.includes('search')), `a slam makes her stop and go to look (${r.b.states.join(', ')})`);
  check(r.b.toNoise < 9, `she goes toward the noise (${r.b.toNoise.toFixed(1)} m from it)`);
  check(r.b.turnMax < 200, `she turns, no snap (${r.b.turnMax.toFixed(0)} deg/s at most)`);
  if (r.c.found) check(r.c.opened && r.c.crossed, `she opens a shut door on her way and goes through (${r.c.id}: opened ${r.c.opened}, through ${r.c.crossed})`); else check(false, 'found a shut door to try');
  check(r.d.los && (r.d.at >= 0 && r.d.states.includes('observe')), `standing in view 8 m ahead: seen after ${r.d.at.toFixed(2)} s, then ${r.d.states.join(', ')}`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
