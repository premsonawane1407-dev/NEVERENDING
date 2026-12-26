/**
 * A door slammed into her in a real browser (stage 4b): an open door, her in the leaf's swing, the player in a hurry uses it: it is thrown
 * shut, stops on her, she reels (the hunt's 'stunned') and goes on; eased shut, it does not stun her.
 *   node tools/hunt/slam-check.mjs      (E2E_SOFTWARE=1 on a machine with no GPU)
 */
import { withPage } from '../perf/browser.mjs';
let failed = 0; const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
await withPage({ width: 960, height: 540, query: '?world=city&play&nogui&nohud&preset=low&fresh&hunt=now&scares=0&env=night' }, async (page) => {
  await page.waitForFunction(() => window.__lab?.ready && window.__lab.app.hunt, null, { timeout: 900000 });
  const r = await page.evaluate(async () => {
    const app = window.__lab.app, play = app.play, lab = app.lab, H = app.hunt.hunt, gp = lab.gameplay, p = play.player; app.paused = true; play.input.locked = true; play.setPaused(false);
    const step = (n) => { for (let i = 0; i < n; i++) { app.time += 1 / 60; play.update(1 / 60); lab.update(1 / 60, app.time); for (const f of app.onFrame) f(1 / 60); } };
    step(10); H.met = true; H.summon(0); let n = 0; while (H.state === 'dormant' && n++ < 600) step(1);
    const out = {};
    const tryDoor = (hurry) => {
      const c = { x: 0, z: 0 }, doors = [...gp.doors.values()].filter((d) => !d.door.locked).sort((a, b) => { const ma = a.door.centre(c), da = Math.hypot(ma.x - p.x, ma.z - p.z); const mb = b.door.centre(c); return da - Math.hypot(mb.x - p.x, mb.z - p.z); });
      const d = doors[0]; if (!d) return null; const D = d.door;
      D.set(1.45); gp.doors.get(D.spec.id) && (gp.place?.(d)); step(2);
      // her where the leaf sweeps as it shuts: on the arc at half its swing, at two thirds of its width
      const mid = D.spec.closedAt + D.spec.swing * 0.7, w = D.spec.width * 0.66; H.x = D.spec.hx + Math.cos(mid) * w; H.z = D.spec.hz + Math.sin(mid) * w; H.go('wander'); H.speed = 0;
      const before = H.state; let stunned = false, hitAt = -1;
      gp.hurry = hurry; d.item.use();
      for (let i = 0; i < 90; i++) { const sx = H.x, sz = H.z; step(1); H.x = sx; H.z = sz; if (H.events.includes('stunned') || H.state === 'stagger') stunned = true; }
      hitAt = D.angle; return { id: D.spec.id, stunned, angle: +hitAt.toFixed(2), before };
    };
    p.teleport(p.x, p.z, p.yaw, 0);
    // the nearest door to the player
    const houses = [...lab.furnisher.houses.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); p.teleport(houses[0].x, houses[0].z, 0, 0); for (let i = 0; i < 20; i++) { step(10); await new Promise((r) => setTimeout(r, 100)); }
    out.slam = tryDoor(true); step(200); out.eased = tryDoor(false);
    return out;
  });
  console.log(JSON.stringify(r));
  check(!!r.slam && r.slam.stunned && r.slam.angle > 0.1, `thrown shut on her, the door stops on her and she reels (${JSON.stringify(r.slam)})`);
  check(!!r.eased && !r.eased.stunned, `eased shut, it does not stun her (${JSON.stringify(r.eased)})`);
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed'); process.exitCode = failed ? 1 : 0;
