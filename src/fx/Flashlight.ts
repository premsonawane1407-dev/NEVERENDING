import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, FrontSide, Group, Mesh, Points, ShaderMaterial, Quaternion, SpotLight, Vector3, type Camera } from 'three';
import { mulberry32 } from '../core/Rng';
import { labUniforms } from '../world/materials';

/**
 * Flashlight: one SpotLight (the only real dynamic light besides two lamp lights), a fake-volumetric shaft that gets
 * stronger with fog density, and world-fixed dust motes recycled in a box around the camera (<= 500, only visible
 * inside the beam). No raymarching.
 */
export class Flashlight {
  readonly group = new Group();     // add to the camera
  readonly motes: Points;           // add to the scene (world-space)
  readonly light: SpotLight;
  on = true;
  /**
   * The torch's strength and how far it reaches, set by the environment (Lab.applyPreset: `power`, candela) and by the NEW GAME reveal (`gain` 0..1 scales the strength for the flicker and the warm-up,
   * `range` m is the light's cut-off distance, short at first so the near road is lit before the rest). The light follows them every frame, so the real light, the shadow map and the volumetric
   * haze (which reads the same light) always agree. gain = 1 and range = 70 are the ordinary torch.
   */
  power = 150; gain = 1; range = 70;
  /** True while the atmosphere's ray-march draws the beam and the lit dust: the legacy fake cone and motes then stay hidden. */
  private volumetric = false;
  private readonly cone: Mesh;
  private readonly coneMat: ShaderMaterial;
  private readonly moteMat: ShaderMaterial;
  readonly angle = 0.36;
  readonly moteCount = 450;
  private readonly forward = new Vector3();
  private readonly wo = new Vector3(); private readonly wd = new Vector3(); private readonly wq = new Quaternion();
  private reach = 26;

  constructor() {
    // penumbra 0.55: a bright hotspot over the inner ~18 degrees fading softly to the edge of the ~41 degree cone, the 'balanced' beam of an ordinary LED torch
    // (hotspot + spill: goinggear.com beam patterns; ART_DIRECTION 'narrow cone, hotspot'). 1.0 had no hotspot at all, only a fade from the middle.
    this.light = new SpotLight(new Color(1.0, 0.95, 0.86), 150, 70, this.angle, 0.55, 1.2);
    this.group.position.set(0.13, -0.12, -0.2);   // overwritten every frame by the view-model (beam follows the torch)
    this.light.position.set(0, 0, 0);             // three.js lights default to (0, 1, 0): without this the real light and the volumetric beam start 1 m above the torch
    this.light.target.position.set(0.0, 0.0, -10);
    this.group.add(this.light, this.light.target);

    // The shaft is a cone of fake haze. It is evaluated in the CONE'S OWN SPACE (apex at the torch, axis -Z): every pixel integrates the haze
    // density along its view ray through the cone, so it looks right wherever the torch is held or aimed. (An earlier version measured the angle
    // from the camera axis, which only worked while the light sat on the camera; with a hand-held torch the cone's far rim showed up as a hard
    // dome.) The density is zero on the cone's edge, zero at its far end and zero where the beam meets a wall or the ground.
    const L = 26, R = L * Math.tan(this.angle);
    const g = new CylinderGeometry(R, 0.02, L, 40, 1, true); g.rotateX(-Math.PI / 2); g.translate(0, 0, -L / 2);
    this.coneMat = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, side: FrontSide, toneMapped: false,
      uniforms: { uHalf: { value: this.angle }, uL: { value: L }, uReach: { value: L }, uStrength: { value: 1 }, uColor: { value: new Color(1.0, 0.90, 0.72) }, uCam: { value: new Vector3() } },
      vertexShader: `varying vec3 vObj; void main(){ vObj = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 vObj; uniform float uHalf, uL, uReach, uStrength; uniform vec3 uColor, uCam;
        void main(){
          vec3 o = uCam; vec3 d = normalize(vObj - uCam);
          float c2 = cos(uHalf); c2 *= c2; float tanH = tan(uHalf);
          // ray vs the infinite double cone: f(t) = A t^2 + 2 B t + C >= 0 inside; keep only the forward nappe (p.z < 0)
          float A = d.z*d.z - c2, B = o.z*d.z - c2*dot(o, d), C = o.z*o.z - c2*dot(o, o);
          float disc = B*B - A*C; if (disc <= 0.0 || abs(A) < 1e-6) discard;
          float sq = sqrt(disc); float r0 = (-B - sq)/A, r1 = (-B + sq)/A; float lo = min(r0, r1), hi = max(r0, r1);
          float tIn, tOut;
          if (A < 0.0) { float mid = 0.5*(lo + hi); if (o.z + mid*d.z > 0.0) discard; tIn = lo; tOut = hi; }          // ray leaves the cone's solid angle: finite chord
          else if (d.z < 0.0) { tIn = hi; tOut = 1e4; }                                                                 // ray points down the beam: from the entry point on
          else { discard; }
          float end = min(uL, uReach);
          float tEnd = d.z < -1e-4 ? (-end - o.z)/d.z : tOut;
          tIn = max(tIn, 0.0); tOut = min(tOut, tEnd); if (tOut <= tIn) discard;
          float sum = 0.0; const int N = 7; float dt = (tOut - tIn)/float(N);
          for (int i = 0; i < N; i++) {
            vec3 p = o + (tIn + (float(i) + 0.5)*dt) * d; float s = -p.z; if (s <= 0.0) continue;
            float q = length(p.xy)/(s*tanH);                                   // 0 on the axis, 1 on the cone's edge
            float radial = pow(1.0 - smoothstep(0.0, 1.0, q), 1.6);
            float fall = 1.0/(1.0 + pow(s/13.0, 2.0));
            float fade = (1.0 - smoothstep(0.45*end, end, s)) * smoothstep(0.25, 2.2, s);
            sum += radial * fall * fade;
          }
          float a = sum * dt * uStrength * 0.0062;
          gl_FragColor = vec4(uColor, a);
        }`,
    });
    this.cone = new Mesh(g, this.coneMat); this.cone.frustumCulled = false; this.cone.renderOrder = 20; this.group.add(this.cone);

    const rnd = mulberry32(777); const pos = new Float32Array(this.moteCount * 3); const ph = new Float32Array(this.moteCount * 3);
    for (let i = 0; i < this.moteCount; i++) { pos[i * 3] = rnd() * 28; pos[i * 3 + 1] = rnd() * 7; pos[i * 3 + 2] = rnd() * 28; ph[i * 3] = rnd() * 6.28; ph[i * 3 + 1] = rnd() * 6.28; ph[i * 3 + 2] = 0.2 + rnd() * 0.8; }
    const pg = new BufferGeometry(); pg.setAttribute('position', new BufferAttribute(pos, 3)); pg.setAttribute('phase', new BufferAttribute(ph, 3));
    this.moteMat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      uniforms: { uTime: labUniforms.uTime, uAxis: { value: new Vector3(0, 0, -1) }, uOrigin: { value: new Vector3() }, uHalf: { value: this.angle }, uOn: { value: 1 }, uScale: { value: 900 } },
      vertexShader: `
        attribute vec3 phase; uniform float uTime, uScale; uniform vec3 uAxis, uOrigin; uniform float uHalf, uOn; varying float vA;
        void main(){
          vec3 p = position + vec3(sin(uTime*0.21*phase.z + phase.x), sin(uTime*0.17*phase.z + phase.y)*0.6, cos(uTime*0.19*phase.z + phase.x))*0.6;
          vec3 box = vec3(28.0, 7.0, 28.0);
          p = uOrigin + (mod(p - uOrigin + box*0.5, box) - box*0.5); p.y = 0.2 + mod(p.y, 6.0);
          vec3 to = p - uOrigin; float dist = length(to);
          float ang = acos(clamp(dot(to/dist, uAxis), -1.0, 1.0));
          float inCone = 1.0 - smoothstep(uHalf*0.55, uHalf*1.05, ang);
          vA = uOn * inCone * smoothstep(0.6, 3.0, dist) * (1.0 - smoothstep(10.0, 22.0, dist));
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(uScale * (0.012 + 0.006*phase.z) / max(-mv.z, 0.5), 1.0, 5.0);
        }`,
      fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c)*2.0; float a = smoothstep(1.0, 0.0, r) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vec3(1.0,0.92,0.78) * 2.2 * a, a); }`,
    });
    this.motes = new Points(pg, this.moteMat); this.motes.frustumCulled = false; this.motes.renderOrder = 21;
  }

  setOn(v: boolean): void { this.on = v; this.light.visible = v; this.syncLegacy(); }
  /** Switch between the legacy fake shaft + 450 cone-only motes (atmosphere quality `off`) and the volumetric pipeline. */
  setVolumetric(v: boolean): void { if (v === this.volumetric) return; this.volumetric = v; this.syncLegacy(); }
  private syncLegacy(): void { const show = this.on && !this.volumetric; this.cone.visible = show; this.motes.visible = !this.volumetric; (this.moteMat.uniforms['uOn'] as { value: number }).value = show ? 1 : 0; }

  /**
   * `collision` (optional) lets the haze stop where the beam meets a wall, tree or pole; the ground always stops it.
   * Call after the torch's pose for this frame has been set.
   */
  update(camera: Camera, fogDensity: number, collision?: { raycast(ox: number, oz: number, dx: number, dz: number, maxT: number): number }): void {
    this.light.intensity = this.power * this.gain; this.light.distance = this.range;
    camera.getWorldDirection(this.forward);
    (this.moteMat.uniforms['uAxis'] as { value: Vector3 }).value.copy(this.forward);
    (this.moteMat.uniforms['uOrigin'] as { value: Vector3 }).value.copy(camera.position);
    // the shaft fades out when looking steeply down (it would otherwise show a flat disc where the cone meets the ground)
    const down = 1 - Math.min(1, Math.max(0, (-this.forward.y - 0.35) / 0.4));
    (this.coneMat.uniforms['uStrength'] as { value: number }).value = (2.0 + fogDensity * 120.0) * down;
    // the camera in the cone's own space, and how far the beam reaches
    camera.updateWorldMatrix(true, false); this.group.updateWorldMatrix(true, false);
    this.group.worldToLocal(this.wo.setFromMatrixPosition(camera.matrixWorld));
    (this.coneMat.uniforms['uCam'] as { value: Vector3 }).value.copy(this.wo);
    this.group.getWorldPosition(this.wo); this.group.getWorldQuaternion(this.wq); this.wd.set(0, 0, -1).applyQuaternion(this.wq);
    let target = 26; const h = Math.hypot(this.wd.x, this.wd.z);
    if (this.wd.y < -0.02) target = Math.min(target, Math.max(0.3, this.wo.y) / -this.wd.y + 0.6);                       // ground
    if (collision && h > 0.05) {
      const th = collision.raycast(this.wo.x, this.wo.z, this.wd.x / h, this.wd.z / h, target * h);                  // horizontal distance
      if (th < target * h) { const s = th / h, y = this.wo.y + this.wd.y * s; if (y > 0 && y < 6) target = Math.min(target, s + 0.4); }   // only walls below ~6 m stop it
    }
    this.reach += (target - this.reach) * (target < this.reach ? 0.35 : 0.12);                                           // quick to shorten, slow to lengthen: no pops
    (this.coneMat.uniforms['uReach'] as { value: number }).value = this.reach;
  }
}
