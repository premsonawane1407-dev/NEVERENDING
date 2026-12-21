import { withPage } from './browser.mjs';
await withPage({ gpu: 'dgpu', width: 640, height: 360, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const L = window.__lab, app = L.app, play = app.play; app.paused = true; app.lab.flashlight.setOn(true); play.enter(); play.setPaused(false); play.player.teleport(4.4, 16, 0, 0.02); play.motion.reset(); play.loop.reset(); play.update(1 / 60);
    const f = app.lab.flashlight; const g = f.group;
    return { on: f.on, visible: g.visible, parent: g.parent && g.parent.type, pos: g.position.toArray(), headPos: play.view.headPos.toArray(), aim: play.view.aim.toArray(), lightIntensity: f.light?.intensity, lightVisible: f.light?.visible, children: g.children.map((c) => c.type + ':' + c.visible), fwd: f.forward && f.forward.toArray() };
  });
  console.log(JSON.stringify(r, null, 1)); console.log(messages.join('\n') || 'clean');
});
