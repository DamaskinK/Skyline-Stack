// Free camera (S0006 30): pure maths of the fly-around view, no Three.js. Frame as everywhere: metres, x east, z south, y up.
// `moveFree` turns the keys into a velocity, `clampFree` keeps the camera over the ground, under the ceiling, inside the loaded city and out of the buildings
// and landmark hulls (a push out to the nearest wall, plus a margin), so the same input gives the same path every time.
import { FREECAM as F } from '../config.js';
import { pointInRing, ringBox, type Ring, type Box4 } from './geometry2d.js';

export interface FreeObstacle { r: Ring; box: Box4; h: number }
export interface FreeLimits { minH: number; maxH: number; radius: number; margin: number }
export const FREE_LIMITS: FreeLimits = { minH: F.minH, maxH: F.maxH, radius: F.radius, margin: F.margin };
export type V3 = [number, number, number];

/** Obstacles from the plan of the near ring: houses with their real height (or the level count), landmark hulls with a tall default. */
export function freeObstacles(buildings: { r: Ring; box?: Box4; i: number }[], osm: { h?: number; lv?: number }[], landmarks: { r: Ring; box?: Box4 }[]): FreeObstacle[] {
  const out: FreeObstacle[] = [];
  for (const b of buildings) { const o = osm[b.i]; out.push({ r: b.r, box: b.box ?? ringBox(b.r), h: o?.h ?? (o?.lv ? o.lv * 3.2 + 2 : F.unknownH) }); }
  for (const l of landmarks) out.push({ r: l.r, box: l.box ?? ringBox(l.r), h: F.landmarkH });
  return out;
}

/** Nearest point of the ring's edge to (x, z), with the distance. */
function nearestEdge(r: Ring, x: number, z: number): { x: number; z: number; d: number } {
  let best = { x, z, d: Infinity };
  for (let i = 0, n = r.length / 2; i < n; i++) {
    const j = (i + 1) % n, ax = r[2 * i], az = r[2 * i + 1], bx = r[2 * j], bz = r[2 * j + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d };
  }
  return best;
}

/** Clamp a position: height band, city radius, then out of every obstacle the camera is low enough to hit (a few passes, for two walls side by side). */
export function clampFree(p: V3, obstacles: FreeObstacle[], lim: FreeLimits = FREE_LIMITS): V3 {
  let [x, y, z] = p;
  y = Math.min(lim.maxH, Math.max(lim.minH, y));
  const d = Math.hypot(x, z); if (d > lim.radius) { x *= lim.radius / d; z *= lim.radius / d; }
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const o of obstacles) {
      if (y > o.h + lim.minH) continue;                                                  // over the roof
      const m = lim.margin;
      if (x < o.box[0] - m || x > o.box[2] + m || z < o.box[1] - m || z > o.box[3] + m) continue;
      const inside = pointInRing(o.r, x, z), e = nearestEdge(o.r, x, z);
      if (!inside && e.d >= m) continue;
      // out through the nearest wall: from the edge point away from the inside, margin further
      let nx = x - e.x, nz = z - e.z; const nl = Math.hypot(nx, nz);
      if (inside || nl < 1e-6) {                                                         // inside: towards the outside = away from the ring's centre side of the wall
        const c = centre(o.r); nx = e.x - c[0]; nz = e.z - c[1]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        // probe which side of the edge point is outside
        if (pointInRing(o.r, e.x + nx * 0.05, e.z + nz * 0.05)) { nx = -nx; nz = -nz; }
      } else { nx /= nl; nz /= nl; }
      x = e.x + nx * m; z = e.z + nz * m; moved = true;
    }
    if (!moved) break;
  }
  return [x, y, z];
}
function centre(r: Ring): [number, number] { let sx = 0, sz = 0; const n = r.length / 2; for (let i = 0; i < n; i++) { sx += r[2 * i]; sz += r[2 * i + 1]; } return [sx / n, sz / n]; }

export interface FreeKeys { fwd: number; right: number; up: number; fast: boolean }   // -1, 0 or 1 each

/** Velocity (m/s) for the keys at a view direction: forward follows the look direction (pitch included), strafe stays level, up is world up. */
export function moveFree(yaw: number, pitch: number, k: FreeKeys, speed = F.speed): V3 {
  const s = speed * (k.fast ? F.fast : 1), cp = Math.cos(pitch);
  const fx = Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = Math.sin(yaw);
  let vx = fx * k.fwd + rx * k.right, vy = fy * k.fwd + k.up, vz = fz * k.fwd + rz * k.right;
  const l = Math.hypot(vx, vy, vz); if (l > 1) { vx /= l; vy /= l; vz /= l; }
  return [vx * s, vy * s, vz * s];
}

/** Look direction for a yaw (0 = north, -z; turns clockwise seen from above) and a pitch (up positive). */
export function lookDir(yaw: number, pitch: number): V3 { const cp = Math.cos(pitch); return [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp]; }
/** The yaw and pitch that look along a direction. */
export function yawPitchOf(d: V3): { yaw: number; pitch: number } { return { yaw: Math.atan2(d[0], -d[2]), pitch: Math.asin(Math.max(-1, Math.min(1, d[1] / (Math.hypot(...d) || 1)))) }; }
export const clampPitch = (p: number): number => Math.max(-F.maxPitch, Math.min(F.maxPitch, p));
