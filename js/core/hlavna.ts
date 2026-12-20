// Hlavna as in real life (S0006 40), plain data (no Three.js). The pedestrian main street of Kosice has, from the middle outwards:
// the landmarks (cathedral, singing fountain, theatre, lawns), the old tram tracks set in the paving (no tram runs on them, no stop),
// the bike lane, and the pedestrian area along the house fronts. OpenStreetMap holds the two bike lanes of Hlavna and the named foot streets;
// the pedestrian lanes are planned from them (`planHlavna`); S0007 09: the old tracks are the disused tram ways OSM has (`clipOldTracks`; `planHlavna` tracks are no longer drawn). Walkers never stand on a bike lane (`clipRoutes`, `onBikeLane`).
// Frame: metres, x east, z south. Deterministic: no random numbers.
import { lineOutside, offsetLine, pointInRing, pointLine, pointLineWithin, pointSeg, ringBox, ringLine } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import type { OsmExtract, OsmRoad } from '../types.js';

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

const laneBoxes = new WeakMap<Line, Box4>();
const laneBoxOf = (p: Line): Box4 => { let b = laneBoxes.get(p); if (!b) { b = ringBox(p); laneBoxes.set(p, b); } return b; };

/** Spatial-grid lookup equivalent to `onBikeLane(lanes, x, z, margin)` for margins up to `maxMargin` (preserves exact lowest matching index). */
export function makeLaneTester(lanes: Lane[], maxMargin: number): (x: number, z: number, margin?: number) => number {
  if (!lanes.length) return () => -1;
  const cell = 16, grid = new Map<number, { i: number; p: Line; hw: number; box: Box4 }[]>();
  for (let i = 0; i < lanes.length; i++) {
    const l = lanes[i], hw = l.w / 2, box = ringBox(l.p), pad = hw + maxMargin;
    const item = { i, p: l.p, hw, box };
    const i0 = Math.floor((box[0] - pad) / cell), i1 = Math.floor((box[2] + pad) / cell);
    const j0 = Math.floor((box[1] - pad) / cell), j1 = Math.floor((box[3] + pad) / cell);
    for (let cx = i0; cx <= i1; cx++) for (let cz = j0; cz <= j1; cz++) {
      const k = (cx + 32768) * 65536 + (cz + 32768);
      let a = grid.get(k); if (!a) { a = []; grid.set(k, a); }
      a.push(item);
    }
  }
  return (x: number, z: number, margin = 0): number => {
    const list = grid.get((Math.floor(x / cell) + 32768) * 65536 + (Math.floor(z / cell) + 32768));
    if (!list) return -1;
    for (let k = 0; k < list.length; k++) {
      const l = list[k];
      if (pointLineWithin(x, z, l.p, l.hw + margin, l.box)) return l.i;
    }
    return -1;
  };
}

/** Is the point on a bike lane (within its half width plus `margin` of a lane centre line)? Returns the index of the lane or -1. */
export function onBikeLane(lanes: Lane[], x: number, z: number, margin = 0): number {
  for (let i = 0; i < lanes.length; i++) {
    const l = lanes[i];
    if (pointLineWithin(x, z, l.p, l.w / 2 + margin, laneBoxOf(l.p))) return i;
  }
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
      if (ok(x, z)) {
        const cl = cur.length;
        if (!(cl >= 2 && (cur[cl - 2] - x) * (cur[cl - 2] - x) + (cur[cl - 1] - z) * (cur[cl - 1] - z) < 1e-12)) cur.push(x, z);
      } else flush();
    }
  }
  flush(); return out;
}

/** Walking routes without the stretches that lie on a bike lane (a walker turns round at the end of a piece instead of walking across a lane; where a lane is cut for a crossing
 *  there is no lane to clip, so a route runs across at the zebra). */
export function clipRoutes(routes: Line[], lanes: Lane[], minLen = 25): Line[] {
  const out: Line[] = [], testLane = makeLaneTester(lanes, ALONG);
  for (const r of routes) for (const q of runsWhere(r, (x, z) => testLane(x, z, WALKER_CLEAR) < 0, minLen)) {
    // a footway that runs beside a lane the whole way is the cycleway drawn twice (Hlavna): nobody walks along the paint
    let near = 0, n = 0; for (let i = 0; i < q.length; i += 2) { n++; if (testLane(q[i], q[i + 1], ALONG) >= 0) near++; }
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

const PINCH_OLD_CLR = 2.25;   // m: old track centre clearance outside a landmark hull (> clipOldTracks margin 2.0 m)
const PINCH_BIKE_PAD = 0.35;  // m: bike lane edge clearance outside a landmark or building hull (> clipNetwork margin 0.15 m)
const PINCH_PAIR_D = 6.0;     // m: a cycleway running beside an old track within this distance deflects with it
const PINCH_RAMP = 26;        // m: smooth raised-cosine taper length on each side of a pinched stretch

const ringCenter = (r: Ring): [number, number] => {
  let x = 0, z = 0; const n = r.length / 2 || 1;
  for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; }
  return [x / n, z / n];
};
const distObs = (x: number, z: number, o: { r: Ring; box: Box4 }, reach: number): number => {
  if (x < o.box[0] - reach || x > o.box[2] + reach || z < o.box[1] - reach || z > o.box[3] + reach) return Infinity;
  if (pointInRing(o.r, x, z)) return -ringLine([x, z, x + 1e-4, z], o.r, o.box, reach);
  return ringLine([x, z, x + 1e-4, z], o.r, o.box, reach);
};
const subdivideLine = (p: Line, step = 2.5): Line => {
  const out: Line = [];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3], l = Math.hypot(x1 - x0, z1 - z0);
    const k = Math.max(1, Math.ceil(l / step));
    for (let s = 0; s < k; s++) out.push(x0 + (x1 - x0) * s / k, z0 + (z1 - z0) * s / k);
  }
  if (p.length >= 2) out.push(p[p.length - 2], p[p.length - 1]);
  return out;
};

/** Smoothly deflects any disused tram track (`oldRails`) and its paired OSM cycleway (`bike === 2`) around a landmark hull that pinches them
 *  (e.g. a hand-built landmark model whose corner extends past the OSM footprint), preserving their parallel spacing while keeping clear of
 *  opposite buildings. Pure and deterministic; returns `osm` unchanged when no landmark pinches an `oldRail` / paired cycleway. */
export function clearLandmarkPinch(osm: OsmExtract, buildings: { r: Ring; box: Box4 }[], landmarks: { r: Ring; box: Box4 }[]): OsmExtract {
  if (!landmarks.length || !(osm.oldRails?.length)) return osm;
  const oldRails = osm.oldRails.map((r) => ({ ...r, p: r.p.slice() }));
  const roads = osm.roads.map((r) => (r.bike === 2 && (r.k === 'path' || r.k === 'walk') ? { ...r, p: r.p.slice() } : r));
  let changed = false;

  for (const lm of landmarks) {
    const [lx, lz] = ringCenter(lm.r);
    for (let oi = 0; oi < oldRails.length; oi++) {
      const rp = subdivideLine(oldRails[oi].p, 2.0);
      const hits: { x: number; z: number; tx: number; tz: number; d: number }[] = [];
      for (let i = 0; i + 1 < rp.length; i += 2) {
        const x = rp[i], z = rp[i + 1];
        const d = distObs(x, z, lm, PINCH_OLD_CLR + 2);
        if (d >= PINCH_OLD_CLR) continue;
        const ia = Math.max(0, i - 2), ib = Math.min(rp.length - 2, i + 2);
        const dx = rp[ib] - rp[ia], dz = rp[ib + 1] - rp[ia + 1], l = Math.hypot(dx, dz) || 1;
        hits.push({ x, z, tx: dx / l, tz: dz / l, d });
      }
      // Also catch paired cycleway points that graze the landmark even if the track itself just clears
      const pairIdx: number[] = [];
      roads.forEach((rd, ri) => {
        if (!(rd.bike === 2 && (rd.k === 'path' || rd.k === 'walk')) || rd.p.length < 4) return;
        for (let i = 0; i + 1 < rd.p.length; i += 2) {
          if (pointLine(rd.p[i], rd.p[i + 1], oldRails[oi].p) < PINCH_PAIR_D && distObs(rd.p[i], rd.p[i + 1], lm, rd.w / 2 + PINCH_BIKE_PAD + 2) < rd.w / 2 + PINCH_BIKE_PAD) {
            pairIdx.push(ri); break;
          }
        }
      });
      if (!hits.length && !pairIdx.length) continue;

      // Average pinch axis and outward normal pointing away from the landmark centre
      let ax = 0, az = 0, cx = 0, cz = 0;
      if (hits.length) {
        for (const h of hits) { ax += h.tx; az += h.tz; cx += h.x; cz += h.z; }
        cx /= hits.length; cz /= hits.length;
      } else {
        const rd = roads[pairIdx[0]];
        const sub = subdivideLine(rd.p, 2.0);
        let n = 0;
        for (let i = 0; i + 1 < sub.length; i += 2) {
          if (distObs(sub[i], sub[i + 1], lm, rd.w / 2 + PINCH_BIKE_PAD + 2) < rd.w / 2 + PINCH_BIKE_PAD) {
            const ia = Math.max(0, i - 2), ib = Math.min(sub.length - 2, i + 2);
            const dx = sub[ib] - sub[ia], dz = sub[ib + 1] - sub[ia + 1], l = Math.hypot(dx, dz) || 1;
            ax += dx / l; az += dz / l; cx += sub[i]; cz += sub[i + 1]; n++;
          }
        }
        if (!n) continue;
        cx /= n; cz /= n;
      }
      const al = Math.hypot(ax, az) || 1, tx = ax / al, tz = az / al;
      let nx = -tz, nz = tx;
      if ((cx - lx) * nx + (cz - lz) * nz < 0) { nx = -nx; nz = -nz; }

      // Collect all cycleway indices running alongside this old rail in the pinch zone
      const paired = new Set<number>(pairIdx);
      roads.forEach((rd, ri) => {
        if (!(rd.bike === 2 && (rd.k === 'path' || rd.k === 'walk')) || rd.p.length < 4) return;
        for (let i = 0; i + 1 < rd.p.length; i += 2) {
          const u = (rd.p[i] - cx) * tx + (rd.p[i + 1] - cz) * tz;
          if (Math.abs(u) < 20 && pointLine(rd.p[i], rd.p[i + 1], oldRails[oi].p) < PINCH_PAIR_D) { paired.add(ri); break; }
        }
      });

      // Find the longitudinal span [u0, u1] and minimum uniform shift along n that clears the landmark for both rail & paired cycleways
      const evalPts: { x: number; z: number; u: number; reqClr: number }[] = [];
      for (let i = 0; i + 1 < rp.length; i += 2) {
        const u = (rp[i] - cx) * tx + (rp[i + 1] - cz) * tz;
        if (Math.abs(u) <= 30) evalPts.push({ x: rp[i], z: rp[i + 1], u, reqClr: PINCH_OLD_CLR });
      }
      for (const ri of paired) {
        const rd = roads[ri], sub = subdivideLine(rd.p, 2.0);
        for (let i = 0; i + 1 < sub.length; i += 2) {
          const u = (sub[i] - cx) * tx + (sub[i + 1] - cz) * tz;
          if (Math.abs(u) <= 30 && pointLine(sub[i], sub[i + 1], oldRails[oi].p) < PINCH_PAIR_D) {
            evalPts.push({ x: sub[i], z: sub[i + 1], u, reqClr: rd.w / 2 + PINCH_BIKE_PAD });
          }
        }
      }
      let u0 = Infinity, u1 = -Infinity, peakShift = 0;
      for (const pt of evalPts) {
        if (distObs(pt.x, pt.z, lm, pt.reqClr + 1) >= pt.reqClr) continue;
        u0 = Math.min(u0, pt.u); u1 = Math.max(u1, pt.u);
        for (let s = 0.25; s <= 12; s += 0.25) {
          if (distObs(pt.x + nx * s, pt.z + nz * s, lm, pt.reqClr + 1) >= pt.reqClr) { peakShift = Math.max(peakShift, s); break; }
        }
      }
      if (!isFinite(u0) || peakShift <= 0) continue;

      const bell = (u: number): number => {
        if (u >= u0 && u <= u1) return peakShift;
        const d = u < u0 ? u0 - u : u - u1;
        if (d >= PINCH_RAMP) return 0;
        return peakShift * 0.5 * (1 + Math.cos(Math.PI * d / PINCH_RAMP));
      };
      const shiftLine = (raw: Line, reqClr: number): Line | null => {
        const sub = subdivideLine(raw, 2.5);
        const out: Line = [];
        for (let i = 0; i + 1 < sub.length; i += 2) {
          const x = sub[i], z = sub[i + 1], u = (x - cx) * tx + (z - cz) * tz, v = (x - cx) * nx + (z - cz) * nz;
          const sh = Math.abs(v) < 12 ? bell(u) : 0;
          const qx = x + nx * sh, qz = z + nz * sh;
          if (sh > 0 && buildings.some((b) => distObs(qx, qz, b, reqClr) < reqClr)) return null;
          out.push(qx, qz);
        }
        return out;
      };
      // Check rail and all paired cycleways stay clear of buildings and the landmark before committing
      const nextRail = shiftLine(oldRails[oi].p, PINCH_OLD_CLR);
      if (!nextRail) continue;
      let railOk = true;
      for (let i = 0; i + 1 < nextRail.length; i += 2) if (distObs(nextRail[i], nextRail[i + 1], lm, PINCH_OLD_CLR) < PINCH_OLD_CLR - 0.05) { railOk = false; break; }
      if (!railOk) continue;

      const nextRoads: [number, Line][] = [];
      let allOk = true;
      for (const ri of paired) {
        const rd = roads[ri], nr = shiftLine(rd.p, rd.w / 2 + PINCH_BIKE_PAD);
        if (!nr) { allOk = false; break; }
        for (let i = 0; i + 1 < nr.length; i += 2) {
          const u = (nr[i] - cx) * tx + (nr[i + 1] - cz) * tz;
          if (Math.abs(u) <= 30 && pointLine(nr[i], nr[i + 1], nextRail) < PINCH_PAIR_D && distObs(nr[i], nr[i + 1], lm, rd.w / 2 + PINCH_BIKE_PAD) < rd.w / 2 + PINCH_BIKE_PAD - 0.05) { allOk = false; break; }
        }
        if (!allOk) break;
        nextRoads.push([ri, nr]);
      }
      if (!allOk) continue;

      oldRails[oi].p = nextRail;
      for (const [ri, nr] of nextRoads) roads[ri].p = nr;
      changed = true;
    }
  }
  return changed ? { ...osm, roads, oldRails } : osm;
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
