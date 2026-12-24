/**
 * Getting a fused model ready to swing its saw. The generator made her, her hands and the chainsaw one surface, and the automatic rig then gave the saw a few pieces that are
 * not saw (scraps of skirt hem, a spike of elbow), and her arm bones some of the dress they rested against. Steps at load, all invisible in the modelled pose:
 *   0. adoptArmSkin  parts of an arm the rig left on her torso (the outside of the right forearm) go back to the arm: they would stay behind when it lifts;
 *      cleanArmSkin  and an arm bone moves only what lies along it, so raising an arm does not drag the dress up with it;
 *   1. cleanSawSkin  the saw is a solid thing: what is not part of its body goes back to whatever it lies on, and saw vertices follow the saw bone alone;
 *   2. splitWelds    triangles joining the saw, a forearm or a hand to her body are given wholly to one side (the odd vertex is duplicated), so nothing stretches into sheets;
 *   3. measureSaw    where the guide bar is, for aiming it and for running a chain round it.
 */
import { BufferAttribute, Vector3, type InterleavedBufferAttribute, type SkinnedMesh } from 'three';

type Attr = BufferAttribute | InterleavedBufferAttribute;
/** saw, hand, forearm, upper arm (clear of the shoulder), torso and legs, anything else (shoulders, head, hair) */
type Group = 'S' | 'H' | 'F' | 'A' | 'B' | 'N';
const groupOfBone = (n: string): Group => n === 'Chainsaw' ? 'S' : /^(Left|Right)Hand$/.test(n) ? 'H' : /^(Left|Right)ForeArm(Twist)?$/.test(n) ? 'F' : /^(Hips|Spine|Spine1|Spine2|(Left|Right)(UpLeg|Leg|Foot|ToeBase|ToeEnd))$/.test(n) ? 'B' : 'N';
/** surfaces that move apart when she works the saw, so no triangle may join them (saw-hand and the wrist and elbow joints stay) */
const APART = new Set(['FS', 'SF', 'BS', 'SB', 'NS', 'SN', 'BH', 'HB', 'HN', 'NH', 'BF', 'FB', 'AB', 'BA', 'AS', 'SA', 'AH', 'HA']);

/** each vertex's owner: the group holding more than half its weight, else N */
function owners(mesh: SkinnedMesh): Group[] {
  const g = mesh.geometry, si = g.getAttribute('skinIndex') as Attr, sw = g.getAttribute('skinWeight') as Attr, names = mesh.skeleton.bones.map((b) => groupOfBone(b.name));
  const out: Group[] = Array.from({ length: g.getAttribute('position').count }, (_, v) => {
    const s: Record<Group, number> = { S: 0, H: 0, F: 0, A: 0, B: 0, N: 0 }; for (let k = 0; k < 4; k++) s[names[si.getComponent(v, k)]!] += sw.getComponent(v, k);
    return (['S', 'H', 'F', 'B'] as const).find((x) => s[x] > 0.5) ?? 'N';
  });
  // the upper arm, past the shoulder: hanging against her side it was fused to the dress
  const bones = mesh.skeleton.bones, P = positions(mesh), d = new Vector3();
  for (const side of ['Left', 'Right']) {
    const a = bones.findIndex((b) => b.name === `${side}Arm`), e = bones.findIndex((b) => b.name === `${side}ForeArm`); if (a < 0 || e < 0) continue;
    const from = jointAt(mesh, a), ab = jointAt(mesh, e).sub(from), len = ab.lengthSq();
    for (let v = 0; v < out.length; v++) {
      if (out[v] !== 'N') continue;
      let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === a) w += sw.getComponent(v, k);
      if (w > 0.5 && d.copy(P[v]!).sub(from).dot(ab) / len > 0.28) out[v] = 'A';
    }
  }
  return out;
}

/** vertex positions in the given bone's own space, or in the mesh's bind space when `bone` is -1 */
function positions(mesh: SkinnedMesh, bone = -1): Vector3[] {
  const p = mesh.geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_, v) => { const x = new Vector3().fromBufferAttribute(p as BufferAttribute, v).applyMatrix4(mesh.bindMatrix); return bone < 0 ? x : x.applyMatrix4(mesh.skeleton.boneInverses[bone]!); });
}
const jointAt = (mesh: SkinnedMesh, bone: number): Vector3 => new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[bone]!.clone().invert());

/** Returns how many vertices changed hands. */
export function cleanSawSkin(mesh: SkinnedMesh): number {
  const g = mesh.geometry, index = g.getIndex(), si = g.getAttribute('skinIndex') as Attr, sw = g.getAttribute('skinWeight') as Attr;
  const bones = mesh.skeleton.bones, saw = bones.findIndex((b) => b.name === 'Chainsaw'); if (saw < 0 || !index) return 0;
  const own = owners(mesh), P = positions(mesh), n = own.length;
  // the connected pieces of what the saw owns (vertices doubled along texture seams count as one)
  const id = new Int32Array(n), at = new Map<string, number>(); let unique = 0;
  for (let v = 0; v < n; v++) { const k = `${Math.round(P[v]!.x * 4000)},${Math.round(P[v]!.y * 4000)},${Math.round(P[v]!.z * 4000)}`; let u = at.get(k); if (u === undefined) { u = unique++; at.set(k, u); } id[v] = u; }
  const par = Array.from({ length: unique }, (_, i) => i), find = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]!]!; a = par[a]!; } return a; };
  for (let t = 0; t < index.count; t += 3) for (let e = 0; e < 3; e++) { const a = index.getX(t + e), b = index.getX(t + ((e + 1) % 3)); if (own[a] === 'S' && own[b] === 'S') par[find(id[a]!)] = find(id[b]!); }
  const pieces = new Map<number, number[]>(); for (let v = 0; v < n; v++) if (own[v] === 'S') { const r = find(id[v]!); let list = pieces.get(r); if (!list) { list = []; pieces.set(r, list); } list.push(v); }
  if (!pieces.size) return 0;
  const list = [...pieces.values()].sort((a, b) => b.length - a.length), main = list[0]!;
  const keep = new Set<number>(main);
  const grips = bones.map((b, i) => (/^(Left|Right)Hand$/.test(b.name) ? jointAt(mesh, i) : null)).filter((x): x is Vector3 => !!x);
  for (const piece of list.slice(1)) {
    const centre = piece.reduce((c, v) => c.add(P[v]!), new Vector3()).divideScalar(piece.length);   // handles sit on the body of the saw, or in her hands
    if (grips.some((h) => h.distanceTo(centre) < 0.13) || piece.some((v) => main.some((m) => P[v]!.distanceToSquared(P[m]!) < 0.015 ** 2))) for (const v of piece) keep.add(v);
  }
  // a forearm lying along the saw is not saw
  for (const side of ['Left', 'Right']) {
    const f = bones.findIndex((b) => b.name === `${side}ForeArm`), h = bones.findIndex((b) => b.name === `${side}Hand`); if (f < 0 || h < 0) continue;
    const a = jointAt(mesh, f), ab = jointAt(mesh, h).sub(a), len = ab.lengthSq(), d = new Vector3();
    for (const v of keep) { const t = d.copy(P[v]!).sub(a).dot(ab) / len; if (t > -0.2 && t < 0.7 && d.copy(a).addScaledVector(ab, t).distanceTo(P[v]!) < 0.04) keep.delete(v); }
  }
  const others: number[] = []; for (let v = 0; v < n; v++) if (own[v] !== 'S') others.push(v);
  let changed = 0;
  const write = (v: number, j: number[], w: number[]): void => { for (let k = 0; k < 4; k++) { si.setComponent(v, k, j[k] ?? 0); sw.setComponent(v, k, w[k] ?? 0); } };
  const bare = (v: number): { j: number[]; w: number[] } => {
    const j: number[] = [], w: number[] = []; let s = 0; for (let k = 0; k < 4; k++) { const b = si.getComponent(v, k), x = sw.getComponent(v, k); if (b !== saw && x > 0) { j.push(b); w.push(x); s += x; } }
    return { j, w: w.map((x) => x / (s || 1)) };
  };
  for (let v = 0; v < n; v++) {
    let share = 0; for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === saw) share += sw.getComponent(v, k);
    if (keep.has(v)) { if (share < 0.999) { write(v, [saw], [1]); changed++; } continue; }
    if (share <= 0) continue;
    changed++;
    const mine = bare(v);
    if (own[v] !== 'S' && mine.j.length) { write(v, mine.j, mine.w); continue; }
    let best = others[0]!, bd = Infinity; for (const o of others) { const d = P[v]!.distanceToSquared(P[o]!); if (d < bd) { bd = d; best = o; } }
    const like = bare(best); write(v, like.j, like.w);
  }
  si.needsUpdate = true; sw.needsUpdate = true;
  return changed;
}

/** How far from its bone an arm, forearm or hand can plausibly have skin (metres): the sleeve, the wrist, the fingers round the handle. */
const LIMBS: Array<{ from: RegExp; to: string; radius: number }> = [
  { from: /^(Left|Right)Arm$/, to: 'ForeArm', radius: 0.085 }, { from: /^(Left|Right)ForeArm(Twist)?$/, to: 'Hand', radius: 0.065 }, { from: /^(Left|Right)Hand$/, to: '', radius: 0.125 },
];

/** Takes arm, forearm and hand weight off skin that is not on that limb. Returns how many vertices changed. */
export function cleanArmSkin(mesh: SkinnedMesh): number {
  const g = mesh.geometry, si = g.getAttribute('skinIndex') as Attr | undefined, sw = g.getAttribute('skinWeight') as Attr | undefined; if (!si || !sw) return 0;
  const bones = mesh.skeleton.bones, P = positions(mesh), n = P.length, at = (name: string): number => bones.findIndex((b) => b.name === name);
  const limbs = bones.map((b) => {
    const kind = LIMBS.find((l) => l.from.test(b.name)); if (!kind) return null;
    const side = b.name.startsWith('Left') ? 'Left' : 'Right', start = at(/ForeArm/.test(b.name) ? `${side}ForeArm` : b.name), end = kind.to ? at(side + kind.to) : -1;
    const a = jointAt(mesh, start < 0 ? at(b.name) : start), ab = end < 0 ? new Vector3() : jointAt(mesh, end).sub(a);
    return { a, ab, len: ab.lengthSq(), radius: kind.radius, arm: /Arm$/.test(b.name) && !/Fore/.test(b.name) };
  });
  const d = new Vector3();
  const onLimb = (v: number, bone: number): boolean => {
    const l = limbs[bone]; if (!l) return true;
    const t = l.len ? Math.max(0, Math.min(1, d.copy(P[v]!).sub(l.a).dot(l.ab) / l.len)) : 0;
    return d.copy(l.a).addScaledVector(l.ab, t).distanceTo(P[v]!) <= l.radius + (l.arm && t < 0.2 ? 0.035 : 0);   // a little more at the shoulder
  };
  const bodySide = bones.map((b) => groupOfBone(b.name) === 'B'), foreSide = bones.map((b) => /ForeArm|Hand/.test(b.name));
  const orphans: number[] = [], clean: number[] = []; let changed = 0;
  for (let v = 0; v < n; v++) {
    const j = [0, 1, 2, 3].map((k) => si.getComponent(v, k)), w = [0, 1, 2, 3].map((k) => sw.getComponent(v, k)); let touched = false;
    for (let k = 0; k < 4; k++) if (w[k]! > 0 && !onLimb(v, j[k]!)) { w[k] = 0; touched = true; }
    // nothing is half torso and half forearm: the hands only rest against the dress here
    let body = 0, fore = 0; for (let k = 0; k < 4; k++) { if (bodySide[j[k]!]) body += w[k]!; else if (foreSide[j[k]!]) fore += w[k]!; }
    if (body > 0 && fore > 0) { for (let k = 0; k < 4; k++) if (body >= fore ? foreSide[j[k]!] : bodySide[j[k]!]) w[k] = 0; touched = true; }
    // and past the shoulder nothing is half torso and half upper arm either
    for (const l of limbs) {
      if (!l?.arm) continue; const i = limbs.indexOf(l);
      let arm = 0, torso = 0; for (let k = 0; k < 4; k++) { if (j[k] === i) arm += w[k]!; else if (bodySide[j[k]!]) torso += w[k]!; }
      if (arm <= 0 || torso <= 0 || d.copy(P[v]!).sub(l.a).dot(l.ab) / l.len < 0.3) continue;
      for (let k = 0; k < 4; k++) if (arm > torso ? bodySide[j[k]!] : j[k] === i) w[k] = 0;
      touched = true;
    }
    const sum = w[0]! + w[1]! + w[2]! + w[3]!;
    if (touched) changed++;
    if (sum < 1e-6) { orphans.push(v); continue; }
    if (touched) for (let k = 0; k < 4; k++) sw.setComponent(v, k, w[k]! / sum); else clean.push(v);
  }
  for (const v of orphans) {
    let best = clean[0] ?? v, bd = Infinity; for (const o of clean) { const dd = P[v]!.distanceToSquared(P[o]!); if (dd < bd) { bd = dd; best = o; } }
    for (let k = 0; k < 4; k++) { si.setComponent(v, k, si.getComponent(best, k)); sw.setComponent(v, k, sw.getComponent(best, k)); }
  }
  si.needsUpdate = true; sw.needsUpdate = true;
  return changed;
}

/**
 * Gives an arm back the skin that lies on it but was bound to something else. Arm skin is told from the dress beside it by facing AWAY from the arm's own axis
 * (the dress next to a hanging arm faces toward it). Returns how many vertices changed.
 */
export function adoptArmSkin(mesh: SkinnedMesh): number {
  const g = mesh.geometry, si = g.getAttribute('skinIndex') as Attr | undefined, sw = g.getAttribute('skinWeight') as Attr | undefined, normal = g.getAttribute('normal') as Attr | undefined;
  if (!si || !sw || !normal) return 0;
  const bones = mesh.skeleton.bones, P = positions(mesh), N = P.map((_, v) => new Vector3().fromBufferAttribute(normal as BufferAttribute, v).transformDirection(mesh.bindMatrix));
  let changed = 0; const d = new Vector3(), c = new Vector3();
  for (const side of ['Left', 'Right']) {
    const chain = new Set(bones.map((b, i) => (new RegExp(`^${side}(Arm|ForeArm|ForeArmTwist|Hand)$`).test(b.name) ? i : -1)).filter((i) => i >= 0));
    const share = P.map((_, v) => { let s = 0; for (let k = 0; k < 4; k++) if (chain.has(si.getComponent(v, k))) s += sw.getComponent(v, k); return s; });
    for (const [from, to, t0, radius] of [['Arm', 'ForeArm', 0.3, 0.055], ['ForeArm', 'Hand', 0, 0.048]] as const) {
      const i = bones.findIndex((b) => b.name === side + from), j = bones.findIndex((b) => b.name === side + to); if (i < 0 || j < 0) continue;
      const a = jointAt(mesh, i), ab = jointAt(mesh, j).sub(a), len = ab.lengthSq();
      const along = (v: number): number => d.copy(P[v]!).sub(a).dot(ab) / len;
      const donors: number[] = [], wanted: number[] = [];
      for (let v = 0; v < P.length; v++) {
        const t = along(v); if (t < t0 || t > 1) continue;
        c.copy(a).addScaledVector(ab, t); const off = d.copy(P[v]!).sub(c).length();
        if (share[v]! > 0.95 && off < radius * 1.8) donors.push(v); else if (share[v]! < 0.5 && off < radius && off > 1e-4 && d.dot(N[v]!) / off > 0.35) wanted.push(v);
      }
      for (const v of wanted) {
        let best = -1, bd = 0.09 ** 2; for (const o of donors) { const dd = P[v]!.distanceToSquared(P[o]!); if (dd < bd) { bd = dd; best = o; } }
        if (best < 0) continue;
        for (let k = 0; k < 4; k++) { si.setComponent(v, k, si.getComponent(best, k)); sw.setComponent(v, k, sw.getComponent(best, k)); }
        changed++;
      }
    }
  }
  si.needsUpdate = true; sw.needsUpdate = true;
  return changed;
}

/** Returns how many vertices were duplicated (0 = nothing was welded). Mutates the mesh's geometry. */
export function splitWelds(mesh: SkinnedMesh): number {
  const g = mesh.geometry, index = g.getIndex();
  if (!index || !g.getAttribute('skinIndex') || !g.getAttribute('skinWeight')) return 0;
  const n = g.getAttribute('position').count, own = owners(mesh);
  const idx = new Uint32Array(index.count); for (let i = 0; i < index.count; i++) idx[i] = index.getX(i);
  const copies: Array<{ v: number; donor: number }> = [], made = new Map<string, number>(), groupAt = (v: number): Group => v < n ? own[v]! : own[copies[v - n]!.donor]!;
  const RANK: Record<Group, number> = { B: 5, N: 4, A: 3, S: 2, H: 1, F: 0 };   // who gives way on a tie: the lowest
  for (let t = 0; t < idx.length; t += 3) {
    for (let guard = 0; guard < 3; guard++) {
      const k = [groupAt(idx[t]!), groupAt(idx[t + 1]!), groupAt(idx[t + 2]!)] as const;
      let pair: readonly [number, number] | null = null; for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) if (APART.has(k[a]! + k[b]!)) { pair = [a, b]; break; }
      if (!pair) break;
      const [a, b] = pair, ka = k[a]!, kb = k[b]!, count = (x: Group): number => k.filter((y) => y === x).length;
      const aGives = count(ka) < count(kb) || (count(ka) === count(kb) && RANK[ka] < RANK[kb]);
      const give = aGives ? a : b, stay = aGives ? b : a, v = idx[t + give]!, donor = idx[t + stay]!, from = v < n ? v : copies[v - n]!.v, like = donor < n ? donor : copies[donor - n]!.donor;
      const key = `${from}:${own[like]}`; let nv = made.get(key);
      if (nv === undefined) { nv = n + copies.length; copies.push({ v: from, donor: like }); made.set(key, nv); }
      idx[t + give] = nv;
    }
  }
  if (!copies.length) return 0;
  const total = n + copies.length;
  const extend = (old: Attr, fromDonor: boolean): BufferAttribute => {
    const src = (old as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (old as InterleavedBufferAttribute).data.array : (old as BufferAttribute).array;
    const Arr = src.constructor as new (length: number) => Float32Array, size = old.itemSize, out = new BufferAttribute(new Arr(total * size), size, old.normalized);
    for (let v = 0; v < total; v++) {
      const from = v < n ? v : fromDonor ? copies[v - n]!.donor : copies[v - n]!.v;
      for (let k = 0; k < size; k++) out.setComponent(v, k, old.getComponent(from, k));
    }
    return out;
  };
  for (const name of Object.keys(g.attributes)) g.setAttribute(name, extend(g.getAttribute(name) as Attr, name === 'skinIndex' || name === 'skinWeight'));
  for (const list of Object.values(g.morphAttributes)) for (let i = 0; i < list.length; i++) list[i] = extend(list[i] as Attr, false);
  g.setIndex(new BufferAttribute(total > 65535 ? idx : Uint16Array.from(idx), 1));
  return copies.length;
}

/** The guide bar, in the saw bone's own space: from where it leaves the engine (`base`) to its nose (`tip`), its half width, the flat side's normal and its half thickness. */
export interface SawBar { base: Vector3; tip: Vector3; normal: Vector3; halfWidth: number; halfThick: number }

/** Principal axes of a point cloud, longest spread first. */
function axes(points: Vector3[]): { mean: Vector3; long: Vector3; wide: Vector3; flat: Vector3 } {
  const mean = points.reduce((a, p) => a.add(p), new Vector3()).divideScalar(points.length);
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; for (const p of points) { const x = p.x - mean.x, y = p.y - mean.y, z = p.z - mean.z; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
  const power = (seed: Vector3, not: Vector3[]): Vector3 => {
    const v = seed.normalize(); for (const o of not) v.addScaledVector(o, -v.dot(o)).normalize();
    for (let i = 0; i < 80; i++) { const w = new Vector3(xx * v.x + xy * v.y + xz * v.z, xy * v.x + yy * v.y + yz * v.z, xz * v.x + yz * v.y + zz * v.z); for (const o of not) w.addScaledVector(o, -w.dot(o)); if (w.lengthSq() < 1e-20) break; v.copy(w.normalize()); }
    return v;
  };
  const long = power(new Vector3(0.6, 0.5, 0.62), []), wide = power(new Vector3(-0.5, 0.8, -0.3), [long]);
  return { mean, long, wide, flat: new Vector3().crossVectors(long, wide).normalize() };
}

/** Find the bar among the saw's vertices: the long flat end, pointing away from the hands. */
export function measureSaw(mesh: SkinnedMesh): SawBar | null {
  const saw = mesh.skeleton.bones.findIndex((b) => b.name === 'Chainsaw'); if (saw < 0) return null;
  const own = owners(mesh), pts = positions(mesh, saw).filter((_, v) => own[v] === 'S'); if (pts.length < 40) return null;
  const hands = mesh.skeleton.bones.map((b, i) => (/^(Left|Right)Hand$/.test(b.name) ? i : -1)).filter((i) => i >= 0).map((i) => jointAt(mesh, i).applyMatrix4(mesh.skeleton.boneInverses[saw]!));
  const grips = hands.reduce((a, p) => a.add(p), new Vector3()).divideScalar(hands.length || 1);
  const whole = axes(pts), long = whole.long.clone(); if (long.dot(whole.mean.clone().sub(grips)) < 0) long.negate();
  const along = pts.map((p) => p.clone().sub(grips).dot(long)), reach = Math.max(...along);
  // the outer half of the reach is bar and nothing else: fit it on its own
  const outer = pts.filter((_, i) => along[i]! > reach * 0.5); if (outer.length < 8) return null;
  const fit = axes(outer), dir = fit.long.clone(); if (dir.dot(long) < 0) dir.negate();
  const off = (p: Vector3, axis: Vector3): number => p.clone().sub(fit.mean).dot(axis), end = Math.max(...outer.map((p) => off(p, dir)));
  const spread = (axis: Vector3): number => { const s = outer.map((p) => Math.abs(off(p, axis))).sort((x, y) => x - y); return s[Math.floor(s.length * 0.92)]!; };
  const halfWidth = spread(fit.wide), halfThick = spread(fit.flat);
  // walk back from the nose while the slab stays as thin as a bar
  let start = Math.min(...outer.map((p) => off(p, dir)));
  for (let s = start; s > start - reach; s -= 0.02) {
    const slice = pts.filter((p) => Math.abs(off(p, dir) - s) < 0.02 && Math.abs(off(p, fit.wide)) < halfWidth * 1.5);
    if (slice.length && slice.filter((p) => Math.abs(off(p, fit.flat)) > halfThick * 2.2).length > slice.length * 0.3) break;
    start = s;
    if (!slice.length && s < start - 0.08) break;
  }
  return { base: fit.mean.clone().addScaledVector(dir, start), tip: fit.mean.clone().addScaledVector(dir, end), normal: fit.flat.clone(), halfWidth, halfThick };
}

/** All the steps for one level of detail; the bar is measured once and kept on the saw bone, which the levels share. */
export function prepareSaw(mesh: SkinnedMesh): void {
  if (!mesh.skeleton.bones.some((b) => b.name === 'Chainsaw')) return;   // a separate saw (armSaw.ts) has nothing to cut free
  cleanSawSkin(mesh); adoptArmSkin(mesh); cleanArmSkin(mesh); splitWelds(mesh);
  const bone = mesh.skeleton.bones.find((b) => b.name === 'Chainsaw');
  if (bone && !bone.userData.bar) { const bar = measureSaw(mesh); if (bar) bone.userData.bar = bar; }
}
