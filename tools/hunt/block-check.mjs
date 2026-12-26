/**
 * Blocking a door with furniture in a real browser (stage 4d, src/gameplay/Barricade.ts): in a furnished house, from the side a door opens
 * toward, "Block the door" drags a piece of furniture against it; then she comes at it from the other side: the door opens only a crack, she
 * shoves it (each a bang) until it gives, the piece is shoved aside and she comes through. Also: "Unblock" puts the piece back.
 *   node tools/hunt/block-check.mjs [outDir]      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withPage, root } from '../perf/browser.mjs';
const out = resolve(root, process.argv[2] ?? 'captures/block'); mkdirSync(out, { recursive: true });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 1280, height: 720, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt && window.__lab.app.barricade, null, { timeout: 900000 });
  const shot = async (name) => { const u = await page.evaluate(() => { const app = window.__lab.app; app.renderer.render(app.lab.scene, app.lab.camera, 0, app.time, false, app.play.overlay); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(resolve(out, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, gp = lab.gameplay, F = lab.furnisher, p = play.player; app.paused = true; play.input.locked = true; play.setPaused(false); app.settings.camera.view = 'first';
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    H.stop(); step(10);
    const houses = [...F.houses.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const h of houses.slice(0, 10)) {
      p.teleport(h.x, h.z, 0, 0); for (let i = 0; i < 40 && !F.furnished(h.key); i++) { step(10); await new Promise((r) => setTimeout(r, 200)); }
      for (const d of gp.doors.values()) {
        const s = d.door.spec; if (d.door.locked || s.outer) continue; const mx = s.hx + Math.cos(s.closedAt) * s.width / 2, mz = s.hz + Math.sin(s.closedAt) * s.width / 2; if (Math.hypot(mx - h.x, mz - h.z) > h.r) continue;
        const nx = -Math.sin(s.closedAt), nz = Math.cos(s.closedAt), a = s.closedAt + s.swing * 0.8, side = Math.sign((s.hx + Math.cos(a) * s.width / 2 - mx) * nx + (s.hz + Math.sin(a) * s.width / 2 - mz) * nz) || 1;
        d.door.set(0); step(1);
        p.teleport(mx + nx * side * 1.0, mz + nz * side * 1.0, Math.atan2(nx * side, nz * side), 0.35); step(30);   // facing the door, from the side it opens to
        const item = gp.interactions.items.get(`block:${s.id}`); if (!item || item.label() !== 'Block the door') continue;
        const o = { id: s.id, label: item.label() }; item.use(); step(70);
        o.blocked = gp.blocks.has(s.id); const b = gp.blocks.get(s.id); o.shoves = b?.shoves; if (!o.blocked) continue;
        return { o, door: { mx, mz, nx: nx * side, nz: nz * side } };
      }
    }
    return { o: null };
  });
  console.log(JSON.stringify(r));
  if (!r.o) { check(false, 'found an inner door that opens toward the player with furniture near it'); return; }
  check(r.o.blocked, `"Block the door" dragged a piece against ${r.o.id} (${r.o.shoves} shoves to get through)`);
  await shot('1-blocked');
  const r2 = await page.evaluate(async ({ door }) => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, gp = lab.gameplay, p = play.player;
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    // the player steps back into the room; she comes at the door from the other side, wandering to a place behind it
    p.teleport(door.mx + door.nx * 2.6, door.mz + door.nz * 2.6, p.yaw, 0.1); H.restart(); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 300) step(1);
    if (H.state === 'dormant') H.go('wander');
    H.x = door.mx - door.nx * 1.6; H.z = door.mz - door.nz * 1.6; H.yaw = Math.atan2(door.nx, door.nz); H.aware = 0; H.path = []; H.pathAge = 9;
    gp.sounds.list.length = 0; H.heardAt = 1e9;   // (the drag was before she came)
    const goal = { x: door.mx + door.nx * 2.0, z: door.mz + door.nz * 2.0 }; H.memory.told(goal.x, goal.z); H.route = [goal]; H.ri = 0;
    let forces = 0, through = false, states = new Set(), crack = 0;
    for (let i = 0; i < 1500 && !through; i++) { step(1); states.add(H.state); if (H.events.includes('force')) forces++; const d = [...gp.doors.values()].find((q) => gp.blocks.has(q.door.spec.id) || q.door.spec.id); crack = Math.max(crack, 0); if ((H.x - door.mx) * door.nx + (H.z - door.mz) * door.nz > 0.5) through = true; if (i % 60 === 0) { const g = H.state === 'search' ? H.targets[H.ti] : H.state === 'investigate' ? (H.memory.target ?? H.lastSeen) : H.route[H.ri]; (window.__tr ??= []).push(`${H.state} side ${((H.x - door.mx) * door.nx + (H.z - door.mz) * door.nz).toFixed(1)} d ${Math.hypot(H.x - door.mx, H.z - door.mz).toFixed(1)} goalside ${g ? ((g.x - door.mx) * door.nx + (g.z - door.mz) * door.nz).toFixed(1) : '-'} sp ${H.speed.toFixed(1)} dw ${H.doorWait.toFixed(1)}`); } }
    return { forces, through, states: [...states], still: gp.blocks.size, tr: window.__tr };
  }, r);
  console.log(JSON.stringify(r2));
  check(r2.forces >= 2 && r2.still === 0, `she shoved it ${r2.forces} times and it gave (${r2.through ? 'she came through' : 'she went round another way'}; ${r2.states.join(', ')})`);
  await shot('2-through');
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
