/**
 * Place B of the story: Marlowe's, the restaurant where she waited for him (the owner's plan: "A small restaurant or café where the date was
 * supposed to happen. The player finds evidence that she was waiting for someone."). The city is all houses, so Marlowe's is what small towns
 * have: a restaurant in a converted house (Furnisher furnishes it as one: furnish(..., 'restaurant')). It is a walk-in house with an open
 * front door, past the corner from her house (her way there: her house, the corner, Marlowe's), 70 to 230 m from her house, a two-storey
 * colonial where there is one (its front rooms are the dining room). A painted sign hangs from a post on the front lawn, as an inn's or a
 * restaurant's in a residential street does: its arm reaches toward the street and its board faces up and down the street, read from the sidewalk.
 */
import { BoxGeometry, CanvasTexture, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Material } from 'three';
import type { CityWorld } from '../city/CityWorld';
import { frameToWorld } from '../city/EdgeField';
import { HOUSE_FRONT_X, SIDEWALK_OUT } from '../world/Layout';
import type { GroundSample } from '../world/Grading';
import { accessOf } from '../world/interiors/access';
import { mulberry32 } from '../core/Rng';
import { patchMaterial } from '../world/materials';
import type { HerHouse } from './Story';
import type { Corner } from './Corner';
import { HER } from './evidence';

export interface Marlowes { key: number; x: number; z: number; sign: { x: number; y: number; z: number; ry: number } }

export function findMarlowes(world: CityWorld, her: HerHouse, corner: Corner | null, min = 70, max = 230): Marlowes | null {
  const R = max + 60, P = { x: 0, z: 0, tx: 0, tz: 0 }, Q = { x: 0, z: 0, tx: 0, tz: 0 }, P2 = { x: 0, z: 0, tx: 0, tz: 0 }, g: GroundSample = { y: 0, surface: 'grass' }, rnd = mulberry32((world.seed ^ her.key ^ 0xb0b) >>> 0);
  const edges = world.ensure(her.x - R, her.z - R, her.x + R, her.z + R).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const found: Array<Marlowes & { score: number }> = [];
  for (const e of edges) for (const lot of world.ctx(e).lots) {
    if (lot.key === her.key) continue;
    const v = world.lib.variants[lot.variant]!; if (v.glb || lot.zone === 'neglected') continue;
    const a = accessOf(lot.key, lot.zone, true); if (!a.enterable || a.frontLocked) continue;
    frameToWorld(e, -lot.z0, lot.side * (HOUSE_FRONT_X + v.parts.footprint.d / 2), P); const d = Math.hypot(P.x - her.x, P.z - her.z); if (d < min || d > max) continue;
    if (corner && Math.hypot(P.x - corner.x, P.z - corner.z) >= d) continue;                   // past the corner, on her way
    // the sign: on the lawn just inside the sidewalk, beside the front walk, its board square to the street
    let sign: Marlowes['sign'] | null = null;
    for (const off of [1.9, -1.9, 3.2, -3.2]) {
      frameToWorld(e, -lot.z0 + off, lot.side * (SIDEWALK_OUT + 1.25), Q); world.surfaceAt(Q.x, Q.z, g); if (g.surface !== 'grass') continue;
      frameToWorld(e, -lot.z0 + off, 0, P2); sign = { x: Q.x, y: g.y, z: Q.z, ry: Math.atan2(P2.x - Q.x, P2.z - Q.z) }; break;   // its arm reaches out toward the street
    }
    if (!sign) continue;
    found.push({ key: lot.key, x: P.x, z: P.z, sign, score: (v.spec.kind === 'colonial' ? 2 : 0) + rnd() });
  }
  found.sort((p, q) => q.score - p.score || p.key - q.key);
  const best = found[0]; if (!best) return null; const { score: _s, ...m } = best; return m;
}

/**
 * The sign: a square timber post with an arm, a board hung from it on two short chains, painted dark green with the name in cream script
 * and a gilt rule, the way hand-painted restaurant signs of the period were done. Feet at the group's origin; the arm reaches along +z; the board's faces look along +x and -x.
 */
export function buildSign(): { group: Group; mats: Material[]; dispose(): void } {
  const fog = <T extends Material>(m: T): T => patchMaterial(m, { feature: 'none' });
  const g = new Group(), wood = fog(new MeshStandardMaterial({ color: new Color(0.20, 0.16, 0.12), roughness: 0.85 })), iron = fog(new MeshStandardMaterial({ color: new Color(0.06, 0.06, 0.06), roughness: 0.6, metalness: 0.8 }));
  const c = document.createElement('canvas'); c.width = 1024; c.height = 600; const x = c.getContext('2d')!; const r = mulberry32(191);
  x.fillStyle = '#1d3326'; x.fillRect(0, 0, 1024, 600); for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,255,240' : '0,0,0'},${r() * 0.05})`; x.fillRect(r() * 1024, r() * 600, 2 + r() * 30, 1 + r() * 2); }   // brushed paint, weathered
  x.strokeStyle = '#c8a55a'; x.lineWidth = 10; x.strokeRect(30, 30, 964, 540); x.lineWidth = 3; x.strokeRect(52, 52, 920, 496);
  x.fillStyle = '#ece0c2'; x.textAlign = 'center'; x.font = '400 220px "NE Script"'; x.fillText(HER.place, 512, 330); x.font = '400 46px "NE News"'; x.fillStyle = '#c8a55a'; x.fillText('DINING  ·  SINCE 1971', 512, 450);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  const face = fog(new MeshStandardMaterial({ map: t, roughness: 0.7 })), edge = fog(new MeshStandardMaterial({ color: new Color(0.11, 0.18, 0.13), roughness: 0.75 }));
  const post = new Mesh(new BoxGeometry(0.11, 2.4, 0.11), wood); post.position.y = 1.2; g.add(post);
  const arm = new Mesh(new BoxGeometry(0.07, 0.09, 1.05), wood); arm.position.set(0, 2.18, 0.5); g.add(arm);
  const brace = new Mesh(new BoxGeometry(0.05, 0.05, 0.42), wood); brace.position.set(0, 1.98, 0.17); brace.rotation.x = -Math.PI / 4; g.add(brace);
  // the board hangs across the arm: its faces look along the arm's two sides (the street's two directions)
  const board = new Mesh(new BoxGeometry(0.035, 0.52, 0.88), [edge, edge, edge, edge, edge, edge]); board.position.set(0, 1.78, 0.56); g.add(board);
  for (const side of [1, -1]) { const p = new Mesh(new PlaneGeometry(0.86, 0.5), face); p.position.set(side * 0.0185, 1.78, 0.56); p.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; g.add(p); }
  for (const z of [0.2, 0.92]) { const ch = new Mesh(new CylinderGeometry(0.004, 0.004, 0.12, 6), iron); ch.position.set(0, 2.08, z); g.add(ch); }
  g.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  const mats: Material[] = [wood, iron, face, edge];
  return { group: g, mats, dispose: () => { for (const m of mats) m.dispose(); t.dispose(); g.traverse((o) => (o as Mesh).geometry?.dispose()); } };
}
