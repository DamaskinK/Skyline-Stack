// The square between Aupark and the Red Army monument (S0008 05): round stone benches of different sizes with young trees, as plain data and footprints.
// Three shapes, all instanced by js/square-benches.ts with a unit radius and scaled in the plane by `s`:
//   drum: a low round block, the top is a seat;  ring: a round bench round a ring of grass with a young tree;  kerb: only a low stone ring round the grass of a tree.
// The footprints and the seats are computed here, so the placement plan (js/core/placement.ts) keeps every object clear of them and the people sit on the rim.
import type { Ring } from './geometry2d.js';
import { circleRing } from './geometry2d.js';

export type BenchClass = 'drum' | 'ring' | 'kerb';
/** One bench: `s` = outer radius in metres (the stone footing reaches `FOOT` times that), `tree` = scale of the young tree in the middle of a ring or kerb (0 = none). */
export interface SquareBench { cls: BenchClass; x: number; z: number; s: number; tree?: number }
/** The square of a plot, in the frame of that plot. */
export interface SquareSpec {
  ring: number[];                       // the paved ground (grey setts)
  benches: SquareBench[];
  lamps: [number, number][];            // street lamps, tried in this order
  routes: number[][];                   // the lines people walk across the square
}

/** Height of the top of a bench in the world: the figures of js/fx.ts sit with the thighs 0.5 m above their spot (a 5 cm footway plane), so the rim is 0.55 m. */
export const RIM_TOP = 0.55;
export const FOOT = 1.12;               // radius of the stone footing, in units of the outer radius
/** The inner radius (grass) of a ring or kerb in units of the outer radius. */
export const INNER: Record<BenchClass, number> = { drum: 0, ring: 0.45, kerb: 0.86 };

/** The footprints of a bench: one convex ring for a drum, sectors (a hair apart, the audit wants 5 cm between solid things) for a ring or a kerb, so that the tree in the middle stands free. */
export function benchRings(b: SquareBench): Ring[] {
  const R = b.s * FOOT;
  if (b.cls === 'drum') return [circleRing(b.x, b.z, R / Math.cos(Math.PI / 16), 16)];
  const n = 12, ri = b.s * INNER[b.cls], out: Ring[] = [];
  const gap = 0.045;                    // metres between two sectors, on each side
  for (let k = 0; k < n; k++) {
    const a0 = 2 * Math.PI * k / n, a1 = 2 * Math.PI * (k + 1) / n, ro = R / Math.cos(Math.PI / n);
    const p: number[] = [];
    for (const [a, r, sg] of [[a0, ri, 1], [a0, ro, 1], [a1, ro, -1], [a1, ri, -1]] as [number, number, number][]) {
      const aa = a + sg * gap / r;
      p.push(b.x + Math.cos(aa) * r, b.z + Math.sin(aa) * r);
    }
    out.push(p);
  }
  return out;
}

/** Where people sit: on the rim, a body's width apart, facing outwards (`rot` is the heading of js/fx.ts: 0 looks along +z). At most four to a bench. */
export function seatSpots(b: SquareBench): { x: number; z: number; rot: number }[] {
  if (b.cls === 'kerb') return [];
  const rr = b.cls === 'drum' ? Math.max(0.3, b.s - 0.42) : b.s * (1 + INNER.ring) / 2 + 0.1, n = Math.max(1, Math.min(4, Math.floor(2 * Math.PI * rr / 1.7)));
  const a0 = ((Math.sin(b.x * 12.9898 + b.z * 78.233) * 43758.5453) % 1 + 1) % 1 * 2 * Math.PI, out: { x: number; z: number; rot: number }[] = [];
  for (let k = 0; k < n; k++) {
    const a = a0 + 2 * Math.PI * k / n, dx = Math.cos(a), dz = Math.sin(a);
    out.push({ x: b.x + dx * rr, z: b.z + dz * rr, rot: Math.atan2(dx, dz) });
  }
  return out;
}

/** The circles a walker must keep out of: the footing of every bench plus `margin` (a body is 0.5 m wide, the route has a side of 0.45 m). */
export function benchCircles(benches: SquareBench[], margin = 0.75): { x: number; z: number; r: number }[] {
  return benches.map((b) => ({ x: b.x, z: b.z, r: b.s * FOOT + margin }));
}

/** A walking line bent round the benches: where a segment passes through a bench circle, a point on the circle on the side the line already passes is put in. Deterministic; the
 *  result keeps at least `c.r` between the line and the centre of every circle (the corners of the detour lie on a circle 12 % wider, so the legs stay outside too). */
export function detourRoute(line: number[], circles: { x: number; z: number; r: number }[]): number[] {
  let pts: [number, number][] = [];
  for (let i = 0; i < line.length; i += 2) pts.push([line[i], line[i + 1]]);
  for (let round = 0; round < 40; round++) {
    let changed = false;
    for (let i = 0; i + 1 < pts.length && !changed; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      if (l2 < 1e-9) continue;
      for (const c of circles) {
        const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - c.x, pz - c.z);
        if (d >= c.r - 1e-6) continue;
        let nx = px - c.x, nz = pz - c.z; const nl = Math.hypot(nx, nz);
        if (nl < 1e-6) { const l = Math.sqrt(l2); nx = -dz / l; nz = dx / l; } else { nx /= nl; nz /= nl; }
        pts.splice(i + 1, 0, [c.x + nx * c.r * 1.12, c.z + nz * c.r * 1.12]); changed = true; break;
      }
    }
    if (!changed) break;
  }
  return pts.flatMap((p) => p);
}
