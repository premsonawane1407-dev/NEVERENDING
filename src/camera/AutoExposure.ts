import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, RGBAFormat, ShaderMaterial, Vector2, WebGLRenderTarget, type Camera, type Texture, type WebGLRenderer } from 'three';
import { DEFAULT_EXPOSURE } from './Exposure';
import { VERT, fullscreenTriangle } from './LensPass';

/**
 * GPU auto-exposure with no readback: (1) a meter pass writes centre-weighted log2 luminance into a small mip-mapped
 * target; (2) a 1x1 adaptation pass reads its smallest mip, applies the asymmetric adaptation of Exposure.ts, and
 * ping-pongs the result. The lens pass samples the 1x1 result. Cost: one 128x72 pass + one 1x1 pass per frame.
 */
const METER_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tScene; uniform float uSrcScale; uniform vec2 uMeterTexel;
layout(location = 0) out vec4 outColor;
void main(){
  vec2 suv = (vUv - 0.5) / uSrcScale + 0.5;   // meter only the un-overscanned central frame
  vec2 o = uMeterTexel * 0.25 / uSrcScale;
  vec3 c = texture(tScene, suv + vec2(-o.x,-o.y)).rgb + texture(tScene, suv + vec2(o.x,-o.y)).rgb
         + texture(tScene, suv + vec2(-o.x, o.y)).rgb + texture(tScene, suv + vec2(o.x, o.y)).rgb;
  float lum = min(dot(c * 0.25, vec3(0.2126,0.7152,0.0722)), 16.0);   // clamp emissive lamps so they can't dominate
  vec2 q = (vUv - 0.5) * vec2(1.78, 1.0);
  float w = mix(1.0, 0.25, smoothstep(0.15, 0.85, length(q)));          // centre-weighted
  outColor = vec4(w * log2(max(lum, 1e-4)), w, 0.0, 1.0);
}`;
const ADAPT_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tMeter; uniform sampler2D tPrev;
uniform float uDt, uKey, uMinEv, uMaxEv, uSpeedUp, uSpeedDown, uMeterMaxLod;
layout(location = 0) out vec4 outColor;
void main(){
  vec2 m = textureLod(tMeter, vec2(0.5), uMeterMaxLod).rg;
  float avgLog2 = m.r / max(m.g, 1e-4);
  float ev = clamp(log2(uKey) - avgLog2, uMinEv, uMaxEv);
  float target = exp2(ev);
  float cur = texture(tPrev, vec2(0.5)).r;
  float speed = target < cur ? uSpeedUp : uSpeedDown;
  outColor = vec4(cur + (target - cur) * (1.0 - exp(-speed * max(uDt, 0.0))), avgLog2, 0.0, 1.0);
}`;

const rt = (w: number, h: number, mips: boolean): WebGLRenderTarget =>
  new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? LinearMipmapLinearFilter : LinearFilter, magFilter: LinearFilter });

export class AutoExposure {
  private readonly meterRT = rt(128, 72, true);
  private a = rt(1, 1, false);
  private b = rt(1, 1, false);
  private readonly meter: Mesh;
  private readonly adapt: Mesh;
  private readonly meterMat: ShaderMaterial;
  private readonly adaptMat: ShaderMaterial;
  private primed = false;
  /** Result texture of the most recent adaptation (R = exposure multiplier, G = measured avg log2 luminance). */
  get texture(): Texture { return this.a.texture; }

  constructor() {
    const geo = fullscreenTriangle();
    this.meterMat = new ShaderMaterial({ glslVersion: '300 es', vertexShader: VERT, fragmentShader: METER_FRAG, depthTest: false, depthWrite: false, uniforms: { tScene: { value: null }, uSrcScale: { value: 1 }, uMeterTexel: { value: new Vector2(1 / 128, 1 / 72) } } });
    this.adaptMat = new ShaderMaterial({ glslVersion: '300 es', vertexShader: VERT, fragmentShader: ADAPT_FRAG, depthTest: false, depthWrite: false, uniforms: { tMeter: { value: this.meterRT.texture }, tPrev: { value: null }, uDt: { value: 0.016 }, uKey: { value: DEFAULT_EXPOSURE.keyValue }, uMinEv: { value: DEFAULT_EXPOSURE.minEv }, uMaxEv: { value: DEFAULT_EXPOSURE.maxEv }, uSpeedUp: { value: DEFAULT_EXPOSURE.speedUp }, uSpeedDown: { value: DEFAULT_EXPOSURE.speedDown }, uMeterMaxLod: { value: Math.log2(128) } } });
    this.meter = new Mesh(geo, this.meterMat); this.meter.frustumCulled = false;
    this.adapt = new Mesh(geo, this.adaptMat); this.adapt.frustumCulled = false;
  }

  /** Run meter + adaptation. `jump` snaps to the target (used when a still is captured so results are deterministic). */
  update(renderer: WebGLRenderer, scene: Texture, srcScale: number, dt: number, keyValue: number, camera: Camera, jump = false, maxEv: number = DEFAULT_EXPOSURE.maxEv): void {
    const prevTarget = renderer.getRenderTarget();
    (this.meterMat.uniforms['tScene'] as { value: Texture }).value = scene;
    (this.meterMat.uniforms['uSrcScale'] as { value: number }).value = srcScale;
    renderer.setRenderTarget(this.meterRT); renderer.render(this.meter, camera);
    const u = this.adaptMat.uniforms as Record<string, { value: unknown }>;
    if (!this.primed) { renderer.setRenderTarget(this.a); renderer.setClearColor(0xffffff, 1); renderer.clear(); this.primed = true; }
    u['tPrev']!.value = this.a.texture; u['uDt']!.value = jump ? 1e3 : dt; u['uKey']!.value = keyValue; u['uMaxEv']!.value = maxEv;
    renderer.setRenderTarget(this.b); renderer.render(this.adapt, camera);
    [this.a, this.b] = [this.b, this.a];
    renderer.setRenderTarget(prevTarget);
  }

  dispose(): void { this.meterRT.dispose(); this.a.dispose(); this.b.dispose(); this.meterMat.dispose(); this.adaptMat.dispose(); }
}
