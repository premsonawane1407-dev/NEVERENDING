/**
 * Spring chains for loose things that should lag and swing (ponytail, hair locks): "dynamic bone" style. Each chain is root bone -> ... -> end bone,
 * simulated in WORLD space (so walking and turning give real inertia), pulled back toward the animated rest pose, length-preserving, with a few
 * collision spheres on the body so hair does not sink into the head and chest. The bones are then swung to follow the particles.
 */
import { Quaternion, Vector3, type Bone } from 'three';
import type { RigBones } from './RigBones';

export interface ChainParams { stiffness: number; damping: number; gravity: number; inertia: number; /** stiffness at the far end as a share of the root's (1 = the same all along; less = a tip that whips and trails) */ tip?: number }
export interface Collider { bone: string; offset: Vector3; radius: number }

const _q = new Quaternion(), _t = new Vector3(), _d = new Vector3(), _c = new Vector3(), _pp = new Vector3(), _off = new Vector3();

export class SpringChain {
  private readonly names: string[]; private readonly rest: number[]; private readonly local: Vector3[];
  private readonly pos: Vector3[]; private readonly prev: Vector3[];
  private initialised = false;
  /** air turbulence on the free end, m/s^2 (the owner of the chain sets it: a breeze when she stands, more at a run). Deterministic: a sum of sines of the chain's own clock. */
  wind = 0;
  private t = 0; private readonly phase: number;
  constructor(private readonly rig: RigBones, names: string[], readonly params: ChainParams, private readonly colliders: Collider[] = []) {
    this.names = names.filter((n) => rig.has(n)); this.phase = [...(names[0] ?? '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 7;   // different chains flutter out of step
    this.local = this.names.slice(1).map((n) => rig.bindPos.get(n)!.clone());   // each node's offset from the previous bone, in that bone's local frame
    this.rest = this.local.map((v) => v.length());
    this.pos = this.names.map(() => new Vector3()); this.prev = this.names.map(() => new Vector3());
  }
  get length(): number { return this.names.length; }
  /** Call after the animation pose for this frame is set (bones at their animated pose, world matrices fresh). */
  update(dt: number): void {
    const n = this.names.length; if (n < 2 || dt <= 0) return; const rig = this.rig, p = this.params;
    rig.update(); const bones = this.names.map((nm) => rig.get(nm) as Bone);
    if (!this.initialised) { bones.forEach((b, i) => { b.getWorldPosition(this.pos[i]!); this.prev[i]!.copy(this.pos[i]!); }); this.initialised = true; }
    bones[0]!.getWorldPosition(this.pos[0]!); this.t += dt;
    const tip = p.tip ?? 1, damp = Math.exp(-p.damping * dt), g = -9.8 * p.gravity * dt * dt;
    for (let i = 1; i < n; i++) {
      const parent = bones[i - 1]!; const pq = parent.getWorldQuaternion(_q);
      _t.copy(this.local[i - 1]!).applyQuaternion(pq).add(this.pos[i - 1]!);            // where the animation wants this node
      const cur = this.pos[i]!, prv = this.prev[i]!;
      _d.copy(cur).sub(prv).multiplyScalar(damp * p.inertia); prv.copy(cur);
      const along = n > 2 ? (i - 1) / (n - 2) : 1, stiff = 1 - Math.exp(-p.stiffness * (1 - (1 - tip) * along) * dt);   // 0 at the first free node, 1 at the end
      cur.add(_d); cur.y += g; cur.addScaledVector(_c.copy(_t).sub(cur), stiff);
      if (this.wind > 0) { const f = this.wind * (0.35 + 0.65 * along) * dt * dt, a = this.t * 9.1 + i * 1.9 + this.phase; cur.x += f * (Math.sin(a) + 0.5 * Math.sin(a * 2.3 + 1)); cur.z += f * (Math.sin(a * 0.83 + 2) + 0.5 * Math.sin(a * 1.9)); cur.y += f * 0.45 * Math.sin(a * 1.31 + 4); }
      for (const c of this.colliders) { const cb = rig.get(c.bone); cb.getWorldPosition(_pp); _off.copy(c.offset).applyQuaternion(cb.getWorldQuaternion(_q)); _pp.add(_off); const rEff = Math.min(c.radius, _t.distanceTo(_pp) - 0.002);   // never push a strand further out than where the animation wants it (hair that rests on the cheek or chest stays there)
        if (rEff <= 0) continue; _c.copy(cur).sub(_pp); const dd = _c.length(); if (dd < rEff && dd > 1e-6) cur.copy(_pp).addScaledVector(_c, rEff / dd); }
      _c.copy(cur).sub(this.pos[i - 1]!); const l = _c.length() || 1e-6; cur.copy(this.pos[i - 1]!).addScaledVector(_c, this.rest[i - 1]! / l);   // keep the segment length
      rig.aim(this.names[i - 1]!, this.names[i]!, _c.copy(cur).sub(this.pos[i - 1]!));
    }
  }
  /** Forget the simulated state (after a teleport, so the hair does not whip). */
  reset(): void { this.initialised = false; }
}
