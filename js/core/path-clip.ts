// Paths on the carriageway (S0006 38). A footway of the extract or a sidewalk that crosses a street was drawn as a tan band on top of the asphalt (and across a paved track bed). This keeps the
// footways and sidewalks off every carriageway, junction fill and paved bed: the band ends at the edge of the asphalt (a crossing is a zebra where there is one, nothing otherwise).
// Pure and deterministic. Frame: metres, x east, z south.
import { BoxGrid, pointInRing, pointLine, pointSegSq, ringBox, roadLine } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import type { OsmRoad } from '../types.js';

export const PATH_STEP = 1;           // m: a path is tested every metre
export const PATH_MIN = 1.5;          // m: a piece shorter than this is dropped
/** m: how far beside the line of a walking route its walkers go at most when they keep right and step aside for others. The routes are planned clear of the asphalt by as much
 *  (js/core/placement.ts planWalkRoutes) and js/fx.ts holds the walkers to it: one number, so nobody steps off the kerb where a footway runs along a street (S0033 02). */
export const WALK_REACH = 0.8;
export const BED_PAVED_W = 3.2;       // m: width of a track bed (js/core/placement.ts BED_W)
export interface PathPiece { p: Line; w: number }

/** Is the point on asphalt: a carriageway (main road, street, parking aisle) deeper than `depth` m inside its edge, a junction fill, or a paved track bed / turnout apron. */
export function asphaltTester(roads: OsmRoad[], fills: Ring[], beds: { p: Line; paved: boolean }[], bedFills: Ring[] = []): (x: number, z: number, depth?: number) => boolean {
  const car = roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane').map((r) => ({ l: roadLine(r.p, r.w), h: r.w / 2 })).map((c) => ({ ...c, box: ringBox(c.l) }));
  const fb = fills.map((f) => ({ f, box: ringBox(f) })), pb = beds.filter((b) => b.paved).map((b) => ({ l: b.p, box: ringBox(b.p) }));
  const bfb = bedFills.map((f) => ({ f, box: ringBox(f) }));
  const slow = (x: number, z: number, depth: number): boolean => {
    for (const c of car) if (x > c.box[0] - c.h && x < c.box[2] + c.h && z > c.box[1] - c.h && z < c.box[3] + c.h && pointLine(x, z, c.l) < c.h - depth) return true;
    for (const f of fb) if (x > f.box[0] && x < f.box[2] && z > f.box[1] && z < f.box[3] && pointInRing(f.f, x, z)) return true;
    for (const f of bfb) if (x > f.box[0] && x < f.box[2] && z > f.box[1] && z < f.box[3] && pointInRing(f.f, x, z)) return true;
    const hb = BED_PAVED_W / 2 - depth; for (const b of pb) if (x > b.box[0] - hb && x < b.box[2] + hb && z > b.box[1] - hb && z < b.box[3] + hb && pointLine(x, z, b.l) < hb) return true;
    return false;
  };
  // S0015 05: the same answer from a grid of segments and rings. A point is within `lim` of a polyline exactly when it is within `lim` of one of
  // its segments (sqrt is monotonic), so each carriageway and paved bed is filed segment by segment, padded by the widest reach (depth >= -0.5; the crossing walkways ask with -0.1).
  type Seg = { x0: number; z0: number; x1: number; z1: number; h: number; box: Box4; bed: boolean };
  const NEG = 0.5, segs = new BoxGrid<Seg>(8), rings = new BoxGrid<{ f: Ring; box: Box4 }>(8);
  for (const c of car) for (let i = 0; i + 3 < c.l.length; i += 2) segs.add({ x0: c.l[i], z0: c.l[i + 1], x1: c.l[i + 2], z1: c.l[i + 3], h: c.h, box: c.box, bed: false }, ringBox(c.l.slice(i, i + 4)), c.h + NEG);
  for (const b of pb) for (let i = 0; i + 3 < b.l.length; i += 2) segs.add({ x0: b.l[i], z0: b.l[i + 1], x1: b.l[i + 2], z1: b.l[i + 3], h: BED_PAVED_W / 2, box: b.box, bed: true }, ringBox(b.l.slice(i, i + 4)), BED_PAVED_W / 2 + NEG);
  for (const f of [...fb, ...bfb]) rings.add(f, f.box);
  return (x, z, depth = 0.1) => {
    if (!(depth >= -NEG)) return slow(x, z, depth);
    const s = segs.at(x, z);
    if (s) for (let k = 0; k < s.length; k++) {
      const g = segs.item(s[k]), lim = g.h - depth, h = g.bed ? lim : g.h;    // the original box tests: a carriageway's box grows by its half width, a bed's by hb
      if (x > g.box[0] - h && x < g.box[2] + h && z > g.box[1] - h && z < g.box[3] + h && Math.sqrt(pointSegSq(x, z, g.x0, g.z0, g.x1, g.z1)) < lim) return true;
    }
    const r = rings.at(x, z);
    if (r) for (let k = 0; k < r.length; k++) { const f = rings.item(r[k]); if (x > f.box[0] && x < f.box[2] && z > f.box[1] && z < f.box[3] && pointInRing(f.f, x, z)) return true; }
    return false;
  };
}

/** The pieces of a path that lie off the asphalt. The line is cut where its centre, or a point `w / 2` to either side of it, is more than 0.3 m inside the asphalt. */
export function clipPath(p: Line, w: number, on: (x: number, z: number, depth?: number) => boolean): Line[] {
  const out: Line[] = []; let run: number[] = [];
  const bad = (x: number, z: number, tx: number, tz: number): boolean => on(x, z, 0.1) || on(x - tz * w / 2, z + tx * w / 2, 0.3) || on(x + tz * w / 2, z - tx * w / 2, 0.3);
  const flush = (): void => { if (run.length >= 4) { let l = 0; for (let i = 2; i < run.length; i += 2) l += Math.hypot(run[i] - run[i - 2], run[i + 1] - run[i - 1]); if (l >= PATH_MIN) out.push(run); } run = []; };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, l = Math.hypot(dx, dz), k = Math.max(1, Math.ceil(l / PATH_STEP)), tx = l > 1e-6 ? dx / l : 1, tz = l > 1e-6 ? dz / l : 0;
    for (let s = 0; s <= k; s++) {
      const x = x0 + dx * s / k, z = z0 + dz * s / k;
      if (bad(x, z, tx, tz)) flush(); else if (!run.length || Math.hypot(x - run[run.length - 2], z - run[run.length - 1]) > 0.05) run.push(x, z);
    }
  }
  flush();
  return out;
}
