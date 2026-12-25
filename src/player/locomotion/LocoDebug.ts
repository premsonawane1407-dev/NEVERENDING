/**
 * The crouch's debug view (Ram's crouch notes: "a debug overlay for the collider and state"). Off unless the address has `?locodebug`; F8 toggles it.
 * Draws the body's collider as a wire cylinder as tall as she stands now (green; red while an overhang keeps her down), every overhang near her as a wire box
 * at its height, and a line of text: the state, the posture, the speed and the headroom.
 */
import { BoxGeometry, CylinderGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, type Scene } from 'three';
import type { Crouch } from './Crouch';
import type { CollisionWorld, Collider } from '../../physics/Collision2D';

export function locoDebugRequested(): boolean { return typeof location !== 'undefined' && /[?&]locodebug\b/.test(location.search); }

export class LocoDebug {
  on: boolean;
  private readonly group = new Group();
  private readonly body: LineSegments;
  private readonly okMat = new LineBasicMaterial({ color: 0x40ff80, depthTest: false, transparent: true, opacity: 0.85 });
  private readonly blockMat = new LineBasicMaterial({ color: 0xff4040, depthTest: false, transparent: true, opacity: 0.9 });
  private readonly ceilMat = new LineBasicMaterial({ color: 0xffc040, depthTest: false, transparent: true, opacity: 0.8 });
  private readonly boxes = new Map<Collider, LineSegments>();
  private readonly text: HTMLDivElement | null = null;

  constructor(scene: Scene, on = locoDebugRequested()) {
    this.on = on;
    this.body = new LineSegments(new EdgesGeometry(new CylinderGeometry(1, 1, 1, 16, 1, true)), this.okMat); this.body.renderOrder = 999;
    this.group.add(this.body); this.group.name = 'locodebug'; this.group.visible = on; scene.add(this.group);
    if (typeof document !== 'undefined') {
      const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;font:12px/1.35 monospace;color:#cfe;background:rgba(0,0,0,.55);padding:6px 8px;pointer-events:none;white-space:pre';
      d.style.display = on ? 'block' : 'none'; document.body.appendChild(d); this.text = d;
    }
  }

  toggle(): void { this.on = !this.on; this.group.visible = this.on; if (this.text) this.text.style.display = this.on ? 'block' : 'none'; }

  update(c: Crouch, x: number, y: number, z: number, radius: number, speed: number, world: CollisionWorld, groundY: (x: number, z: number) => number): void {
    if (!this.on) return;
    const h = Math.min(c.height, 3);
    this.body.position.set(x, y + h / 2, z); this.body.scale.set(radius, h, radius); this.body.material = c.blocked ? this.blockMat : this.okMat;
    // the overhangs within a few metres
    const near = new Set<Collider>();
    for (const col of world.query(x, z, 6)) {
      if (col.ceiling === undefined || col.kind !== 'box') continue; near.add(col);
      let m = this.boxes.get(col);
      if (!m) { m = new LineSegments(new EdgesGeometry(new BoxGeometry(col.hx * 2, 0.04, col.hz * 2)), this.ceilMat); m.renderOrder = 999; this.group.add(m); this.boxes.set(col, m); }
      m.position.set(col.cx, groundY(col.cx, col.cz) + col.ceiling, col.cz); m.rotation.y = -col.rot; m.visible = true;
    }
    for (const [col, m] of this.boxes) if (!near.has(col)) m.visible = false;
    if (this.text) {
      const P = c.posture, f = (v: number, n = 2): string => v.toFixed(n), head = world.headroomAt(x, z, radius);
      this.text.textContent = `${c.state}${c.blocked ? '  (overhang: cannot stand)' : ''}\n` +
        `speed ${f(speed)} m/s   height ${f(c.height)} m   headroom ${Number.isFinite(head) ? `${f(head)} m` : 'open'}\n` +
        `drop ${f(P.drop)} back ${f(P.back)} hips ${f(P.hips, 0)}° trunk ${f(P.trunk, 0)}° head ${f(P.head, 0)}° stagger ${f(P.stagger)} k ${f(P.k)}`;
    }
  }

  dispose(): void { this.group.removeFromParent(); this.text?.remove(); }
}
