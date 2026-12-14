// The pose of a bus on its path (S0007 04): the axles run on the path, the overhangs and the joint follow from them. js/world.ts draws the bus
// in this pose and js/core/road-traffic.ts gives its bodies from it, so what the simulation checks (overlaps, walkers) is what the player sees.
// Pure and deterministic. Frame: metres, x east, z south.
import type { Body } from './road-traffic.js';

/** Axles of the DPMK buses (js/buses.ts BUS keeps the same numbers for the models). */
export const BUS_AXLES = {
  front: 2.75,               // front axle to the front bumper
  wheelbase: 5.95,           // front axle to the rear (bus12) or middle (bus18) axle
  pivotBack: 1.75,           // bus18: middle axle to the joint pivot
  rearAxle: 4.95,            // bus18: pivot to the rear axle
  len12: 12.1, len18: 18.75,
};
/** A point on the path `ds` m behind the front axle, with the path's unit tangent. */
export type BusSample = (ds: number, out: { x: number; z: number; tx: number; tz: number }) => void;
/** x, z: the rear axle (bus12) or the joint pivot (bus18); hx, hz: unit heading of the bus12 or the bus18 front section; rx, rz: of the bus18 rear
 *  section (the same as h for bus12); fx, fz, ftx, ftz: the front axle and the path tangent there (the steer of the front wheels). */
export interface BusPose { x: number; z: number; hx: number; hz: number; rx: number; rz: number; fx: number; fz: number; ftx: number; ftz: number; art: boolean }

const at = { x: 0, z: 0, tx: 0, tz: 0 };
/** The pose of a bus whose path is given by `sample`; `art`: the articulated 18 m bus. */
export function busPose(sample: BusSample, art: boolean, out: BusPose): BusPose {
  sample(0, at); const fx = at.x, fz = at.z; out.fx = fx; out.fz = fz; out.ftx = at.tx; out.ftz = at.tz;
  sample(BUS_AXLES.wheelbase, at);
  let hx = fx - at.x, hz = fz - at.z; const hl = Math.hypot(hx, hz);
  if (hl > 1e-6) { hx /= hl; hz /= hl; } else { hx = at.tx; hz = at.tz; }
  out.hx = hx; out.hz = hz; out.art = art;
  if (!art) { out.x = at.x; out.z = at.z; out.rx = hx; out.rz = hz; return out; }
  const px = at.x - hx * BUS_AXLES.pivotBack, pz = at.z - hz * BUS_AXLES.pivotBack;
  sample(BUS_AXLES.wheelbase + BUS_AXLES.pivotBack + BUS_AXLES.rearAxle, at);
  let rx = px - at.x, rz = pz - at.z; const rl = Math.hypot(rx, rz);
  if (rl > 1e-6) { rx /= rl; rz /= rl; } else { rx = hx; rz = hz; }
  out.x = px; out.z = pz; out.rx = rx; out.rz = rz;
  return out;
}

/** The bodies of a bus in `pose` as drawn: one rectangle (bus12) or the front and rear sections (bus18), `wid` m wide. */
export function busBodies(pose: BusPose, wid: number, out: Body[]): void {
  const b = wid / 2, nose = BUS_AXLES.front + BUS_AXLES.wheelbase;
  if (!pose.art) {
    const c = (nose - (BUS_AXLES.len12 - nose)) / 2;       // the middle of the body ahead of the rear axle
    out.push({ x: pose.x + pose.hx * c, z: pose.z + pose.hz * c, ux: pose.hx, uz: pose.hz, a: BUS_AXLES.len12 / 2, b });
    return;
  }
  const f = (nose + BUS_AXLES.pivotBack) / 2, r = (BUS_AXLES.len18 - nose - BUS_AXLES.pivotBack) / 2;     // half lengths: pivot to the front bumper, pivot to the tail
  out.push({ x: pose.x + pose.hx * f, z: pose.z + pose.hz * f, ux: pose.hx, uz: pose.hz, a: f, b });
  out.push({ x: pose.x - pose.rx * r, z: pose.z - pose.rz * r, ux: pose.rx, uz: pose.rz, a: r, b });
}
