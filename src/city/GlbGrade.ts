/**
 * Pulls the downloaded-model buildings into the street's look. The models come from different artists: saturated siding, white trim, glossy or even metallic walls,
 * see-through glass with a lit interior behind it. The procedural houses are muted, dusty, rough-surfaced and have dark windows. This does, per material and in the
 * compiled shader only (no texture is touched):
 *   - saturation / value grade with a soft shoulder (nothing brighter than the street's own palette), a faint warm-grey cast, and a damp, dirty splash zone at the base;
 *   - roughness floor and metalness ceiling (house walls are not mirrors: the dusk sky no longer turns them lilac);
 *   - see-through glass without a texture becomes the same dark window every procedural house has.
 * It wraps whatever onBeforeCompile the material already has (patchMaterial: fog + grime), so it must run after that.
 */
import { Color, MeshStandardMaterial, type Material } from 'three';
import { patchMaterial } from '../world/materials';

export interface GradeOpts {
  /** colour saturation kept (1 = untouched) */ sat?: number;
  /** value multiplier */ gain?: number;
  /** soft shoulder strength: higher = bright surfaces are pulled down harder */ knee?: number;
  /** metalness ceiling */ metal?: number;
  /** roughness floor */ rough?: number;
  /** extra darkening of the lowest ~2.5 m (splash zone / dirt) */ damp?: number;
}
export const DEFAULT_GRADE: Required<GradeOpts> = { sat: 0.6, gain: 0.8, knee: 0.5, metal: 0.12, rough: 0.62, damp: 0.2 };

interface ShaderLike { vertexShader: string; fragmentShader: string }
const f3 = (v: number): string => v.toFixed(3);

export function gradeMaterial<T extends Material>(m: T, opts: GradeOpts = {}): T {
  if (m.userData['glbGraded']) return m; m.userData['glbGraded'] = true;
  const o = { ...DEFAULT_GRADE, ...opts }; const prev = m.onBeforeCompile; const key = m.customProgramCacheKey.bind(m);
  const color = `{ float lg = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 c = mix(vec3(lg), diffuseColor.rgb, ${f3(o.sat)}) * ${f3(o.gain)};
    c = c / (1.0 + c * ${f3(o.knee)});
    c *= vec3(1.0, 0.985, 0.955);
    c *= 1.0 - ${f3(o.damp)} * smoothstep(2.6, 0.0, vWPos.y);
    diffuseColor.rgb = c; }`;
  m.onBeforeCompile = ((shader: ShaderLike, renderer: unknown) => {
    (prev as unknown as (s: ShaderLike, r: unknown) => void).call(m, shader, renderer);
    let f = shader.fragmentShader;
    f = f.replace('#include <alphatest_fragment>', `${color}\n#include <alphatest_fragment>`);
    f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = max(roughnessFactor, ${f3(o.rough)});`);
    f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = min(metalnessFactor, ${f3(o.metal)});`);
    shader.fragmentShader = f;
  }) as unknown as Material['onBeforeCompile'];
  m.customProgramCacheKey = () => `${key()}-glbgrade-${f3(o.sat)}-${f3(o.gain)}-${f3(o.knee)}-${f3(o.metal)}-${f3(o.rough)}-${f3(o.damp)}`;
  const s = m as unknown as MeshStandardMaterial; if (s.isMeshStandardMaterial && s.envMapIntensity > 0.6) s.envMapIntensity = 0.6;
  m.needsUpdate = true; return m;
}

/** See-through, untextured glass (the artist's interior would show through it, lit by the sky): replace it with the dark window of the procedural houses. */
export function isPlainGlass(m: Material): boolean { const s = m as MeshStandardMaterial; return m.transparent === true && !s.map; }
let glass: MeshStandardMaterial | null = null;
export function darkGlass(): MeshStandardMaterial {
  return (glass ??= patchMaterial(new MeshStandardMaterial({ color: new Color(0.016, 0.020, 0.026), roughness: 0.14, metalness: 0, envMapIntensity: 0.7 }), { fog: 'normal' }));
}
