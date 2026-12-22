/**
 * Secondary soft-tissue motion: bust, upper arms and thighs lag behind the bone they sit on and settle back, and sag a little toward the ground when
 * she bends over. No soft-body simulation: six damped springs (one 3D offset per region) driven by the acceleration of the region's driver bone,
 * applied to the vertices by the vertex shader through a per-vertex (region id, strength) attribute written by tools/characters/rig.mjs.
 *
 * The offset is added in bind space before skinning, so it is expressed in the driver bone's own axes and turns with the bone. Dress and skin share the
 * same weights, so the cloth over the bust moves with the flesh under it. It costs six vec3 uniforms and one multiply-add per vertex.
 */
import { Quaternion, Vector3, type Bone, type Material, type Object3D, type SkinnedMesh } from 'three';

export interface JiggleRegion { id: number; name: string; bone: string; centre: [number, number, number] }

interface Params {
  /** natural frequency, Hz */ freq: number; /** damping ratio (1 = no overshoot) */ zeta: number;
  /** metres of steady offset per m/s^2 of acceleration, before the spring: displacement = gain * a / omega^2 ... (see below) */ gain: number;
  /** soft limit of the offset, metres */ max: number; /** metres the region hangs toward the ground per unit of gravity change in the bone's frame */ sag: number;
  /** per-axis response in the driver bone's frame (x sideways, y up, z forward) */ axis: [number, number, number];
}
const PARAMS: Record<string, Params> = {
  bust: { freq: 4.4, zeta: 0.2, gain: 0.55, max: 0.014, sag: 0.008, axis: [0.7, 1.0, 0.8] },
  arm: { freq: 3.0, zeta: 0.3, gain: 0.30, max: 0.008, sag: 0.004, axis: [1, 1, 1] },
  thigh: { freq: 2.6, zeta: 0.3, gain: 0.14, max: 0.010, sag: 0.005, axis: [1, 1, 1] },
};
const kind = (name: string): Params => PARAMS[name.startsWith('bust') ? 'bust' : name.startsWith('arm') ? 'arm' : 'thigh']!;

const _p = new Vector3(), _a = new Vector3(), _g = new Vector3(), _q = new Quaternion(), _qi = new Quaternion();

interface State { reg: JiggleRegion; par: Params; bone: Bone; local: Vector3; x: Vector3; v: Vector3; pPrev: Vector3; vPrev: Vector3; aSm: Vector3; g0: Vector3; init: boolean }

export class SoftBody {
  /** Shader uniform: one displacement (bone frame, metres) per region id, 8 slots. */
  readonly uniform = { value: Array.from({ length: 8 }, () => new Vector3()) };
  /** 0 = off, 1 = as tuned; 1.6 is the exaggerated mode for the unnatural, horror deformation of Evelyn's later stages. */
  amount = 1;
  private readonly st: State[] = [];

  /** Build while the skeleton is still in its bind pose. */
  constructor(root: Object3D, rig: { bones: Map<string, Bone> }, regions: JiggleRegion[]) {
    root.updateWorldMatrix(true, true); const inv = root.matrixWorld.clone().invert();
    for (const reg of regions) {
      const bone = rig.bones.get(reg.bone); if (!bone) continue;
      // the rig is built with world-aligned bones in the bind pose, so a point's offset in the bone's frame is just (centre - the bone's bind position), both in the character's frame
      const world = new Vector3(); bone.getWorldPosition(world).applyMatrix4(inv);
      this.st.push({ reg, par: kind(reg.name), bone, local: new Vector3(reg.centre[0], reg.centre[1], reg.centre[2]).sub(world), x: new Vector3(), v: new Vector3(), pPrev: new Vector3(), vPrev: new Vector3(), aSm: new Vector3(), g0: new Vector3(), init: false });
    }
  }

  /** Read the regions the rig tool stored on the skeleton's root bone. */
  static regionsOf(root: Object3D): JiggleRegion[] {
    let found: JiggleRegion[] = []; root.traverse((o) => { const j = (o as Bone).isBone ? (o.userData as { jiggle?: JiggleRegion[] }).jiggle : undefined; if (j) found = j; }); return found;
  }

  reset(): void { for (const s of this.st) { s.init = false; s.x.set(0, 0, 0); s.v.set(0, 0, 0); } for (const u of this.uniform.value) u.set(0, 0, 0); }

  /** Advance by dt seconds; call after the skeleton's pose for this frame is final (world matrices current). */
  update(dt: number): void {
    dt = Math.min(Math.max(dt, 1e-4), 0.05);
    for (const s of this.st) {
      s.bone.updateWorldMatrix(true, false); s.bone.getWorldQuaternion(_q); _qi.copy(_q).invert(); _p.copy(s.local).applyMatrix4(s.bone.matrixWorld);
      _g.set(0, -1, 0).applyQuaternion(_qi);   // where gravity points in the bone's own frame
      if (!s.init) { s.init = true; s.pPrev.copy(_p); s.vPrev.set(0, 0, 0); s.aSm.set(0, 0, 0); s.g0.copy(_g); continue; }
      const v = _a.copy(_p).sub(s.pPrev).divideScalar(dt); if (v.lengthSq() > 144) { s.init = false; continue; }   // teleport: start over
      const acc = v.clone().sub(s.vPrev).divideScalar(dt); acc.clampLength(0, 70); s.aSm.lerp(acc, 1 - Math.exp(-dt * 40)); s.pPrev.copy(_p); s.vPrev.copy(v);
      const aLocal = s.aSm.clone().applyQuaternion(_qi), p = s.par, w = 2 * Math.PI * p.freq, w2 = w * w, zc = 2 * p.zeta * w;
      // gravity change in the bone's frame pulls the flesh toward the ground (leaning forward: the bust hangs forward)
      const sagX = (_g.x - s.g0.x) * p.sag, sagY = (_g.y - s.g0.y) * p.sag, sagZ = (_g.z - s.g0.z) * p.sag;
      const steps = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        s.v.x += (-w2 * (s.x.x - sagX) - zc * s.v.x - p.gain * aLocal.x * p.axis[0]) * h; s.v.y += (-w2 * (s.x.y - sagY) - zc * s.v.y - p.gain * aLocal.y * p.axis[1]) * h; s.v.z += (-w2 * (s.x.z - sagZ) - zc * s.v.z - p.gain * aLocal.z * p.axis[2]) * h;
        s.x.addScaledVector(s.v, h);
      }
      const m = s.x.length(), lim = p.max * this.amount; if (m > lim * 0.7) { const k = (lim * 0.7 + (lim * 0.3) * Math.tanh((m - lim * 0.7) / (lim * 0.3))) / m; s.x.multiplyScalar(k); s.v.multiplyScalar(k); }
    }
    for (const u of this.uniform.value) u.set(0, 0, 0);
    for (const s of this.st) this.uniform.value[s.reg.id]!.copy(s.x).multiplyScalar(this.amount);
  }

  /**
   * Teach a (shared) material to apply the offsets. Chains onto any existing onBeforeCompile (the street's fog patch), and keys the program so meshes with and
   * without the attribute never share one.
   */
  attach(material: Material, meshes: SkinnedMesh[]): void {
    for (const m of meshes) { const g = m.geometry, a = g.getAttribute('_jiggle'); if (a && !g.getAttribute('aJig')) g.setAttribute('aJig', a); }
    const prev = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material), u = this.uniform;
    material.onBeforeCompile = (shader, renderer) => {
      prev.call(material, shader, renderer); shader.uniforms['uJig'] = u;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aJig;\nuniform vec3 uJig[8];').replace('#include <skinning_vertex>', 'transformed += uJig[int(aJig.x + 0.5)] * aJig.y;\n#include <skinning_vertex>');
    };
    material.customProgramCacheKey = () => key() + '-jig'; material.needsUpdate = true;
  }
}
