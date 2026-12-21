/**
 * Phase 2 review stills (first person, 1920x1080, dGPU): standing / mid-stride / sprinting / hard turn / wall bump /
 * flashlight off / heavy fog beam / pause menu, plus the numbers behind each (camera offsets, speed, sprint factor).
 *   node tools/perf/play-captures.mjs   ->  captures/phase2/*.png + captures/phase2/PLAY_STATS.md
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, withPage } from './browser.mjs';

const dir = resolve(root, 'captures', 'phase2'); mkdirSync(dir, { recursive: true });
const rows = [];
await withPage({ gpu: 'dgpu', width: 1920, height: 1080, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const shot = async (name, desc, setup, { pause = false } = {}) => {
    const info = await page.evaluate(({ setupSrc, pause }) => {
      const L = window.__lab, app = L.app, play = app.play; app.paused = true;
      const map = { W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD', Shift: 'ShiftLeft' };
      const S = { app, play, p: play.player, enter(x, z, yaw, pitch = 0.02) { play.enter(); play.setPaused(false); play.player.teleport(x, z, yaw, pitch); play.motion.reset(); play.loop.reset(); app.setFog('medium'); app.lab.flashlight.setOn(true); },
        hold(keys) { for (const k of Object.values(map)) play.input.injectKey(k, false); for (const k of keys) play.input.injectKey(map[k], true); },
        run(sec, fn) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { if (fn) fn(i); play.update(1 / 60); } }, mouse: (dx, dy) => play.input.injectMouse(dx, dy) };
      new Function('S', setupSrc)(S);
      if (pause) play.setPaused(true); else { play.update(1 / 60); }
      const st = pause ? null : L.stats();
      const m = play.motion, p = play.player;
      return { stats: st, speed: +p.speed.toFixed(2), sprint: +p.sprintFactor.toFixed(2), offY_mm: +(m.offY * 1000).toFixed(1), offX_mm: +(m.offX * 1000).toFixed(1), roll_deg: +(m.roll * 180 / Math.PI).toFixed(2), pitch_deg: +(m.pitch * 180 / Math.PI).toFixed(2), lensDist: +app.effectiveLens().distortion.toFixed(4) };
    }, { setupSrc: setup, pause });
    await page.waitForTimeout(300); await page.screenshot({ path: resolve(dir, name + '.png') });
    rows.push({ name, desc, ...info }); console.log(name.padEnd(22), JSON.stringify({ speed: info.speed, sprint: info.sprint, offY_mm: info.offY_mm, roll_deg: info.roll_deg, lensDist: info.lensDist }));
  };
  await shot('play_01_standing', 'standing on the sidewalk, flashlight on', "S.enter(4.4, 16, 0); S.hold([]); S.run(1.5);");
  await shot('play_02_walking', 'walking, mid-stride (3.2 s)', "S.enter(4.4, 16, 0); S.hold(['W']); S.run(3.2);");
  await shot('play_03_sprinting', 'sprinting (4 s): hand lowered, lens modulation, bob', "S.enter(4.4, 16, 0); S.hold(['W', 'Shift']); S.run(4.0);");
  await shot('play_04_hard_turn', 'sprinting through a hard right turn (lean + beam lag)', "S.enter(4.4, 16, 0); S.hold(['W', 'Shift']); S.run(2.5, (i) => { if (i > 140 && i < 150) S.mouse(60, 0); });");
  await shot('play_05_wall_bump', 'just after sprinting into a house (impact dip)', "const h = S.app.lab.collision.all.filter((c) => c.kind === 'box' && c.tag === 'house').find((c) => c.cx < 0 && Math.abs(c.cz) < 40); S.enter(-9, h.cz, Math.PI / 2); S.hold(['W', 'Shift']); S.run(3.0); S.hold([]); S.run(0.12);");
  await shot('play_06_flashlight_off', 'flashlight off (F)', "S.enter(4.4, 16, 0); S.app.lab.flashlight.setOn(false); S.run(1);");
  await shot('play_07_heavy_fog_beam', 'heavy fog on the road: the beam', "S.enter(0.4, -20, 0, 0.0); S.app.setFog('heavy'); S.run(1);");
  await shot('play_08_looking_down', 'looking down at the hand (pitch -55°)', "S.enter(4.4, 16, 0, -0.95); S.run(1);");
  await shot('play_09_pause_menu', 'pause menu with camera-comfort sliders', "S.enter(4.4, 16, 0); S.run(0.5);", { pause: true });
  if (messages.length) console.log('console:\n  ' + messages.slice(0, 8).join('\n  ')); else console.log('console: clean');
});
writeFileSync(resolve(dir, 'PLAY_STATS.md'), `# Phase 2 first-person stills\n\n| image | what | speed m/s | sprint | cam Δy mm | cam Δx mm | roll ° | pitch ° | lens distortion |\n|---|---|---|---|---|---|---|---|---|\n` + rows.map((r) => `| ${r.name} | ${r.desc} | ${r.speed} | ${r.sprint} | ${r.offY_mm} | ${r.offX_mm} | ${r.roll_deg} | ${r.pitch_deg} | ${r.lensDist} |`).join('\n') + '\n');
console.log('wrote', rows.length, 'stills + captures/phase2/PLAY_STATS.md');
