// Hlavna as in real life (S0006 40), plain data (no Three.js). The pedestrian main street of Kosice has, from the middle outwards:
// the landmarks (cathedral, singing fountain, theatre, lawns), the old tram tracks set in the paving (no tram runs on them, no stop),
// the bike lane, and the pedestrian area along the house fronts. OpenStreetMap holds the two bike lanes of Hlavna and the named foot streets;
// the pedestrian lanes are planned from them (`planHlavna`); S0007 09: the old tracks are the disused tram ways OSM has (`clipOldTracks`; `planHlavna` tracks are no longer drawn). Walkers never stand on a bike lane (`clipRoutes`, `onBikeLane`).
// Frame: metres, x east, z south. Deterministic: no random numbers.
import { lineOutside, offsetLine, pointLine, pointSeg } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import type { OsmRoad } from '../types.js';

/** From the centre line of a bike lane inwards to the centre line of the old track, and outwards to the centre line of the pedestrian lane (m). */
export const HLAVNA = {
  track: 4.0,          // lane centre -> track centre: 1 m half lane, 1.2 m paving, 1.6 m half bed (BED_W 3.2)
  walk: 3.6,           // lane centre -> the pedestrian lane (a walker keeps 0.5 m beside the line)
  minGap: 22,          // m between the two bike lanes: the tracks (4 m inboard of each) leave 11 m for the middle strip
  maxGap: 90,          // m: farther apart than this the two lanes do not belong to one street
  hlavna: 70,          // m: the middle of the two lanes lies this near a foot street named Hlavna
  parallel: 0.85,      // |cos| of the angle between the two lanes
  minRun: 14,          // shortest piece of old track / pedestrian lane (m)
};
const NAME = /^Hlavn[aáé]/i;     // Hlavna, Hlavne namestie

/** The walker keeps this far from the centre line of a bike lane beyond its half width: the 0.5 m side of the route, the body and a hand of margin (m). */
export const WALKER_CLEAR = 0.5 + 0.3 + 0.2;
export interface Lane { p: Line; w: number }

/** Is the point on a bike lane (within its half width plus `margin` of a lane centre line)? Returns the index of the lane or -1. */
export function onBikeLane(lanes: Lane[], x: number, z: number, margin = 0): number {
  for (let i = 0; i < lanes.length; i++) { const l = lanes[i]; if (pointLine(x, z, l.p) < l.w / 2 + margin) return i; }
  return -1;
}

/** The runs of a polyline whose samples (every 1.5 m) pass `ok`; runs shorter than `minLen` are dropped. */
export function runsWhere(p: Line, ok: (x: number, z: number) => boolean, minLen: number, step = 1.5): Line[] {
  const out: Line[] = []; let cur: Line = [];
  const len = (q: Line): number => { let l = 0; for (let i = 2; i < q.length; i += 2) l += Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]); return l; };
  const flush = (): void => { if (cur.length >= 4 && len(cur) >= minLen) out.push(cur); cur = []; };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), k = Math.max(1, Math.ceil(l / step));
    for (let s = 0; s <= k; s++) {
      const x = p[i] + (p[i + 2] - p[i]) * s / k, z = p[i + 1] + (p[i + 3] - p[i + 1]) * s / k;
      if (ok(x, z)) { if (!(cur.length >= 2 && Math.hypot(cur[cur.length - 2] - x, cur[cur.length - 1] - z) < 1e-6)) cur.push(x, z); } else flush();
    }
  }
  flush(); return out;
}

/** Walking routes without the stretches that lie on a bike lane (a walker turns round at the end of a piece instead of walking across a lane; where a lane is cut for a crossing
 *  there is no lane to clip, so a route runs across at the zebra). */
export function clipRoutes(routes: Line[], lanes: Lane[], minLen = 25): Line[] {
  const out: Line[] = [];
  for (const r of routes) for (const q of runsWhere(r, (x, z) => onBikeLane(lanes, x, z, WALKER_CLEAR) < 0, minLen)) {
    // a footway that runs beside a lane the whole way is the cycleway drawn twice (Hlavna): nobody walks along the paint
    let near = 0, n = 0; for (let i = 0; i < q.length; i += 2) { n++; if (onBikeLane(lanes, q[i], q[i + 1], ALONG) >= 0) near++; }
    if (near / n < 0.6) out.push(q);
  }
  return out;
}
const ALONG = 2.2;      // m beyond the half width of a lane: a footway this close along it is the lane itself
const nearest = (x: number, z: number, lines: Line[]): { d: number; tx: number; tz: number } => {
  let best = { d: Infinity, tx: 0, tz: 0 };
  for (const p of lines) for (let i = 0; i + 3 < p.length; i += 2) {
    const d = pointSeg(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]);
    if (d < best.d) { const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1; best = { d, tx: (p[i + 2] - p[i]) / l, tz: (p[i + 3] - p[i + 1]) / l }; }
  }
  return best;
};

/** A carriageway widened by its kerb, bike lane and sidewalk (4 m each side), as a ring with its box. */
const carRing = (r: OsmRoad): { r: Ring; box: Box4 } => { const l = offsetLine(r.p, r.w / 2 + 4), q = offsetLine(r.p, -(r.w / 2 + 4)), ring = l.slice(); for (let i = q.length - 2; i >= 0; i -= 2) ring.push(q[i], q[i + 1]); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < ring.length; i += 2) { x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]); z0 = Math.min(z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]); } return { r: ring, box: [x0, z0, x1, z1] as Box4 }; };
/** S0007 09: the disused tram ways of OSM, cut like the tracks of `planHlavna` at houses, landmarks, basins, carriageways and the construction site (pieces under HLAVNA.minRun dropped). */
export function clipOldTracks(lines: Line[], roads: OsmRoad[], obstacles: { r: Ring; box: Box4 }[], blocks: { r: Ring; box: Box4 }[] = []): Line[] {
  const cars = roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane').map(carRing);
  return lines.flatMap((p) => lineOutside(p, [...obstacles, ...cars, ...blocks], 1.6 + 0.4, HLAVNA.minRun));
}

export interface HlavnaPlan { tracks: Line[]; walks: Line[] }
/** The old tracks and the pedestrian lanes of Hlavna. A cycleway belongs to Hlavna where another cycleway runs parallel 22-90 m across and a foot street named Hlavna lies near the middle.
 *  Tracks and lanes are cut at houses, landmarks, basins, carriageways (`roads`, widened by their kerb, bike lane and sidewalk) and the construction site (`blocks`). Returns nothing where
 *  OpenStreetMap has no Hlavna (the other plots). */
export function planHlavna(roads: OsmRoad[], obstacles: { r: Ring; box: Box4 }[], blocks: { r: Ring; box: Box4 }[] = []): HlavnaPlan {
  const out: HlavnaPlan = { tracks: [], walks: [] };
  const named = roads.filter((r) => (r.k === 'walk' || r.k === 'path') && NAME.test(r.n || '') && r.p.length >= 4).map((r) => r.p);
  const cyc = roads.filter((r) => r.bike === 2 && (r.k === 'path' || r.k === 'walk') && r.p.length >= 6);
  if (!named.length || cyc.length < 2) return out;
  const cars = roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane');
  const carRings = cars.map(carRing);
  cyc.forEach((c, ci) => {
    const others = cyc.filter((_, k) => k !== ci).map((o) => o.p);
    // is this point of the lane one of Hlavna? Returns the side of the other lane (+1 / -1 as the sign of the cross product with the lane direction) or 0
    const side = (x: number, z: number): number => {
      const me = nearest(x, z, [c.p]), o = nearest(x, z, others);
      if (!(o.d >= HLAVNA.minGap && o.d <= HLAVNA.maxGap) || Math.abs(me.tx * o.tx + me.tz * o.tz) < HLAVNA.parallel) return 0;
      // the point of the other lane nearest to us, to know on which side it lies and where the middle is
      let bx = 0, bz = 0, bd = Infinity;
      for (const p of others) for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2)), px = p[i] + dx * t, pz = p[i + 1] + dz * t, d = Math.hypot(x - px, z - pz); if (d < bd) { bd = d; bx = px; bz = pz; } }
      if (named.every((n) => pointLine((x + bx) / 2, (z + bz) / 2, n) > HLAVNA.hlavna)) return 0;
      return Math.sign(me.tx * (bz - z) - me.tz * (bx - x)) || 0;
    };
    // a lane has one side that faces the other: the vote of its samples (the pieces where the lanes run together are cut off by `side` = 0)
    let vote = 0; for (let i = 0; i + 3 < c.p.length; i += 2) vote += side(c.p[i], c.p[i + 1]);
    if (!vote) return;
    const s = vote > 0 ? 1 : -1;      // offsetLine(p, +off) lies to the left of the direction of travel (x - dz, z + dx); `side` > 0 is the same side
    for (const run of runsWhere(c.p, (x, z) => side(x, z) === s, HLAVNA.minRun, 2)) {
      const inboard = offsetLine(run, s * HLAVNA.track), outboard = offsetLine(run, -s * HLAVNA.walk);
      for (const q of lineOutside(inboard, [...obstacles, ...carRings, ...blocks], 1.6 + 0.4, HLAVNA.minRun)) out.tracks.push(q);
      for (const q of lineOutside(outboard, [...obstacles, ...carRings, ...blocks], 1.0, HLAVNA.minRun)) out.walks.push(q);
    }
  });
  return out;
}
