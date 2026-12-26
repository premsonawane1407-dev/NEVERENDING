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
  /** how hard it is raining, 0..1 (atmosphere/Weather.ts): rings on wet ground, drops on window glass */
  uRain: { value: 0 },
  uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new Vector3(0, -1000, 0)) },
  uLampCol: { value: new Color(1.0, 0.60, 0.28) },
  uLampPow: { value: 0.00035 },
};

export type FogPresetName = 'light' | 'medium' | 'heavy';
export const FOG_PRESETS: Record<FogPresetName, { density: number }> = { light: { density: 0.012 }, medium: { density: 0.020 }, heavy: { density: 0.032 } };

export type SurfaceFeature = 'none' | 'asphalt' | 'concrete' | 'lawn' | 'siding' | 'roof' | 'bark' | 'grime' | 'planks' | 'plaster' | 'floorboards' | 'tile' | 'carpet' | 'ceiling';
export interface PatchOptions {
  /** inside a house: the geometry carries `aDay` (0..1, the daylight reaching that spot through the windows, interiors/daylight.ts), which scales the light from the sky (the indirect light) and nothing else, so a torch is as bright in a back room as by the window */
  daylight?: boolean;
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
uniform vec3 uFogColor; uniform float uFogDensity, uFogHeightFalloff, uFogQuality, uFogDesat, uTime, uWet, uRain;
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
#ifdef USE_BATCHING
  labWp = batchingMatrix * labWp;
#endif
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


// ---- inside the walk-in houses (interiors/InteriorMesh.ts). These read vUv, which carries the house's own coordinates in metres (walls: along the
// wall, height above the floor; floors and ceilings: x, z), so the material must define USE_UV (interiorMaterial does). Looks drawn from abandoned
// US houses: faded paint over plaster, grime and scuffs along the bottom where furniture and feet rub, brown water stains running down from the
// ceiling, black mould low in corners; oak strip floors (2 1/4 in boards, random lengths, joints staggered) gone grey with dust; kitchen and bath tile.
const PLASTER = /* glsl */ `
{ vec2 q = vUv; float h = q.y;
#ifdef USE_MAP
  vec3 c = diffuseColor.rgb;                                     // photo plaster (map x room paint x gain) already varies
#else
  vec3 c = diffuseColor.rgb * (0.84 + 0.30*labFbm(q*1.7 + 3.0));
#endif
  float scuff = smoothstep(0.55, 0.0, h) * (0.55 + 0.45*labNoise(q*7.0));
  c *= 1.0 - 0.38*scuff;
  float band = smoothstep(0.80, 0.95, h) * smoothstep(1.15, 0.95, h) * smoothstep(0.5, 0.8, labFbm(vec2(q.x*0.9, 3.0)));
  c *= 1.0 - 0.18*band;
  float run = smoothstep(0.60, 0.78, labFbm(vec2(q.x*0.8, 7.0))) * smoothstep(0.9, 2.4, h) * (0.6 + 0.4*labNoise(vec2(q.x*14.0, h*1.5)));
  float blot = labFbm(q*0.85 + 5.0); float ring = smoothstep(0.58, 0.61, blot) - smoothstep(0.61, 0.66, blot);
  c = mix(c, c*vec3(0.60, 0.50, 0.36), clamp(run*0.65 + ring*0.4*step(1.5, h), 0.0, 1.0));
  float mould = smoothstep(0.66, 0.88, labFbm(q*2.4 + 9.0)) * (smoothstep(0.7, 0.0, h) + 0.6*smoothstep(2.0, 2.6, h));
  c = mix(c, vec3(0.035, 0.04, 0.03), clamp(mould, 0.0, 1.0)*0.55);
  float peel = smoothstep(0.72, 0.86, labFbm(q*3.1 + 1.7)); c = mix(c, vec3(0.30, 0.28, 0.24), peel*0.6);
  diffuseColor.rgb = c; }`;
const FLOORBOARDS = /* glsl */ `
{ vec2 q = vUv;
#ifdef USE_MAP
  vec3 wood = diffuseColor.rgb;                                  // photo boards: grain, knots, gaps and their wear are in the texture
#else
  float w = 0.057; float row = floor(q.y / w); float fy = fract(q.y / w);
  float off = labHash(vec2(row, 1.3)) * 4.0; float len = 0.6 + labHash(vec2(row, 7.1))*1.6;
  float col = floor((q.x + off) / len); float fx = fract((q.x + off) / len);
  float seed = labHash(vec2(row, col));
  vec3 wood = vec3(0.23, 0.14, 0.075) * (0.62 + 0.62*seed);
  wood *= 0.80 + 0.32*labNoise(vec2(q.x*3.0 + seed*13.0, q.y*95.0));
  float gap = max(smoothstep(0.07, 0.0, min(fy, 1.0 - fy)), smoothstep(0.004, 0.0, min(fx, 1.0 - fx)*len));
  wood *= 1.0 - 0.7*gap;
#endif
  float dust = smoothstep(0.30, 0.78, labFbm(q*0.7 + 2.0)); wood = mix(wood, vec3(0.15, 0.14, 0.12), dust*0.5);
  float worn = smoothstep(0.5, 0.8, labFbm(q*0.35 + 6.0)); wood = mix(wood, wood*1.25, worn*0.35);
  diffuseColor.rgb = wood; }`;
const TILE = /* glsl */ `
{ vec2 q = vUv / 0.305; vec2 f = fract(q); vec2 id = floor(q);
#ifdef USE_MAP
  vec3 t = diffuseColor.rgb;                                     // photo marble checker, 1.22 m repeat = four 12 in tiles, so id matches its tiles
#else
  float checker = mod(id.x + id.y, 2.0);
  vec3 t = mix(vec3(0.50, 0.49, 0.45), vec3(0.08, 0.08, 0.08), checker) * (0.9 + 0.15*labHash(id));
  float grout = max(smoothstep(0.025, 0.0, min(f.x, 1.0 - f.x)), smoothstep(0.025, 0.0, min(f.y, 1.0 - f.y)));
  t = mix(t, vec3(0.11, 0.10, 0.085), grout);
#endif
  float stain = smoothstep(0.45, 0.8, labFbm(vUv*0.9 + 4.0)); t = mix(t, t*vec3(0.62, 0.55, 0.42), stain*0.6);
  float crack = smoothstep(0.03, 0.0, labCrackEdge(vUv*1.6 + 2.0)) * step(0.7, labHash(id + 3.0)); t *= 1.0 - 0.6*crack;
  diffuseColor.rgb = t; }`;
/** fitted carpet in an abandoned bedroom: the photo's loop pile, dulled with dust, flattened paths, and old stains (water, worse) that darken it in blots */
const CARPET = /* glsl */ `
{ vec2 q = vUv;
#ifdef USE_MAP
  vec3 c = diffuseColor.rgb;
#else
  vec3 c = vec3(0.36, 0.31, 0.24) * (0.88 + 0.2*labNoise(q*60.0));
#endif
  float dust = smoothstep(0.35, 0.8, labFbm(q*0.6 + 3.0)); c = mix(c, c*vec3(0.78, 0.74, 0.68), dust*0.6);
  float blot = labFbm(q*1.3 + 11.0); float stain = smoothstep(0.62, 0.8, blot); float ring = smoothstep(0.61, 0.63, blot) - smoothstep(0.63, 0.67, blot);
  c = mix(c, c*vec3(0.6, 0.52, 0.4), stain*0.45 + ring*0.15);
  float worn = smoothstep(0.55, 0.85, labFbm(q*0.3 + 5.0)); c *= 1.0 - 0.18*worn;
  diffuseColor.rgb = c; }`;
const CEILING = /* glsl */ `
{ vec2 q = vUv;
#ifdef USE_MAP
  vec3 c = diffuseColor.rgb;
#else
  vec3 c = vec3(0.50, 0.48, 0.44) * (0.86 + 0.24*labFbm(q*1.4));
#endif
  float blot = labFbm(q*0.6 + 8.0); float stain = smoothstep(0.56, 0.72, blot); float ring = smoothstep(0.55, 0.57, blot) - smoothstep(0.57, 0.60, blot);
  c = mix(c, c*vec3(0.58, 0.47, 0.32), stain*0.55 + ring*0.5);
  float crack = smoothstep(0.02, 0.0, labCrackEdge(q*0.7 + 1.0)) * smoothstep(0.45, 0.6, labFbm(q*0.5)); c *= 1.0 - 0.5*crack;
  diffuseColor.rgb = c; }`;

const FEATURE: Record<SurfaceFeature, string> = { none: '', asphalt: ASPHALT, concrete: CONCRETE, lawn: LAWN, siding: SIDING, roof: ROOF, bark: BARK, grime: GRIME, planks: PLANKS, plaster: PLASTER, floorboards: FLOORBOARDS, tile: TILE, carpet: CARPET, ceiling: CEILING };
const ROUGH: Partial<Record<SurfaceFeature, string>> = {
  asphalt: 'roughnessFactor = mix(roughnessFactor, 0.22, labWet);',
  concrete: 'roughnessFactor = mix(roughnessFactor, 0.16, labWet);',
  lawn: 'roughnessFactor = mix(roughnessFactor, 0.55, labWet);',
  siding: 'roughnessFactor = 0.82;',
  roof: 'roughnessFactor = 0.88;',
  bark: 'roughnessFactor = 0.92;',
  planks: 'roughnessFactor = 0.9;',
  // with a photo set (USE_ROUGHNESSMAP) its roughness stands, and the dust and grime laid over it only make it duller
  plaster: '#ifdef USE_ROUGHNESSMAP\nroughnessFactor = max(roughnessFactor, 0.8);\n#else\nroughnessFactor = 0.93;\n#endif',
  floorboards: '#ifdef USE_ROUGHNESSMAP\nroughnessFactor = mix(roughnessFactor, 0.9, 0.7*smoothstep(0.30, 0.78, labFbm(vUv*0.7 + 2.0)));\n#else\nroughnessFactor = mix(0.48, 0.85, smoothstep(0.30, 0.78, labFbm(vUv*0.7 + 2.0)));\n#endif',
  tile: '#ifdef USE_ROUGHNESSMAP\nroughnessFactor = mix(roughnessFactor, 0.8, 0.6*smoothstep(0.45, 0.8, labFbm(vUv*0.9 + 4.0)));\n#else\nroughnessFactor = 0.35;\n#endif',
  carpet: 'roughnessFactor = 1.0;',
  ceiling: '#ifdef USE_ROUGHNESSMAP\nroughnessFactor = max(roughnessFactor, 0.85);\n#else\nroughnessFactor = 0.95;\n#endif',
};
const NORMAL_SIDING = /* glsl */ `
{ float fy = fract(vWPos.y/0.14); vec3 upV = normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);
  normal = normalize(normal + upV*(0.45*(1.0 - smoothstep(0.0, 0.18, fy)))); }`;
const LAMP_SPEC = /* glsl */ `
#ifdef LAB_LAMPS
{ vec3 Nw = inverseTransformDirection(normal, viewMatrix);
  // rain on standing water: drops land and their rings spread and fade (Lagarde, "Water drop 3b: physically based wet surfaces", 2013, as in
  // Remember Me and Assassin's Creed IV); the rings tilt the surface, so a lamp's reflection in the wet breaks up and shivers
  if (uRain > 0.01 && labWet > 0.05) { vec2 rip = vec2(0.0);
    for (int k = 0; k < 2; k++) { vec2 q = vWPos.xz*2.4 + float(k)*0.37, id = floor(q), f = fract(q) - 0.5; float h = labHash(id + float(k)*7.1);
      if (h > 0.25 + 0.75*uRain) continue;                                                  // (how many cells have a drop now: how hard it rains)
      vec2 c = (vec2(labHash(id + 3.1), labHash(id + 8.7)) - 0.5)*0.5, d = f - c; float life = fract(uTime*(0.9 + 0.5*h) + h*13.0), r = length(d), R = life*0.42;
      rip += d/max(r, 1e-3)*sin((r - R)*60.0)*exp(-pow((r - R)/0.05, 2.0))*(1.0 - life); }
    Nw = normalize(Nw + vec3(rip.x, 0.0, rip.y)*0.32*labWet*min(1.0, uRain*1.5)); }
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
    Object.assign(shader.uniforms, { uFogColor: labUniforms.uFogColor, uFogDensity: labUniforms.uFogDensity, uFogHeightFalloff: labUniforms.uFogHeightFalloff, uFogQuality: labUniforms.uFogQuality, uFogDesat: labUniforms.uFogDesat, uTime: labUniforms.uTime, uWet: labUniforms.uWet, uRain: labUniforms.uRain, uAtmoBase: atmoUniforms.uAtmoBase, uAtmoDrift: atmoUniforms.uAtmoDrift, uAtmoVolA: atmoUniforms.uAtmoVolA, uAtmoVolB: atmoUniforms.uAtmoVolB, uAtmoVolC: atmoUniforms.uAtmoVolC });
    const defs = (o.lamps ? '#define LAB_LAMPS\n' : '') + (siding ? '#define LAB_SIDING\n' : '');
    if (o.lamps) Object.assign(shader.uniforms, { uLampPos: labUniforms.uLampPos, uLampCol: labUniforms.uLampCol, uLampPow: labUniforms.uLampPow });
    if (siding) shader.uniforms['uSidingColor'] = { value: siding };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}${o.daylight ? '\nattribute float aDay; varying float vLabDay;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}${o.daylight ? '\nvLabDay = aDay;' : ''}`);
    let f = defs + shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`);
    const hasWet = feature === 'asphalt' || feature === 'concrete' || feature === 'lawn';
    f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nfloat labWet = 0.0;`);
    if (FEATURE[feature]) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${FEATURE[feature]}`);
    if (ROUGH[feature] && f.includes('#include <roughnessmap_fragment>')) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${ROUGH[feature]}`);
    if (feature === 'siding' && f.includes('#include <normal_fragment_maps>')) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL_SIDING}`);
    if (o.lamps && hasWet && f.includes('#include <lights_fragment_end>')) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LAMP_SPEC}`);
    if (o.daylight) f = f.replace('#include <common>', '#include <common>\nvarying float vLabDay;').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vLabDay; reflectedLight.indirectSpecular *= vLabDay;');
    if (fog !== 'none') f = f.replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.rgb = ${fog === 'add' ? 'labFogAdd' : 'labFog'}(gl_FragColor.rgb);`);
    shader.fragmentShader = f;
  }) as unknown as Material['onBeforeCompile'];
  m.customProgramCacheKey = () => `lab-${feature}-${fog}-${o.lamps ? 'L' : ''}${o.daylight ? 'D' : ''}`;
  return m;
}

/** Linear fog colour for a given "sky horizon" tone; kept in one place so sky and fog always match. */
export function setFogPreset(name: FogPresetName): void { labUniforms.uFogDensity.value = FOG_PRESETS[name].density; }
