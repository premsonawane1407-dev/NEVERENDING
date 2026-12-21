import type { PerspectiveCamera } from 'three';
import { Euler, Vector3 } from 'three';
import type { Pose } from '../world/Lab';
import { requestPointerLockSafe } from '../input/Input';

/** Lab-only camera: pointer-lock mouse look (raw movement where supported), WASD, Shift to sprint. Walk locks height. */
export class LabCamera {
  mode: 'walk' | 'fly' = 'walk';
  yaw = 0; pitch = 0; eye = 1.45; sensitivity = 0.0022;
  private keys = new Set<string>();
  private readonly fwd = new Vector3(); private readonly right = new Vector3();
  private lockBlocked = false;
  /** true while play mode owns the mouse: this camera must not ask for pointer lock too (two simultaneous requests make the browser reject one) */
  suspended = false;
  scripted = false; // when true (perf path / stills) input is ignored

  constructor(private readonly cam: PerspectiveCamera, private readonly el: HTMLElement) {
    this.cam.rotation.order = 'YXZ';
    el.addEventListener('click', () => {
      if (this.suspended || document.pointerLockElement === el || this.lockBlocked) return;
      void requestPointerLockSafe(el).then((r) => { if (!r.ok && r.permanent) { this.lockBlocked = true; console.warn('[camera] This window does not allow mouse capture (pointer lock), so mouse-look is unavailable here. Open the page in Microsoft Edge or Google Chrome.'); } });
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== el || this.scripted) return;
      this.yaw -= e.movementX * this.sensitivity; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * this.sensitivity));
    });
    window.addEventListener('keydown', (e) => { this.keys.add(e.code); });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
  }
  get locked(): boolean { return document.pointerLockElement === this.el; }
  isDown(code: string): boolean { return this.keys.has(code); }

  setPose(p: Pose): void {
    this.cam.position.set(...p.pos); this.yaw = (p.yawDeg * Math.PI) / 180; this.pitch = (p.pitchDeg * Math.PI) / 180; this.apply();
  }
  apply(): void { this.cam.rotation.copy(new Euler(this.pitch, this.yaw, 0, 'YXZ')); }

  update(dt: number): void {
    if (this.scripted) { this.apply(); return; }
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = this.mode === 'walk' ? (sprint ? 3.6 : 1.6) : (sprint ? 22 : 7);
    this.fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const mv = new Vector3();
    if (this.keys.has('KeyW')) mv.add(this.fwd); if (this.keys.has('KeyS')) mv.sub(this.fwd);
    if (this.keys.has('KeyD')) mv.add(this.right); if (this.keys.has('KeyA')) mv.sub(this.right);
    if (this.mode === 'fly') { if (this.keys.has('KeyE') || this.keys.has('Space')) mv.y += 1; if (this.keys.has('KeyQ') || this.keys.has('ControlLeft')) mv.y -= 1; }
    if (mv.lengthSq() > 0) this.cam.position.addScaledVector(mv.normalize(), speed * dt);
    if (this.mode === 'walk') this.cam.position.y = this.eye;
    this.apply();
  }
}
