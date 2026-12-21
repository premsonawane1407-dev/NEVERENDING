import { withPage } from './browser.mjs';
await withPage({ gpu: 'dgpu', width: 640, height: 360, query: '?nogui&nohud&fresh' }, async (page, messages) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const play = window.__lab.app.play; play.enter(); const v = play.view; v.twoHands = false; v.buildHands();
    const h = v.hands[0]; v.rig.updateMatrixWorld(true); const V3 = v.headPos.constructor; const M4 = v.rig.matrixWorld.constructor;
    const toRig = new M4().copy(v.rig.matrixWorld).invert(); const out = { stats: h.stats };
    const FING = { index: ['Bone009_02', 'Bone010_03', 'Bone011_04', 'Bone011_end_017'], middle: ['Bone012_05', 'Bone013_06', 'Bone014_07', 'Bone014_end_018'], ring: ['Bone015_08', 'Bone016_09', 'Bone017_010', 'Bone017_end_019'], pinky: ['Bone018_011', 'Bone019_012', 'Bone020_013', 'Bone020_end_020'], thumb: ['Bone003_014', 'Bone004_015', 'Bone005_016', 'Bone005_end_021'] };
    out.joints = {};
    for (const [f, ns] of Object.entries(FING)) out.joints[f] = ns.map((n) => { const p = h.bones.get(n).getWorldPosition(new V3()).applyMatrix4(toRig); return `r=${Math.hypot(p.x, p.y).toFixed(3)} ang=${(Math.atan2(p.y, p.x) * 180 / Math.PI).toFixed(0)} z=${p.z.toFixed(3)}`; });
    const w = h.bones.get('Bone_00').getWorldPosition(new V3()).applyMatrix4(toRig), pm = h.bones.get('Bone001_01').getWorldPosition(new V3()).applyMatrix4(toRig);
    out.wrist = w.toArray().map((x) => +x.toFixed(3)); out.palmBase = pm.toArray().map((x) => +x.toFixed(3));
    return out;
  });
  console.log(JSON.stringify(r, null, 1)); console.log(messages.join('\n') || 'clean');
});
