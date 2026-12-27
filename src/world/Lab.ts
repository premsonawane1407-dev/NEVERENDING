import {
  Box3, BoxGeometry, BufferGeometry, Color, DirectionalLight, Group, Mesh, type Material, type Object3D, MeshStandardMaterial, PerspectiveCamera, PointLight, Raycaster, Scene, Texture, MeshBasicMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AssetLoader } from '../assets/Loader';
import { CollisionWorld } from '../physics/Collision2D';
import { Gameplay } from '../gameplay/Gameplay';
import { Furnisher } from './interiors/Furnisher';
import type { GroundSample, GroundSampler } from '../player/PlayerController';
import type { GraphicsSettings, Settings } from '../core/Settings';
import { Flashlight } from '../fx/Flashlight';
import { AtmosphereSystem } from '../atmosphere/AtmosphereSystem';
import { DustMotes } from '../atmosphere/Dust';
import { shapeWeight } from '../atmosphere/Zones';
import { RainStreaks } from '../atmosphere/Rain';
import { rainRequested, Weather } from '../atmosphere/Weather';
import { ENV_PRESETS, type EnvironmentPreset, type EnvPresetName } from '../atmosphere/Presets';
import type { AtmoLight } from '../atmosphere/types';
import { labStreetZones } from './LabAtmosphere';
import { StandIn } from '../lab/StandIn';
import { buildNeighborhood, type NeighborhoodResult } from './Neighborhood';
import { StreetGrade } from './Grading';
import { CityStreamer } from '../city/CityStreamer';
import { CityWorld } from '../city/CityWorld';
import { roadFrame } from '../city/CityMaterials';
import { cityRequested, citySeed, findSpawn, type Spawn } from '../city/CityScene';
import { HouseLibrary } from '../city/HouseLibrary';
import { prepareCityAssets } from '../city/LotBuild';
import { prepareFlora } from '../city/Flora';
import type { CarKind } from '../city/PackSpecs';
import { prepareCar, prepareStreetPack, type PackModel } from '../city/StreetPack';
import { lampLensMaterial } from '../city/Furniture';
import { GLB_HOUSES, prepareGlbHouse } from '../city/GlbHouses';
import type { Unit } from '../city/RoadMesh';
import { buildGround } from './GroundMesh';
import { Terrain } from './Terrain';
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

interface Surface { mat: MeshStandardMaterial; id: string; ao: boolean; normalScale: number }

export class Lab {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(62, 16 / 9, 0.08, 700);
  readonly sky = new Sky();
  readonly flashlight = new Flashlight();
  /** Lights, zones and quality of the air: volumetric beams, Tyndall scatter, lit dust (src/atmosphere). */
  readonly atmosphere = new AtmosphereSystem();
  private readonly dust = new DustMotes();
  /** The rain over the night (atmosphere/Weather.ts), and its falling streaks (atmosphere/Rain.ts); the ground's wetness follows it. */
  readonly weather = new Weather(rainRequested());
  private readonly rainStreaks = new RainStreaks();
  private lampAtmo: AtmoLight[] = [];
  private readonly lensOnMats: Array<{ color: Color }> = [];
  private readonly keyDir = new Vector3(-30, 48, 26).normalize();
  private lampMul = 1; private porchLevel = 1;
  /** Opacity of the lamp halo sprite while the air scatters light itself (calibrated so the total glare matches the approved look: tools/perf/atmo-guard.mjs). */
  haloWithAir = 0.55;
  envName: EnvPresetName = 'dusk';
  /** Exposure the current time of day asks of the camera (EV bias and the cap on the auto exposure's brightening): read by the app's lens sync. */
  envExposureEv = 0; envMaxEv = 3; envSaturation = 1; envContrast = 1; onEnvironment: ((p: EnvironmentPreset, tick: boolean) => void) | null = null;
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
  /** doors, house floors, things to use, noises (src/gameplay): the city's walk-in houses register here as they stream in */
  readonly gameplay = new Gameplay(this.collision);
  /** the furniture of the walk-in houses near the player (world/interiors/Furnisher.ts), once the city is built */
  furnisher: Furnisher | null = null;
  /** World elevation + street grading (road, lots, walls, ramps). `?flat` in the URL restores the old flat ground for comparison. */
  readonly terrain = new Terrain({ ox: -1600, oz: -1600, amplitude: typeof location !== 'undefined' && new URLSearchParams(location.search).has('flat') ? 0 : 1 });
  readonly grade = new StreetGrade(this.terrain);
  /** City mode (?world=city): the streamed, curved, hilly street network replaces the straight Lab street. */
  city: CityStreamer | null = null; spawn: Spawn | null = null;
  /** Set before `build`: choose where the city starts instead of `findSpawn` (the cinematic menu starts at its hero place, src/menu). Return null to fall back. */
  spawnOverride: ((world: CityWorld) => Spawn | null) | null = null;
  /** Called with the street lamps of a streamed unit just before they join `lamps` (the opening holds late arrivals dark until its own lamps have lit). */
  onLampsLoaded: ((lamps: Lamp[]) => void) | null = null;
  private readonly gs: GroundSample = { y: 0, surface: 'grass' };
  groundY(x: number, z: number): number { if (this.city) { this.city.world.surfaceAt(x, z, this.gs); const f = this.gameplay.ground(x, z, this.gs.y); return f ? f.y : this.gs.y; } return this.grade.groundY(x, z); }
  private groundGroup: Group | null = null; private readonly downRay = new Raycaster();
  /** Debug/audit: height of the actually drawn ground meshes under (x, z), found by a ray cast straight down (null = nothing there). */
  meshGroundY(x: number, z: number): number | null {
    if (!this.groundGroup) return null; this.downRay.set(new Vector3(x, 200, z), new Vector3(0, -1, 0)); const hit = this.downRay.intersectObject(this.groundGroup, true)[0]; return hit ? hit.point.y : null;
  }
  hood: NeighborhoodResult['stats'] | null = null;
  /** True ground height and surface type under (x, z): the same functions that build the meshes. */
  readonly ground: GroundSampler = { sample: (x: number, z: number, out: GroundSample): void => { if (this.city) { this.city.world.surfaceAt(x, z, out); const f = this.gameplay.ground(x, z, out.y); if (f) { out.y = f.y; out.surface = f.surface; } } else this.grade.surfaceAt(x, z, out); } };

  constructor(readonly renderer: LabRenderer, private readonly loader: AssetLoader) {
    this.scene.add(this.camera);
    this.camera.add(this.flashlight.group);
    this.atmosphere.bindFlashlight(this.flashlight.light); this.atmosphere.bindKeyLight(this.sun); renderer.atmosphere = this.atmosphere;
    this.scene.add(this.dust.points); this.scene.add(this.rainStreaks.lines);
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
    if (cityRequested()) { await this.buildCity(env, settings, roadFrame(asphalt), roadFrame(concrete), grass); return; }
    // ---------- neighbourhood: lots, houses, fences, yards, trees, shrubs (Neighborhood.ts)
    const treeModel = await this.loader.model('small_trees').catch((e) => { console.warn('detailed trees unavailable, using generated trees', e); return null; });
    const hood = buildNeighborhood(this.scene, this.collision, env, treeModel, this.grade);
    this.stats.houses = hood.stats.houses; this.stats.trees = hood.stats.trees; this.hood = hood.stats;
    // ---------- ground: road, curbs, sidewalk, curb cuts, driveways, walks + stairs, block walls, lawn (all from StreetGrade)
    const built = buildGround(this.grade, { asphalt, concrete, grass }); this.scene.add(built.group); this.groundGroup = built.group;
    for (const w of built.colliders) this.collision.addBox(w.cx, w.cz, w.hx, w.hz, 0, 'wall');
    // house foundations reach down to the lowest ground under each footprint
    if (hood.skirts.length) {
      const parts = hood.skirts.map((s) => { const g = new BoxGeometry(s.w, s.yTop - s.yBottom, s.d); g.translate(0, (s.yTop + s.yBottom) / 2, 0); g.rotateY(s.rot); g.translate(s.x, 0, s.z); return planarUV(g, 2.6); });
      const sk = new Mesh(mergeGeometries(parts) as BufferGeometry, concrete); sk.receiveShadow = true; this.scene.add(sk);
    }
    this.scene.add(buildMailboxes(hood.mailboxes));
    for (const m of hood.mailboxes) this.collision.addCircle(m.x, m.z, 0.14, 'mailbox');

    // ---------- utility poles, wires, streetlights
    const [plain, withTx, car] = await Promise.all([this.loader.model('pole_plain'), this.loader.model('pole_transformer'), this.loader.model('covered_car')]);
    for (const m of [plain, withTx, car]) patchModel(m, 'grime');
    const poleX = -6.15; const zs = [16, -20, -56, -92, -128, -164, -200];
    const { group: poles, tops } = buildPoleLine(plain, withTx, { x: poleX, zs, transformerAt: [1, 4], lampStates: [], groundY: (z) => this.grade.groundY(poleX, z) });
    this.scene.add(poles, buildWires(tops));
    for (const z of zs) this.collision.addCircle(poleX, z, 0.15, 'pole');
    const states: LampState[] = ['on', 'on', 'flicker', 'on', 'dead', 'on', 'on'];
    const lampBuild = buildLamps(tops, states, +1, (z) => ({ y: this.grade.roadEdge(z) + 0.07, pitch: Math.atan(this.terrain.gradeZ(0, z)) }));
    this.lamps = lampBuild.lamps; this.scene.add(lampBuild.group); this.stats.lamps = this.lamps.length;
    lampBuild.group.traverse((o) => { const m = (o as Mesh).material as { color?: Color } | undefined; if (m?.color && m.color.r > 8) this.lensOnMats.push(m as { color: Color }); });
    // the air sees the same lamps: a cobra-head cone per luminaire (weight follows the lamp's flicker / dead state), a warm bulb per wall lantern
    this.lampAtmo = this.lamps.map((l) => this.atmosphere.addLight({ kind: 'luminaire', position: l.head, tag: 'street' }));
    for (const p of hood.porchLights) this.atmosphere.addLight({ kind: 'point', position: new Vector3(p.x, p.y, p.z), color: new Color(1.0, 0.68, 0.36), intensity: 9, range: 12, scatter: 5, tag: 'porch' });
    for (const r of labStreetZones((x, z) => this.grade.groundY(x, z))) this.atmosphere.zones.add(r);
    { const e = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('env') : null; if (e && e in ENV_PRESETS) this.applyEnvironment(e as EnvPresetName); }

    // ---------- vehicles: tarped cars on driveways (from the lot plan) and two parked on the street
    this.scene.add(placeCars(car, [
      ...hood.carSpots,
      { x: ROAD_HALF - 1.05, z: -34, ry: 0.0, tint: 0.08 },
      { x: -(ROAD_HALF - 1.05), z: -118, ry: Math.PI, tint: 0.35 },
    ], (x, z) => this.grade.groundY(x, z)));
    this.scene.children.at(-1)?.children.forEach((car) => { const b = new Box3().setFromObject(car); if (b.isEmpty()) return; this.collision.addBox((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, (b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2, 0, 'car'); });
    // world edges (the endless street arrives with chunk streaming in Phase 3; until then the Lab street has soft walls in the fog)
    const zc = (Z_NEAR + Z_FAR) / 2, zh = (Z_NEAR - Z_FAR) / 2;
    this.collision.addBox(0, Z_FAR - 3, 100, 3, 0, 'edge'); this.collision.addBox(0, Z_NEAR + 3, 100, 3, 0, 'edge');
    this.collision.addBox(-78 - 3, zc, 3, zh + 10, 0, 'edge'); this.collision.addBox(78 + 3, zc, 3, zh + 10, 0, 'edge');
    this.stats.colliders = this.collision.all.length;
    this.applyGraphics(settings.graphics);
    this.standIn.lodScale = settings.graphics.creatureLodDistance;
  }

  /** Street lights and porch lights of a streamed unit join (or leave) the Lab's lamp list and the atmosphere. */
  private cityUnitLoaded(u: Unit): void {
    this.gameplay.unitLoaded(u); this.furnisher?.unitLoaded(u);
    for (const h of u.indoors ?? []) this.atmosphere.zones.add({ id: h.id, tag: 'indoors', shape: { kind: 'circle', x: h.x, z: h.z, r: h.r, feather: 0.8 }, params: { dust: 0.55, shafts: 0.6, scatter: 0.55, noise: 0.2 }, fog: { gain: 0.12, y: h.y + 1.4, height: 1.6 } });   // still, dusty air indoors: no street haze, but dust in a torch beam
    if (u.lamps?.length) this.onLampsLoaded?.(u.lamps);
    for (const l of u.lamps ?? []) { this.lamps.push(l); this.lampAtmo.push(this.atmosphere.addLight({ kind: 'luminaire', position: l.head, tag: 'street' })); }
    const porch = u.group.userData['porch'] as Array<{ x: number; y: number; z: number }> | undefined;
    if (porch?.length) u.group.userData['porchHandles'] = porch.map((p) => this.atmosphere.addLight({ kind: 'point', position: new Vector3(p.x, p.y, p.z), color: new Color(1.0, 0.68, 0.36), intensity: 9, range: 12, scatter: 5, tag: 'porch', weight: this.porchLevel }));
    this.stats.lamps = this.lamps.length;
  }
  private cityUnitUnloaded(u: Unit): void {
    this.gameplay.unitUnloaded(u); this.furnisher?.unitUnloaded(u);
    for (const h of u.indoors ?? []) this.atmosphere.zones.remove(h.id);
    for (const l of u.lamps ?? []) { const i = this.lamps.indexOf(l); if (i >= 0) { this.lamps.splice(i, 1); const a = this.lampAtmo.splice(i, 1)[0]; if (a) this.atmosphere.removeLight(a); } }
    const hs = u.group.userData['porchHandles'] as AtmoLight[] | undefined; if (hs) for (const h of hs) this.atmosphere.removeLight(h);
    this.stats.lamps = this.lamps.length;
  }

  /** The infinite city (src/city): materials, world, streamer, spawn; lights/atmosphere/flashlight stay the Lab's. */
  private async buildCity(env: Texture, settings: Settings, asphalt: MeshStandardMaterial, concrete: MeshStandardMaterial, grass: MeshStandardMaterial): Promise<void> {
    // houses from the owner's downloaded models join the library before any street is planned
    const lib = new HouseLibrary(env);
    await lib.useInteriorTextures((id, map) => this.loader.surfaceTexture(id, map, this.textureQuality));     // photographic floors, walls, tile (ambientCG)
    for (const spec of GLB_HOUSES) { const m = await this.loader.model(spec.name).catch(() => null); if (!m) continue; patchModel(m, 'grime', null); lib.addGlb(prepareGlbHouse(m, spec)); /* colour grade: city/GlbGrade, applied in prepareGlbHouse */ }
    const world = new CityWorld(citySeed(), lib); this.spawn = this.spawnOverride?.(world) ?? findSpawn(world);
    const [treeModel, car, plain, withTx, propModel, hoopModel, wreckModel, classicModel] = await Promise.all(['small_trees', 'covered_car', 'pole_plain', 'pole_transformer', 'street_props', 'basketball_hoop', 'abandoned_sedan', 'sedan_1936'].map((n) => this.loader.model(n).catch(() => null)));
    for (const m of [car, plain, withTx]) if (m) patchModel(m, 'grime');
    for (const m of [propModel, hoopModel, wreckModel, classicModel]) if (m) patchModel(m, 'grime', null);      // fog + grime; the street grade is applied when they are flattened (city/StreetPack)
    const [vPine, vPineLod, vTrees, vGrass, vDaisies, vWillow, vPack] = await Promise.all(['pine_tree', 'pine_tree_lod', 'trees_collection', 'grass_tufts', 'daisies', 'willow_shrub', 'vegetation_pack'].map((n) => this.loader.model(n).catch(() => null)));
    const flora = prepareFlora({ pine: vPine, pineLod: vPineLod, collection: vTrees, grass_tufts: vGrass, daisies: vDaisies, willow_shrub: vWillow, vegetation_pack: vPack });
    const cars: Partial<Record<CarKind, PackModel>> = {}; { const w = wreckModel && prepareCar(wreckModel), c = classicModel && prepareCar(classicModel); if (w) cars.wreck = w; if (c) cars.classic = c; }
    const city = new CityStreamer(world, { asphalt, concrete, grass }, this.collision, prepareCityAssets(treeModel ?? null, car ?? null, concrete, plain && withTx ? { plain, tx: withTx } : null, { cars, pack: prepareStreetPack({ street_props: propModel, basketball_hoop: hoopModel }), flora })); this.city = city;
    this.lensOnMats.push(lampLensMaterial()); this.furnisher = new Furnisher(this.loader, world.lib, this.collision); this.furnisher.prepare = (g) => this.prepareToShow(g); this.scene.add(this.furnisher.group); city.onLoad = (_k, u) => this.cityUnitLoaded(u); city.onUnload = (_k, u) => this.cityUnitUnloaded(u); this.scene.add(city.group); this.groundGroup = city.group;
    city.preload(this.spawn.x, this.spawn.z);
    this.camera.position.set(this.spawn.x, 1.45 + world.groundY(this.spawn.x, this.spawn.z), this.spawn.z); this.camera.rotation.set(0, this.spawn.yaw, 0, 'YXZ');
    { const e = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('env') : null; if (e && e in ENV_PRESETS) this.applyEnvironment(e as EnvPresetName); }
    this.stats.colliders = this.collision.all.length;
    this.applyGraphics(settings.graphics); this.standIn.lodScale = settings.graphics.creatureLodDistance;
  }

  setFog(p: FogPresetName): void { this.fogPreset = p; labUniforms.uFogDensity.value = FOG_PRESETS[p].density; }

  applyGraphics(g: GraphicsSettings): void {
    labUniforms.uFogQuality.value = g.fogQuality === 'low' ? 0 : g.fogQuality === 'medium' ? 1 : 2;
    this.standIn.lodScale = g.creatureLodDistance;
    this.atmosphere.setQuality(g.atmosphere); this.flashlight.setVolumetric(g.atmosphere !== 'off');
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
    await this.city?.world.lib.useInteriorTextures((id, map) => this.loader.surfaceTexture(id, map, q));
  }

  private flickerFactor(t: number, seed: number): number {
    const burst = Math.sin(Math.floor(t / 3.0) * 12.9898 + seed) * 43758.5453; const inBurst = (burst - Math.floor(burst)) > 0.55;
    if (!inBurst) return 1;
    const h = Math.sin(Math.floor(t * 11) * 78.233 + seed) * 43758.5453; const f = h - Math.floor(h);
    return f > 0.45 ? 1 : f > 0.2 ? 0.25 : 0.0;
  }

  /**
   * Get something that is about to come into view ready, so that its first frame does not stall: its shaders are built the way the scene pass will want them, with the
   * torch as it is and then the other way (it changes the number of lights), in the background where the driver can (Renderer.precompileAsync), and its textures are
   * uploaded. The work is spread over frames, about 3 ms of it a frame, one material at a time (building a program's source is itself a few ms of script).
   * The usual answer to "hitch on first sight" (Unreal's PSO precaching, Unity's ShaderVariantCollection.WarmUp, three.js compileAsync): build before it is drawn.
   */
  async prepareToShow(root: Object3D): Promise<void> {
    const BUDGET = 3, frame = (): Promise<void> => new Promise<void>((r) => requestAnimationFrame(() => r()));
    const parts: Object3D[] = [], seen = new Set<Material>(), textures = new Set<Texture>();
    root.traverse((o) => {
      const m = (o as Mesh).material; if (!m) return; const mats = Array.isArray(m) ? m : [m];
      for (const mat of mats) for (const v of Object.values(mat)) if (v && (v as Texture).isTexture) textures.add(v as Texture);
      if (mats.some((x) => !seen.has(x))) { mats.forEach((x) => seen.add(x)); parts.push(o); }
    });
    const F = this.flashlight, ready: Array<Promise<void>> = []; let spent = 0;
    const tick = async (t0: number): Promise<void> => { spent += performance.now() - t0; if (spent > BUDGET) { spent = 0; await frame(); } };
    for (const other of [false, true]) for (const o of parts) {
      const t0 = performance.now(), on = F.on; F.setOn(other ? !on : on);
      try { ready.push(this.renderer.precompileAsync(o, this.camera, this.scene)); } finally { F.setOn(on); }
      await tick(t0);
    }
    for (const tex of textures) { const t0 = performance.now(); this.renderer.gl.initTexture(tex); await tick(t0); }
    await Promise.all(ready);
  }

  update(dt: number, time: number): void {
    const t = this.frozenTime ?? time;
    labUniforms.uTime.value = t;
    const cam = this.camera.position;
    this.furnisher?.update(dt, cam.x, cam.z);
    // lamp factors, nearest-8 uniform list, and two real point lights crossfaded by distance
    const live: Array<{ l: Lamp; k: number; d: number }> = []; let li = 0;
    for (const l of this.lamps) {
      let k = l.state === 'dead' ? 0 : 1;
      if (l.override !== undefined) { k = l.override; if (l.lens) (l.lens.material as MeshBasicMaterial).color.setRGB(9 * k * this.lampMul, 5.2 * k * this.lampMul, 2.4 * k * this.lampMul); }
      else if (l.state === 'flicker') { k = this.reducedFlashing ? 0.8 : this.flickerFactor(t, l.flickerSeed); if (l.lens) (l.lens.material as MeshBasicMaterial).color.setRGB(9 * k, 5.2 * k, 2.4 * k); }
      k *= this.lampMul; { const a = this.lampAtmo[li++]; if (a) a.weight = k; }
      if (l.halo) l.halo.material.opacity = (this.atmosphere.quality === 'off' ? 0.9 : this.haloWithAir) * k;   // with the volumetric air the sprite is only the lens glare; `off` is the approved legacy look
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
    if (this.city) { this.city.update(cam.x, cam.z); this.city.trees.cull(this.camera); this.stats.colliders = this.collision.all.length; }   // (trees: culled per instance, TreeLod.ts)
    const gy = this.groundY(cam.x, cam.z);                                                      // the shadow box follows the ground the camera stands on
    this.sun.target.position.set(sx, gy, sz); this.sun.position.set(sx + this.keyDir.x * 62, gy + this.keyDir.y * 62, sz + this.keyDir.z * 62); this.sun.target.updateMatrixWorld();
    this.sky.follow(this.camera);
    this.flashlight.update(this.camera, labUniforms.uFogDensity.value, this.collision);
    this.standIn.update(this.camera);
    this.atmosphere.update(this.camera, dt, t, this.frozenTime !== null); this.dust.update(this.camera, this.atmosphere);
    if (this.frozenTime === null) this.weather.update(dt);
    { const c = this.camera.position; let cover = 0; for (const r of this.atmosphere.zones.regions) if (r.tag === 'indoors') cover = Math.max(cover, shapeWeight(r.shape, c.x, c.z)); this.rainStreaks.update(this.camera, this.atmosphere, this.weather.rain, cover); }
    labUniforms.uWet.value = this.weather.wet; labUniforms.uRain.value = this.weather.rain;                                                  // (frozen time = a deterministic still: settle, do not advance)
  }

  /** Time of day / weather: sky, fog colour, key light, lamps, shaft strength (atmosphere/Presets). The default is the owner's overcast dusk. */
  applyEnvironment(name: EnvPresetName): void { this.envName = name; this.applyPreset(ENV_PRESETS[name], false); }
  /** Apply any preset object: a named one, or a blend of two (the day / night cycle passes `tick` = true every few frames so the app can skip the work it only needs on a real change). */
  applyPreset(p: EnvironmentPreset, tick: boolean): void {
    this.atmosphere.usePreset(p);
    labUniforms.uFogColor.value.setRGB(...p.fogColor); this.sky.zenith.setRGB(...p.zenith); this.sky.glowCol.setRGB(...p.glowColor); this.sky.glowDir.set(...p.glowDir); this.sky.sunDisc.value = p.sunDisc;
    this.sun.color.setRGB(...p.keyColor); this.sun.intensity = p.keyIntensity; this.keyDir.set(...p.keyDir).normalize();
    this.scene.environmentIntensity = p.envIntensity; this.lampMul = p.lampsOn ? p.lampLevel : 0;
    for (const m of this.lensOnMats) m.color.setRGB(9 * this.lampMul, 5.2 * this.lampMul, 2.4 * this.lampMul);
    this.porchLevel = p.lampLevel; for (const l of this.atmosphere.lights) if (l.tag === 'porch') l.weight = p.lampLevel;   // the porch lanterns' glow in the air
    this.city?.world.lib.setGlow(p.windowGlow, p.lampLevel);                                  // lit windows and porch lanterns: dimmer at night, out in the blackout
    this.envExposureEv = p.exposureEv; this.envMaxEv = p.maxEv; this.envSaturation = p.saturation; this.envContrast = p.contrast;
    this.flashlight.light.angle = p.torchAngle; this.flashlight.power = p.torchPower; this.flashlight.light.intensity = this.flashlight.power * this.flashlight.gain; // the torch's cone (wider, and so softer, in the blackout); the strength now, not a frame later (a frozen app, a pause, a test reads it at once)
    this.onEnvironment?.(p, tick);
  }

  setPose(p: Pose): void {
    this.camera.position.set(p.pos[0], p.pos[1] + this.groundY(p.pos[0], p.pos[2]), p.pos[2]);      // pose heights are eye heights above the local ground
    this.camera.rotation.set((p.pitchDeg * Math.PI) / 180, (p.yawDeg * Math.PI) / 180, 0, 'YXZ');
  }
}
