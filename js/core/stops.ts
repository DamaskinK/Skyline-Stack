// Bus stops on the traffic routes (S0005 09), plain data without Three.js: which routes lie on a real bus line (route=bus relations of the
// OSM extract), and where on a route a bus stops for a stop post on the pavement (and in which direction: the stop is on the right of the bus).
import { project } from './tram-route.js';
import { pointLine } from './geometry2d.js';
import { busOk, ROUTE_END, routeAt } from './traffic.js';
import type { Route, At } from './traffic.js';

export const BUS_DOOR = 3;          // metres: the front axle of a stopped bus stands this far past the stop post (the doors are behind the axle)
export interface StopPost { x: number; z: number }

/** Marks r.line on every route: true when most of it lies within 3.5 m of a bus line way, false when not. Returns how many routes are on a line;
 *  when none is (no data, or the lines are all outside the extract) r.line stays undefined and every bus street is open to buses. */
export function markBusLines(routes: Route[], lines: number[][]): number {
  for (const r of routes) r.line = undefined;
  if (!lines.length) return 0;
  let n = 0; const on: boolean[] = [];
  for (const r of routes) {
    let hit = 0, all = 0;
    for (let s = 0; s <= r.len; s += 4) {
      const q: At = { x: 0, z: 0, tx: 0, tz: 1 }; routeAt(r, s, 1, 0, q); all++;
      if (lines.some((l) => pointLine(q.x, q.z, l) < 3.5)) hit++;
    }
    on.push(all > 0 && hit / all >= 0.7); if (on[on.length - 1]) n++;
  }
  if (n) routes.forEach((r, i) => { r.line = on[i]; });
  return n;
}

/** Puts the stops onto the bus routes: each post goes to the nearest route a bus can take within reach of the kerb. A stop at the end of a route
 *  or beside a street no bus takes gets no mark (the shelter stays). Returns how many stops got a mark. */
export function snapBusStops(routes: Route[], posts: StopPost[]): number {
  for (const r of routes) r.stops = [];
  let n = 0;
  posts.forEach((p, id) => {
    // the nearest route and every route that runs along the same piece of street (one-way streets are chained into longer routes that overlap)
    const hits: { r: Route; s: number; d: number }[] = [];
    for (const r of routes) {
      if (!busOk(r)) continue;
      const q = project(r, p.x, p.z); if (q.d > r.w / 2 + 6) continue;
      hits.push({ r, s: q.s, d: q.d });
    }
    if (!hits.length) return;
    const nearest = Math.min(...hits.map((h) => h.d));
    for (const best of hits.filter((h) => h.d <= nearest + 0.35)) {
      const r = best.r, at: At = { x: 0, z: 0, tx: 0, tz: 1 }; routeAt(r, best.s, 1, 0, at);
      const side = (p.x - at.x) * -at.tz + (p.z - at.z) * at.tx;               // > 0: the post is on the right of a bus going forward
      const d = r.ow || (side >= 0 ? 1 : -1), lo = ROUTE_END + 3, hi = r.len - ROUTE_END - 3, s0 = best.s + d * BUS_DOOR;
      if (hi <= lo || s0 < lo - 14 || s0 > hi + 14) continue;           // a stop at the very end of a street piece: the bus stops a little before the end of it
      r.stops.push({ s: Math.min(hi, Math.max(lo, s0)), d, id });
    }
    if (routes.some((r) => r.stops.some((m) => m.id === id))) n++;
  });
  return n;
}
