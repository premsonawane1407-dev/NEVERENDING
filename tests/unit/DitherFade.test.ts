import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, MeshStandardMaterial, ShaderLib } from 'three';
import { addDitherFade, distanceToCapsule, fadeForDistance } from '../../src/characters/DitherFade';

describe('fading her out as the camera comes close', () => {
  it('is fully drawn from 0.7 m off her, gone by 0.12 m, and smooth in between', () => {
    expect(fadeForDistance(0.8)).toBe(1); expect(fadeForDistance(0.7)).toBe(1); expect(fadeForDistance(0.1)).toBe(0); expect(fadeForDistance(-0.2)).toBe(0);
    let prev = 0; for (let d = 0.12; d <= 0.7; d += 0.01) { const f = fadeForDistance(d); expect(f).toBeGreaterThanOrEqual(prev); expect(f - prev).toBeLessThan(0.06); prev = f; }
  });

  it('measures from the surface of a capsule round her: beside her, above her head and below her feet', () => {
    expect(distanceToCapsule(1, 1, 0, 0, 0.3, 0, 0, 1.6, 0, 0.24)).toBeCloseTo(0.76, 5);
    expect(distanceToCapsule(0, 2.6, 0, 0, 0.3, 0, 0, 1.6, 0, 0.24)).toBeCloseTo(0.76, 5);
    expect(distanceToCapsule(0, 0.3, 0.5, 0, 0.3, 0, 0, 1.6, 0, 0.24)).toBeCloseTo(0.26, 5);
  });

  it('patches the colour pass only (her shadow comes from the shadow pass, untouched), after the material\'s own patches, with its own cache key', () => {
    for (const [m, lib] of [[new MeshStandardMaterial(), ShaderLib.physical], [new MeshBasicMaterial(), ShaderLib.basic]] as const) {
      let ran = false; m.onBeforeCompile = () => { ran = true; }; const before = m.customProgramCacheKey();
      const fade = { value: 0.5 }; addDitherFade(m, fade);
      const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      m.onBeforeCompile(shader as never, null as never);
      expect(ran).toBe(true); expect(shader.uniforms['uDitherFade']).toBe(fade);
      expect(shader.fragmentShader).toContain('labBayer4( gl_FragCoord.xy ) >= uDitherFade'); expect(m.customProgramCacheKey()).not.toBe(before);
    }
  });
});
