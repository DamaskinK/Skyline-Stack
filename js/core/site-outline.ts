// Where the construction site of a plot stands (S0006 02). A pure function of the placement plan (js/core/placement.ts): the outline is an
// axis-aligned rectangle that holds the tower pad (the foundation, the crane hook's work ring and the crane mast) and grows, side by side, over
// the free ground of the paved square (never beyond it, so nothing the plan placed lies inside) until a road, tram bed, footway, bike lane, car
// park, house, water, landmark footprint or the finished tower of another plot is in the way. The hoarding follows the outline and the gate
// faces the nearest service road. Deterministic: same plan, same outline.
import { boxRing, ringLine, ringRing, ringBox, type Ring } from './geometry2d.js';
import type { Plan, Strip } from './placement.js';

export interface SiteGate { nx: number; nz: number; s: number; at: [number, number] }   // outward normal of the gate side, metres along that side, gate centre on the line
export interface SiteOutline { x0: number; z0: number; x1: number; z1: number; gate: SiteGate; area: number }

export const SITE_PAD: [number, number, number, number] = [-12, -7, 7, 7];   // x0, z0, x1, z1: tower (4 m), hook ring (6 m), the cabin lane; the mast at (-14, -3) is reached by growing -x
export const SITE_MAX = 15;                   // the hoarding never stands outside this square (the same 15 m as the first, fixed fence; PLAZA_HALF + 1)
export const PAD_MARGIN = 0.3;                // the pad (the hole cut in the street network, js/core/placement.ts `planPad`) is the first outline plus this much on every side
export const SITE_GATE_W = 6;                 // clear opening of the gate
export const SITE_STEP = 0.5;
const GAP = 0.6;                              // clearance between the hoarding and any edge of a road, footway, bay or house (the hoarding is 0.2 m thick)

const rectRing = (x0: number, z0: number, x1: number, z1: number): Ring => boxRing((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0);

/** A car park the tower pad stands on: the site takes that lot over (the plan keeps parked cars 3 m off the pad, so no bay is lost; the lot is paved ground, not a road). */
export const onTheLot = (p: Ring): boolean => ringRing(p, rectRing(SITE_PAD[0], SITE_PAD[1], SITE_PAD[2], SITE_PAD[3])) === 0;

/** Everything the outline must keep off, as strips (centre line, full width) and rings. */
export function siteObstacles(plan: Pick<Plan, 'site' | 'osm'>): { strips: Strip[]; rings: { r: Ring; gap: number }[] } {
  const s = plan.site, strips = [...s.carriage, ...s.foot, ...s.bikes, ...s.tram];
  const rings: { r: Ring; gap: number }[] = [];
  for (const o of s.buildings) rings.push({ r: o.r, gap: 1.0 });
  for (const o of [...s.basins, ...s.river, ...s.landmarks, ...(s.paved ?? [])]) rings.push({ r: o.r, gap: 0.8 });       // S0006 44: the paved squares of Kulturpark are no ground for a site
  for (const g of plan.osm.parking || []) if (!onTheLot(g.p)) rings.push({ r: g.p, gap: 0.4 });
  for (const t of s.towers) rings.push({ r: boxRing(t.x, t.z, t.r, t.r, 0), gap: 1.0 });
  return { strips, rings };
}

/** The smallest distance between the rectangle and the nearest thing it must keep off, minus the clearance each needs (negative = it is in the way). */
export function siteClearance(plan: Pick<Plan, 'site' | 'osm'>, x0: number, z0: number, x1: number, z1: number, obs = siteObstacles(plan)): number {
  const r = rectRing(x0, z0, x1, z1), box = ringBox(r);
  let worst = Infinity;
  for (const s of obs.strips) {
    if (s.box[0] > box[2] + 8 || s.box[2] < box[0] - 8 || s.box[1] > box[3] + 8 || s.box[3] < box[1] - 8) continue;
    worst = Math.min(worst, ringLine(r, s.p, box, 8) - s.w / 2 - GAP);
  }
  for (const o of obs.rings) {
    const b = ringBox(o.r); if (b[0] > box[2] + 8 || b[2] < box[0] - 8 || b[1] > box[3] + 8 || b[3] < box[1] - 8) continue;
    worst = Math.min(worst, ringRing(r, o.r) - o.gap);
  }
  return worst;
}

/** Nearest point of a carriageway (service roads first: lane, then street; a main road only when no other is near) to the point (x, z); null when there is none. */
function nearestRoad(plan: Pick<Plan, 'site' | 'osm'>, x: number, z: number): [number, number] | null {
  let best = Infinity, at: [number, number] | null = null;
  const roads = plan.osm.roads, kinds = [['lane', 'street'], ['main']];
  for (const ks of kinds) {
    for (const r of roads) {
      if (!ks.includes(r.k)) continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        for (let t = 0; t <= 1.0001; t += 0.1) {                                 // samples along each segment: good enough to pick a side
          const px = r.p[i] + (r.p[i + 2] - r.p[i]) * t, pz = r.p[i + 1] + (r.p[i + 3] - r.p[i + 1]) * t, d = Math.hypot(px - x, pz - z);
          if (d < best) { best = d; at = [px, pz]; }
        }
      }
    }
    if (at && best < 70) return at;                                              // a service road within 70 m wins over any main road
  }
  return at;
}

export function fitSiteOutline(plan: Pick<Plan, 'site' | 'osm'>): SiteOutline {
  const obs = siteObstacles(plan), M = SITE_MAX, pad = plan.site.pad;
  let [x0, z0, x1, z1] = SITE_PAD;
  const limit = pad ? [pad[0] + PAD_MARGIN, pad[2] - PAD_MARGIN, pad[1] + PAD_MARGIN, pad[3] - PAD_MARGIN] : [-M, M, -M, M];     // x0, x1, z0, z1: inside the pad the street network was cut for (S0006 21)
  if (pad) { x0 = Math.max(x0, limit[0]); x1 = Math.min(x1, limit[1]); z0 = Math.max(z0, limit[2]); z1 = Math.min(z1, limit[3]); }
  const ok = (a: number, b: number, c: number, d: number): boolean => siteClearance(plan, a, b, c, d, obs) >= 0;
  // The pad itself may have a road corner in it on a tight plot: shrink it toward the tower until it is free (never below the tower and its hook ring)
  for (let k = 0; k < 8 && !ok(x0, z0, x1, z1); k++) { x0 += 0.5; z0 += 0.5; x1 -= 0.5; z1 -= 0.5; }
  // grow: -x first (the crane mast stands at -14), then the others in turn, half a metre a step, until every side is stuck
  const sides: ((d: number) => [number, number, number, number])[] = [(d) => [x0 - d, z0, x1, z1], (d) => [x0, z0, x1 + d, z1], (d) => [x0, z0 - d, x1, z1], (d) => [x0, z0, x1, z1 + d]];
  const cur = () => [x0, x1, z0, z1], stuck = [false, false, false, false];
  while (stuck.some((s) => !s)) {
    for (let i = 0; i < 4; i++) {
      if (stuck[i]) continue;
      const c = cur()[i], next = i % 2 ? c + SITE_STEP : c - SITE_STEP;
      if ((i % 2 ? next > limit[i] : next < limit[i]) || !ok(...sides[i](SITE_STEP))) { stuck[i] = true; continue; }
      const [a, b, cc, d] = sides[i](SITE_STEP); x0 = a; z0 = b; x1 = cc; z1 = d;
      if (i === 0 && x0 > limit[0] && !stuck[0]) i--;                            // -x runs on until it is stuck
    }
  }
  // gate: toward the nearest service road, on the side that faces it, as near to it as the side allows, clear of the corners and of the crane mast
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, road = nearestRoad(plan, cx, cz) ?? [0, 1000];
  const dx = (road[0] - cx) / Math.max(1e-6, x1 - x0), dz = (road[1] - cz) / Math.max(1e-6, z1 - z0);       // normalised by the side lengths: which face the road lies beyond
  const side: [number, number] = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dz) || 1];
  const along = side[0] ? [z0, z1] : [x0, x1], want = side[0] ? road[1] : road[0], half = SITE_GATE_W / 2 + 1.5;
  let s = Math.max(along[0] + half, Math.min(along[1] - half, want));
  if (side[0] < 0) { const a = Math.max(along[0] + half, -3 + half), b = along[1] - half; if (s < -3 + half && s > -3 - half - 3) s = Math.max(a, Math.min(b, s)); }   // keep clear of the mast at z = -3 on the -x side
  const gate: SiteGate = { nx: side[0], nz: side[1], s, at: side[0] ? [side[0] > 0 ? x1 : x0, s] : [s, side[1] > 0 ? z1 : z0] };
  return { x0, z0, x1, z1, gate, area: (x1 - x0) * (z1 - z0) };
}

/** True when the point lies inside the outline widened by `m` metres. */
export const inSite = (o: Pick<SiteOutline, 'x0' | 'z0' | 'x1' | 'z1'>, x: number, z: number, m = 0): boolean => x > o.x0 - m && x < o.x1 + m && z > o.z0 - m && z < o.z1 + m;
export const outlineRing = (o: SiteOutline): Ring => rectRing(o.x0, o.z0, o.x1, o.z1);
