import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3, type Camera } from 'three';
import { labUniforms } from './materials';

/**
 * Overcast dusk sky dome. Horizon colour IS the fog colour (shared uniform), so distant geometry dissolves into it.
 * A faint warm glow sits low at the far end of the street (the only warm sky accent, ART_DIRECTION §3).
 */
export class Sky {
  readonly mesh: Mesh;
  readonly zenith = new Color(0.115, 0.135, 0.175);
  readonly glowDir = new Vector3(0.12, 0.0, -1).normalize();
  readonly glowCol = new Color(0.55, 0.30, 0.17);
  /** 0 = overcast (no disc), 1 = a low sun visible through haze */
  readonly sunDisc = { value: 0 };
  constructor() {
    const mat = new ShaderMaterial({
      side: BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { uHorizon: labUniforms.uFogColor, uZenith: { value: this.zenith }, uGlowDir: { value: this.glowDir }, uGlowCol: { value: this.glowCol }, uSunDisc: this.sunDisc, uTime: labUniforms.uTime },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        varying vec3 vDir; uniform vec3 uHorizon, uZenith, uGlowDir, uGlowCol; uniform float uTime, uSunDisc;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec3 d = normalize(vDir); float up = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(up, 0.42));
          vec2 cuv = d.xz / (d.y + 0.35) * 1.6 + vec2(uTime*0.004, 0.0);
          float cl = n(cuv) * 0.55 + n(cuv*2.3 + 4.0) * 0.30 + n(cuv*5.1) * 0.15;
          col *= 0.86 + 0.28 * cl * smoothstep(0.0, 0.5, up);
          float g = pow(max(dot(d, uGlowDir), 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.35, up));
          col += uGlowCol * g;
          float sd = max(dot(d, uGlowDir), 0.0); col += uGlowCol * (pow(sd, 90.0) * 0.30 + pow(sd, 1400.0) * 4.0) * uSunDisc;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(new SphereGeometry(400, 24, 12), mat);
    this.mesh.renderOrder = -100; this.mesh.frustumCulled = false;
  }
  follow(camera: Camera): void { this.mesh.position.copy(camera.position); }
}
