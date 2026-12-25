/**
 * Fading a character out as the camera comes too close to her (a wall behind the camera pushes it in), the way the RE remakes and TLOU2 do it: a screen-door
 * dither, not alpha blending. Each pixel of her is kept or dropped against a fixed 4x4 ordered (Bayer) pattern, so she stays an opaque object (no sorting, no
 * see-through hair and skin layered wrongly, depth still written) and simply thins out; at full fade nothing of her is drawn. Her shadow is drawn by the shadow
 * pass's own depth material, which this does not touch, so it stays on the ground while she fades, as in those games.
 */
import type { Material } from 'three';

const KEY = 'ditherfade';
const BAYER = /* glsl */ `
uniform float uDitherFade;
float labBayer4(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int k = i.x + i.y * 4;
  // the 4x4 ordered-dither thresholds, (0..15 + 0.5) / 16
  float t[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (t[k] + 0.5) / 16.0;
}`;

/** one shared value per character: 1 fully drawn .. 0 gone */
export interface FadeUniform { value: number }

/** Patch a material (after its other patches) so that `fade` thins it out. Safe on any built-in material whose shader has the clipping chunk. */
export function addDitherFade(material: Material, fade: FadeUniform): void {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    shader.uniforms['uDitherFade'] = fade;
    let f = shader.fragmentShader;
    if (!f.includes('#include <clipping_planes_fragment>')) throw new Error('DitherFade: no clipping chunk to hook');
    f = f.replace('#include <common>', `#include <common>\n${BAYER}`);
    f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n\tif ( uDitherFade < 0.999 && labBayer4( gl_FragCoord.xy ) >= uDitherFade ) discard;`);
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `${key()}-${KEY}`; material.needsUpdate = true;
}

/**
 * How much of her to draw for a camera at distance `d` (m) from the nearest part of her body (a capsule round her, 0 = touching it): she starts thinning at
 * 0.7 m and is gone by 0.12 m, smoothly (smoothstep), so a camera sliding along a wall never pops her in or out.
 */
export function fadeForDistance(d: number, near = 0.12, far = 0.7): number {
  const t = Math.max(0, Math.min(1, (d - near) / (far - near))); return t * t * (3 - 2 * t);
}

/** Distance from point (px, py, pz) to the segment a..b (her body's axis), minus `radius`: how far the camera is from her surface, roughly. */
export function distanceToCapsule(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az, l2 = abx * abx + aby * aby + abz * abz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2)) : 0;
  const dx = px - (ax + abx * t), dy = py - (ay + aby * t), dz = pz - (az + abz * t);
  return Math.hypot(dx, dy, dz) - radius;
}
