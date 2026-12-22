/*
 * File:    js/core/placement.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Which buildings and objects stand where in the near ring, and the audit of it.
 */
// Where things may stand in an OpenStreetMap near ring, as plain data (no Three.js), and the audit that proves it.
// One `Site` holds every ground obstacle by its real size (buildings, carriageways by their width, bike lanes, tram beds, footways,
// basins with their rim, river, the player's plaza pad, finished district towers). Every placement rule of the near ring, the street
// life, the vegetation and the trams asks the site, so no rule can forget a kind of obstacle. `auditPlan` re-checks the finished plan
// from scratch (all objects against all obstacles and each other) and returns findings per category: Vitest runs it on every plot
// extract, the browser check runs it on the objects of the built scene.
// Frame: metres, x east, z south, origin = the plot's site = the tower. Deterministic: no random numbers, only position hashes.
import { cutPolyline, joinWays, makeRoute, spreadTracks, pointAt, snapStops } from './tram-route.js';
import type { Route } from './tram-route.js';
import {
  BoxGrid, boxHit, boxRing, circleRing, lineLength, lineOutside, offsetLine, overlapArea, roadLine, pointInRing, pointLine, pointSeg, ringArea, ringBox,
  ringLine, ringRing, ringRingBelow,
} from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import { planCrossings, planMarkings } from './street-detail.js';
import { buildRoadPlan, dashPieces, ZEBRA_DEPTH } from './road-plan.js';
import type { RoadPlan } from './road-plan.js';
import { planParking } from './parking.js';
import { EXTRACT_CUT, joinPavements, SITE_CUT, ZEBRA_REACH } from './walk-ends.js';
import type { Ground } from './walk-ends.js';
import { insideTester, ribbonShape, ringShape } from './street-outline.js';
import { asphaltTester, clipPath, WALK_REACH } from './path-clip.js';
import { junctionFills, medianFills } from './junction-fill.js';
import type { Detail, GivenCrossings } from './street-detail.js';
import { streetSurface } from './street-surface.js';
import type { StreetSurface } from './street-surface.js';
import type { OsmBuilding, OsmExtract, OsmPoly, OsmRoad, Site as MapSite } from '../types.js';
import { fitSiteOutline, PAD_MARGIN } from './site-outline.js';
import { clearLandmarkPinch, clipOldTracks, clipRoutes, HLAVNA, onBikeLane, planHlavna, runsWhere } from './hlavna.js';
import { liesIn, walled } from './courts.js';
import type { SiteGround } from './landmark-sites.js';
import { crossPoint, onZebra, pathLength, planCrossWalks } from './crossings.js';
import type { Crossing } from './crossings.js';
import { carvePassages, planAlleys } from './passages.js';
import { benchCircles, benchRings, detourRoute, seatSpots } from './square.js';
import type { SquareSpec } from './square.js';
import type { Alley } from './passages.js';
import { FEW_SHOPS, frontageWays, isCentre, planShopfronts } from './shopfronts.js';
import type { Shopfront } from './shopfronts.js';

export const PLAZA_HALF = 14;            // paved square around the tower
export const PAD_HALF = PLAZA_HALF + 2;  // the default pad: a square nothing of the street network enters (the foundation stands on bare plaza); `planPad` fits it to the free ground (S0006 21)
export const CLEAR = 24;                 // no buildings closer than this to the origin
export const CUT_STUB = 12;              // m: a service way the construction site or a tower cuts is dropped where less than this of it is left (S0008 06)
export const BASIN_MAX = 1500;           // m2: water polygons smaller than this are fountains / pools (basin with a rim), larger ones are river
export const RIM_W = 0.9;                // stone rim of a basin, centred on the water edge
export const BED_W = 3.2;                // tram track bed
export const TOWER_R = 5;                // a finished district tower of another plot: foundation, step and canopy stand inside this circle (the step is 6.8 m square)
export const TOWER_MARGIN = 3;           // houses, trees and furniture keep this far from that circle; roads and footways keep their half width plus 0.5 m
export const hash = (x: number, z: number): number => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
export const insideRing = pointInRing;
export const polyArea = ringArea;

// ── what stands where, with the sizes the renderers really draw ──
export interface Obs { r: Ring; box: Box4 }
export interface Strip { p: Line; w: number; box: Box4; id: number; walk?: boolean }   // walk: a sidewalk planned along a street (S0004 18): trees, hedges and beds keep off it, lamps, benches and bins stand on it
export interface Circle { x: number; z: number; r: number }
const strip = (p: Line, w: number, id: number): Strip => { const b = ringBox(p); return { p, w, id, box: [b[0] - w / 2, b[1] - w / 2, b[2] + w / 2, b[3] + w / 2] }; };
const obs = (r: Ring): Obs => ({ r, box: ringBox(r) });

export interface Site {
  half: number;
  buildings: (Obs & { i: number; n?: string })[];      // i = index in osm.buildings
  carriage: Strip[];                                   // main / street / lane, drawn as ribbons of their width
  foot: Strip[];                                       // walk / path (cycleways included: they are footways with `bike`)
  basins: Obs[];                                       // water under BASIN_MAX: rim 0.9 m centred on the edge
  river: Obs[];                                        // bigger water
  bikes: Strip[];                                      // bike lanes planned on the streets (filled by planBikes)
  tram: Strip[];                                       // track beds (filled by planTram)
  towers: Circle[];                                    // finished towers of other plots inside this extract
  landmarks: Obs[];                                    // footprints of the hand-built landmark models (js/core/landmark-sites.ts): fountain rim, column base, cathedral ...
  pad?: Box4;                                          // the hole in the street network round the construction site (x0, z0, x1, z1; `planPad`); the square PAD_HALF when absent
  woods?: Obs[];                                       // inside the model park, trees are planned here all the same (Kulturpark, S0006 44)
  paved?: Obs[];                                       // paved squares drawn under the roads (Kulturpark, S0006 44): no lawn grows on them
  courts?: Obs[];                                      // S0040: the paved ground of the landmarks (js/core/courts.ts), under the lawns and instead of the footways that cross it
  islands?: Ring[]; yards?: Ring[]; open?: Ring[];                     // S0040: the planting islands of a landmark's car park (lawn, cut out of its asphalt); its yards (asphalt without bays); the landmark hulls that are only such ground
  modelParks?: Obs[];                                  // parks whose trees, benches and props are part of a model (Kulturpark, S0006 10): MODEL_OWNED kinds are not placed inside
}

// The street network without the pad square around the tower (S0002 10: no road, footway, rail or bike lane under the foundation);
// rails are also cut where the extract ends, so a line never floats over the middle ring. Small water touching the pad is dropped.
/** A street that ends in a stub shorter than 3 m that turns more than 30 degrees (a surveying hook at the end of an OpenStreetMap way) loses the stub: it would draw a kerb that doubles back. */
export function trimHooks(p: Line): Line {
  let q = p;
  const turn = (a: number, b: number, c: number): { l: number; deg: number } => {
    const ax = q[2 * b] - q[2 * a], az = q[2 * b + 1] - q[2 * a + 1], bx = q[2 * c] - q[2 * b], bz = q[2 * c + 1] - q[2 * b + 1], la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    return { l: lb, deg: Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)))) * 180 / Math.PI };
  };
  for (let guard = 0; guard < 3 && q.length >= 6; guard++) {
    const n = q.length / 2, e = turn(n - 3, n - 2, n - 1);
    if (e.l < 3 && e.deg > 30) q = q.slice(0, q.length - 2); else break;
  }
  // a jog: a segment under 2.5 m between two sharp bends (a Z in the middle of a way) is collapsed to its middle, so no kerb or ribbon folds over it
  for (let i = 1; i + 2 < q.length / 2; i++) {
    const a = turn(i - 1, i, i + 1), b = turn(i, i + 1, i + 2);
    if (a.l < 2.5 && a.deg > 60 && b.deg > 60) { q = [...q.slice(0, 2 * i), (q[2 * i] + q[2 * i + 2]) / 2, (q[2 * i + 1] + q[2 * i + 3]) / 2, ...q.slice(2 * i + 4)]; i = Math.max(0, i - 2); }
  }
  for (let guard = 0; guard < 3 && q.length >= 6; guard++) {
    const b = turn(2, 1, 0);          // from the third vertex back over the second to the first: the first stub
    if (b.l < 3 && b.deg > 30) q = q.slice(2); else break;
  }
  return q;
}

/** The paved slab under the tower: the square PLAZA_HALF, trimmed to the pad. */
export const slabBox = (pad?: Box4): Box4 => { const P = padBox(pad); return [Math.max(-PLAZA_HALF, P[0]), Math.max(-PLAZA_HALF, P[1]), Math.min(PLAZA_HALF, P[2]), Math.min(PLAZA_HALF, P[3])]; };
export const slabRing = (pad?: Box4): Ring => { const b = slabBox(pad); return boxRing((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2, 0); };
export const padBox = (pad?: Box4): Box4 => pad ?? [-PAD_HALF, -PAD_HALF, PAD_HALF, PAD_HALF];

/** Pairs of car roads that continue into each other: they are the only two ends at a node, bend by less than `CONTINUE_DEG` and do not carry different names;
 *  at a bigger node (a fork, a junction) the roads keep their own widths (the branches of a fork run side by side, a side street must not take the width of the street it joins). */
export const CONTINUE_DEG = 40;
export function continuations(roads: OsmRoad[]): [number, number][] {
  const car = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street', ends = new Map<string, { i: number; dx: number; dz: number }[]>(), key = (x: number, z: number): string => `${Math.round(x * 5)},${Math.round(z * 5)}`;
  roads.forEach((r, i) => {
    if (!car(r) || r.p.length < 4) return;
    const n = r.p.length, add = (x: number, z: number, ax: number, az: number): void => { const l = Math.hypot(ax - x, az - z) || 1, k = key(x, z), o = ends.get(k) || []; o.push({ i, dx: (ax - x) / l, dz: (az - z) / l }); ends.set(k, o); };
    add(r.p[0], r.p[1], r.p[2], r.p[3]); add(r.p[n - 2], r.p[n - 1], r.p[n - 4], r.p[n - 3]);
  });
  const out: [number, number][] = [], cosMin = Math.cos((180 - CONTINUE_DEG) * Math.PI / 180);
  for (const o of ends.values()) {         // at a bigger node every end goes on with its straightest partner only (the two branches of a fork run side by side and keep their own widths)
    const cand: { a: number; b: number; dot: number }[] = [];
    for (let a = 0; a < o.length; a++) for (let b = a + 1; b < o.length; b++) {
      const A = o[a], B = o[b]; if (A.i === B.i) continue;
      const ra = roads[A.i], rb = roads[B.i];
      if (o.length !== 2 || (ra.n && rb.n && ra.n !== rb.n)) continue;
      const dot = A.dx * B.dx + A.dz * B.dz; if (dot < cosMin) cand.push({ a, b, dot });
    }
    const used = new Set<number>();
    for (const c of cand.sort((p, q) => p.dot - q.dot)) if (!used.has(c.a) && !used.has(c.b)) { used.add(c.a); used.add(c.b); out.push([o[c.a].i, o[c.b].i]); }
  }
  return out;
}
/** Platform sizes tried from wide to compact when fitting beside a tram track (inner edge >= 1.65 m from track center, clear of rails, car body, and BED_W/2 = 1.60 m). */
export const PLATFORM_SPECS: readonly { off: number; w: number; shelterW: number }[] = [
  { off: 2.75, w: 2.2, shelterW: 1.3 },
  { off: 2.55, w: 1.8, shelterW: 1.0 },
  { off: 2.35, w: 1.4, shelterW: 0.7 },
  { off: 2.25, w: 1.2, shelterW: 0.6 },
];

/** Curved footprint polygon of a tram platform along `r` at distance `s`, side `side`, offset `off`, width `w`, half-length `halfL`. Shared by placement & audit. */
export function platformRing(r: Route, s: number, side: 1 | -1, off = 2.75, w = 2.2, halfL = 7): Ring {
  const hw = w / 2, pts: number[] = [], n = 8;
  for (let i = 0; i <= n; i++) {
    const q = pointAt(r, s - halfL + (2 * halfL * i) / n);
    pts.push(q[0] - q[3] * side * (off - hw), q[1] + q[2] * side * (off - hw));
  }
  for (let i = n; i >= 0; i--) {
    const q = pointAt(r, s - halfL + (2 * halfL * i) / n);
    pts.push(q[0] - q[3] * side * (off + hw), q[1] + q[2] * side * (off + hw));
  }
  return pts;
}

/** Carriageways that continue into each other keep ONE width over the whole run: OpenStreetMap counts lanes per way, so the width jumps at the node and the drawn edge and kerb get
 *  a square step there (S0006 38). The widest lane count wins. */
export function evenWidths(osm: OsmExtract): OsmExtract {
  const car = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street', parent = osm.roads.map((_, i) => i), find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (const [a, b] of continuations(osm.roads)) parent[find(a)] = find(b);
  const width = new Map<number, number>();
  osm.roads.forEach((r, i) => { if (car(r)) { const g = find(i); width.set(g, Math.max(width.get(g) ?? 0, r.w)); } });
  let changed = false;
  const roads = osm.roads.map((r, i) => { const w = car(r) ? width.get(find(i)) as number : r.w; if (w === r.w) return r; changed = true; return { ...r, w, p: r.p.slice() }; });
  return changed ? { ...osm, roads } : osm;
}

/** Smoothly deflects a carriageway (including colinear connected street segments across OSM nodes) outward away from an OSM tram stop bay
 *  where track-to-road edge clearance is below ~3.55 m, keeping intersections, cross-streets, and widths untouched (S0006 37). */
function stopBays(osm: OsmExtract): OsmExtract {
  const stops = osm.stops || [], rails = (osm.rails || []).filter((rl) => rl.p.length >= 4);
  if (!stops.length || !rails.length) return osm;
  const NEED = 3.55, FLAT = 8.0, TAPER = 12.0;
  const railsRt = rails.map((rl) => makeRoute(rl.p));
  const buildings = osm.buildings.map((b) => ({ r: b.p, box: ringBox(b.p) }));
  const roads = osm.roads.map((r) => ({ ...r, p: r.p.slice() }));
  const clearRoad = (p: Line, w: number): boolean => {
    const m = w / 2 + 3.8;
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = p[i], z = p[i + 1];
      for (const b of buildings) if (x > b.box[0] - m && x < b.box[2] + m && z > b.box[1] - m && z < b.box[3] + m && pointInRing(b.r, x, z)) return false;
    }
    return true;
  };
  let changed = false;

  for (const [sx, sz] of stops) {
    let railPt: [number, number, number, number] | null = null, bestR = 1e9;
    for (const rr of railsRt) {
      const d = pointLine(sx, sz, rr.p);
      if (d < bestR && d < 3) {
        bestR = d;
        let bs = 0, bd = 1e9;
        for (let s = 0; s <= rr.len; s += 2) { const p = pointAt(rr, s), dd = Math.hypot(p[0] - sx, p[1] - sz); if (dd < bd) { bd = dd; bs = s; } }
        railPt = pointAt(rr, bs);
      }
    }
    if (!railPt) continue;
    const [rx, rz, rdx, rdz] = railPt, rightNx = -rdz, rightNz = rdx;

    // Pick the nearest parallel carriageway on the door side (+rightN) that comes within NEED + w/2
    let bestPush = 0, targetW = 0, bayRoadIdx = -1;
    for (let ri = 0; ri < roads.length; ri++) {
      const r = roads[ri];
      if ((r.k !== 'main' && r.k !== 'street') || r.p.length < 4) continue;
      const dRoad = pointLine(rx, rz, r.p);
      if (dRoad >= r.w / 2 + NEED) continue;
      const rt = makeRoute(r.p);
      let bestS = 0, bestD = 1e9;
      for (let s = 0; s <= rt.len; s += 2) { const p = pointAt(rt, s), dd = Math.hypot(p[0] - rx, p[1] - rz); if (dd < bestD) { bestD = dd; bestS = s; } }
      const rp = pointAt(rt, bestS);
      if ((rp[0] - rx) * rightNx + (rp[1] - rz) * rightNz <= 0) continue;
      if (Math.abs(rp[2] * rdx + rp[3] * rdz) < 0.85) continue;
      const needPush = r.w / 2 + NEED - bestD + 0.15;
      if (needPush > bestPush) { bestPush = Math.min(2.6, needPush); targetW = r.w; bayRoadIdx = ri; }
    }
    if (bayRoadIdx < 0 || bestPush < 0.15) continue;

    // Clamp longitudinal reach [-limNeg .. +limPos] strictly clear of any cross-street or intersecting carriageway on this side
    let limNeg = FLAT + TAPER, limPos = FLAT + TAPER;
    for (const r of roads) {
      if ((r.k !== 'main' && r.k !== 'street' && r.k !== 'lane') || r.p.length < 4) continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], l = Math.hypot(bx - ax, bz - az) || 1;
        const dot = Math.abs((bx - ax) / l * rdx + (bz - az) / l * rdz);
        if (dot >= 0.72) continue;
        const steps = Math.max(1, Math.ceil(l / 2));
        for (let k = 0; k <= steps; k++) {
          const px = ax + (bx - ax) * k / steps, pz = az + (bz - az) * k / steps;
          const side = (px - rx) * rightNx + (pz - rz) * rightNz;
          if (side < -1 || side > targetW + 6) continue;
          const u = (px - rx) * rdx + (pz - rz) * rdz;
          if (u < 0 && -u - r.w / 2 - 2 < limNeg) limNeg = Math.max(0, -u - r.w / 2 - 2);
          if (u >= 0 && u - r.w / 2 - 2 < limPos) limPos = Math.max(0, u - r.w / 2 - 2);
        }
      }
    }
    const pNeg = Math.min(FLAT, Math.max(0, limNeg - 4)), pPos = Math.min(FLAT, Math.max(0, limPos - 4));
    if (pNeg + pPos < 10 || limNeg - pNeg < 3 || limPos - pPos < 3) continue;

    const bell = (u: number): number => {
      if (u <= -limNeg || u >= limPos) return 0;
      if (u >= -pNeg && u <= pPos) return 1;
      const frac = u < -pNeg ? (u + limNeg) / Math.max(1e-3, limNeg - pNeg) : (limPos - u) / Math.max(1e-3, limPos - pPos);
      return 0.5 * (1 - Math.cos(Math.PI * frac));
    };

    // Apply corridor bay displacement uniformly across every colinear carriageway chunk on the bay side so shared OSM nodes stay sealed
    const nextRoads = roads.map((r) => {
      if ((r.k !== 'main' && r.k !== 'street') || r.p.length < 4 || Math.abs(r.w - targetW) > 1.5) return null;
      let touchesBay = false;
      const out: number[] = [];
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], l = Math.hypot(bx - ax, bz - az);
        const ua = (ax - rx) * rdx + (az - rz) * rdz, ub = (bx - rx) * rdx + (bz - rz) * rdz;
        const sa = (ax - rx) * rightNx + (az - rz) * rightNz, sb = (bx - rx) * rightNx + (bz - rz) * rightNz;
        const aligned = l > 0.1 && Math.abs((bx - ax) / l * rdx + (bz - az) / l * rdz) >= 0.85;
        const inLat = Math.min(sa, sb) > 0 && Math.max(sa, sb) < r.w / 2 + NEED + 4;
        const inLon = Math.max(ua, ub) > -limNeg && Math.min(ua, ub) < limPos;
        const step = aligned && inLat && inLon ? Math.max(1, Math.ceil(l / 3)) : 1;
        if (step > 1) touchesBay = true;
        for (let k = 0; k < step; k++) {
          const px = ax + (bx - ax) * k / step, pz = az + (bz - az) * k / step;
          const u = (px - rx) * rdx + (pz - rz) * rdz, side = (px - rx) * rightNx + (pz - rz) * rightNz;
          const b = aligned && side > 0 && side < r.w / 2 + NEED + 4 ? bell(u) * bestPush : 0;
          out.push(px + rightNx * b, pz + rightNz * b);
        }
      }
      const ex = r.p[r.p.length - 2], ez = r.p[r.p.length - 1];
      const eu = (ex - rx) * rdx + (ez - rz) * rdz, eside = (ex - rx) * rightNx + (ez - rz) * rightNz;
      const lastSeg = r.p.length >= 4 ? Math.hypot(ex - r.p[r.p.length - 4], ez - r.p[r.p.length - 3]) : 0;
      const endAligned = lastSeg > 0.1 && Math.abs((ex - r.p[r.p.length - 4]) / lastSeg * rdx + (ez - r.p[r.p.length - 3]) / lastSeg * rdz) >= 0.85;
      const eb = endAligned && eside > 0 && eside < r.w / 2 + NEED + 4 ? bell(eu) * bestPush : 0;
      out.push(ex + rightNx * eb, ez + rightNz * eb);
      return touchesBay ? out : null;
    });

    const ok = nextRoads.every((p, ri) => !p || clearRoad(p, roads[ri].w));
    if (!ok) continue;
    nextRoads.forEach((p, ri) => { if (p) { roads[ri].p = p; changed = true; } });
  }
  return changed ? { ...osm, roads } : osm;
}

export function trimNetwork(osm: OsmExtract, towers: Circle[] = [], padArea?: Box4, paved: Ring[] = []): OsmExtract {
  const P = padBox(padArea);
  const edge: Box4 = [-osm.half, -osm.half, osm.half, osm.half];
  // the pad grows by half the width of what is cut, so a ribbon never reaches into the plaza with its corners
  const roads: OsmRoad[] = [];
  for (const r0 of osm.roads) {
    const r = { ...r0, p: trimHooks(r0.p) };
    const g = r.w / 2 + 0.3, pad: Box4 = [P[0] - g, P[1] - g, P[2] + g, P[3] + g];     // a ribbon ends clear of the pad (the audit keeps footways 0.2 m off the slab)
    // a finished tower of another plot (a circle of TOWER_R) takes the street under it too, so no lane or aisle runs through its foundation (S0006 11)
    const gaps: Box4[] = [...(isHardWay(r) ? [] : [pad]), ...towers.map((t): Box4 => { const h = t.r + r.w / 2 + 0.6; return [t.x - h, t.z - h, t.x + h, t.z + h]; })];
    // (S0008 06: the pad round the corners: a way that passes a corner of the pad more than g from it is not cut there; the square corner cut a lane in two that only skimmed it)
    const inPad = (x: number, z: number): boolean => Math.hypot(Math.max(P[0] - x, 0, x - P[2]), Math.max(P[1] - z, 0, z - P[3])) < g;
    const n = r.p.length, pieces = cutPolyline(r.p, gaps, (x, z) => !(isHardWay(r) ? false : inPad(x, z)) && !gaps.slice(isHardWay(r) ? 0 : 1).some((b) => x > b[0] && x < b[2] && z > b[1] && z < b[3]));
    for (const p of pieces) {
      // S0008 06: a piece of a service way that the site (or a tower) cut off and that is shorter than CUT_STUB is not drawn: it would end in the grass at the hoarding
      const cut = Math.hypot(p[0] - r.p[0], p[1] - r.p[1]) > 1e-6 || Math.hypot(p[p.length - 2] - r.p[n - 2], p[p.length - 1] - r.p[n - 1]) > 1e-6;
      if (r.k === 'lane' && cut && lineLength(p) < CUT_STUB) continue;
      roads.push({ ...r, p });
    }
  }
  const rails: OsmPoly[] = [];      // track beds are hard ways: only the edge of the extract cuts them
  for (const r of osm.rails || []) for (const p of cutPolyline(r.p, [edge], (x, z) => Math.abs(x) < osm.half && Math.abs(z) < osm.half)) rails.push({ p });
  const small = (w: OsmPoly): boolean => Math.abs(polyArea(w.p)) < BASIN_MAX;
  const touchesPad = (w: OsmPoly): boolean => { for (let i = 0; i < w.p.length; i += 2) if (w.p[i] > P[0] - 2 && w.p[i] < P[2] + 2 && w.p[i + 1] > P[1] - 2 && w.p[i + 1] < P[3] + 2) return true; return pointInRing(w.p, 0, 0); };
  const onTower = (w: OsmPoly): boolean => towers.some((t) => ringRing(w.p, circleRing(t.x, t.z, t.r + TOWER_MARGIN + RIM_W, 12)) === 0);
  const onPaved = (w: OsmPoly): boolean => {
    if (!paved.length || w.p.length < 6) return false;
    let cx = 0, cz = 0; const n = w.p.length / 2;
    for (let i = 0; i < w.p.length; i += 2) { cx += w.p[i] / n; cz += w.p[i + 1] / n; }
    return paved.some((r) => pointInRing(r, cx, cz));
  };
  return { ...osm, roads, rails, water: osm.water.filter((w) => !(small(w) && (touchesPad(w) || onTower(w) || onPaved(w)))) };
}

// Indices of the footprints that become houses: none within CLEAR of the tower, and where two footprints overlap (OpenStreetMap often
// holds a building and its parts twice) the smaller one is dropped. (A footprint replaced by a hand-built landmark still counts as an
// obstacle; the renderer just does not draw it.)
export function keptBuildings(osm: OsmExtract, towers: Circle[] = [], landmarks: Ring[] = []): number[] {
  const cand: number[] = [], lmBoxes = landmarks.map((l) => ringBox(l));
  osm.buildings.forEach((bd, i) => {
    const p = bd.p; if (p.length < 6) return;
    let near = Infinity; for (let k = 0; k < p.length; k += 2) near = Math.min(near, Math.hypot(p[k], p[k + 1]));
    if (near < CLEAR || pointInRing(p, 0, 0)) return;
    const pb = ringBox(p);   // rings whose boxes do not touch do not overlap (S0015 05)
    if (towers.some((t) => { const c = circleRing(t.x, t.z, t.r + TOWER_MARGIN, 12); return boxHit(pb, ringBox(c), 1e-6) && ringRing(p, c) === 0; })) return;
    if (landmarks.some((l, li) => boxHit(pb, lmBoxes[li], 1e-6) && ringRing(p, l) === 0)) return;                   // a model stands there (its own OSM footprint included)
    cand.push(i);
  });
  const boxes = cand.map((i) => ringBox(osm.buildings[i].p)), areas = cand.map((i) => Math.abs(polyArea(osm.buildings[i].p))), gone = new Set<number>();
  for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++) {
    if (gone.has(a) || gone.has(b) || !boxHit(boxes[a], boxes[b])) continue;
    const small = areas[a] <= areas[b] ? a : b, ov = overlapArea(osm.buildings[cand[a]].p, osm.buildings[cand[b]].p, 0.5);
    if (ov > Math.max(1, 0.1 * areas[small])) gone.add(small);
  }
  return cand.filter((_, k) => !gone.has(k));
}

// A street, lane or footway is cut wherever it runs through a house (the house wins): carriageways keep 80 % of their half width
// clear of a wall (a car in the right lane is 1.75 m off the centre and 2 m wide), footways their whole drawn half width plus 0.15 m, so the paved
// ribbon never runs under a wall (S0006 03; a walker is 0.5 m off the centre).
// Cars, people, bike lanes and furniture all follow the cut lines.
export function clipNetwork(osm: OsmExtract, kept: number[], towers: Circle[] = [], landmarks: Ring[] = []): OsmExtract {
  const houses = [...kept.map((i) => obs(osm.buildings[i].p)), ...landmarks.map(obs)], roads: OsmRoad[] = [], posts = towers.map((t) => obs(circleRing(t.x, t.z, t.r, 12)));
  for (const r of osm.roads) {
    const gap = r.k === 'walk' || r.k === 'path' ? Math.max(0.6, r.w / 2 + 0.15) : r.w / 2 * 0.8;
    let parts = lineOutside(r.p, houses, gap, 2);
    if (posts.length) parts = parts.flatMap((p) => lineOutside(p, posts, r.w / 2 + 0.5, 2));     // a finished tower of another plot: no street under it
    if (parts.length === 1 && parts[0].length === r.p.length && parts[0].every((v, k) => v === r.p[k])) roads.push(r);
    else for (const p of parts) { const q = trimHooks(p); if (lineLength(q) >= 2) roads.push({ ...r, p: q }); }     // a cut can leave a stub that turns away (the lane bends into the house)
  }
  return { ...osm, roads };
}

// The finished towers of the other plots of a district as circles round their sites, in the frame of the plot being played.
// `city` is the city's site (the frame of plotOffset in js/level-scene.ts); only towers that fall inside the extract are returned.
export function towerCircles(city: MapSite | undefined, plots: { id: string; site: MapSite }[], playedId: string, half = 250): Circle[] {
  const me = plots.find((p) => p.id === playedId); if (!me || !city) return [];
  const at = (q: MapSite): { x: number; z: number } => ('x' in q ? { x: q.x, z: q.z } : { x: q.lon * 111320 * Math.cos(('lat' in city ? city.lat : q.lat) * Math.PI / 180), z: -q.lat * 111320 });
  const o = at(me.site), out: Circle[] = [];
  for (const q of plots) {
    if (q.id === playedId) continue;
    const p = at(q.site), x = p.x - o.x, z = p.z - o.z;
    if (Math.abs(x) < half + 20 && Math.abs(z) < half + 20) out.push({ x, z, r: TOWER_R });
  }
  return out;
}

export function makeSite(osm: OsmExtract, kept: number[] = keptBuildings(osm), towers: Circle[] = [], landmarks: Ring[] = [], modelParks: Ring[] = [], paved: Ring[] = [], woods: Ring[] = []): Site {
  const roads = osm.roads;
  return {
    half: osm.half,
    buildings: kept.map((i) => ({ ...obs(osm.buildings[i].p), i, n: (osm.buildings[i] as OsmBuilding).n })),
    carriage: roads.map((r, id) => ({ r, id })).filter(({ r }) => r.k === 'main' || r.k === 'street' || r.k === 'lane').map(({ r, id }) => strip(r.p, r.w, id)),
    foot: roads.map((r, id) => ({ r, id })).filter(({ r }) => r.k === 'walk' || r.k === 'path').map(({ r, id }) => strip(r.p, r.w, id)),
    basins: osm.water.filter((g) => Math.abs(polyArea(g.p)) < BASIN_MAX).map((g) => obs(g.p)),
    river: osm.water.filter((g) => Math.abs(polyArea(g.p)) >= BASIN_MAX).map((g) => obs(g.p)),
    bikes: [], tram: [], towers, landmarks: landmarks.map(obs), modelParks: modelParks.map(obs), paved: paved.map(obs), woods: woods.map(obs),
  };
}

// ── the kinds of things that are placed, and what each must keep away from ──
export type Kind = 'person' | 'sitter' | 'tree' | 'hedge' | 'bed' | 'bush' | 'lamp' | 'carStreet' | 'carLot' | 'bench' | 'bin' | 'bollard' | 'rack' | 'planter' | 'kiosk' | 'stop' | 'sign'
  | 'shop' | 'terrace' | 'busker' | 'pole' | 'platform' | 'padSlab' | 'tower' | 'bikeLane' | 'tramBed' | 'block'
  | 'kerb' | 'zebra' | 'dash' | 'manhole' | 'drain' | 'tlight' | 'squarebench';
// Clearances in metres between the object's footprint and the real edge of the obstacle (undefined = that obstacle does not matter).
// foot: 'full' = the whole width of the footway, number = that many metres from its centre line. Objects never overlap each other (`solid`).
interface Rule { b?: number; road?: number; foot?: 'full' | number; bike?: number; tram?: number; basin?: number; river?: number; pad?: boolean; tower?: boolean; solid?: boolean }
/** The kinds a model of a park already carries (benches, young trees, beds, bins ...): none of them is planned inside `Site.modelParks`. Walkers, lamps and paving are not on the list. */
export const MODEL_OWNED: ReadonlySet<Kind> = new Set<Kind>(['tree', 'hedge', 'bed', 'bush', 'bench', 'sitter', 'bin', 'bollard', 'rack', 'planter', 'kiosk', 'shop', 'terrace', 'busker']);
export const RULES: Record<Kind, Rule> = {
  person: { b: 0.1, road: 0.1, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: false, tower: true, solid: true },    // someone standing: never inside a bench, bin or kiosk
  sitter: { b: 0.1, road: 0.1, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: false, tower: true },    // someone sitting on a bench: the bench is under them, so not solid
  tree: { b: 0.4, road: 0.3, foot: 'full', bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  hedge: { b: 0.2, road: 0.2, foot: 'full', bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true },
  bed: { b: 0.4, road: 0.3, foot: 'full', bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  bush: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  lamp: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  carStreet: { b: 0.2, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, foot: 0.3, pad: true, tower: true, solid: true },
  carLot: { b: 0.2, road: 0.1, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, foot: 0.3, pad: true, tower: true, solid: true },
  squarebench: { road: 0.1, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: false, tower: true, solid: true },     // S0008 05: a round bench of the square: it stands on the paving, the footways that cross the open square do not matter
  bench: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  bin: { b: 0.1, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  bollard: { b: 0.1, road: 0.1, foot: 0.3, bike: 0.1, tram: 0.1, basin: 0.2, river: 0.3, pad: true, tower: true, solid: true },
  rack: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  planter: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  kiosk: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  stop: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  sign: { b: 0.1, road: 0.1, foot: 0.3, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  shop: { road: 0.1, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true },            // stands against a wall: the wall is its host
  terrace: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  busker: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
  pole: { b: 0.1, road: 0.1, bike: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true },
  platform: { b: 0.2, road: 0, tram: 0, bike: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true },
  padSlab: { b: 0, road: 0, foot: 'full', bike: 0, tram: 0, basin: 0, river: 0 },                                 // the plaza the tower stands on
  block: { road: 0.5, foot: 'full', tower: true, solid: true },                                                   // a house of the procedural city (Newtown)
  tower: { b: TOWER_MARGIN, road: 0.5, foot: 'full', bike: 0.2, tram: 0.2, basin: TOWER_MARGIN, river: TOWER_MARGIN },   // a finished tower of another plot (its circle)
  bikeLane: { b: 0.1, basin: 0.5, river: 0.5, tram: 0.1, pad: true, tower: true },
  tramBed: { b: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true },
  // street detail (S0004 03): kerbs stand on the edge of their own carriageway and are cut where another street, a lane, a bed or water is
  kerb: { b: 0, road: 0, bike: -0.04, tram: 0, basin: 0.3, river: 0.3, pad: true, tower: true },     // bike: the kerb is 18 cm wide and the lane starts 15 cm from the carriageway edge, so a kerb always stands between road and lane (S0006 03: it used to be cut along every lane)
  zebra: { b: 0.2, road: 0, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },     // paint on its own street: nothing else stands on it
  dash: { b: 0.1, road: 0, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true },
  manhole: { b: 0.2, road: 0, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true },
  drain: { b: 0.2, road: 0, bike: 0.1, tram: 0.1, basin: 0.3, river: 0.3, pad: true, tower: true },
  tlight: { b: 0.2, road: 0.2, foot: 0.3, bike: 0.2, tram: 0.2, basin: 0.3, river: 0.3, pad: true, tower: true, solid: true },
};

export interface Placed { kind: Kind; x: number; z: number; ring: Ring; rot?: number; own?: number; owns?: number[] }   // own: index of the carriageway the object belongs to (exempt); owns: all of them (a road-plan zebra over a carriageway of several OSM ways)
const padHit = (ring: Ring, gap = 0, pad?: Box4): boolean => { const b = ringBox(ring), P = padBox(pad); return b[2] > P[0] - gap && b[0] < P[2] + gap && b[3] > P[1] - gap && b[1] < P[3] + gap; };
const CAR_PAD_GAP = 3;   // S0004 18: a parked car stands at least 3 m from the tower's pad, never at its edge

// Grids of the obstacle lists of a site, filed lazily: the lists only grow (push), so the entries past the last count are filed on the next query.
const grids = new WeakMap<object, { n: number; grid: BoxGrid<never>; maxW: number }>();
function gridOf<T extends { box: Box4 }>(list: T[]): { grid: BoxGrid<T>; maxW: number } {
  let g = grids.get(list);
  if (!g) { g = { n: 0, grid: new BoxGrid<never>(16), maxW: 0 }; grids.set(list, g); }
  for (; g.n < list.length; g.n++) { const it = list[g.n]; (g.grid as unknown as BoxGrid<T>).add(it, it.box); const w = (it as { w?: number }).w; if (w !== undefined && w > g.maxW) g.maxW = w; }
  return g as unknown as { grid: BoxGrid<T>; maxW: number };
}
// What an object would run into: the list of obstacle categories it overlaps or comes too close to ([] = free).
export function hits(site: Site, o: Placed): string[] {
  const rule = RULES[o.kind], ring = o.ring, box = ringBox(ring), out: string[] = [];
  if (site.modelParks?.length && MODEL_OWNED.has(o.kind)) for (const g of site.modelParks) { if (pointInRing(g.r, o.x, o.z) && !(o.kind === 'tree' && site.woods?.some((w) => pointInRing(w.r, o.x, o.z)))) { out.push('model-park'); break; } }
  // S0015 05: each list is filed by box in a grid (gridOf); a category tests only the items of the cells its reach touches, with the same tests as before
  const near = <T extends { box: Box4 }>(list: T[], m: number, test: (it: T) => boolean): boolean => list.length > 0 && gridOf(list).grid.some(box[0] - m, box[1] - m, box[2] + m, box[3] + m, test);
  if (rule.b !== undefined && near(site.buildings, rule.b, (b) => boxHit(box, b.box, rule.b as number) && ringRingBelow(ring, b.r, rule.b as number))) out.push('building');
  if (rule.b !== undefined) {              // the finished tower of the next plot stands 6 m from the Singing Fountain of Cathedral square (real geometry): its circle may come within 0.5 m of a landmark
    const lb = o.kind === 'tower' ? Math.min(rule.b, 0.5) : rule.b;
    if (near(site.landmarks ?? [], lb, (b) => boxHit(box, b.box, lb) && ringRingBelow(ring, b.r, lb))) out.push('landmark');
  }
  if (rule.road !== undefined) {
    const m = rule.road;
    if (near(site.carriage, m, (s) => !(s.id === o.own || o.owns?.includes(s.id) || !boxHit(box, s.box, m)) && ringLine(ring, s.p, box, s.w / 2 + m) < s.w / 2 + m)) out.push('road');
  }
  if (rule.foot !== undefined) {
    const f = rule.foot, m = f === 'full' ? gridOf(site.foot).maxW / 2 + 0.2 : f;
    if (near(site.foot, m, (s) => {
      if (s.walk && f !== 'full') return false;
      const reach = f === 'full' ? s.w / 2 + 0.2 : f;
      return boxHit(box, s.box, reach) && ringLine(ring, s.p, box, reach) < reach;
    })) out.push('footway');
  }
  if (rule.bike !== undefined) { const m = rule.bike; if (near(site.bikes, m, (s) => boxHit(box, s.box, m) && ringLine(ring, s.p, box, s.w / 2 + m) < s.w / 2 + m)) out.push('bike'); }
  if (rule.tram !== undefined) { const m = rule.tram; if (near(site.tram, m, (s) => s.id !== o.own && boxHit(box, s.box, m) && ringLine(ring, s.p, box, s.w / 2 + m) < s.w / 2 + m)) out.push('tram'); }
  if (rule.basin !== undefined) { const m = RIM_W / 2 + rule.basin; if (near(site.basins, m, (b) => boxHit(box, b.box, m) && ringRingBelow(ring, b.r, m))) out.push('basin'); }
  if (rule.river !== undefined) { const m = rule.river; if (near(site.river, m, (b) => boxHit(box, b.box, m) && ringRingBelow(ring, b.r, m))) out.push('river'); }
  if (rule.pad && padHit(ring, o.kind === 'carStreet' || o.kind === 'carLot' ? CAR_PAD_GAP : 0, site.pad)) out.push('pad');
  if (rule.tower) for (const t of site.towers) { if (ringRing(ring, circleRing(t.x, t.z, t.r + TOWER_MARGIN, 12)) === 0) { out.push('tower'); break; } }
  return out;
}

// ── footprints of the things we place ──
const OBB: Record<string, [number, number]> = {          // half length (local x), half depth (local z), metres
  bench: [1.0, 0.35], bin: [0.3, 0.3], bollard: [0.12, 0.12], rack: [0.8, 0.9], planter: [0.6, 0.6], kiosk: [1.2, 1.0], stop: [2.3, 0.9], sign: [0.15, 0.15],
  shop: [1.7, 0.3], terrace: [1.7, 1.3], busker: [0.8, 0.4], carStreet: [0.95, 2.2], carLot: [0.95, 2.2],
};
export const footprint = (kind: Kind, x: number, z: number, rot = 0): Ring => {
  if (kind === 'tree') return circleRing(x, z, 0.5, 8);
  if (kind === 'person' || kind === 'sitter') return circleRing(x, z, 0.3, 6);
  if (kind === 'lamp') return circleRing(x, z, 0.2, 6);
  if (kind === 'bush') return circleRing(x, z, 0.6, 8);
  if (kind === 'pole') return circleRing(x, z, 0.15, 6);
  if (kind === 'hedge') return boxRing(x, z, 0.7, 0.45, rot);
  const [hx, hz] = OBB[kind] || [0.5, 0.5];
  return boxRing(x, z, hx, hz, rot);
};

export interface Finding { cat: string; kind: string; x: number; z: number; with?: string; amount?: number }
// Everything that was placed, grouped by what it is; the renderers draw exactly these.
export interface Plan {
  surface?: StreetSurface;                            // S0029: what of the streets is drawn (js/core/street-surface.ts): the last step of the plan, for the near ring and the baked tiles alike
  source?: { roads: OsmRoad[]; rails: OsmPoly[] };    // the street network as extracted, before the pad was cut and the houses clipped it (the audit of the site, S0006 21)
  osm: OsmExtract;                                     // the network as drawn: trimmed at the pad and cut at houses
  site: Site;
  trees: [number, number, number, number][]; hedges: [number, number, number, number][]; beds: [number, number, number, number, number][]; bushes: [number, number][];
  lamps: number[][]; cars: number[][]; carKinds: ('street' | 'lot')[];
  bikeLanes: { p: Line; w: number; cycleway: boolean; ow?: boolean }[]; walks: { p: Line; w: number }[]; bikeRoutes: { p: Line; len: number; d: number; loop?: boolean }[];
  items: Record<string, number[][]>; benches: number[][]; shops: Shopfront[]; terraces: { x: number; z: number; rot: number; unit: number }[]; alleys: Alley[]; centre: boolean; musicians: { x: number; z: number; rot: number }[];
  sit: { x: number; z: number; rot: number; sq?: boolean }[]; stand: { x: number; z: number; rot: number; mate: boolean }[];
  tramLines: Route[]; tramBeds: { p: Line; paved: boolean }[];
  oldTracks: Line[]; hlavnaWalks: Line[];             // S0006 40: the old tram tracks of Hlavna set in the paving (no tram, no stop) and its pedestrian lanes beyond the bike lanes (js/core/hlavna.ts)
  poles: [number, number, number][]; platforms: { x: number; z: number; r: number; s: number; line: number; side: 1 | -1; off?: number; w?: number }[];
  busStops: { x: number; z: number; rot: number; name: string }[];      // shelters at the real bus stops of the extract: centre, direction of the front (toward the street) and name
  paths: { p: Line; w: number }[];                    // the footways of the extract and the sidewalks as drawn: cut at every carriageway, junction fill and paved bed (js/core/path-clip.ts)
  fills: Ring[];                                       // junction asphalt beyond the road ribbons: rounded corners and width tapers (js/core/junction-fill.ts)
  walkEnds?: { p: Line; w: number }[];                 // S0033 03: the last metres of pavements up to a wall, street or pavement (js/core/walk-ends.ts), drawn as footways
  noWalks?: Set<OsmRoad>;                              // S0033 03: loose ends of footways of the extract that are not drawn (js/core/walk-ends.ts)
  bedFills: Ring[];                                    // paved tram-bed turnout aprons bridging nearby paved track beds across OSM switches (js/core/placement.ts)
  detail: Detail;                                      // kerbs, crossings, markings, manholes, traffic lights (js/core/street-detail.ts)
  placed: Placed[];                                    // every object above as a footprint, for the audit
  crossings: Crossing[];                               // S0006 36: the zebras walkers cross on (js/core/crossings.ts)
  routes: { car: Line[]; carInfo: { w: number }[]; walk: Line[]; bike: Line[] };   // carInfo[i]: carriageway width of car[i]
  dropped: Record<string, number>;
  square?: SquareSpec | null;                          // S0008 05: the square between Aupark and the monument (js/core/square.ts): its benches, lamps and the walking lines round them
  roads?: RoadPlan | null;                             // S0007 01: the road plan of a plot drawn from it (js/core/road-plan.ts): its zebras, stop lines, markings and bike strips are the ones drawn
}
/** S0007 01, 02: the plots whose roads are drawn from the road plan: all five Kosice plots (other extracts keep the old crossing, marking and bike-lane planners until S0007 06). */
export const ROAD_PLAN_PLOTS: ReadonlySet<string> = new Set(['kosice/terasa', 'kosice/hlavna-south', 'kosice/kulturpark', 'kosice/juzna', 'kosice/cathedral', 'kosice/corridor']);      // S0016: the tiles of the city corridor (scripts/corridor-bake.mjs)

const lineLen = lineLength;
const dOf = (p: number[]): number => { let d = Infinity; for (let i = 0; i < p.length; i += 2) d = Math.min(d, Math.hypot(p[i], p[i + 1])); return d; };

// The ways the construction site must not cover (S0006 21): carriageways (main roads and streets, widened by the bike lane and sidewalk that run beside them), cycleways and
// track beds. Parking aisles ('lane') and footways are not: they may cross the tower itself, so they are cut at the hoarding. Everything else the plan keeps off is in `makeSite`.
const sideStrip = (): number => PROFILE.kerb + PROFILE.bike + PROFILE.gap + PROFILE.walk;      // from a carriageway edge to the outer edge of its sidewalk
export const isHardWay = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street' || (r.bike === 2 && (r.k === 'path' || r.k === 'walk'));

/** The hole in the street network round the tower: the outline of the construction site fitted against the SOURCE network (before anything is cut), plus `PAD_MARGIN`.
 *  Hard ways (above) are never cut: the site stops short of them; footways and aisles under it are cut by `trimNetwork`. */
export function planPad(osm0: OsmExtract, kept: number[], towers: Circle[] = [], lms: Ring[] = []): Box4 {
  const raw = makeSite(osm0, kept, towers, lms), roads = osm0.roads, hard = roads.map((r, id) => ({ r, id })).filter(({ r }) => isHardWay(r));
  const site: Site = {
    ...raw,
    carriage: hard.filter(({ r }) => r.k === 'main' || r.k === 'street').map(({ r, id }) => strip(roadLine(r.p, r.w), r.w + 2 * (sideStrip() + 0.4), id)),
    foot: hard.filter(({ r }) => r.k === 'path' || r.k === 'walk').map(({ r, id }) => strip(r.p, r.w, id)),
    tram: (osm0.rails || []).map((rl, i) => strip(rl.p, BED_W, i)), bikes: [],
  };
  const o = fitSiteOutline({ site, osm: osm0 });
  return [o.x0 - PAD_MARGIN, o.z0 - PAD_MARGIN, o.x1 + PAD_MARGIN, o.z1 + PAD_MARGIN];
}

/** Drops the vertices of the buildings that lie within 0.35 m of one of the points `[x, z, x, z ...]` (a model replaces that corner: S0006 44, the Kulturpark hall out of the main barracks way). */
export function trimCorners(osm: OsmExtract, pts: number[]): OsmExtract {
  if (!pts.length) return osm;
  const near = (x: number, z: number): boolean => { for (let k = 0; k < pts.length; k += 2) if (Math.hypot(x - pts[k], z - pts[k + 1]) < 0.35) return true; return false; };
  return { ...osm, buildings: osm.buildings.map((b) => {
    const q: number[] = []; for (let i = 0; i < b.p.length; i += 2) if (!near(b.p[i], b.p[i + 1])) q.push(b.p[i], b.p[i + 1]);
    return q.length === b.p.length || q.length < 6 ? b : { ...b, p: q };
  }) };
}

export function planNearRing(osm000: OsmExtract, opts: { towers?: Circle[]; landmarks?: Ring[]; modelParks?: Ring[]; paved?: Ring[]; trims?: number[]; woods?: Ring[]; square?: SquareSpec | null; hide?: Set<string> | null; lots?: Ring[]; ground?: SiteGround; tile?: boolean; keep?: { edge: (x: number, z: number) => boolean; line: (x: number, z: number) => boolean } } = {}): Plan {      // keep: where the ends of pavements are left alone (js/core/walk-ends.ts Ground; absent: along the border of the extract); tile: a city tile (S0040): its furniture has no site to stay near to and no budget of a plot
  const yard = opts.ground, isles = yard?.islands ?? [];
  const osm00: OsmExtract = opts.lots?.length ? { ...osm000, ...(isles.length ? { parks: [...osm000.parks.filter((g) => !liesIn(g.p, opts.lots as Ring[], 0)), ...isles.map((p) => ({ k: 'park' as const, p }))] } : {}), parking: [...(osm000.parking ?? []), ...opts.lots.map((p) => ({ p, pk: 'surface' }))] } : osm000;      // S0008 07: car parks a landmark model leaves to the plan
  const osmBase = carvePassages(trimCorners(stopBays(evenWidths(osm00)), opts.trims || [])).osm, towers = opts.towers || [], lms = opts.landmarks || [], kept = keptBuildings(osmBase, towers, [...lms, ...(yard?.yards ?? [])]);      // S0041: no house in the yard of a landmark either: OpenStreetMap has the loading bay of Galeria as low parts of the mall
  const osm0 = clearLandmarkPinch(osmBase, kept.map((i) => obs(osmBase.buildings[i].p)), lms.map(obs)), pad = planPad(osm0, kept, towers, lms);
  const osm = clipNetwork(trimNetwork(osm0, towers, pad, opts.paved || []), kept, towers, lms), site = { ...makeSite(osm, kept, towers, lms, opts.modelParks || [], opts.paved || [], opts.woods || []), pad, courts: (yard?.courts ?? []).map(obs), yards: yard?.yards ?? [], islands: isles, open: yard?.open ?? [] };
  const plan: Plan = {
    source: { roads: osm0.roads, rails: osm0.rails || [] },
    osm, site, trees: [], hedges: [], beds: [], bushes: [], lamps: [], cars: [], carKinds: [], bikeLanes: [], walks: [], bikeRoutes: [], items: { bin: [], bollard: [], rack: [], planter: [], kiosk: [], stop: [], sign: [] }, benches: [],
    shops: [], terraces: [], alleys: [], centre: false, musicians: [], sit: [], stand: [], tramLines: [], tramBeds: [], oldTracks: [], hlavnaWalks: [], poles: [], platforms: [], busStops: [], paths: [], fills: [], bedFills: [], detail: null as unknown as Detail, crossings: [], placed: [], routes: { car: [], carInfo: [], walk: [], bike: [] }, dropped: {},
  };
  const bbIn = (x: number, z: number, m = 0): boolean => Math.abs(x) < osm.half - m && Math.abs(z) < osm.half - m;
  const clearPlaza = (x: number, z: number): boolean => x > pad[0] - 2 && x < pad[2] + 2 && z > pad[1] - 2 && z < pad[3] + 2;
  const drop = (k: string): void => { plan.dropped[k] = (plan.dropped[k] || 0) + 1; };
  // try to place: the object is kept (and registered as a footprint) only when the site has room for it
  const place = (kind: Kind, x: number, z: number, rot = 0, own?: number, ring?: Ring): boolean => {
    const o: Placed = { kind, x, z, rot, own, ring: ring || footprint(kind, x, z, rot) };
    if (hits(site, o).length) { drop(kind); return false; }
    plan.placed.push(o); return true;
  };
  const solidFree = (kind: Kind, x: number, z: number, rot = 0, own?: number, ring?: Ring): boolean => {      // also clear of the solid objects already placed
    const o: Placed = { kind, x, z, rot, own, ring: ring || footprint(kind, x, z, rot) };
    if (hits(site, o).length) { drop(kind); return false; }
    if (RULES[kind].solid) {
      const b = ringBox(o.ring); syncSolid();
      if (solids.some(x - 12, z - 12, x + 12, z + 12, (q) => Math.abs(q.x - x) < 12 && Math.abs(q.z - z) < 12 && boxHit(b, ringBox(q.ring), 0.05) && ringRingBelow(o.ring, q.ring, 0.05))) { drop(kind); return false; }
    }
    plan.placed.push(o); return true;
  };
  // S0015 05: the solid objects placed so far, filed by centre in 12 m cells (plan.placed only grows, so new entries are filed lazily); the test
  // above is the old loop's test, run only on the objects of the cells within 12 m
  const solids = new BoxGrid<Placed>(12); let solidsFiled = 0;
  const syncSolid = (): void => { for (; solidsFiled < plan.placed.length; solidsFiled++) { const q = plan.placed[solidsFiled]; if (RULES[q.kind].solid) solids.add(q, [q.x, q.z, q.x, q.z]); } };

  // ── tram lines first (they are obstacles for everything else) ──
  const kerbGaps = planTram(osm, plan, bbIn, solidFree);
  planOldTracks(osm, plan);
  // ── street detail (S0004 03): crossings and lights first (the bike lanes stop short of them), kerbs and markings after the lanes ──
  const zebraRings: Ring[] = [];
  // S0007 01: a plot drawn from its road plan: zebras on the OSM crossing nodes, lines along whole carriageways, bike strips where OSM has them
  const roads = ROAD_PLAN_PLOTS.has(osm00.id ?? '') ? buildRoadPlan(osm, { clear: (x, z) => !bbIn(x, z, 4) || clearPlaza(x, z) }) : null;
  plan.roads = roads;
  const dctx = {
    isCarriage: (r: OsmRoad) => r.k === 'main' || r.k === 'street' || r.k === 'lane', bbIn, clearPlaza,
    place: (kind: Kind, x: number, z: number, rot: number, own: number | undefined, ring: Ring, solid: boolean): boolean => {
      if (!solid) {       // paint does not run across a crossing
        const rb = ringBox(ring); for (const zr of zebraRings) if (boxHit(rb, ringBox(zr), 0.4 + 1e-6) && ringRingBelow(ring, zr, 0.4)) return false;   // rings whose boxes lie 0.4 m apart are 0.4 m apart
        return place(kind, x, z, rot, own, ring);
      }
      const ok = solidFree(kind, x, z, rot, own, ring); if (ok && kind === 'zebra') zebraRings.push(ring); return ok;
    },
  };
  const zebras = roads ? roads.crossings.filter((c) => c.kind === 'zebra') : [];
  for (const zb of zebras) {       // the plan's zebras stand where OSM has them: nothing is planned on them (they are not moved for a lamp or a lane)
    const ring = boxRing(zb.x, zb.z, zb.w / 2 - (zb.line !== undefined ? 0.26 : 0), ZEBRA_DEPTH / 2, zb.rot);      // (a piece of a crossing line: its stripes, the next piece goes on after one gap)
    // the zebra lies on its own carriageway; where OSM puts the crossing at the corner of another carriageway its stripes may reach onto that one too (`reach` of the plan)
    const owns = [...roads!.carriageways[zb.cw].roads, ...(zb.reach ?? [])];
    plan.placed.push({ kind: 'zebra', x: zb.x, z: zb.z, rot: zb.rot, own: zb.road, owns, ring }); zebraRings.push(ring);
  }
  if (roads) for (const b of roads.bikes) site.bikes.push(strip(b.p, b.w, site.bikes.length + 1));      // the plan's bike strips are known before the signal poles look for room
  plan.detail = planCrossings(osm, dctx, roads ? { junctions: givenSignals(roads) } : undefined);
  planBikes(osm, plan, zebraRings, plan.placed.filter((o) => o.kind === 'tlight').map((o) => o.ring), roads);
  planMarkings(osm, dctx, plan.detail);
  if (roads) roadPaint(roads, plan.detail);
  applyFills(plan, bbIn, clearPlaza);
  const drawnRoads = osm.roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane').map((r) => ({ w: r.w, p: roadLine(r.p, r.w), box: ringBox(r.p) })), fillBoxes = plan.fills.map((f) => ringBox(f));
  kerbGaps((x, z) => drawnRoads.some((r) => x > r.box[0] - r.w && x < r.box[2] + r.w && z > r.box[1] - r.w && z < r.box[3] + r.w && pointLine(x, z, r.p) < r.w / 2) || plan.fills.some((f, i) => { const b = fillBoxes[i]; return x > b[0] && x < b[2] && z > b[1] && z < b[3] && pointInRing(f, x, z); }));      // (asphalt as drawn)
  joinWalks(plan, opts.keep ?? { edge: (x, z) => Math.max(Math.abs(x), Math.abs(z)) > osm.half - EXTRACT_CUT });
  planPaths(plan);
  plan.alleys = planAlleys(osm.roads, site.buildings.map((b) => ({ r: b.r, box: b.box })));      // S0006 45: narrow ways between house walls
  // S0008 05: the round benches of the square are solid footprints before anything else is placed; their young trees, lamps and seated people follow
  if (opts.square) {
    plan.square = opts.square;
    for (const b of opts.square.benches) for (const ring of benchRings(b)) plan.placed.push({ kind: 'squarebench', x: b.x, z: b.z, rot: 0, ring });
    for (const b of opts.square.benches) if (b.tree) plan.trees.push([b.x, b.z, b.tree, [0, 0, 1][Math.floor(hash(b.z, b.x) * 3)]]);
    for (const [x, z] of opts.square.lamps) if (bbIn(x, z, 4) && solidFree('lamp', x, z)) plan.lamps.push([x, 0.03, z, 0]);
    for (const b of opts.square.benches) for (const q of seatSpots(b)) plan.sit.push({ ...q, sq: true });
  }

  // ── vegetation in the parks ──
  for (const g of osm.parks) {
    if (g.k === 'pitch') continue;
    const [x0, z0, x1, z1] = ringBox(g.p), step = g.k === 'wood' ? 5 : 9;
    for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
      const jx = x + (hash(x, z) - 0.5) * step * 0.8, jz = z + (hash(z, x) - 0.5) * step * 0.8;
      if (!bbIn(jx, jz, 10) || clearPlaza(jx, jz) || !pointInRing(g.p, jx, jz)) continue;
      if (solidFree('tree', jx, jz)) plan.trees.push([jx, jz, 0.8 + hash(jx, jz) * 0.7, [0, 0, 1, 1, 2][Math.floor(hash(jz, jx) * 5)]]);
    }
    for (let i = 0; i < g.p.length; i += 12) if (plan.bushes.length < 70 && bbIn(g.p[i], g.p[i + 1], 10) && !clearPlaza(g.p[i], g.p[i + 1])) { if (solidFree('bush', g.p[i], g.p[i + 1])) plan.bushes.push([g.p[i], g.p[i + 1]]); }
  }
  // S0006 44, 50: the wooded parts of Kulturpark (mixed dark-green & autumn crowns, denser NW band around SteelPark; thin verge strips stay avenue-only)
  for (const w of site.woods ?? []) {
    const area = Math.abs(polyArea(w.r)), perim = lineLen([...w.r, w.r[0], w.r[1]]) || 1;
    if (2 * area / perim < 15) continue;
    const [x0, z0, x1, z1] = w.box, step = area < 2500 ? 4.4 : 5.2;
    for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
      const jx = x + (hash(x, z) - 0.5) * step * 0.9, jz = z + (hash(z, x) - 0.5) * step * 0.9;
      if (hash(jx, jz) < 0.14 || !bbIn(jx, jz, 10) || clearPlaza(jx, jz) || !pointInRing(w.r, jx, jz)) continue;
      if (solidFree('tree', jx, jz)) plan.trees.push([jx, jz, 0.68 + hash(jx, jz) * 1.15, [0, 0, 1, 2, 2][Math.floor(hash(jz, jx) * 5)]]);
    }
  }
  // hedge rows: lumps 1.3 m apart, half a metre inside the kerb, on about every second long edge of the bigger parks; none on a drawn car park (its asphalt
  // covers a park strip OSM draws through it, S0007 06: a row of bays stood in the hedge on Juzna P5)
  const lotRings = (osm.parking ?? []).filter((g) => Math.abs(polyArea(g.p)) > 40).map((g) => ({ p: g.p, box: ringBox(g.p) }));
  const onLot = (x: number, z: number): boolean => lotRings.some((q) => x > q.box[0] - 1 && x < q.box[2] + 1 && z > q.box[1] - 1 && z < q.box[3] + 1 && pointInRing(q.p, x, z));
  for (const g of osm.parks) {
    if (g.k === 'pitch' || Math.abs(polyArea(g.p)) < 200) continue;
    const sg = polyArea(g.p) >= 0 ? 1 : -1;
    for (let i = 0, n = g.p.length / 2; i < n; i++) {
      const j = (i + 1) % n, x0 = g.p[2 * i], z0 = g.p[2 * i + 1], dx = g.p[2 * j] - x0, dz = g.p[2 * j + 1] - z0, l = Math.hypot(dx, dz);
      if (l < 6 || hash(x0, z0) < 0.5 || plan.hedges.length > 420) continue;
      const nx = -dz / l * sg, nz = dx / l * sg, gap = 1.25;
      for (let s = 0.8; s < l - 0.8; s += gap) {
        const x = x0 + dx / l * s + nx * 0.55, z = z0 + dz / l * s + nz * 0.55, rot = Math.atan2(dx, dz) + Math.PI / 2;
        if (bbIn(x, z, 10) && !clearPlaza(x, z) && pointInRing(g.p, x, z) && !onLot(x, z) && place('hedge', x, z, rot)) plan.hedges.push([x, z, rot, 0.85 + hash(x, z) * 0.3]);
      }
    }
  }
  for (const g of osm.parks) {   // flower beds: a few per bigger park, away from the trees
    if (g.k === 'pitch' || g.k === 'wood' || Math.abs(polyArea(g.p)) < 250) continue;
    const [x0, z0, x1, z1] = ringBox(g.p); let got = 0;
    for (let k = 0; k < 60 && got < 2 && plan.beds.length < 36; k++) {
      const x = x0 + hash(k, x0) * (x1 - x0), z = z0 + hash(z0, k) * (z1 - z0), r = hash(x, z) * Math.PI;
      if (!bbIn(x, z, 12) || clearPlaza(x, z)) continue;
      const ok = [[2.2, 0], [-2.2, 0], [0, 1.2], [0, -1.2]].every(([u, v]) => pointInRing(g.p, x + u * Math.cos(r) + v * Math.sin(r), z - u * Math.sin(r) + v * Math.cos(r)));
      if (!ok || plan.trees.some((q) => Math.hypot(q[0] - x, q[1] - z) < 3.2) || plan.beds.some((q) => Math.hypot(q[0] - x, q[1] - z) < 8)) continue;
      if (solidFree('bed', x, z, r, undefined, boxRing(x, z, 1.8, 0.85, r))) { plan.beds.push([x, z, r, 3.6, 1.7]); got++; }
    }
  }

  // ── street lights and parked cars along the streets ──
  // S0007 05: on a road-plan plot every parked car stands in a bay of the plan (lot bays in the car parks, kerb bays beside the streets), placed before the lamps
  if (roads) {
    const pk = planParking(osm, roads, { free: (ring, x, z) => bbIn(x, z, 8) && !clearPlaza(x, z) && !hits(site, { kind: 'carStreet', x, z, ring }).length, far: opts.lots });
    roads.bays = pk.bays; roads.carParks = pk.carParks;
    // a bay has its own asphalt: a hedge lump of a park edge it covers goes (stalls along an aisle beside a park, kerb bays on a verge)
    const bayRings = pk.bays.map((b) => ({ x: b.x, z: b.z, r: boxRing(b.x, b.z, b.w / 2 + 0.3, b.l / 2 + 0.3, b.rot) }));
    plan.hedges = plan.hedges.filter(([x, z]) => !bayRings.some((b) => Math.abs(b.x - x) < 4 && Math.abs(b.z - z) < 4 && pointInRing(b.r, x, z)));
    for (const b of pk.bays) if (!b.life && solidFree('carStreet', b.x, b.z, b.rot, undefined, boxRing(b.x, b.z, b.w / 2 - 0.3, b.l / 2 - 0.3, b.rot))) { plan.cars.push([b.x, 0.074, b.z, b.rot]); plan.carKinds.push('lot'); }
  }
  let carN = 0;
  osm.roads.forEach((r, ri) => {
    if (r.k !== 'main' && r.k !== 'street') return;
    const gap = r.k === 'main' ? 30 : 46;
    let acc = 6;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const x0 = r.p[i], z0 = r.p[i + 1], dx = r.p[i + 2] - x0, dz = r.p[i + 3] - z0, l = Math.hypot(dx, dz);
      if (l < 1) continue;
      const tx = dx / l, tz = dz / l, nx = -tz, nz = tx, rot = Math.atan2(tx, tz);
      for (let s = acc; s < l; s += gap) {
        const x = x0 + tx * s, z = z0 + tz * s, side = (Math.floor(x * 7 + z * 3) & 1) ? 1 : -1, off = r.w / 2 + (profiled(r) ? WALK_OFF + 0.3 : 1.2);   // on the sidewalk, beyond kerb and bike lane (S0004 18)
        const lx = x + nx * off * side, lz = z + nz * off * side;
        if (plan.lamps.length < (opts.tile ? 1e3 : 40) && bbIn(lx, lz, 8) && !clearPlaza(lx, lz) && solidFree('lamp', lx, lz)) plan.lamps.push([lx, 0.03, lz, Math.atan2(-nx * side, -nz * side)]);
        const t = hash(x, z);
        if (!roads && t < 0.7 && carN < 120 && r.w >= 5.5) {
          const cx = x + tx * 9 - nx * (r.w / 2 - 1.3) * side, cz = z + tz * 9 - nz * (r.w / 2 - 1.3) * side, crot = rot + (t < 0.27 ? 0 : Math.PI);
          if (bbIn(cx, cz, 8) && !clearPlaza(cx, cz) && solidFree('carStreet', cx, cz, crot, ri)) { plan.cars.push([cx, 0.04, cz, crot]); plan.carKinds.push('street'); carN++; }
        }
      }
      acc = ((acc - l) % gap + gap) % gap;
    }
  });
  // parked cars in car parks and street-side parking bays (wide lots, single-row perpendicular/echelon strips, narrow parallel strips)
  if (!roads) planLotCars(osm, site, plan, bbIn, clearPlaza, solidFree);
  const order = plan.cars.map((_, i) => i).sort((a, b) => Math.hypot(plan.cars[a][0], plan.cars[a][2]) - Math.hypot(plan.cars[b][0], plan.cars[b][2]));
  plan.cars = order.map((i) => plan.cars[i]); plan.carKinds = order.map((i) => plan.carKinds[i]);

  planWalkRoutes(osm, plan);
  planStreetLife(osm, plan, bbIn, clearPlaza, solidFree, opts.hide, opts.tile);
  planStreetTrees(osm, plan, bbIn, clearPlaza, solidFree);
  planRoutes(osm, plan);
  plan.surface = streetSurface(plan); plan.detail.kerbs = plan.surface.kerbs;      // S0029: the kerbs follow the outline of the asphalt as it is drawn
  return plan;
}

/** Places parked cars inside OSM `amenity=parking` polygons (wide car parks, single-row street-side bays, and narrow parallel strips). */
function planLotCars(osm: OsmExtract, site: Site, plan: Plan, bbIn: (x: number, z: number, m?: number) => boolean, clearPlaza: (x: number, z: number) => boolean,
  solidFree: (kind: Kind, x: number, z: number, rot?: number, own?: number, ring?: Ring) => boolean): void {
  for (const g of osm.parking || []) {
    if (Math.abs(polyArea(g.p)) <= 40) continue;
    const n = g.p.length / 2; let cx = 0, cz = 0, sxx = 0, szz = 0, sxz = 0;
    for (let i = 0; i < n; i++) { cx += g.p[2 * i]; cz += g.p[2 * i + 1]; } cx /= n; cz /= n;
    if (site.paved?.some((p) => pointInRing(p.r, cx, cz))) continue;
    for (let i = 0; i < n; i++) { const dx = g.p[2 * i] - cx, dz = g.p[2 * i + 1] - cz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
    const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), ux = Math.cos(th), uz = Math.sin(th), vx = -uz, vz = ux;
    const uv: [number, number][] = []; let u0 = 1e9, u1 = -1e9;
    for (let i = 0; i < n; i++) { const dx = g.p[2 * i] - cx, dz = g.p[2 * i + 1] - cz, u = dx * ux + dz * uz, v = dx * vx + dz * vz; uv.push([u, v]); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
    const tryPut = (x: number, z: number, crot: number, allowBayEdge = false): boolean => {
      if (!bbIn(x, z, 8) || clearPlaza(x, z) || !pointInRing(g.p, x, z)) return false;
      const lotMargin = [[0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85]].every(([dx, dz]) => pointInRing(g.p, x + dx, z + dz));
      if (lotMargin && solidFree('carLot', x, z, crot)) { plan.cars.push([x, 0.074, z, crot]); plan.carKinds.push('lot'); return true; }
      if (!allowBayEdge || site.carriage.some((s) => pointLine(x, z, s.p) < s.w / 2 - 0.35)) return false;
      if (!solidFree('carStreet', x, z, crot)) return false;
      plan.cars.push([x, 0.04, z, crot]); plan.carKinds.push('street'); return true;
    };
    const sliceAt = (u: number): { va: number; vb: number; tx: number; tz: number }[] => {
      const hitsV: { v: number; tx: number; tz: number; len: number }[] = [];
      for (let i = 0; i < n; i++) {
        const [au, av] = uv[i], [bu, bv] = uv[(i + 1) % n];
        if ((au <= u && bu > u) || (bu <= u && au > u)) {
          const t = (u - au) / (bu - au), v = av + t * (bv - av);
          let dx = g.p[2 * ((i + 1) % n)] - g.p[2 * i], dz = g.p[2 * ((i + 1) % n) + 1] - g.p[2 * i + 1];
          const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
          if (dx * ux + dz * uz < 0) { dx = -dx; dz = -dz; }
          hitsV.push({ v, tx: dx, tz: dz, len });
        }
      }
      hitsV.sort((a, b) => a.v - b.v);
      const out: { va: number; vb: number; tx: number; tz: number }[] = [];
      for (let i = 0; i + 1 < hitsV.length; i += 2) {
        const a = hitsV[i], b = hitsV[i + 1], pick = a.len >= b.len ? a : b;
        out.push({ va: a.v, vb: b.v, tx: pick.tx, tz: pick.tz });
      }
      return out;
    };
    for (let u = u0 + 1.5; u < u1 - 1.5; u += 2.65) {
      for (const { va, vb, tx, tz } of sliceAt(u)) {
        const vw = vb - va; if (vw < 1.9) continue;
        const vm = (va + vb) / 2, nx = -tz, nz = tx, flip = hash(u * 1.7, vm * 0.9) < 0.5 ? 0 : Math.PI;
        if (vw >= 10.5) {
          const rows: number[] = []; for (let v = va + 2.5; v < vb - 2.4; v += 5.3) rows.push(v);
          if (vw < 13 && rows.length === 1) rows.push(vb - 2.5);
          for (const v of rows) {
            const x = cx + ux * u + vx * v, z = cz + uz * u + vz * v;
            if (hash(x * 1.3, z * 0.7) > 0.80) continue;
            if ([[1.2, 0], [-1.2, 0], [0, 2.4], [0, -2.4]].every(([a, b]) => pointInRing(g.p, x + tx * a + nx * b, z + tz * a + nz * b))) {
              tryPut(x, z, Math.atan2(nx, nz) + flip);
            }
          }
        } else if (vw >= 3.6) {
          if (hash(u * 1.3, vm * 0.7) > 0.84) continue;
          const inLot = (x: number, z: number, crot: number): boolean => {
            const c = Math.cos(crot), s = Math.sin(crot);
            return [[-0.8, -1.85], [0.8, -1.85], [0.8, 1.85], [-0.8, 1.85]].every(([lx, lz]) => pointInRing(g.p, x + lx * c + lz * s, z - lx * s + lz * c));
          };
          const tryModes = (rots: number[], dvs: number[], checkBody: boolean, allowEdge = false): boolean => {
            for (const crot of rots) for (const dv of dvs) {
              const x = cx + ux * u + vx * (vm + dv), z = cz + uz * u + vz * (vm + dv);
              if (checkBody && !inLot(x, z, crot)) continue;
              if (tryPut(x, z, crot, allowEdge)) return true;
            }
            return false;
          };
          const perp = Math.atan2(nx, nz) + flip, par = Math.atan2(tx, tz) + flip;
          if (!tryModes([perp], [0, 0.5, -0.5, 1.0, -1.0], true)) {
            if (!tryModes([par - 0.46, par + 0.46], [0, 0.4, -0.4, 0.8, -0.8], true, vw < 5.5)) {
              tryModes([par], [0, 0.4, -0.4, 0.8, -0.8], true, vw < 5.5);
            }
          }
        } else {
          if (hash(u * 1.3, vm * 0.7) > 0.85) continue;
          const par = Math.atan2(tx, tz) + flip;
          let placed = false;
          for (const dv of [0, 0.35, -0.35, 0.65, -0.65, 0.9, -0.9]) {
            if (tryPut(cx + ux * u + vx * (vm + dv), cz + uz * u + vz * (vm + dv), par, false)) { placed = true; break; }
          }
          if (!placed) for (const dv of [0, 0.35, -0.35, 0.65, -0.65, 0.9, -0.9]) {
            if (tryPut(cx + ux * u + vx * (vm + dv), cz + uz * u + vz * (vm + dv), par, true)) break;
          }
        }
      }
    }
  }
}

/** Places avenue tree lines along Rastislavova and Vojvodska verges (both sides, keeping clear of roads, footways, bike lanes, stops, signs, and cars). */
function planStreetTrees(osm: OsmExtract, plan: Plan, bbIn: (x: number, z: number, m?: number) => boolean, clearPlaza: (x: number, z: number) => boolean,
  solidFree: (kind: Kind, x: number, z: number, rot?: number, own?: number, ring?: Ring) => boolean): void {
  const stops = osm.busStops || [];
  for (const r of osm.roads) {
    if (!r.n || !/Rastislavova|Vojvodsk/i.test(r.n) || lineLen(r.p) < 10) continue;
    let acc = 5.5;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const x0 = r.p[i], z0 = r.p[i + 1], dx = r.p[i + 2] - x0, dz = r.p[i + 3] - z0, l = Math.hypot(dx, dz);
      if (l < 1) continue;
      const tx = dx / l, tz = dz / l, nx = -tz, nz = tx;
      for (let s = acc; s < l; s += 10.5) {
        const px = x0 + tx * s, pz = z0 + tz * s;
        for (const side of [-1, 1]) {
          for (const d of [3.6, 4.4, 5.4, 6.6, 8.0, 9.5]) {
            const off = r.w / 2 + d, x = px + nx * off * side, z = pz + nz * off * side;
            if (!bbIn(x, z, 10) || clearPlaza(x, z)) continue;
            if (stops.some((b) => Math.hypot(b.p[0] - x, b.p[1] - z) < 5)) continue;
            if (plan.trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 5.5)) continue;
            if (solidFree('tree', x, z)) { plan.trees.push([x, z, 0.88 + hash(x, z) * 0.52, [0, 0, 1, 2][Math.floor(hash(z, x) * 4)]]); break; }
          }
        }
      }
      acc = ((acc - l) % 10.5 + 10.5) % 10.5;
    }
  }
}

// ── street profile (S0004 18) ──
// From the centre of a main road outwards: the tram bed in the middle (the rails of the extract), the car lanes of each carriageway, a kerb (street-detail),
// a bike lane, a sidewalk. A road without tram has no bed; a street without a bike tag has no bike lane (main roads always have one), but all of them have a sidewalk.
// The lane and the sidewalk are only planned where OpenStreetMap does not already draw a cycleway / footway beside the road, and are cut at houses, crossings,
// other carriageways, track beds and the median between the two carriageways of a divided road.
// a main road: tagged main, or a street wide enough for several lanes (the carriageways of Kosice's boulevards are streets 10-14 m wide), or a street with a tagged bike lane
const profiled = (r: OsmRoad): boolean => r.k === 'main' || (r.k === 'street' && (r.bike === 1 || r.w >= 9));
export const PROFILE = { kerb: 0.15, bike: 1.5, walk: 2.2, gap: 0.05 };
const BIKE_OFF = PROFILE.kerb + PROFILE.bike / 2, WALK_OFF = PROFILE.kerb + PROFILE.bike + PROFILE.gap + PROFILE.walk / 2;   // from the carriageway edge to the centre line of the lane / of the sidewalk
const ribbonRing = (p: Line, w: number): Ring => { const l = offsetLine(p, w / 2), r = offsetLine(p, -w / 2), out = l.slice(); for (let i = r.length - 2; i >= 0; i -= 2) out.push(r[i], r[i + 1]); return out; };
// S0015 05: a point more than `reach` (and a micrometre) outside a line's box is further than `reach` from the line: the exact test can be skipped
const farFrom = (b: Box4, x: number, z: number, reach: number): boolean => { const m = reach + 1e-6; return x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m; };
const nearestDir = (x: number, z: number, p: Line): { d: number; tx: number; tz: number } => {
  let best = { d: Infinity, tx: 0, tz: 0 };
  for (let i = 0; i + 3 < p.length; i += 2) { const d = pointSeg(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]); if (d < best.d) { const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1; best = { d, tx: (p[i + 2] - p[i]) / l, tz: (p[i + 3] - p[i + 1]) / l }; } }
  return best;
};
// the runs of a polyline whose samples (every 2 m) pass `ok`
function keepRuns(p: Line, ok: (x: number, z: number) => boolean, minLen: number): Line[] {
  const out: Line[] = []; let cur: Line = [];
  const flush = (): void => { if (cur.length >= 4 && lineLen(cur) >= minLen) out.push(cur); cur = []; };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), k = Math.max(1, Math.ceil(l / 2));
    for (let s = 0; s <= k; s++) { const x = p[i] + (p[i + 2] - p[i]) * s / k, z = p[i + 1] + (p[i + 3] - p[i + 1]) * s / k; if (ok(x, z)) { if (!(cur.length >= 2 && Math.hypot(cur[cur.length - 2] - x, cur[cur.length - 1] - z) < 1e-6)) cur.push(x, z); } else flush(); }
  }
  flush(); return out;
}

/** S0007 01: the signalled junctions of a road plan as `planCrossings` takes them: every arm with a stop line, its phase group and its nearest zebra. */
function givenSignals(roads: RoadPlan): GivenCrossings['junctions'] {
  return roads.junctions.flatMap((j, ji) => j.signal ? [{ x: j.x, z: j.z, cluster: j.cluster, arms: j.arms.flatMap((a, ai) => {
    if (a.stop === undefined || a.sx === undefined || a.sz === undefined) return [];
    const zb = roads.crossings.filter((c) => c.kind === 'zebra' && c.junction === ji && c.arm === ai).sort((p, q) => Math.abs(p.s - a.s) - Math.abs(q.s - a.s))[0];
    return [{ tx: a.tx, tz: a.tz, w: a.w, stop: a.stop, sx: a.sx, sz: a.sz, group: a.group, ...(zb ? { zebra: { x: zb.x, z: zb.z, rot: zb.rot, w: zb.w } } : {}) }];
  }) }] : []);
}

/** S0007 01: the zebras, stop lines and lines of a road plan as the detail the renderer draws (dashed lines as their dashes, every line in straight pieces). Only the stop lines
 *  of the junctions that got a signal are drawn. */
function roadPaint(roads: RoadPlan, d: Detail): void {
  d.zebras = roads.crossings.filter((c) => c.kind === 'zebra').map((c) => ({ x: c.x, z: c.z, rot: c.rot, w: c.w }));
  d.stopLines = roads.stopLines.filter((s) => { const j = roads.junctions[s.junction]; return d.lights.some((l) => Math.abs(l.x - j.x) < 0.3 && Math.abs(l.z - j.z) < 0.3); }).map((s) => ({ x: s.x, z: s.z, rot: s.rot, w: s.w }));
  d.dashes = [];
  for (const m of roads.markings) for (const q of dashPieces(m)) for (let i = 0; i + 3 < q.length; i += 2) if (Math.hypot(q[i + 2] - q[i], q[i + 3] - q[i + 1]) > 1e-3) d.dashes.push([q[i], q[i + 1], q[i + 2], q[i + 3]]);
}

function planBikes(osm: OsmExtract, plan: Plan, crossings: Ring[] = [], poles: Ring[] = [], roads: RoadPlan | null = null): void {   // poles: the traffic lights the lanes now pass (they stand beside the kerb); roads: the road plan's bike strips are the lanes (S0007 01)
  const { site } = plan, lenOf = lineLen;
  const carriage = osm.roads.map((r, i) => ({ r, i })).filter(({ r }) => r.k === 'main' || r.k === 'street' || r.k === 'lane');
  const rings = new Map<number, Ring>(carriage.map(({ r, i }) => [i, ribbonRing(r.p, r.w)]));
  const baseObs = [...site.buildings.map((b) => ({ r: b.r, box: b.box })), ...site.landmarks.map((b) => ({ r: b.r, box: b.box })), ...site.basins, ...site.river, ...crossings.map((r) => ({ r, box: ringBox(r) }))];
  const bedObs = (osm.rails || []).map((rl) => { const r = ribbonRing(rl.p, BED_W + 0.6); return { r, box: ringBox(r) }; });
  const cycleways = osm.roads.filter((r) => r.bike === 2 && (r.k === 'path' || r.k === 'walk')).map((r) => ({ ...r, box: ringBox(r.p) }));
  const footways = osm.roads.filter((r) => (r.k === 'path' || r.k === 'walk') && r.bike !== 2).map((r) => ({ ...r, box: ringBox(r.p) }));
  const railBoxed = (osm.rails || []).map((rl) => ({ p: rl.p, box: ringBox(rl.p) }));
  // obstacles for one side of one road: houses, water, crossings, the other carriageways and the track beds
  const poleObs = poles.map((r) => ({ r, box: ringBox(r) }));
  const obstaclesFor = (ri: number, withPoles: boolean) => [...baseObs, ...(withPoles ? poleObs : []), ...bedObs, ...carriage.filter(({ i }) => i !== ri).map(({ i }) => ({ r: rings.get(i)!, box: ringBox(rings.get(i)!) }))];
  const add = (p: Line, w: number, cycleway: boolean, route: boolean, obstacles = baseObs): void => {
    for (const q of lineOutside(p, obstacles, w / 2 + 0.3, 8)) {
      plan.bikeLanes.push({ p: q, w, cycleway }); site.bikes.push(strip(q, w, plan.bikeLanes.length));
      if (route) plan.bikeRoutes.push({ p: q, len: lenOf(q), d: dOf(q) });
    }
  };
  if (roads) for (const b of roads.bikes) { plan.bikeLanes.push({ p: b.p, w: b.w, cycleway: b.cycleway, ...(b.ow ? { ow: true } : {}) }); plan.bikeRoutes.push({ p: b.p, len: lenOf(b.p), d: dOf(b.p) }); }      // (already in site.bikes)
  else for (const r of osm.roads) if (r.bike === 2 && lenOf(r.p) >= 20) add(r.p, r.w, true, true);
  // which streets get a bike lane outside the kerb: main roads, the ones tagged, and (so a small extract is not bare) the nearest few wide streets
  const withLane = new Set<number>(carriage.filter(({ r }) => profiled(r) && lenOf(r.p) > 40).map(({ i }) => i));
  if (withLane.size < 5) {
    const extra = carriage.filter(({ r }) => r.k === 'street' && !r.bike && r.w >= 7 && lenOf(r.p) > 70).map(({ r, i }) => ({ i, d: dOf(r.p) })).filter((o) => o.d > 22 && o.d < 190).sort((a, b) => a.d - b.d);
    for (const o of extra.slice(0, 5 - withLane.size)) withLane.add(o.i);
  }
  let routes = 0;
  for (const { r, i } of carriage) {
    if (r.k === 'lane' || lenOf(r.p) < 20) continue;
    const others = carriage.filter((o) => o.i !== i && o.r.k !== 'lane').map((o) => ({ ...o.r, box: ringBox(o.r.p) }));
    for (const side of [1, -1]) {
      // the median of a divided road (another carriageway runs alongside, nearer than 12 m beyond its edge) and a tram bed beside the lane: not here
      const inner = (x: number, z: number): boolean => {
        for (const o of others) { if (farFrom(o.box, x, z, o.w / 2 + 12)) continue; const n = nearestDir(x, z, o.p); if (n.d < o.w / 2 + 12) { const tn = nearestDir(x, z, r.p); if (Math.abs(n.tx * tn.tx + n.tz * tn.tz) > 0.9) return true; } }
        return railBoxed.some((rl) => !farFrom(rl.box, x, z, BED_W / 2 + 2.5) && pointLine(x, z, rl.p) < BED_W / 2 + 2.5);
      };
      const orient = (q: Line): Line => { if (side > 0) return q; const o: number[] = []; for (let k = q.length - 2; k >= 0; k -= 2) o.push(q[k], q[k + 1]); return o; };
      const rl = roadLine(r.p, r.w), lanePath = offsetLine(rl, side * (r.w / 2 + BIKE_OFF)), walkPath = offsetLine(rl, side * (r.w / 2 + WALK_OFF));   // from the rounded street line: lane, sidewalk and kerb bend with the cars
      const obstacles = obstaclesFor(i, true), walkObstacles = obstaclesFor(i, false);
      if (withLane.has(i) && !roads) {
        const free = (x: number, z: number): boolean => !inner(x, z) && !cycleways.some((c) => !farFrom(c.box, x, z, c.w / 2 + PROFILE.bike) && pointLine(x, z, c.p) < c.w / 2 + PROFILE.bike);
        for (const q of keepRuns(lanePath, free, 8)) add(orient(q), PROFILE.bike, false, routes++ < 4, obstacles);
      }
      // sidewalk: not where a drawn footway or cycleway already runs beside the road
      const bare = (x: number, z: number): boolean => !inner(x, z) && !footways.some((c) => !farFrom(c.box, x, z, c.w / 2 + PROFILE.walk / 2 + 0.5) && pointLine(x, z, c.p) < c.w / 2 + PROFILE.walk / 2 + 0.5) && !cycleways.some((c) => !farFrom(c.box, x, z, c.w / 2 + PROFILE.walk / 2) && pointLine(x, z, c.p) < c.w / 2 + PROFILE.walk / 2);
      for (const q0 of keepRuns(walkPath, bare, 8)) for (const q of lineOutside(q0, walkObstacles, PROFILE.walk / 2 + 0.3, 8)) { plan.walks.push({ p: q, w: PROFILE.walk }); site.foot.push({ ...strip(q, PROFILE.walk, 1000 + plan.walks.length), walk: true }); }
    }
  }
  plan.bikeRoutes = chainRoutes(plan, [...baseObs, { r: padRing(site.pad), box: ringBox(padRing(site.pad)) }]);
}

/** Lane pieces that follow each other (the end of one within `reach` metres of the start of the next, the bridge between them not through a house, landmark, water or the site, and
 *  no sharper than 50 degrees) become one route: a cyclist rides on over a crossing or a gap instead of leaving at the end of a piece and coming in again at the start (S0006 21).
 *  A chain whose end meets its own start is a loop (`loop`). Only chains that hold a piece planned as a route are routes. */
export function chainRoutes(plan: Pick<Plan, 'bikeLanes' | 'bikeRoutes'>, obstacles: Obs[], reach = 8): { p: Line; len: number; d: number; loop?: boolean }[] {
  const routed = new Set(plan.bikeRoutes.map((r) => r.p)), pieces = plan.bikeLanes.map((l) => ({ p: l.p, used: false })), out: { p: Line; len: number; d: number; loop?: boolean }[] = [];
  const clear = (ax: number, az: number, bx: number, bz: number): boolean => {
    const l = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(l / 0.4));
    for (let s = 0; s <= k; s++) { const x = ax + (bx - ax) * s / k, z = az + (bz - az) * s / k; for (const o of obstacles) if (x > o.box[0] && x < o.box[2] && z > o.box[1] && z < o.box[3] && pointInRing(o.r, x, z)) return false; }
    return true;
  };
  const dir = (p: Line, atEnd: boolean): [number, number] => { const n = p.length; const dx = atEnd ? p[n - 2] - p[n - 4] : p[2] - p[0], dz = atEnd ? p[n - 1] - p[n - 3] : p[3] - p[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
  const COS = Math.cos(50 * Math.PI / 180);
  for (const a of pieces) {
    if (a.used || a.p.length < 4) continue;
    a.used = true; let chain = a.p.slice(), any = routed.has(a.p), loop = false;
    for (let guard = 0; guard < 40; guard++) {
      const ex = chain[chain.length - 2], ez = chain[chain.length - 1], [tx, tz] = dir(chain, true);
      const sx = chain[0], sz = chain[1];
      if (chain.length > 8 && Math.hypot(ex - sx, ez - sz) < reach && clear(ex, ez, sx, sz)) { const [bx, bz] = dir(chain, false), dx = sx - ex, dz = sz - ez, l = Math.hypot(dx, dz); if (l < 0.01 || ((dx / l) * tx + (dz / l) * tz > COS && tx * bx + tz * bz > COS)) { loop = true; chain.push(sx, sz); break; } }
      let best: { b: typeof pieces[number]; d: number } | null = null;
      for (const b of pieces) {
        if (b.used || b.p.length < 4) continue;
        const d = Math.hypot(b.p[0] - ex, b.p[1] - ez); if (d > reach || (best && d >= best.d)) continue;
        const [ux, uz] = dir(b.p, false), dx = b.p[0] - ex, dz = b.p[1] - ez, l = Math.hypot(dx, dz);
        if (tx * ux + tz * uz < COS || (l > 0.05 && (dx / l) * tx + (dz / l) * tz < COS) || !clear(ex, ez, b.p[0], b.p[1])) continue;
        best = { b, d };
      }
      if (!best) break;
      best.b.used = true; any ||= routed.has(best.b.p); chain = chain.concat(best.d < 0.05 ? best.b.p.slice(2) : best.b.p);
    }
    if (any) out.push({ p: chain, len: lineLength(chain), d: dOf(chain), ...(loop ? { loop: true } : {}) });
  }
  return out;
}
const padRing = (pad?: Box4): Ring => { const P = padBox(pad); return boxRing((P[0] + P[2]) / 2, (P[1] + P[3]) / 2, (P[2] - P[0]) / 2, (P[3] - P[1]) / 2, 0); };

// ── tram lines: beds, poles, platforms ──
/** Junction asphalt (S0006 38): the fillets and tapers of `junctionFills`, the kerbs that follow them instead of the straight pieces they replace, no paint inside. */
function applyFills(plan: Plan, bbIn: (x: number, z: number, m?: number) => boolean, clearPlaza: (x: number, z: number) => boolean): void {
  const P = padBox(plan.site.pad), inPad = (x: number, z: number, g = 0): boolean => x > P[0] - g && x < P[2] + g && z > P[1] - g && z < P[3] + g;
  const fills = junctionFills(plan.osm.roads, plan.osm.half).filter((f) => { for (let i = 0; i < f.ring.length; i += 2) if (!bbIn(f.ring[i], f.ring[i + 1], 4) || clearPlaza(f.ring[i], f.ring[i + 1]) || inPad(f.ring[i], f.ring[i + 1], 1)) return false; return true; });
  const d = plan.detail, bedHit = (f: { ring: Ring }): boolean => { for (let i = 0; i < f.ring.length; i += 2) for (const s of plan.site.tram) if (pointLine(f.ring[i], f.ring[i + 1], s.p) < s.w / 2 + 0.5) return true; return false; };
  for (const f of fills) if (bedHit(f)) { f.kerb = []; f.purge = []; }       // a track bed lies in the corner: the asphalt stays (no bare ground between the ribbons), the kerb does not
  const boxes = fills.map((f) => ringBox(f.ring));
  const near = (f: { ring: Ring; purge: number[][] }, b: Box4, x: number, z: number): boolean => {
    if (x < b[0] - 0.3 || x > b[2] + 0.3 || z < b[1] - 0.3 || z > b[3] + 0.3) return false;
    if (pointInRing(f.ring, x, z)) return true;
    for (const q of f.purge) if (pointSeg(x, z, q[0], q[1], q[2], q[3]) < 0.25) return true;
    return false;
  };
  d.kerbs = d.kerbs.filter((k) => !fills.some((f, i) => near(f, boxes[i], (k[0] + k[2]) / 2, (k[1] + k[3]) / 2)));
  if (!plan.roads) d.dashes = d.dashes.filter((k) => !fills.some((f, i) => near({ ring: f.ring, purge: [] }, boxes[i], (k[0] + k[2]) / 2, (k[1] + k[3]) / 2)));      // a road plan's lines already end at the junction mouths
  for (const f of fills) for (const k of f.kerb) {
    const l = Math.hypot(k[2] - k[0], k[3] - k[1]), n = Math.max(1, Math.ceil(l / 1.5));
    for (let j = 0; j < n; j++) d.kerbs.push([k[0] + (k[2] - k[0]) * j / n, k[1] + (k[3] - k[1]) * j / n, k[0] + (k[2] - k[0]) * (j + 1) / n, k[1] + (k[3] - k[1]) * (j + 1) / n]);
  }
  plan.fills = fills.map((f) => f.ring);
  for (const r of medianFills(plan.osm.roads, plan.site.tram.map((t) => t.p), plan.osm.half)) {
    let ok = true;
    for (let i = 0; i < r.length; i += 2) if (!bbIn(r[i], r[i + 1], 4) || clearPlaza(r[i], r[i + 1]) || inPad(r[i], r[i + 1], 1)) { ok = false; break; }
    if (ok) plan.fills.push(r);
  }
}

/** S0033 03: no pavement ends in the middle of a lawn (js/core/walk-ends.ts): the planned sidewalks are joined, cut back or left out, and bits of paving take the other ends to their wall, street or pavement. */
function joinWalks(plan: Plan, keep: Pick<Ground, 'edge' | 'line'>): void {
  const { osm, site } = plan, rings = (l: { r: Ring }[] = []) => l.map((o) => ringShape('r', o.r)), P = padBox(site.pad), c = SITE_CUT;
  const cars = osm.roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane'), foot = osm.roads.filter((r) => (r.k === 'walk' || r.k === 'path') && r.bike !== 2 && r.p.length >= 4), zebra = plan.detail.zebras;
  const got = joinPavements([...foot.map((r) => ({ p: roadLine(r.p, r.w, false), w: r.w, made: false })), ...plan.walks.map((w) => ({ ...w, made: true }))], {
    road: insideTester([...cars.map((r) => ribbonShape('c', roadLine(r.p, r.w), r.w)), ...plan.fills.map((f) => ringShape('f', f)), ...(osm.parking ?? []).filter((g) => g.pk !== 'underground' && Math.abs(polyArea(g.p)) > 40).map((g) => ringShape('l', g.p))]),
    bed: insideTester((osm.rails ?? []).map((r) => ribbonShape('b', r.p, BED_W))), wall: insideTester([...rings(site.buildings), ...rings(walled(site.landmarks, site.open, site.courts)), ...site.towers.map((t) => ringShape('t', boxRing(t.x, t.z, t.r, t.r, 0)))]),
    water: insideTester([...rings(site.basins), ...rings(site.river)]), square: insideTester([...rings(site.paved), ...rings(site.courts)]), bike: insideTester(plan.bikeLanes.map((b) => ribbonShape('k', b.p, b.w))),
    zebra: (x, z) => zebra.some((q) => Math.hypot(q.x - x, q.z - z) < q.w / 2 + 5 && pointInRing(boxRing(q.x, q.z, q.w / 2 + ZEBRA_REACH, ZEBRA_DEPTH / 2 + 0.5, q.rot), x, z)), edge: (x, z) => keep.edge(x, z) || (x > P[0] - c && x < P[2] + c && z > P[1] - c && z < P[3] + c), line: keep.line,
  });
  plan.noWalks = new Set(foot.filter((_, i) => !got.ways[i]));
  plan.walks = [...got.ways.slice(foot.length).flatMap((q) => (q ? [{ p: q.p, w: q.w }] : []))];
  plan.walkEnds = got.joins;
  site.foot = [...site.foot.filter((s) => !s.walk), ...plan.walks.map((w, i) => ({ ...strip(w.p, w.w, 1001 + i), walk: true })), ...plan.walkEnds.map((w, i) => strip(w.p, w.w, 2001 + i))];
}

/** The footways and sidewalks that are drawn, off the asphalt (S0006 38). Cycleways (`bike === 2`) are drawn as red bike lanes, not cobble paths underneath. */
function planPaths(plan: Plan): void {
  const on = asphaltTester(plan.osm.roads, plan.fills, plan.tramBeds, plan.bedFills), out: { p: Line; w: number }[] = [];
  for (const r of plan.osm.roads) if ((r.k === 'walk' || r.k === 'path') && r.bike !== 2 && !plan.noWalks?.has(r)) for (const p of clipPath(roadLine(r.p, r.w, false), r.w, on)) out.push({ p, w: r.w });
  for (const w of [...plan.walks, ...(plan.walkEnds ?? [])]) for (const p of clipPath(w.p, w.w, on)) out.push({ p, w: w.w });
  plan.paths = out;
}

/** S0006 40: Hlavna. The old tracks lie between the middle strip and the bike lane; they are obstacles like a tram bed (nothing is planted on them) but they are not a tram line:
 *  no tram runs on them, no platform and no pole stands beside them. The pedestrian lanes become walking routes (`planRoutes`). S0007 09: the old tracks are the
 *  disused tram ways of OSM (`oldRails`, disused:railway=tram), none where OSM has none. */
function planOldTracks(osm: OsmExtract, plan: Plan): void {
  const { site } = plan, obs = [...site.buildings.map((b) => ({ r: b.r, box: b.box })), ...site.landmarks.map((b) => ({ r: b.r, box: b.box })), ...site.basins, ...site.river];
  const h = planHlavna(osm.roads, obs, [{ r: padRing(site.pad), box: ringBox(padRing(site.pad)) }]);
  const inRing = (x: number, z: number): boolean => Math.abs(x) <= osm.half && Math.abs(z) <= osm.half;
  plan.oldTracks = clipOldTracks((osm.oldRails ?? []).flatMap((r) => runsWhere(r.p, inRing, HLAVNA.minRun, 2)), osm.roads, obs, [{ r: padRing(site.pad), box: ringBox(padRing(site.pad)) }]);
  plan.hlavnaWalks = h.walks.flatMap((q) => runsWhere(q, inRing, HLAVNA.minRun, 2));
  plan.oldTracks.forEach((p, i) => site.tram.push(strip(p, BED_W, -1000 - i)));
}

function planTram(osm: OsmExtract, plan: Plan, bbIn: (x: number, z: number, m?: number) => boolean, free: (kind: Kind, x: number, z: number, rot?: number, own?: number, ring?: Ring) => boolean): (asphalt: (x: number, z: number) => boolean) => void {
  const { site } = plan;
  const lines = spreadTracks(joinWays((osm.rails || []).map((r) => r.p))).map(makeRoute).filter((r) => r.len > 12);
  plan.tramLines = lines;
  lines.forEach((r, li) => site.tram.push(strip(r.p, BED_W, -1 - li)));       // the id of a bed is -1 - its line: a platform ignores the bed it stands beside, never another one
  const roads = osm.roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane');
  const nearRoad = (x: number, z: number): boolean => roads.some((r) => pointLine(x, z, r.p) < r.w / 2 + 2.5);
  for (const r of lines) {
    let run: number[] = [], kind: boolean | null = null;
    const flush = (): void => { if (run.length >= 4) plan.tramBeds.push({ p: run, paved: !!kind }); run = []; };
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const k = nearRoad((r.p[i] + r.p[i + 2]) / 2, (r.p[i + 1] + r.p[i + 3]) / 2);
      if (kind !== null && k !== kind) flush();
      if (!run.length) run.push(r.p[i], r.p[i + 1]);
      run.push(r.p[i + 2], r.p[i + 3]); kind = k;
    }
    flush();
  }
  // poles on alternate sides every 36 m; a pole is dropped when its spot is taken (the line is never moved)
  lines.forEach((r) => {
    for (let s = 12, k = 0; s < r.len - 6; s += 36, k++) {
      const [x, z, dx, dz] = pointAt(r, s), side = k % 2 ? 1 : -1, px = x - dz * 2.4 * side, pz = z + dx * 2.4 * side;
      if (!bbIn(px, pz, 2) || (px > padBox(site.pad)[0] - 2 && px < padBox(site.pad)[2] + 2 && pz > padBox(site.pad)[1] - 2 && pz < padBox(site.pad)[3] + 2)) continue;
      if (free('pole', px, pz)) plan.poles.push([px, pz, Math.atan2(dz * side, -dx * side)]);
    }
  });
  // turnout aprons: fill triangular gaps between converging or parallel paved track beds (<= 5.2 m apart centre-to-centre) at OSM switches
  const pavedSample = (p: Line): [number, number][] => {
    const pts: [number, number][] = [];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, l = Math.hypot(dx, dz), k = Math.max(1, Math.ceil(l / 2));
      for (let s = 0; s < k; s++) pts.push([x0 + dx * s / k, z0 + dz * s / k]);
    }
    if (p.length >= 2) pts.push([p[p.length - 2], p[p.length - 1]]);
    return pts;
  };
  const pavedRuns = plan.tramBeds.filter((b) => b.paved && b.p.length >= 4).map((b) => ({ pts: pavedSample(b.p), box: ringBox(b.p) }));
  const P = padBox(site.pad), insideSiteObstacle = (x: number, z: number): boolean => !bbIn(x, z, 2) || (x > P[0] - 2 && x < P[2] + 2 && z > P[1] - 2 && z < P[3] + 2)
    || site.buildings.some((b) => x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && pointInRing(b.r, x, z))
    || (site.landmarks ?? []).some((b) => x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && pointInRing(b.r, x, z));
  for (let a = 0; a < pavedRuns.length; a++) {
    for (let b = a + 1; b < pavedRuns.length; b++) {
      const A = pavedRuns[a], B = pavedRuns[b];
      if (!boxHit(A.box, B.box, 6.6)) continue;
      // Only bridge pairs of paved track beds that come close (< 4.0 m) at a switch/parallel pair, filling diverging wedges up to 6.4 m without paving wide road islands
      let minPair = 1e9;
      for (const qa of A.pts) for (const qb of B.pts) { const d = Math.hypot(qa[0] - qb[0], qa[1] - qb[1]); if (d < minPair) minPair = d; }
      if (minPair > 4.0) continue;
      const nearB = (px: number, pz: number): { d: number; x: number; z: number } => {
        let best = 1e9, bx = 0, bz = 0;
        for (const q of B.pts) { const d = Math.hypot(q[0] - px, q[1] - pz); if (d < best) { best = d; bx = q[0]; bz = q[1]; } }
        return { d: best, x: bx, z: bz };
      };
      for (let i = 0; i + 1 < A.pts.length; i++) {
        const [ax0, az0] = A.pts[i], [ax1, az1] = A.pts[i + 1];
        const n0 = nearB(ax0, az0), n1 = nearB(ax1, az1);
        if (n0.d > 6.4 || n1.d > 6.4 || Math.max(n0.d, n1.d) < 1.1) continue;
        const bSpan = Math.hypot(n1.x - n0.x, n1.z - n0.z);
        if (bSpan > 6.5) continue;
        const mx = (ax0 + ax1 + n0.x + n1.x) / 4, mz = (az0 + az1 + n0.z + n1.z) / 4;
        if (insideSiteObstacle(mx, mz)) continue;
        if (bSpan < 0.08) { plan.bedFills.push([ax0, az0, ax1, az1, n0.x, n0.z]); continue; }
        const sameDir = (ax1 - ax0) * (n1.x - n0.x) + (az1 - az0) * (n1.z - n0.z) >= 0;
        plan.bedFills.push(sameDir ? [ax0, az0, ax1, az1, n1.x, n1.z, n0.x, n0.z] : [ax0, az0, ax1, az1, n0.x, n0.z, n1.x, n1.z]);
      }
    }
  }
  // stops: match each OSM stop point to its own track first (<= 2.2 m) so double-track corridors don't steal the wrong line's stop,
  // then fit the widest clean platform beside the track and completely outside carriageways, tram beds (own and other), and bike lanes.
  const stopsByLine: [number, number][][] = lines.map(() => []), extraStops: [number, number][] = [];
  for (const st of osm.stops || []) {
    let best = -1, bestD = Infinity;
    lines.forEach((r, li) => { const d = pointLine(st[0], st[1], r.p); if (d < bestD) { bestD = d; best = li; } });
    if (best >= 0 && bestD <= 2.2) stopsByLine[best].push(st); else extraStops.push(st);
  }
  lines.forEach((r, li) => {
    const owned = stopsByLine[li].length ? stopsByLine[li] : extraStops;
    for (const s0 of snapStops(r, owned, 16, 60)) {
      // prefer straight spots near s0; Vario LF2+ trams have doors on their right side (+1), so try +1 before -1
      let placed = false;
      for (const spec of PLATFORM_SPECS) {
        for (const shift of [0, 3, -3, 6, -6, 9, -9, 12, -12, 15, -15]) {
          const s = Math.max(8, Math.min(r.len - 8, s0 + shift));
          if (Math.abs(s - s0) > 15.5) continue;
          const a = pointAt(r, s - 7), b = pointAt(r, s + 7); if (a[2] * b[2] + a[3] * b[3] < Math.cos(10 * Math.PI / 180)) continue;
          const [x, z, dx, dz] = pointAt(r, s);
          for (const side of [1, -1] as (1 | -1)[]) {
            const nx = -dz * side, nz = dx * side, px = x + nx * spec.off, pz = z + nz * spec.off;
            if (plan.platforms.some((q) => Math.hypot(q.x - px, q.z - pz) < 15)) continue;
            const ring = platformRing(r, s, side, spec.off, spec.w, 7);
            if (!free('platform', px, pz, 0, undefined, ring)) continue;
            plan.platforms.push({ x: px, z: pz, r: 7, s, line: li, side, off: spec.off, w: spec.w });
            placed = true; break;
          }
          if (placed) break;
        }
        if (placed) break;
      }
    }
  });
  return (on) => {      // S0007 02: the gaps between paved beds and carriageways, paved once the junction fills are known (applyFills)
    const platformRings = plan.platforms.map((q) => platformRing(lines[q.line], q.s, q.side, q.off as number, q.w as number, q.r));
    plan.bedFills.push(...bedKerbFills(plan.tramBeds, roads.filter((r) => r.k === 'main' || r.k === 'street'), (x, z) => insideSiteObstacle(x, z) || platformRings.some((g) => pointInRing(g, x, z)), on));
  };
}

/** The strips of bare ground between a paved track bed and a carriageway beside it, narrower than KERB_GAP: quads from the bed edge to the carriageway edge (5 cm into each),
 *  every metre along the bed where a carriageway runs parallel beside it (S0007 02). `blocked`: no strip over a house, the site or a platform. */
export const KERB_GAP = 1.6;
export function bedKerbFills(beds: { p: Line; paved: boolean }[], roads: OsmRoad[], blocked: (x: number, z: number) => boolean, asphalt: (x: number, z: number) => boolean = () => false): Ring[] {
  const lines = roads.map((r) => ({ r, p: roadLine(r.p, r.w), box: ringBox(r.p) })), out: Ring[] = [];
  for (const b of beds) {
    if (!b.paved) continue;
    // samples every metre along the bed: centre, unit direction
    const pts: number[][] = [];
    for (let i = 0; i + 3 < b.p.length; i += 2) {
      const x0 = b.p[i], z0 = b.p[i + 1], dx = b.p[i + 2] - x0, dz = b.p[i + 3] - z0, l = Math.hypot(dx, dz); if (l < 1e-6) continue;
      const k = Math.max(1, Math.ceil(l)); for (let j = 0; j < k; j++) pts.push([x0 + dx * j / k, z0 + dz * j / k, dx / l, dz / l]);
      if (i + 4 >= b.p.length - 1) pts.push([b.p[i + 2], b.p[i + 3], dx / l, dz / l]);
    }
    for (const sg of [1, -1]) {
      // for each sample: the carriageway edge point beside it on this side, when the gap is narrow and the street runs along the bed
      const edge = pts.map(([x, z, tx, tz]) => {
        const nx = -tz * sg, nz = tx * sg; let best: { ex: number; ez: number; gap: number; ri: number } | null = null;
        lines.forEach((L, ri) => {
          const reach = BED_W / 2 + L.r.w / 2 + KERB_GAP; if (x < L.box[0] - reach || x > L.box[2] + reach || z < L.box[1] - reach || z > L.box[3] + reach) return;
          // the nearest point of this carriageway's line (a sample on the outside of a bend projects onto no segment, so the ends are clamped)
          const p = L.p; let qx = 0, qz = 0, d = Infinity, along = 0;
          for (let k = 0; k + 3 < p.length; k += 2) {
            const ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az, l2 = dx * dx + dz * dz; if (l2 < 1e-9) continue;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), cx = ax + dx * t, cz = az + dz * t, dd = Math.hypot(cx - x, cz - z);
            if (dd < d) { d = dd; qx = cx; qz = cz; along = Math.abs((dx * tx + dz * tz) / Math.sqrt(l2)); }
          }
          if (d === Infinity || (qx - x) * nx + (qz - z) * nz < 0.9 * d || along < 0.9) return;      // on this side, running along the bed
          const gap = d - L.r.w / 2 - BED_W / 2; if (gap < 0.03 || gap > KERB_GAP) return;
          if (!best || gap < best.gap) best = { ex: qx - (qx - x) / d * (L.r.w / 2 - 0.05), ez: qz - (qz - z) / d * (L.r.w / 2 - 0.05), gap, ri };
        });
        return best as { ex: number; ez: number; gap: number; ri: number } | null;
      });
      const quads: (Ring | null)[] = [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const A = edge[i], B = edge[i + 1]; quads.push(null); if (!A || !B || A.ri !== B.ri) continue;
        const [x0, z0, tx0, tz0] = pts[i], [x1, z1, tx1, tz1] = pts[i + 1], h = BED_W / 2 - 0.05;
        const q: Ring = [x0 - tz0 * sg * h, z0 + tx0 * sg * h, x1 - tz1 * sg * h, z1 + tx1 * sg * h, B.ex, B.ez, A.ex, A.ez];
        const mx = (q[0] + q[2] + q[4] + q[6]) / 4, mz = (q[1] + q[3] + q[5] + q[7]) / 4;
        const gx = (q[0] + q[2]) / 4 + (q[4] + q[6]) / 4, gz = (q[1] + q[3]) / 4 + (q[5] + q[7]) / 4;      // (the middle of the gap: bare ground, not asphalt of a junction corner)
        if (!blocked(mx, mz) && !blocked(q[4], q[5]) && !blocked(q[6], q[7]) && !asphalt(gx, gz)) quads[i] = q;
      }
      for (let i = 0; i < quads.length;) {          // runs of at least 3 m only (no loose teeth); where the street bends away the wider wedge stays ground, as an island
        let j = i; while (j < quads.length && quads[j]) j++;
        if (j - i >= 3) for (let k = i; k < j; k++) out.push(quads[k] as Ring);
        i = Math.max(j, i + 1);
      }
    }
  }
  return out;
}

// ── street furniture, shops, cafe terraces, musicians ──
function planStreetLife(osm: OsmExtract, plan: Plan, bbIn: (x: number, z: number, m?: number) => boolean, clearPlaza: (x: number, z: number) => boolean,
  free: (kind: Kind, x: number, z: number, rot?: number, own?: number, ring?: Ring) => boolean, hide?: Set<string> | null, tile = false): void {
  const { site } = plan;
  const Y = 0.05;
  const walks = osm.roads.filter((r) => (r.k === 'walk' || r.k === 'path') && !r.bike).map((r) => ({ r, d: dOf(r.p), len: lineLen(r.p) })).filter((o) => o.len > 25 && (tile || o.d < 200)).sort((a, b) => a.d - b.d);
  const KINDS = ['bench', 'bin', 'planter', 'bench', 'rack', 'bollard', 'bin', 'bench', 'planter'] as const;
  const { items, benches, sit, stand } = plan;
  let idx = 0, kiosks = 0;
  for (const { r } of walks) {
    if (!tile && items.bin.length + benches.length > 150) break;
    let acc = 8 + hash(r.p[0], r.p[1]) * 10;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const x0 = r.p[i], z0 = r.p[i + 1], dx = r.p[i + 2] - x0, dz = r.p[i + 3] - z0, l = Math.hypot(dx, dz); if (l < 1) continue;
      const tx = dx / l, tz = dz / l, nx = -tz, nz = tx;
      for (let s = acc; s < l; s += 17 + hash(s, idx) * 8) {
        const kind = KINDS[idx++ % KINDS.length], side = (idx & 1) ? 1 : -1, off = r.w / 2 + 0.9;
        const x = x0 + tx * s + nx * off * side, z = z0 + tz * s + nz * off * side;
        if (!bbIn(x, z, 10) || clearPlaza(x, z)) continue;
        const faceRoad = Math.atan2(nx * side, nz * side), th = Math.atan2(-tz, tx) + (side > 0 ? Math.PI : 0);
        const rot = kind === 'bench' ? th : kind === 'rack' ? Math.atan2(-tz, tx) : faceRoad;
        if (!free(kind, x, z, rot)) continue;
        if (kind === 'bench') {
          benches.push([x, Y, z, th]);
          if (hash(x, z) < 0.6) sit.push({ x: x + tx * 0.4, z: z + tz * 0.4, rot: th });
          if (hash(z, x) < 0.35) sit.push({ x: x - tx * 0.45, z: z - tz * 0.45, rot: th });
        } else items[kind].push([x, Y, z, rot]);
        if (kind === 'planter' && hash(x, z) < 0.5) stand.push({ x: x + nx * -side * 1.6, z: z + nz * -side * 1.6, rot: faceRoad + Math.PI, mate: true });
        if (kiosks < 4 && hash(z, x) < 0.06 && Math.hypot(x, z) > 20) {
          const kx = x + nx * side * 1.6, kz = z + nz * side * 1.6;
          if (free('kiosk', kx, kz, faceRoad + Math.PI)) { items.kiosk.push([kx, Y, kz, faceRoad + Math.PI]); stand.push({ x: kx - nx * side * 1.3 + tx * 1.4, z: kz - nz * side * 1.3 + tz * 1.4, rot: faceRoad + Math.PI, mate: true }); kiosks++; }
        }
      }
      acc = ((acc - l) % 20 + 20) % 20;
    }
  }
  // bollards around the basins, a few
  for (const b of site.basins) {
    for (let i = 0, n = b.r.length / 2; i < n; i += 3) {
      const x = b.r[2 * i], z = b.r[2 * i + 1], d = Math.hypot(x, z) || 1, bx = x + (x / d) * 0.8, bz = z + (z / d) * 0.8;
      if (!clearPlaza(bx, bz) && bbIn(bx, bz, 10) && items.bollard.length < 80 && free('bollard', bx, bz, 0)) items.bollard.push([bx, Y, bz, 0]);
    }
  }
  // bus stops: a shelter at every real stop of the extract (OSM highway=bus_stop / public_transport=platform), on the pavement with its front to the street
  // (S0005 09). The shelter centre keeps 0.2 m + its half depth from the carriageway edge; where the spot is taken it slides along the street and out.
  const carriage = osm.roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane');
  for (const b of osm.busStops || []) {
    const [px, pz] = b.p; let near: { d: number; qx: number; qz: number; w: number; tx: number; tz: number } | null = null;
    for (const r of carriage) for (let i = 0; i + 3 < r.p.length; i += 2) {
      const x0 = r.p[i], z0 = r.p[i + 1], dx = r.p[i + 2] - x0, dz = r.p[i + 3] - z0, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
      const qx = x0 + dx * t, qz = z0 + dz * t, d = Math.hypot(px - qx, pz - qz), l = Math.sqrt(l2);
      if (!near || d < near.d) near = { d, qx, qz, w: r.w, tx: dx / l, tz: dz / l };
    }
    if (!near || near.d > 30 || !bbIn(px, pz, 1)) continue;
    let ux = near.qx - px, uz = near.qz - pz; const ul = Math.hypot(ux, uz);
    if (ul < 0.5) { ux = -near.tz; uz = near.tx; } else { ux /= ul; uz /= ul; }          // toward the street (a post on the carriageway: toward its nearer side)
    const rot = Math.atan2(ux, uz), tx = near.tx, tz = near.tz, base = near.w / 2 + 1.25 + 0.0;
    let placed = false;
    for (const out of [0, 0.4, 0.9, 1.6, 2.2]) {
      for (const slide of [0, 2, -2, 4, -4, 6, -6, 9, -9, 12, -12]) {
        const x = near.qx - ux * (base + out) + tx * slide, z = near.qz - uz * (base + out) + tz * slide;
        if (clearPlaza(x, z) || !bbIn(x, z, 3) || !free('stop', x, z, rot)) continue;
        items.stop.push([x, Y, z, rot]); plan.busStops.push({ x, z, rot, name: b.n || '' }); placed = true; break;
      }
      if (placed) break;
    }
    if (!placed) plan.dropped['stop-real'] = (plan.dropped['stop-real'] || 0) + 1;
  }
  // bus stops and street signs on streets (no real stops in the extract: three made-up ones, as before)
  let stops = osm.busStops ? 3 : 0, signs = 0;
  for (const r of osm.roads.filter((q) => q.k === 'street' && q.w >= 6)) {
    const d = dOf(r.p); if (d < 25 || (!tile && d > 190)) continue;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const x0 = r.p[i], z0 = r.p[i + 1], dx = r.p[i + 2] - x0, dz = r.p[i + 3] - z0, l = Math.hypot(dx, dz); if (l < 30) continue;
      const tx = dx / l, tz = dz / l, nx = -tz, nz = tx, side = hash(x0, z0) < 0.5 ? 1 : -1, off = r.w / 2 + 2.2;
      const x = x0 + tx * l * 0.5 + nx * off * side, z = z0 + tz * l * 0.5 + nz * off * side;
      if (!bbIn(x, z, 10) || clearPlaza(x, z)) continue;
      if (stops < 3 && l > 45) {
        const rot = Math.atan2(nx * side, nz * side) + Math.PI;
        if (free('stop', x, z, rot)) { items.stop.push([x, Y, z, rot]); stops++; stand.push({ x: x - nx * side * 1.4, z: z - nz * side * 1.4, rot: Math.atan2(-nx * side, -nz * side), mate: false }); }
      } else if (tile || signs < 14) {
        const sx = x0 + tx * 3 + nx * (r.w / 2 + 0.6) * side, sz = z0 + tz * 3 + nz * (r.w / 2 + 0.6) * side, rot = Math.atan2(tx, tz);
        if (bbIn(sx, sz, 10) && !clearPlaza(sx, sz) && free('sign', sx, sz, rot)) { items.sign.push([sx, Y, sz, rot]); signs++; }
      }
    }
  }
  // shopfronts on the walls beside the streets (a street's side where a wall is within 9 m), cafe terraces in front of them (as on Hlavna in summer) and a street musician
  const taken = [...Object.values(items).flat(), ...benches].map((q) => [q[0], q[2]]);
  const clearOf = (x: number, z: number, m: number): boolean => taken.every(([a, b]) => Math.hypot(a - x, b - z) > m);
  // S0006 45: shop fronts on the ground floors of the old houses that face a street or a pedestrian way (invented names and signs are drawn by js/shopfronts.ts)
  plan.centre = isCentre(osm);
  plan.shops = planShopfronts(osm, site, frontageWays(osm, plan.hlavnaWalks), (o) => hits(site, o), plan.centre ? undefined : FEW_SHOPS, hide);
  for (const sh of plan.shops) plan.placed.push({ kind: 'shop', x: sh.x + sh.nx * 0.3, z: sh.z + sh.nz * 0.3, rot: sh.rot, ring: boxRing(sh.x + sh.nx * 0.3, sh.z + sh.nz * 0.3, sh.w / 2, 0.12, sh.rot) });
  const cand: { x: number; z: number; rot: number; d: number }[] = [];
  const probe = (x: number, z: number): boolean => bbIn(x, z, 10) && !clearPlaza(x, z) && !hits(site, { kind: 'terrace', x, z, ring: circleRing(x, z, 0.3, 6) }).length;
  for (const { r } of walks) {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const x0 = r.p[i], z0 = r.p[i + 1], dx = r.p[i + 2] - x0, dz = r.p[i + 3] - z0, l = Math.hypot(dx, dz); if (l < 6) continue;
      const tx = dx / l, tz = dz / l;
      for (let s = 3 + hash(z0, x0) * 5; s < l - 2; s += 13) {
        const side: number = ((cand.length + i) & 1) ? 1 : -1, off = r.w / 2 + 2.6, x: number = x0 + tx * s - tz * side * off, z: number = z0 + tz * s + tx * side * off, rot = Math.atan2(tz * side, -tx * side) + Math.PI;
        if (probe(x, z) && clearOf(x, z, 3.5) && Math.hypot(x, z) > 13 && cand.every((q) => Math.hypot(q.x - x, q.z - z) > 7)) cand.push({ x, z, rot, d: Math.hypot(x, z) });
      }
    }
  }
  cand.sort((a, b) => a.d - b.d);
  const roomy = (q: { x: number; z: number }): boolean => { let k = 0; for (let a = 0; a < 8; a++) if (probe(q.x + Math.cos(a * 0.785) * 3.6, q.z + Math.sin(a * 0.785) * 3.6)) k++; return k >= 7; };
  const roomyList = cand.filter((q) => roomy(q));
  const musicians = [roomyList[1] || roomyList[0]].filter((q) => q);       // few: one busker per district
  // people who sit or stand: only where a person fits (not in a carriageway, on a lane, in a basin)
  const fits = (q: { x: number; z: number }): boolean => !hits(site, { kind: 'sitter', x: q.x, z: q.z, ring: footprint('sitter', q.x, q.z) }).length;
  plan.sit = plan.sit.filter(fits);
  for (const q of plan.sit) plan.placed.push({ kind: 'sitter', x: q.x, z: q.z, ring: footprint('sitter', q.x, q.z) });
  // cafe terraces (S0006 45): a table group with a parasol and planters on the pedestrian ground in front of a cafe, restaurant, ice-cream or wine shop (the awning reaches 1.1 m,
  // the terrace sits 3.1 m out); never on a bike lane, an old track or a road (the site rules); the walking routes are kept clear later, in `planRoutes`
  const routeClear = (ring: Ring): boolean => { const bx = ringBox(ring); return plan.routes.walk.every((p) => ringLine(ring, p, bx, 0.45) >= 0.45) && plan.crossings.every((c) => ringLine(ring, [...crossPoint(c, 0, 0, [0, 0]), ...crossPoint(c, pathLength(c), 0, [0, 0])], bx, 1.6) >= 1.6); };
  plan.shops.forEach((sh, i) => {
    if (plan.terraces.length >= (plan.centre ? 26 : 8) || sh.w < 4.4 || !(sh.kind === 'cafe' || sh.kind === 'restaurant' || sh.kind === 'gelato' || sh.kind === 'wine')) return;
    for (const d of [3.1, 2.75, 3.5, 4.1]) for (const slide of [0, 1.2, -1.2]) {
      const x = sh.x + sh.nx * d + sh.tx * slide, z = sh.z + sh.nz * d + sh.tz * slide;
      if (Math.hypot(x, z) <= 13 || !clearOf(x, z, 2.8) || !routeClear(footprint('terrace', x, z, sh.rot)) || !free('terrace', x, z, sh.rot)) continue;
      plan.terraces.push({ x, z, rot: sh.rot, unit: i }); return;
    }
  });
  // people who stand at the shops: a pair chatting beside a door, somebody looking into a window (they go through the same test as the other standing people)
  plan.shops.forEach((sh) => {
    const h = hash(sh.x * 0.77, sh.z * 1.31);
    if (h < 0.16) { const x = sh.x + sh.nx * 1.5 + sh.tx * sh.door * sh.w * 0.2, z = sh.z + sh.nz * 1.5 + sh.tz * sh.door * sh.w * 0.2; plan.stand.push({ x, z, rot: Math.atan2(sh.tx, sh.tz), mate: true }); }
    else if (h > 0.9) plan.stand.push({ x: sh.x + sh.nx * 1.15 - sh.tx * 0.9, z: sh.z + sh.nz * 1.15 - sh.tz * 0.9, rot: Math.atan2(-sh.nx, -sh.nz), mate: false });
  });
  // standing people go through the same test as furniture (clear of benches, bins, kiosks, trees); a chatting mate 0.9 m ahead must fit too
  plan.stand = plan.stand.filter((q) => {
    if (!free('person', q.x, q.z, q.rot)) return false;
    if (q.mate && !free('person', q.x + Math.sin(q.rot) * 0.9, q.z + Math.cos(q.rot) * 0.9, q.rot)) q.mate = false;
    return true;
  });
  for (const q of musicians) { if (free('busker', q.x, q.z, q.rot)) plan.musicians.push(q); }
}

/** The walking routes (S0006 40, 45): footways cut at bike lanes, the pedestrian lanes of Hlavna and the short footways of the alleys. Planned before the street life, so the cafe terraces keep clear of them. */
function planWalkRoutes(osm: OsmExtract, plan: Plan): void {
  // walkers never use a bike lane (S0006 40): the footways of the extract are cut where they run on one (a footway drawn along a cycleway is the cycleway), and the pedestrian lanes of Hlavna are added
  // S0006 36: and off every carriageway (a footway drawn along a street often runs inside its width): walkers cross a carriageway only on a zebra (`plan.crossings`), and clear by what a walker needs to step aside (WALK_REACH)
  const on0 = asphaltTester(osm.roads, plan.fills, plan.tramBeds);
  // S0007 01: on a plot drawn from its road plan a junction corner has a zebra only where OSM has a crossing, so a footway passing a corner fill keeps 0.6 m off it
  // (the sampled clip can let a sharp fill corner slip between two samples; an invented zebra used to cover those corners)
  const fillBoxes = plan.fills.map((f) => ringBox(f)), nearFill = (x: number, z: number): boolean => plan.fills.some((f, i) => { const b = fillBoxes[i]; return x > b[0] - 0.6 && x < b[2] + 0.6 && z > b[1] - 0.6 && z < b[3] + 0.6 && (pointInRing(f, x, z) || ringLine(f, [x, z, x + 0.01, z], b, 0.6) < 0.6); });
  const on = plan.roads ? (x: number, z: number, depth?: number): boolean => on0(x, z, depth) || nearFill(x, z) : on0;
  const offAsphalt = (ls: Line[], minLen: number): Line[] => ls.flatMap((p) => clipPath(p, 2 * WALK_REACH, on)).filter((p) => lineLen(p) >= minLen);
  const footways = offAsphalt(clipRoutes([...osm.roads.filter((r) => r.k === 'walk' || r.k === 'path').map((r) => r.p), ...plan.hlavnaWalks], plan.bikeLanes, 30), 30);
  // S0006 45: the short footways that are alleys are routes too (walkers use the alleys), the others need 30 m
  const alleyWays = offAsphalt(clipRoutes(plan.alleys.filter((a) => a.walk && a.way && lineLen(a.way) < 30).map((a) => a.way as Line), plan.bikeLanes, 10), 10);
  const mk = (p: Line) => ({ p, len: lineLen(p), d: dOf(p) });
  planCrossWalkways(plan);
  plan.routes.walk = [...alleyWays.map(mk).filter((r) => r.len > 10 && r.d > 18 && r.d < 160), ...footways.map(mk).filter((r) => r.len > 30 && r.d > 18 && r.d < 160)].sort((a, b) => a.d - b.d).slice(0, 30).map((r) => r.p);
  if (plan.square) {      // S0008 05: the lines across the square, and every footway that runs over it, go round the round benches
    const circles = benchCircles(plan.square.benches);
    plan.routes.walk = [...plan.routes.walk, ...plan.square.routes].map((p) => detourRoute(p, circles));
  }
}

/** S0006 36: the zebras with free pavement beyond both ends (no asphalt, bike lane, house, water, pole or other object there) and no tram track across them become crossings. */
const NOT_ON_PAVEMENT: ReadonlySet<Kind> = new Set<Kind>(['kerb', 'zebra', 'dash', 'manhole', 'drain', 'bikeLane', 'tramBed', 'person', 'sitter']);
function planCrossWalkways(plan: Plan): void {
  const on = asphaltTester(plan.osm.roads, plan.fills, plan.tramBeds), site = plan.site;
  const solid = [...site.buildings, ...site.landmarks, ...site.basins, ...site.river, ...(site.modelParks ?? [])].map((o) => ({ r: o.r, box: o.box }));
  const objs = plan.placed.filter((o) => !NOT_ON_PAVEMENT.has(o.kind)).map((o) => ({ r: o.ring, box: ringBox(o.ring) }));
  const cell = 16, keyOf = (i: number, j: number): number => (i + 2048) * 4096 + (j + 2048);
  const makeGrid = <T>(list: { item: T; box: Box4 }[], pad: number): ((x: number, z: number) => T[]) => {
    const map = new Map<number, T[]>();
    for (const { item, box } of list) {
      const i0 = Math.floor((box[0] - pad) / cell), i1 = Math.floor((box[2] + pad) / cell);
      const j0 = Math.floor((box[1] - pad) / cell), j1 = Math.floor((box[3] + pad) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = keyOf(i, j);
        let a = map.get(k); if (!a) { a = []; map.set(k, a); }
        a.push(item);
      }
    }
    const empty: T[] = [];
    return (x: number, z: number): T[] => map.get(keyOf(Math.floor(x / cell), Math.floor(z / cell))) ?? empty;
  };
  const solidAt = makeGrid(solid.map((o) => ({ item: o, box: o.box })), 0.6);
  const objsAt = makeGrid(objs.map((o) => ({ item: o, box: o.box })), 0.35);
  const bedsAt = makeGrid(plan.tramBeds.map((b) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); }
    return { item: b, box: [x0, z0, x1, z1] as Box4 };
  }), 2.4);
  const inAny = (near: (x: number, z: number) => { r: Ring; box: Box4 }[], x: number, z: number, m: number): boolean => { for (const o of near(x, z)) if (x > o.box[0] - m && x < o.box[2] + m && z > o.box[1] - m && z < o.box[3] + m && (pointInRing(o.r, x, z) || ringLine(o.r, [x, z, x + 0.01, z], o.box, m) < m)) return true; return false; };
  const ok = (x: number, z: number): boolean => !on(x, z, -0.1) && onBikeLane(plan.bikeLanes, x, z, 0.8) < 0 && !inAny(solidAt, x, z, 0.6) && !inAny(objsAt, x, z, 0.35);
  const bed = (x: number, z: number): boolean => { for (const b of bedsAt(x, z)) if (pointLine(x, z, b.p) < 2.4) return true; return false; };
  if (!plan.roads) { plan.crossings = planCrossWalks(plan.detail.zebras, ok, bed); return; }
  // S0007 01, a plot drawn from its road plan: the zebras are the OSM ones; two of them over the two halves of a divided road (in line, end to end) are walked as one crossing,
  // and the line may step over a cycleway beyond the waiting place. Nobody waits on a track bed.
  const over = (x: number, z: number): boolean => !on(x, z, -0.1) && onBikeLane(plan.bikeLanes, x, z, 0.8) >= 0 && !inAny(solidAt, x, z, 0.6) && !inAny(objsAt, x, z, 0.35) && !bed(x, z);
  // where a junction corner rounds the kerb off beside an OSM zebra, the walkers' line runs on over the corner asphalt (up to 2.5 m) to the pavement
  const toKerb = (q: { x: number; z: number; rot: number; w: number; ax?: number; az?: number }) => {
    const tx = Math.sin(q.rot), tz = Math.cos(q.rot), ux = tz, uz = -tx, out = [0, 0];
    for (const [k, sg] of [[0, -1], [1, 1]] as const) for (let e = 0; e <= 2.5; e += 0.1) {
      const u = sg * (q.w / 2 + 0.5 + e);
      if ([-0.6, 0, 0.6].every((lat) => !on(q.x + ux * u + tx * lat, q.z + uz * u + tz * lat, -0.1))) { out[k] = e; break; }
    }
    const shift = (out[1] - out[0]) / 2;
    return { ...q, x: q.x + ux * shift, z: q.z + uz * shift, w: q.w + out[0] + out[1], ...(q.ax === undefined ? { ax: q.x, az: q.z } : {}) };
  };
  plan.crossings = planCrossWalks([...plan.detail.zebras, ...zebraPairs(plan.roads)].map(toKerb), (x, z) => ok(x, z) && !bed(x, z), bed, 160, 24, { over });
  // S0007 08: the walk lamps of a pair are timed for the whole way across, not for the one zebra of their arm
  // (S0040: the stripes of a crossing line are cut to whole ones, so the way over is a little longer than they are and the lamp must know it)
  const lined = (x: number, z: number): boolean => !!plan.roads?.crossings.some((c) => c.line !== undefined && Math.hypot(c.x - x, c.z - z) < 0.3);
  for (const c of plan.crossings) for (const l of plan.detail.lights) for (const a of l.arms) if (a.zx !== undefined && a.zz !== undefined && a.zw !== undefined && c.half > a.zw + (lined(a.zx, a.zz) ? 0.05 : 1) && onZebra(c, a.zx, a.zz)) a.walk = c.half;
}
/** Two zebras of a road plan that cross the two halves of a divided road in line (parallel streets, the near ends within a few metres of each other, side by side by less
 *  than their depth plus a metre, so that a line between them along the street runs over the stripes of both) as one zebra from the outer end of one to the outer end of the other; `ax, az`: the first zebra (its signal rules the crossing). */
export function zebraPairs(roads: RoadPlan): { x: number; z: number; rot: number; w: number; ax: number; az: number }[] {
  const zs = roads.crossings.filter((c) => c.kind === 'zebra'), out: { x: number; z: number; rot: number; w: number; ax: number; az: number }[] = [];
  for (let i = 0; i < zs.length; i++) for (let k = i + 1; k < zs.length; k++) {
    const A = zs[i], B = zs[k]; if (A.cw === B.cw || (A.line !== undefined && A.line === B.line) || Math.abs(A.tx * B.tx + A.tz * B.tz) < 0.9) continue;
    const ux = -A.tz, uz = A.tx, dx = B.x - A.x, dz = B.z - A.z, du = dx * ux + dz * uz, dt = dx * A.tx + dz * A.tz, reach = (A.w + B.w) / 2;
    if (Math.abs(du) < reach - 1.5 || Math.abs(du) > reach + 2.5 || Math.abs(dt) > ZEBRA_DEPTH - 0.4) continue;
    // the walkers' line runs straight across both, between the two zebras along the street (inside the stripes of each), from the outer end of one to the outer end of the other
    const sg = Math.sign(du), m = dt / 2, u0 = -sg * A.w / 2, u1 = du + sg * B.w / 2, uc = (u0 + u1) / 2;
    out.push({ x: A.x + A.tx * m + ux * uc, z: A.z + A.tz * m + uz * uc, rot: A.rot, w: Math.abs(u1 - u0), ax: A.x, az: A.z });
  }
  // S0040: the pieces of one crossing line are walked as one from kerb to kerb, up to an island wide enough to wait on
  const lines = new Map<number, typeof zs>(); for (const c of zs) if (c.line !== undefined) lines.set(c.line, [...(lines.get(c.line) ?? []), c]);
  for (const g of lines.values()) {
    const A = g[0], ux = A.tz, uz = -A.tx, at = (c: { x: number; z: number }): number => (c.x - A.x) * ux + (c.z - A.z) * uz, run = g.slice().sort((p, q) => at(p) - at(q));
    for (let i = 0; i < run.length;) {
      let n = i; while (n + 1 < run.length && at(run[n + 1]) - run[n + 1].w / 2 - at(run[n]) - run[n].w / 2 <= 2.5) n++;
      if (n > i) { const u0 = at(run[i]) - run[i].w / 2, u1 = at(run[n]) + run[n].w / 2, uc = (u0 + u1) / 2; out.push({ x: A.x + ux * uc, z: A.z + uz * uc, rot: A.rot, w: u1 - u0, ax: run[i].x, az: run[i].z }); }
      i = n + 1;
    }
  }
  return out;
}

// ── routes of the moving people and cars ──
function planRoutes(osm: OsmExtract, plan: Plan): void {
  const cars = osm.roads.filter((r) => (r.k === 'main' || r.k === 'street' || (r.k === 'lane' && r.w >= 4)) && r.w >= 4 && lineLen(r.p) > 24)
    .map((r) => ({ r, d: dOf(r.p) })).filter((q) => q.d < 330).sort((a, b) => a.d - b.d);       // S0006 34: the whole street graph of the extract (the nearest 18 left most streets without their neighbours, so cars met dead ends everywhere and had to turn round)
  // S0005 09: the streets of the real bus lines and the streets with a bus stop are routes too (the buses drive there), the nearest few
  const lines = (osm.busLines || []).map((l) => l.p), isBusRoad = (r: OsmRoad): boolean => {
    if (r.w < 6 || lineLen(r.p) <= 40 || (r.k !== 'main' && r.k !== 'street')) return false;
    const n = Math.max(2, Math.floor(lineLen(r.p) / 4)); let hit = 0;
    for (let k = 0; k < n; k++) { const i = Math.min(r.p.length / 2 - 1, Math.floor(k / n * r.p.length / 2)); if (lines.some((l) => pointLine(r.p[2 * i], r.p[2 * i + 1], l) < 3.5)) hit++; }
    return hit / n >= 0.7 || plan.busStops.some((b) => pointLine(b.x, b.z, r.p) < r.w / 2 + 3);
  };
  const have = new Set(cars.map((q) => q.r));
  for (const q of osm.roads.filter((r) => !have.has(r) && isBusRoad(r)).map((r) => ({ r, d: dOf(r.p) })).filter((q) => q.d < 300).sort((a, b) => a.d - b.d).slice(0, 16)) cars.push(q);
  plan.routes.car = cars.map((q) => q.r.p);
  plan.routes.carInfo = cars.map(({ r }) => ({ w: r.w }));
  plan.routes.bike = plan.bikeRoutes.map((r) => r.p);
}

// ── the audit: everything in the plan against everything, from scratch ──
// Every object against the obstacles of the site and the solid ones against each other (a 8 m grid finds the neighbours).
export function auditObjects(site: Site, all: Placed[]): Finding[] {
  const out: Finding[] = [];
  for (const o of all) for (const cat of hits(site, o)) out.push({ cat: `${o.kind}-${cat}`, kind: o.kind, x: o.x, z: o.z });
  const cell = new Map<string, Placed[]>(), key = (o: Placed): string => `${Math.floor(o.x / 8)},${Math.floor(o.z / 8)}`;
  for (const o of all) if (RULES[o.kind].solid) { const k = key(o); (cell.get(k) || cell.set(k, []).get(k) as Placed[]).push(o); }
  for (const [k, list] of cell) {
    const [cx, cz] = k.split(',').map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const other = cell.get(`${cx + dx},${cz + dz}`); if (!other) continue;
      for (const a of list) for (const b of other) {
        if (a === b || (a.x > b.x || (a.x === b.x && a.z >= b.z))) continue;
        if (ringRing(a.ring, b.ring) < 0.05) out.push({ cat: `${a.kind}-${b.kind}`, kind: a.kind, x: a.x, z: a.z, with: b.kind });
      }
    }
  }
  return out;
}

export function auditPlan(plan: Plan, extra: Placed[] = []): Finding[] {
  const site = plan.site, all = [...plan.placed, ...extra, { kind: 'padSlab' as Kind, x: 0, z: 0, ring: slabRing(site.pad) },
    ...site.towers.map((t): Placed => ({ kind: 'tower', x: t.x, z: t.z, ring: circleRing(t.x, t.z, t.r, 12) }))];
  const out = auditObjects(site, all);
  // houses against houses, houses on carriageways, bike lanes and tram beds
  const B = site.buildings;
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    if (!boxHit(B[i].box, B[j].box)) continue;
    const a = overlapArea(B[i].r, B[j].r, 0.5); if (a > 1) out.push({ cat: 'building-building', kind: 'building', x: B[i].box[0], z: B[i].box[1], amount: a });
  }
  for (const b of B) {
    for (const s of site.carriage) {
      if (!boxHit(b.box, s.box)) continue;
      const d = ringLine(b.r, s.p, b.box, s.w / 2);
      void d;
      if (ringCoreHit(b.r, s)) out.push({ cat: 'building-road', kind: 'building', x: b.box[0], z: b.box[1] });
    }
    for (const s of site.foot) if (s.walk && boxHit(b.box, s.box) && ringLine(b.r, s.p, b.box, s.w / 2) < s.w / 2) out.push({ cat: 'building-walk', kind: 'building', x: b.box[0], z: b.box[1] });
    for (const s of site.bikes) if (boxHit(b.box, s.box) && ringLine(b.r, s.p, b.box, s.w / 2) < s.w / 2) out.push({ cat: 'building-bike', kind: 'building', x: b.box[0], z: b.box[1] });
    for (const s of site.tram) if (boxHit(b.box, s.box) && ringLine(b.r, s.p, b.box, s.w / 2) < s.w / 2) out.push({ cat: 'building-tram', kind: 'building', x: b.box[0], z: b.box[1] });
    for (const w of [...site.basins, ...site.river]) if (boxHit(b.box, w.box) && ringRing(b.r, w.r) === 0) out.push({ cat: 'building-water', kind: 'building', x: b.box[0], z: b.box[1] });
    for (const l of site.landmarks ?? []) if (boxHit(b.box, l.box) && overlapArea(b.r, l.r, 0.5) > 1) out.push({ cat: 'building-landmark', kind: 'building', x: b.box[0], z: b.box[1] });
    for (const t of site.towers) if (ringRing(b.r, circleRing(t.x, t.z, t.r + TOWER_MARGIN, 12)) === 0) out.push({ cat: 'building-tower', kind: 'building', x: b.box[0], z: b.box[1] });
  }
  // moving things: routes must stay off houses and out of water
  for (const [name, list] of [['car', plan.routes.car], ['walk', plan.routes.walk], ['bike', plan.routes.bike]] as [string, Line[]][]) {
    for (const p of list) {
      const inB = routeLenInside(p, B), inW = routeLenInside(p, [...site.basins, ...site.river]);
      if (inB > 1) out.push({ cat: `route-${name}-building`, kind: name, x: p[0], z: p[1], amount: inB });
      if (inW > 1) out.push({ cat: `route-${name}-water`, kind: name, x: p[0], z: p[1], amount: inW });
    }
  }
  return out;
}
// Does the building come closer to the centre line than 75 % of the half width (deeper than a kerb)? The width is a guess
// from the road class, so a building that only grazes it is not a finding.
function ringCoreHit(r: Ring, s: Strip): boolean { return ringLine(r, s.p, ringBox(r), s.w / 2 * 0.75) < s.w / 2 * 0.75; }
// metres of a route inside rings, sampled every 0.5 m
function routeLenInside(p: Line, rings: { r: Ring; box: Box4 }[]): number {
  let n = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, l = Math.hypot(dx, dz), k = Math.max(1, Math.ceil(l / 0.5));
    for (let s = 0; s < k; s++) {
      const x = x0 + dx * (s + 0.5) / k, z = z0 + dz * (s + 0.5) / k;
      if (rings.some((o) => x >= o.box[0] && x <= o.box[2] && z >= o.box[1] && z <= o.box[3] && pointInRing(o.r, x, z))) n += l / k;
    }
  }
  return n;
}
export function countByCategory(f: Finding[]): Record<string, number> { const o: Record<string, number> = {}; for (const x of f) o[x.cat] = (o[x.cat] || 0) + 1; return o; }

// ── Newtown: the procedural city (js/world.ts) as data ──
// Roads run along x = +-44 and z = +-44 (9 m wide, 640 m long) with a 3 m footway on each side; a 73 m plaza lies at the origin and 18 m pads
// under the other plots. The furniture of the plaza edge and the ring roads is laid out here (no random numbers); trees and blocks are drawn
// from world.ts's random stream and audited from the built scene (`procPlaced` there).
export const NEWTOWN_GRID = { road: 44, w: 9, len: 640, walk: 3, plaza: 36.5, pad: 9, hedge: 35.8 };   // hedge: the row stands on the plaza, a hand clear of the footway that starts at 36.5
export interface NewtownFurniture { bushes: [number, number][]; lamps: [number, number, number][]; benches: [number, number, number][]; beds: [number, number][]; lights: [number, number][] }
export function newtownFurniture(): NewtownFurniture {
  const { road: ROAD, w: ROAD_W } = NEWTOWN_GRID, out: NewtownFurniture = { bushes: [], lamps: [], benches: [], beds: [[-26, -26], [26, -26], [-26, 26], [26, 26]], lights: [] };
  for (let k = -33; k <= 33; k += 3) for (const s of [-1, 1]) { if (Math.abs(k) > 6) { out.bushes.push([k, s * NEWTOWN_GRID.hedge]); out.bushes.push([s * NEWTOWN_GRID.hedge, k]); } }
  for (let k = -30; k <= 30; k += 12) for (const s of [-1, 1]) { out.lamps.push([k, s * 34, s > 0 ? Math.PI : 0]); out.lamps.push([s * 34, k, s > 0 ? -Math.PI / 2 : Math.PI / 2]); }
  for (let k = -150; k <= 150; k += 22) for (const s of [-1, 1]) for (const o of [-1, 1]) {
    if (Math.abs(k) < 40 || Math.abs(Math.abs(k) - ROAD) < ROAD_W / 2 + 0.5) continue;      // none in the carriageway of the street that crosses the footway
    out.lamps.push([k, s * ROAD + o * (ROAD_W / 2 + 0.6), o > 0 ? Math.PI : 0]); out.lamps.push([s * ROAD + o * (ROAD_W / 2 + 0.6), k, o > 0 ? -Math.PI / 2 : Math.PI / 2]);
  }
  for (let k = -24; k <= 24; k += 16) for (const s of [-1, 1]) { out.benches.push([k + 4, s * 32, s > 0 ? Math.PI : 0]); out.benches.push([s * 32, k + 4, s > 0 ? -Math.PI / 2 : Math.PI / 2]); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.lights.push([sx * (ROAD + ROAD_W / 2 + 0.8), sz * (ROAD + ROAD_W / 2 + 0.8)]);
  return out;
}
// The static parts of Newtown as a Site: the ring roads, their footways, and the sites of the five plots (pads and finished towers) as tower circles.
export function newtownSite(plots: { x: number; z: number }[]): Site {
  const { road: R, w: W, len: L, walk: SW, pad } = NEWTOWN_GRID, carriage: Strip[] = [], foot: Strip[] = [];
  let id = 0;
  for (const s of [-1, 1]) {
    carriage.push(strip([-L / 2, s * R, L / 2, s * R], W, id++), strip([s * R, -L / 2, s * R, L / 2], W, id++));
    for (const o of [-1, 1]) { const c = s * R + o * (W / 2 + SW / 2); foot.push(strip([-L / 2, c, L / 2, c], SW, id++), strip([c, -L / 2, c, L / 2], SW, id++)); }
  }
  return { half: L / 2, buildings: [], carriage, foot, basins: [], river: [], bikes: [], tram: [], landmarks: [], towers: plots.map((p) => ({ x: p.x, z: p.z, r: pad })) };
}

// Footprints of the deterministic Newtown furniture, ready for `hits`.
export function newtownPlaced(f: NewtownFurniture): Placed[] {
  const out: Placed[] = [];
  for (const [x, z] of f.bushes) out.push({ kind: 'hedge', x, z, rot: Math.abs(x) === NEWTOWN_GRID.hedge ? Math.PI / 2 : 0, ring: boxRing(x, z, 0.7, 0.45, Math.abs(x) === NEWTOWN_GRID.hedge ? Math.PI / 2 : 0) });
  for (const [x, z, r] of f.lamps) out.push({ kind: 'lamp', x, z, rot: r, ring: footprint('lamp', x, z, r) });
  for (const [x, z, r] of f.benches) out.push({ kind: 'bench', x, z, rot: r, ring: footprint('bench', x, z, r) });
  f.beds.forEach(([x, z], i) => out.push({ kind: 'bed', x, z, rot: i * 0.8, ring: boxRing(x, z, 2.75, 1.6, i * 0.8) }));
  for (const [x, z] of f.lights) out.push({ kind: 'pole', x, z, ring: footprint('pole', x, z) });
  return out;
}
