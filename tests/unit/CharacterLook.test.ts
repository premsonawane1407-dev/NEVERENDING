import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial } from 'three';
import { applyCharacterLook, DEFAULT_LOOK } from '../../src/characters/CharacterLook';

/** The includes of three's standard fragment shader that the look rewrites, in the order three emits them. */
const FRAG = ['#include <common>', '#include <map_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_maps>', '#include <lights_physical_pars_fragment>', '#include <lights_fragment_begin>', '#include <lights_fragment_end>',
  'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;'].join('\n');
type Shader = { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string };
const compile = (m: MeshStandardMaterial): Shader => { const s: Shader = { uniforms: {}, vertexShader: '', fragmentShader: FRAG }; (m.onBeforeCompile as unknown as (s: Shader, r: unknown) => void)(s, null); return s; };

describe('character look (torch, shoulder, skin, blood, hair)', () => {
  it('patches every include it relies on, once, and the patch survives three\'s chunk text (it throws if a chunk moved)', () => {
    const m = new MeshStandardMaterial(); const before = m.customProgramCacheKey();
    applyCharacterLook(m); const f = compile(m).fragmentShader;
    expect(m.customProgramCacheKey()).not.toBe(before);
    expect(f).toContain('uniform float uCharTorch');
    expect(f).toContain('vec3 outgoingLight = labKnee(');                       // the shoulder is the last thing before the tone-mapping
    expect(f).toContain('directLight.color *= uCharTorch;');                    // the torch gain sits inside the spot-light loop
    expect(f).toContain('diffIrr += max( wrapped - dotNL, 0.0 )');             // skin wrap in the direct diffuse
    expect(f).toContain('roughnessFactor = mix(roughnessFactor, uCharRough.x, labSkin)');
    expect(f).toContain('reflectedLight.indirectDiffuse += diffuseColor.rgb * fillC * uCharFill');
    expect((f.match(/vec3 labKnee\(/g) ?? []).length).toBe(1);
    expect(f).not.toContain('#include <lights_physical_pars_fragment>');       // replaced by its own text with the wrap
  });
  it('makes the skin sweat where it sits on her body, and that can be switched off (the saw)', () => {
    const m = new MeshStandardMaterial(); const h = applyCharacterLook(m); const s: Shader = { uniforms: {}, vertexShader: 'void main() {\n}', fragmentShader: FRAG };
    (m.onBeforeCompile as unknown as (s: Shader, r: unknown) => void)(s, null);
    expect(s.vertexShader).toContain('vSweatPos = position;'); expect(s.fragmentShader).toContain('varying vec3 vSweatPos;');
    expect(s.fragmentShader).toContain('labSweat = wet * (0.55'); expect(s.fragmentShader).toContain('normal = normalize(normal + 0.55 * lean)');
    expect(s.uniforms.uCharSweat!.value).toBe(DEFAULT_LOOK.sweat); h.params.sweat = 0; h.sync(); expect(s.uniforms.uCharSweat!.value).toBe(0);
    expect(s.fragmentShader).toContain('mix(1.0, uCharHairShade, labHair * head)'); expect(s.uniforms.uCharHairShade!.value).toBeLessThan(1);
  });
  it('keeps the face much drier than the body: a thin sheen, beads and runs only on the forehead', () => {
    const m = new MeshStandardMaterial(); const h = applyCharacterLook(m); const s = compile(m);
    expect(DEFAULT_LOOK.faceSweat).toBeGreaterThan(0); expect(DEFAULT_LOOK.faceSweat).toBeLessThan(0.5);
    expect(s.fragmentShader).toContain('labSweat *= mix(1.0, uCharFaceSweat, face)'); expect(s.fragmentShader).toContain('labBead *= fBead');
    expect(s.uniforms.uCharFaceSweat!.value).toBe(DEFAULT_LOOK.faceSweat); h.params.faceSweat = 1; h.sync(); expect(s.uniforms.uCharFaceSweat!.value).toBe(1);
  });
  it('chains after an earlier patch instead of replacing it', () => {
    const m = new MeshStandardMaterial(); let first = 0; m.onBeforeCompile = (s) => { first++; s.fragmentShader += '\n// street'; };
    applyCharacterLook(m); const f = compile(m).fragmentShader; expect(first).toBe(1); expect(f).toContain('// street');
  });
  it('hands the tuned values to the shader as uniforms, and a live change is picked up by sync()', () => {
    const m = new MeshStandardMaterial(); const h = applyCharacterLook(m, { torch: 0.3, knee: 0.15 }); const s = compile(m);
    expect(s.uniforms.uCharTorch!.value).toBe(0.3); expect(s.uniforms.uCharKnee!.value).toBe(0.15); expect(s.uniforms.uCharRoom!.value).toBe(DEFAULT_LOOK.room);
    h.params.torch = 0.5; h.sync(); expect(s.uniforms.uCharTorch!.value).toBe(0.5);
    expect((m.userData as { charLook?: unknown }).charLook).toBeDefined();
  });
  it('defaults are a cut on the torch and a gentle shoulder, never a boost', () => {
    expect(DEFAULT_LOOK.torch).toBeGreaterThan(0); expect(DEFAULT_LOOK.torch).toBeLessThan(1);
    expect(DEFAULT_LOOK.knee).toBeGreaterThan(0); expect(DEFAULT_LOOK.room).toBeGreaterThan(0);
    expect(DEFAULT_LOOK.skinRough).toBeLessThan(0.78); expect(DEFAULT_LOOK.bloodRough).toBeLessThan(DEFAULT_LOOK.skinRough);   // the bake gives everything 0.78; blood is the glossiest
    for (const c of [...DEFAULT_LOOK.sky, ...DEFAULT_LOOK.ground]) expect(c).toBeLessThan(0.2);                                   // the fill is dark and cool, not a lamp
    expect(DEFAULT_LOOK.sky[2]).toBeGreaterThan(DEFAULT_LOOK.sky[0]);
  });
});
