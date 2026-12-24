/**
 * The damaged photograph in the mailbox: caught in the gap of the door, running out of it a little, then hanging and curling, its free end moved by the wind (photoPath.ts). Like the curtain it is a
 * child of the city's own mailbox mesh, in that mesh's space, so it goes with the tile. Lit by the real lights (a Lambert material: paper has no shine, and the shader is the cheapest lit one to build):
 * the street lamp, the moon and the torch find it. The two faces are two meshes with the same material settings and opposite winding, so they share one shader (one per light state) instead of two.
 */
import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshLambertMaterial, Sphere, Vector3 } from 'three';
import { patchMaterial } from '../world/materials';
import type { Mailbox } from './find';
import { PHOTO, photoPath } from './photoPath';
import { photoTextures } from './photoTexture';

const COLS = 4, ROWS = 10, HALF_BOX = 0.28;
/** Part of the print that is inside the box (the top 2 cm of 12). */
const HIDDEN = PHOTO.length - PHOTO.visible;

export class MailPhoto {
  readonly group = new Group(); private readonly geo: BufferGeometry; private readonly back: BufferGeometry; private readonly pos: Float32Array; private readonly path = new Float32Array(2 * (ROWS + 1)); private readonly mats: MeshLambertMaterial[];
  constructor(readonly host: Mesh, box: Mailbox) {
    const n = (COLS + 1) * (ROWS + 1); this.pos = new Float32Array(n * 3); const uv = new Float32Array(n * 2), idx: number[] = [];
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) { const k = j * (COLS + 1) + i; uv[2 * k] = i / COLS; uv[2 * k + 1] = 1 - (HIDDEN + PHOTO.visible * (j / ROWS)) / PHOTO.length; }
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const a = j * (COLS + 1) + i, b = a + 1, c = a + COLS + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const position = new BufferAttribute(this.pos, 3).setUsage(35048), uvs = new BufferAttribute(uv, 2), bound = (): Sphere => new Sphere(new Vector3(0.06, -0.05, 0), 0.25);
    this.geo = new BufferGeometry(); this.geo.setAttribute('position', position); this.geo.setAttribute('uv', uvs); this.geo.setIndex(idx); this.geo.boundingSphere = bound();
    // the other face: the same points and uvs, the triangles turned round, the normals turned round (kept in step in update)
    const flipped: number[] = []; for (let i = 0; i < idx.length; i += 3) flipped.push(idx[i]!, idx[i + 2]!, idx[i + 1]!);
    this.back = new BufferGeometry(); this.back.setAttribute('position', position); this.back.setAttribute('uv', uvs); this.back.setIndex(flipped); this.back.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3).setUsage(35048)); this.back.boundingSphere = bound();
    const tex = photoTextures();
    const mk = (map: typeof tex.front): MeshLambertMaterial => patchMaterial(new MeshLambertMaterial({ map, alphaTest: 0.5 }), { feature: 'none' });
    this.mats = [mk(tex.front), mk(tex.back)];
    [this.geo, this.back].forEach((g, i) => { const mesh = new Mesh(g, this.mats[i]!); mesh.castShadow = false; mesh.receiveShadow = false; mesh.name = i ? 'mail-photo-back' : 'mail-photo'; this.group.add(mesh); });
    // the box's frame: x along the door axis (outward), y up, z across: the door end is HALF_BOX along the axis, the gap at the bottom of the door is 5 cm below the middle
    const a = new Vector3(box.ax, 0, box.az), up = new Vector3(0, 1, 0), side = new Vector3().crossVectors(a, up);
    const at = new Vector3(box.cx, box.cy - 0.05, box.cz).addScaledVector(a, HALF_BOX - 0.006);
    new Matrix4().makeBasis(a, up, side).setPosition(at).decompose(this.group.position, this.group.quaternion, this.group.scale);
    this.group.name = 'mail-photo-group'; this.update(0, 0); host.add(this.group);
  }
  update(t: number, wind: number): void {
    photoPath(ROWS, t, wind, this.path);
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) { const k = (j * (COLS + 1) + i) * 3; this.pos[k] = this.path[2 * j]!; this.pos[k + 1] = this.path[2 * j + 1]!; this.pos[k + 2] = (i / COLS - 0.5) * PHOTO.width; }
    (this.geo.getAttribute('position') as BufferAttribute).needsUpdate = true; this.geo.computeVertexNormals();
    const nf = (this.geo.getAttribute('normal') as BufferAttribute), nb = (this.back.getAttribute('normal') as BufferAttribute), a = nf.array as Float32Array, b = nb.array as Float32Array;
    for (let i = 0; i < a.length; i++) b[i] = -a[i]!; nb.needsUpdate = true;
  }
  get attached(): boolean { return this.group.parent === this.host; }
  dispose(): void { this.group.removeFromParent(); this.geo.dispose(); this.back.dispose(); for (const m of this.mats) m.dispose(); }
}
