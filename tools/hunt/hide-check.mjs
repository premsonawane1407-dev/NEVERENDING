/**
 * Hiding in a real browser (stage 4a, src/hunt/Hiding.ts): goes into a furnished walk-in house, finds a tall cupboard or an iron bed,
 * gets in by its "Hide" interaction (the view from inside is saved as a picture), checks that she cannot see the player there, then lets
 * her see the player get in and checks that she looks in and finds them; then gets out and checks the piece is solid again.
 *   node tools/hunt/hide-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/hide'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 0, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, hide = app.hunt.hiding, F = lab.furnisher, gp = lab.gameplay, p = play.player; app.paused = true; play.input.locked = true; play.setPaused(false); app.settings.camera.view = 'third';
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    H.stop(); step(10); const o0 = {};
    // walk in: the nearest walk-in houses, one after another, until one has a hiding place
    const houses = [...F.houses.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    let s = null; for (const h of houses.slice(0, 14)) { p.teleport(h.x, h.z, 0, 0); for (let i = 0; i < 60 && !(s = F.hideSpots(h.x, h.z, h.r)[0]); i++) { step(10); await new Promise((r) => setTimeout(r, 250)); } if (s) break; }
    o0.tried = houses.length; o0.live = F.stats;
    if (!s) return { found: false, ...o0 };
    const o = { found: true, kind: s.kind };
    const a = s.kind === 'bed' ? s.front + Math.PI / 2 : s.front, half = s.kind === 'bed' ? s.hx : s.hz;
    p.teleport(s.x + Math.sin(a) * (half + 0.8), s.z + Math.cos(a) * (half + 0.8), Math.atan2(Math.sin(a), Math.cos(a)), 0); step(40);
    const item = gp.interactions.items.get(`hide:${s.id}`); o.offered = !!item; o.label = item?.label();
    item?.use(); step(30);
    o.inside = hide.current === s; o.slow = play.grab.slow; o.view = app.settings.camera.view; o.solid = !!s.col; o.at = Math.hypot(p.x - s.x, p.z - s.z);
    o.veil = +document.querySelector('[data-hide=veil]').style.opacity; o.eye = [lab.camera.position.y, p.y, s.y, play.grab.oy, lab.camera.position.x - s.x, lab.camera.position.z - s.z].map((v) => +(+v).toFixed(2));
    return o;
  });
  console.log(JSON.stringify(r));
  if (!r.found) { check(false, 'found a furnished house with a cupboard or an iron bed'); return; }
  check(r.offered && /Hide/.test(r.label), `"${r.label}" offered at the ${r.kind}`);
  check(r.inside && r.slow === 0 && r.view === 'first' && !r.solid && r.at < 0.1 && r.veil > 0.5, `in the ${r.kind}: held still, first person, its collider off, the view through it (veil ${r.veil.toFixed(2)})`);
  await shot(`1-inside-${r.kind}`);
  const r2 = await page.evaluate(() => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, hide = app.hunt.hiding, p = play.player, s = hide.current;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    // she comes in through the room's open side, 3 m off and looking straight at it: she still does not see anyone
    H.restart(); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 300) step(1);
    const q = hide.spots(s.x, s.z, 0.5)[0], dx = q.x - q.cx, dz = q.z - q.cz, d = Math.hypot(dx, dz);
    H.x = q.cx + (dx / d) * (d + 1.0); H.z = q.cz + (dz / d) * (d + 1.0); H.yaw = Math.atan2(-dx, -dz); H.aware = 0; H.path = []; H.pathAge = 9;
    if (H.state === 'dormant') { H.memory.told(q.cx, q.cz); H.route = [{ x: H.x, z: H.z }]; H.ri = 0; H.go('wander'); }   // (no place to appear from out of sight in a small room: put her there)
    const st0 = H.state;
    let seen = false; const st1 = new Set(); for (let i = 0; i < 180; i++) { step(1); st1.add(H.state); if (H.seeing) seen = true; }
    // and now she saw them get in: they get out, she has them, they get back in
    hide.out(); step(2); H.sawOn = true; { const dx = p.x - q.cx, dz = p.z - q.cz, d = Math.hypot(dx, dz) || 1; H.x = p.x + (dx / d) * 1.3; H.z = p.z + (dz / d) * 1.3; H.yaw = Math.atan2(-dx, -dz); } H.path = []; for (let i = 0; i < 120 && !H.seeing; i++) step(1); const sawFirst = H.seeing, st2 = H.state;   // close: she has them (her sight takes a moment to settle on someone)
    const item = app.lab.gameplay.interactions.items.get(`hide:${s.id}`); item.use(); step(1);
    let found = false, states = new Set(); for (let i = 0; i < 1800 && !found; i++) { step(1); states.add(H.state); if (H.events.includes('found')) found = true; }
    return { st0, st1: [...st1], seen, sawFirst, st2, found, states: [...states], out: !hide.current, solid: !!s.col, sawHide: H.sawHide, hidden: app.hunt.hiding.current?.id ?? null, d: Math.hypot(H.x - p.x, H.z - p.z) };
  });
  console.log(JSON.stringify(r2));
  check(r2.st0 !== 'dormant' && !r2.seen, `she stood in front of it, looking at it, and saw nobody (${r2.st1.join(', ')})`);
  check(r2.found && r2.out && r2.solid, `she saw them get in, looked in and found them (${r2.states.join(', ')}); out again, the ${r.kind} solid again`);
  await shot('2-found');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
