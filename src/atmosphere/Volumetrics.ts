import { HalfFloatType, LinearFilter, Mesh, RGBAFormat, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, Matrix4, type Camera, type DepthTexture, type Texture, type WebGLRenderer } from 'three';
import { VERT, fullscreenTriangle } from '../camera/LensPass';
import { labUniforms } from '../world/materials';
import type { AtmosphereSystem } from './AtmosphereSystem';
import { ATMO_FIELD, ATMO_LIGHTS_GLSL } from './glsl';
import { atmoUniforms } from './uniforms';

const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform vec3 uCamPos; uniform vec2 uNF;
uniform float uMaxDist; uniform int uSteps; uniform int uLightCount;
uniform float uFogDensity, uFogHeightFalloff, uGain, uDustDensity, uDustAmount;
${ATMO_FIELD}
#define ATMO_TORCH_AIR   // the soft, lens-faded torch haze (glsl.ts, atmoSlot); the dust motes keep the plain cone
${ATMO_LIGHTS_GLSL}
layout(location = 0) out vec4 outColor;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 vp = uInvProj * vec4(ndc, 1.0, 1.0); vec3 dvn = normalize(vp.xyz / vp.w);
  vec3 dir = normalize((uCamWorld * vec4(dvn, 0.0)).xyz);
  float zb = texture(tDepth, vUv).r;
  float viewZ = 1000.0, tHit = 1e5;
  if (zb < 0.99999) { float zn = zb * 2.0 - 1.0; viewZ = min(2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - zn * (uNF.y - uNF.x)), 1000.0); tHit = viewZ / max(-dvn.z, 1e-3); }
  float tMax = min(tHit, uMaxDist);
  // Only march where some light can reach: the hull of the active lights' spheres along this ray (the key light, when on, reaches everywhere).
  bool sunOn = (uSunCol.r + uSunCol.g + uSunCol.b) > 0.0;
  float h0 = sunOn ? 0.0 : 1e5, h1 = sunOn ? tMax : 0.0;
  if (!sunOn) {
    for (int j = 0; j < ATMO_LIGHTS; j++) {
      if (j >= uLightCount) break;
      if (uLC[j].a <= 0.001) continue;
      vec3 oc = uCamPos - uLP[j].xyz; float b = dot(oc, dir); float cc = dot(oc, oc) - uLP[j].w * uLP[j].w; float disc = b * b - cc;
      if (disc <= 0.0) continue;
      float s = sqrt(disc); float a0 = max(-b - s, 0.0), a1 = min(-b + s, tMax);
      if (a1 > a0) { h0 = min(h0, a0); h1 = max(h1, a1); }
    }
  }
  vec3 acc = vec3(0.0);
  if (h1 > h0) {
    float T = 1.0; float span = h1 - h0;
    float jit = ign(gl_FragCoord.xy); float fs = float(uSteps);
    for (int i = 0; i < 32; i++) {
      if (i >= uSteps) break;
      float u0 = (float(i) + jit) / fs;
      float t = h0 + span * u0 * sqrt(u0); float dt = span * 1.5 * sqrt(u0) / fs;     // denser near the start of the hull (near the camera / the light)
      vec3 p = uCamPos + dir * t;
      float mul = atmoDensityMul(p);
      float hf = exp(-max(p.y, 0.0) * uFogHeightFalloff);
      float sigFog = uFogDensity * mul * hf;
      float sigDust = uDustDensity * uDustAmount * (0.30 + 1.4 * gAtmoN * gAtmoN);
      float sig = sigFog + sigDust;
      vec3 Lin = sunOn ? atmoSun(p, dir, true) : vec3(0.0);
      for (int j = 0; j < ATMO_LIGHTS; j++) { if (j >= uLightCount) break; Lin += atmoSlot(j, p, dir, sig, true); }
      acc += T * Lin * ((sigFog * 0.95 + sigDust) * dt);
      T *= exp(-sig * dt);
      if (T < 0.02) break;
    }
  }
  outColor = vec4(acc * uGain, viewZ);
}`;

/**
 * The localised ray-march. Runs at a fraction of the scene resolution, between the world render and the first-person overlay, reading the scene's
 * depth texture; output: rgb = in-scattered light, a = linear view depth (for the lens pass' depth-aware upsample).
 */
export class VolumetricPass {
  private rt: WebGLRenderTarget | null = null;
  private readonly mat: ShaderMaterial;
  private readonly mesh: Mesh;
  readonly size = new Vector2(1, 1);
  private readonly invProj = new Matrix4();
  constructor() {
    this.mat = new ShaderMaterial({
      glslVersion: '300 es', vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        ...atmoUniforms,
        uFogDensity: labUniforms.uFogDensity, uFogHeightFalloff: labUniforms.uFogHeightFalloff,
        tDepth: { value: null as Texture | null }, uSpotShadow: { value: null as Texture | null }, uSunShadow: { value: null as Texture | null },
        uInvProj: { value: new Matrix4() }, uCamWorld: { value: new Matrix4() }, uCamPos: { value: new Vector3() }, uNF: { value: new Vector2(0.08, 700) },
        uMaxDist: { value: 48 }, uSteps: { value: 20 }, uLightCount: { value: 0 },
      },
    });
    this.mesh = new Mesh(fullscreenTriangle(), this.mat); this.mesh.frustumCulled = false;
  }
  get texture(): Texture | null { return this.rt?.texture ?? null; }

  private ensure(w: number, h: number): WebGLRenderTarget {
    if (this.rt && this.rt.width === w && this.rt.height === h) return this.rt;
    this.rt?.dispose();
    this.rt = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.size.set(w, h); return this.rt;
  }

  render(gl: WebGLRenderer, camera: Camera & { near: number; far: number; projectionMatrixInverse: Matrix4 }, depth: DepthTexture, sys: AtmosphereSystem, srcW: number, srcH: number): void {
    const p = sys.profile; const rt = this.ensure(Math.max(8, Math.ceil(srcW * p.scale)), Math.max(8, Math.ceil(srcH * p.scale)));
    const u = this.mat.uniforms as Record<string, { value: unknown }>;
    u['tDepth']!.value = depth; u['uSpotShadow']!.value = sys.spotShadowTex; u['uSunShadow']!.value = sys.sunShadowTex;
    this.invProj.copy(camera.projectionMatrixInverse); (u['uInvProj']!.value as Matrix4).copy(this.invProj);
    (u['uCamWorld']!.value as Matrix4).copy(camera.matrixWorld); (u['uCamPos']!.value as Vector3).setFromMatrixPosition(camera.matrixWorld);
    (u['uNF']!.value as Vector2).set(camera.near, camera.far); u['uMaxDist']!.value = p.maxDist; u['uSteps']!.value = p.steps; u['uLightCount']!.value = atmoUniforms.uLightCount.value;
    const prev = gl.getRenderTarget(); gl.setRenderTarget(rt); gl.render(this.mesh, camera); gl.setRenderTarget(prev);
  }
  dispose(): void { this.rt?.dispose(); this.mat.dispose(); }
}
