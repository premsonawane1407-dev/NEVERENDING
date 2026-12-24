/**
 * Finding the two hidden details' places in the live city. The city's own code is not touched: houses are merged into one mesh per material (the lit windows are flat quads, six
 * vertices each), mailboxes into one mesh (a post, a box and a flag, 24 vertices each). So the finders read raw position buffers, in the mesh's own space, and the chooser then
 * picks by world-space facts (how far, in front, on which side). Pure functions over arrays: tested without a browser.
 */

export interface Quad { cx: number; cy: number; cz: number; /** outward normal */ nx: number; ny: number; nz: number; /** horizontal width and height of the window */ w: number; h: number; /** first vertex of the quad in the buffer */ at: number }

/** Every window quad in a buffer of non-indexed planes (6 vertices each, as `PlaneGeometry` after `toNonIndexed`). The normal is the winding's, which is the card's outward side. */
export function windowQuads(pos: ArrayLike<number>): Quad[] {
  const out: Quad[] = [];
  for (let i = 0; i + 17 < pos.length; i += 18) {
    let lx = Infinity, ly = Infinity, lz = Infinity, hx = -Infinity, hy = -Infinity, hz = -Infinity;
    for (let k = 0; k < 6; k++) { const x = pos[i + 3 * k]!, y = pos[i + 3 * k + 1]!, z = pos[i + 3 * k + 2]!; if (x < lx) lx = x; if (x > hx) hx = x; if (y < ly) ly = y; if (y > hy) hy = y; if (z < lz) lz = z; if (z > hz) hz = z; }
    const ax = pos[i + 3]! - pos[i]!, ay = pos[i + 4]! - pos[i + 1]!, az = pos[i + 5]! - pos[i + 2]!, bx = pos[i + 6]! - pos[i]!, by = pos[i + 7]! - pos[i + 1]!, bz = pos[i + 8]! - pos[i + 2]!;
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    out.push({ cx: (lx + hx) / 2, cy: (ly + hy) / 2, cz: (lz + hz) / 2, nx, ny, nz, w: Math.hypot(hx - lx, hz - lz), h: hy - ly, at: i / 3 });
  }
  return out;
}

export interface Mailbox { cx: number; cy: number; cz: number; /** unit horizontal axis of the box, pointing to its door end (the end the flag is near) */ ax: number; az: number; /** first vertex of the box block */ at: number }
const BOX_H = 0.19, FLAG_H = 0.16, EPS = 0.012;

/**
 * Every mailbox box in a buffer of merged blocks, one per box primitive: 36 vertices each when the city has made them non-indexed (it does), 24 when indexed (`blockVerts`). Blocks are told apart by height,
 * which a turn of the whole tile does not change: post 1.05, box 0.19, flag 0.16. The flag's side is the door end.
 */
export function mailboxes(pos: ArrayLike<number>, blockVerts = 36): Mailbox[] {
  const out: Mailbox[] = [], bv = blockVerts, nb = Math.floor(pos.length / (3 * bv));
  const ext = (b: number): { lx: number; ly: number; lz: number; hx: number; hy: number; hz: number; mx: number; mz: number; sxx: number; szz: number; sxz: number } => {
    let lx = Infinity, ly = Infinity, lz = Infinity, hx = -Infinity, hy = -Infinity, hz = -Infinity, mx = 0, mz = 0;
    for (let k = 0; k < bv; k++) { const o = (b * bv + k) * 3, x = pos[o]!, y = pos[o + 1]!, z = pos[o + 2]!; if (x < lx) lx = x; if (x > hx) hx = x; if (y < ly) ly = y; if (y > hy) hy = y; if (z < lz) lz = z; if (z > hz) hz = z; mx += x; mz += z; }
    mx /= bv; mz /= bv; let sxx = 0, szz = 0, sxz = 0; for (let k = 0; k < bv; k++) { const o = (b * bv + k) * 3, dx = pos[o]! - mx, dz = pos[o + 2]! - mz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
    return { lx, ly, lz, hx, hy, hz, mx, mz, sxx, szz, sxz };
  };
  for (let b = 0; b < nb; b++) {
    const e = ext(b); if (Math.abs(e.hy - e.ly - BOX_H) > EPS) continue;
    const ang = 0.5 * Math.atan2(2 * e.sxz, e.sxx - e.szz); let ax = Math.cos(ang), az = Math.sin(ang);
    const next = b + 1 < nb ? ext(b + 1) : null;
    if (next && Math.abs(next.hy - next.ly - FLAG_H) < EPS) { const along = (next.mx - e.mx) * ax + (next.mz - e.mz) * az; if (along < 0) { ax = -ax; az = -az; } }
    out.push({ cx: (e.lx + e.hx) / 2, cy: (e.ly + e.hy) / 2, cz: (e.lz + e.hz) / 2, ax, az, at: b * bv });
  }
  return out;
}

export interface Spot { x: number; z: number; yaw: number; groundY: number }
export interface WorldWindow { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number }
export interface WorldMailbox { x: number; y: number; z: number }
/** The way the camera looks, on the ground plane (the game's yaw: forward is (-sin yaw, -cos yaw)). */
export const forward = (yaw: number): [number, number] => [-Math.sin(yaw), -Math.cos(yaw)];

/**
 * The upstairs window that is lit, faces the street and stands ahead of the spot (35 m away in the baked place, but anything 15 - 70 m ahead and inside the view will do), preferring the
 * nearest. Returns the index in `cands`, or -1. `yaw` is the direction the camera looks.
 */
export function chooseWindow(cands: readonly WorldWindow[], at: Spot): number {
  const [fx, fz] = forward(at.yaw); let best = -1, bestD = Infinity;
  cands.forEach((c, i) => {
    const dx = c.x - at.x, dz = c.z - at.z, d = Math.hypot(dx, dz); if (d < 15 || d > 70) return;
    if ((dx * fx + dz * fz) / d < Math.cos(0.7)) return;                                   // inside the view (about 40 degrees either side)
    if (c.y - at.groundY < 2.6 || c.w < 0.75 || c.w > 1.25 || c.h < 1.1) return;           // an upstairs window of the ordinary size, not a gable slit or a ground floor
    if ((c.nx * -dx + c.nz * -dz) / d < 0.2) return;                                        // its front is toward us (the window of the baked place is seen at 67 degrees, down the street)
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
/** The mailbox nearest the spot that is ahead of it (6 - 30 m), where the first of the torch's reach will catch it. Returns an index or -1. */
export function chooseMailbox(cands: readonly WorldMailbox[], at: Spot): number {
  const [fx, fz] = forward(at.yaw); let best = -1, bestD = Infinity;
  cands.forEach((c, i) => { const dx = c.x - at.x, dz = c.z - at.z, d = Math.hypot(dx, dz); if (d < 6 || d > 30 || (dx * fx + dz * fz) / d < 0.5) return; if (d < bestD) { bestD = d; best = i; } });
  return best;
}
