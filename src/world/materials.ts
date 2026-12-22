import { Color, Vector3, type Material } from 'three';
import { ATMO_FIELD } from '../atmosphere/glsl';
import { atmoUniforms } from '../atmosphere/uniforms';

interface ShaderLike { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }

/**
 * Shared look uniforms + a material patcher. Every world material goes through patchMaterial() so they all share ONE
 * fog (exp² with height falloff and aerial-perspective desaturation, colour matched to the sky horizon) and the
 * procedural "surface truth" features (cracks, grime, wetness, siding...). Everything here is plain GLSL injected into
 * Three's standard shaders — no extra passes.
 */
export const MAX_LAMPS = 8;
export const labUniforms = {
  uFogColor: { value: new Color(0.30, 0.34, 0.40) },
  uFogDensity: { value: 0.020 },
  uFogHeightFalloff: { value: 0.10 },
  uFogQuality: { value: 2 },
  uFogDesat: { value: 0.35 },
  uTime: { value: 0 },
  uWet: { value: 0.55 },
  uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new Vector3(0, -1000, 0)) },
  uLampCol: { value: new Color(1.0, 0.60, 0.28) },
  uLampPow: { value: 0.00035 },
};

export type FogPresetName = 'light' | 'medium' | 'heavy';
export const FOG_PRESETS: Record<FogPresetName, { density: number }> = { light: { density: 0.012 }, medium: { density: 0.020 }, heavy: { density: 0.032 } };

export type SurfaceFeature = 'none' | 'asphalt' | 'concrete' | 'lawn' | 'siding' | 'roof' | 'bark' | 'grime' | 'planks';
export interface PatchOptions {
  feature?: SurfaceFeature;
  /** normal: fade toward fog colour; add: additive light cards fade to nothing; none: leave fog off (sky). */
  fog?: 'normal' | 'add' | 'none';
  /** Receive the analytic wet-road streak of nearby streetlights. */
  lamps?: boolean;
  /** Per-material siding paint colour (linear). */
  sidingColor?: Color;
}

const COMMON = /* glsl */ `
float labHash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float labNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(labHash(i), labHash(i+vec2(1,0)), f.x), mix(labHash(i+vec2(0,1)), labHash(i+vec2(1,1)), f.x), f.y); }
float labFbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v += a*labNoise(p); p = p*2.03+17.1; a*=0.5; } return v; }
float labLuma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
// Cellular (Voronoi) edge distance: F2-F1 -> thin branching cracks (craquelure / alligator cracking)
float labCrackEdge(vec2 p){
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y=-1; y<=1; y++) for (int x=-1; x<=1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 o = vec2(labHash(i+g), labHash(i+g+vec2(31.7,12.3)));
    float d = length(g + o*0.85 - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return d2 - d1;
}
`;

const FRAG_PARS = /* glsl */ `
uniform vec3 uFogColor; uniform float uFogDensity, uFogHeightFalloff, uFogQuality, uFogDesat, uTime, uWet;
varying float vFogDist; varying float vFogWorldY; varying vec3 vWPos;
#ifdef LAB_LAMPS
uniform vec3 uLampPos[${MAX_LAMPS}]; uniform vec3 uLampCol; uniform float uLampPow;
#endif
#ifdef LAB_SIDING
uniform vec3 uSidingColor;
#endif
${COMMON}
${ATMO_FIELD}
float labFogFactor(){
  float hf = 1.0;
  if (uFogQuality > 0.5) { float hAvg = 0.5*(vWPos.y + cameraPosition.y); hf = exp(-max(hAvg, 0.0) * uFogHeightFalloff); }
  // distance is computed PER FRAGMENT from world position: per-vertex distance interpolates wrongly across huge triangles (road/lawn planes)
  // the medium is not the same everywhere: zone volumes, mist pockets and patchiness (atmosphere/Zones) scale the density along the view ray
  float am = 1.0;
  if (uFogQuality > 0.5) { vec3 dv = vWPos - cameraPosition; am = 0.5 * (atmoDensityMul(cameraPosition + dv*0.30) + atmoDensityMul(cameraPosition + dv*0.75)); }
  float x = length(vWPos - cameraPosition) * uFogDensity * hf * am;
  float f = 1.0 - exp(-x*x);
  if (uFogQuality > 1.5) f *= 0.92 + 0.16 * labNoise(vWPos.xz * 0.045 + vec2(uTime*0.012, 0.0)); // ground-fog wisps (High only)
  return clamp(f, 0.0, 1.0);
}
vec3 labFog(vec3 c){ float f = labFogFactor(); c = mix(c, vec3(labLuma(c)), f*uFogDesat); return mix(c, uFogColor, f); }
vec3 labFogAdd(vec3 c){ return c * (1.0 - labFogFactor()); }
`;

const VERT_PARS = /* glsl */ `varying float vFogDist; varying float vFogWorldY; varying vec3 vWPos;`;
const VERT_BODY = /* glsl */ `
{ vec4 labWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  labWp = instanceMatrix * labWp;
#endif
  labWp = modelMatrix * labWp; vWPos = labWp.xyz; vFogWorldY = labWp.y; vFogDist = length(mvPosition.xyz); }`;

const ASPHALT = /* glsl */ `
{ vec2 wp = vWPos.xz;
  float macro = labFbm(wp*0.09);
  diffuseColor.rgb *= mix(0.80, 1.12, macro);
  float zone = smoothstep(0.50, 0.72, labFbm(wp*0.11 + 21.0));
  float zoneFine = smoothstep(0.58, 0.80, labFbm(wp*0.19 + 5.0));
  float crack = clamp(smoothstep(0.045, 0.0, labCrackEdge(wp*0.42))*zone*0.85 + smoothstep(0.07, 0.0, labCrackEdge(wp*1.9 + 4.0))*zoneFine*0.7, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - 0.72*crack;
  vec2 cell = floor(wp / vec2(7.0, 12.0)); float h = labHash(cell); vec2 cuv = fract(wp / vec2(7.0, 12.0));
  float patchMask = step(0.70, h) * step(0.18, cuv.x) * step(cuv.x, 0.18+0.45*h) * step(0.25, cuv.y) * step(cuv.y, 0.25+0.35*h);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*0.60, patchMask);
  float lineX = min(abs(wp.x - 0.11), abs(wp.x + 0.11));
  float line = smoothstep(0.054, 0.040, lineX);
  float wear = smoothstep(0.30, 0.62, labFbm(vec2(wp.y*0.35, wp.x*6.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30,0.22,0.045), line*wear*0.80);
  float wetBase = smoothstep(0.40, 0.64, labFbm(wp*0.16 + 11.0));
  float track = exp(-pow((abs(wp.x) - 1.25)/0.55, 2.0));
  labWet = clamp(wetBase*0.9 + track*0.55, 0.0, 1.0) * uWet * (1.0 - crack*0.5) * (1.0 - line*wear*0.7);
  diffuseColor.rgb *= mix(1.0, 0.58, labWet);
}`;
const CONCRETE = /* glsl */ `
{ vec2 wp = vWPos.xz;
  float macro = labFbm(wp*0.35);
  diffuseColor.rgb *= mix(0.70, 1.08, macro);
  float jz = abs(fract(wp.y/1.524 + 0.5) - 0.5)*1.524;
  float joint = smoothstep(0.016, 0.004, jz);
  float slab = floor(wp.y/1.524); diffuseColor.rgb *= 0.92 + 0.12*labHash(vec2(slab, floor(wp.x*0.3)));
  float czone = smoothstep(0.42, 0.66, labFbm(wp*0.13 + 2.0)); float crack = smoothstep(0.035, 0.0, labCrackEdge(wp*0.55 + 7.0))*czone;
  diffuseColor.rgb *= 1.0 - 0.72*max(joint, crack);
  float moss = smoothstep(0.55, 0.8, labFbm(wp*1.3 + 2.0)) * smoothstep(0.35, 0.8, macro);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045,0.065,0.025), moss*0.45);
  labWet = uWet*0.5*smoothstep(0.5, 0.75, labFbm(wp*0.2 + 4.0));
  diffuseColor.rgb *= mix(1.0, 0.72, labWet);
}`;
const LAWN = /* glsl */ `
{ vec2 wp = vWPos.xz;
  float macro = labFbm(wp*0.07);
  float bare = smoothstep(0.55, 0.75, labFbm(wp*0.25 + 8.0));
  float lum = labLuma(diffuseColor.rgb);
  vec3 straw = vec3(lum) * vec3(1.45, 1.22, 0.62);
  vec3 base = mix(diffuseColor.rgb, straw, 0.88);
  diffuseColor.rgb = mix(base, vec3(0.10,0.085,0.045), bare*0.5) * mix(0.70, 1.15, macro);
  labWet = uWet*0.30;
}`;
const SIDING = /* glsl */ `
{ float board = 0.14;
  float by = vWPos.y / board; float idx = floor(by); float fy = fract(by);
  float seed = labHash(vec2(idx, floor((vWPos.x + vWPos.z)*0.35)));
  vec3 paint = uSidingColor * (0.86 + 0.24*seed);
  paint *= mix(0.50, 1.0, smoothstep(0.0, 0.20, fy));
  float base = smoothstep(1.5, 0.0, vWPos.y);
  float streak = labFbm(vec2((vWPos.x + vWPos.z)*1.7, vWPos.y*0.16));
  float dirt = clamp(base*0.70 + smoothstep(0.45, 0.80, streak)*0.45, 0.0, 1.0);
  paint = mix(paint, paint*vec3(0.36,0.35,0.30), dirt*0.75);
  float peel = smoothstep(0.66, 0.80, labFbm(vec2((vWPos.x + vWPos.z)*2.4, vWPos.y*0.55)) + 0.10*seed) * smoothstep(0.2, 2.4, vWPos.y);
  paint = mix(paint, paint*vec3(0.55,0.52,0.47), peel*0.55);
  diffuseColor.rgb = paint;
}`;
const ROOF = /* glsl */ `
{ float row = vWPos.y / 0.11; float fr = fract(row);
  float sp = labHash(vec2(floor(row), floor((vWPos.x + vWPos.z)*3.0)));
  vec3 c = vec3(0.045,0.043,0.042) * (0.7 + 0.6*sp);
  c *= mix(0.55, 1.0, smoothstep(0.0, 0.25, fr));
  float moss = smoothstep(0.55, 0.8, labFbm(vWPos.xz*0.6));
  c = mix(c, vec3(0.04,0.055,0.025), moss*0.5);
  diffuseColor.rgb = c;
}`;
const BARK = /* glsl */ `
{ float n = labNoise(vec2((vWPos.x + vWPos.z)*9.0, vWPos.y*1.6));
  diffuseColor.rgb = vec3(0.060,0.050,0.042) * (0.55 + 0.9*n) * smoothstep(-0.2, 1.5, vWPos.y + 1.0); }`;
const GRIME = /* glsl */ `
{ float g = smoothstep(1.2, 0.0, vWPos.y); diffuseColor.rgb *= mix(1.0, 0.55, g*0.7); diffuseColor.rgb *= 0.85 + 0.3*labNoise(vWPos.xz*4.0 + vWPos.y*3.0); }`;

// vertical weathered fence boards: boards run along the fence, so (x+z) is the coordinate across them for axis-aligned fences
const PLANKS = /* glsl */ `
{ float u = (vWPos.x + vWPos.z) / 0.14; float idx = floor(u); float fu = fract(u);
  float seed = labHash(vec2(idx, 3.7));
  vec3 wood = vec3(0.150,0.112,0.078) * (0.65 + 0.7*seed);
  float gray = smoothstep(0.25, 0.85, labFbm(vec2(idx*0.37, vWPos.y*0.8) + 9.0));
  wood = mix(wood, vec3(0.20,0.19,0.175)*(0.7 + 0.5*seed), gray*0.65);
  float grain = labNoise(vec2((vWPos.x + vWPos.z)*70.0, vWPos.y*2.5));
  wood *= 0.82 + 0.32*grain;
  float gap = smoothstep(0.05, 0.0, min(fu, 1.0 - fu));
  wood *= 1.0 - 0.82*gap;
  float base = smoothstep(0.8, 0.0, vWPos.y); wood = mix(wood, wood*vec3(0.50,0.54,0.44), base*0.65);
  diffuseColor.rgb = wood;
#ifdef USE_COLOR
  diffuseColor.rgb *= vColor.rgb;
#endif
}`;

const FEATURE: Record<SurfaceFeature, string> = { none: '', asphalt: ASPHALT, concrete: CONCRETE, lawn: LAWN, siding: SIDING, roof: ROOF, bark: BARK, grime: GRIME, planks: PLANKS };
const ROUGH: Partial<Record<SurfaceFeature, string>> = {
  asphalt: 'roughnessFactor = mix(roughnessFactor, 0.22, labWet);',
  concrete: 'roughnessFactor = mix(roughnessFactor, 0.16, labWet);',
  lawn: 'roughnessFactor = mix(roughnessFactor, 0.55, labWet);',
  siding: 'roughnessFactor = 0.82;',
  roof: 'roughnessFactor = 0.88;',
  bark: 'roughnessFactor = 0.92;',
  planks: 'roughnessFactor = 0.9;',
};
const NORMAL_SIDING = /* glsl */ `
{ float fy = fract(vWPos.y/0.14); vec3 upV = normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);
  normal = normalize(normal + upV*(0.45*(1.0 - smoothstep(0.0, 0.18, fy)))); }`;
const LAMP_SPEC = /* glsl */ `
#ifdef LAB_LAMPS
{ vec3 Nw = inverseTransformDirection(normal, viewMatrix);
  vec3 Vw = normalize(cameraPosition - vWPos);
  float a = max(material.roughness, 0.06); a = a*a; float a2 = a*a;
  float wetSpec = 0.25 + 0.75*labWet;
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    vec3 Lv = uLampPos[i] - vWPos; float dist = length(Lv); vec3 L = Lv/dist;
    vec3 H = normalize(L + Vw);
    float NoH = max(dot(Nw, H), 0.0); float NoV = max(dot(Nw, Vw), 0.04);
    float dd = NoH*NoH*(a2 - 1.0) + 1.0; float D = a2/(3.14159*dd*dd);
    float F = 0.04 + 0.96*pow(1.0 - max(dot(H, Vw), 0.0), 5.0);
    float att = 1.0/(1.0 + pow(dist/22.0, 1.6));
    reflectedLight.directSpecular += min(uLampCol * uLampPow * D * F / (4.0*NoV) * att * wetSpec, vec3(12.0));
  }
}
#endif`;

/** Injects shared fog + a procedural surface feature into a Standard/Basic material. Returns the same material. */
export function patchMaterial<T extends Material>(m: T, o: PatchOptions = {}): T {
  const feature = o.feature ?? 'none';
  const fog = o.fog ?? 'normal';
  (m as Material & { fog?: boolean }).fog = false;
  const siding = feature === 'siding' ? o.sidingColor ?? new Color(0.5, 0.5, 0.5) : null;
  m.onBeforeCompile = ((shader: ShaderLike) => {
    Object.assign(shader.uniforms, { uFogColor: labUniforms.uFogColor, uFogDensity: labUniforms.uFogDensity, uFogHeightFalloff: labUniforms.uFogHeightFalloff, uFogQuality: labUniforms.uFogQuality, uFogDesat: labUniforms.uFogDesat, uTime: labUniforms.uTime, uWet: labUniforms.uWet, uAtmoBase: atmoUniforms.uAtmoBase, uAtmoDrift: atmoUniforms.uAtmoDrift, uAtmoVolA: atmoUniforms.uAtmoVolA, uAtmoVolB: atmoUniforms.uAtmoVolB, uAtmoVolC: atmoUniforms.uAtmoVolC });
    const defs = (o.lamps ? '#define LAB_LAMPS\n' : '') + (siding ? '#define LAB_SIDING\n' : '');
    if (o.lamps) Object.assign(shader.uniforms, { uLampPos: labUniforms.uLampPos, uLampCol: labUniforms.uLampCol, uLampPow: labUniforms.uLampPow });
    if (siding) shader.uniforms['uSidingColor'] = { value: siding };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}`);
    let f = defs + shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`);
    const hasWet = feature === 'asphalt' || feature === 'concrete' || feature === 'lawn';
    f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nfloat labWet = 0.0;`);
    if (FEATURE[feature]) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${FEATURE[feature]}`);
    if (ROUGH[feature] && f.includes('#include <roughnessmap_fragment>')) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${ROUGH[feature]}`);
    if (feature === 'siding' && f.includes('#include <normal_fragment_maps>')) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL_SIDING}`);
    if (o.lamps && hasWet && f.includes('#include <lights_fragment_end>')) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LAMP_SPEC}`);
    if (fog !== 'none') f = f.replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.rgb = ${fog === 'add' ? 'labFogAdd' : 'labFog'}(gl_FragColor.rgb);`);
    shader.fragmentShader = f;
  }) as unknown as Material['onBeforeCompile'];
  m.customProgramCacheKey = () => `lab-${feature}-${fog}-${o.lamps ? 'L' : ''}`;
  return m;
}

/** Linear fog colour for a given "sky horizon" tone; kept in one place so sky and fog always match. */
export function setFogPreset(name: FogPresetName): void { labUniforms.uFogDensity.value = FOG_PRESETS[name].density; }
