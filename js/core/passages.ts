// Side passages of the old town (S0006 45), plain data (no Three.js). OpenStreetMap draws a footway straight through a house where there is a passage
// (an archway or a gap that the building outline covers). The footprint is cut along that footway: the house splits in two, the passage between them is
// a real alley with a wall on each side, the footway runs through it and walkers use it. Deterministic: no random numbers.
// Frame: metres, x east, z south.
import { BoxGrid, boxHit, pointInRing, ringArea, ringBox } from './geometry2d.js';
import type { Box4, Ring } from './geometry2d.js';
import type { OsmBuilding, OsmExtract, OsmRoad } from '../types.js';

export const PASSAGE = {
  minLen: 2.5,         // m: shortest run of a footway inside a house that is a passage (a corner clipped by the outline is not)
  maxLen: 18,          // m: longer runs are courtyards and halls drawn as one building
  maxArea: 3500,       // m2: larger buildings are blocks and malls
  minPiece: 8,         // m2: the smallest piece of a house that stays standing
  bend: 0.7,           // m: how far a footway inside the house may leave its chord
  minWall: 1.2,        // m: the new wall on each side is at least this long
  clearHalf: 0.35,     // m: clear width on each side of the footway edge (the alley is the footway plus this on both sides)
  minHalf: 1.25,       // m: narrowest half width
  limit: 40,           // passages per extract
};

export interface Passage { x0: number; z0: number; x1: number; z1: number; hw: number }   // the chord of the footway through the house and the half width of the alley

/** The part of a ring on one side of the line `n . p = off` (`ge`: the side where n . p >= off), Sutherland-Hodgman. */
function clipSide(r: Ring, nx: number, nz: number, off: number, ge: boolean): Ring {
  const out: number[] = [], n = r.length / 2, d = (i: number): number => (nx * r[2 * i] + nz * r[2 * i + 1] - off) * (ge ? 1 : -1);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, di = d(i), dj = d(j);
    if (di >= 0) out.push(r[2 * i], r[2 * i + 1]);
    if ((di > 0 && dj < 0) || (di < 0 && dj > 0)) { const t = di / (di - dj); out.push(r[2 * i] + (r[2 * j] - r[2 * i]) * t, r[2 * i + 1] + (r[2 * j + 1] - r[2 * i + 1]) * t); }
  }
  return out;
}
/** The number of edges of a ring that lie on the line `n . p = off` and are at least `min` long. */
function edgesOn(r: Ring, nx: number, nz: number, off: number, min: number): number {
  let k = 0; const n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = nx * r[2 * i] + nz * r[2 * i + 1] - off, b = nx * r[2 * j] + nz * r[2 * j + 1] - off;
    if (Math.abs(a) < 1e-6 && Math.abs(b) < 1e-6 && Math.hypot(r[2 * j] - r[2 * i], r[2 * j + 1] - r[2 * i + 1]) >= min) k++;
  }
  return k;
}
/** Removes vertices that repeat or lie on a straight line (Sutherland-Hodgman leaves them where the cut met a corner). */
function tidy(r: Ring): Ring {
  let p = r.slice();
  for (let pass = 0; pass < 3; pass++) {
    const q: number[] = [], n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n, x = p[2 * i], z = p[2 * i + 1];
      if (Math.hypot(x - p[2 * a], z - p[2 * a + 1]) < 0.02) continue;
      const cr = (x - p[2 * a]) * (p[2 * b + 1] - p[2 * a + 1]) - (z - p[2 * a + 1]) * (p[2 * b] - p[2 * a]), l = Math.hypot(p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]) || 1;
      if (Math.abs(cr) / l < 0.01) continue;
      q.push(x, z);
    }
    if (q.length === p.length) break; p = q;
  }
  return p;
}

interface Run { i0: number; i1: number; len: number }
/** The footway pieces inside the ring: runs of samples (every 0.5 m) that lie in it. Returns the points of the footway sampled and the runs. */
function sample(p: number[], step = 0.5): number[] {
  const out: number[] = [];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), k = Math.max(1, Math.ceil(l / step));
    for (let s = i === 0 ? 0 : 1; s <= k; s++) out.push(p[i] + (p[i + 2] - p[i]) * s / k, p[i + 1] + (p[i + 3] - p[i + 1]) * s / k);
  }
  return out;
}

/** Cuts a passage through every house that a footway of the extract runs through (see the file head). Returns the new extract (the cut houses are replaced by their pieces)
 *  and the passages, for the ground shading. Houses the cut would leave in one piece (the footway only grazes them) or ragged are left as they are. */
export function carvePassages(osm: OsmExtract): { osm: OsmExtract; passages: Passage[] } {
  const ways = osm.roads.filter((r: OsmRoad) => (r.k === 'walk' || r.k === 'path') && !r.bike && r.w <= 6 && r.p.length >= 4);
  if (!ways.length || !osm.buildings.length) return { osm, passages: [] };
  const blds: { b: OsmBuilding; box: Box4; area: number }[] = osm.buildings.map((b) => ({ b, box: ringBox(b.p), area: Math.abs(ringArea(b.p)) }));
  const passages: Passage[] = [];
  const inAny = (x: number, z: number, but: number): boolean => blds.some((o, k) => k !== but && o.box[0] < x && x < o.box[2] && o.box[1] < z && z < o.box[3] && pointInRing(o.b.p, x, z));
  for (const way of ways) {
    if (passages.length >= PASSAGE.limit) break;
    const pts = sample(way.p), wb = ringBox(way.p), n = pts.length / 2;
    for (let bi = 0; bi < blds.length && passages.length < PASSAGE.limit; bi++) {
      const o = blds[bi];
      if (o.b.p.length < 8 || o.area > PASSAGE.maxArea || o.area < 25 || (o.b as { k?: string }).k === 'church' || !boxHit(wb, o.box)) continue;
      const inside = (i: number): boolean => pointInRing(o.b.p, pts[2 * i], pts[2 * i + 1]);
      let run: Run | null = null;
      for (let i = 0; i < n; i++) {
        if (!inside(i)) { if (run) break; continue; }
        if (!run) run = { i0: i, i1: i, len: 0 }; run.i1 = i;
      }
      if (!run || run.i0 === 0 || run.i1 >= n - 1 || inside(run.i1 + 1)) continue;      // the footway has to come in from outside and leave again
      const a = [pts[2 * run.i0], pts[2 * run.i0 + 1]], c = [pts[2 * run.i1], pts[2 * run.i1 + 1]], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < PASSAGE.minLen || len > PASSAGE.maxLen) continue;
      const ux = (c[0] - a[0]) / len, uz = (c[1] - a[1]) / len, nx = -uz, nz = ux, off = nx * a[0] + nz * a[1];
      let bend = 0; for (let i = run.i0; i <= run.i1; i++) bend = Math.max(bend, Math.abs(nx * pts[2 * i] + nz * pts[2 * i + 1] - off));
      if (bend > PASSAGE.bend) continue;
      const before = [pts[2 * (run.i0 - 1)], pts[2 * (run.i0 - 1) + 1]], after = [pts[2 * (run.i1 + 1)], pts[2 * (run.i1 + 1) + 1]];
      if (inAny(before[0], before[1], bi) || inAny(after[0], after[1], bi)) continue;      // it ends in another house: not a passage
      const hw = Math.max(PASSAGE.minHalf, way.w / 2 + PASSAGE.clearHalf);
      const left = tidy(clipSide(o.b.p, nx, nz, off + hw, true)), right = tidy(clipSide(o.b.p, nx, nz, off - hw, false));
      const okL = left.length >= 6 && Math.abs(ringArea(left)) >= PASSAGE.minPiece && edgesOn(left, nx, nz, off + hw, PASSAGE.minWall) === 1;
      const okR = right.length >= 6 && Math.abs(ringArea(right)) >= PASSAGE.minPiece && edgesOn(right, nx, nz, off - hw, PASSAGE.minWall) === 1;
      if (!okL || !okR) continue;      // a footway that only grazes a house (one piece left) is not a passage: the footway stays cut at the wall
      const removed = o.area - Math.abs(ringArea(left)) - Math.abs(ringArea(right)), want = len * 2 * hw;
      if (!(removed > 0.45 * want && removed < 1.8 * want)) continue;      // the strip took something else than the footway's way through (a notch, a second wing)
      blds[bi] = { b: { ...o.b, p: left }, box: ringBox(left), area: Math.abs(ringArea(left)) };
      blds.push({ b: { ...o.b, p: right }, box: ringBox(right), area: Math.abs(ringArea(right)) });
      // the chord reaches out to the footway just beyond the walls so the shading covers the whole alley
      passages.push({ x0: a[0] - ux * 0.3, z0: a[1] - uz * 0.3, x1: c[0] + ux * 0.3, z1: c[1] + uz * 0.3, hw });
    }
  }
  if (!passages.length) return { osm, passages };
  return { osm: { ...osm, buildings: blds.map((o) => o.b) }, passages };
}

// ── alleys: a stretch of a street or footway with a house wall within a few metres on both sides ──
export const ALLEY = {
  probe: 3.6,          // m: a wall this near on each side makes the way an alley
  minLen: 6,           // m
  maxW: 6,             // m: widest street that can be an alley
  archMaxSpan: 5.6,    // m: widest gap that gets an arch
  archMinLen: 9,       // m: shortest alley that gets an arch
};
export interface Alley {
  p: number[]; w: number; walk: boolean; way?: number[];        // the way through the stretch (every metre), its mean clear width (wall to wall) and, for footways, the whole footway
  floor: number[];                                              // wall to wall at every sample: x, z of the left wall point, x, z of the right one (the ground between the walls)
  arch: { x: number; z: number; ux: number; uz: number; span: number } | null;      // the middle of the gap, the direction along the alley, the wall to wall width
}

/** Distance from (x, z) along the unit direction (dx, dz) to the first edge of a ring, `max` when none within it. */
function rayRing(r: Ring, x: number, z: number, dx: number, dz: number, max: number): number {
  let best = max; const n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = r[2 * j] - r[2 * i], ez = r[2 * j + 1] - r[2 * i + 1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((r[2 * i] - x) * ez - (r[2 * i + 1] - z) * ex) / den, s = ((r[2 * i] - x) * dz - (r[2 * i + 1] - z) * dx) / den;
    if (t >= 0 && t < best && s >= 0 && s <= 1) best = t;
  }
  return best;
}
/** The alleys of a plot: stretches (6 m and longer, found by sampling every metre) of footways, lanes and narrow streets with a house wall within `probe` on both sides.
 *  The clear width is measured wall to wall; a long, narrow one gets an arch at the end that is nearer to the tower. */
export function planAlleys(roads: OsmRoad[], houses: { r: Ring; box: Box4 }[]): Alley[] {
  const out: Alley[] = [];
  type Smp = { x: number; z: number; w: number; lx: number; lz: number; rx: number; rz: number; cx: number; cz: number };
  // S0015 05: the houses filed by box in 16 m cells; each query runs the old test on the houses of the cells it touches (a minimum and a yes/no do not depend on the order)
  const grid = new BoxGrid<{ r: Ring; box: Box4 }>(16); for (const o of houses) grid.add(o, o.box);
  const near = (x: number, z: number, m: number): { r: Ring; box: Box4 }[] => { const out: { r: Ring; box: Box4 }[] = []; grid.some(x - m, z - m, x + m, z + m, (o) => { if (o.box[0] - m < x && x < o.box[2] + m && o.box[1] - m < z && z < o.box[3] + m) out.push(o); return false; }); return out; };
  const inside = (x: number, z: number): boolean => { const c = grid.at(x, z); if (c) for (const n of c) { const o = grid.item(n); if (o.box[0] < x && x < o.box[2] && o.box[1] < z && z < o.box[3] && pointInRing(o.r, x, z)) return true; } return false; };
  for (const r of roads) {
    if (r.k === 'main' || r.k === 'rail' || r.bike || r.w > ALLEY.maxW || r.p.length < 4) continue;
    const walk = r.k === 'walk' || r.k === 'path', s = sample(r.p, 1), n = s.length / 2;
    let run: Smp[] = [];
    const flush = (): void => {
      if (run.length >= ALLEY.minLen) {
        const p: number[] = [], floor: number[] = []; let wsum = 0;
        for (const q of run) { p.push(q.x, q.z); floor.push(q.lx, q.lz, q.rx, q.rz); wsum += q.w; }
        const l = run.length - 1, ux = run[l].x - run[0].x, uz = run[l].z - run[0].z, ul = Math.hypot(ux, uz) || 1;
        const a: Alley = { p, w: wsum / run.length, walk, way: walk ? r.p : undefined, floor, arch: null };
        if (run.length >= ALLEY.archMinLen) {
          const atStart = Math.hypot(run[0].x, run[0].z) <= Math.hypot(run[l].x, run[l].z), k = atStart ? 2 : l - 2, q = run[k];
          if (q.w <= ALLEY.archMaxSpan) a.arch = { x: q.cx, z: q.cz, ux: (atStart ? 1 : -1) * ux / ul, uz: (atStart ? 1 : -1) * uz / ul, span: q.w };
        }
        out.push(a);
      }
      run = [];
    };
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), x = s[2 * i], z = s[2 * i + 1], l = Math.hypot(s[2 * b] - s[2 * a], s[2 * b + 1] - s[2 * a + 1]) || 1, nx = -(s[2 * b + 1] - s[2 * a + 1]) / l, nz = (s[2 * b] - s[2 * a]) / l;
      if (inside(x, z)) { flush(); continue; }
      const hs = near(x, z, ALLEY.probe + 1);
      const dl = hs.length ? Math.min(...hs.map((o) => rayRing(o.r, x, z, nx, nz, ALLEY.probe))) : ALLEY.probe, dr = hs.length ? Math.min(...hs.map((o) => rayRing(o.r, x, z, -nx, -nz, ALLEY.probe))) : ALLEY.probe;
      if (dl < ALLEY.probe && dr < ALLEY.probe) run.push({ x, z, w: dl + dr, lx: x + nx * dl, lz: z + nz * dl, rx: x - nx * dr, rz: z - nz * dr, cx: x + nx * (dl - dr) / 2, cz: z + nz * (dl - dr) / 2 });
      else flush();
    }
    flush();
  }
  return out;
}
