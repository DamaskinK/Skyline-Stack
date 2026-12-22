// The slits between the hard surfaces of the streets, closed (S0029). Footways, sidewalks, carriageways, car parks and track beds come from different OSM ways, so between two
// of them there is often a strip or a wedge of bare ground a hand wide: lawn or earth where a real street is paved to the kerb. This reads the drawn layers as a fine map
// (js/core/road-even.ts), finds the ground the eye would call a slit and returns rings to pave it with. The rings reach a little UNDER their neighbours (they are laid below the
// footways and the asphalt, js/core/layers.ts), so the edges one sees are the smooth edges of the surfaces beside them. It costs a second or two per plot, so it runs
// offline: scripts/road-patches.mjs writes the rings of a plot into its extract, scripts/corridor-bake.mjs those of a city tile. Pure and deterministic, no Three.js.
import { CELL, S, blobs, dilate, opened, paint } from './road-even.js';
import type { Blob, StreetLayers, SurfaceMap } from './road-even.js';
import { BoxGrid, pointSeg, ringBox } from './geometry2d.js';
import type { Ring } from './geometry2d.js';

export type PatchKind = 'path' | 'road' | 'bed' | 'top';       // top: asphalt laid on the carriageways (a thread of pavement between two of them)
export interface Patch { k: PatchKind; p: Ring }
export const SLIT = 1;                 // m: ground narrower than this between two hard surfaces is closed
export const VERGE = 1.7;              // m: earth narrower than this between a pavement and the kerb is paved
export const ISLAND = 160;             // m2: an earth island in the carriageway smaller than this is paved whole
export const BED_ISLE = 60;            // m2: asphalt or ground enclosed by paved track beds smaller than this is bed too
export const THREAD = 0.4;             // m: pavement or ground narrower than this between two carriageways is asphalt (no room for a kerb on either side)
const UNDER = 0.3, BLOCK = 24, SPECK = 4;         // m: how far a patch reaches under its neighbours; the largest piece it is cut into; cells: a smaller slit is not worth a patch

export function surfacePatches(L: StreetLayers): Patch[] {
  const map = paint(L), { a, nx, nz } = map, N = a.length, ca = CELL * CELL, out: Patch[] = [];
  const set = (f: (v: number) => boolean): Uint8Array => { const o = new Uint8Array(N); for (let i = 0; i < N; i++) if (f(a[i])) o[i] = 1; return o; };
  const minus = (p: Uint8Array, q: Uint8Array): Uint8Array => { const o = new Uint8Array(N); for (let i = 0; i < N; i++) o[i] = p[i] && !q[i] ? 1 : 0; return o; };
  const kerbs = new BoxGrid<number[]>(4); for (const k of L.kerbs) kerbs.add(k, ringBox(k), 0.35);
  const byKerb = (c: number): boolean => { const x = L.box[0] + (c % nx + 0.5) * CELL, z = L.box[1] + (Math.floor(c / nx) + 0.5) * CELL; return kerbs.some(x, z, x, z, (k) => pointSeg(x, z, k[0], k[1], k[2], k[3]) < 0.35); };
  const share = (b: { next: Map<number, number> }, ...v: number[]): number => { let all = 0, s = 0; for (const [k, n] of b.next) { if (k < 0) continue; all += n; if (v.includes(k)) s += n; } return all ? s / all : 0; };
  const want: Record<PatchKind, Uint8Array> = { path: new Uint8Array(N), road: new Uint8Array(N), bed: new Uint8Array(N), top: new Uint8Array(N) };
  const taken = (c: number): boolean => !!(want.path[c] || want.road[c] || want.bed[c] || want.top[c]);
  const put = (b: { cells: number[] }, k: PatchKind): void => { if (b.cells.length >= (k === 'path' ? SPECK : 2)) for (const c of b.cells) if (!taken(c)) want[k][c] = 1; };
  // The parts of a set narrower than `w`. A strip that is about as wide as that would come out as a row of teeth: it is read again a little wider and then closed whole or not at all.
  const narrow = (from: Uint8Array, w: number): Blob[] => {
    const t1 = minus(from, opened(from, nx, nz, w / 2 / CELL)), t2 = minus(from, opened(from, nx, nz, w * 1.15 / 2 / CELL)), t0 = minus(from, opened(from, nx, nz, w * 0.75 / 2 / CELL)), keep = new Uint8Array(N);
    for (const b of blobs(t2, map)) {
      let inside = 0; for (const c of b.cells) if (t1[c]) inside++;
      if (!inside) continue;
      const at = new Set<number>(); let parts = 0;
      for (const s of b.cells) { if (!t1[s] || at.has(s)) continue; parts++; const st = [s]; at.add(s); while (st.length) { const c = st.pop() as number; for (const q of [c - 1, c + 1, c - nx, c + nx]) if (t1[q] && !at.has(q)) { at.add(q); st.push(q); } } }
      const whole = parts > 2 && inside > b.cells.length * 0.45;
      if (whole || parts <= 2) for (const c of b.cells) if (whole || t1[c]) keep[c] = 1;
      if (!whole && parts > 2) for (const c of b.cells) if (t0[c]) keep[c] = 1;
    }
    return blobs(keep, map);
  };
  const bare = set((v) => v === S.none || v === S.lawn), earth = set((v) => v === S.none);
  // a thread of pavement or ground between two carriageways
  for (const b of narrow(set((v) => v === S.path || v === S.none || v === S.lawn || v === S.square), THREAD)) if (share(b, S.road, S.lot) > 0.75 && b.cells.length * ca < 6) put(b, 'top');
  // threads narrower than a cell: the same map read with its cells half a step aside; ground that shows there inside the asphalt of the first reading
  for (const [ox, oz] of [[0.5, 0], [0, 0.5], [0.5, 0.5]]) {
    const m = paint({ ...L, box: [L.box[0] + ox * CELL, L.box[1] + oz * CELL, L.box[2] + ox * CELL, L.box[3] + oz * CELL] }).a;
    for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) { const c = j * nx + i; if (a[c] === S.road && m[c] !== S.road && [c - 2, c + 2, c - 2 * nx, c + 2 * nx].every((k) => a[k] === S.road) && !taken(c)) want.top[c] = 1; }
  }
  // slits
  for (const b of narrow(bare, SLIT)) {
    const open = share(b, S.none, S.lawn); if (open > 0.9) continue;
    if (share(b, S.solid) > 0.25 && share(b, S.lawn) + b.cells.filter((c) => a[c] === S.lawn).length / b.cells.length > 0.3) continue;       // a flower strip along a wall
    const paved = share(b, S.path, S.square), hard = share(b, S.road, S.lot, S.bed, S.bike);
    if (hard === 0 && paved === 0) continue;
    if (paved < 0.08 && share(b, S.bed) > 0.55) put(b, 'bed');
    else if (paved < 0.08 && share(b, S.solid) < 0.1 && b.cells.filter(byKerb).length < b.cells.length * 0.25) put(b, 'road');
    else put(b, 'path');
  }
  // a thread of car park between two pavements
  for (const b of narrow(set((v) => v === S.lot), SLIT)) if (share(b, S.path, S.square, S.none) > 0.75 && share(b, S.road) < 0.1) put(b, 'path');
  // earth between a pavement and the kerb, and earth islands in the carriageway
  for (const b of narrow(earth, VERGE)) if (share(b, S.path) > 0.12 && share(b, S.road, S.lot, S.bed, S.bike) > 0.12) put(b, 'path');
  for (const b of blobs(earth, map)) if (b.cells.length * ca < ISLAND && b.box[0] > L.box[0] + 1 && b.box[1] > L.box[1] + 1 && b.box[2] < L.box[2] - 1 && b.box[3] < L.box[3] - 1 && share(b, S.road, S.bed, S.lot) > 0.35 && share(b, S.solid, S.lawn) < 0.12) put(b, 'path');
  for (const b of blobs(set((v) => v !== S.bed && v !== S.solid && v !== S.bike), map)) if (b.cells.length * ca < BED_ISLE && share(b, S.bed) > 0.93) put(b, 'bed');
  // tiny bits of ground left over
  for (const b of blobs(bare, map)) if (b.cells.length * ca < 3 && share(b, S.solid) < 0.3) put(b, share(b, S.path, S.square) > 0.1 || b.cells.filter(byKerb).length > b.cells.length * 0.4 ? 'path' : 'road');
  for (const k of ['path', 'road', 'bed', 'top'] as const) {
    const w = want[k], wide = dilate(w, nx, nz, UNDER / CELL), near = dilate(w, nx, nz, 1);       // (a pavement lies on a car park, so there a patch stops at the edge)
    for (let i = 0; i < N; i++) if (wide[i] && !w[i] && (bare[i] || a[i] === S.water || (k === 'bed' && a[i] !== S.bed) || (k === 'top' && a[i] !== S.road) || (k !== 'bed' && a[i] === S.square) || (k === 'path' && a[i] === S.lot && !near[i]))) wide[i] = 0;       // under the neighbours only (a bed patch lies on the bed layer: it reaches over beds only; a top patch over carriageways)
    for (const r of traceRings(wide, map)) out.push({ k, p: r });
  }
  return out;
}

/** The outlines of a set of cells as simple rings without holes: the set is cut into blocks (and a block with a hole into halves) that overlap by a cell. */
export function traceRings(set: Uint8Array, map: SurfaceMap): Ring[] {
  const { nx, nz } = map, B = Math.round(BLOCK / CELL), out: Ring[] = [];
  const cut = (i0: number, j0: number, i1: number, j1: number, depth: number): void => {
    const on = (i: number, j: number): boolean => i >= i0 && i < i1 && j >= j0 && j < j1 && set[j * nx + i] === 1;
    let any = false; for (let j = j0; j < j1 && !any; j++) for (let i = i0; i < i1; i++) if (set[j * nx + i]) { any = true; break; }
    if (!any) return;
    const loops = contours(on, i0, j0, i1, j1), holes = loops.filter((l) => l.hole);
    if (holes.length && depth < 7) {
      const im = (i0 + i1) >> 1, jm = (j0 + j1) >> 1;
      if (i1 - i0 >= j1 - j0) { cut(i0, j0, Math.min(i1, im + 1), j1, depth + 1); cut(im, j0, i1, j1, depth + 1); } else { cut(i0, j0, i1, Math.min(j1, jm + 1), depth + 1); cut(i0, jm, i1, j1, depth + 1); }
      return;
    }
    for (const l of loops) if (!l.hole) {
      const p = smoothRing(l.p); if (p.length < 6) continue;
      out.push(p.map((v, k) => Math.round((map.box[k % 2] + v * CELL) * 10) / 10));
    }
  };
  for (let j = 0; j < nz; j += B) for (let i = 0; i < nx; i += B) cut(i, j, Math.min(nx, i + B + 1), Math.min(nz, j + B + 1), 0);
  return out;
}
interface Loop { p: Ring; hole: boolean }
function contours(on: (i: number, j: number) => boolean, i0: number, j0: number, i1: number, j1: number): Loop[] {
  // the cell edges between a set and an unset cell, walked with the set cells on the right (x east, z south): outer loops run clockwise on the map
  const next = new Map<number, number[]>(), W = i1 + 2, key = (i: number, j: number): number => (j + 1) * (W + 2) + i + 1;
  const add = (ai: number, aj: number, bi: number, bj: number): void => { const k = key(ai, aj), l = next.get(k); if (l) l.push(bi, bj); else next.set(k, [bi, bj]); };
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    if (!on(i, j)) continue;
    if (!on(i, j - 1)) add(i, j, i + 1, j);
    if (!on(i + 1, j)) add(i + 1, j, i + 1, j + 1);
    if (!on(i, j + 1)) add(i + 1, j + 1, i, j + 1);
    if (!on(i - 1, j)) add(i, j + 1, i, j);
  }
  const out: Loop[] = [];
  for (const [k0, l0] of next) {
    while (l0.length) {
      const sj = Math.floor(k0 / (W + 2)) - 1, si = k0 % (W + 2) - 1, p: Ring = [si, sj]; let i = l0.shift() as number, j = l0.shift() as number, di = i - si, dj = j - sj;
      while (i !== si || j !== sj) {
        p.push(i, j); const l = next.get(key(i, j)) as number[]; let q = 0;
        if (l.length > 2) for (let c = 0; c < l.length; c += 2) if ((l[c] - i) === -dj && (l[c + 1] - j) === di) q = c;       // where two cells touch at a corner only: turn toward the set cell, so the loops stay apart
        const [ti, tj] = l.splice(q, 2); di = ti - i; dj = tj - j; i = ti; j = tj;
      }
      let area = 0; for (let c = 0; c < p.length; c += 2) { const d = (c + 2) % p.length; area += p[c] * p[d + 1] - p[d] * p[c + 1]; }
      out.push({ p, hole: area < 0 });
    }
  }
  return out;
}
/** A stair-stepped loop as straight lines: the middle of every cell edge, thinned within a cell. */
function smoothRing(p: Ring): Ring {
  const m: Ring = []; for (let c = 0; c < p.length; c += 2) { const d = (c + 2) % p.length; m.push((p[c] + p[d]) / 2, (p[c + 1] + p[d + 1]) / 2); }
  const n = m.length / 2; if (n < 4) return m;
  const keep = new Uint8Array(n); let far = 0, best = -1; for (let i = 1; i < n; i++) { const d = Math.hypot(m[2 * i] - m[0], m[2 * i + 1] - m[1]); if (d > best) { best = d; far = i; } }
  keep[0] = keep[far] = 1; const st = [[0, far], [far, n]];
  while (st.length) {
    const [s, e] = st.pop() as number[], ax = m[2 * s], az = m[2 * s + 1], q = e % n, dx = m[2 * q] - ax, dz = m[2 * q + 1] - az, l2 = dx * dx + dz * dz || 1e-9; let b = 1.05, at = -1;
    for (let i = s + 1; i < e; i++) { const t = Math.max(0, Math.min(1, ((m[2 * i] - ax) * dx + (m[2 * i + 1] - az) * dz) / l2)), d = Math.hypot(m[2 * i] - ax - dx * t, m[2 * i + 1] - az - dz * t); if (d > b) { b = d; at = i; } }
    if (at >= 0) { keep[at] = 1; st.push([s, at], [at, e]); }
  }
  const o: Ring = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(m[2 * i], m[2 * i + 1]); return o;
}
