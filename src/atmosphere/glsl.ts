import { ATMO_LIGHTS, ATMO_VOLS } from './uniforms';

/**
 * Shared GLSL. `ATMO_FIELD` (the medium) is pasted into every patched world material AND the ray-march, so fog density and beam visibility use the
 * same function of position. `ATMO_LIGHTS_GLSL` (light evaluation, phase function, shadow taps) is shared by the ray-march and the dust motes.
 */
export const ATMO_FIELD = /* glsl */ `
#define ATMO_VOLS ${ATMO_VOLS}
uniform vec4 uAtmoBase; uniform vec3 uAtmoDrift;
uniform vec4 uAtmoVolA[ATMO_VOLS]; uniform vec4 uAtmoVolB[ATMO_VOLS]; uniform vec4 uAtmoVolC[ATMO_VOLS];
float gAtmoN = 0.5;   // the last density-noise sample (0..1): the dust of the ray-march reuses it instead of paying for a second noise
float atmoHash(vec3 p){ p = fract(p*vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y)*p.z); }
float atmoNoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(atmoHash(i), atmoHash(i + vec3(1,0,0)), f.x), mix(atmoHash(i + vec3(0,1,0)), atmoHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(atmoHash(i + vec3(0,0,1)), atmoHash(i + vec3(1,0,1)), f.x), mix(atmoHash(i + vec3(0,1,1)), atmoHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float atmoVolumeWeight(int i, vec3 p){
  vec3 d = p - uAtmoVolA[i].xyz; vec3 h = uAtmoVolB[i].xyz; float sd;
  if (uAtmoVolA[i].w > 0.5) sd = max(length(d.xz) - h.x, abs(d.y) - h.y);
  else { vec3 q = abs(d) - h; sd = length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
  return 1.0 - smoothstep(-uAtmoVolB[i].w, 0.0, sd);
}
/** extinction multiplier of the medium at p: 1 = the preset's fog density, <1 clearer, >1 mistier */
float atmoDensityMul(vec3 p){
  float m = uAtmoBase.x;
  for (int i = 0; i < ATMO_VOLS; i++) { float g = uAtmoVolC[i].x; if (g <= 0.0) continue; m *= mix(1.0, g, atmoVolumeWeight(i, p)); }
  if (uAtmoBase.y > 0.0) {
    vec3 q = p * uAtmoBase.z + uAtmoDrift;
    float n = atmoNoise3(q); gAtmoN = n;               // one octave: the 6 m detail of a second one was invisible and cost 2x per fragment
    m *= max(0.0, 1.0 + uAtmoBase.y * (n * 2.0 - 1.0) * 0.85);
  }
  return m;
}
`;

export const ATMO_LIGHTS_GLSL = /* glsl */ `
#define ATMO_LIGHTS ${ATMO_LIGHTS}
uniform vec4 uLP[ATMO_LIGHTS]; uniform vec4 uLD[ATMO_LIGHTS]; uniform vec4 uLC[ATMO_LIGHTS]; uniform vec4 uLK[ATMO_LIGHTS]; uniform vec4 uLS[ATMO_LIGHTS];
uniform vec3 uSunDir; uniform vec4 uSunCol; uniform mat4 uSpotMat; uniform mat4 uSunMat; uniform vec4 uShadowCfg; uniform float uTyndall;
uniform sampler2DShadow uSpotShadow; uniform sampler2DShadow uSunShadow;

float atmoHG(float c, float g){ float g2 = g*g; return (1.0 - g2) / (12.566370614 * pow(max(1.0 + g2 - 2.0*g*c, 1e-3), 1.5)); }
/** Tyndall-like colour: light scattered sideways / backwards by fine particles is slightly bluer, forward-scattered light stays warm. */
vec3 atmoTint(float cs){ float s = 1.0 - smoothstep(-0.35, 0.75, cs); return mix(vec3(1.0), mix(vec3(1.05, 0.99, 0.91), vec3(0.88, 0.97, 1.13), s), uTyndall); }

float atmoSpotShadowAt(vec3 p){
  if (uShadowCfg.x < 0.5) return 1.0;
  vec4 sc = uSpotMat * vec4(p, 1.0); if (sc.w <= 0.0) return 1.0;
  sc.xyz /= sc.w;
  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 1.0;
  return texture(uSpotShadow, vec3(sc.xy, sc.z + uShadowCfg.z));
}
float atmoSunShadowAt(vec3 p){
  vec4 sc = uSunMat * vec4(p, 1.0); sc.xyz /= sc.w;
  float e = min(min(sc.x, 1.0 - sc.x), min(sc.y, 1.0 - sc.y));
  float fade = smoothstep(0.0, 0.14, e) * step(sc.z, 1.0);
  if (fade <= 0.0) return 0.0;
  return texture(uSunShadow, vec3(sc.xy, sc.z + uShadowCfg.w)) * fade;
}

/** Light scattered toward the viewer at p from slot i. v = unit view ray (camera -> p). Includes cone, range window, distance falloff, phase and Tyndall tint; no medium density. */
vec3 atmoSlot(int i, vec3 p, vec3 v, float sigma, bool shadow){
  vec4 c = uLC[i]; if (c.a <= 0.001) return vec3(0.0);
  vec4 lp = uLP[i]; vec3 dv = p - lp.xyz; float d2 = dot(dv, dv); float rng = lp.w;
  if (d2 > rng*rng) return vec3(0.0);
  float d = sqrt(d2); vec3 l = dv / max(d, 1e-4);
  vec4 ld = uLD[i]; vec4 k = uLK[i]; vec4 s = uLS[i];
  float cc = dot(ld.xyz, l);
  float cone = clamp((cc - ld.w) * k.x, 0.0, 1.0);
#ifdef ATMO_TORCH_AIR
  // The torch's haze as the ray-march draws it (slot 0). The eye is just behind the lens and barely off the axis, so the lit air is seen almost end-on. Drawn with the lit cone's own angle that was a pale
  // disc with straight flanks: the cone's two silhouette lines. So the haze cone is wider than the lit one (the line from the lens back to the eye then lies inside it, and a cone seen from there has no
  // side edges), and squared, so it fades from the middle all the way out.
  if (i == 0) { float rim = 1.0 - (1.0 - ld.w) * 2.5; cone = clamp((cc - rim) / (1.0 / k.x + ld.w - rim), 0.0, 1.0); }
  cone *= cone * (i == 0 ? 1.0 : 3.0 - 2.0*cone);
#else
  cone = cone*cone*(3.0 - 2.0*cone);
#endif
  if (s.x > 0.0) cone = max(cone, s.x * clamp((cc - s.y) / max(ld.w - s.y, 1e-3), 0.0, 1.0));
#ifdef ATMO_TORCH_AIR
  // Three times the light, so what the torch is on brightens through the fog as it used to. And none of it right at the lens (in from 0.3 m, full from 2.5 m): there the cone is thinner than a march
  // step, so it came out as a dithered point running back to the torch.
  if (i == 0) cone *= 3.0 * clamp((d - 0.3) * 0.45, 0.0, 1.0);
#endif
  if (cone <= 0.0) return vec3(0.0);
  float win = 1.0 - d2/(rng*rng); win *= win;
  float att = 1.0 / pow(d2 + k.w*k.w, 0.5*k.z);
  float cs = -dot(l, v);
  float ph = mix(atmoHG(cs, k.y), 0.0795775, s.z);
  float vis = (shadow && i == 0) ? atmoSpotShadowAt(p) : 1.0;
  float lt = exp(-sigma * d * 0.6);
  return c.rgb * (c.a * cone * win * att * ph * vis * lt) * atmoTint(cs);
}
vec3 atmoSun(vec3 p, vec3 v, bool shadow){
  if (uSunCol.r + uSunCol.g + uSunCol.b <= 0.0) return vec3(0.0);
  float cs = dot(uSunDir, v);
  float vis = (shadow && uShadowCfg.y > 0.5) ? atmoSunShadowAt(p) : 0.0;
  return uSunCol.rgb * (atmoHG(cs, uSunCol.a) * vis) * atmoTint(cs);
}
`;
