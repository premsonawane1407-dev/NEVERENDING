/**
 * Falling rain as the eye and a camera see it (stage 6, Weather.ts sets how hard). Each drop is a short streak: a drop falls at its terminal
 * speed, 6 to 9 m/s for drops of 2 to 4 mm (Gunn & Kinzer, 1949), and in a 1/30 s look it moves about a quarter of a metre, which is the
 * streak the eye takes in (Garg & Nayar, "Photorealistic rendering of rain streaks", SIGGRAPH 2006: rain is seen as streaks, and only near
 * the viewer). Streaks are only visible where light falls on them, lit by exactly the lights the fog and the dust are lit by (the torch,
 * the street and porch lamps): rain shows in a lamp's cone and in the torch beam and is all but invisible in the dark between, as at night
 * in Red Dead Redemption 2, The Last of Us Part II and Alan Wake 2. The wind slants them a little. World-fixed in a box around the camera,
 * so they do not swim with it; none drawn while the camera is indoors (`cover`, 0..1).
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, LineSegments, ShaderMaterial, Vector3, type Camera } from 'three';
import { mulberry32 } from '../core/Rng';
import { labUniforms } from '../world/materials';
import type { AtmosphereSystem } from './AtmosphereSystem';
import { ATMO_FIELD, ATMO_LIGHTS_GLSL } from './glsl';
import { atmoUniforms } from './uniforms';

const VERT = /* glsl */ `
precision highp float;
in vec4 drop; in float tip;
uniform vec3 uCam, uWind; uniform float uTime, uFogDensity, uQuality, uCover;
${ATMO_FIELD}
${ATMO_LIGHTS_GLSL}
out vec3 vCol;
void main(){
  vec3 box = vec3(26.0, 12.0, 26.0);
  float speed = 6.0 + 3.0 * drop.w;                                            // terminal speed of a 2 to 4 mm drop (m/s)
  vec3 vel = vec3(uWind.x, -speed, uWind.z);
  vec3 p = drop.xyz * box + vel * uTime;
  p = uCam + (mod(p - uCam + box * 0.5, box) - box * 0.5); p.y += 2.0;
  p -= vel * (tip * 0.034);                                                    // the streak's top: where it was 1/30 s ago
  vec3 to = p - uCam; float dist = length(to); vec3 v = to / max(dist, 1e-3);
  vec3 L = atmoSun(p, v, true) * 0.04;                                         // (the night sky barely lights a drop)
  for (int j = 0; j < ATMO_LIGHTS; j++) L += atmoSlot(j, p, v, uFogDensity, true) * uLS[j].w;
  float fog = exp(-pow(dist * uFogDensity * 1.4, 2.0)), near = smoothstep(0.25, 1.2, dist), far = 1.0 - smoothstep(9.0, 13.0, dist);
  vCol = min(L * 12.0 * fog * near * far, vec3(1.6)) * (1.0 - uCover) * (tip > 0.5 ? 0.35 : 1.0);   // (its older end fainter)
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */ `
precision highp float;
in vec3 vCol; out vec4 outColor;
void main(){ if (dot(vCol, vec3(0.33)) < 0.002) discard; outColor = vec4(vCol, 1.0); }`;

export class RainStreaks {
  readonly lines: LineSegments;
  private readonly mat: ShaderMaterial;
  /** drops in the box at the heaviest rain (a 26 x 12 x 26 m box, about 1 streak per 1.4 cubic metres seen: dense, not a curtain) */
  readonly max = 5600;
  constructor() {
    const rnd = mulberry32(4711), drop = new Float32Array(this.max * 8), tip = new Float32Array(this.max * 2), pos = new Float32Array(this.max * 6);
    for (let i = 0; i < this.max; i++) { const x = rnd(), y = rnd(), z = rnd(), s = rnd(); for (let k = 0; k < 2; k++) { drop.set([x, y, z, s], i * 8 + k * 4); tip[i * 2 + k] = k; } }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('drop', new BufferAttribute(drop, 4)); g.setAttribute('tip', new BufferAttribute(tip, 1));
    this.mat = new ShaderMaterial({
      glslVersion: '300 es', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      uniforms: { ...atmoUniforms, uFogDensity: labUniforms.uFogDensity, uTime: labUniforms.uTime, uCam: { value: new Vector3() }, uWind: { value: new Vector3(0.9, 0, 0.35) }, uQuality: { value: 1 }, uCover: { value: 0 }, uSpotShadow: { value: null }, uSunShadow: { value: null } },
    });
    this.lines = new LineSegments(g, this.mat); this.lines.frustumCulled = false; this.lines.renderOrder = 22; this.lines.name = 'rain';
  }
  /** `rain` 0..1 how hard, `cover` 0..1 how far indoors the camera is. */
  update(camera: Camera, sys: AtmosphereSystem, rain: number, cover: number): void {
    const n = Math.round(this.max * Math.min(1, rain) ** 1.3); this.lines.visible = n > 0 && cover < 0.99; this.lines.geometry.setDrawRange(0, n * 2);
    const u = this.mat.uniforms as Record<string, { value: unknown }>;
    camera.getWorldPosition(u['uCam']!.value as Vector3); u['uCover']!.value = cover; u['uSpotShadow']!.value = sys.spotShadowTex; u['uSunShadow']!.value = sys.sunShadowTex;
  }
}
