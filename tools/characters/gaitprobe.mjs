// node tools/characters/gaitprobe.mjs [speed]  - gait metrics per model (root frame, character stands still while the gait runs)
import { withPage } from '../perf/browser.mjs';
const speed = +(process.argv[2] ?? 1.2);
const out = await withPage({ gpu: 'dgpu', width: 800, height: 450, query: '?nogui&nohud&fresh&world=lab&char=huntress_hunter' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.stage && window.__lab.app.stage.current, null, { timeout: 120000 });
  return await page.evaluate(async (speed) => {
    const app = window.__lab.app, res = {};
    const segDist = (p1, q1, p2, q2) => { // closest distance between segments p1q1 and p2q2
      const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b;
      let s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0, t = (b * s + f) / e; if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
      return p1.clone().addScaledVector(d1, s).distanceTo(p2.clone().addScaledVector(d2, t)); };
    for (const name of ['huntress_calm', 'huntress_hunter', 'huntress_chainsaw']) {
      await app.showCharacter(name, 6); const m = app.stage.current, A = m.animator, rig = A.rig, root = A.root || m.root;
      const L = (n) => root.worldToLocal(rig.worldPos(n, rig.get('Hips').position.clone()));
      A.speed = speed; for (let i = 0; i < 120; i++) m.update(app.lab.camera, 1 / 60);
      let minShin = 9, minThigh = 9, maxToeIn = 0, maxToeOut = 0, maxKneeFoot = 0, minSwingX = 9, maxPlantedYaw = 0, minPlantedX = 9, maxPlantedX = -9; const rec = { Left: [], Right: [] };
      const N = 200; let gy = 9; const phs = []; for (let i = 0; i < N; i++) { m.update(app.lab.camera, 1 / 60); phs.push(A.gaitPhase);
        const P = {}; for (const S of ['Left', 'Right']) { P[S] = { h: L(S + 'UpLeg'), k: L(S + 'Leg'), f: L(S + 'Foot'), t: L(S + 'ToeBase') }; gy = Math.min(gy, P[S].f.y); }
        for (const S of ['Left', 'Right']) rec[S].push(P[S]);
        const o = P.Left, r = P.Right;
        minShin = Math.min(minShin, segDist(o.k, o.f, r.k, r.f));
        minThigh = Math.min(minThigh, segDist(o.h.clone().lerp(o.k, 0.4), o.k, r.h.clone().lerp(r.k, 0.4), r.k));
      }
      for (const S of ['Left', 'Right']) { const sg = S === 'Left' ? 1 : -1; for (const p of rec[S]) {
        const toe = Math.atan2(p.t.x - p.f.x, p.t.z - p.f.z) * 180 / Math.PI * sg;   // + = toe-out, - = toe-in
        const u = p.f.clone().sub(p.h).normalize(), off = p.k.clone().sub(p.h); off.addScaledVector(u, -off.dot(u)); const kn = Math.atan2(off.x, off.z) * 180 / Math.PI * sg;
        maxToeIn = Math.max(maxToeIn, -toe); maxToeOut = Math.max(maxToeOut, toe); maxKneeFoot = Math.max(maxKneeFoot, Math.abs(kn - toe));
        const planted = p.f.y < gy + 0.012; if (planted) { maxPlantedYaw = Math.max(maxPlantedYaw, Math.abs(toe)); minPlantedX = Math.min(minPlantedX, Math.abs(p.f.x)); maxPlantedX = Math.max(maxPlantedX, Math.abs(p.f.x)); } else minSwingX = Math.min(minSwingX, Math.abs(p.f.x)); } }
      // planted-foot slide: while the foot is down it must move back relative to the body at exactly the body's speed (no skating) and not sideways
      let slideErr = 0, slideX = 0, nS = 0; for (const S of ['Left', 'Right']) for (let i = 1; i < N; i++) { const a = rec[S][i - 1], b = rec[S][i]; const lp = (S === 'Left' ? phs[i] : (phs[i] + 0.5) % 1), lq = (S === 'Left' ? phs[i - 1] : (phs[i - 1] + 0.5) % 1); if (lq > 0.04 && lp < 0.52 && lp > lq) { const v = -(b.f.z - a.f.z) * 60; slideErr = Math.max(slideErr, Math.abs(v - speed)); slideX = Math.max(slideX, Math.abs(b.f.x - a.f.x) * 60); nS++; } }
      res[name] = { speed, minShinGap_cm: +(minShin * 100).toFixed(1), minThighGap_cm: +(minThigh * 100).toFixed(1), toeIn_deg: +maxToeIn.toFixed(1), toeOut_deg: +maxToeOut.toFixed(1), kneeVsFoot_deg: +maxKneeFoot.toFixed(1), plantedToeYaw_deg: +maxPlantedYaw.toFixed(1),
        plantedFootX_cm: [+(minPlantedX * 100).toFixed(1), +(maxPlantedX * 100).toFixed(1)], swingFootMinX_cm: +(minSwingX * 100).toFixed(1), slideSpeedErr_mps: +slideErr.toFixed(3), slideSideways_mps: +slideX.toFixed(3), plantedSamples: nS };
    }
    return res;
  }, speed);
});
for (const k in out) console.log(k.replace('huntress_', '').padEnd(9), JSON.stringify(out[k]));
