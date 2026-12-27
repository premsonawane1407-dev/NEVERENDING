/**
 * The way out of the hunt: one house a few streets away with every window lit. Get to its front walk and you are inside.
 * `findSafeHouse` picks it from the city's own lot records (no meshes needed, so it can be far beyond what is built), and `SafeHouseView` lights it.
 */
import { AdditiveBlending, BufferGeometry, CanvasTexture, Color, Group, Mesh, Sprite, SpriteMaterial, Vector3, type Object3D, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtmosphereSystem } from '../atmosphere/AtmosphereSystem';
import type { AtmoLight } from '../atmosphere/types';
import type { CityWorld } from '../city/CityWorld';
import { frameToWorld, frameYaw } from '../city/EdgeField';
import { windowPaneMaterial } from '../world/WindowGlass';
import { HOUSE_FRONT_X } from '../world/Layout';

export interface SafeHouse {
  /** the spot on the front walk that counts as inside */ x: number; z: number;
  /** the house as the city builds it: its place, its turn about the vertical and which design it is */ house: { x: number; y: number; z: number; yaw: number }; variant: number;
}
/** how close to the spot you have to be */
export const ARRIVE = 2.6;

/** A lit-looking house whose front door is between `min` and `max` metres (straight line) from `from`; null if the streets there have none. */
export function findSafeHouse(world: CityWorld, from: { x: number; z: number }, min: number, max: number, rnd: () => number = Math.random): SafeHouse | null {
  const R = max + 60, P = { x: 0, z: 0, tx: 0, tz: 0 };
  const near = world.ensure(from.x - R, from.z - R, from.x + R, from.z + R).filter((e) => { const d = Math.hypot((e.x0 + e.x1) / 2 - from.x, (e.z0 + e.z1) / 2 - from.z); return d > min - 40 && d < max + 40; });
  for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [near[i], near[j]] = [near[j]!, near[i]!]; }
  for (const e of near) {
    const good: SafeHouse[] = [];
    for (const lot of world.ctx(e).lots) {
      const v = world.lib.variants[lot.variant]!; if (v.glb || lot.zone === 'neglected') continue;      // (the downloaded houses have no separate windows to light)
      frameToWorld(e, -lot.doorZ, lot.side * (HOUSE_FRONT_X - 1.2), P); const x = P.x, z = P.z, d = Math.hypot(x - from.x, z - from.z); if (d < min || d > max) continue;
      frameToWorld(e, -lot.z0, lot.side * (HOUSE_FRONT_X + v.parts.footprint.d / 2), P);
      good.push({ x, z, variant: lot.variant, house: { x: P.x, y: lot.houseY + 0.04, z: P.z, yaw: (lot.side < 0 ? Math.PI / 2 : -Math.PI / 2) + frameYaw(e, -lot.z0) } });
    }
    if (good.length) return good[Math.floor(rnd() * good.length)]!;
  }
  return null;
}

function glowTexture(): Texture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,214,150,1)'); r.addColorStop(0.25, 'rgba(255,180,100,.45)'); r.addColorStop(1, 'rgba(255,150,70,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export class SafeHouseView {
  private readonly group = new Group();
  private readonly lights: AtmoLight[] = [];
  private readonly own: Array<{ dispose(): void }> = [];
  private readonly halo: SpriteMaterial;

  /** `prepare` (Lab.prepareToShow): the lit windows and the glow are kept hidden until their shaders are built, so the first sight of them down the street does not stall. */
  constructor(readonly spot: SafeHouse, world: CityWorld, scene: Object3D, private readonly atmosphere: AtmosphereSystem, prepare?: (o: Object3D) => Promise<void>) {
    const { house } = spot, parts = world.lib.variants[spot.variant]!.parts, cos = Math.cos(house.yaw), sin = Math.sin(house.yaw);
    const out = (lx: number, ly: number, lz: number): Vector3 => new Vector3(house.x + lx * cos + lz * sin, house.y + ly, house.z - lx * sin + lz * cos);
    // every window of this house, lit, laid over the street's own (which may be dark)
    const panes = Object.values(parts.windows).filter((g): g is BufferGeometry => !!g), geo = panes.length ? mergeGeometries(panes, false) : null;
    if (geo) {
      const mat = windowPaneMaterial({ lit: 1.4, cover: 1, light: 1, env: null, over: true });                              // the same glass as every house: warm lamps behind sheer curtains, brighter
      const windows = new Mesh(geo, mat); windows.position.set(house.x, house.y, house.z); windows.rotation.y = house.yaw; windows.name = 'safe_windows';
      this.group.add(windows); this.own.push(geo, mat);
    }
    const warm = new Color(1.0, 0.7, 0.38), front = parts.footprint.d / 2;
    for (const [lx, ly, lz, power, range] of [...parts.lightPoints.map(([x, y, z]) => [x, y, z + 0.25, 26, 16] as const), [0, 2.6, front + 1.4, 34, 20] as const, [0, 4.4, front + 2.6, 18, 22] as const]) {
      this.lights.push(atmosphere.addLight({ kind: 'point', position: out(lx, ly, lz), color: warm, intensity: power, range }));
    }
    const texture = glowTexture(); this.halo = new SpriteMaterial({ map: texture, color: new Color(1.0, 0.72, 0.42), transparent: true, opacity: 0.3, depthWrite: false, blending: AdditiveBlending, fog: false });
    const halo = new Sprite(this.halo); halo.position.copy(out(0, 3.4, front + 1.2)); halo.scale.set(9, 7, 1); halo.name = 'safe_halo'; this.group.add(halo); this.own.push(this.halo, texture);
    this.group.name = 'safe-house'; scene.add(this.group);
    if (prepare) { const g = this.group; g.visible = false; const show = (): void => { g.visible = true; }; prepare(g).then(show, show); }
  }

  /** a slow breathing of the glow, so that it reads as a light and not a mark */
  update(time: number): void { this.halo.opacity = 0.28 + 0.06 * Math.sin(time * 1.7); }

  dispose(): void { for (const l of this.lights) this.atmosphere.removeLight(l); this.lights.length = 0; for (const o of this.own) o.dispose(); this.group.removeFromParent(); }
}
