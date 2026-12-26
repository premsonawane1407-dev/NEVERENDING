/**
 * House windows that read as real glass at night: a room behind the pane (interior mapping: a ray from the eye is traced into a box room
 * "behind" a flat quad, so the walls, floor, ceiling and a dark doorway shift with parallax, as in van Dongen's 2007 technique and the
 * cubemap interiors of SimCity (2013), UE4's InteriorCubemap and many open-world games), what hangs in the window (sheer curtains lit from
 * behind, heavy curtains with light leaking at the edges, vinyl blinds), glazing bars, condensation along the bottom of the pane (the edge
 * of a pane is its coldest part, so it fogs first), and a reflection that grows toward grazing angles (Fresnel).
 *
 * A lit room is a warm tungsten lamp (about 2700 K) or a television (about 6000 K: the cold blue-white of a screen seen from outside),
 * whose brightness wanders and changes at a scene cut every 2 to 4 seconds: never more than one change in a second (WCAG 2.3.1), and steady
 * with reduced flashing. Each lit window also throws light outside: a haze glow in the fog around it and, on the ground in front, the pool of
 * light that its lamp casts through the opening, worked out from where the lamp is in the room (so it has the window's shape and bars).
 *
 * Every window carries `aWin` = (seed, width, height, kind): kind 0 is the pane, 1 the haze glow, 2 the pool on the ground (with `aSpill`).
 */
import { AddOperation, AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, MeshBasicMaterial, PlaneGeometry, Vector3, Vector4, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchMaterial } from './materials';

/** Shared by every window: 0..1 brightness of lit rooms (0 = the power is out) and 1 = no television flicker (reduced flashing). */
export const windowUniforms = { uWinGlow: { value: 1 }, uWinCalm: { value: 0 } };

/** Cover in the window: 0 = chosen per window from its seed, 1 sheer curtain, 2 heavy curtain, 3 blind, 4 nothing (bare glass). */
export type WindowCover = 0 | 1 | 2 | 3 | 4;

const COMMON = /* glsl */ `
uniform float uWinGlow, uWinCalm;
// hashes without sin(), which loses precision on large arguments on some GPUs and in software renderers (Dave Hoskins, "Hash without Sine")
float wH(float n){ n = fract(n*0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
float wH2(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float wN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(wH2(i), wH2(i + vec2(1.0, 0.0)), f.x), mix(wH2(i + vec2(0.0, 1.0)), wH2(i + vec2(1.0, 1.0)), f.x), f.y); }
// a television seen from outside: a slow wander and a cut every 2 to 4 s, each eased over a quarter second (one change a second at most)
float wTv(float s){ float t = uTime + s*40.0, per = 2.2 + 1.8*wH(s*3.3), k = floor(t/per), f = fract(t/per);
  float cut = mix(wH(k + s*17.0), wH(k + 1.0 + s*17.0), smoothstep(0.88, 1.0, f));
  return mix(1.0, 0.70 + 0.24*cut + 0.08*wN(vec2(t*0.9, s*11.0)), 1.0 - uWinCalm); }
// the room behind a window of this seed and size, in metres, the window's centre at the origin, out of the house along +z
struct WinRoom { float rw; float rd; float fl; float ce; float ox; float cover; bool cold; vec3 lamp; vec3 lc; float trans; };
WinRoom winRoom(float s, float w, float h, float coverIn, float lit, float light){
  WinRoom r; r.rw = max(w + 0.8, 3.0 + 1.8*wH(s*2.1)); r.rd = 2.8 + 2.4*wH(s*3.7); r.fl = -h*0.5 - 0.8; r.ce = r.fl + 2.45;
  r.ox = (wH(s*4.9) - 0.5)*(r.rw - w - 0.6); r.cold = light > 1.5 || (light < 0.5 && wH(s*7.13) < 0.36);
  float c = coverIn; if (c < 0.5) { float q = wH(s*5.71); c = q < 0.45 ? 1.0 : q < 0.62 ? 3.0 : q < 0.77 ? 2.0 : 4.0; } r.cover = c;
  float side = wH(s*6.7) < 0.5 ? -1.0 : 1.0;
  r.lamp = r.cold ? vec3(side*(r.rw*0.5 - 0.35), r.fl + 0.75, -r.rd*0.45) : vec3(side*r.rw*0.3, r.fl + 1.15, -r.rd*0.75);   // room coordinates
  r.lc = (r.cold ? vec3(0.40, 0.60, 1.0)*1.0*wTv(s) : vec3(1.0, 0.46, 0.14)*0.95) * lit;                                          // ~6000 K screen, ~2700 K bulb
  r.trans = c > 3.5 ? 1.0 : c > 2.5 ? 0.35 : c > 1.5 ? 0.05 : 0.6;                                                                  // how much of the lamp gets out through the cover
  return r; }
// glazing bars: 0 glass, 1 bar
float winBars(vec2 uv, float s, float w, float h){
  float cols = 2.0 + floor(wH(s*15.1)*2.0), rows = h > 1.3 ? 4.0 : 2.0, plain = step(wH(s*15.9), 0.35);
  float dx = abs(fract(uv.x*cols + 0.5) - 0.5)/cols*w, dy = abs(fract(uv.y*rows + 0.5) - 0.5)/rows*h, rail = abs(uv.y - 0.5)*h;
  vec2 px = max(fwidth(uv*vec2(w, h)), vec2(0.002));                                                                    // one pixel, in metres: a bar thinner than that fades instead of breaking up
  float bx = 1.0 - smoothstep(0.012 - px.x*0.5, 0.012 + px.x*0.5, dx), by = 1.0 - smoothstep(0.012 - px.y*0.5, 0.012 + px.y*0.5, dy);
  float b = 1.0 - smoothstep(0.018 - px.y*0.5, 0.018 + px.y*0.5, rail);
  b = max(b, (1.0 - plain)*max(bx, by));
  return b; }
`;

const PANE = /* glsl */ `
uniform vec4 uWinMode;          // x: lit (0..1), y: cover, z: light (0 by seed, 1 lamp, 2 television), w: 1 for the sighting's copy of a pane
uniform sampler2D uSilTex, uHandTex;
uniform vec4 uSil;              // x: her shape (0..1), y: where in the three-pane-wide picture of her, z: her hands on the glass, w: frost over the whole pane
uniform float uPrint;           // hand prints left in the frost
varying vec2 vWinUv; varying vec4 vWin; varying vec3 vWinN;
${COMMON}
vec3 windowShade(out float fres){
  float s = vWin.x, w = vWin.y, h = vWin.z; vec2 uv = vWinUv; float lit = uWinMode.x*uWinGlow;
  WinRoom r = winRoom(s, w, h, uWinMode.y, lit, uWinMode.z);
  vec3 n = normalize(vWinN), t = normalize(cross(vec3(0.0, 1.0, 0.0), n)), V = normalize(vWPos - cameraPosition);
  fres = pow(1.0 - clamp(abs(dot(V, n)), 0.0, 1.0), 5.0);
  vec3 d = vec3(dot(V, t), V.y, min(dot(V, n), -0.05)); d = normalize(d);
  if (abs(d.x) < 1e-4) d.x = 1e-4; if (abs(d.y) < 1e-4) d.y = 1e-4;
  vec3 o = vec3((uv.x - 0.5)*w + r.ox, (uv.y - 0.5)*h, 0.0);
  float tx = ((d.x > 0.0 ? r.rw*0.5 : -r.rw*0.5) - o.x)/d.x, ty = ((d.y > 0.0 ? r.ce : r.fl) - o.y)/d.y, tz = (-r.rd - o.z)/d.z;
  float tm = min(tx, min(ty, tz)); vec3 p = o + d*tm;
  vec3 paint = mix(vec3(0.62, 0.55, 0.46), vec3(0.40, 0.45, 0.43), wH(s*8.3)), alb, N;
  if (tm == tz) { alb = paint; N = vec3(0.0, 0.0, 1.0);
    float dx = (wH(s*6.1) - 0.5)*(r.rw - 1.4); if (abs(p.x - dx) < 0.46 && p.y < r.fl + 2.05) alb = vec3(0.004);    // a doorway on the back wall, into a dark hall
    float fx = (wH(s*6.9) - 0.5)*(r.rw - 1.0); if (abs(p.x - fx) < 0.28 && abs(p.y - (r.fl + 1.55)) < 0.2 && abs(p.x - dx) > 0.75) alb *= 0.35;  // a picture
  } else if (tm == tx) { alb = paint*0.95; N = vec3(-sign(d.x), 0.0, 0.0); }
  else if (d.y < 0.0) { alb = vec3(0.30, 0.21, 0.14)*(0.85 + 0.15*step(0.5, fract(p.x*5.5))); N = vec3(0.0, 1.0, 0.0); }   // floorboards
  else { alb = vec3(0.70, 0.68, 0.64); N = vec3(0.0, -1.0, 0.0); }
  if (tm != ty && p.y < r.fl + 0.1) alb *= 0.55;                                                                          // skirting
  vec3 L = r.lamp - p; float dl = length(L); float E = (0.25 + 0.75*max(dot(N, L/dl), 0.0))/(1.0 + dl*dl*0.3) + 0.16;                                 // the lamp, and light bounced off the other walls
  vec3 street = vec3(0.006, 0.007, 0.010);                                                                                // moon and street light falling on the pane from outside
  vec3 amb = street*0.35*(1.0 + 3.0*exp(p.z*1.5));                                                                        // what of it gets into an unlit room: next to nothing beyond the sill
  vec3 room = alb*(r.lc*E + amb);
  // one piece of furniture between the window and the back wall: a sofa or an armchair, backlit
  float zf = -r.rd*(0.45 + 0.2*wH(s*9.1)), tf = (zf - o.z)/d.z;
  if (tf < tm) { vec3 q = o + d*tf; float fx = (wH(s*9.7) - 0.5)*(r.rw - 2.0), hw = wH(s*10.3) < 0.5 ? 0.95 : 0.42, ax = abs(q.x - fx), y = q.y - r.fl;
    float shape = step(ax, hw)*step(y, ax < hw - 0.16 ? 0.86 : 0.62)*step(0.0, y);
    if (shape > 0.5) { vec3 Lf = r.lamp - q; float df = length(Lf); room = vec3(0.10, 0.08, 0.07)*(r.lc*(0.08 + 0.4*max(Lf.z/df, 0.0))/(1.0 + df*df*0.55) + amb); } }
  // the lampshade, where the ray passes it
  if (!r.cold) { float tc = dot(r.lamp - o, d); if (tc > 0.0 && tc < tm) { float dc = length(o + d*tc - r.lamp); room = mix(room, r.lc*vec3(1.6, 1.3, 1.0), smoothstep(0.2, 0.15, dc)); } }
  // how strongly the lamp lights the back of whatever hangs in the window
  vec3 C = vec3(o.xy, -0.12), Lc = r.lamp - C; float dcur = length(Lc), Ec = (0.3 + 0.7*max(-Lc.z/dcur, 0.0))/(1.0 + dcur*dcur*0.45) + 0.06;
  vec3 glow = r.lc*Ec;
  // her, between the lamp and the window (the sighting only): a hard shape in the room, a softer shadow on a curtain
  float her = uSil.x > 0.0 ? texture2D(uSilTex, vec2(uv.x/3.0 + uSil.y, uv.y)).a*uSil.x : 0.0;
  float herSoft = uSil.x > 0.0 ? texture2D(uSilTex, vec2(uv.x/3.0 + uSil.y, uv.y), 2.5).a*uSil.x : 0.0;
  room *= 1.0 - 0.96*her;
  vec3 col = room;
  vec3 fabric = mix(vec3(0.92, 0.88, 0.80), vec3(0.80, 0.84, 0.86), wH(s*11.1));
  if (r.cover < 1.5) {                                                                                                     // sheer curtain
    float parted = step(wH(s*12.7), 0.45)*(1.0 - uWinMode.w), gap = 0.13*w*parted, ax = abs(o.x - r.ox);
    float fold = 0.55 + 0.45*sin(o.x*26.0 + wN(vec2(o.x*5.0, s*30.0))*3.5)*(1.0 - clamp(fwidth(o.x*26.0) - 0.5, 0.0, 1.0)), bunch = parted*smoothstep(gap + 0.35, gap, ax);
    float op = clamp(0.52 + 0.35*bunch, 0.0, 0.95)*step(gap, ax)*step(-h*0.5 + 0.05, o.y);
    vec3 lightThrough = glow*fabric*fold*(1.0 - 0.95*herSoft)*0.85 + fabric*street*1.4;
    col = mix(room, mix(room*0.5 + glow*0.35*(1.0 - 0.9*herSoft), lightThrough, 0.75), op);
  } else if (r.cover < 2.5) {                                                                                              // heavy curtain: light only at its edges
    float ax = abs(o.x - r.ox), leak = (1.0 - smoothstep(0.0, 0.012, ax)) + (1.0 - smoothstep(0.0, 0.03, abs(o.y - h*0.5)))*0.6;
    col = vec3(0.12, 0.09, 0.08)*(street*0.8 + glow*0.03) + glow*leak*0.7*(1.0 - herSoft);
  } else if (r.cover < 3.5) {                                                                                              // vinyl blind: slats glow, light between them
    float k = floor(o.y/0.05), f = fract(o.y/0.05), missing = step(wH(k + s*50.0), 0.05);
    float open = max(step(f, 0.16), missing);
    vec3 slat = fabric*0.8*(glow*0.32*(1.0 - 0.9*herSoft) + street*1.2)*(0.8 + 0.2*f);
    col = mix(mix(slat, room, open), mix(slat, room, 0.18), clamp(fwidth(o.y/0.05)*2.0 - 0.5, 0.0, 1.0));             // far away: the slats' average
  }
  // condensation: along the bottom of the pane, more on cold glass with a warm, damp room behind it
  float cond = (r.cold ? 0.85 : 0.0) + step(wH(s*13.3), 0.3)*0.7;
  float F = clamp(smoothstep(0.3, 0.0, uv.y + (wN(o.xy*9.0) - 0.5)*0.18)*cond + uSil.w*(0.78 + 0.22*wN(o.xy*14.0)), 0.0, 1.0);
  float hands = uSil.z > 0.0 ? texture2D(uHandTex, uv).a*uSil.z : 0.0, warm = texture2D(uHandTex, uv, 3.0).a*max(uSil.z, uPrint);
  F *= 1.0 - 0.85*clamp(warm*1.6 + texture2D(uHandTex, uv).a*uPrint, 0.0, 1.0);                                            // a warm hand clears the fog it touches, and the print stays
  vec3 frost = (glow*r.trans*(0.55 + 0.6*uSil.w) + street*1.2)*(1.0 - 0.8*texture2D(uSilTex, vec2(uv.x/3.0 + uSil.y, uv.y), 2.0).a*uSil.x*uSil.w);   // a fogged pane glows with the room's light; she, close behind it, a soft dark shape
  frost *= 0.85 + 0.3*step(0.94, wN(o.xy*140.0))*(1.0 - clamp(fwidth(o.x*140.0) - 0.5, 0.0, 1.0)) + 0.018*clamp(fwidth(o.x*140.0) - 0.5, 0.0, 1.0);                                                                       // droplets
  col = mix(col, frost, F);
  float rim = 4.0*hands*(1.0 - hands);                                                                                  // light through the edges of the fingers
  col = mix(col, vec3(0.012, 0.009, 0.008) + glow*vec3(0.30, 0.10, 0.07)*0.5, hands) + glow*vec3(0.6, 0.2, 0.12)*rim*0.35;
  // rain on the outside of the glass (atmosphere/Weather.ts): beads that cling, each catching the room's light like a small lens, with a dark
  // rim, and now and then one that runs down leaving a wet trail; far off, only a soft scatter of light over the pane
  if (uRain > 0.01 && uWinMode.w < 0.5) {
    vec2 g = o.xy*vec2(36.0, 30.0), id = floor(g), f = fract(g) - 0.5; float present = step(wH2(id + s*13.0), uRain*0.6);
    vec2 off = (vec2(wH2(id*1.7 + 3.0), wH2(id*2.3 + 9.0)) - 0.5)*0.45; float rad = 0.16 + 0.2*wH2(id*3.1 + 1.0), dd = length((f - off)*vec2(1.0, 0.85))/rad;
    float lx = o.x*14.0 + s*31.0, lane = floor(lx), fl = fract(lx) - 0.5, runs = step(wH(lane*1.37 + s*5.0), uRain*0.3);
    float yy = fract(o.y/max(h, 0.3) - uTime*(0.10 + 0.18*wH(lane*2.1)) + wH(lane*3.3)), head = runs*(1.0 - smoothstep(0.6, 1.0, length(vec2(fl*3.2, (yy - 0.08)*22.0))));
    float trail = runs*step(0.08, yy)*(1.0 - smoothstep(0.08, 0.5, yy))*(1.0 - smoothstep(0.05, 0.12, abs(fl)))*0.5;
    float bead = max(present*(1.0 - smoothstep(0.75, 1.0, dd)), head), rimD = present*smoothstep(0.6, 0.95, dd)*(1.0 - smoothstep(0.95, 1.05, dd));
    float far = clamp(fwidth(g.x)*1.5 - 0.5, 0.0, 1.0);                                                                // (beads smaller than a pixel: their average)
    vec3 lens = glow*0.55 + street*2.0;
    col = mix(mix(col, lens, bead*0.55)*(1.0 - 0.45*rimD) + lens*trail*0.25, col*(1.0 + 0.10*uRain) + lens*0.04*uRain, far);
  }
  // the reveal (the wall's thickness) shades the edges, glazing bars in front of it all, a little dirt on the glass
  float e = min(min(uv.x, 1.0 - uv.x)*w, min(uv.y, 1.0 - uv.y)*h);
  col *= mix(0.55, 1.0, smoothstep(0.0, 0.07, e)) * (0.92 + 0.08*wN(o.xy*3.0 + s*40.0));
  col = mix(col, vec3(0.012, 0.012, 0.011) + street*0.6 + glow*0.012, winBars(uv, s, w, h));
  return col; }
`;

const SPILL = /* glsl */ `
varying vec2 vWinUv; varying vec4 vWin; varying vec4 vSpill;
${COMMON}
vec3 spillShade(){
  float s = vWin.x, w = vWin.y, h = vWin.z; WinRoom r = winRoom(s, w, h, 0.0, uWinGlow, 0.0);
  vec3 c = r.lc*r.trans;
  if (vWin.w < 1.5) {                                                                                                     // haze: the fog lit around the window
    vec2 q = (vWinUv - 0.5)*vec2(vSpill.z, vSpill.w) - vec2(0.0, 0.1*h); vec2 e = max(abs(q) - vec2(w, h)*0.5, 0.0); float dist = length(e);
    float k = 0.16*exp(-dist/0.3) + 0.055*exp(-dist/1.0); k *= smoothstep(0.5, 0.3, length(vWinUv - 0.5));
    return c*k*clamp(uFogDensity*45.0, 0.35, 1.6); }
  // the pool on the ground: is the lamp seen through the opening from this point on the ground?
  float gx = (vWinUv.x - 0.5)*vSpill.z, gz = vWinUv.y*vSpill.w, wy = vSpill.y;
  vec3 Lw = vec3(r.lamp.x - r.ox, r.lamp.y + wy, r.lamp.z);                                                               // the lamp relative to the window's foot on the ground, height above it
  float k = -Lw.z/(gz - Lw.z); vec2 hit = vec2(Lw.x + (gx - Lw.x)*k, Lw.y*(1.0 - k)) - vec2(0.0, wy);                    // where the ray from the lamp crosses the wall plane, window-relative
  vec2 uv = hit/vec2(w, h) + 0.5; float inside = step(0.0, uv.x)*step(uv.x, 1.0)*step(0.0, uv.y)*step(uv.y, 1.0);
  float soft = smoothstep(0.0, 0.04, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  vec3 G = vec3(gx, 0.0, gz) - Lw; float dd = dot(G, G), cosg = -G.y/sqrt(dd);
  float E = inside*soft*(1.0 - winBars(uv, s, w, h))*cosg/(1.0 + dd*0.18);
  return c*E*3.4*smoothstep(1.0, 0.8, vWinUv.y)*smoothstep(0.0, 0.05, vWinUv.y); }
`;

interface ShaderLike { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }
function wrap<T extends Material>(m: T, key: string, f: (s: ShaderLike) => void): T {
  const prev = m.onBeforeCompile, k = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = ((s: ShaderLike, r: unknown) => { (prev as unknown as (s: ShaderLike, r: unknown) => void).call(m, s, r); f(s); }) as unknown as Material['onBeforeCompile'];
  m.customProgramCacheKey = () => `${k()}-${key}`; return m;
}
const VERT_PARS = 'attribute vec4 aWin; attribute vec4 aSpill; varying vec2 vWinUv; varying vec4 vWin; varying vec3 vWinN; varying vec4 vSpill;';
const VERT_BODY = 'vWinUv = uv; vWin = aWin; vSpill = aSpill; vWinN = normalize(mat3(modelMatrix)*normal);';
function vertex(s: ShaderLike): void { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}`); }

/** The per-material controls of a pane (the sighting's copy changes them every frame). */
export interface PaneUniforms { uWinMode: { value: Vector4 }; uSil: { value: Vector4 }; uPrint: { value: number }; uSilTex: { value: Texture | null }; uHandTex: { value: Texture | null } }
export interface PaneOptions { lit: number; cover: WindowCover; env: Texture | null; /** drawn over a pane that is already there */ over?: boolean; /** 1 a lamp, 2 a television, 0 chosen by the seed */ light?: 0 | 1 | 2; /** a sighting's copy, drawn just in front of a real pane: the picture of her and of her hands */ sil?: Texture; hands?: Texture }

/** The glass of a window: one material per cover and lit state, shared by every house that uses it. */
export function windowPaneMaterial(o: PaneOptions): MeshBasicMaterial & { userData: { win: PaneUniforms } } {
  const over = !!o.sil || !!o.over;
  const m = patchMaterial(new MeshBasicMaterial({ color: 0xffffff, envMap: o.env, combine: AddOperation, reflectivity: 0.3, polygonOffset: over, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), { feature: 'none', fog: 'normal' });
  const u: PaneUniforms = { uWinMode: { value: new Vector4(o.lit, o.cover, o.light ?? 0, o.sil ? 1 : 0) }, uSil: { value: new Vector4(0, 1 / 3, 0, 0) }, uPrint: { value: 0 }, uSilTex: { value: o.sil ?? null }, uHandTex: { value: o.hands ?? null } };
  m.userData['win'] = u;
  return wrap(m, 'winpane', (s) => {
    Object.assign(s.uniforms, windowUniforms, u); vertex(s);
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n${PANE}`)
      .replace('#include <map_fragment>', 'float winFres = 0.0; diffuseColor.rgb = windowShade(winFres);')
      .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\nspecularStrength = 0.15 + 2.0*winFres;');                // reflection ~4 % head-on, much more at a glance
  }) as MeshBasicMaterial & { userData: { win: PaneUniforms } };
}

/** Light that a lit window throws outside (the haze and the ground pool): additive, never writes depth. */
export function windowSpillMaterial(): MeshBasicMaterial {
  const m = patchMaterial(new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { feature: 'none', fog: 'add' });
  return wrap(m, 'winspill', (s) => {
    Object.assign(s.uniforms, windowUniforms); vertex(s);
    s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n${SPILL}`).replace('#include <map_fragment>', 'diffuseColor.rgb = spillShade();');
  });
}

/** A window's seed from the house's own seed and the window's index (does not touch the house's random sequence). */
export function windowSeed(houseSeed: number, i: number): number { const x = Math.sin(houseSeed * 12.9898 + i * 78.233) * 43758.5453; return x - Math.floor(x); }

/** Mark a pane's geometry (a plane in the window's own frame, before it is placed) with its seed and size. */
export function tagPane(g: BufferGeometry, seed: number, w: number, h: number): BufferGeometry {
  const n = g.getAttribute('position').count, a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([seed, w, h, 0], i * 4);
  g.setAttribute('aWin', new Float32BufferAttribute(a, 4)); g.setAttribute('aSpill', new Float32BufferAttribute(b, 4)); return g;
}

/** Shift every window's seed in a merged copy, so that two copies of the same house on a street do not show the same rooms. */
export function reseed(g: BufferGeometry, by: number): void { const a = g.getAttribute('aWin'); if (!a) return; for (let i = 0; i < a.count; i++) { const v = a.getX(i) + by; a.setX(i, v - Math.floor(v)); } }

export interface SpillWindow { x: number; y: number; z: number; w: number; h: number; ry: number; seed: number }
/** The pool of light on the ground in front of each lit window, in the house's own frame (ground at y = 0 there). (A haze card around the window was taken out: it read as a glow painted on the wall.) */
export function windowSpillGeometry(list: SpillWindow[]): BufferGeometry | null {
  const parts: BufferGeometry[] = [], m = new Matrix4(), out = new Vector3();
  for (const w of list) {
    const put = (g: BufferGeometry, kind: number, X: number, Z: number, ground: boolean): void => {
      const n = g.getAttribute('position').count, a = new Float32Array(n * 4), b = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { a.set([w.seed, w.w, w.h, kind], i * 4); b.set([kind, w.y, X, Z], i * 4); }
      g.setAttribute('aWin', new Float32BufferAttribute(a, 4)); g.setAttribute('aSpill', new Float32BufferAttribute(b, 4));
      if (ground) { g.rotateX(Math.PI / 2); g.translate(0, 0.03, Z / 2); } else g.translate(0, -0.1 * w.h, 0.06);   // the pool lies on the ground out from the wall; the haze hangs just off it
      m.makeRotationY(w.ry); g.applyMatrix4(m); out.set(w.x, ground ? 0 : w.y, w.z); g.translate(out.x, out.y, out.z); parts.push(g);
    };
    const X = w.w * 2.6 + 1.2, Z = Math.min(7, 2.2 + w.y * 1.2); put(new PlaneGeometry(X, Z).toNonIndexed(), 2, X, Z, true);
  }
  if (!parts.length) return null; const g = mergeGeometries(parts, false); for (const p of parts) p.dispose(); return g;
}
