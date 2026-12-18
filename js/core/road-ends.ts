// Where a service way ends short of the road it leads to (S0008 06). OpenStreetMap often ends a service way on the outline of something else (a pedestrian area,
// a car park, a ramp) a metre or two before the carriageway the cars really join; drawn with square ends, that left a strip of grass between the two asphalts.
// The join is drawn only (the traffic does not drive it): from the end of the service way, along its own last direction, onto the centre line of the carriageway in
// front of it. Pure and deterministic. Frame: metres, x east, z south.
import { pointLine, roadLine } from './geometry2d.js';
import type { Line } from './geometry2d.js';
import type { OsmRoad } from '../types.js';

export const JOIN_GAP = 3;           // m: the largest grass gap between the end of a service way and the edge of the carriageway ahead that is closed
export const JOIN_AHEAD = 0.5;       // the carriageway lies ahead: the cosine between the way's last direction and the line to it is at least this

const isCar = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street' || r.k === 'lane';

/** Nearest point of a polyline to (x, z). */
function nearest(p: Line, x: number, z: number): [number, number, number] {
  let best: [number, number, number] = [p[0], p[1], Infinity];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz, t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < best[2]) best = [qx, qz, d];
  }
  return best;
}

/** The joins to draw: for every end of a service way ('lane') that lies off every other carriageway and has one ahead within JOIN_GAP of its edge, the line from
 *  the end to the centre line of that carriageway (with the width of the service way). `skip(x, z)`: ends the caller handles itself (the site gate, the plot edge). */
export function laneJoins(roads: OsmRoad[], skip: (x: number, z: number) => boolean = () => false): { p: Line; w: number }[] {
  const cars = roads.map((r, i) => ({ r, i, l: roadLine(r.p, r.w) })).filter(({ r }) => isCar(r));
  const out: { p: Line; w: number }[] = [];
  for (const { r, i } of cars) {
    if (r.k !== 'lane' || r.p.length < 4) continue;
    const n = r.p.length;
    for (const [e, f] of [[0, 2], [n - 2, n - 4]]) {
      const x = r.p[e], z = r.p[e + 1], px = r.p[f], pz = r.p[f + 1], l = Math.hypot(x - px, z - pz); if (l < 1e-6 || skip(x, z)) continue;
      const tx = (x - px) / l, tz = (z - pz) / l;
      if (cars.some((o) => o.i !== i && pointLine(x, z, o.l) < o.r.w / 2 + 0.05)) continue;          // it ends on asphalt already
      let best: { x: number; z: number; d: number } | null = null;
      for (const o of cars) {
        if (o.i === i) continue;
        const [qx, qz, d] = nearest(o.l, x, z); if (d - o.r.w / 2 > JOIN_GAP || d < 1e-6) continue;
        if (((qx - x) * tx + (qz - z) * tz) / d < JOIN_AHEAD) continue;
        if (!best || d < best.d) best = { x: qx, z: qz, d };
      }
      if (best) out.push({ p: [x, z, best.x, best.z], w: r.w });
    }
  }
  return out;
}
