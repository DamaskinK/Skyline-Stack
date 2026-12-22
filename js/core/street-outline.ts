// The outline of the drawn asphalt (S0029), as plain data. The carriageways are ribbons and rings that lie over each other; what the eye sees is the edge of all of
// them together. `outline` walks every edge of every shape, cuts it where another shape begins or ends, and keeps the pieces with nothing beyond them. The kerbs
// follow these pieces, so a kerb lies on the edge of the asphalt, turns every corner with it and stops exactly where a driveway, a car park or a track bed begins.
// Pure and deterministic. Frame: metres, x east, z south.
import { BoxGrid, offsetLine, offsetMitre, pointInRing, ringArea, ringBox } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';

/** One drawn shape: a ribbon (its quads, as `ribbon` of js/near-ring.ts draws them) or a ring. `tag` is the caller's name for it, `kerb` whether its edge can have one. */
export interface Shape { tag: string; parts: Ring[]; edges: number[][] }      // parts: convex quads or one ring; edges: [x0, z0, x1, z1], the outside on the right of the direction
export interface OutlinePiece { x0: number; z0: number; x1: number; z1: number; tag: string; shape: number }

/** The two sides of a ribbon, vertex by vertex (as `ribbon` in js/near-ring.ts pairs them). */
export function ribbonSides(p: Line, w: number): [Line, Line] {
  let L = offsetLine(p, w / 2), R = offsetLine(p, -w / 2);
  if (L.length !== R.length) { L = offsetMitre(p, w / 2); R = offsetMitre(p, -w / 2); }
  return [L, R];
}
/** The pieces of a ribbon as it is drawn. Where a bend is tighter than the ribbon is wide its two sides no longer pair up (the inner one folds): there every segment is
 *  laid as its own rectangle and the outside of the bend closed with a wedge, so a ribbon never has a hole (S0029: footways stopped at such a bend). */
export function ribbonQuads(p: Line, w: number): Ring[] {
  if (p.length < 4) return [];
  const [L, R] = ribbonSides(p, w), out: Ring[] = [], n = Math.min(L.length, R.length) / 2;
  let whole = L.length === R.length && L.length === p.length;
  for (let i = 0; i < n && whole; i++) if (Math.hypot(L[2 * i] - R[2 * i], L[2 * i + 1] - R[2 * i + 1]) > 1.6 * w) whole = false;
  for (let i = 0; i + 1 < n && whole; i++) {       // a side that runs against its segment
    const dx = p[2 * i + 2] - p[2 * i], dz = p[2 * i + 3] - p[2 * i + 1];
    if ((L[2 * i + 2] - L[2 * i]) * dx + (L[2 * i + 3] - L[2 * i + 1]) * dz < 0 || (R[2 * i + 2] - R[2 * i]) * dx + (R[2 * i + 3] - R[2 * i + 1]) * dz < 0) whole = false;
  }
  if (whole) {
    for (let i = 0; i + 3 < p.length; i += 2) if (Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) > 1e-3) out.push([L[i], L[i + 1], L[i + 2], L[i + 3], R[i + 2], R[i + 3], R[i], R[i + 1]]);
    return out;
  }
  const h = w / 2; let px = 0, pz = 0, has = false;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz); if (l < 1e-3) continue;
    const nx = -dz / l * h, nz = dx / l * h, x = p[i], z = p[i + 1];
    out.push([x + nx, z + nz, p[i + 2] + nx, p[i + 3] + nz, p[i + 2] - nx, p[i + 3] - nz, x - nx, z - nz]);
    if (has) {       // the wedge on the outside of the bend, its tip at most half a width beyond the corner
      const s = px * dx + pz * dz > 0 ? -1 : 1, mx = px + nx, mz = pz + nz, ml = Math.hypot(mx, mz) || 1, k = Math.min(1.25 * h, h * h / (ml / 2)) / ml * s;
      if (Math.hypot(px - nx, pz - nz) > 0.01) out.push([x, z, x + px * s, z + pz * s, x + mx * k, z + mz * k, x + nx * s, z + nz * s]);
    }
    px = nx; pz = nz; has = true;
  }
  return out;
}
/** Turns an edge so that the shape it belongs to (known by a point inside) lies on its left. */
const oriented = (x0: number, z0: number, x1: number, z1: number, ix: number, iz: number): number[] => ((x1 - x0) * (iz - z0) - (z1 - z0) * (ix - x0) <= 0 ? [x0, z0, x1, z1] : [x1, z1, x0, z0]);

export function ribbonShape(tag: string, p: Line, w: number): Shape {
  const parts = ribbonQuads(p, w), edges: number[][] = [];
  for (const q of parts) {       // (an edge two pieces share has the other piece beyond it: the outline drops it)
    if (Math.abs(ringArea(q)) < 1e-5) continue;
    const cx = (q[0] + q[2] + q[4] + q[6]) / 4, cz = (q[1] + q[3] + q[5] + q[7]) / 4;
    for (let k = 0; k < 8; k += 2) { const j = (k + 2) % 8; edges.push(oriented(q[k], q[k + 1], q[j], q[j + 1], cx, cz)); }
  }
  return { tag, parts, edges };
}
export function ringShape(tag: string, r: Ring): Shape {
  const edges: number[][] = [], n = r.length / 2, ccw = ringArea(r) > 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, e = [r[2 * i], r[2 * i + 1], r[2 * j], r[2 * j + 1]]; edges.push(ccw ? [e[2], e[3], e[0], e[1]] : e); }
  return { tag, parts: [r], edges };
}

const PROBE = [0.02, 0.1, 0.2];          // m: how far beyond an edge the outside is probed: a slit narrower than the last is no outside
export const CHAIN_TOL = 0.25;           // m: outline pieces whose ends lie this close run on into each other (across the mouth of such a slit)
export const MIN_BIT = 0.03;      // m: outline pieces shorter than this between two cuts are left to their neighbours

/** Is the point inside a part of one of the shapes (`skip`: shape numbers to leave out)? */
export function insideTester(shapes: Shape[]): (x: number, z: number, skip?: (shape: number) => boolean) => boolean {
  const g = new BoxGrid<{ r: Ring; b: Box4; s: number }>(8);
  shapes.forEach((sh, s) => { for (const r of sh.parts) { const b = ringBox(r); g.add({ r, b, s }, b); } });
  return (x, z, skip) => {
    const l = g.at(x, z); if (!l) return false;
    for (let k = 0; k < l.length; k++) { const q = g.item(l[k]); if (x >= q.b[0] && x <= q.b[2] && z >= q.b[1] && z <= q.b[3] && !(skip && skip(q.s)) && pointInRing(q.r, x, z)) return true; }
    return false;
  };
}

/** The pieces of the edges of all shapes that have no other shape beyond them (their union's outline). Edges of `ghosts` cut and hide too, but give no pieces. */
export function outline(shapes: Shape[], ghosts: Shape[] = []): OutlinePiece[] {
  const all = [...shapes, ...ghosts], inside = insideTester(all);
  const g = new BoxGrid<number[]>(8);
  all.forEach((sh) => { for (const e of sh.edges) g.add(e, [Math.min(e[0], e[2]), Math.min(e[1], e[3]), Math.max(e[0], e[2]), Math.max(e[1], e[3])], 0.05); });
  const out: OutlinePiece[] = [], seen = new Set<string>();
  shapes.forEach((sh, s) => {
    for (const [x0, z0, x1, z1] of sh.edges) {
      const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 1e-4) continue;
      const ts = [0, 1];
      g.some(Math.min(x0, x1) - 0.05, Math.min(z0, z1) - 0.05, Math.max(x0, x1) + 0.05, Math.max(z0, z1) + 0.05, (e) => {
        const ex = e[2] - e[0], ez = e[3] - e[1], det = dx * ez - dz * ex;
        if (Math.abs(det) > 1e-9 * l) {
          const t = ((e[0] - x0) * ez - (e[1] - z0) * ex) / det, u = ((e[0] - x0) * dz - (e[1] - z0) * dx) / det;
          if (t > 0 && t < 1 && u > -1e-6 && u < 1 + 1e-6) ts.push(t);
        }
        // edges that lie on one line: cut at the other's ends
        for (const k of [0, 2]) { const t = ((e[k] - x0) * dx + (e[k + 1] - z0) * dz) / (l * l); if (t > 0 && t < 1 && Math.abs((e[k] - x0) * dz - (e[k + 1] - z0) * dx) / l < 0.02) ts.push(t); }
        return false;
      });
      ts.sort((a, b) => a - b);
      const nx = -dz / l, nz = dx / l;       // the outside: right of the direction (x east, z south)
      let a = -1, last = 0;
      const flush = (b: number): void => {
        if (a < 0) return;
        const p: OutlinePiece = { x0: x0 + dx * a, z0: z0 + dz * a, x1: x0 + dx * b, z1: z0 + dz * b, tag: sh.tag, shape: s }; a = -1;
        if (Math.hypot(p.x1 - p.x0, p.z1 - p.z0) < 1e-3) return;
        const key = `${Math.round(p.x0 * 50)},${Math.round(p.z0 * 50)},${Math.round(p.x1 * 50)},${Math.round(p.z1 * 50)}`; if (seen.has(key)) return;       // the same edge of two shapes
        seen.add(key); out.push(p);
      };
      const isOpen = (t: number): boolean => { for (const e of PROBE) if (inside(x0 + dx * t + nx * e, z0 + dz * t + nz * e)) return false; return true; };
      for (let k = 1; k < ts.length; k++) {
        if ((ts[k] - last) * l < MIN_BIT && k + 1 < ts.length) continue;
        // read about every metre: beside an edge that comes nearer slowly the slit between the two closes somewhere inside the piece
        const n = Math.max(1, Math.round((ts[k] - last) * l)), step = (ts[k] - last) / n; let prev = last;
        for (let i = 0; i < n; i++) {
          const m = last + (i + 0.5) * step, open = isOpen(m);
          if (i && open !== (a >= 0)) { let u = m - step, v = m; for (let c = 0; c < 6; c++) { const w = (u + v) / 2; if (isOpen(w) === open) v = w; else u = w; } prev = v; }
          if (open) { if (a < 0) a = prev; } else flush(prev);
        }
        last = ts[k];
      }
      flush(1);
    }
  });
  meet(out);
  return out;
}
/** Two pieces that cross just before their ends (the inner side of a flat bend) are cut where they cross, so the outline never steps back on itself. */
function meet(pieces: OutlinePiece[]): void {
  for (const idx of chainIndex(pieces)) for (let k = 0; k + 1 < idx.length; k++) {
    const p = pieces[idx[k]], q = pieces[idx[k + 1]], px = p.x1 - p.x0, pz = p.z1 - p.z0, qx = q.x1 - q.x0, qz = q.z1 - q.z0, lx = q.x0 - p.x1, lz = q.z0 - p.z1;
    if (lx * px + lz * pz > -0.004 * Math.hypot(px, pz) && lx * qx + lz * qz > -0.004 * Math.hypot(qx, qz)) continue;
    let x = (p.x1 + q.x0) / 2, z = (p.z1 + q.z0) / 2; const det = px * qz - pz * qx;
    if (Math.abs(det) > 0.01 * Math.hypot(px, pz) * Math.hypot(qx, qz)) { const t = ((q.x0 - p.x0) * qz - (q.z0 - p.z0) * qx) / det, X = p.x0 + px * t, Z = p.z0 + pz * t; if (Math.hypot(X - x, Z - z) < CHAIN_TOL) { x = X; z = Z; } }
    if ((x - p.x0) * px + (z - p.z0) * pz <= 0 || (q.x1 - x) * qx + (q.z1 - z) * qz <= 0) continue;       // (one of them is shorter than the overlap)
    p.x1 = q.x0 = x; p.z1 = q.z0 = z;
  }
}

/** Outline pieces joined end to end (ends within `tol`), as polylines that keep the asphalt on their left; closed ones repeat their first point. */
export function chainPieces(pieces: { x0: number; z0: number; x1: number; z1: number }[], tol = CHAIN_TOL): Line[] {
  return chainIndex(pieces, tol).map((l) => { const p: Line = [pieces[l[0]].x0, pieces[l[0]].z0]; for (const k of l) p.push(pieces[k].x1, pieces[k].z1); return p; });
}
/** The same as lists of piece numbers. */
export function chainIndex(pieces: { x0: number; z0: number; x1: number; z1: number }[], tol = CHAIN_TOL): number[][] {
  const starts = new BoxGrid<number>(1), used = new Uint8Array(pieces.length), hasPrev = new Uint8Array(pieces.length);
  pieces.forEach((p, i) => starts.add(i, [p.x0, p.z0, p.x0, p.z0], tol));
  const next = pieces.map((p, i) => {
    let best = -1, d = tol; const l = starts.at(p.x1, p.z1);
    if (l) for (let k = 0; k < l.length; k++) { const j = starts.item(l[k]), e = Math.hypot(pieces[j].x0 - p.x1, pieces[j].z0 - p.z1); if (j !== i && !hasPrev[j] && e < d) { d = e; best = j; } }
    if (best >= 0) hasPrev[best] = 1;
    return best;
  });
  const out: number[][] = [];
  const walk = (i: number): void => {
    const p: number[] = [];
    for (let k = i; k >= 0 && !used[k]; k = next[k]) { used[k] = 1; p.push(k); }
    out.push(p);
  };
  pieces.forEach((_, i) => { if (!hasPrev[i]) walk(i); });
  pieces.forEach((_, i) => { if (!used[i]) walk(i); });
  return out;
}

export interface Corner { a: number; b: number; turn: number; i0: number; i1: number }       // a, b: arc lengths of the corner's first and last vertex, turn: degrees, to the right (round the ground) positive
/** The corners of a polyline: places where it turns by more than `min` degrees to one side within `reach` m. A radius of a metre or more is no corner. `cum`: arc length of every vertex. */
export const CORNER_REACH = 0.5;
export function cornersOf(p: Line, cum: number[], min: number, closed = false, reach = CORNER_REACH): Corner[] {
  const n = cum.length, L = cum[n - 1], turn = new Array<number>(n).fill(0);
  const dir = (i: number): [number, number] | null => { const dx = p[2 * i + 2] - p[2 * i], dz = p[2 * i + 3] - p[2 * i + 1]; return Math.hypot(dx, dz) > 1e-6 ? [dx, dz] : null; };
  let last = closed ? dir(n - 2) : null;
  for (let i = 0; i + 1 < n; i++) { const d = dir(i); if (!d) continue; if (last) turn[i] = Math.atan2(last[0] * d[1] - last[1] * d[0], last[0] * d[0] + last[1] * d[1]) * 180 / Math.PI; last = d; }
  const out: Corner[] = [];
  for (const sg of [1, -1]) for (let i = 0; i < n - 1; i++) {
    if (turn[i] * sg < 4) continue;
    let sum = 0, j = i, end = i; while (j < n - 1 && cum[j] - cum[i] <= reach) { sum += turn[j]; if (turn[j] * sg >= 4) end = j; j++; }
    if (sum * sg <= min) continue;
    // a tighter start inside the window gives the same corner without the slack before it
    let i0 = i, best = sum; for (let k = i + 1, q = sum - turn[i]; k <= end; k++) { if (q * sg > min && q * sg >= best * sg - 6) { best = q; i0 = k; } q -= turn[k]; }
    out.push({ a: cum[i0], b: cum[end], turn: best, i0, i1: end }); i = end;
  }
  void L; return out.sort((x, y) => x.a - y.a);
}
/** Is a piece of the outline at (x, z), facing (ox, oz), the end of a service way (`ends`: end point, direction out of the way, width)? */
export function wayEnds(ends: { x: number; z: number; tx: number; tz: number; w: number }[]): (x: number, z: number, ox: number, oz: number) => boolean {
  const grid = new BoxGrid<(typeof ends)[number]>(8); for (const e of ends) grid.add(e, [e.x, e.z, e.x, e.z], e.w / 2 + 1.4);
  return (x, z, ox, oz) => grid.some(x, z, x, z, (e) => { const along = (x - e.x) * e.tx + (z - e.z) * e.tz; return ox * e.tx + oz * e.tz > 0.7 && along > -0.6 && along < 1.4 && Math.abs(-(x - e.x) * e.tz + (z - e.z) * e.tx) < e.w / 2 + 0.3; });       // (a rounded end reaches up to 1.2 m past the last point of its shortened way)
}
