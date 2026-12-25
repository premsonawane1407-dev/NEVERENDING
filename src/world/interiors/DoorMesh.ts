/**
 * What a door looks like, and a street's doors drawn together. The leaf is the common American six-panel door (two short panels at the top,
 * two tall ones in the middle, two at the bottom, raised and framed by stiles and rails), 44 mm thick, with a round knob 0.95 m up on both
 * faces. One leaf is made at 1 m wide and every door is drawn from it scaled to its own width, as one InstancedMesh per street (leaves) and
 * one for the knobs, so a street with a dozen doors costs two draw calls.
 */
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchMaterial } from '../materials';
import type { Door } from './Door';
import { DOOR_H } from './plans';

const THICK = 0.044, KNOB_X = 0.92, KNOB_Y = 0.95;

function bx(w: number, h: number, d: number, x: number, y: number, z: number): BufferGeometry { const g = new BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); return g; }

let leafGeo: BufferGeometry | null = null, knobGeo: BufferGeometry | null = null;
/** The leaf at 1 m wide: hinge edge at x = 0, latch edge at x = 1, bottom at y = 0.01, centred on z = 0. */
export function doorLeafGeometry(): BufferGeometry {
  if (leafGeo) return leafGeo; const h = DOOR_H - 0.02, parts: BufferGeometry[] = [bx(1, h, THICK, 0.5, 0.01 + h / 2, 0)];
  const stile = 0.115, mull = 0.1, pw = (1 - stile * 2 - mull) / 2;
  const rows: Array<[number, number]> = [[0.22, 0.80], [0.97, 1.56], [1.67, h - 0.12]];
  for (const face of [-1, 1]) for (const [y0, y1] of rows) for (const col of [0, 1]) {
    const x0 = stile + col * (pw + mull), cx = x0 + pw / 2, cy = 0.01 + (y0 + y1) / 2, ph = y1 - y0;
    parts.push(bx(pw, ph, 0.004, cx, cy, face * (THICK / 2 + 0.002)));                                                  // the panel's field, proud of the stiles
    parts.push(bx(pw - 0.07, ph - 0.07, 0.006, cx, cy, face * (THICK / 2 + 0.005)));                                    // its raised centre
  }
  leafGeo = mergeGeometries(parts) as BufferGeometry; for (const p of parts) p.dispose(); leafGeo.userData['shared'] = true; leafGeo.computeBoundingSphere(); return leafGeo;
}
export function doorKnobGeometry(): BufferGeometry {
  if (knobGeo) return knobGeo; const parts: BufferGeometry[] = [];
  for (const face of [-1, 1]) {
    const rose = new CylinderGeometry(0.032, 0.032, 0.008, 18).toNonIndexed(); rose.rotateX(Math.PI / 2); rose.translate(KNOB_X, KNOB_Y, face * (THICK / 2 + 0.004)); parts.push(rose);
    const neck = new CylinderGeometry(0.009, 0.012, 0.045, 10).toNonIndexed(); neck.rotateX(Math.PI / 2); neck.translate(KNOB_X, KNOB_Y, face * (THICK / 2 + 0.028)); parts.push(neck);
    const ball = new SphereGeometry(0.028, 14, 10).toNonIndexed(); ball.scale(1, 1, 0.8); ball.translate(KNOB_X, KNOB_Y, face * (THICK / 2 + 0.058)); parts.push(ball);
  }
  for (const p of parts) p.deleteAttribute('uv');
  knobGeo = mergeGeometries(parts) as BufferGeometry; for (const p of parts) p.dispose(); knobGeo.userData['shared'] = true; knobGeo.computeBoundingSphere(); return knobGeo;
}

let leafMat: MeshStandardMaterial | null = null, knobMat: MeshStandardMaterial | null = null;
export function doorMaterials(env: Texture | null): { leaf: Material; knob: Material } {
  if (!leafMat) { leafMat = patchMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, envMap: env, envMapIntensity: 0.6 }), { feature: 'grime' }); leafMat.userData['shared'] = true; }
  if (!knobMat) { knobMat = patchMaterial(new MeshStandardMaterial({ color: new Color(0.42, 0.33, 0.16), roughness: 0.38, metalness: 0.9, envMap: env, envMapIntensity: 0.8 })); knobMat.userData['shared'] = true; }
  return { leaf: leafMat, knob: knobMat };
}

/** Outer doors are painted (dark green, oxblood, black, grey-blue, as on the houses' own trim); inner doors are old white gloss. */
export const DOOR_PAINT = [new Color(0.06, 0.10, 0.07), new Color(0.16, 0.04, 0.03), new Color(0.03, 0.03, 0.03), new Color(0.10, 0.12, 0.15)];
export const INNER_PAINT = new Color(0.50, 0.48, 0.43);

/** A street's doors: one leaf mesh and one knob mesh, instanced, positions relative to the street's origin (ox, oz). */
export class DoorSet {
  readonly leaves: InstancedMesh; readonly knobs: InstancedMesh;
  private readonly m = new Matrix4(); private readonly q = new Quaternion(); private readonly p = new Vector3(); private readonly s = new Vector3(); private readonly up = new Vector3(0, 1, 0);
  constructor(readonly doors: Door[], colors: Color[], private readonly ox: number, private readonly oz: number, env: Texture | null) {
    const mats = doorMaterials(env), n = doors.length;
    this.leaves = new InstancedMesh(doorLeafGeometry(), mats.leaf, n); this.knobs = new InstancedMesh(doorKnobGeometry(), mats.knob, n);
    for (const im of [this.leaves, this.knobs]) { im.instanceMatrix.setUsage(DynamicDrawUsage); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; }
    colors.forEach((c, i) => this.leaves.setColorAt(i, c));
    this.sync(true);
  }
  /** Rewrite the matrices of the doors that moved (all with `force`). */
  sync(force = false): void {
    let any = false;
    this.doors.forEach((d, i) => {
      if (!force && !d.dirty) return; d.dirty = false; any = true; const sp = d.spec;
      this.p.set(sp.hx - this.ox, sp.y, sp.hz - this.oz); this.q.setFromAxisAngle(this.up, -(d.dir + d.shake)); this.s.set(sp.width, 1, sp.thick / THICK);
      this.m.compose(this.p, this.q, this.s); this.leaves.setMatrixAt(i, this.m); this.knobs.setMatrixAt(i, this.m);
    });
    if (any) { this.leaves.instanceMatrix.needsUpdate = true; this.knobs.instanceMatrix.needsUpdate = true; }
  }
  dispose(): void { this.leaves.dispose(); this.knobs.dispose(); }
}
