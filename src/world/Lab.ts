import {
  Box3, BoxGeometry, BufferGeometry, Color, DirectionalLight, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PointLight, Scene, Texture, MeshBasicMaterial,
} from 'three';
import { AssetLoader } from '../assets/Loader';
import { CollisionWorld } from '../physics/Collision2D';
import type { GroundSample, GroundSampler } from '../player/PlayerController';
import type { GraphicsSettings, Settings } from '../core/Settings';
import { Flashlight } from '../fx/Flashlight';
import { StandIn } from '../lab/StandIn';
import { buildNeighborhood, type NeighborhoodResult, type Pad } from './Neighborhood';
import { HOUSE_FRONT_X, ROAD_HALF, SIDEWALK_OUT, Z_FAR, Z_NEAR } from './Layout';
import { FOG_PRESETS, MAX_LAMPS, labUniforms, patchMaterial, type FogPresetName, type SurfaceFeature } from './materials';
import { buildLamps, buildMailboxes, buildPoleLine, buildWires, patchModel, placeCars, type Lamp, type LampState } from './Props';
import { Sky } from './Sky';
import type { LabRenderer } from '../core/Renderer';

/** Street layout constants (metres). Street runs along Z; the player looks toward -Z. */
export { ROAD_HALF, SIDEWALK_OUT, HOUSE_FRONT_X, Z_NEAR, Z_FAR };
export interface Pose { name: string; pos: [number, number, number]; yawDeg: number; pitchDeg: number }
export const POSES: Pose[] = [
  { name: 'Street centre, looking down the street', pos: [0, 1.45, 18], yawDeg: 0, pitchDeg: 1 },
  { name: 'Sidewalk, lamp and wires ahead', pos: [4.3, 1.45, 8], yawDeg: 6, pitchDeg: 3 },
  { name: 'Lamp pool close-up (wet road)', pos: [-1.6, 1.45, -8], yawDeg: -4, pitchDeg: -7 },
  { name: 'Looking back up the street', pos: [0.5, 1.45, -70], yawDeg: 178, pitchDeg: 1 },
  { name: 'Front yards, house on the left', pos: [5.0, 1.45, -26], yawDeg: 58, pitchDeg: 2 },
  { name: 'Mid street, far fog', pos: [-0.8, 1.45, -52], yawDeg: 0, pitchDeg: 0 },
];

function planarUV(g: BufferGeometry, tile: number): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const [u, v] = ay > 0.5 ? [x, z] : ax > 0.5 ? [z, y] : [x, y];
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new (p.constructor as typeof import('three').Float32BufferAttribute)(uv, 2)); return g;
}
const worldBox = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tile: number): BufferGeometry => {
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return planarUV(g, tile);
};
const worldPlane = (x0: number, x1: number, z0: number, z1: number, y: number, tile: number): BufferGeometry => {
  const g = new PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); return planarUV(g, tile);
};

interface Surface { mat: MeshStandardMaterial; id: string; ao: boolean; normalScale: number }

export class Lab {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(62, 16 / 9, 0.08, 700);
  readonly sky = new Sky();
  readonly flashlight = new Flashlight();
  readonly standIn = new StandIn();
  lamps: Lamp[] = [];
  readonly sun = new DirectionalLight(new Color(0.80, 0.87, 1.0), 1.0);
  private readonly lampLights = [new PointLight(0xffa660, 0, 30, 2), new PointLight(0xffa660, 0, 30, 2)];
  private readonly surfaces: Surface[] = [];
  private textureQuality: GraphicsSettings['textureQuality'] = 'high';
  shadowQuality: GraphicsSettings['shadowQuality'] = 'high';
  frozenTime: number | null = null;
  /** Accessibility (DECISIONS Q11): when true the flickering lamp holds a steady, slightly dimmed level instead of strobing. */
  reducedFlashing = false;
  fogPreset: FogPresetName = 'medium';
  stats = { houses: 0, trees: 0, lamps: 0, colliders: 0 };
  /** Static 2-D colliders for everything solid the player can walk into (houses, garages, porches, cars, poles, mailboxes, trunks, world edges). */
  readonly collision = new CollisionWorld(8);
  private pads: Pad[] = [];
  hood: NeighborhoodResult['stats'] | null = null;
  /** True ground height and surface type under (x, z): road 0, curb 0.15, sidewalk 0.12, driveway 0.07, lawn 0.04 — matches the meshes. */
  readonly ground: GroundSampler = {
    sample: (x: number, z: number, out: GroundSample): void => {
      const ax = Math.abs(x);
      if (ax < ROAD_HALF) { out.y = 0; out.surface = 'asphalt'; return; }
      if (ax < ROAD_HALF + 0.18) { out.y = 0.15; out.surface = 'concrete'; return; }
      if (ax < SIDEWALK_OUT) { out.y = 0.12; out.surface = 'concrete'; return; }
      for (const p of this.pads) { if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) { out.y = p.y; out.surface = 'concrete'; return; } }
      out.y = 0.04; out.surface = 'grass';
    },
  };

  constructor(readonly renderer: LabRenderer, private readonly loader: AssetLoader) {
    this.scene.add(this.camera);
    this.camera.add(this.flashlight.group);
    this.scene.add(this.sky.mesh, this.flashlight.motes, this.standIn.group, this.sun, this.sun.target, ...this.lampLights);
    this.camera.position.set(0, 1.45, 18);
    this.sun.shadow.camera.left = -46; this.sun.shadow.camera.right = 46; this.sun.shadow.camera.top = 46; this.sun.shadow.camera.bottom = -46;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 150; this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 3;
    this.sun.castShadow = true;
    const fs = this.flashlight.light.shadow; fs.mapSize.set(1024, 1024); fs.bias = -0.0004; fs.normalBias = 0.04; fs.camera.near = 0.15; fs.camera.far = 60; fs.radius = 2;
  }

  private async surfaceMaterial(id: string, feature: SurfaceFeature, o: { ao: boolean; lamps?: boolean; normalScale?: number; roughness?: number }): Promise<MeshStandardMaterial> {
    const q = this.textureQuality;
    const [map, normalMap, roughnessMap, aoMap] = await Promise.all([this.loader.surfaceTexture(id, 'color', q), this.loader.surfaceTexture(id, 'normal', q), this.loader.surfaceTexture(id, 'rough', q), o.ao ? this.loader.surfaceTexture(id, 'ao', q) : Promise.resolve(null)]);
    const m = new MeshStandardMaterial({ map, normalMap, roughnessMap, aoMap: aoMap as Texture | null, roughness: o.roughness ?? 1, metalness: 0 });
    m.normalScale.setScalar(o.normalScale ?? 1);
    this.surfaces.push({ mat: m, id, ao: o.ao, normalScale: o.normalScale ?? 1 });
    if (id === 'Concrete034') m.color.setRGB(0.44, 0.44, 0.43);
    if (id === 'Asphalt033') m.color.setRGB(0.85, 0.85, 0.85);
    return patchMaterial(m, { feature, lamps: o.lamps, fog: 'normal' });
  }

  async build(settings: Settings): Promise<void> {
    this.textureQuality = settings.graphics.textureQuality;
    const env = await this.loader.environment('beach_parking_1k');
    this.scene.environment = env; this.scene.environmentIntensity = 0.42; this.scene.environmentRotation.y = Math.PI * 0.15;
    labUniforms.uFogColor.value.setRGB(0.33, 0.37, 0.44);
    labUniforms.uFogDensity.value = FOG_PRESETS[this.fogPreset].density;
    this.sun.position.set(-30, 48, 26);

    // ---------- ground layers
    const [asphalt, concrete, grass] = await Promise.all([
      this.surfaceMaterial('Asphalt033', 'asphalt', { ao: true, lamps: true, normalScale: 1.0 }),
      this.surfaceMaterial('Concrete034', 'concrete', { ao: false, lamps: true, normalScale: 0.8 }),
      this.surfaceMaterial('Grass001', 'lawn', { ao: true, lamps: false, normalScale: 0.7 }),
    ]);
    const ground = new Group(); this.scene.add(ground);
    const addMesh = (g: BufferGeometry, m: MeshStandardMaterial, shadow = false): Mesh => { const me = new Mesh(g, m); me.receiveShadow = true; me.castShadow = shadow; ground.add(me); return me; };
    addMesh(worldPlane(-ROAD_HALF, ROAD_HALF, Z_FAR, Z_NEAR, 0, 3.2), asphalt);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -SIDEWALK_OUT : ROAD_HALF + 0.18, x1 = s < 0 ? -(ROAD_HALF + 0.18) : SIDEWALK_OUT;
      addMesh(worldBox(x0, x1, -0.25, 0.12, Z_FAR, Z_NEAR, 2.6), concrete);                         // sidewalk
      addMesh(worldBox(s < 0 ? -(ROAD_HALF + 0.18) : ROAD_HALF, s < 0 ? -ROAD_HALF : ROAD_HALF + 0.18, -0.25, 0.15, Z_FAR, Z_NEAR, 2.6), concrete); // curb
      addMesh(worldPlane(s < 0 ? -80 : SIDEWALK_OUT, s < 0 ? -SIDEWALK_OUT : 80, Z_FAR - 40, Z_NEAR, 0.04, 2.8), grass);   // lawn
    }

    // ---------- neighbourhood: lots, houses, fences, yards, trees, shrubs (Neighborhood.ts)
    const treeModel = await this.loader.model('small_trees').catch((e) => { console.warn('detailed trees unavailable, using generated trees', e); return null; });
    const hood = buildNeighborhood(this.scene, this.collision, env, treeModel);
    this.pads = hood.pads; this.stats.houses = hood.stats.houses; this.stats.trees = hood.stats.trees; this.hood = hood.stats;
    for (const p of hood.pads) addMesh(worldBox(p.x0, p.x1, -0.1, p.y, p.z0, p.z1, 2.6), concrete);
    this.scene.add(buildMailboxes(hood.mailboxes));
    for (const m of hood.mailboxes) this.collision.addCircle(m.x, m.z, 0.14, 'mailbox');

    // ---------- utility poles, wires, streetlights
    const [plain, withTx, car] = await Promise.all([this.loader.model('pole_plain'), this.loader.model('pole_transformer'), this.loader.model('covered_car')]);
    for (const m of [plain, withTx, car]) patchModel(m, 'grime');
    const poleX = -6.15; const zs = [16, -20, -56, -92, -128, -164, -200];
    const { group: poles, tops } = buildPoleLine(plain, withTx, { x: poleX, zs, transformerAt: [1, 4], lampStates: [] });
    this.scene.add(poles, buildWires(tops));
    for (const z of zs) this.collision.addCircle(poleX, z, 0.15, 'pole');
    const states: LampState[] = ['on', 'on', 'flicker', 'on', 'dead', 'on', 'on'];
    const lampBuild = buildLamps(tops, states, +1);
    this.lamps = lampBuild.lamps; this.scene.add(lampBuild.group); this.stats.lamps = this.lamps.length;

    // ---------- vehicles: tarped cars on driveways (from the lot plan) and two parked on the street
    this.scene.add(placeCars(car, [
      ...hood.carSpots,
      { x: ROAD_HALF - 1.05, z: -34, ry: 0.0, tint: 0.08 },
      { x: -(ROAD_HALF - 1.05), z: -118, ry: Math.PI, tint: 0.35 },
    ]));
    this.scene.children.at(-1)?.children.forEach((car) => { const b = new Box3().setFromObject(car); if (b.isEmpty()) return; this.collision.addBox((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, (b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2, 0, 'car'); });
    // world edges (the endless street arrives with chunk streaming in Phase 3; until then the Lab street has soft walls in the fog)
    const zc = (Z_NEAR + Z_FAR) / 2, zh = (Z_NEAR - Z_FAR) / 2;
    this.collision.addBox(0, Z_FAR - 3, 100, 3, 0, 'edge'); this.collision.addBox(0, Z_NEAR + 3, 100, 3, 0, 'edge');
    this.collision.addBox(-78 - 3, zc, 3, zh + 10, 0, 'edge'); this.collision.addBox(78 + 3, zc, 3, zh + 10, 0, 'edge');
    this.stats.colliders = this.collision.all.length;
    this.applyGraphics(settings.graphics);
    this.standIn.lodScale = settings.graphics.creatureLodDistance;
  }

  setFog(p: FogPresetName): void { this.fogPreset = p; labUniforms.uFogDensity.value = FOG_PRESETS[p].density; }

  applyGraphics(g: GraphicsSettings): void {
    labUniforms.uFogQuality.value = g.fogQuality === 'low' ? 0 : g.fogQuality === 'medium' ? 1 : 2;
    this.standIn.lodScale = g.creatureLodDistance;
    this.setShadowQuality(g.shadowQuality);
    if (g.textureQuality !== this.textureQuality) void this.setTextureQuality(g.textureQuality);
  }

  setShadowQuality(q: GraphicsSettings['shadowQuality']): void {
    this.shadowQuality = q;
    const size = q === 'low' ? 1024 : q === 'medium' ? 2048 : 4096;
    this.sun.castShadow = q !== 'off';
    if (q !== 'off' && this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.flashlight.light.castShadow = q === 'high';
  }

  async setTextureQuality(q: GraphicsSettings['textureQuality']): Promise<void> {
    this.textureQuality = q;
    for (const s of this.surfaces) {
      const [map, normalMap, roughnessMap, ao] = await Promise.all([this.loader.surfaceTexture(s.id, 'color', q), this.loader.surfaceTexture(s.id, 'normal', q), this.loader.surfaceTexture(s.id, 'rough', q), s.ao ? this.loader.surfaceTexture(s.id, 'ao', q) : Promise.resolve(null)]);
      s.mat.map = map; s.mat.normalMap = normalMap; s.mat.roughnessMap = roughnessMap; s.mat.aoMap = ao; s.mat.needsUpdate = true;
    }
  }

  private flickerFactor(t: number, seed: number): number {
    const burst = Math.sin(Math.floor(t / 3.0) * 12.9898 + seed) * 43758.5453; const inBurst = (burst - Math.floor(burst)) > 0.55;
    if (!inBurst) return 1;
    const h = Math.sin(Math.floor(t * 11) * 78.233 + seed) * 43758.5453; const f = h - Math.floor(h);
    return f > 0.45 ? 1 : f > 0.2 ? 0.25 : 0.0;
  }

  update(dt: number, time: number): void {
    const t = this.frozenTime ?? time;
    labUniforms.uTime.value = t;
    const cam = this.camera.position;
    // lamp factors, nearest-8 uniform list, and two real point lights crossfaded by distance
    const live: Array<{ l: Lamp; k: number; d: number }> = [];
    for (const l of this.lamps) {
      let k = l.state === 'dead' ? 0 : 1;
      if (l.state === 'flicker') { k = this.reducedFlashing ? 0.8 : this.flickerFactor(t, l.flickerSeed); if (l.lens) (l.lens.material as MeshBasicMaterial).color.setRGB(9 * k, 5.2 * k, 2.4 * k); }
      if (l.halo) l.halo.material.opacity = 0.9 * k;
      if (l.pool) (l.pool.material as MeshBasicMaterial).color.setRGB(0.30 * k, 0.15 * k, 0.058 * k);
      if (l.halo) { const d = cam.distanceTo(l.head); const s = Math.min(9, 0.9 + d * 0.05); l.halo.scale.set(s, s, 1); }
      live.push({ l, k, d: cam.distanceTo(l.head) });
    }
    live.sort((a, b) => a.d - b.d);
    const arr = labUniforms.uLampPos.value;
    for (let i = 0; i < MAX_LAMPS; i++) { const e = live[i]; if (e && e.k > 0.05) arr[i]!.copy(e.l.head); else arr[i]!.set(0, -1000, 0); }
    this.lampLights.forEach((pl, i) => { const e = live[i]; if (!e) { pl.intensity = 0; return; } pl.position.copy(e.l.head); pl.intensity = 48 * e.k * (1 - Math.min(1, Math.max(0, (e.d - 8) / 26))); });
    // sun/shadow follows the camera on a texel grid (no shimmer)
    const texel = 92 / (this.sun.shadow.mapSize.x || 2048);
    const sx = Math.floor(cam.x / texel) * texel, sz = Math.floor(cam.z / texel) * texel;
    this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx - 30, 48, sz + 26); this.sun.target.updateMatrixWorld();
    this.sky.follow(this.camera);
    this.flashlight.update(this.camera, labUniforms.uFogDensity.value, this.collision);
    this.standIn.update(this.camera);
    void dt;
  }

  setPose(p: Pose): void {
    this.camera.position.set(...p.pos);
    this.camera.rotation.set((p.pitchDeg * Math.PI) / 180, (p.yawDeg * Math.PI) / 180, 0, 'YXZ');
  }
}
