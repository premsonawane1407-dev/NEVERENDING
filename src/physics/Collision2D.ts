/**
 * Lightweight 2-D (XZ plane) collision for the kinematic player (and, later, creatures): circle vs static circles and
 * oriented boxes, a spatial hash for lookups, iterative push-out and slide response. Appearance-blind and allocation-free
 * in the hot path (preallocated scratch). No physics engine: nothing here is dynamic (DECISIONS: Rapier only if justified).
 */
export interface CircleCollider { kind: 'circle'; x: number; z: number; r: number; tag: string }
export interface BoxCollider { kind: 'box'; cx: number; cz: number; hx: number; hz: number; rot: number; cos: number; sin: number; tag: string }
/** `ceiling`: an overhang (a low beam, a porch roof, a fallen board): only someone taller than this (m above the ground) is stopped by it; anyone lower goes under */
/** `top`: a low obstacle (a picket or chain-link fence, a low wall): how high its top is (m above the ground); someone vaulting higher than that goes over it */
export type Collider = (CircleCollider | BoxCollider) & { _q?: number; ceiling?: number; top?: number };

export interface Contact {
  count: number;
  /** Accumulated push-out normal of this resolve (unit, 0 if none). */
  nx: number; nz: number;
  /** Fastest speed (m/s) at which we were moving INTO a surface during the call (for bump feedback). */
  impact: number;
  tag: string;
}
export const makeContact = (): Contact => ({ count: 0, nx: 0, nz: 0, impact: 0, tag: '' });

const KEY = (ix: number, iz: number): number => (ix + 32768) * 65536 + (iz + 32768);

export class CollisionWorld {
  private readonly grid = new Map<number, Collider[]>();
  readonly all: Collider[] = [];
  private qid = 0;
  private readonly near: Collider[] = [];
  constructor(readonly cell = 8) {}

  addCircle(x: number, z: number, r: number, tag = ''): CircleCollider { const c: Collider = { kind: 'circle', x, z, r, tag }; this.insert(c, x - r, x + r, z - r, z + r); return c as CircleCollider; }
  /** hx/hz = half extents along the box's own axes; rot = rotation about Y (radians). */
  addBox(cx: number, cz: number, hx: number, hz: number, rot = 0, tag = ''): BoxCollider {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const c: Collider = { kind: 'box', cx, cz, hx, hz, rot, cos, sin, tag };
    const ex = Math.abs(cos) * hx + Math.abs(sin) * hz, ez = Math.abs(sin) * hx + Math.abs(cos) * hz;
    this.insert(c, cx - ex, cx + ex, cz - ez, cz + ez); return c as BoxCollider;
  }
  /** An overhang whose underside is `height` metres above the ground: it stops anyone standing taller (moveAndSlide's `height`) and lets a crouched person through. */
  addCeiling(cx: number, cz: number, hx: number, hz: number, rot: number, height: number, tag = 'ceiling'): BoxCollider { const b = this.addBox(cx, cz, hx, hz, rot, tag); (b as Collider).ceiling = height; return b; }
  /** The colliders a circle at (x, z) of radius r overlaps (exactly, not just by cell), optionally only those `keep` accepts. */
  overlapping(x: number, z: number, r: number, keep?: (c: Collider) => boolean): Collider[] {
    const out: Collider[] = [];
    for (const c of this.query(x, z, r + 0.01)) {
      if (keep && !keep(c)) continue;
      if (c.kind === 'circle') { if (Math.hypot(x - c.x, z - c.z) <= r + c.r) out.push(c); continue; }
      const dx = x - c.cx, dz = z - c.cz, lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos;
      const ex = Math.max(0, Math.abs(lx) - c.hx), ez = Math.max(0, Math.abs(lz) - c.hz); if (ex * ex + ez * ez <= r * r) out.push(c);
    }
    return out;
  }
  /** The lowest overhang over a circle at (x, z), metres above the ground (Infinity: open sky). */
  headroomAt(x: number, z: number, r: number): number {
    let low = Infinity; const list = this.query(x, z, r + 0.01);
    for (const c of list) { if (c.ceiling === undefined || c.kind !== 'box') continue; const dx = x - c.cx, dz = z - c.cz, lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos; if (Math.abs(lx) <= c.hx + r && Math.abs(lz) <= c.hz + r) low = Math.min(low, c.ceiling); }
    return low;
  }
  /** Take a collider out again (streamed chunks unload). Cheap: swap-pop in `all`, splice from the few cells it touched. */
  remove(c: Collider): void {
    const i = this.all.indexOf(c); if (i < 0) return; const last = this.all.pop()!; if (i < this.all.length) this.all[i] = last;
    let x0: number, x1: number, z0: number, z1: number;
    if (c.kind === 'circle') { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
    else { const ex = Math.abs(c.cos) * c.hx + Math.abs(c.sin) * c.hz, ez = Math.abs(c.sin) * c.hx + Math.abs(c.cos) * c.hz; x0 = c.cx - ex; x1 = c.cx + ex; z0 = c.cz - ez; z1 = c.cz + ez; }
    const s = this.cell;
    for (let ix = Math.floor(x0 / s); ix <= Math.floor(x1 / s); ix++) for (let iz = Math.floor(z0 / s); iz <= Math.floor(z1 / s); iz++) {
      const k = KEY(ix, iz), a = this.grid.get(k); if (!a) continue; const j = a.indexOf(c); if (j >= 0) a.splice(j, 1); if (!a.length) this.grid.delete(k);
    }
  }
  private insert(c: Collider, x0: number, x1: number, z0: number, z1: number): void {
    this.all.push(c);
    const s = this.cell;
    for (let ix = Math.floor(x0 / s); ix <= Math.floor(x1 / s); ix++) for (let iz = Math.floor(z0 / s); iz <= Math.floor(z1 / s); iz++) {
      const k = KEY(ix, iz); let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(c);
    }
  }

  /**
   * Horizontal distance along the ray (ox,oz)+t·(dx,dz) (dx,dz unit) to the first collider, or `maxT` if none. Cheap enough to call every frame
   * (a few cell queries along the ray). Used to stop the flashlight haze at walls; creatures' line-of-sight can reuse it.
   * `only`: when given, colliders whose tag is not in the set are ignored (line of sight passes over a fence or a mailbox but not through a house).
   * `pass`: when given, a collider it returns true for (with the distance the ray meets it) is ignored too (a bullet over a low fence: src/gun/shot.ts).
   */
  raycast(ox: number, oz: number, dx: number, dz: number, maxT: number, only?: ReadonlySet<string>, pass?: (c: Collider, t: number) => boolean): number {
    let best = maxT; const step = this.cell;
    for (let s = 0; s <= maxT; s += step) {
      const cs = this.query(ox + dx * (s + step * 0.5), oz + dz * (s + step * 0.5), step * 0.75);
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i] as Collider; let t = Infinity; if (only && !only.has(c.tag)) continue;
        if (c.kind === 'circle') {
          const fx = ox - c.x, fz = oz - c.z, b = fx * dx + fz * dz, cc = fx * fx + fz * fz - c.r * c.r, disc = b * b - cc;
          if (disc >= 0) { const r = -b - Math.sqrt(disc); t = r >= 0 ? r : (cc < 0 ? 0 : Infinity); }
        } else {
          // into the box's frame (cos/sin as stored: local = R(-rot)·(p - c)); slab test
          const px = ox - c.cx, pz = oz - c.cz, lx = px * c.cos - pz * c.sin, lz = px * c.sin + pz * c.cos, ldx = dx * c.cos - dz * c.sin, ldz = dx * c.sin + dz * c.cos;
          let t0 = 0, t1 = Infinity, ok = true;
          for (const [p, d, h] of [[lx, ldx, c.hx], [lz, ldz, c.hz]] as const) {
            if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) ok = false; } else { let a = (-h - p) / d, b2 = (h - p) / d; if (a > b2) { const x = a; a = b2; b2 = x; } t0 = Math.max(t0, a); t1 = Math.min(t1, b2); }
          }
          if (ok && t0 <= t1) t = t0;
        }
        if (t < best && !(pass && pass(c, t))) best = t;
      }
      if (best <= s + step) break;
    }
    return best;
  }

  /** Colliders whose cells overlap the circle's bounds (each once). Returns the shared scratch array — do not retain it. */
  query(x: number, z: number, r: number): Collider[] {
    const out = this.near; out.length = 0; const q = ++this.qid; const s = this.cell;
    for (let ix = Math.floor((x - r) / s); ix <= Math.floor((x + r) / s); ix++) for (let iz = Math.floor((z - r) / s); iz <= Math.floor((z + r) / s); iz++) {
      const a = this.grid.get(KEY(ix, iz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const c = a[i] as Collider; if (c._q !== q) { c._q = q; out.push(c); } }
    }
    return out;
  }

  /**
   * Push the circle (pos mutated) out of everything it overlaps. Up to 6 relaxation passes handle concave corners.
   * `contact` accumulates the net push normal. Returns true if any push happened.
   */
  resolve(pos: { x: number; z: number }, radius: number, contact: Contact, height = Infinity, over = 0): boolean {
    contact.count = 0; contact.nx = 0; contact.nz = 0; contact.tag = '';
    let any = false;
    for (let pass = 0; pass < 6; pass++) {
      let pushed = false; const list = this.query(pos.x, pos.z, radius + 0.01);
      for (let i = 0; i < list.length; i++) {
        const c = list[i] as Collider;
        if (c.ceiling !== undefined && c.ceiling >= height) continue;                 // low enough to go under
        if (c.top !== undefined && c.top <= over) continue;                         // low enough to go over (a vault)
        if (c.kind === 'circle') {
          const dx = pos.x - c.x, dz = pos.z - c.z, rr = radius + c.r; const d2 = dx * dx + dz * dz;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2); const nx = d > 1e-9 ? dx / d : 1, nz = d > 1e-9 ? dz / d : 0; const pen = rr - d;
          pos.x += nx * pen; pos.z += nz * pen; this.note(contact, nx, nz, c.tag); pushed = true;
        } else {
          // circle centre in the box's local frame
          const dx = pos.x - c.cx, dz = pos.z - c.cz; const lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos;
          const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
          let ox = lx - qx, oz = lz - qz; const d2 = ox * ox + oz * oz;
          let nlx: number, nlz: number, pen: number;
          if (d2 > 1e-12) { if (d2 >= radius * radius) continue; const d = Math.sqrt(d2); nlx = ox / d; nlz = oz / d; pen = radius - d; }
          else { // centre inside the box: leave through the nearest face
            const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
            if (px < pz) { nlx = lx >= 0 ? 1 : -1; nlz = 0; pen = px + radius; } else { nlx = 0; nlz = lz >= 0 ? 1 : -1; pen = pz + radius; }
          }
          const nx = nlx * c.cos - nlz * c.sin, nz = nlx * c.sin + nlz * c.cos; // local -> world
          pos.x += nx * pen; pos.z += nz * pen; this.note(contact, nx, nz, c.tag); pushed = true;
        }
      }
      if (!pushed) break; any = true;
    }
    const l = Math.hypot(contact.nx, contact.nz); if (l > 1e-9) { contact.nx /= l; contact.nz /= l; }
    return any;
  }
  private note(c: Contact, nx: number, nz: number, tag: string): void { c.count++; c.nx += nx; c.nz += nz; if (!c.tag) c.tag = tag; }

  /**
   * Move a circle by vel*dt with sub-stepping (no tunnelling) and slide: velocity into a surface is removed,
   * the tangential part is kept. `vel` is mutated. contact.impact = the fastest inward speed met.
   */
  moveAndSlide(pos: { x: number; z: number }, vel: { x: number; z: number }, dt: number, radius: number, contact: Contact, height = Infinity, over = 0): void {
    const dist = Math.hypot(vel.x, vel.z) * dt; const steps = Math.max(1, Math.ceil(dist / (radius * 0.5))); const h = dt / steps;
    let impact = 0, count = 0, nx = 0, nz = 0, tag = '';
    for (let i = 0; i < steps; i++) {
      pos.x += vel.x * h; pos.z += vel.z * h;
      if (this.resolve(pos, radius, contact, height, over)) {
        const into = -(vel.x * contact.nx + vel.z * contact.nz);
        if (into > 0) { vel.x += contact.nx * into; vel.z += contact.nz * into; if (into > impact) impact = into; }
        count += contact.count; nx = contact.nx; nz = contact.nz; tag = contact.tag;
      }
    }
    contact.count = count; contact.nx = nx; contact.nz = nz; contact.impact = impact; contact.tag = tag;
  }
}
