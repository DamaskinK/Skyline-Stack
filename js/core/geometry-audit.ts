// The geometry sweep of a near ring (S0006 03), as plain data (no Three.js): what the placement audit (js/core/placement.ts) does not look at.
// It checks the finished plan's ground and walls against each other, from scratch:
//   kerb-gap / kerb-zigzag   a carriageway edge without a kerb where nothing cuts it, a kerb edge that folds back or bends sharply
//   over-road / over-track / over-path   a house or landmark footprint inside a drawn carriageway, tram bed, sidewalk, bike lane or footway
//   path-in-house            a footway, sidewalk or bike lane that runs through a house or landmark
//   z-fight                  two ground layers of different materials that share a plane (see `layerClash`)
// Everything is measured against the lines as they are drawn (rounded corners of `roadLine`), not the raw OpenStreetMap lines.
// Frame: metres, x east, z south, origin = the plot's site. Deterministic.
import { boxHit, boxRing, lineLength, offsetLine, pointInRing, pointLine, pointSeg, ringBox, ringLine, ringRing, roadLine, segsCross } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import type { Plan } from './placement.js';
import { kerbEdge, kerbPieces } from './street-detail.js';
import type { OsmRoad } from '../types.js';

export interface GeoFinding { cat: string; x: number; z: number; with?: string; amount?: number }

const isCar = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street' || r.k === 'lane';
const BED_W = 3.2;
export const GEO_LIMITS = {
  zigzagDeg: 120,      // a kerb edge may bend this much at one vertex (a rounded corner turns in steps of 8 degrees, a square street corner 90)
  gapMin: 4.5,        // m: a stretch of an edge without kerb that nothing cuts and that is longer than this is a gap
  wallSlack: 0.15,    // m: a wall may stand 20 % of the half width (what the planner leaves, clipNetwork) plus this far inside a drawn carriageway before it is "over the road"
  overlapDepth: 2, overlapDeg: 20, overlapLen: 30,   // road-overlap: ribbons overlap by more than 2 m, within 20 degrees of each other, along more than 30 m (a street that merges into a boulevard overlaps for 10-25 m)
  bedDepth: 0.3, laneDepth: 0.2, walkDepth: 0.2,    // the same for tram beds, bike lanes and sidewalks / footways
};

const ribbon = (p: Line, w: number): Ring => { const l = offsetLine(p, w / 2), r = offsetLine(p, -w / 2), o = l.slice(); for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o; };

// ── kerbs ──
/** Where an edge line folds: a vertex that turns by more than `zigzagDeg`, or the first place it crosses itself. */
export function zigzagsOf(e: Line): { x: number; z: number; why: string; amount?: number }[] {
  const out: { x: number; z: number; why: string; amount?: number }[] = [], n = e.length / 2;
  for (let i = 1; i + 1 < n; i++) {
    const ax = e[2 * i] - e[2 * i - 2], az = e[2 * i + 1] - e[2 * i - 1], bx = e[2 * i + 2] - e[2 * i], bz = e[2 * i + 3] - e[2 * i + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 0.3 || lb < 0.3) continue;
    const turn = Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)))) * 180 / Math.PI;
    if (turn > GEO_LIMITS.zigzagDeg) out.push({ x: e[2 * i], z: e[2 * i + 1], why: 'bends sharply', amount: turn });
  }
  for (let i = 0; i + 3 < e.length; i += 2) for (let j = i + 4; j + 3 < e.length; j += 2) {
    if (segsCross(e[i], e[i + 1], e[i + 2], e[i + 3], e[j], e[j + 1], e[j + 2], e[j + 3])) { out.push({ x: e[i], z: e[i + 1], why: 'crosses itself' }); i = e.length; break; }
  }
  return out;
}

export function auditKerbs(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [], osm = plan.osm, have = new Set<string>(), key = (x: number, z: number): string => `${Math.round(x * 20)},${Math.round(z * 20)}`;
  for (const k of plan.detail.kerbs) have.add(key((k[0] + k[2]) / 2, (k[1] + k[3]) / 2));
  const zebras = plan.detail.zebras;
  osm.roads.forEach((r, ri) => {
    if (!isCar(r) || lineLength(r.p) < 4) return;
    // zig-zag: the edge turns back on itself, bends sharply, or crosses itself
    for (const side of [1, -1] as const) for (const z of zigzagsOf(kerbEdge(r, side))) if (Math.abs(z.x) < osm.half - 4 && Math.abs(z.z) < osm.half - 4) out.push({ cat: 'kerb-zigzag', x: z.x, z: z.z, with: `road ${ri} ${z.why}`, amount: z.amount });
    // gaps: pieces the planner dropped, in runs. A run is explained by what cuts it: a crossing street / bike lane / tram bed / zebra / wall / water / pad cuts as
    // much as its own width plus the piece length each side; a run longer than that (plus `gapMin`) is a real gap (a parallel carriageway, a dropped stretch).
    let run: { x: number; z: number; len: number; by: Map<string, number> }[] = [];
    const flush = (): void => {
      const len = run.reduce((s, q) => s + q.len, 0), by = new Map<string, number>();
      for (const q of run) for (const [k, w] of q.by) by.set(k, w);
      let allow = GEO_LIMITS.gapMin; for (const w of by.values()) allow += w + 3;
      if (len > allow) out.push({ cat: 'kerb-gap', x: run[0].x, z: run[0].z, with: `road ${ri}, cut by ${[...by.keys()].join(' ') || 'nothing'}`, amount: len });
      run = [];
    };
    for (const k of kerbPieces(r)) {
      if (have.has(key(k.mx, k.mz))) { flush(); continue; }
      if (Math.abs(k.mx) > osm.half - 4 || Math.abs(k.mz) > osm.half - 4) { flush(); continue; }        // the edge of the ring
      const ring = boxRing(k.mx, k.mz, 0.09, k.len / 2, k.rot), by = new Map<string, number>(), box = ringBox(ring);
      for (const s of plan.site.carriage) if (s.id !== ri && boxHit(box, s.box, 0) && ringLine(ring, s.p, box, s.w / 2) < s.w / 2) by.set(`road ${s.id}`, 3 * Math.max(s.w, 8));     // a street that meets this one at a shallow angle cuts w / sin(angle) metres
      for (const s of plan.site.bikes) if (boxHit(box, s.box, 0) && ringLine(ring, s.p, box, s.w / 2 + 0.1) < s.w / 2 + 0.1) by.set('bike lane', s.w);
      for (const s of plan.site.tram) if (boxHit(box, s.box, 0.1) && ringLine(ring, s.p, box, s.w / 2 + 0.1) < s.w / 2 + 0.1) by.set('tram bed', 200);       // a track laid in the carriageway has no kerb: it explains a long run
      zebras.forEach((z, zi) => { if (Math.hypot(z.x - k.mx, z.z - k.mz) < z.w / 2 + 2) by.set(`zebra ${zi}`, 4); });
      for (const b of [...plan.site.buildings, ...plan.site.landmarks]) if (boxHit(box, b.box, 0.3) && ringRing(ring, b.r) < 0.3) by.set('wall', 0);
      for (const b of [...plan.site.basins, ...plan.site.river]) if (boxHit(box, b.box, 1) && ringRing(ring, b.r) < 1) by.set('water', 2);
      run.push({ x: k.mx, z: k.mz, len: k.len, by });
    }
    flush();
  });
  return out;
}

// ── footprints and paths against the drawn ground ──
interface Ground { kind: 'road' | 'track' | 'lane' | 'walk'; ring: Ring; line: Line; w: number; box: Box4; id: string }
export function groundStrips(plan: Plan): Ground[] {
  const g: Ground[] = [], add = (kind: Ground['kind'], line: Line, w: number, id: string): void => { if (line.length < 4) return; const ring = ribbon(line, w); g.push({ kind, ring, line, w, box: ringBox(ring), id }); };
  plan.osm.roads.forEach((r, i) => {
    if (isCar(r)) add('road', roadLine(r.p, r.w), r.w, `road ${i}`);
    else add('walk', roadLine(r.p, r.w, false), r.w, `${r.k} ${i}`);
  });
  plan.walks.forEach((w, i) => add('walk', w.p, w.w, `sidewalk ${i}`));
  plan.bikeLanes.forEach((l, i) => add('lane', l.p, l.w, `bike lane ${i}`));
  plan.tramBeds.forEach((b, i) => add('track', b.p, BED_W, `tram bed ${i}`));
  return g;
}
const allow = (g: Ground): number => g.kind === 'road' ? g.w / 2 * 0.2 + GEO_LIMITS.wallSlack : g.kind === 'track' ? GEO_LIMITS.bedDepth : g.kind === 'lane' ? GEO_LIMITS.laneDepth : GEO_LIMITS.walkDepth;

/** Deepest point of `ring` inside the ribbon of `g` (metres beyond its edge): the ring's vertices and edge midpoints measured from the centre line. */
function depthInto(ring: Ring, g: Ground): number {
  let d = 0;
  const probe = (x: number, z: number): void => { const c = g.w / 2 - pointLine(x, z, g.line); if (c > d) d = c; };
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; probe(ring[2 * i], ring[2 * i + 1]); probe((ring[2 * i] + ring[2 * j]) / 2, (ring[2 * i + 1] + ring[2 * j + 1]) / 2); }
  return d;
}

/** A house or landmark inside a drawn carriageway, tram bed, bike lane or sidewalk (`over-*`), and a path, bike lane or sidewalk that runs through a house (`path-in-house`). */
export function auditFootprints(plan: Plan, landmarks: Ring[] = []): GeoFinding[] {
  const out: GeoFinding[] = [], strips = groundStrips(plan);
  const walls = [...plan.site.buildings.map((b) => ({ r: b.r, box: b.box, id: `house ${b.i}` })), ...landmarks.map((r, i) => ({ r, box: ringBox(r), id: `landmark ${i}` }))];
  const OVER: Record<Ground['kind'], string> = { road: 'over-road', track: 'over-track', lane: 'over-path', walk: 'over-path' };
  for (const w of walls) for (const g of strips) {
    if (!boxHit(w.box, g.box, 0)) continue;
    const d = depthInto(w.r, g);
    if (d > allow(g) && ringLine(w.r, g.line, w.box, g.w / 2) < g.w / 2 - allow(g)) out.push({ cat: OVER[g.kind], x: (w.box[0] + w.box[2]) / 2, z: (w.box[1] + w.box[3]) / 2, with: `${w.id} / ${g.id}`, amount: d });
    // path (not a road) through a wall: its centre line sampled every metre
    if (g.kind !== 'road' && g.kind !== 'track') {
      for (let i = 0; i + 3 < g.line.length; i += 2) {
        const x0 = g.line[i], z0 = g.line[i + 1], l = Math.hypot(g.line[i + 2] - x0, g.line[i + 3] - z0), k = Math.max(1, Math.ceil(l));
        let bad = false;
        for (let s = 0; s <= k && !bad; s++) { const x = x0 + (g.line[i + 2] - x0) * s / k, z = z0 + (g.line[i + 3] - z0) * s / k; if (x > w.box[0] && x < w.box[2] && z > w.box[1] && z < w.box[3] && pointInRing(w.r, x, z)) { out.push({ cat: 'path-in-house', x, z, with: `${w.id} / ${g.id}` }); bad = true; } }
        if (bad) break;
      }
    }
  }
  // props: what the placement rules kept off the centre lines is measured again against the ribbons as drawn (rounded corners)
  const PROPS = new Set(['tree', 'hedge', 'bed', 'bush', 'lamp', 'bench', 'bin', 'bollard', 'rack', 'planter', 'kiosk', 'stop', 'sign', 'terrace', 'busker', 'person', 'sitter', 'tlight']);
  for (const o of plan.placed) {
    if (!PROPS.has(o.kind)) continue;
    const box = ringBox(o.ring);
    for (const g of strips) {
      if (g.kind === 'walk' || !boxHit(box, g.box, 0)) continue;
      const d = depthInto(o.ring, g);
      if (d > 0.1 && ringLine(o.ring, g.line, box, g.w / 2) < g.w / 2 - 0.1) out.push({ cat: g.kind === 'road' ? 'prop-on-road' : g.kind === 'track' ? 'prop-on-track' : 'prop-on-path', x: o.x, z: o.z, with: `${o.kind} / ${g.id}`, amount: d });
    }
  }
  return out;
}

// ── carriageways laid over each other ──
/** Two carriageways that run side by side over a stretch longer than `roadOverlap` with their ribbons overlapping by more than a metre and nearly the same direction (the same street twice,
 *  a lane drawn beside its own street): drawn twice, kerbs, centre lines and crossings double up. Streets that cross or meet at a junction do not count. */
export function auditRoadOverlap(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [], rs = plan.osm.roads.map((r, i) => ({ r, i })).filter(({ r }) => isCar(r)).map(({ r, i }) => ({ i, w: r.w, line: roadLine(r.p, r.w), box: ringBox(r.p) }));
  for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
    const A = rs[a], B = rs[b], m = (A.w + B.w) / 2;
    if (!boxHit(A.box, B.box, m)) continue;
    let len = 0, at: [number, number] = [0, 0];
    for (let i = 0; i + 3 < A.line.length; i += 2) {
      const x0 = A.line[i], z0 = A.line[i + 1], dx = A.line[i + 2] - x0, dz = A.line[i + 3] - z0, l = Math.hypot(dx, dz); if (l < 0.1) continue;
      const k = Math.max(1, Math.ceil(l / 1.5));
      for (let s = 0; s < k; s++) {
        const px = x0 + dx * (s + 0.5) / k, pz = z0 + dz * (s + 0.5) / k;
        if (Math.abs(px) > plan.osm.half - 4 || Math.abs(pz) > plan.osm.half - 4) continue;       // beyond the ring the ways are not drawn
        const nb = nearest(px, pz, B.line);
        if (nb.d < m - GEO_LIMITS.overlapDepth && Math.abs(nb.tx * dx / l + nb.tz * dz / l) > Math.cos(GEO_LIMITS.overlapDeg * Math.PI / 180)) { len += l / k; at = [px, pz]; }
      }
    }
    if (len > GEO_LIMITS.overlapLen) out.push({ cat: 'road-overlap', x: at[0], z: at[1], with: `road ${A.i} / road ${B.i}`, amount: len });
  }
  return out;
}
function nearest(x: number, z: number, p: Line): { d: number; tx: number; tz: number } {
  let best = { d: Infinity, tx: 0, tz: 0 };
  for (let i = 0; i + 3 < p.length; i += 2) { const d = pointSeg(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]); if (d < best.d) { const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1; best = { d, tx: (p[i + 2] - p[i]) / l, tz: (p[i + 3] - p[i + 1]) / l }; } }
  return best;
}

// ── layers of the ground: which flat surfaces share a plane ──
export interface Layer { y: number; bias: number }      // height above the ground (m) and the polygon offset factor of its material
/** Two ground layers clash when their planes are closer than `minGap` and their polygon offsets do not tell them apart (the GPU would pick either one pixel by pixel). */
export function layerClash(a: Layer, b: Layer, minGap = 0.003): boolean { return Math.abs(a.y - b.y) < minGap && Math.abs(a.bias - b.bias) < 0.5; }
/** Layers of the same material (same name) may share a plane. A table of layers by name: every pair that overlaps somewhere must not clash. */
export function auditLayers(layers: Record<string, Layer>): GeoFinding[] {
  const out: GeoFinding[] = [], names = Object.keys(layers);
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (layerClash(layers[names[i]], layers[names[j]])) out.push({ cat: 'z-fight', x: 0, z: 0, with: `${names[i]} / ${names[j]}`, amount: Math.abs(layers[names[i]].y - layers[names[j]].y) });
  return out;
}

export const geometryAudit = (plan: Plan, landmarks: Ring[] = [], layers: Record<string, Layer> = {}): GeoFinding[] => [...auditKerbs(plan), ...auditFootprints(plan, landmarks), ...auditRoadOverlap(plan), ...auditLayers(layers)];
export const countGeo = (f: GeoFinding[]): Record<string, number> => { const o: Record<string, number> = {}; for (const x of f) o[x.cat] = (o[x.cat] || 0) + 1; return o; };
