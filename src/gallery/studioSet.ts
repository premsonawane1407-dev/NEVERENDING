/**
 * The haunted studio the antagonists are looked at in: blackness, and one spotlight on whoever is standing in it. The only other things there are what the light
 * touches (boards, a ruined rug, dust in the beam) and, barely, a sheeted shape at the edge of the dark that is not always where it was.
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh,
  MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, SpotLight, SRGBColorSpace, Vector2, Vector3,
  type Material, type Texture,
} from 'three';

export type Figure = 'hollow' | 'none' | null;
export interface StudioSet {
  readonly scene: Scene;
  update(time: number, dt: number): void;
  /** the spotlight stands over this spot of floor (she paces; it goes with her) */
  follow(x: number, z: number): void;
  /** the light cuts out for a moment: things are moved while it is dark */
  blink(seconds?: number): void;
  /** what stands on the floor when it is not one of the living models */
  show(figure: Figure): void;
  dispose(): void;
}

/** deterministic noise for the painted surfaces */
const hash = (i: number): number => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]): CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(...repeat); } return t;
}
/** soft dark or coloured blots: damp, dirt, old blood */
function blots(g: CanvasRenderingContext2D, n: number, seed: number, rgb: string, alpha: number, size: number): void {
  const { width: w, height: h } = g.canvas;
  for (let i = 0; i < n; i++) {
    const x = hash(seed + i) * w, y = hash(seed + i + 0.31) * h, r = (0.25 + hash(seed + i + 0.62)) * size, grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${rgb},${alpha})`); grad.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

const planks = (): CanvasTexture => canvas(512, 512, (g) => {
  g.fillStyle = '#2b211a'; g.fillRect(0, 0, 512, 512);
  for (let c = 0; c < 8; c++) {
    let y = -hash(c) * 300;
    while (y < 512) { const len = 140 + hash(c * 31 + y) * 260, l = 11 + hash(c * 7 + y) * 9; g.fillStyle = `hsl(24,26%,${l}%)`; g.fillRect(c * 64, y, 62, len - 2); for (let k = 0; k < 9; k++) { g.strokeStyle = `rgba(0,0,0,${0.12 + hash(k + y) * 0.2})`; g.beginPath(); const x = c * 64 + hash(k * 3 + y + c) * 62; g.moveTo(x, y); g.bezierCurveTo(x + 6, y + len * 0.3, x - 6, y + len * 0.7, x + 2, y + len); g.stroke(); } y += len; }
  }
  blots(g, 40, 5, '0,0,0', 0.35, 60); blots(g, 3, 88, '48,3,2', 0.7, 44);
}, [5, 5]);

const rug = (): CanvasTexture => canvas(512, 700, (g) => {
  g.fillStyle = '#220b0a'; g.fillRect(0, 0, 512, 700);
  const band = (m: number, w: number, c: string): void => { g.strokeStyle = c; g.lineWidth = w; g.strokeRect(m, m, 512 - m * 2, 700 - m * 2); };
  band(14, 12, '#100c0a'); band(34, 6, '#453b29'); band(56, 22, '#121116'); band(84, 4, '#453b29');
  for (let y = 120; y < 600; y += 60) for (let x = 120; x < 420; x += 60) { g.fillStyle = (x + y) % 120 === 0 ? '#2e251a' : '#151319'; g.beginPath(); g.moveTo(x, y - 20); g.lineTo(x + 20, y); g.lineTo(x, y + 20); g.lineTo(x - 20, y); g.fill(); }
  blots(g, 220, 7, '0,0,0', 0.45, 60); blots(g, 6, 201, '56,3,2', 0.85, 60);
});

const soft = (rgb: string): CanvasTexture => canvas(64, 64, (g) => { const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32); grad.addColorStop(0, `rgba(${rgb},1)`); grad.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = grad; g.fillRect(0, 0, 64, 64); });

/** where the lamp hangs, from the spot of floor it lights */
const LAMP = new Vector3(0.35, 4.3, 2.1), ANGLE = 0.37, INTENSITY = 290;

export function buildStudio(): StudioSet {
  const scene = new Scene(); scene.name = 'studio'; scene.background = new Color(0x000000);
  const geos: BufferGeometry[] = [], mats: Material[] = [], texs: Texture[] = [];
  const tex = <T extends Texture>(t: T): T => (texs.push(t), t);
  const std = (p: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial => { const m = new MeshStandardMaterial(p); mats.push(m); return m; };
  const add = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, into: Group | Scene = scene, shadow = true): Mesh => { geos.push(geo); const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; into.add(m); return m; };

  // ---------------------------------------------------------------------------------------------------------- what the light can fall on
  const floor = add(new PlaneGeometry(16, 16), std({ map: tex(planks()), color: 0xd8d0ca, roughness: 0.55 }), 0, 0, 0, scene, false); floor.rotation.x = -Math.PI / 2;
  const lay = add(new PlaneGeometry(2.6, 3.5), std({ map: tex(rug()), roughness: 0.92 }), 0, 0.008, 0, scene, false); lay.rotation.x = -Math.PI / 2;

  // ---------------------------------------------------------------------------------------------------------- the sheeted shape: one cloth over something very still
  const shroud = new Group(); scene.add(shroud);
  const linen = std({ color: 0x4f4c44, roughness: 1, side: DoubleSide, emissive: new Color(0x6a7890), emissiveIntensity: 0.012 });
  const profile = [[0.5, 0], [0.4, 0.2], [0.27, 0.62], [0.235, 0.95], [0.3, 1.24], [0.315, 1.36], [0.2, 1.45], [0.105, 1.5], [0.13, 1.57], [0.145, 1.66], [0.11, 1.75], [0.04, 1.79], [0.001, 1.8]].map(([r, y]) => new Vector2(r, y));
  const fold = new LatheGeometry(profile, 56); {
    const p = fold.getAttribute('position');
    for (let n = 0; n < p.count; n++) {
      const x = p.getX(n), y = p.getY(n), z = p.getZ(n), a = Math.atan2(z, x), low = Math.max(0, 1 - y / 1.35);
      const k = 1 + low * (0.2 * Math.sin(a * 7 + Math.sin(y * 3) * 1.4) + 0.09 * Math.sin(a * 16 + y * 5)) + 0.03 * Math.sin(a * 5 + y * 11);
      p.setXYZ(n, x * k * (y > 1.1 && y < 1.45 ? 1.18 : 1), y + 0.012 * Math.sin(a * 11) * low, z * k * (y > 1.1 && y < 1.45 ? 0.72 : 1));
    }
    fold.computeVertexNormals();
  }
  add(fold, linen, 0, 0, 0, shroud).rotation.y = 0.4;
  const spots: Array<[number, number]> = [[3.2, -3.4], [1.5, -4.4], [-2.4, -3.8], [3.4, -1.2], [-3.3, -1.6]];
  let spot = 0; const place = (): void => { const [x, z] = spots[spot % spots.length]!; shroud.position.set(x, 0, z); }; place();

  // ---------------------------------------------------------------------------------------------------------- the one light
  const lamp = new SpotLight(0xffe6c8, INTENSITY, 14, ANGLE, 0.7, 2); lamp.position.copy(LAMP); lamp.target.position.set(0, 0.8, 0);
  lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.02; lamp.shadow.intensity = 0.6; scene.add(lamp, lamp.target);
  // its beam in the dusty air
  const beamMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uStrength: { value: 1 }, uColor: { value: new Color(0x9c8a74) } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vH; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; vH = uv.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float uStrength; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vH; void main(){ float facing = abs(dot(normalize(vN), normalize(vV))); float a = pow(facing, 3.0) * (0.15 + 0.85 * vH * vH) * smoothstep(0.0, 0.35, vH); gl_FragColor = vec4(uColor * a * uStrength * 0.16, 1.0); }',
  }); mats.push(beamMat);
  const reach = new Vector3(0, 0, 0).sub(LAMP).length(), beam = add(new CylinderGeometry(0.06, Math.tan(ANGLE) * reach * 0.92, reach, 48, 1, true), beamMat, 0, 0, 0, scene, false);
  beam.receiveShadow = false; beam.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), LAMP.clone().normalize()); beam.renderOrder = 2;

  // ---------------------------------------------------------------------------------------------------------- dust, only where the light is
  const N = 260, pos = new Float32Array(N * 3), seat = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const h = hash(i + 0.4), r = Math.sqrt(hash(i)) * (0.15 + (1 - h) * 1.35), a = hash(i + 0.8) * Math.PI * 2; seat.set([Math.cos(a) * r + LAMP.x * h * 0.8, h * 3.4, Math.sin(a) * r + LAMP.z * h * 0.8], i * 3); }
  const dustGeo = new BufferGeometry(); dustGeo.setAttribute('position', new BufferAttribute(pos, 3)); geos.push(dustGeo);
  const dustMat = new PointsMaterial({ size: 0.012, map: tex(soft('220,205,185')), transparent: true, opacity: 0.3, depthWrite: false, blending: AdditiveBlending }); mats.push(dustMat);
  const dust = new Points(dustGeo, dustMat); dust.frustumCulled = false; scene.add(dust);

  // ---------------------------------------------------------------------------------------------------------- The Hollow, as far as it exists: a shape
  const hollow = new Group(); hollow.visible = false; scene.add(hollow);
  // (not built yet: a silhouette with a cold edge, so there is something to see and nothing to judge)
  const ash = new ShaderMaterial({
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(vec3(0.002) + vec3(0.075, 0.095, 0.13) * edge, 1.0); }',
  }); mats.push(ash);
  const limb = (a: [number, number, number], b: [number, number, number], r: number): void => {
    const from = new Vector3(...a), to = new Vector3(...b), len = from.distanceTo(to), m = add(new CapsuleGeometry(r, len, 4, 10), ash, 0, 0, 0, hollow);
    m.position.copy(from).add(to).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.sub(from).normalize());
  };
  for (const s of [-1, 1]) {
    limb([s * 0.12, 1.36, 0], [s * 0.15, 0.72, 0.04], 0.055); limb([s * 0.15, 0.72, 0.04], [s * 0.17, 0.05, -0.02], 0.038); limb([s * 0.17, 0.04, -0.02], [s * 0.19, 0.03, 0.2], 0.03);
    limb([s * 0.2, 2.1, -0.02], [s * 0.37, 1.4, -0.03], 0.038); limb([s * 0.37, 1.4, -0.03], [s * 0.4, 0.72, 0.07], 0.028);
    for (let f = 0; f < 4; f++) limb([s * (0.37 + f * 0.022), 0.72, 0.07], [s * (0.36 + f * 0.04), 0.34 + Math.abs(f - 1.5) * 0.045, 0.1], 0.008);
  }
  limb([0, 1.36, 0], [0, 1.72, -0.04], 0.085); limb([0, 1.72, -0.04], [0, 2.1, -0.02], 0.12); limb([-0.2, 2.1, -0.02], [0.2, 2.1, -0.02], 0.05); limb([0, 2.14, -0.02], [0.05, 2.36, 0.03], 0.035);
  const skull = add(new SphereGeometry(0.11, 20, 16), ash, 0.11, 2.52, 0.06, hollow); skull.scale.set(0.9, 1.75, 0.95); skull.rotation.z = -0.5;

  // ---------------------------------------------------------------------------------------------------------- what moves
  let outFor = 0, nextBlink = 13, figure: Figure = null, fx = 0, fz = 0;
  return {
    scene,
    follow(x, z) { fx = x; fz = z; },
    blink(seconds = 0.22) { outFor = Math.max(outFor, seconds); },
    show(f) { figure = f; hollow.visible = f === 'hollow'; },
    update(time, dt) {
      nextBlink -= dt; if (nextBlink <= 0) { nextBlink = 10 + hash(time) * 16; this.blink(0.3); }
      const was = outFor > 0; outFor = Math.max(0, outFor - dt); if (was && outFor === 0) { spot++; place(); }              // it was somewhere else a moment ago
      const stutter = Math.sin(time * 23) * Math.sin(time * 7.3) * Math.sin(time * 2.1);
      const on = outFor > 0 ? 0 : (stutter > 0.62 ? 0.7 : 1) * (figure ? 0.8 : 1);
      lamp.intensity = INTENSITY * on; beamMat.uniforms['uStrength']!.value = on;
      lamp.position.set(fx + LAMP.x, LAMP.y, fz + LAMP.z); lamp.target.position.set(fx, 0.8, fz); beam.position.set(fx + LAMP.x / 2, LAMP.y / 2, fz + LAMP.z / 2);
      const p = dustGeo.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < N; i++) { const fall = (seat[i * 3 + 1]! - time * (0.012 + hash(i + 2) * 0.025)) % 3.4; p.setXYZ(i, fx + seat[i * 3]! + Math.sin(time * 0.31 + i) * 0.05, fall < 0 ? fall + 3.4 : fall, fz + seat[i * 3 + 2]! + Math.cos(time * 0.27 + i) * 0.05); }
      p.needsUpdate = true; dustMat.opacity = 0.3 * on;
    },
    dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); for (const t of texs) t.dispose(); lamp.shadow.dispose(); },
  };
}
