/**
 * The procedural asphalt / concrete features in world/materials.ts are written for a straight street along world Z (centre line at x = 0,
 * tyre tracks at +-1.25 m, slab joints every 1.524 m along z). City streets curve, so their meshes carry a road-frame coordinate
 * `aRoad = (lateral, -arc length, junction flag)` and this wrapper makes the same shader read it instead of the world position.
 * It only rewrites the material's compiled GLSL text after patchMaterial has run: world/materials.ts itself is untouched.
 */
import type { Material } from 'three';

interface ShaderLike { vertexShader: string; fragmentShader: string }

export function roadFrame<T extends Material>(m: T): T {
  const prev = m.onBeforeCompile; const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = ((shader: ShaderLike, renderer: unknown) => {
    (prev as unknown as (s: ShaderLike, r: unknown) => void).call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRoad; varying vec3 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoad;')
      .replace('vec2 wp = vWPos.xz;', 'vec2 wp = vRoad.xy;')
      // junctions: no centre line, no tyre tracks (the flag is 1 there)
      .replace('float lineX = min(abs(wp.x - 0.11), abs(wp.x + 0.11));', 'float lineX = mix(min(abs(wp.x - 0.11), abs(wp.x + 0.11)), 9.0, vRoad.z);')
      .replace('float track = exp(-pow((abs(wp.x) - 1.25)/0.55, 2.0));', 'float track = exp(-pow((abs(wp.x) - 1.25)/0.55, 2.0)) * (1.0 - vRoad.z);');
  }) as unknown as Material['onBeforeCompile'];
  m.customProgramCacheKey = () => `${key()}-rf`;
  return m;
}
