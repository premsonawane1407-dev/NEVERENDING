import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3, type Camera } from 'three';
import { mulberry32 } from '../core/Rng';
import { labUniforms } from '../world/materials';
import type { AtmosphereSystem } from './AtmosphereSystem';
import { ATMO_FIELD, ATMO_LIGHTS_GLSL } from './glsl';
import { atmoUniforms } from './uniforms';

const VERT_SRC = /* glsl */ `
precision highp float;
in vec3 phase;
uniform vec3 uCam; uniform float uTime, uFocalPx, uCount, uFogDensity, uDustAmount, uQuality;
${ATMO_FIELD}
${ATMO_LIGHTS_GLSL}
out vec3 vCol; out float vSoft;
void main(){
  vec3 box = vec3(34.0, 7.0, 34.0);
  vec3 sw = vec3(sin(uTime*0.21*phase.z + phase.x), sin(uTime*0.17*phase.z + phase.y)*0.6, cos(uTime*0.19*phase.z + phase.x)) * 0.7;
  vec3 p = position * box + sw + uAtmoDrift * 6.0 + vec3(0.0, -uTime * 0.025 * phase.z, 0.0);
  p = uCam + (mod(p - uCam + box * 0.5, box) - box * 0.5);
  p.y += 0.6;
  vec3 to = p - uCam; float dist = length(to); vec3 v = to / max(dist, 1e-3);
  vec3 L = atmoSun(p, v, true) * 0.35;
  for (int j = 0; j < ATMO_LIGHTS; j++) L += atmoSlot(j, p, v, uFogDensity, true) * uLS[j].w;
  float gate = step(atmoHash(vec3(phase.xy * 91.7, position.x * 53.1)), uDustAmount * 1.35);      // only as many motes as this zone has dust
  float glint = 0.55 + 0.9 * pow(0.5 + 0.5 * sin(uTime * (2.0 + phase.z * 7.0) + phase.x * 13.0), 3.0);
  float fog = exp(-pow(dist * uFogDensity, 2.0));
  float near = smoothstep(0.35, 1.4, dist);
  float bokeh = 1.0 + 3.2 * smoothstep(2.6, 0.5, dist);
  vCol = min(L * 55.0 * glint * fog * near / (bokeh * bokeh), vec3(14.0)) * gate;
  vSoft = bokeh;
  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  float size = 0.011 + 0.010 * phase.z;
  gl_PointSize = clamp(uFocalPx * size * bokeh / max(-mv.z, 0.35), 1.0, 7.0);
}`;
const FRAG_SRC = /* glsl */ `
precision highp float;
in vec3 vCol; in float vSoft; out vec4 outColor;
void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0; float a = smoothstep(1.0, vSoft > 1.5 ? 0.3 : 0.0, r); if (dot(vCol, vec3(0.33)) * a < 0.004) discard; outColor = vec4(vCol, a); }`;

/**
 * GPU dust motes. They are world-fixed in a box around the camera, drift slowly, and are lit by EXACTLY the light list the ray-march uses
 * (flashlight with its shadow map, nearest street / porch lights, key light) -> a mote is only visible where a light reaches it. Extremely close motes
 * go soft and dim like out-of-focus dust on a real lens. How many exist follows the zone's `dust`.
 */
export class DustMotes {
  readonly points: Points;
  private readonly mat: ShaderMaterial;
  private readonly max = 640;
  constructor() {
    const rnd = mulberry32(777); const pos = new Float32Array(this.max * 3); const ph = new Float32Array(this.max * 3);
    for (let i = 0; i < this.max; i++) { pos[i * 3] = rnd(); pos[i * 3 + 1] = rnd(); pos[i * 3 + 2] = rnd(); ph[i * 3] = rnd() * 6.28; ph[i * 3 + 1] = rnd() * 6.28; ph[i * 3 + 2] = 0.2 + rnd() * 0.8; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('phase', new BufferAttribute(ph, 3));
    this.mat = new ShaderMaterial({
      glslVersion: '300 es', vertexShader: VERT_SRC, fragmentShader: FRAG_SRC, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      uniforms: { ...atmoUniforms, uFogDensity: labUniforms.uFogDensity, uTime: labUniforms.uTime, uCam: { value: new Vector3() }, uFocalPx: { value: 900 }, uCount: { value: 0 }, uQuality: { value: 1 }, uSpotShadow: { value: null }, uSunShadow: { value: null } },
    });
    this.points = new Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 21;
  }
  update(camera: Camera & { fov: number }, sys: AtmosphereSystem): void {
    const n = sys.profile.dust; this.points.visible = n > 0; this.points.geometry.setDrawRange(0, n);
    const u = this.mat.uniforms as Record<string, { value: unknown }>;
    camera.getWorldPosition(u['uCam']!.value as Vector3); u['uFocalPx']!.value = sys.viewHeightPx / (2 * Math.tan((camera.fov * Math.PI) / 360));
    u['uCount']!.value = n; u['uSpotShadow']!.value = sys.spotShadowTex; u['uSunShadow']!.value = sys.sunShadowTex;
  }
}
