/**
 * Broken glass on the floor (the owner's audio brief of 2026-12-26: footsteps on broken glass). Glass is left where glass breaks: a picture frame
 * thrown and shattered (gameplay/Throwing.ts), and the frames already lying smashed in a house left to rot (Furnisher: a knocked-over
 * picture frame in a neglected house has its glass in pieces round it). Each patch is a scatter of flat shards, most of them small (a pane
 * breaks into a few large pieces and many small ones, the small ones thrown furthest: the fragment counts of float glass, and the Foley
 * practice of a "glass bed" spread wider than the break). A foot that comes down within the patch crunches on it, over the floor's own step
 * (audio/body/Footsteps.ts planStep `glass`), and so does hers. Kept to a few dozen patches; the oldest goes first.
 * References: Resident Evil 2 (2019) and The Last of Us (broken glass underfoot is loud, and the AI hears it); Splinter Cell (glass as a noisy floor).
 */
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Scene, type Texture } from 'three';
import { patchMaterial } from '../world/materials';
import { mulberry32 } from '../core/Rng';

export const GLASS = {
  /** a patch's radius (m) and how many shards */ r: 0.42, shards: 34,
  /** a shard's size: most small, a few large (m) */ small: [0.012, 0.04] as const, large: [0.05, 0.11] as const, largeShare: 0.18,
  /** most patches kept */ max: 40,
};

/** a scatter of shards round (0, 0) in a patch's own frame: flat triangles a hair above the floor, spread wider for the small ones */
export function shardGeometry(seed: number, r = GLASS.r): BufferGeometry {
  const rnd = mulberry32(seed), pos: number[] = [], nrm: number[] = [];
  for (let i = 0; i < GLASS.shards; i++) {
    const big = rnd() < GLASS.largeShare, [a, b] = big ? GLASS.large : GLASS.small, s = a + (b - a) * rnd();
    const d = (big ? 0.45 : 1) * r * Math.sqrt(rnd()), t = rnd() * Math.PI * 2, cx = Math.cos(t) * d, cz = Math.sin(t) * d, rot = rnd() * Math.PI * 2;
    const y = 0.011 + rnd() * 0.004;                                                       // (over a bedroom's carpet, 8 mm proud of the boards)
    for (let k = 0; k < 3; k++) { const ang = rot + (k * 2 * Math.PI) / 3 + (rnd() - 0.5) * 1.1, rr = s * (k === 0 ? 1 : 0.18 + rnd() * 0.45);   /* slivers: one long point, two short */ pos.push(cx + Math.cos(ang) * rr, y + (k === 0 ? 0.002 : 0), cz + Math.sin(ang) * rr); nrm.push(0, 1, 0); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nrm, 3)); g.computeBoundingSphere(); return g;
}

export class BrokenGlass {
  private readonly patches: Array<{ mesh: Mesh }> = [];
  private mat: MeshStandardMaterial | null = null; private n = 0;
  /** `env`: the houses' environment map, for the glints */
  constructor(private readonly scene: Scene, private readonly env: Texture | null = null) {}
  get count(): number { return this.patches.length; }
  /** Is there broken glass under a foot at (x, z)? */
  at(x: number, z: number): boolean { for (const p of this.patches) { const q = p.mesh.position; if (Math.abs(q.x - x) < GLASS.r && Math.abs(q.z - z) < GLASS.r && Math.hypot(q.x - x, q.z - z) < GLASS.r * 0.85) return true; } return false; }
  /** Glass broken on the floor at (x, y, z) (y: the floor). */
  scatter(x: number, y: number, z: number, seed = (this.n * 7919 + 17) | 0): void {
    this.mat ??= patchMaterial(new MeshStandardMaterial({ color: new Color(0.42, 0.47, 0.47), roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.5, depthWrite: false, side: DoubleSide, envMap: this.env, envMapIntensity: 1.6 }));
    const mesh = new Mesh(shardGeometry(seed), this.mat); mesh.position.set(x, y, z); mesh.rotation.y = (seed % 628) / 100; mesh.renderOrder = 2; mesh.name = 'broken-glass'; this.scene.add(mesh);
    this.patches.push({ mesh }); this.n++;
    while (this.patches.length > GLASS.max) this.remove(0);
  }
  /** take away the glass within `r` of (x, z) (a house being let go) */
  clear(x: number, z: number, r: number): void { for (let i = this.patches.length - 1; i >= 0; i--) { const p = this.patches[i]!.mesh.position; if (Math.hypot(p.x - x, p.z - z) < r) this.remove(i); } }
  private remove(i: number): void { const p = this.patches[i]!; this.scene.remove(p.mesh); p.mesh.geometry.dispose(); this.patches.splice(i, 1); }
}
