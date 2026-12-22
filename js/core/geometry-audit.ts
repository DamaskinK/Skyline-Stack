// The geometry sweep of a near ring (S0006 03), as plain data (no Three.js): what the placement audit (js/core/placement.ts) does not look at.
// It checks the finished plan's ground and walls against each other, from scratch:
//   kerb-gap / kerb-zigzag   a carriageway edge without a kerb where nothing cuts it, a kerb edge that folds back or bends sharply
//   over-road / over-track / over-path   a house or landmark footprint inside a drawn carriageway, tram bed, sidewalk, bike lane or footway
//   path-in-house            a footway, sidewalk or bike lane that runs through a house or landmark
//   z-fight                  two ground layers of different materials that share a plane (see `layerClash`)
// Everything is measured against the lines as they are drawn (rounded corners of `roadLine`), not the raw OpenStreetMap lines.
// Frame: metres, x east, z south, origin = the plot's site. Deterministic.
import { BoxGrid, boxHit, boxRing, lineLength, offsetLine, pointInRing, pointLine, pointSeg, ringBox, ringLine, ringRing, roadLine, segsCross } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import { pointAt } from './tram-route.js';
import { asphaltTester } from './path-clip.js';
import { junctionFills } from './junction-fill.js';
import { onBikeLane } from './hlavna.js';
import { continuations, footprint, padBox, platformRing, slabBox, slabRing, type Plan } from './placement.js';
import { kerbEdge, kerbPieces, lotAisle } from './street-detail.js';
import { insideTester, ribbonShape, ringShape } from './street-outline.js';
import type { OsmRoad } from '../types.js';
import { fitSiteOutline, outlineRing, type SiteOutline } from './site-outline.js';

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

const KERB_AT = 0.45;       // m: the outline may stand a little outside the edge of this one street (a parking bay, a corner); asphalt that reaches further out is no edge of it (`shows`). The kerb on the outline itself: js/core/road-even.ts
export function auditKerbs(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [], osm = plan.osm, aisle = lotAisle(osm), kerbs = new BoxGrid<number[]>(4);
  // S0029: the kerbs follow the outline of all the asphalt together (js/core/street-surface.ts), so a piece of a street's own edge has its kerb when one runs within KERB_AT m of its middle
  for (const k of plan.detail.kerbs) kerbs.add(k, ringBox(k), KERB_AT);
  const have = (x: number, z: number): boolean => kerbs.some(x, z, x, z, (k) => pointSeg(x, z, k[0], k[1], k[2], k[3]) < KERB_AT);
  // no street edge that shows: a loose bit of service way that is not drawn (`dropStubs`), asphalt or a track bed on its outer side as well (a car park, a join, a corner: js/core/street-surface.ts), asphalt right up to a wall, or inside a house (a street wider than the gap between two houses)
  const S = plan.surface, hard = insideTester([...(S?.cars ?? []).map((c) => ribbonShape('c', c.p, c.w)), ...(S?.beds.runs ?? []).map((b) => ribbonShape('b', b.p, BED_W)), ...[...(S?.fills ?? []), ...(S?.corners ?? []), ...(S?.lots ?? []), ...(S?.bays ?? []), ...(S?.lotCorners ?? []), ...(S?.beds.pavedAprons ?? []), ...(S?.beds.grassAprons ?? [])].map((r) => ringShape('f', r))]);
  const house = insideTester([...plan.site.buildings, ...plan.site.landmarks].map((b) => ringShape('w', b.r)));
  const shows = (k: ReturnType<typeof kerbPieces>[number]): boolean => { const nx = -(k.z1 - k.z0) / k.len * k.side, nz = (k.x1 - k.x0) / k.len * k.side; const x = k.mx + nx * 0.35, z = k.mz + nz * 0.35; return !house(k.mx, k.mz) && hard(k.mx - nx * 0.35, k.mz - nz * 0.35) && !hard(x, z) && !(hard(k.mx, k.mz) && house(x, z)); };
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
      if (have(k.mx, k.mz) || !shows(k)) { flush(); continue; }
      if (Math.abs(k.mx) > osm.half - 4 || Math.abs(k.mz) > osm.half - 4) { flush(); continue; }        // the edge of the ring
      if (aisle(r, k.mx, k.mz)) { flush(); continue; }        // an aisle inside a car park has no kerb (S0007 06)
      const ring = boxRing(k.mx, k.mz, 0.09, k.len / 2, k.rot), by = new Map<string, number>(), box = ringBox(ring);
      for (const s of plan.site.carriage) if (s.id !== ri && boxHit(box, s.box, 0) && ringLine(ring, s.p, box, s.w / 2) < s.w / 2) by.set(`road ${s.id}`, 3 * Math.max(s.w, 8));     // a street that meets this one at a shallow angle cuts w / sin(angle) metres
      for (const s of plan.site.bikes) if (boxHit(box, s.box, 0) && ringLine(ring, s.p, box, s.w / 2 + 0.1) < s.w / 2 + 0.1) by.set('bike lane', s.w);
      for (const s of plan.site.tram) if (boxHit(box, s.box, 0.1) && ringLine(ring, s.p, box, s.w / 2 + 0.1) < s.w / 2 + 0.1) by.set('tram bed', 200);       // a track laid in the carriageway has no kerb: it explains a long run
      for (const fr of plan.fills) { const fb = ringBox(fr); if (k.mx > fb[0] - 0.5 && k.mx < fb[2] + 0.5 && k.mz > fb[1] - 0.5 && k.mz < fb[3] + 0.5 && (pointInRing(fr, k.mx, k.mz) || ringLine(ring, fr, fb, 0.5) < 0.5)) by.set('junction fill', 12); }      // the kerb follows the fill's outline (S0006 38)
      zebras.forEach((z, zi) => { if (Math.hypot(z.x - k.mx, z.z - k.mz) < z.w / 2 + 2) by.set(`zebra ${zi}`, 4); });
      for (const b of [...plan.site.buildings, ...plan.site.landmarks]) if (boxHit(box, b.box, 0.3) && ringRing(ring, b.r) < 0.3) by.set('wall', 0);
      for (const b of [...plan.site.basins, ...plan.site.river]) if (boxHit(box, b.box, 1) && ringRing(ring, b.r) < 1) by.set('water', 2);
      const pad = plan.site.pad; if (pad && k.mx > pad[0] - 2 && k.mx < pad[2] + 2 && k.mz > pad[1] - 2 && k.mz < pad[3] + 2) by.set('pad', 100);      // S0008 06: the hoarding stands there (the planner keeps kerbs 2 m off the pad)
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

// ── the construction site against the ground (S0006 21) ──
/** The construction site (the hoarding outline, the paved slab under the tower, and the pad cut in the street network round them) against the ways:
 *   `site-*`      the outline or slab over a drawn carriageway, tram bed, bike lane, sidewalk or footway (`site-road`, `site-track`, `site-lane`, `site-footway`);
 *   `source-cut`  a carriageway (main road, street), cycleway or track bed of the SOURCE network (as extracted, js/core/placement.ts `isHardWay`) that the pad
 *                 cut or that runs under the hoarding: such a way must stay whole, the site stands beside it. Footways and parking aisles under the tower are
 *                 cut by design and not counted. */
export function auditSite(plan: Plan, outline: SiteOutline = fitSiteOutline(plan), pad: Box4 | undefined = plan.site.pad): GeoFinding[] {
  const out: GeoFinding[] = [], TOL = 0.1, strips = groundStrips(plan);
  const CAT: Record<Ground['kind'], string> = { road: 'site-road', track: 'site-track', lane: 'site-lane', walk: 'site-footway' };
  const sb = slabBox(pad), P = padBox(pad);
  const shapes: { name: string; ring: Ring; rect: Box4 }[] = [
    { name: 'site', ring: outlineRing(outline), rect: [outline.x0, outline.z0, outline.x1, outline.z1] },
    { name: 'slab', ring: slabRing(pad), rect: sb },
  ];
  for (const sh of shapes) {
    const box = ringBox(sh.ring);
    for (const g of strips) {
      if (!boxHit(box, g.box, 0)) continue;
      const d = depthInto(sh.ring, g);
      if (d > TOL && ringLine(sh.ring, g.line, box, g.w / 2) < g.w / 2 - TOL) { out.push({ cat: CAT[g.kind], x: (g.box[0] + g.box[2]) / 2, z: (g.box[1] + g.box[3]) / 2, with: `${sh.name} / ${g.id}`, amount: d }); continue; }
      let hit = false;                // a ribbon may cross the shape without a vertex of the shape inside it: the ribbon's own centre line sampled every half metre
      for (let i = 0; i + 3 < g.line.length && !hit; i += 2) {
        const x0 = g.line[i], z0 = g.line[i + 1], l = Math.hypot(g.line[i + 2] - x0, g.line[i + 3] - z0), k = Math.max(1, Math.ceil(l * 2));
        for (let s = 0; s <= k && !hit; s++) {
          const x = x0 + (g.line[i + 2] - x0) * s / k, z = z0 + (g.line[i + 3] - z0) * s / k;
          if (x > sh.rect[0] + TOL && x < sh.rect[2] - TOL && z > sh.rect[1] + TOL && z < sh.rect[3] - TOL) { out.push({ cat: CAT[g.kind], x, z, with: `${sh.name} / ${g.id}`, amount: g.w / 2 }); hit = true; }
        }
      }
    }
  }
  const src = plan.source;
  if (src) {
    const padRing = boxRing((P[0] + P[2]) / 2, (P[1] + P[3]) / 2, (P[2] - P[0]) / 2, (P[3] - P[1]) / 2, 0), pb = ringBox(padRing);
    const test = (line: Line, w: number, cat: string, id: string): void => {
      const lb = ringBox(line); if (lb[0] - w > pb[2] || lb[2] + w < pb[0] || lb[1] - w > pb[3] || lb[3] + w < pb[1]) return;
      const d = ringLine(padRing, line, pb, w / 2); if (d < w / 2 - TOL) out.push({ cat, x: (lb[0] + lb[2]) / 2, z: (lb[1] + lb[3]) / 2, with: `${id} cut by the pad`, amount: w / 2 - d });
    };
    src.roads.forEach((r, i) => { if (r.k === 'main' || r.k === 'street') test(roadLine(r.p, r.w), r.w, 'source-cut', `${r.k} ${i}${r.n ? ' ' + r.n : ''}`); else if (r.bike === 2 && (r.k === 'path' || r.k === 'walk')) test(roadLine(r.p, r.w, false), r.w, 'source-cut', `cycleway ${i}`); });
    src.rails.forEach((r, i) => test(r.p, BED_W, 'source-cut', `track ${i}`));
  }
  return out;
}


// ── level surfaces (S0006 38) ──
export const LEVEL_STEP = 0.02;     // m: the largest step between two drawn surfaces along a carriageway
/** `width-step`: two car roads that continue into each other (js/core/placement.ts `evenWidths`) with different widths: the drawn edge and kerb jump sideways at the node. */
export function auditWidthSteps(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [], roads = plan.osm.roads;
  for (const [a, b] of continuations(roads)) {
    if (Math.abs(roads[a].w - roads[b].w) < 0.3) continue;
    const p = roads[a].p, q = roads[b].p, ends = [[p[0], p[1]], [p[p.length - 2], p[p.length - 1]]];
    const e = ends.reduce((m, c) => Math.min(Math.hypot(c[0] - q[0], c[1] - q[1]), Math.hypot(c[0] - q[q.length - 2], c[1] - q[q.length - 1])) < Math.min(Math.hypot(m[0] - q[0], m[1] - q[1]), Math.hypot(m[0] - q[q.length - 2], m[1] - q[q.length - 1])) ? c : m);
    if (Math.abs(e[0]) < plan.osm.half - 4 && Math.abs(e[1]) < plan.osm.half - 4) out.push({ cat: 'width-step', x: e[0], z: e[1], with: `road ${a} / road ${b}`, amount: Math.abs(roads[a].w - roads[b].w) });
  }
  return out;
}
/** `level-step`: the height of the top drawn surface (carriageway, car park, track bed, footway, bike lane; paint is a decal and not counted) sampled every metre along each carriageway
 *  centre line and both lane centres: no step above `LEVEL_STEP` between two samples. `layers` is the table of ground layers (js/near-ring.ts LAYER). */
export function auditLevel(plan: Plan, layers: { road: number; lot: number; bed: number; path: number; bike: number }): GeoFinding[] {
  const out: GeoFinding[] = [], osm = plan.osm, lots = (osm.parking || []).map((g) => ({ r: g.p, box: ringBox(g.p) }));
  const strips: { y: number; line: Line; hw: number; box: Box4 }[] = [];
  const add = (y: number, line: Line, w: number): void => { if (line.length >= 4) strips.push({ y, line, hw: w / 2, box: ringBox(line) }); };
  osm.roads.forEach((r) => { if (r.k === 'walk' || r.k === 'path') add(layers.path, roadLine(r.p, r.w, false), r.w); });
  plan.walks.forEach((w) => add(layers.path, w.p, w.w));
  plan.bikeLanes.forEach((l) => add(layers.bike, l.p, l.w));
  plan.tramBeds.forEach((b) => add(layers.bed, b.p, BED_W));
  const bedFills = (plan.bedFills || []).map((f) => ({ f, box: ringBox(f) }));
  const top = (x: number, z: number): number => {
    let y = layers.road;
    for (const s of strips) if (s.y > y && x > s.box[0] - s.hw && x < s.box[2] + s.hw && z > s.box[1] - s.hw && z < s.box[3] + s.hw && pointLine(x, z, s.line) < s.hw) y = s.y;
    if (layers.bed > y) for (const bf of bedFills) if (x > bf.box[0] && x < bf.box[2] && z > bf.box[1] && z < bf.box[3] && pointInRing(bf.f, x, z)) { y = layers.bed; break; }
    if (layers.lot > y) for (const l of lots) if (x > l.box[0] && x < l.box[2] && z > l.box[1] && z < l.box[3] && pointInRing(l.r, x, z)) { y = layers.lot; break; }
    return y;
  };
  osm.roads.forEach((r, ri) => {
    if (!isCar(r) || r.p.length < 4) return;
    for (const off of [0, r.w / 4, -r.w / 4]) {
      const line = off ? offsetLine(roadLine(r.p, r.w), off) : roadLine(r.p, r.w);
      let prev = NaN, px = 0, pz = 0;
      for (let i = 0; i + 3 < line.length; i += 2) {
        const x0 = line[i], z0 = line[i + 1], l = Math.hypot(line[i + 2] - x0, line[i + 3] - z0), k = Math.max(1, Math.ceil(l));
        for (let s = 0; s < k; s++) {
          const x = x0 + (line[i + 2] - x0) * s / k, z = z0 + (line[i + 3] - z0) * s / k;
          if (Math.abs(x) > osm.half - 4 || Math.abs(z) > osm.half - 4) { prev = NaN; continue; }
          const y = top(x, z);
          if (prev === prev && Math.abs(y - prev) > LEVEL_STEP + 1e-6) out.push({ cat: 'level-step', x: px, z: pz, with: `road ${ri}`, amount: Math.abs(y - prev) });
          prev = y; px = x; pz = z;
        }
      }
    }
  });
  return out;
}


/** `no-markings`: a carriageway of main road or street class longer than `MARK_MIN` m, inside the ring, with no centre, divider or edge line piece on it. A street that carries a tram bed
 *  (paint stays off the track) or that lies under the construction site pad is left out. */
export const MARK_MIN = 20;
export function auditMarkings(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [], osm = plan.osm, P = padBox(plan.site.pad);
  osm.roads.forEach((r, ri) => {
    if (!(r.k === 'main' || r.k === 'street') || lineLength(r.p) < MARK_MIN) return;
    const n = r.p.length / 2; let inside = true;
    for (let i = 0; i < n; i++) if (Math.abs(r.p[2 * i]) > osm.half - 12 || Math.abs(r.p[2 * i + 1]) > osm.half - 12) inside = false;
    if (!inside) return;
    for (const b of plan.tramBeds) for (let i = 0; i + 1 < b.p.length; i += 2) if (pointLine(b.p[i], b.p[i + 1], r.p) < r.w / 2) return;
    for (let i = 0; i < n; i++) if (r.p[2 * i] > P[0] - 25 && r.p[2 * i] < P[2] + 25 && r.p[2 * i + 1] > P[1] - 25 && r.p[2 * i + 1] < P[3] + 25) return;
    const has = plan.detail.dashes.some((d) => pointLine((d[0] + d[2]) / 2, (d[1] + d[3]) / 2, r.p) < r.w / 2);
    if (!has) out.push({ cat: 'no-markings', x: r.p[0], z: r.p[1], with: `road ${ri}`, amount: lineLength(r.p) });
  });
  return out;
}
/** `junction-notch`: where two car roads that run on in line meet with different widths, or where two arms of a node meet at a corner, the outline must be closed by a fill (js/core/junction-fill.ts):
 *  every `junctionFills` fill is checked to be in the plan, and the gap between neighbouring arms is probed (a point just outside the narrow edge, one metre past the node, must be asphalt). */
export function auditNotches(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [], have = new Set(plan.fills.map((f) => `${Math.round(f[0] * 10)},${Math.round(f[1] * 10)}`));
  for (const f of junctionFills(plan.osm.roads, plan.osm.half)) {
    const P = padBox(plan.site.pad), H = plan.osm.half - 4;
    let skip = false;       // beside the pad and at the edge of the ring the fill is left out on purpose (placement.ts applyFills)
    for (let i = 0; i < f.ring.length; i += 2) if (Math.abs(f.ring[i]) > H || Math.abs(f.ring[i + 1]) > H || (f.ring[i] > P[0] - 3 && f.ring[i] < P[2] + 3 && f.ring[i + 1] > P[1] - 3 && f.ring[i + 1] < P[3] + 3)) skip = true;
    for (let i = 0; i < f.ring.length && !skip; i += 2) for (const t of plan.site.tram) if (pointLine(f.ring[i], f.ring[i + 1], t.p) < t.w / 2 + 0.5) skip = true;       // a track bed lies in the corner: no fill
    if (!skip && !have.has(`${Math.round(f.ring[0] * 10)},${Math.round(f.ring[1] * 10)}`)) out.push({ cat: 'junction-notch', x: f.x, z: f.z, with: `${f.kind} of roads ${f.arms.join(' / ')}` });
  }
  return out;
}


/** `platform-on-road` / `platform-on-track` / `platform-on-bike`: a tram platform (beside its track, js/core/placement.ts `planTram`) over a carriageway, over any track bed (own or other), or over a bike lane. */
export function auditPlatforms(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [];
  for (const pl of plan.platforms) {
    const r = plan.tramLines[pl.line]; if (!r) continue;
    const off = pl.off ?? 2.75, w = pl.w ?? 2.4, halfL = pl.r || 7, [tx, tz, dx, dz] = pointAt(r, pl.s);
    const expX = tx - dz * pl.side * off, expZ = tz + dx * pl.side * off;
    const ring = Math.hypot(pl.x - expX, pl.z - expZ) < 0.15 ? platformRing(r, pl.s, pl.side, off, w, halfL) : boxRing(pl.x, pl.z, w / 2, halfL, Math.atan2(dx, dz)), box = ringBox(ring);
    for (const g of plan.site.carriage) if (boxHit(box, g.box, 0) && ringLine(ring, g.p, box, g.w / 2) < g.w / 2 - 0.05) { out.push({ cat: 'platform-on-road', x: pl.x, z: pl.z, with: `road ${g.id}` }); break; }
    for (const g of plan.site.tram) if (boxHit(box, g.box, 0) && ringLine(ring, g.p, box, g.w / 2) < g.w / 2 - 0.05) { out.push({ cat: 'platform-on-track', x: pl.x, z: pl.z, with: `track ${-1 - g.id}` }); break; }
    for (const b of plan.site.bikes) if (boxHit(box, b.box, 0) && ringLine(ring, b.p, box, b.w / 2) < b.w / 2 - 0.05) { out.push({ cat: 'platform-on-bike', x: pl.x, z: pl.z, with: `bike ${b.id}` }); break; }
  }
  return out;
}

/** `stop-on-road` / `stop-on-track` / `stop-on-bike`: a bus stop shelter (footprint of `stop`, js/core/placement.ts) over a carriageway, a tram track bed, or a bike lane. */
export function auditBusStops(plan: Plan): GeoFinding[] {
  const out: GeoFinding[] = [], seen = new Set<string>();
  const spots: { x: number; z: number; rot: number }[] = [
    ...(plan.items?.stop ?? []).map(([x, , z, rot]) => ({ x, z, rot })),
    ...(plan.busStops ?? []).map((b) => ({ x: b.x, z: b.z, rot: b.rot })),
  ];
  for (const s of spots) {
    const k = `${Math.round(s.x * 10)},${Math.round(s.z * 10)}`; if (seen.has(k)) continue; seen.add(k);
    const ring = footprint('stop', s.x, s.z, s.rot), box = ringBox(ring);
    for (const g of plan.site.carriage) if (boxHit(box, g.box, 0) && ringLine(ring, g.p, box, g.w / 2) < g.w / 2 - 0.05) { out.push({ cat: 'stop-on-road', x: s.x, z: s.z, with: `road ${g.id}` }); break; }
    for (const g of plan.site.tram) if (boxHit(box, g.box, 0) && ringLine(ring, g.p, box, g.w / 2) < g.w / 2 - 0.05) { out.push({ cat: 'stop-on-track', x: s.x, z: s.z, with: `track ${-1 - g.id}` }); break; }
    for (const b of plan.site.bikes) if (boxHit(box, b.box, 0) && ringLine(ring, b.p, box, b.w / 2) < b.w / 2 - 0.05) { out.push({ cat: 'stop-on-bike', x: s.x, z: s.z, with: `bike ${b.id}` }); break; }
  }
  return out;
}

/** Combined stop audit (`auditPlatforms` + `auditBusStops`): every bus shelter and tram platform beside the track/kerb, never on it. */
export const auditStops = (plan: Plan): GeoFinding[] => [...auditPlatforms(plan), ...auditBusStops(plan)];

/** `path-on-road`: a footway or sidewalk piece as drawn (`plan.paths`) with its centre line more than 0.3 m inside a carriageway, a junction fill or a paved track bed. */
export function auditPaths(plan: Plan, paths = plan.paths): GeoFinding[] {
  const out: GeoFinding[] = [], on = asphaltTester(plan.osm.roads, plan.fills, plan.tramBeds, plan.bedFills);
  paths.forEach((q, qi) => {
    for (let i = 0; i + 3 < q.p.length; i += 2) {
      const x0 = q.p[i], z0 = q.p[i + 1], l = Math.hypot(q.p[i + 2] - x0, q.p[i + 3] - z0), k = Math.max(1, Math.ceil(l));
      for (let s = 0; s <= k; s++) { const x = x0 + (q.p[i + 2] - x0) * s / k, z = z0 + (q.p[i + 3] - z0) * s / k; if (on(x, z, 0.3)) { out.push({ cat: 'path-on-road', x, z, with: `path ${qi}` }); return; } }
    }
  });
  return out;
}

/** `walker-on-bikelane` (S0006 40): the walking routes (`plan.routes.walk`) with the walker's 0.5 m side of the line and its body (0.3 m) must not touch a bike lane: sampled every metre on both
 *  sides of every route. A walker crosses a lane only where the lane is cut for a marked crossing (the planner cuts every lane there), so any contact is a finding. */
export const WALKER_BODY = 0.3;
export function auditWalkers(plan: Plan, routes = plan.routes.walk, lanes = plan.bikeLanes): GeoFinding[] {
  const out: GeoFinding[] = [];
  routes.forEach((p, ri) => {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, l = Math.hypot(dx, dz) || 1, k = Math.max(1, Math.ceil(l));
      for (let s = 0; s <= k; s++) for (const side of [-0.5, 0, 0.5]) {
        const x = x0 + dx * s / k - dz / l * side, z = z0 + dz * s / k + dx / l * side;
        if (onBikeLane(lanes, x, z, WALKER_BODY) >= 0) { out.push({ cat: 'walker-on-bikelane', x, z, with: `route ${ri}` }); return; }
      }
    }
  });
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

export const geometryAudit = (plan: Plan, landmarks: Ring[] = [], layers: Record<string, Layer> = {}): GeoFinding[] => [...auditKerbs(plan), ...auditFootprints(plan, landmarks), ...auditRoadOverlap(plan), ...auditSite(plan), ...auditWidthSteps(plan), ...auditStops(plan), ...auditPaths(plan), ...auditWalkers(plan), ...auditNotches(plan), ...auditMarkings(plan), ...(layers.road && layers.lot && layers.bed && layers.path && layers.bike ? auditLevel(plan, { road: layers.road.y, lot: layers.lot.y, bed: layers.bed.y, path: layers.path.y, bike: layers.bike.y }) : []), ...auditLayers(layers)];
export const countGeo = (f: GeoFinding[]): Record<string, number> => { const o: Record<string, number> = {}; for (const x of f) o[x.cat] = (o[x.cat] || 0) + 1; return o; };
