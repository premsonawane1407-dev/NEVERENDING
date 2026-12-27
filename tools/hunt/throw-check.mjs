/**
 * Throwing in a real browser (stage 4c, src/gameplay/Throwing.ts): in a furnished house, picks up a small thing by its "Pick up", throws
 * it (G) out of a window or across the room, and checks that it flew, came down on the floor or the ground, made a noise where it fell
 * (not the player's), and that she, out there and not knowing where the player is, went to look where it fell.
 *   node tools/hunt/throw-check.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt && window.__lab.app.throwing, null, { timeout: 900000 });
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, gp = lab.gameplay, T = app.throwing, F = lab.furnisher, p = play.player; app.paused = true; play.input.locked = true; play.setPaused(false); app.settings.camera.view = 'first';
    const step = (n, keys = []) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; if (keys.length && i === 0) { play.pressed?.push(...keys); } play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    H.stop(); step(10);
    const houses = [...F.houses.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    let thing = null; for (const h of houses.slice(0, 14)) { p.teleport(h.x, h.z, 0, 0); for (let i = 0; i < 60 && !(thing = F.pickables(h.x, h.z, h.r)[0]); i++) { step(10); await new Promise((r) => setTimeout(r, 250)); } if (thing) break; }
    if (!thing) return { found: false };
    const at = new thing.obj.position.constructor(); thing.obj.getWorldPosition(at);
    p.teleport(at.x + 0.9, at.z, 0, 0); step(30);
    const item = gp.interactions.items.get(`take:${thing.id}`); const o = { found: true, model: thing.model, offered: !!item, label: item?.label() };
    item?.use(); step(2); o.holding = T.holding;
    // she is out there, not knowing where the player is
    H.restart(); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 600) step(1);
    // throw where the room is longest (a long way to a wall), as someone would
    let best = 0, bestA = 0; for (let a = 0; a < 6.28; a += 0.2) { const d = lab.collision.raycast(p.x, p.z, Math.sin(a), Math.cos(a), 14, new Set(['wall', 'house', 'door', 'furniture-tall'])); if (d > best) { best = d; bestA = a; } }
    p.yaw = Math.atan2(-Math.sin(bestA), -Math.cos(bestA)); p.pitch = 0.1; step(1); o.room = +best.toFixed(1);
    // she is 9 m off to the side, out of sight, wandering, not knowing where the player is (much farther, through the house's walls, the crash is
    // below what she can pick out: a wall takes about 35 dB, src/gameplay/SoundEvents.ts, and a breaking frame behind one carries about 11 m)
    if (H.state === 'dormant') H.go('wander');
    for (let a = 0; a < 6.28; a += 0.3) { const x = p.x + Math.sin(bestA + 1.6 + a) * 9, z = p.z + Math.cos(bestA + 1.6 + a) * 9; if (app.hunt.world.free(x, z) && !app.hunt.world.lineOfSight(x, z, p.x, p.z)) { H.x = x; H.z = z; break; } }
    H.memory.told(H.x + 3, H.z + 3); H.route = [{ x: H.x + 3, z: H.z + 3 }]; H.ri = 0; H.aware = 0; H.path = []; o.herFrom = Math.hypot(H.x - p.x, H.z - p.z);
    const before = gp.sounds.list.length; T.frame(0, ['KeyG'], 1, false);
    let landed = null; for (let i = 0; i < 300 && !landed; i++) { step(1); landed = gp.sounds.list.find((e) => e.source === 'thrown') ?? null; }
    o.landed = landed ? { kind: landed.kind, byPlayer: landed.byPlayer, from: Math.hypot(landed.x - p.x, landed.z - p.z), loud: landed.loud } : null; o.holdingAfter = T.holding;
    const states = new Set(); let near = 1e9; for (let i = 0; i < 1800; i++) { step(1); states.add(H.state); if (landed && (H.state === 'investigate' || H.state === 'search')) near = Math.min(near, Math.hypot(H.x - landed.x, H.z - landed.z)); }
    o.states = [...states]; o.near = near;
    return o;
  });
  console.log(JSON.stringify(r));
  if (!r.found) { check(false, 'found a small thing to pick up in a furnished house'); return; }
  check(r.offered && r.label === 'Pick up' && r.holding === r.model, `"Pick up" offered at ${r.model}; in hand`);
  check(!!r.landed && !r.landed.byPlayer && r.landed.from > Math.min(3, r.room - 0.5) && r.holdingAfter === null, `thrown, it came down ${r.landed?.from.toFixed(1)} m away with a ${r.landed?.kind} (not the player's noise)`);
  check(r.states.includes('suspicious') && r.near < 6, `she heard it and went to look where it fell (${r.states.join(', ')}; ${r.near.toFixed(1)} m from it at the nearest)`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
