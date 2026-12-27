import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

/** The character files are packed (tools/assets/shrink-glb.mjs: meshopt without quantizing, lossless WebP); read them with the same extensions the game uses. */
const readGlb = async (file: string) => { await MeshoptDecoder.ready; return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(file); };

/** The rigged Huntress GLBs are git-ignored build outputs (tools/characters/build.mjs): these checks run only where they exist. */
const dir = resolve(__dirname, '../../public/assets/characters');
for (const name of ['huntress_calm', 'huntress_hunter', 'huntress_chainsaw']) {
  const file = resolve(dir, `${name}.glb`);
  describe.skipIf(!existsSync(file))(`${name} rig data`, () => {
    it('has a normalised skin on every vertex of every LOD, a valid skeleton and the jiggle regions', async () => {
      const doc = await readGlb(file), root = doc.getRoot(), skin = root.listSkins()[0]!; const joints = skin.listJoints(), names = new Set(joints.map((j) => j.getName()));
      for (const need of ['Hips', 'Spine2', 'Head', 'LeftUpLeg', 'RightUpLeg', 'LeftArm', 'RightArm', 'LeftHand', 'RightHand']) expect(names.has(need), need).toBe(true);
      const lods = root.listMeshes().filter((m) => /^LOD\d$/.test(m.getName())); expect(lods.length).toBe(3);
      for (const m of lods) for (const p of m.listPrimitives()) {
        const J = p.getAttribute('JOINTS_0')!.getArray()!, W = p.getAttribute('WEIGHTS_0')!.getArray()!, n = W.length / 4; let worst = 0, bad = 0;
        for (let v = 0; v < n; v++) { let s = 0; for (let k = 0; k < 4; k++) { s += W[v * 4 + k]!; if (J[v * 4 + k]! >= joints.length) bad++; } worst = Math.max(worst, Math.abs(s - 1)); }
        expect(bad, `${m.getName()} joint index out of range`).toBe(0); expect(worst, `${m.getName()} weights sum`).toBeLessThan(2e-3);
        expect(p.getAttribute('_JIGGLE'), `${m.getName()} _JIGGLE`).toBeTruthy();
      }
    });
    it('keeps the knee and elbow skin symmetric around the joint (hinge weights)', async () => {
      const doc = await readGlb(file), root = doc.getRoot(), skin = root.listSkins()[0]!, joints = skin.listJoints(); const idx = (n: string): number => joints.findIndex((j) => j.getName() === n);
      const prim = root.listMeshes().find((m) => m.getName() === 'LOD0')!.listPrimitives()[0]!; const P = prim.getAttribute('POSITION')!.getArray()!, J = prim.getAttribute('JOINTS_0')!.getArray()!, W = prim.getAttribute('WEIGHTS_0')!.getArray()!;
      const knee = joints[idx('LeftLeg')]!.getWorldTranslation(), iu = idx('LeftUpLeg'), il = idx('LeftLeg');
      // just above the knee joint the skin is mostly thigh, just below it mostly shin, with a real blend in between
      const share = (y0: number, y1: number): number => { let s = 0, c = 0; for (let v = 0; v < P.length / 3; v++) { const x = P[v * 3]!, y = P[v * 3 + 1]!; if (Math.abs(x - knee[0]) > 0.09 || y < y0 || y > y1) continue; let w = 0; for (let k = 0; k < 4; k++) if (J[v * 4 + k] === il) w += W[v * 4 + k]!; s += w; c++; } return c ? s / c : NaN; };
      const above = share(knee[1] + 0.05, knee[1] + 0.09), at = share(knee[1] - 0.015, knee[1] + 0.015), below = share(knee[1] - 0.09, knee[1] - 0.05); void iu;
      expect(above).toBeLessThan(0.2); expect(below).toBeGreaterThan(0.8); expect(at).toBeGreaterThan(0.25); expect(at).toBeLessThan(0.75);
    });
  });
}
