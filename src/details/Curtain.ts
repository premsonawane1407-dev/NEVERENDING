/**
 * The curtain in the lit upstairs window: a panel of cloth, hung from a rod, in front of the window's lit card, moved by the wind (curtainSim.ts). It is a child of the city's own window
 * mesh, in that mesh's space, so it lives and dies with the house and follows the city whatever it does with its origin. It is drawn like the window: unlit, the colour of the window's own
 * light (it copies the lit window material's colour every frame, so a power cut that darkens the windows darkens the curtain with them), with the same fog.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, SRGBColorSpace, Sphere, Vector3 } from 'three';
import { patchMaterial } from '../world/materials';
import { CURTAIN, curtainPoint, type CurtainPoint } from './curtainSim';
import type { Quad } from './find';

/** Cloth lit from behind: vertical pleats, lighter on the ridges, a darker gathered band at the rod, a seam at the hem. Shared by every curtain. */
let TEX: CanvasTexture | null = null;
function curtainTexture(): CanvasTexture {
  if (TEX) return TEX;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#e4cfa6'; g.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 8; i++) { const x = (i / 8) * 64, gr = g.createLinearGradient(x, 0, x + 8, 0); gr.addColorStop(0, 'rgba(70,45,20,0.55)'); gr.addColorStop(0.5, 'rgba(255,240,200,0.18)'); gr.addColorStop(1, 'rgba(70,45,20,0.0)'); g.fillStyle = gr; g.fillRect(x, 0, 8, 128); }
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(90,60,30,${0.03 + 0.05 * ((i * 37) % 7) / 7})`; g.fillRect((i * 29) % 64, (i * 53) % 128, 1, 6 + (i % 9)); }   // the weave
  g.fillStyle = 'rgba(40,25,10,0.5)'; g.fillRect(0, 0, 64, 9); g.fillStyle = 'rgba(60,38,16,0.35)'; g.fillRect(0, 121, 64, 7);
  TEX = new CanvasTexture(c); TEX.colorSpace = SRGBColorSpace; TEX.anisotropy = 4; return TEX;
}

export class Curtain {
  readonly mesh: Mesh; private readonly geo: BufferGeometry; private readonly pos: Float32Array; private readonly col: Float32Array; private readonly mat: MeshBasicMaterial;
  private readonly w: number; private readonly h: number; private readonly p: CurtainPoint = { x: 0, y: 0, z: 0, shade: 1 };
  /** `quad` is the window's card in `host`'s own space (find.ts); `lit` is the material of the lit windows, whose colour the curtain borrows. */
  constructor(readonly host: Mesh, quad: Quad, private readonly lit: MeshBasicMaterial) {
    this.w = quad.w; this.h = quad.h; const { cols, rows } = CURTAIN, count = (cols + 1) * (rows + 1);
    this.pos = new Float32Array(count * 3); this.col = new Float32Array(count * 3).fill(1); const uv = new Float32Array(count * 2), idx: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const k = j * (cols + 1) + i; uv[2 * k] = i / cols; uv[2 * k + 1] = 1 - j / rows; }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    this.geo = new BufferGeometry(); this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(35048)); this.geo.setAttribute('color', new BufferAttribute(this.col, 3).setUsage(35048)); this.geo.setAttribute('uv', new BufferAttribute(uv, 2)); this.geo.setIndex(idx);
    this.geo.boundingSphere = new Sphere(new Vector3(this.w * 0.25, -this.h * 0.5, 0.1), Math.hypot(this.w, this.h) * 0.7 + 0.4);
    this.mat = patchMaterial(new MeshBasicMaterial({ map: curtainTexture(), vertexColors: true, side: DoubleSide, color: new Color(1, 1, 1) }), { fog: 'normal' });
    this.mesh = new Mesh(this.geo, this.mat); this.mesh.name = 'curtain'; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    // the window's own frame in the host's space: x along the width to the viewer's right, y up, z out of the wall. The cloth hangs from the viewer's left edge, 5 cm above the glass, and 2 cm out of it.
    const up = new Vector3(0, 1, 0), n = new Vector3(quad.nx, quad.ny, quad.nz), right = new Vector3().crossVectors(up, n).normalize();
    const origin = new Vector3(quad.cx, quad.cy, quad.cz).addScaledVector(right, -this.w / 2).addScaledVector(up, this.h / 2 + CURTAIN.over / 2).addScaledVector(n, 0.02);
    new Matrix4().makeBasis(right, up, n).setPosition(origin).decompose(this.mesh.position, this.mesh.quaternion, this.mesh.scale);
    this.update(0, 0); host.add(this.mesh);
  }
  /** Moves the cloth: `wind` 0..1. */
  update(t: number, wind: number): void {
    const { cols, rows } = CURTAIN, p = this.p;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      curtainPoint(i / cols, j / rows, t, wind, this.w, this.h, p); const k = (j * (cols + 1) + i) * 3;
      this.pos[k] = p.x; this.pos[k + 1] = p.y; this.pos[k + 2] = p.z; this.col[k] = this.col[k + 1] = this.col[k + 2] = p.shade;
    }
    (this.geo.getAttribute('position') as BufferAttribute).needsUpdate = true; (this.geo.getAttribute('color') as BufferAttribute).needsUpdate = true;
    this.tint();
  }
  /** The cloth is lit by the room behind it: the colour of the window's own light, every frame (a power cut darkens the windows and the curtain with them). */
  tint(): void { this.mat.color.copy(this.lit.color).multiplyScalar(0.82); }
  get attached(): boolean { return this.mesh.parent === this.host; }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
