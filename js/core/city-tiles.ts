/*
 * File:    js/core/city-tiles.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Tiles and chunks of the city corridor, triangle clipping.
 */
// The detailed city corridor (S0016): the story zone of a city cut into tiles and chunks, the chunks a camera path needs, and triangle clipping at tile and plot edges.
// Pure maths (no Three.js), shared by the bake (scripts/corridor-bake.mjs) and the renderer (js/city-tiles.ts). Frame: the city frame (metres, x east, z south, origin = the city's site).
import type { Box4 } from './geometry2d.js';

/** Flat triangle lists as the near-ring Builder holds them: 3 vertices per triangle; `col` may be empty. */
export interface Tris { pos: number[]; nor: number[]; uv: number[]; col: number[] }

/** The triangles of `t` cut to the part inside `box` (x0, z0, x1, z1), seen from above; every attribute is interpolated along a cut. */
export function clipTris(t: Tris, box: Box4): Tris {
  const out: Tris = { pos: [], nor: [], uv: [], col: [] }, hasCol = t.col.length > 0, n = t.pos.length / 9;
  // a vertex: x, y, z, nx, ny, nz, u, v, r, g, b
  const vert = (k: number): number[] => [t.pos[3 * k], t.pos[3 * k + 1], t.pos[3 * k + 2], t.nor[3 * k], t.nor[3 * k + 1], t.nor[3 * k + 2], t.uv[2 * k], t.uv[2 * k + 1], ...(hasCol ? [t.col[3 * k], t.col[3 * k + 1], t.col[3 * k + 2]] : [])];
  const lerp = (a: number[], b: number[], s: number): number[] => a.map((v, i) => v + (b[i] - v) * s);
  // one edge of the box: axis 0 (x) or 2 (z), the bound, and the side kept (+1: >= bound, -1: <= bound)
  const planes: [number, number, number][] = [[0, box[0], 1], [0, box[2], -1], [2, box[1], 1], [2, box[3], -1]];
  for (let k = 0; k < n; k++) {
    let poly = [vert(3 * k), vert(3 * k + 1), vert(3 * k + 2)];
    let tx0 = Infinity, tx1 = -Infinity, tz0 = Infinity, tz1 = -Infinity;
    for (const v of poly) { tx0 = Math.min(tx0, v[0]); tx1 = Math.max(tx1, v[0]); tz0 = Math.min(tz0, v[2]); tz1 = Math.max(tz1, v[2]); }
    if (tx1 <= box[0] || tx0 >= box[2] || tz1 <= box[1] || tz0 >= box[3]) continue;
    const inside = tx0 >= box[0] && tx1 <= box[2] && tz0 >= box[1] && tz1 <= box[3];
    if (!inside) for (const [ax, b, s] of planes) {
      const next: number[][] = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], c = poly[(i + 1) % poly.length], da = (a[ax] - b) * s, dc = (c[ax] - b) * s;
        if (da >= 0) next.push(a);
        if ((da >= 0) !== (dc >= 0)) next.push(lerp(a, c, da / (da - dc)));
      }
      poly = next; if (poly.length < 3) break;
    }
    for (let i = 1; i + 1 < poly.length; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) {
      out.pos.push(v[0], v[1], v[2]); out.nor.push(v[3], v[4], v[5]); out.uv.push(v[6], v[7]);
      if (hasCol) out.col.push(v[8], v[9], v[10]);
    }
  }
  return out;
}

/** The story zone of Kosice (Terasa, Business centre, Kulturpark, Juzna trieda, Cathedral square and the streets between them) and the tile grid over it. */
export const ZONE: Box4 = [-1980, -320, 680, 1180];
/** Tiles of `tile` metres from (x0, z0), nx by nz of them; a chunk (what is drawn as one set of meshes) is `per` x `per` tiles. */
export const GRID = { x0: -2000, z0: -375, tile: 250, nx: 11, nz: 7, per: 2 } as const;
const CX = Math.ceil(GRID.nx / GRID.per), CZ = Math.ceil(GRID.nz / GRID.per);

export const chunkCount = (): number => CX * CZ;
export const tileBox = (i: number, j: number): Box4 => [GRID.x0 + i * GRID.tile, GRID.z0 + j * GRID.tile, GRID.x0 + (i + 1) * GRID.tile, GRID.z0 + (j + 1) * GRID.tile];
/** The chunk of a point (row by row from the north-west), or -1 outside the grid. */
export function chunkAt(x: number, z: number): number {
  const i = Math.floor((x - GRID.x0) / GRID.tile), j = Math.floor((z - GRID.z0) / GRID.tile);
  if (i < 0 || j < 0 || i >= GRID.nx || j >= GRID.nz) return -1;
  return Math.floor(j / GRID.per) * CX + Math.floor(i / GRID.per);
}
/** The tiles [i, j] of chunk c. */
export function chunkTiles(c: number): [number, number][] {
  const ci = c % CX, cj = Math.floor(c / CX), out: [number, number][] = [];
  for (let j = cj * GRID.per; j < Math.min(GRID.nz, (cj + 1) * GRID.per); j++) for (let i = ci * GRID.per; i < Math.min(GRID.nx, (ci + 1) * GRID.per); i++) out.push([i, j]);
  return out;
}
export function chunkBox(c: number): Box4 {
  const t = chunkTiles(c), a = tileBox(t[0][0], t[0][1]), b = tileBox(t[t.length - 1][0], t[t.length - 1][1]);
  return [a[0], a[1], b[2], b[3]];
}
/** Distance (m) from a point to a box, 0 inside. */
export const boxDist = (b: Box4, x: number, z: number): number => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));

/** The chunks with any part within `R` metres of the path (city frame), in the order the path first comes near them. Long segments are walked in steps of 10 m. */
export function chunksNear(path: readonly { x: number; z: number }[], R: number): number[] {
  const n = chunkCount(), boxes = Array.from({ length: n }, (_, c) => chunkBox(c)), seen = new Set<number>(), out: number[] = [];
  const visit = (x: number, z: number): void => { for (let c = 0; c < n; c++) if (!seen.has(c) && boxDist(boxes[c], x, z) <= R) { seen.add(c); out.push(c); } };
  for (let k = 0; k < path.length; k++) {
    const p = path[k];
    if (k > 0) { const q = path[k - 1], l = Math.hypot(p.x - q.x, p.z - q.z), m = Math.floor(l / 10); for (let s = 1; s <= m; s++) visit(q.x + (p.x - q.x) * s / (m + 1), q.z + (p.z - q.z) * s / (m + 1)); }
    visit(p.x, p.z);
  }
  return out;
}

/**
 * The triangles of `t` cut along the lines of a square grid of cell `S` metres through (ox, oz), seen from above, so no piece spans two cells; every attribute is
 * interpolated along a cut. The corridor lays the relief on per vertex (js/city-tiles.ts), so flat layers sliced to the same grid follow it alike and never cross.
 */
export function gridSlice(t: Tris, S: number, ox: number, oz: number): Tris {
  const out: Tris = { pos: [], nor: [], uv: [], col: [] }, hasCol = t.col.length > 0, n = t.pos.length / 9, W = hasCol ? 11 : 8;
  const vert = (k: number): number[] => [t.pos[3 * k], t.pos[3 * k + 1], t.pos[3 * k + 2], t.nor[3 * k], t.nor[3 * k + 1], t.nor[3 * k + 2], t.uv[2 * k], t.uv[2 * k + 1], ...(hasCol ? [t.col[3 * k], t.col[3 * k + 1], t.col[3 * k + 2]] : [])];
  const emit = (a: number[]): void => { out.pos.push(a[0], a[1], a[2]); out.nor.push(a[3], a[4], a[5]); out.uv.push(a[6], a[7]); if (hasCol) out.col.push(a[8], a[9], a[10]); };
  // the convex polygon p split by the line axis = b into the part below and the part above
  const split = (p: number[][], ax: number, b: number): [number[][], number[][]] => {
    const lo: number[][] = [], hi: number[][] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], c = p[(i + 1) % p.length], da = a[ax] - b, dc = c[ax] - b;
      if (da <= 0) lo.push(a); if (da >= 0) hi.push(a);
      if ((da < 0 && dc > 0) || (da > 0 && dc < 0)) { const s = da / (da - dc), m: number[] = new Array(W); for (let k = 0; k < W; k++) m[k] = a[k] + (c[k] - a[k]) * s; lo.push(m); hi.push(m); }
    }
    return [lo, hi];
  };
  const fan = (p: number[][]): void => { if (p.length >= 3) for (let i = 1; i + 1 < p.length; i++) { emit(p[0]); emit(p[i]); emit(p[i + 1]); } };
  const cut = (p: number[][], ax: number, o: number, next: ((q: number[][]) => void) | null): void => {
    let lo = Infinity, hi = -Infinity; for (const v of p) { lo = Math.min(lo, v[ax]); hi = Math.max(hi, v[ax]); }
    let rest = p;
    for (let k = Math.floor((lo - o) / S) + 1; o + k * S < hi && rest.length >= 3; k++) {
      const [a, b] = split(rest, ax, o + k * S);
      if (a.length >= 3) { if (next) next(a); else fan(a); }
      rest = b;
    }
    if (rest.length >= 3) { if (next) next(rest); else fan(rest); }
  };
  for (let k = 0; k < n; k++) {
    const p = [vert(3 * k), vert(3 * k + 1), vert(3 * k + 2)];
    const i0 = Math.floor((Math.min(p[0][0], p[1][0], p[2][0]) - ox) / S), i1 = Math.ceil((Math.max(p[0][0], p[1][0], p[2][0]) - ox) / S);
    const j0 = Math.floor((Math.min(p[0][2], p[1][2], p[2][2]) - oz) / S), j1 = Math.ceil((Math.max(p[0][2], p[1][2], p[2][2]) - oz) / S);
    if (i1 - i0 <= 1 && j1 - j0 <= 1) { emit(p[0]); emit(p[1]); emit(p[2]); continue; }
    cut(p, 0, ox, (q) => cut(q, 2, oz, null));
  }
  return out;
}
