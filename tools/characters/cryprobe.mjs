// node tools/characters/cryprobe.mjs [seconds]  - hands-on-face metrics for the crying state: how far each wrist drifts from its place on the head, forearm/upper-arm length change (stretch), elbow height, head motion
import { withPage } from '../perf/browser.mjs';
const secs = +(process.argv[2] ?? 12);
const out = await withPage({ gpu: 'dgpu', width: 800, height: 450, query: '?nogui&nohud&fresh&world=lab&char=huntress_crying' }, async (page) => {
  await page.waitForFunction(() => window.__lab && window.__lab.ready && window.__lab.app.stage && window.__lab.app.stage.current, null, { timeout: 120000 });
  return await page.evaluate(async (secs) => {
    const app = window.__lab.app; await app.showCharacter('huntress_crying', 6); const m = app.stage.current, A = m.animator, rig = A.rig; const res = {};
    const W = (n) => rig.worldPos(n, rig.get('Hips').position.clone());
    for (let i = 0; i < 60; i++) m.update(app.lab.camera, 1 / 60);
    const head = rig.get('Head'); const rec = { Left: { d: [], u: [], f: [], elbowY: [] }, head: { pitch: [], y: [] } };
    const lengths = {}; const first = {};
    for (let i = 0; i < secs * 60; i++) { m.update(app.lab.camera, 1 / 60); rig.update();
      for (const S of ['Left', 'Right']) { const hp = head.worldToLocal(W(S + 'Hand')); first[S] ??= hp.clone(); (rec[S] ??= { d: [], u: [], f: [], elbowY: [] }).d.push(hp.distanceTo(first[S]));
        rec[S].u.push(W(S + 'Arm').distanceTo(W(S + 'ForeArm'))); rec[S].f.push(W(S + 'ForeArm').distanceTo(W(S + 'Hand'))); rec[S].elbowY.push(W(S + 'ForeArm').y); }
      const e = head.getWorldQuaternion(new head.quaternion.constructor()); const eu = new (head.rotation.constructor)().setFromQuaternion(e, 'YXZ'); rec.head.pitch.push(eu.x * 180 / Math.PI); rec.head.y.push(W('Head').y); }
    const mm = (a) => [Math.min(...a), Math.max(...a)];
    for (const S of ['Left', 'Right']) res[S] = { wristDriftFromHead_mm_max: +(Math.max(...rec[S].d) * 1000).toFixed(1), upperArm_cm: mm(rec[S].u).map((v) => +(v * 100).toFixed(2)), foreArm_cm: mm(rec[S].f).map((v) => +(v * 100).toFixed(2)), elbowY_cm: mm(rec[S].elbowY).map((v) => +(v * 100).toFixed(1)) };
    res.head = { pitch_deg: mm(rec.head.pitch).map((v) => +v.toFixed(1)), y_cm: mm(rec.head.y).map((v) => +(v * 100).toFixed(1)) };
    return res; }, secs);
});
console.log(JSON.stringify(out, null, 1));
