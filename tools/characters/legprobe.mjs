// Measures leg/foot facing per model: node tools/characters/legprobe.mjs   (standing and at several stride phases)
import { withPage } from '../perf/browser.mjs';
const out = await withPage({ gpu: 'dgpu', width: 800, height: 450, query: '?nogui&nohud&fresh&world=lab&char=huntress_hunter' + (process.argv[2] ? '&yaw=' + process.argv[2] : '') }, async (page, msgs) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.stage && window.__lab.app.stage.current, null, { timeout: 120000 });
  return await page.evaluate(async () => {
    const app = window.__lab.app, res = {};
    for (const name of ['huntress_calm', 'huntress_hunter', 'huntress_chainsaw']) {
      await app.showCharacter(name, 6); { const a = app.stage.current.root.parent; const yw = +(new URLSearchParams(location.search).get('yaw') || 0); if (yw) a.rotation.y = yw; a.updateMatrixWorld(true); }
      const m = app.stage.current, A = m.animator, rig = A.rig, root = A.root || m.root;
      const T = (b) => rig.worldPos(b, new (rig.get('Hips').position.constructor)());
      const yawOf = (dx, dz) => Math.atan2(dx, dz) * 180 / Math.PI;           // 0 = straight ahead (+z of the character), + = toward +x (character's left)
      const rootYaw = () => { const e = root.matrixWorld.elements; return Math.atan2(e[8], e[10]) * 180 / Math.PI; };
      const L = (n) => root.worldToLocal(T(n));
      const measure = () => {
        const r = {};
        for (const S of ['Left', 'Right']) {
          const h = L(S + 'UpLeg'), k = L(S + 'Leg'), f = L(S + 'Foot'), toe = rig.has(S + 'ToeBase') ? L(S + 'ToeBase') : null;
          const u = f.clone().sub(h).normalize(), off = k.clone().sub(h); off.addScaledVector(u, -off.dot(u));   // knee's offset from the hip-ankle line, body frame
          // twist of the thigh / shin about their own axes: where the bone's bind-front axis points, seen from above, vs. where the knee points
          const twist = (bone, child) => { const bq = rig.get(bone).getWorldQuaternion(new (rig.get(bone).quaternion.constructor)()); const rq = root.getWorldQuaternion(new (bq.constructor)()).invert(); const ax = L(child).sub(L(bone)).normalize();
            const fwd = new (h.constructor)(0, 0, 1).applyQuaternion(rq.clone().invert().invert()); return ax; };
          r[S] = { toeYaw: toe ? +(Math.atan2(toe.x - f.x, toe.z - f.z) * 180 / Math.PI).toFixed(1) : null, kneeYaw: +(Math.atan2(off.x, off.z) * 180 / Math.PI).toFixed(1), kneeFwd: +off.length().toFixed(3), hipX: +h.x.toFixed(3), footX: +f.x.toFixed(3), kneeX: +k.x.toFixed(3) };
        }
        return r;
      };
      res[name] = {};
      A.speed = 0; for (let i = 0; i < 30; i++) m.update(app.lab.camera, 1 / 60); res[name].standing = measure();
      A.speed = 1.2; const seq = []; for (let i = 0; i < 90; i++) { m.update(app.lab.camera, 1 / 60); if (i % 15 === 0) seq.push(measure()); } res[name].walk = seq;
    }
    return res;
  });
});
console.log(JSON.stringify(out, null, 1).replace(/\n\s+/g, ' ').replace(/ \}, "/g, ' },\n"'));
