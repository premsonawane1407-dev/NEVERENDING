/**
 * How a character is lit and shaded in the dark street. Presentation only: it rewrites the character material's shader (chained after the street's fog patch and the
 * soft-tissue patch), it does not touch the street's lights or the flashlight.
 *
 * What it fixes (measured on the first stills): the torch is a 150 cd spot, so skin that faces it at 1.6 to 4 m receives ~2 (linear, before exposure); the filmic
 * curve then clips it to pale pink and the hair and dress turn white. Away from the beam she was near-black, with nothing to separate her from the fog.
 *
 *  0. torch gain: the spot lights are scaled down on the character (an exposure cut on the hot spot, see `torch`);
 *  1. highlight shoulder: a ratio-preserving logarithmic roll-off on the lit radiance (driven by the brightest channel), so the hot spot keeps its colour and its shading instead of clipping (the street's auto-exposure runs high: anything above ~0.3 scene-linear reads as white);
 *  2. cool ambient fill (sky above, dark ground below) and a faint cool rim at grazing angles: the unlit side keeps its form, the silhouette separates from the fog;
 *  3. skin: diffuse wrap with a red bleed at the terminator (light scattering through flesh), a lower roughness than the flat 0.78 of the bake;
 *  4. wet blood: the bake has one roughness for everything; saturated red on skin is found in the colour and made glossy, so the torch glints on it;
 *  5. hair: a lower roughness (a sheen under the torch) instead of the dull flat bake, and darkened (`hairShade`) above the shoulders;
 *  6. sweat: a damp film on the skin in uneven patches, beads, and thin runs down the neck and chest. All of it is computed from the bind-pose position, so it
 *     stays on the skin as she moves and needs no texture; beads fade out once they are smaller than a pixel. The face takes much less (`faceSweat`): fear sweat on a
 *     face shows as a thin sheen with a few beads at the forehead and temples, not beads all over the cheeks (see docs/CHARACTER_REALISM/LIGHTING_AND_MATERIALS.md).
 * Skin / blood / hair are classified per pixel from the baked base colour (same thresholds idea as tools/characters/retopo.mjs), so every state works with no extra texture.
 */
import { Color, ShaderChunk, Vector3, type Material, type MeshStandardMaterial } from 'three';

export interface LookParams {
  /** cool ambient fill, scene-linear radiance multiplier on the albedo (0 = none) */ fill: number;
  /** colour of the fill from above and from below (linear) */ sky: [number, number, number]; ground: [number, number, number];
  /** cool rim at grazing angles, scene-linear radiance */ rim: number; rimColor: [number, number, number];
  /** gain on the spot lights (the torch) as they light this character: an exposure cut, because the torch is 20 to 100 times brighter than the dusk on a surface that faces it */ torch: number;
  /** the shoulder: radiance below `knee` is untouched, above it grows only logarithmically, `room` being the scale of that log (smaller = harder squeeze) */ knee: number; room: number;
  /** diffuse wrap on skin (0 = Lambert, 0.5 = soft) and the colour of the wrapped-around light */ wrap: number; bleed: [number, number, number];
  /** roughness of skin, wet blood and hair (the bake gives 0.78 to everything) */ skinRough: number; bloodRough: number; hairRough: number;
  /** how sweaty the skin is (0 dry .. 1 running with it) */ sweat: number;
  /** how much of that the face keeps (1 = as much as the body): a light sheen, beads only at the forehead and temples */ faceSweat: number;
  /** the hair's colour as baked is 1; lower is darker */ hairShade: number;
  /** debug: 1 skin, 2 blood, 3 hair shown as colour */ debug: number;
}
export const DEFAULT_LOOK: LookParams = {
  torch: 0.2, fill: 1.3, sky: [0.050, 0.068, 0.100], ground: [0.016, 0.018, 0.022], rim: 0.14, rimColor: [0.36, 0.48, 0.74], knee: 0.20, room: 0.30,
  wrap: 0.4, bleed: [1.0, 0.42, 0.30], skinRough: 0.52, bloodRough: 0.2, hairRough: 0.5, sweat: 1, faceSweat: 0.3, hairShade: 0.26, debug: 0,
};

const KEY = 'charLook';
export interface LookHandle { params: LookParams; sync(): void }

/** One value for every character material: how much of the cool fill and rim survives the time of day (1 = dusk, ~0 = a blackout: she must not glow in the dark). */
const ENV_AMBIENT = { value: 1 }; let envBase = 1, indoor = 1;
export function setCharacterLookEnvironment(ambient: number): void { envBase = Math.max(0, ambient); ENV_AMBIENT.value = envBase * indoor; }
export function characterLookEnvironment(): number { return envBase; }
/** Inside a house the sky's light reaches the characters only through the windows (src/gameplay/GameplayHost.ts eases this, 1 outdoors). */
export function setCharacterIndoorLight(k: number): void { indoor = Math.max(0, Math.min(1, k)); ENV_AMBIENT.value = envBase * indoor; }

/** Apply the look to a (shared, already street-patched) character material. Returns a handle to tune the values live. */
export function applyCharacterLook(material: MeshStandardMaterial, params: Partial<LookParams> = {}): LookHandle {
  const p: LookParams = { ...DEFAULT_LOOK, ...params };
  const u = {
    uCharTorch: { value: 1 }, uCharFill: { value: 0 }, uCharSky: { value: new Color() }, uCharGround: { value: new Color() }, uCharRim: { value: new Color() }, uCharKnee: { value: 0 }, uCharRoom: { value: 0 },
    uCharEnv: ENV_AMBIENT, uCharWrap: { value: 0 }, uCharBleed: { value: new Color() }, uCharRough: { value: new Vector3() }, uCharSweat: { value: 0 }, uCharFaceSweat: { value: 1 }, uCharHairShade: { value: 1 }, uCharDebug: { value: 0 },
  };
  const sync = (): void => {
    u.uCharTorch.value = p.torch; u.uCharFill.value = p.fill; u.uCharSky.value.setRGB(...p.sky); u.uCharGround.value.setRGB(...p.ground); u.uCharRim.value.setRGB(...p.rimColor).multiplyScalar(p.rim);
    u.uCharKnee.value = p.knee; u.uCharRoom.value = p.room; u.uCharWrap.value = p.wrap; u.uCharBleed.value.setRGB(...p.bleed); u.uCharRough.value.set(p.skinRough, p.bloodRough, p.hairRough); u.uCharSweat.value = p.sweat; u.uCharFaceSweat.value = p.faceSweat; u.uCharHairShade.value = p.hairShade; u.uCharDebug.value = p.debug;
  };
  sync();
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = `varying vec3 vSweatPos;\n${shader.vertexShader.replace('void main() {', 'void main() {\n\tvSweatPos = position;')}`;   // where on her body, in the bind pose
    let f = shader.fragmentShader;
    f = f.replace('#include <common>', `#include <common>\n${PARS}`);
    // wrapped diffuse for skin: the light that would stop at the terminator keeps going, reddened
    const phys = ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', DIRECT_DIFFUSE);
    if (phys === ShaderChunk.lights_physical_pars_fragment) throw new Error('CharacterLook: three changed lights_physical_pars_fragment, update the patch');
    f = f.replace('#include <lights_physical_pars_fragment>', `float labSkin = 0.0, labBlood = 0.0, labHair = 0.0;\n${phys}`);
    const lfb = ShaderChunk.lights_fragment_begin.replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight );\n\t\tdirectLight.color *= uCharTorch;');
    if (lfb === ShaderChunk.lights_fragment_begin) throw new Error('CharacterLook: three changed lights_fragment_begin, update the patch');
    f = f.replace('#include <lights_fragment_begin>', lfb);
    f = f.replace('#include <map_fragment>', `#include <map_fragment>\n${CLASSIFY}\n${SWEAT}`);
    f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BEADS}`);
    f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${ROUGHNESS}`);
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FILL_RIM}`);
    f = f.replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `vec3 outgoingLight = labKnee( totalDiffuse + totalSpecular + totalEmissiveRadiance );`);
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `${key()}-${KEY}`; material.needsUpdate = true;
  (material as Material & { userData: Record<string, unknown> }).userData[KEY] = { params: p, sync };
  return { params: p, sync };
}

const PARS = /* glsl */ `
uniform float uCharTorch, uCharEnv, uCharFill, uCharKnee, uCharRoom, uCharWrap, uCharDebug; uniform vec3 uCharSky, uCharGround, uCharRim, uCharBleed, uCharRough;
uniform float uCharSweat, uCharFaceSweat, uCharHairShade; varying vec3 vSweatPos;
#ifndef USE_NORMALMAP_OBJECTSPACE
uniform mat3 normalMatrix;
#endif
float labSweat = 0.0, labBead = 0.0, labRun = 0.0; vec3 labTilt = vec3(0.0);
float labHash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.11, 0.23, 0.37)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float labNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(labHash(i), labHash(i + vec3(1,0,0)), f.x), mix(labHash(i + vec3(0,1,0)), labHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(labHash(i + vec3(0,0,1)), labHash(i + vec3(1,0,1)), f.x), mix(labHash(i + vec3(0,1,1)), labHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
// at most one bead to a cell of \`cell\` metres: the height of its dome here (0..1), and which way the dome leans
float labDrop(vec3 p, float cell, out vec3 tilt){ tilt = vec3(0.0); vec3 q = p / cell, i = floor(q); if (labHash(i + 7.1) > 0.45) return 0.0; float r = 0.17 + 0.2 * labHash(i + 3.7);
  vec3 d = (fract(q) - (vec3(labHash(i + 1.3), labHash(i + 5.9), labHash(i + 9.2)) * (1.0 - 2.0 * r) + r)) / r; d.y *= 0.72; float k = dot(d, d); if (k >= 1.0) return 0.0; tilt = d; return sqrt(1.0 - k); }
vec3 labCharHsv(vec3 c){ vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); return vec3(abs(q.z + (q.w - q.y)/(6.0*d + 1e-10)), d/(q.x + 1e-10), q.x); }
// ratio-preserving logarithmic shoulder on scene-linear radiance, driven by the BRIGHTEST channel: a dark red dress has little luminance but a huge red channel, and it is that channel the filmic curve clips to pink.
// Lit skin spans two decades of torch intensity (1.6 m to 9 m, facing it to grazing) and has to keep its shading across all of them.
vec3 labKnee(vec3 c){
  float l = max(c.r, max(c.g, c.b)); if (l <= uCharKnee) return c;
  float m = uCharKnee + uCharRoom * log(1.0 + (l - uCharKnee)/uCharRoom); return c * (m / l);
}
`;
const DIRECT_DIFFUSE = /* glsl */ `
	vec3 diffIrr = irradiance;
	if ( labSkin > 0.0 && uCharWrap > 0.0 ) { float nl = dot( geometryNormal, directLight.direction ); float w = uCharWrap * labSkin; float wrapped = saturate( ( nl + w ) / ( 1.0 + w ) ); diffIrr += max( wrapped - dotNL, 0.0 ) * directLight.color * uCharBleed; }
	reflectedLight.directDiffuse += diffIrr * diffuseBRDF * ( 1.0 - F );`;
const CLASSIFY = /* glsl */ `
{
  vec3 hsv = labCharHsv(pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0/2.2)));
  float hd = min(hsv.x, 1.0 - hsv.x);                                              // distance from red on the hue circle (0..0.5)
  float skinHue = 1.0 - smoothstep(0.07, 0.14, hd);
  float skin = skinHue * smoothstep(0.08, 0.15, hsv.y) * (1.0 - smoothstep(0.50, 0.66, hsv.y)) * smoothstep(0.38, 0.50, hsv.z);
  float blood = (1.0 - smoothstep(0.03, 0.07, hd)) * smoothstep(0.62, 0.84, hsv.y) * smoothstep(0.22, 0.42, hsv.z) * (1.0 - skin);
  float hair = (1.0 - skin) * (1.0 - blood) * (1.0 - smoothstep(0.24, 0.34, hsv.z)) * (1.0 - smoothstep(0.34, 0.46, hsv.y));
  labSkin = skin; labBlood = blood; labHair = hair;
  float head = smoothstep(1.08, 1.18, vSweatPos.y);                                   // the hair, down to where it hangs on the chest
  labHair = max(labHair, head * (1.0 - smoothstep(0.34, 0.46, hsv.z)) * (1.0 - skin) * (1.0 - blood));   // (its lighter strands too)
  diffuseColor.rgb *= mix(1.0, uCharHairShade, labHair * head);
  diffuseColor.rgb *= 1.0 - 0.22 * blood;                                           // wet blood is darker than dry
}`;
const ROUGHNESS = /* glsl */ `
roughnessFactor = mix(roughnessFactor, uCharRough.x, labSkin); roughnessFactor = mix(roughnessFactor, uCharRough.y, labBlood); roughnessFactor = mix(roughnessFactor, uCharRough.z, labHair);
roughnessFactor = mix(roughnessFactor, 0.27, labSweat); roughnessFactor = mix(roughnessFactor, 0.12, labRun); roughnessFactor = mix(roughnessFactor, 0.1, smoothstep(0.0, 0.4, labBead));`;
const SWEAT = /* glsl */ `
{
  float px = length(fwidth(vSweatPos));                                             // metres to a pixel (taken outside the branch, as derivatives must be)
  // the flowers of the dress pass for skin by colour; by place they are not: the trunk from the hem to the neckline is cloth
  float cloth = (1.0 - smoothstep(0.17, 0.2, abs(vSweatPos.x))) * smoothstep(0.73, 0.78, vSweatPos.y) * (1.0 - smoothstep(1.2, 1.25, vSweatPos.y));
  float wet = labSkin * uCharSweat * (1.0 - cloth);
  if (wet > 0.002) {
    float blotch = smoothstep(0.25, 0.75, labNoise(vSweatPos * 23.0));
    float upper = smoothstep(1.05, 1.42, vSweatPos.y);                               // most of it on the face, neck and chest
    float near = 1.0 - smoothstep(0.0012, 0.0032, px);
    vec3 wp = vSweatPos; wp.x += 0.0024 * sin(wp.y * 127.0) + 0.0016 * sin(wp.y * 311.0);
    labSweat = wet * (0.55 + 0.45 * blotch) * (0.75 + 0.25 * upper);
    labRun = wet * upper * smoothstep(0.66, 0.8, labNoise(wp * vec3(160.0, 13.0, 160.0)));
    vec3 ta, tb; float a = labDrop(vSweatPos, 0.009, ta), b = labDrop(vSweatPos + 0.031, 0.0052, tb);
    labBead = wet * near * (0.45 + 0.55 * upper) * max(a, b);
    labTilt = (a > b ? ta : tb) * wet * near * (0.45 + 0.55 * upper);
    // the face (from the chin up, in the bind pose) keeps a thin sheen; runs and beads stay on the forehead and temples, above the brows
    float face = smoothstep(1.36, 1.42, vSweatPos.y), brow = smoothstep(1.565, 1.6, vSweatPos.y);
    float fBead = mix(1.0, uCharFaceSweat * mix(0.12, 0.7, brow), face);
    labSweat *= mix(1.0, uCharFaceSweat, face); labRun *= mix(1.0, uCharFaceSweat * 0.35 * brow, face); labBead *= fBead; labTilt *= fBead;
    diffuseColor.rgb *= 1.0 - 0.1 * labSweat - 0.07 * labRun;                        // wet skin is a shade deeper
  }
}`;
const BEADS = /* glsl */ `
if (labBead > 0.0) { vec3 lean = normalMatrix * labTilt; lean -= normal * dot(lean, normal); normal = normalize(normal + 0.55 * lean); }`;
const FILL_RIM = /* glsl */ `
{
  vec3 nW = inverseTransformDirection( normal, viewMatrix );
  vec3 fillC = mix( uCharGround, uCharSky, nW.y * 0.5 + 0.5 );
  reflectedLight.indirectDiffuse += diffuseColor.rgb * fillC * uCharFill * uCharEnv;
  reflectedLight.directSpecular *= ( 1.0 - 0.8 * labHair ) * ( 1.0 - 0.3 * labSkin * ( 1.0 - labSweat ) );   // hair and dry skin do not mirror the torch back at the camera as a plain dielectric would
  reflectedLight.directSpecular *= 1.0 + 0.55 * labSweat + 1.1 * labRun + 1.5 * labBead;                                  // water on skin does, and more
  float fr = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 );
  reflectedLight.indirectSpecular += uCharRim * uCharEnv * fr * ( 0.35 + 0.65 * saturate( nW.y * 0.5 + 0.6 ) );
  if ( uCharDebug > 0.5 ) { reflectedLight.indirectDiffuse = vec3(0.0); reflectedLight.directDiffuse = vec3( labSkin, labBlood, labHair ) * 0.5; reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0); }
}`;
