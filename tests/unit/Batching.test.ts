import { describe, expect, it } from 'vitest';
import { BoxGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera } from 'three';
import { CityBatch } from '../../src/city/CityBatch';
import { TreePool } from '../../src/city/TreeLod';

const piece = (mat: MeshStandardMaterial, n: number): Mesh => { const g = new BoxGeometry(1, 1, 1, n, n, n); g.clearGroups(); const m = new Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m; };
type Set = { bm: { instanceCount: number; _maxVertexCount: number } | null; free: unknown[] };
const sets = (b: CityBatch): Set[] => [...(b as unknown as { sets: Map<string, Set> }).sets.values()];

describe('CityBatch (stage 8: the houses of every street in one draw per material)', () => {
  it('puts the same material from different streets in one batch and leaves out what it cannot draw', () => {
    const b = new CityBatch(), mat = new MeshStandardMaterial();
    expect(b.take(piece(mat, 2), new Matrix4())).not.toBeNull();
    expect(b.take(piece(mat, 3), new Matrix4().makeTranslation(50, 0, 0))).not.toBeNull();
    expect(b.take(new Mesh(new BoxGeometry(), new MeshBasicMaterial()), new Matrix4())).toBeNull();               // (not a standard material)
    expect(b.take(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ transparent: true })), new Matrix4())).toBeNull();
    b.flush(); expect(b.size).toBe(1); expect(sets(b)[0]!.bm!.instanceCount).toBe(2); expect(b.pending).toBe(0);
  });
  it('a street that goes away frees its space for the next one that fits, so the buffers stop growing', () => {
    const b = new CityBatch(), mat = new MeshStandardMaterial();
    let live: Array<() => void> = [];
    for (let i = 0; i < 6; i++) live.push(b.take(piece(mat, 4), new Matrix4())!);
    b.flush(); const s = sets(b)[0]!, cap = s.bm!._maxVertexCount;
    for (let round = 0; round < 20; round++) { for (const r of live.splice(0, 3)) r(); for (let i = 0; i < 3; i++) live.push(b.take(piece(mat, round % 2 ? 4 : 3), new Matrix4())!); b.flush(); }
    expect(s.bm!._maxVertexCount).toBe(cap); expect(s.bm!.instanceCount).toBe(6);
    for (const r of live) r(); expect(s.bm!.instanceCount).toBe(0); live = [];
  });
  it('reuses freed space for geometry without an index too (the houses are not indexed)', () => {
    const b = new CityBatch(), mat = new MeshStandardMaterial(), flat = (): Mesh => { const m = piece(mat, 3); m.geometry = m.geometry.toNonIndexed(); return m; };
    const r = b.take(flat(), new Matrix4())!; b.flush(); r(); b.take(flat(), new Matrix4()); b.flush();
    expect(b.stats).toEqual({ added: 1, reused: 1 });
  });
  it('a street released before its turn to be copied in never reaches the batch', () => {
    const b = new CityBatch(), mat = new MeshStandardMaterial(), r = b.take(piece(mat, 2), new Matrix4())!; r(); b.flush();
    expect(sets(b)[0]!.bm).toBeNull();
  });
});

describe('TreePool (stage 8: every street\'s trees in one draw per kind)', () => {
  it('draws the instances in view and those near the camera, and none behind it far off', () => {
    const pool = new TreePool(), l = { geo: new BoxGeometry(2, 8, 2).translate(0, 4, 0), mat: new MeshStandardMaterial(), cast: true };
    const at = (x: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, 0, z);
    pool.addStatic(l, [at(0, -60), at(0, 60), at(0, 5), at(80, -40)]);
    const cam = new PerspectiveCamera(60, 16 / 9, 0.1, 500); cam.position.set(0, 1.7, 0); cam.lookAt(0, 1.7, -10); cam.updateMatrixWorld();
    pool.cull(cam);
    const mesh = pool.group.children[0] as unknown as { count: number }; expect(mesh.count).toBe(2);        // ahead (0,-60) and near (0,5); not behind or far to the side
    cam.lookAt(0, 1.7, 10); cam.updateMatrixWorld(); pool.cull(cam); expect(mesh.count).toBe(2);           // turned round: (0,60) and near
  });
});
