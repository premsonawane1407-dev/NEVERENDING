/**
 * Secondary soft-tissue motion: bust, upper arms and thighs lag behind the bone they sit on and settle back, and sag a little toward the ground when
 * she bends over. No soft-body simulation: six damped springs (one 3D offset per region) driven by the acceleration of the region's driver bone,
 * applied to the vertices by the vertex shader through a per-vertex (region id, strength) attribute written by tools/characters/rig.mjs.
 *
 * The offset is added in bind space before skinning, so it is expressed in the driver bone's own axes and turns with the bone. Dress and skin share the
 * same weights, so the cloth over the bust moves with the flesh under it. It costs six vec3 uniforms and one multiply-add per vertex.
 *
 * The SKIRT is a seventh region (id 6, driven by the pelvis; the rig tool gives the dress vertices between the waist and the hem a strength that grows toward the hem). A spring lags the hem
 * behind the pelvis like the other regions do, and a second, procedural term (a few uniforms, evaluated per vertex from its angle around the pelvis) adds what a single offset cannot: the hem
 * flares out and lifts with speed, ripples as it runs, and swirls against the pelvis's turning (the pelvis yaws a few degrees with every step, and much more when she turns). All of it is
 * outward / tangential, never inward, so the hem does not cut into the legs.
 */
import { Quaternion, Vector3, Vector4, type Bone, type Material, type Object3D, type SkinnedMesh } from 'three';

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
  skirt: { freq: 2.3, zeta: 0.22, gain: 0.9, max: 0.03, sag: 0, axis: [1, 0.55, 1] },
};
const kind = (name: string): Params => PARAMS[name === 'skirt' ? 'skirt' : name.startsWith('bust') ? 'bust' : name.startsWith('arm') ? 'arm' : 'thigh']!;

const _p = new Vector3(), _a = new Vector3(), _g = new Vector3(), _q = new Quaternion(), _qi = new Quaternion();

interface State { reg: JiggleRegion; par: Params; bone: Bone; local: Vector3; x: Vector3; v: Vector3; pPrev: Vector3; vPrev: Vector3; aSm: Vector3; g0: Vector3; init: boolean }

/** Added to the vertex shader before skinning (bind space): the spring offset of every region, then the skirt's own terms for region 6. */
const SKIRT_GLSL = `transformed += uJig[int(aJig.x + 0.5)] * aJig.y;
if (aJig.x > 5.5 && aJig.x < 6.5) {
  vec2 rel = transformed.xz - uSkC.xz; float rl = max(length(rel), 1e-3); vec2 dir = rel / rl; float r2 = aJig.y * aJig.y;
  float ang = atan(rel.x, rel.y); float wob = 0.6 * sin(ang * 5.0 + uSkC.y) + 0.4 * sin(ang * 3.0 - uSkC.y * 1.3);
  transformed.xz += dir * (uSk.x + uSk.z * wob) * r2 + vec2(dir.y, -dir.x) * (uSk.w * aJig.y);
  transformed.y += (uSk.y + uSk.z * 0.8 * wob) * r2;
}
`;

export class SoftBody {
  /** Shader uniform: one displacement (bone frame, metres) per region id, 8 slots. */
  readonly uniform = { value: Array.from({ length: 8 }, () => new Vector3()) };
  /** 0 = off, 1 = as tuned; 1.6 is the exaggerated mode for the unnatural, horror deformation of Evelyn's later stages. */
  amount = 1;
  /** The skirt's procedural terms (xyz: flare, lift, ripple amplitude; w: swirl, metres at the hem) and its centre (xz) and ripple phase (y) in bind space. Zero when the character has no skirt region. */
  readonly skirt = { sk: { value: new Vector4(0, 0, 0, 0) }, c: { value: new Vector4(0, 0, 0, 0) } };   // (Vector4 starts at w = 1: that would swirl the hem a whole metre until the first update)
  private skirtT = 0; private yawPrev = NaN; private yawRate = 0; private readonly sw = { flare: 0, lift: 0, ripple: 0, swirl: 0 };
  /** the skirt terms of the last update, for tests (metres at the hem) */
  get skirtTerms(): Readonly<{ flare: number; lift: number; ripple: number; swirl: number }> { return this.sw; }
  private readonly st: State[] = [];

  /** Build while the skeleton is still in its bind pose. */
  constructor(root: Object3D, rig: { bones: Map<string, Bone> }, regions: JiggleRegion[]) {
    root.updateWorldMatrix(true, true); const inv = root.matrixWorld.clone().invert();
    for (const reg of regions) {
      const bone = rig.bones.get(reg.bone); if (!bone) continue;
      // the rig is built with world-aligned bones in the bind pose, so a point's offset in the bone's frame is just (centre - the bone's bind position), both in the character's frame
      const world = new Vector3(); bone.getWorldPosition(world).applyMatrix4(inv);
      if (reg.name === 'skirt') this.skirt.c.value.set(reg.centre[0], 0, reg.centre[2], 0);
      this.st.push({ reg, par: kind(reg.name), bone, local: new Vector3(reg.centre[0], reg.centre[1], reg.centre[2]).sub(world), x: new Vector3(), v: new Vector3(), pPrev: new Vector3(), vPrev: new Vector3(), aSm: new Vector3(), g0: new Vector3(), init: false });
    }
  }

  /** Read the regions the rig tool stored on the skeleton's root bone. */
  static regionsOf(root: Object3D): JiggleRegion[] {
    let found: JiggleRegion[] = []; root.traverse((o) => { const j = (o as Bone).isBone ? (o.userData as { jiggle?: JiggleRegion[] }).jiggle : undefined; if (j) found = j; }); return found;
  }

  reset(): void { for (const s of this.st) { s.init = false; s.x.set(0, 0, 0); s.v.set(0, 0, 0); } for (const u of this.uniform.value) u.set(0, 0, 0); this.yawPrev = NaN; this.yawRate = 0; this.skirt.sk.value.set(0, 0, 0, 0); this.sw.flare = this.sw.lift = this.sw.ripple = this.sw.swirl = 0; }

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
    const sk = this.st.find((s) => s.reg.name === 'skirt'); if (sk) this.updateSkirt(sk, dt);
  }

  /** The skirt's procedural terms from how the pelvis moves: its horizontal speed (flare, lift and ripple grow from a brisk walk to a run) and its turning (swirl). */
  private updateSkirt(s: State, dt: number): void {
    const q = s.bone.getWorldQuaternion(_q), fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), yaw = Math.atan2(fx, fz);   // the pelvis's heading
    if (Number.isNaN(this.yawPrev)) this.yawPrev = yaw; let d = yaw - this.yawPrev; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; this.yawPrev = yaw;
    this.yawRate += (Math.max(-12, Math.min(12, d / dt)) - this.yawRate) * (1 - Math.exp(-dt * 25));
    const sp = Math.hypot(s.vPrev.x, s.vPrev.z), walk = Math.min(1, sp / 1.4), run = Math.min(1, Math.max(0, (sp - 1.2) / 2.6)), a = this.amount;
    this.sw.flare = (0.004 + 0.008 * walk + 0.026 * run) * a; this.sw.lift = (0.002 * walk + 0.024 * run) * a; this.sw.ripple = (0.0015 + 0.003 * walk + 0.010 * run) * a; this.sw.swirl = Math.max(-0.035, Math.min(0.035, -this.yawRate * 0.012)) * a;
    this.skirtT += dt * (5 + 4 * walk + 9 * run);
    this.skirt.sk.value.set(this.sw.flare, this.sw.lift, this.sw.ripple, this.sw.swirl); this.skirt.c.value.y = this.skirtT;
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
      shader.uniforms['uSk'] = this.skirt.sk; shader.uniforms['uSkC'] = this.skirt.c;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aJig;\nuniform vec3 uJig[8];\nuniform vec4 uSk;\nuniform vec4 uSkC;').replace('#include <skinning_vertex>', SKIRT_GLSL + '#include <skinning_vertex>');
    };
    material.customProgramCacheKey = () => key() + '-jig'; material.needsUpdate = true;
  }
}
