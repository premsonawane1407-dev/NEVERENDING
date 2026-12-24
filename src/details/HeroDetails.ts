/**
 * The two small hidden details of the street where the game begins (Stage 5 of the opening): a curtain that moves in the lit upstairs window ahead on the left, and a damaged photograph
 * caught in the door of the mailbox beside the road. Not obvious: from the opening's camera the curtain is a few pixels of cloth that stirs, the photograph a pale edge by the mailbox.
 *
 * The city is not touched. Houses and mailboxes are merged into a few meshes by material, so this reads their vertex buffers (find.ts), picks the window and the mailbox by where they are
 * relative to the start (the city is generated from a fixed seed, so the same ones come every time, and if the street ever changed they are simply not found and nothing is shown) and
 * attaches its own meshes to those city meshes: they go when the tile goes. A tile that is rebuilt is found again.
 */
import { AddOperation, type BufferAttribute, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { Curtain } from './Curtain';
import { chooseMailbox, chooseWindow, mailboxes, windowQuads, type Mailbox, type Quad, type Spot, type WorldMailbox, type WorldWindow } from './find';
import { MailPhoto } from './MailPhoto';
import { WindModel } from './wind';

/** How near the camera the cloth and the paper are animated; beyond it they are not even stepped. */
const ANIMATE_WITHIN = 160;
/** The cloth is a few dozen pixels across when it is seen from the street (35 m): beyond this distance (m) it is stepped 30 times a second, which is not to be told from 60. */
const SLOW_BEYOND = 16;
/** The lit windows' material is the only MeshBasicMaterial with a card map, additive reflection and a colour that is not plain white (the dark variants are exactly white). */
function isLitWindow(m: unknown): m is MeshBasicMaterial {
  const b = m as MeshBasicMaterial; return !!b && b.type === 'MeshBasicMaterial' && !!b.map && b.combine === AddOperation && Math.abs(b.reflectivity - 0.12) < 1e-6 && !(b.color.r === 1 && b.color.g === 1 && b.color.b === 1);
}
function isMailbox(m: unknown): boolean {
  const s = m as MeshStandardMaterial; return !!s && s.type === 'MeshStandardMaterial' && Math.abs(s.color.r - 0.045) < 0.004 && Math.abs(s.color.g - 0.05) < 0.004 && Math.abs(s.metalness - 0.35) < 0.02 && Math.abs(s.roughness - 0.55) < 0.02;
}

export interface DetailsInfo {
  curtain: { at: [number, number, number]; dist: number; size: [number, number]; host: number } | null;
  photo: { at: [number, number, number]; dist: number; host: number } | null;
  scans: number; wind: number; gusts: number;
}

export class HeroDetails {
  readonly wind: WindModel; curtain: Curtain | null = null; photo: MailPhoto | null = null;
  /** 0..1: how strongly the cloth and the paper answer the wind (reduced motion turns it down). */
  calm = 1;
  /** Searches made so far (diagnostics). */
  scans = 0;
  private t = 0; private cAcc = 0; private acc = 1e9; private age = 0; private cDist = 0; private pDist = 0; private readonly tmp = new Vector3(); private readonly nrm = new Vector3();
  private cWorld: [number, number, number] = [0, 0, 0]; private pWorld: [number, number, number] = [0, 0, 0];
  constructor(private readonly scene: Object3D, private readonly spot: Spot, private readonly camera: Object3D, wind: WindModel = new WindModel()) { this.wind = wind; }

  private inScene(o: Object3D): boolean { for (let p: Object3D | null = o, n = 0; p && n < 12; p = p.parent, n++) if (p === this.scene) return true; return false; }

  update(dt: number): void {
    this.wind.update(dt); this.t += dt; this.age += dt; this.acc += dt;
    if (this.acc >= (this.age < 60 ? 1 : 6)) { this.acc = 0; this.maintain(); }
    const w = this.wind.strength * this.calm;
    if (this.curtain && this.cDist <= ANIMATE_WITHIN) {
      this.cAcc += dt; if (this.cDist <= SLOW_BEYOND || this.cAcc >= 1 / 31) { this.curtain.update(this.t, w); this.cAcc = 0; } else this.curtain.tint();
    }
    if (this.photo && this.pDist <= ANIMATE_WITHIN) this.photo.update(this.t, w);
  }

  /** Once a second: forget what has left the scene, and look for what is missing while the start of the game is near enough to be loaded. */
  private maintain(): void {
    if (this.curtain && (!this.curtain.attached || !this.inScene(this.curtain.host))) { this.curtain.dispose(); this.curtain = null; }
    if (this.photo && (!this.photo.attached || !this.inScene(this.photo.host))) { this.photo.dispose(); this.photo = null; }
    const cp = this.camera.position; const near = Math.hypot(cp.x - this.spot.x, cp.z - this.spot.z) < 220;
    if (near && (!this.curtain || !this.photo)) this.scan();
    for (const d of [this.curtain, this.photo]) if (d) { d === this.curtain ? this.measure(this.curtain!.mesh, 0) : this.measure(this.photo!.group, 1); }
  }
  private measure(o: Object3D, which: 0 | 1): void { o.getWorldPosition(this.tmp); const d = Math.hypot(this.tmp.x - this.camera.position.x, this.tmp.z - this.camera.position.z); if (which === 0) { this.cDist = d; this.cWorld = [this.tmp.x, this.tmp.y, this.tmp.z]; } else { this.pDist = d; this.pWorld = [this.tmp.x, this.tmp.y, this.tmp.z]; } }

  private scan(): void {
    this.scans++; const needC = !this.curtain, needP = !this.photo;
    const wins: Array<{ w: WorldWindow; host: Mesh; q: Quad; mat: MeshBasicMaterial }> = [], boxes: Array<{ w: WorldMailbox; host: Mesh; b: Mailbox }> = [];
    this.scene.traverse((o) => {
      const m = o as Mesh; if (!m.isMesh || !m.geometry || Array.isArray(m.material)) return;
      const pos = m.geometry.getAttribute('position') as BufferAttribute | undefined; if (!pos || (pos as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return;
      if (needC && isLitWindow(m.material) && !m.geometry.index) {
        m.updateWorldMatrix(true, false); for (const q of windowQuads(pos.array)) { this.tmp.set(q.cx, q.cy, q.cz).applyMatrix4(m.matrixWorld); this.nrm.set(q.nx, q.ny, q.nz).transformDirection(m.matrixWorld); wins.push({ w: { x: this.tmp.x, y: this.tmp.y, z: this.tmp.z, nx: this.nrm.x, nz: this.nrm.z, w: q.w, h: q.h }, host: m, q, mat: m.material as MeshBasicMaterial }); }
      } else if (needP && isMailbox(m.material)) {
        m.updateWorldMatrix(true, false); for (const b of mailboxes(pos.array, m.geometry.index ? 24 : 36)) { this.tmp.set(b.cx, b.cy, b.cz).applyMatrix4(m.matrixWorld); boxes.push({ w: { x: this.tmp.x, y: this.tmp.y, z: this.tmp.z }, host: m, b }); }
      }
    });
    if (needC) { const i = chooseWindow(wins.map((c) => c.w), this.spot); if (i >= 0) { const c = wins[i]!; this.curtain = new Curtain(c.host, c.q, c.mat); this.measure(this.curtain.mesh, 0); } }
    if (needP) { const i = chooseMailbox(boxes.map((c) => c.w), this.spot); if (i >= 0) { const c = boxes[i]!; this.photo = new MailPhoto(c.host, c.b); this.measure(this.photo.group, 1); } }
  }

  /** The meshes this draws (so the start of the game can have them compiled before anyone sees them). */
  meshes(): Mesh[] { const out: Mesh[] = []; if (this.curtain) out.push(this.curtain.mesh); if (this.photo) for (const c of this.photo.group.children) out.push(c as Mesh); return out; }

  info(): DetailsInfo {
    const r = (a: number[]): [number, number, number] => [+a[0]!.toFixed(2), +a[1]!.toFixed(2), +a[2]!.toFixed(2)];
    return {
      curtain: this.curtain ? { at: r(this.cWorld), dist: +this.cDist.toFixed(1), size: [+this.curtain.mesh.scale.x.toFixed(2), 0], host: this.curtain.host.id } : null,
      photo: this.photo ? { at: r(this.pWorld), dist: +this.pDist.toFixed(1), host: this.photo.host.id } : null,
      scans: this.scans, wind: +this.wind.strength.toFixed(3), gusts: this.wind.gusts,
    };
  }
  dispose(): void { this.curtain?.dispose(); this.photo?.dispose(); this.curtain = null; this.photo = null; }
}
