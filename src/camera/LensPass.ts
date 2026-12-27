import { Mesh, ShaderMaterial, BufferGeometry, Float32BufferAttribute, Vector2, Vector3, type Texture, type WebGLRenderer, Camera } from 'three';
import type { LensParams } from './Presets';

/** Fullscreen triangle geometry shared by all post passes (clip-space positions, no camera needed). */
export function fullscreenTriangle(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return g;
}

export const VERT = /* glsl */ `
out vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Display-referred grade values (the "look"): editable from the Lab UI. */
export interface GradeParams { saturation: number; contrast: number; shadowTint: [number, number, number]; highlightTint: [number, number, number]; exposureBias: number; keyValue: number; }
export const DEFAULT_GRADE: GradeParams = { saturation: 0.86, contrast: 1.05, shadowTint: [0.92, 0.97, 1.06], highlightTint: [1.05, 1.0, 0.93], exposureBias: 0.0, keyValue: 0.095 };

const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tScene, tExposure, tS1, tS2, tB3, tB4, tB5, tB6;
uniform sampler2D tFocus; uniform float uFocusOn;
uniform sampler2D tVol, tDepth; uniform float uVolOn, uVolGain, uVolOnly, uVolToe, uVolCeil; uniform vec2 uVolSize, uNF;
uniform vec2  uRes;          // output size in pixels
uniform float uSrcScale;     // render-target overscan factor
uniform float uK;            // barrel distortion
uniform float uVignette, uCAPx, uCAPow, uGrain, uDust, uDirt, uTime, uLetterbox;
uniform vec2  uMaskAxes; uniform float uMaskSoft, uMaskCA;
uniform float uAutoExposure, uFixedExposure, uExposureBias;
uniform float uFlashDip, uAfter; uniform vec2 uAfterPos;   // after a muzzle flash in the dark: the eyes' sensitivity set back (EV) and the flash's afterimage (0..1, where)
uniform float uSaturation, uContrast;
uniform vec3  uShadowTint, uHighlightTint;
uniform float uDither;
uniform float uBloom, uBloomThreshold, uGlowTint;
uniform float uSoft, uSoftStart, uSharpen, uCompress, uChain;
uniform vec2  uMotion; uniform float uMotionOn;
layout(location = 0) out vec4 outColor;

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(max(c,0.0), vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }

// depth-aware upsample of the half-resolution atmosphere (rgb = scattered light, a = linear view depth of the pixel it was marched for)
float linZ(float d){ float zn = d*2.0 - 1.0; return min(2.0*uNF.x*uNF.y / (uNF.y + uNF.x - zn*(uNF.y - uNF.x)), 1000.0); }
vec3 volUp(vec2 uv){
  float d0 = texture(tDepth, uv).r; float z = d0 >= 0.99999 ? 1000.0 : linZ(d0);
  vec2 p = uv*uVolSize - 0.5; vec2 f = fract(p); ivec2 i0 = ivec2(floor(p)); ivec2 mx = ivec2(uVolSize) - 1;
  vec3 acc = vec3(0.0); float ws = 0.0; vec4 nearest = vec4(0.0); float nd = 1e9;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec4 s = texelFetch(tVol, clamp(i0 + ivec2(i, j), ivec2(0), mx), 0);
    float wb = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
    float dz = abs(s.a - z) / (0.15 * z + 0.4); float w = wb * exp(-dz*dz*6.0) + 1e-5;
    if (dz < nd) { nd = dz; nearest = s; }
    acc += s.rgb * w; ws += w;
  }
  return ws > 1e-3 ? acc / ws : nearest.rgb;
}

// cubic B-spline filtered fetch (4 bilinear taps): smooth enlargement of the tiny blur levels, no blocky glow
vec3 bspline(sampler2D t, vec2 uv){
  vec2 sz = vec2(textureSize(t, 0)); vec2 c = uv * sz - 0.5; vec2 base = floor(c) + 0.5; vec2 f = c - floor(c);
  vec2 f2 = f*f, f3 = f2*f;
  vec2 w0 = (1.0 - f)*(1.0 - f)*(1.0 - f) / 6.0, w1 = (3.0*f3 - 6.0*f2 + 4.0) / 6.0, w2 = (-3.0*f3 + 3.0*f2 + 3.0*f + 1.0) / 6.0, w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = w2 + w3; vec2 h0 = -1.0 + w1 / g0, h1 = 1.0 + w3 / g1;
  vec2 p00 = (base + vec2(h0.x, h0.y)) / sz, p10 = (base + vec2(h1.x, h0.y)) / sz, p01 = (base + vec2(h0.x, h1.y)) / sz, p11 = (base + vec2(h1.x, h1.y)) / sz;
  return g0.y * (g0.x * texture(t, p00).rgb + g1.x * texture(t, p10).rgb) + g1.y * (g0.x * texture(t, p01).rgb + g1.x * texture(t, p11).rgb);
}

// output uv -> source (overscanned scene) uv through the barrel lens
vec2 lensSrc(vec2 uvOut, vec2 asp, float rmax, out float rOut){
  vec2 p = (uvOut*2.0 - 1.0) * asp; vec2 pn = p / rmax; float r = length(pn); rOut = r;
  vec2 sn = pn * (1.0 + uK * r*r);
  return (sn * rmax / asp) / uSrcScale * 0.5 + 0.5;
}
// display-referred grade shared by the picture and the compression "block mean"
vec3 gradeColor(vec3 hdr){
  vec3 col = aces(hdr);
  float l2 = luma(col);
  col = mix(vec3(l2), col, uSaturation);
  col = mix(col * uShadowTint, col * uHighlightTint, smoothstep(0.05, 0.7, l2));
  col = (col - 0.18) * uContrast + 0.18;
  return max(col, 0.0);
}

void main(){
  vec2 asp = vec2(uRes.x/uRes.y, 1.0);
  float rmax = length(asp);
  float r; vec2 suv = lensSrc(vUv, asp, rmax, r);
  vec2 pn = ((vUv*2.0 - 1.0) * asp) / rmax;
  float expo = mix(uFixedExposure, texture(tExposure, vec2(0.5)).r, uAutoExposure) * exp2(uExposureBias - uFlashDip);

  // ---- lateral chromatic aberration: grows with radius^pow, stronger on bright edges
  vec2 dir = r > 1e-4 ? normalize(pn) : vec2(0.0);
  vec2 off = dir * pow(r, uCAPow) * uCAPx / uRes;
  vec3 s0 = texture(tScene, suv).rgb;
  float bright = 0.45 + 0.55 * smoothstep(0.25, 2.0, luma(s0) * expo);
  vec2 offB = off * bright;
  vec3 sharp;
  if (uMotionOn > 0.5) {                      // camera motion blur: 9 taps along the screen-space velocity of the camera
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 9; i++) { vec2 o = uMotion * (float(i) / 8.0 - 0.5); acc += vec3(texture(tScene, suv + o + offB).r, texture(tScene, suv + o).g, texture(tScene, suv + o - offB).b); }
    sharp = acc / 9.0;
  } else {
    sharp = vec3(texture(tScene, suv + offB).r, s0.g, texture(tScene, suv - offB).b);
  }

  // ---- lens character: sharpening in the sweet spot, softness toward the edges
  vec3 col = sharp;
  if (uChain > 0.5) {
    vec3 s1 = texture(tS1, suv).rgb; vec3 s2 = texture(tS2, suv).rgb;
    float ew = uSoft * smoothstep(uSoftStart, 1.0, r); ew = ew * ew * (3.0 - 2.0 * ew) ;
    vec3 detail = clamp(sharp - s1, -vec3(1.5), vec3(1.5));
    col = sharp + detail * uSharpen * (1.0 - ew);
    col = mix(col, mix(s1, s2, smoothstep(0.55, 1.0, r)), ew);
  }
  if (uVolOn > 0.5) {
    // The scattering is meant to read as light caught by the camera, never as a shape: soft ceiling in display-referred terms (so a beam can add at most
    // ~a quarter of a stop of 'white'), and a tiny toe so a thin veil never lifts the crushed blacks of the Bodycam grade.
    vec3 v = volUp(suv) * uVolGain; float lv = luma(v) * expo;
    // toe: a faint, wide veil is what the fog already is (approved look), so it is suppressed; only concentrated light (lamp glow, torch beam, a shaft) passes.
    // ceiling: whatever passes can never add more than ~uVolCeil of display-referred light, so no beam turns into a white solid.
    v *= (lv / (lv + uVolToe)) / (1.0 + lv / uVolCeil);
    if (uFocusOn > 0.5) v *= 1.0 - texture(tFocus, suv).a;     // a thing held up to look at (FocusPass) is in front of the haze, not inside it
    col = col * (1.0 - uVolOnly) + v;
  }
  col *= expo;

  // ---- bloom / halation: glow above the (exposure-relative) threshold, wide levels give veiling glare around bright lights
  if (uBloom > 0.0) {
    vec3 g2 = bspline(tS2, suv) * expo;
    float lg = luma(g2); float knee = 0.35; float soft = clamp(lg - uBloomThreshold + knee, 0.0, 2.0*knee); soft = soft*soft/(4.0*knee + 1e-4);
    g2 *= max(soft, lg - uBloomThreshold) / max(lg, 1e-4);
    vec3 glow = g2 * 0.40 + bspline(tB3, suv) * expo * 0.55 + bspline(tB4, suv) * expo * 0.70 + bspline(tB5, suv) * expo * 0.85 + bspline(tB6, suv) * expo * 1.00;
    glow *= mix(vec3(1.0), vec3(1.0, 0.82, 0.62), uGlowTint);        // slightly warm halation
    if (uFocusOn > 0.5) glow *= 1.0 - 0.9 * texture(tFocus, suv).a;   // the glow of the blurred street behind does not wash over the thing held in front of it
    col += glow * uBloom;
  }

  // ---- tone map + grade
  col = gradeColor(col);

  // ---- a muzzle flash's afterimage: a soft blot where the flash was, yellow-white fading through pink to a dull violet as it goes (the
  // "flight of colours" of a positive afterimage), and a faint veil over everything (light scattered in the eye)
  if (uAfter > 0.0) {
    vec2 q = (vUv - uAfterPos) * vec2(asp.x, 1.0);
    float blot = exp(-dot(q, q) / 0.006) + 0.35 * exp(-dot(q, q) / 0.05);
    vec3 tint = mix(vec3(0.55, 0.32, 0.75), mix(vec3(1.0, 0.55, 0.65), vec3(1.0, 0.92, 0.7), smoothstep(0.55, 0.95, uAfter)), smoothstep(0.1, 0.6, uAfter));
    col += tint * uAfter * (0.32 * blot + 0.012);
  }

  // lens dust: fixed to the LENS (screen space), visible on bright areas only
  if (uDust > 0.0) {
    vec2 du = vUv * vec2(asp.x, 1.0) * 6.0;
    float blobs = smoothstep(0.72, 0.90, vnoise(du) * vnoise(du*2.3 + 7.1) * 1.9);
    float specks = step(0.9965, hash12(floor(vUv*uRes*0.5)));
    col += vec3(0.95,0.97,1.0) * (blobs*0.55 + specks*0.9) * uDust * smoothstep(0.12, 0.55, luma(col)) * 0.40;
  }

  // vignette
  float v = smoothstep(0.30, 1.08, r);
  col *= 1.0 - uVignette * v * v;

  // low-bitrate video: dark macroblocks flicker toward their block average
  if (uCompress > 0.0) {
    float bs = max(8.0, 14.0 * uRes.y / 1080.0);
    vec2 bid = floor(gl_FragCoord.xy / bs);
    vec2 bc = (bid + 0.5) * bs / uRes; float rr;
    vec2 bsuv = lensSrc(bc, asp, rmax, rr);
    vec3 blk = gradeColor(bspline(tS2, bsuv) * expo) * (1.0 - uVignette * pow(smoothstep(0.30, 1.08, rr), 2.0));
    float starve = step(hash12(bid + floor(uTime * 7.0) * 13.7), 0.30 + 0.25 * uCompress);
    float dark = smoothstep(0.42, 0.04, luma(col));
    col = mix(col, blk, uCompress * 0.8 * starve * dark);
  }

  vec3 srgb = toSRGB(col);
  float g1 = hash12(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5;
  float g2n = hash12(gl_FragCoord.xy * 1.37 + fract(uTime*1.7) * 53.1) - 0.5;
  float lumaD = dot(srgb, vec3(0.299,0.587,0.114));
  srgb += (vec3(g1) * 0.8 + vec3(g2n, -g2n, g1) * 0.35) * uGrain * (1.15 - lumaD);
  srgb += (hash12(gl_FragCoord.xy + 17.3) - 0.5) * uDither;

  // lens image circle / rounded mask with a coloured rim (the edge refracts per wavelength)
  // thick-glass falloff instead of a hard ring: the picture darkens gradually toward the edges (gentle start, steeper finish, smooth zero)
  // on a super-ellipse; each colour channel falls off a hair apart, so the very edge has a faint colour cast like real glass
  vec2 q = abs((vUv * 2.0 - 1.0) / uMaskAxes); float me = pow(pow(q.x, 2.7) + pow(q.y, 2.7), 1.0 / 2.7);
  float mw = max(uMaskSoft, 1e-3);
  vec3 tt = vec3(smoothstep(1.0 - mw, 1.0, me - uMaskCA), smoothstep(1.0 - mw, 1.0, me), smoothstep(1.0 - mw, 1.0, me + uMaskCA));
  vec3 ss = tt * tt; vec3 m = 1.0 - ss * ss * (3.0 - 2.0 * ss);
  srgb *= m;
  // glass impurities, fixed to the lens, strongest toward the corners: grease smudges, dust specks, hairline scratches.
  // Applied AFTER the edge falloff (dirt sits on the glass, it is not dimmed by it); they scatter light from bright things
  // (a haze of the wide glare levels), so they glow in lamp light and are nearly invisible in the dark.
  if (uDirt > 0.0 && uChain > 0.5) {
    float cw = smoothstep(0.30, 1.0, me);
    vec2 d2 = (vUv*2.0 - 1.0) * asp;
    float sm = vnoise(d2*1.3 + vec2(4.1, 1.7))*0.55 + vnoise(d2*3.1 - vec2(2.3, 8.9))*0.30 + vnoise(d2*7.9 + vec2(9.2, 3.3))*0.15;
    float smudge = smoothstep(0.44, 0.68, sm);
    vec2 g = d2 * 13.0; vec2 gi = floor(g); vec2 gf = fract(g) - 0.5;
    vec2 jit = vec2(hash12(gi + 7.7), hash12(gi + 3.1)) - 0.5; float hr = hash12(gi + 1.9); float rad = 0.04 + 0.30 * hr * hr;
    float speck = step(0.86, hash12(gi)) * cw * cw * smoothstep(rad, rad * 0.4, length(gf - jit * 0.5));
    float scr = 0.0;
    for (int i = 0; i < 3; i++) {
      float a = 0.6 + float(i) * 1.9; vec2 dd = vec2(cos(a), sin(a));
      float tl = dot(d2, vec2(-dd.y, dd.x)) + (hash12(vec2(float(i), 3.3)) - 0.5) * 2.4; float along = dot(d2, dd);
      scr += smoothstep(0.0035, 0.0, abs(tl)) * smoothstep(0.30, 0.55, vnoise(vec2(along * 2.5, float(i) * 9.1)));
    }
    float dirt = (smudge * 1.0 + speck * 2.2 + scr * 0.8) * (0.10 + 0.90 * cw) * uDirt * (1.0 - smoothstep(1.0, 1.3, me));
    vec3 scat = toSRGB(gradeColor((bspline(tB4, suv) + bspline(tB5, suv) * 1.2) * expo * 0.9));
    srgb += (vec3(0.060, 0.062, 0.066) + scat * 1.3) * dirt;                       // a faint haze always shows on the glass; nearby light makes it glow
    srgb = mix(srgb, srgb * 0.72 + vec3(0.02), clamp(smudge * cw * uDirt * 0.55, 0.0, 0.55));   // greasy patches lower the contrast a little
  }
  if (uLetterbox > 0.0) { float visH = min(1.0, (uRes.x/uRes.y) / uLetterbox); srgb *= step(abs((vUv.y*2.0-1.0)), visH); }
  outColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
}`;

export class LensPass {
  readonly material: ShaderMaterial;
  readonly mesh: Mesh;
  constructor() {
    const blank = null as Texture | null;
    this.material = new ShaderMaterial({
      glslVersion: '300 es',
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: blank }, tExposure: { value: blank }, tS1: { value: blank }, tS2: { value: blank }, tB3: { value: blank }, tB4: { value: blank }, tB5: { value: blank }, tB6: { value: blank },
        uRes: { value: new Vector2(1, 1) }, uSrcScale: { value: 1 }, uK: { value: 0 },
        uVignette: { value: 0 }, uCAPx: { value: 0 }, uCAPow: { value: 2 }, uGrain: { value: 0 }, uDust: { value: 0 }, uDirt: { value: 0 }, uTime: { value: 0 },
        uMaskAxes: { value: new Vector2(9, 9) }, uMaskSoft: { value: 0.03 }, uMaskCA: { value: 0 }, uLetterbox: { value: 0 },
        uAutoExposure: { value: 1 }, uFixedExposure: { value: 1 }, uExposureBias: { value: 0 }, uFlashDip: { value: 0 }, uAfter: { value: 0 }, uAfterPos: { value: new Vector2(0.5, 0.5) },
        uSaturation: { value: 1 }, uContrast: { value: 1 }, uShadowTint: { value: new Vector3(1, 1, 1) }, uHighlightTint: { value: new Vector3(1, 1, 1) },
        uDither: { value: 1 / 255 },
        uBloom: { value: 0 }, uBloomThreshold: { value: 0.9 }, uGlowTint: { value: 0.5 }, uSoft: { value: 0 }, uSoftStart: { value: 0.5 }, uSharpen: { value: 0 }, uCompress: { value: 0 }, uChain: { value: 0 },
        uMotion: { value: new Vector2(0, 0) }, uMotionOn: { value: 0 },
        tFocus: { value: blank }, uFocusOn: { value: 0 },
        tVol: { value: blank }, tDepth: { value: blank }, uVolOn: { value: 0 }, uVolGain: { value: 1 }, uVolOnly: { value: 0 }, uVolToe: { value: 0.022 }, uVolCeil: { value: 0.26 }, uVolSize: { value: new Vector2(1, 1) }, uNF: { value: new Vector2(0.08, 700) },
      },
    });
    this.mesh = new Mesh(fullscreenTriangle(), this.material);
    this.mesh.frustumCulled = false;
  }

  /** True when any effect needs the blur pyramid (so the renderer can skip building it for the plain look). */
  static needsChain(l: LensParams): boolean { return l.bloom > 0 || l.soft > 0 || l.sharpen > 0 || l.compress > 0; }

  /** Push lens + grade parameters into the shader (cheap; called every frame). */
  set(lens: LensParams, grade: GradeParams, res: Vector2, time: number, motion: Vector2): void {
    const u = this.material.uniforms as Record<string, { value: unknown }>;
    (u['uRes']!.value as Vector2).copy(res);
    u['uSrcScale']!.value = lens.overscan; u['uK']!.value = lens.distortion; u['uVignette']!.value = lens.vignette;
    u['uCAPx']!.value = lens.caPixels * (res.y / 1080); u['uCAPow']!.value = lens.caPow; u['uGrain']!.value = lens.grain; u['uDust']!.value = lens.dust; u['uDirt']!.value = lens.dirt; u['uTime']!.value = time;
    (u['uMaskAxes']!.value as Vector2).set(lens.maskAxes[0], lens.maskAxes[1]); u['uMaskSoft']!.value = lens.maskSoft; u['uMaskCA']!.value = lens.maskCA;
    u['uLetterbox']!.value = lens.letterboxAspect; u['uAutoExposure']!.value = lens.autoExposure;
    u['uExposureBias']!.value = grade.exposureBias + lens.exposureEv; u['uSaturation']!.value = grade.saturation * lens.satMul; u['uContrast']!.value = grade.contrast * lens.contrastMul;
    (u['uShadowTint']!.value as Vector3).set(...grade.shadowTint); (u['uHighlightTint']!.value as Vector3).set(...grade.highlightTint);
    u['uBloom']!.value = lens.bloom; u['uBloomThreshold']!.value = lens.bloomThreshold; u['uSoft']!.value = lens.soft; u['uSoftStart']!.value = lens.softStart;
    u['uSharpen']!.value = lens.sharpen; u['uCompress']!.value = lens.compress; u['uChain']!.value = LensPass.needsChain(lens) ? 1 : 0;
    (u['uMotion']!.value as Vector2).copy(motion); u['uMotionOn']!.value = motion.lengthSq() > 1e-10 ? 1 : 0;
  }

  /** After a muzzle flash: `dip` EV off the exposure, the afterimage's strength 0..1 and where it is (0..1 across and up the screen). */
  setFlash(dip: number, after: number, x: number, y: number): void { const u = this.material.uniforms as Record<string, { value: unknown }>; u['uFlashDip']!.value = dip; u['uAfter']!.value = after; (u['uAfterPos']!.value as Vector2).set(x, y); }

  /** Hand the half-resolution atmosphere (or null) to the shader; the same `suv` that undoes the lens distortion samples it. */
  /** Debug: scale the scattering (tuning) or show it alone. */
  setVolDebug(gain: number, only: boolean, toe = 0.022, ceil = 0.26): void { const u = this.material.uniforms as Record<string, { value: unknown }>; u['uVolGain']!.value = gain; u['uVolOnly']!.value = only ? 1 : 0; u['uVolToe']!.value = toe; u['uVolCeil']!.value = ceil; }
  /** The picture of a thing held up to look at (FocusPass), or null: its alpha keeps the haze off it. */
  setFocus(t: Texture | null): void { const u = this.material.uniforms as Record<string, { value: unknown }>; u['uFocusOn']!.value = t ? 1 : 0; if (t) u['tFocus']!.value = t; }
  setAtmosphere(vol: Texture | null, depth: Texture | null, size: Vector2, near: number, far: number): void {
    const u = this.material.uniforms as Record<string, { value: unknown }>;
    u['tVol']!.value = vol; u['tDepth']!.value = depth; u['uVolOn']!.value = vol && depth ? 1 : 0; (u['uVolSize']!.value as Vector2).copy(size); (u['uNF']!.value as Vector2).set(near, far);
  }

  render(renderer: WebGLRenderer, scene: Texture, exposure: Texture, chain: Texture[] | null, camera: Camera): void {
    const u = this.material.uniforms as Record<string, { value: unknown }>;
    u['tScene']!.value = scene; u['tExposure']!.value = exposure;
    const names = ['tS1', 'tS2', 'tB3', 'tB4', 'tB5', 'tB6'];
    names.forEach((n, i) => { u[n]!.value = chain?.[i] ?? scene; });
    renderer.render(this.mesh, camera);
  }
}
