/**
 * The window sighting's view of the real street (WindowSighting.ts): the windows of the houses the game built (their records, world/House.ts `windowList`),
 * whether the player can see one, and the lit room with her silhouette laid over a window's own glass while she is there.
 */
import { CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type Camera, type Object3D, type Texture } from 'three';
import type { AtmosphereSystem } from '../../atmosphere/AtmosphereSystem';
import type { AtmoLight } from '../../atmosphere/types';
import type { CityWorld } from '../../city/CityWorld';
import { frameToWorld, frameYaw } from '../../city/EdgeField';
import type { CollisionWorld } from '../../physics/Collision2D';
import { HOUSE_FRONT_X } from '../../world/Layout';
import { patchMaterial } from '../../world/materials';
import { SIGHT_RANGE, TALL } from '../../characters/encounter/SightingHost';
import type { WindowHost, WindowOverlay, WindowSite } from './WindowSighting';

/** Every window (not one already lit) of the procedural houses within `r` of (x, z). The downloaded houses have no records: their windows are painted on. */
export function windowsNear(world: CityWorld, x: number, z: number, r: number, out: WindowSite[]): WindowSite[] {
  out.length = 0; const P = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const e of world.ensure(x - r - 40, z - r - 40, x + r + 40, z + r + 40)) {
    for (const lot of world.ctx(e).lots) {
      const v = world.lib.variants[lot.variant]!; if (v.glb || !v.parts.windowList.length) continue;
      frameToWorld(e, -lot.z0, lot.side * (HOUSE_FRONT_X + v.parts.footprint.d / 2), P);                     // the house's centre, as SafeHouse.ts finds it
      if (Math.hypot(P.x - x, P.z - z) > r + 20) continue;
      const hx = P.x, hy = lot.houseY + 0.04, hz = P.z, yaw = (lot.side < 0 ? Math.PI / 2 : -Math.PI / 2) + frameYaw(e, -lot.z0), c = Math.cos(yaw), s = Math.sin(yaw);
      v.parts.windowList.forEach((w, i) => {
        if (w.variant === 'lit') return;
        const wx = hx + w.x * c + w.z * s, wz = hz - w.x * s + w.z * c; if (Math.hypot(wx - x, wz - z) > r) return;
        const bottom = hy + w.y - w.h / 2;
        out.push({ x: wx, y: hy + w.y, z: wz, nx: Math.sin(yaw + w.ry), nz: Math.cos(yaw + w.ry), w: w.w, h: w.h, floor: bottom - 0.8, id: `${e.id}:${lot.z0.toFixed(1)}:${i}` });
      });
    }
  }
  return out;
}

/** Her, from behind, against the light: a dark shape with soft edges (hair down past the shoulders, the saw's bar at her side), drawn to the pane's own size. */
function silhouette(w: number, h: number, floorBelow: number): Texture {
  const PX = 64, cw = Math.round(w * PX), ch = Math.round(h * PX), c = document.createElement('canvas'); c.width = cw * 3; c.height = ch;             // three panes wide: she can step out of the middle one
  const g = c.getContext('2d')!, y = (m: number): number => ch - (m - floorBelow) * PX, x0 = cw * 1.5;                                       // m: height above the pane's bottom edge minus the floor depth
  g.filter = 'blur(1.2px)'; g.fillStyle = 'rgba(6,4,3,0.96)';
  const top = 1.66;                                                                                                                       // her height, metres above her floor
  g.beginPath(); g.ellipse(x0, y(top - 0.12), 0.085 * PX, 0.12 * PX, 0, 0, Math.PI * 2); g.fill();                                           // head
  g.beginPath(); g.moveTo(x0 - 0.11 * PX, y(top - 0.12)); g.quadraticCurveTo(x0 - 0.16 * PX, y(1.25), x0 - 0.12 * PX, y(1.12));                 // hair, falling past the shoulders
  g.lineTo(x0 + 0.12 * PX, y(1.12)); g.quadraticCurveTo(x0 + 0.16 * PX, y(1.25), x0 + 0.11 * PX, y(top - 0.12)); g.fill();
  g.fillRect(x0 - 0.05 * PX, y(1.46), 0.1 * PX, 0.1 * PX);                                                                               // neck
  g.beginPath(); g.moveTo(x0 - 0.2 * PX, y(1.38)); g.quadraticCurveTo(x0, y(1.44), x0 + 0.2 * PX, y(1.38));                                 // shoulders, arms down, torso, hips
  g.lineTo(x0 + 0.22 * PX, y(1.0)); g.lineTo(x0 + 0.19 * PX, y(0.75)); g.lineTo(x0 + 0.17 * PX, y(0)); g.lineTo(x0 - 0.17 * PX, y(0)); g.lineTo(x0 - 0.19 * PX, y(0.75)); g.lineTo(x0 - 0.22 * PX, y(1.0)); g.closePath(); g.fill();
  g.save(); g.translate(x0 + 0.24 * PX, y(0.8)); g.rotate(0.35); g.fillRect(0, -0.05 * PX, 0.62 * PX, 0.1 * PX); g.restore();                  // the saw's bar, hanging from her right hand
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

let ROOM: Texture | null = null;
/** The room behind her: a wall lit by one lamp off to the side, nothing else in it, so that her shape is the only thing against the light. */
function emptyRoom(): Texture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 96; const g = c.getContext('2d')!;
  const wall = g.createLinearGradient(0, 0, 0, 96); wall.addColorStop(0, '#9a7442'); wall.addColorStop(1, '#5a3c1c'); g.fillStyle = wall; g.fillRect(0, 0, 64, 96);
  const lamp = g.createRadialGradient(46, 40, 2, 46, 40, 60); lamp.addColorStop(0, 'rgba(255,220,160,0.95)'); lamp.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = lamp; g.fillRect(0, 0, 64, 96);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
export function windowHost(o: { world: CityWorld; scene: Object3D; camera: Camera; collision: CollisionWorld; atmosphere: AtmosphereSystem; player(out: { x: number; z: number; yaw: number }): void }): WindowHost {
  const list: WindowSite[] = [], eye = new Vector3(), tmp = new Vector3();
  const sees = (w: WindowSite): boolean => {
    o.camera.updateMatrixWorld(); eye.setFromMatrixPosition(o.camera.matrixWorld);
    const px = w.x + w.nx * 0.6, pz = w.z + w.nz * 0.6, dx = px - eye.x, dz = pz - eye.z, d = Math.hypot(dx, dz); if (d > SIGHT_RANGE) return false;
    tmp.set(w.x, w.y, w.z).project(o.camera); if (tmp.z > 1 || Math.abs(tmp.x) > 1.05 || Math.abs(tmp.y) > 1.05) return false;          // in the picture
    return !(d > 1 && o.collision.raycast(eye.x, eye.z, dx / d, dz / d, d, TALL) < d - 0.3);
  };
  return {
    player: o.player,
    windows() { const P = { x: 0, z: 0, yaw: 0 }; o.player(P); return windowsNear(o.world, P.x, P.z, 36, list); },
    sees,
    clear(w) {
      const P = { x: 0, z: 0, yaw: 0 }; o.player(P); const tx = -w.nz, tz = w.nx;                                             // across the pane
      for (const k of [-0.6, 0, 0.6]) {
        const qx = w.x + w.nx * 0.5 + tx * k * w.w, qz = w.z + w.nz * 0.5 + tz * k * w.w, dx = qx - P.x, dz = qz - P.z, d = Math.hypot(dx, dz);
        if (d > 1 && o.collision.raycast(P.x, P.z, dx / d, dz / d, d) < d - 0.3) return false;                               // anything solid at all: a trunk, a pole, a fence post, a car
      }
      return true;
    },
    show(w, side): WindowOverlay {
      ROOM ??= emptyRoom();
      const grp = new Group(), yaw = Math.atan2(w.nx, w.nz); grp.position.set(w.x + w.nx * 0.024, w.y, w.z + w.nz * 0.024); grp.rotation.y = yaw;
      const room = patchMaterial(new MeshBasicMaterial({ map: ROOM, color: new Color(3.0, 2.3, 1.45), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), { feature: 'none', fog: 'normal' });
      const fig = silhouette(w.w, w.h, w.y - w.h / 2 - w.floor), figMat = patchMaterial(new MeshBasicMaterial({ map: fig, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), { feature: 'none', fog: 'normal' });
      fig.repeat.set(1 / 3, 1); fig.offset.set(1 / 3, 0);
      const geo = new PlaneGeometry(w.w, w.h), a = new Mesh(geo, room), b = new Mesh(geo, figMat); b.position.z = 0.004; grp.add(a, b); o.scene.add(grp);
      const light: AtmoLight = o.atmosphere.addLight({ kind: 'point', position: new Vector3(w.x + w.nx * 0.5, w.y, w.z + w.nz * 0.5), color: new Color(1.0, 0.72, 0.42), intensity: 10, range: 7 });
      void side;
      return {
        set(k, offset, sway) {
          room.color.setRGB(3.0 * k, 2.3 * k, 1.45 * k); figMat.opacity = k > 0 ? 1 : 0; light.weight = k;
          fig.offset.set(1 / 3 - offset / 3 + sway / (w.w * 3), 0);                                                                           // the canvas is three panes wide; offset 1 slides her out of the middle one
        },
        dispose() { grp.removeFromParent(); geo.dispose(); room.dispose(); figMat.dispose(); fig.dispose(); o.atmosphere.removeLight(light); },
      };
    },
  };
}
