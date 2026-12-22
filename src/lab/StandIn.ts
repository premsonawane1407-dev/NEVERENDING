import { BoxGeometry, CanvasTexture, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, type Camera } from 'three';
import { patchMaterial } from '../world/materials';

/**
 * Stand-in creature for the Lab (NOT The Hollow, NOT a design): a 2.65 m dark thin figure with three levels of detail
 * so the "creature LOD distance" setting has something real to drive. Appearance-only; carries no behaviour.
 */
export class StandIn {
  readonly group = new Group();
  private readonly lods: Group[];
  level = 0;
  /** multiplier on LOD switch distances (Settings.graphics.creatureLodDistance) */
  lodScale = 1;
  readonly switchAt = [28, 70] as const;

  constructor() {
    const mat = patchMaterial(new MeshStandardMaterial({ color: new Color(0.045, 0.045, 0.05), roughness: 0.9 }), { feature: 'none' });
    const lod0 = new Group();
    const add = (g: BoxGeometry | SphereGeometry | CylinderGeometry, x: number, y: number, z: number, rz = 0, sx = 1, sy = 1, sz = 1): void => {
      const m = new Mesh(g, mat); m.position.set(x, y, z); m.rotation.z = rz; m.scale.set(sx, sy, sz); m.castShadow = true; lod0.add(m);
    };
    add(new CylinderGeometry(0.07, 0.09, 0.69, 8), -0.10, 0.345, 0); add(new CylinderGeometry(0.07, 0.09, 0.69, 8), 0.10, 0.345, 0);   // shins
    add(new CylinderGeometry(0.09, 0.07, 0.68, 8), -0.10, 1.03, 0); add(new CylinderGeometry(0.09, 0.07, 0.68, 8), 0.10, 1.03, 0);     // thighs
    add(new BoxGeometry(0.30, 0.70, 0.17), 0, 1.72, 0);                                                                                 // torso
    add(new CylinderGeometry(0.03, 0.03, 1.55, 6), 0.19, 1.30, 0, 0.05); add(new CylinderGeometry(0.03, 0.03, 1.42, 6), -0.19, 1.34, 0, -0.04); // arms
    add(new CylinderGeometry(0.035, 0.04, 0.20, 6), 0, 2.15, 0);                                                                        // neck
    add(new SphereGeometry(0.095, 10, 8), 0.04, 2.45, 0, 0.26, 1, 2.0, 1);                                                              // elongated skull, tilted

    const lod1 = new Group();
    const body = new Mesh(new CylinderGeometry(0.10, 0.12, 2.1, 7), mat); body.position.y = 1.05; lod1.add(body);
    const head = new Mesh(new SphereGeometry(0.1, 7, 6), mat); head.scale.set(1, 2, 1); head.position.set(0.04, 2.45, 0); lod1.add(head);

    const lod2 = new Group();
    const c = document.createElement('canvas'); c.width = 64; c.height = 256;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.fillStyle = '#0b0b0c'; g.beginPath(); g.ellipse(36, 30, 9, 22, 0.26, 0, Math.PI * 2); g.fill();
    g.fillRect(28, 50, 8, 18); g.fillRect(22, 66, 22, 84); g.fillRect(16, 70, 5, 110); g.fillRect(45, 70, 5, 100); g.fillRect(25, 150, 6, 100); g.fillRect(35, 150, 6, 100);
    const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace;
    const quad = new Mesh(new PlaneGeometry(0.7, 2.7), patchMaterial(new MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, color: new Color(0.7, 0.7, 0.75) }), { fog: 'normal' }));
    quad.position.y = 1.35; quad.name = 'billboard'; lod2.add(quad);

    this.lods = [lod0, lod1, lod2];
    this.lods.forEach((l, i) => { l.visible = i === 0; this.group.add(l); });
    this.group.visible = false;
  }

  place(x: number, z: number, y = 0): void { this.group.position.set(x, y, z); }

  update(camera: Camera): void {
    if (!this.group.visible) return;
    const d = camera.position.distanceTo(this.group.position);
    const lvl = d < this.switchAt[0] * this.lodScale ? 0 : d < this.switchAt[1] * this.lodScale ? 1 : 2;
    if (lvl !== this.level) { (this.lods[this.level] as Group).visible = false; (this.lods[lvl] as Group).visible = true; this.level = lvl; }
    const bb = (this.lods[2] as Group).getObjectByName('billboard');
    if (bb) bb.rotation.y = Math.atan2(camera.position.x - this.group.position.x, camera.position.z - this.group.position.z);
  }

  get label(): string { return ['LOD0 full', 'LOD1 simple', 'LOD2 silhouette'][this.level] as string; }
}
