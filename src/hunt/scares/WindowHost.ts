/**
 * The window sighting's view of the real street (WindowSighting.ts): the windows of the houses the game built (their records, world/House.ts `windowList`),
 * whether the player can see one, and the lit room with her silhouette laid over a window's own glass while she is there.
 */
import { CanvasTexture, Color, Mesh, PlaneGeometry, SRGBColorSpace, Vector3, type Camera, type Object3D, type Texture } from 'three';
import type { AtmosphereSystem } from '../../atmosphere/AtmosphereSystem';
import type { AtmoLight } from '../../atmosphere/types';
import type { CityWorld } from '../../city/CityWorld';
import { frameToWorld, frameYaw } from '../../city/EdgeField';
import type { CollisionWorld } from '../../physics/Collision2D';
import { HOUSE_FRONT_X } from '../../world/Layout';
import { labUniforms } from '../../world/materials';
import { tagPane, windowPaneMaterial } from '../../world/WindowGlass';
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

const PX = 96;
/** Her, from the front, against the light behind her: a dark shape (hair down past the shoulders, the saw's bar at her side), drawn to the pane's own size,
 *  three panes wide so that she can step out of the middle one. The glass blurs it as much as what is between her and the street does (WindowGlass.ts). */
function silhouette(w: number, h: number, floorBelow: number): Texture {
  const cw = Math.round(w * PX), ch = Math.round(h * PX), c = document.createElement('canvas'); c.width = cw * 3; c.height = ch;
  const g = c.getContext('2d')!, y = (m: number): number => ch - (m - floorBelow) * PX, x0 = cw * 1.5;
  g.filter = 'blur(1px)'; g.fillStyle = '#000';
  const top = 1.66;
  g.beginPath(); g.ellipse(x0, y(top - 0.12), 0.085 * PX, 0.12 * PX, 0, 0, Math.PI * 2); g.fill();                                           // head
  g.beginPath(); g.moveTo(x0 - 0.11 * PX, y(top - 0.12)); g.quadraticCurveTo(x0 - 0.17 * PX, y(1.25), x0 - 0.13 * PX, y(1.08));                 // hair, falling past the shoulders
  g.lineTo(x0 + 0.13 * PX, y(1.08)); g.quadraticCurveTo(x0 + 0.17 * PX, y(1.25), x0 + 0.11 * PX, y(top - 0.12)); g.fill();
  g.fillRect(x0 - 0.05 * PX, y(1.46), 0.1 * PX, 0.1 * PX);
  g.beginPath(); g.moveTo(x0 - 0.2 * PX, y(1.38)); g.quadraticCurveTo(x0, y(1.44), x0 + 0.2 * PX, y(1.38));
  g.lineTo(x0 + 0.22 * PX, y(1.0)); g.lineTo(x0 + 0.19 * PX, y(0.75)); g.lineTo(x0 + 0.17 * PX, y(0)); g.lineTo(x0 - 0.17 * PX, y(0)); g.lineTo(x0 - 0.19 * PX, y(0.75)); g.lineTo(x0 - 0.22 * PX, y(1.0)); g.closePath(); g.fill();
  g.save(); g.translate(x0 + 0.24 * PX, y(0.8)); g.rotate(0.35); g.fillRect(0, -0.05 * PX, 0.62 * PX, 0.1 * PX); g.restore();
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

/** Her two hands flat on the glass at chest height, fingers spread, as hands pressed to a pane look from outside: palm and finger pads sharp where they touch. */
function hands(w: number, h: number, floorBelow: number): Texture {
  const cw = Math.round(w * PX), ch = Math.round(h * PX), c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d')!, y = (m: number): number => ch - (m - floorBelow) * PX; g.filter = 'blur(0.8px)'; g.fillStyle = '#000';
  for (const sx of [-1, 1]) {
    const cx = cw / 2 + sx * 0.2 * PX, cy = y(1.36 + (sx > 0 ? 0.05 : 0)), tilt = sx * 0.18;
    g.save(); g.translate(cx, cy); g.rotate(tilt);
    g.beginPath(); g.ellipse(0, 0, 0.045 * PX, 0.055 * PX, 0, 0, Math.PI * 2); g.fill();                                                            // palm
    const fingers: Array<[number, number, number]> = [[-0.034, 0.072, -0.25], [-0.012, 0.085, -0.08], [0.012, 0.088, 0.04], [0.032, 0.075, 0.16]];
    for (const [fx, len, a] of fingers) { g.save(); g.translate(fx * PX * -sx, -0.04 * PX); g.rotate(a * -sx); g.beginPath(); g.roundRect(-0.009 * PX, -len * PX, 0.018 * PX, len * PX, 0.009 * PX); g.fill(); g.restore(); }
    g.save(); g.translate(0.046 * PX * sx, 0.005 * PX); g.rotate(sx * 0.9); g.beginPath(); g.roundRect(-0.01 * PX, -0.06 * PX, 0.02 * PX, 0.06 * PX, 0.01 * PX); g.fill(); g.restore();   // thumb
    g.restore();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

/** How she shows in a window: behind a closed sheer curtain lit from behind (her shadow on it), or pressed to cold, fogged glass, hands flat on it. */
export type WindowLook = 'curtain' | 'frost';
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
      void side; const look: WindowLook = Math.random() < 0.4 ? 'frost' : 'curtain', cold = look === 'frost' || Math.random() < 0.3;
      const fb = w.y - w.h / 2 - w.floor, sil = silhouette(w.w, w.h, fb), hand = hands(w.w, w.h, fb);
      const mat = windowPaneMaterial({ lit: 1, cover: look === 'frost' ? 4 : 1, env: null, sil, hands: hand }), u = mat.userData.win;
      u.uWinMode.value.z = cold ? 2 : 1;
      const geo = tagPane(new PlaneGeometry(w.w, w.h), Math.random(), w.w, w.h), mesh = new Mesh(geo, mat);
      mesh.position.set(w.x + w.nx * 0.024, w.y, w.z + w.nz * 0.024); mesh.rotation.y = Math.atan2(w.nx, w.nz); o.scene.add(mesh);
      const light: AtmoLight = o.atmosphere.addLight({ kind: 'point', position: new Vector3(w.x + w.nx * 0.5, w.y, w.z + w.nz * 0.5), color: cold ? new Color(0.55, 0.7, 1.0) : new Color(1.0, 0.62, 0.32), intensity: 10, range: 7 });
      let leftAt = -1;
      return {
        set(k, offset, sway) {
          u.uWinMode.value.x = k * 1.5; light.weight = k;                                                                   // a little brighter than an ordinary lit room: the one window on the street that is on
          u.uSil.value.set(k > 0 ? 1 : 0, 1 / 3 - offset / 3 + sway / (w.w * 3), 0, look === 'frost' ? 1 : 0);                                  // the picture is three panes wide; offset 1 slides her out of the middle one
          if (look === 'frost') {
            const now = labUniforms.uTime.value as number;
            if (Math.abs(offset) < 1e-3) { u.uSil.value.z = 1; leftAt = -1; u.uPrint.value = 0; }
            else { if (leftAt < 0) leftAt = now; u.uSil.value.z = Math.max(0, 1 - (now - leftAt) / 0.25); u.uPrint.value = Math.max(0, 1 - (now - leftAt) / 9); }   // the hands come off the glass; the prints stay in the fog and slowly close up
          }
        },
        dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); sil.dispose(); hand.dispose(); o.atmosphere.removeLight(light); },
      };
    },
  };
}
