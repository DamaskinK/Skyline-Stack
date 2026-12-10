// Signal rules shared by cars, buses, trams and walkers (S0006 01). The cycle itself is `lightState` of js/core/street-detail.ts:
// two groups per junction, group 1 half a period after group 0, so two crossing approaches never show green together (an all-red moment
// of 1 s lies between). A vehicle looks at the arms of the lights near it and stops at the stop line of an arm that shows red, or amber
// when it can still stop. Deterministic: only the clock decides.
import { lightState, PHASE } from './street-detail.js';
import type { Light, LightArm } from './street-detail.js';

export interface SignalSource { lights: Light[]; time(): number }
/** Amber lets a vehicle through when its stop line is closer than this (metres): cars. Trams (slow brakes) use TRAM_CLEAR. */
export const AMBER_CLEAR = 6, TRAM_CLEAR = 13, WALK_TIME = 7;       // WALK_TIME: seconds of red a walker needs left to start across

/** Distance (m) from the point (x, z) driving along (hx, hz) to the stop line of the nearest arm that forbids it to go on, `reach` metres ahead at most; Infinity when the way is free. */
export function stopAhead(lights: Light[], t: number, x: number, z: number, hx: number, hz: number, reach: number, clear = AMBER_CLEAR): number {
  let best = Infinity;
  for (const l of lights) {
    if (Math.abs(l.x - x) > 60 || Math.abs(l.z - z) > 60) continue;
    for (const a of l.arms) {
      if (a.tx * hx + a.tz * hz > -0.85) continue;                   // not driving toward the junction along this arm
      const rx = x - l.x, rz = z - l.z, along = rx * a.tx + rz * a.tz - a.stop, side = rx * -a.tz + rz * a.tx;
      if (Math.abs(side) > 4.5 || along < 0.6 || along > reach) continue;      // behind the line already, or still far away
      const st = lightState(l, a.group, t);
      if (st === 0 || (st === 1 && along < clear)) continue;
      if (along < best) best = along;
    }
  }
  return best;
}
/** Speed factor 0..1 of a car at `x, z` heading `hx, hz`: it ramps down toward a red stop line within 14 m. */
export function carLimit(lights: Light[], t: number, x: number, z: number, hx: number, hz: number): number {
  const d = stopAhead(lights, t, x, z, hx, hz, 14); return d === Infinity ? 1 : Math.max(0, Math.min(1, (d - 2.6) / 5));
}
/** Walkers may start across the zebra of arm `a` (the "walk" lamp of its pedestrian signals): its cars stand at red and red lasts at least WALK_TIME more seconds. */
export function walkOpen(l: Light, a: LightArm, t: number): boolean {
  const u = (((t + l.offset + a.group * PHASE.period / 2) % PHASE.period) + PHASE.period) % PHASE.period;
  return lightState(l, a.group, t) === 2 && PHASE.period - u >= walkNeed(a.zw);
}
export const CROSS_SPEED = 1.4;       // m/s: a walker on a zebra (S0006 36)
/** Seconds of red a walker needs left to start across a zebra of half length `zw`: the 0.9 m to the stripes, the stripes, a margin (never less than WALK_TIME). */
export const walkNeed = (zw = 0): number => Math.max(WALK_TIME, (2 * zw + 1.4) / CROSS_SPEED + 0.8);
/** The arm and light a walker has to wait for when stepping from (x0, z0) to (x1, z1) into the zebra of a signalled arm whose cars may go; null when free. */
export function walkerHold(lights: Light[], t: number, x0: number, z0: number, x1: number, z1: number): { l: Light; a: LightArm } | null {
  for (const l of lights) {
    if (Math.abs(l.x - x1) > 40 || Math.abs(l.z - z1) > 40) continue;
    for (const a of l.arms) {
      if (a.zx === undefined || a.zz === undefined || a.zw === undefined) continue;
      const inside = (x: number, z: number): boolean => { const dx = x - (a.zx as number), dz = z - (a.zz as number); return Math.abs(dx * a.tx + dz * a.tz) < 2.4 && Math.abs(dx * -a.tz + dz * a.tx) < (a.zw as number) + 0.3; };
      if (inside(x0, z0) || !inside(x1, z1)) continue;           // already on the crossing, or not entering it
      if (!walkOpen(l, a, t)) return { l, a };       // the cars of this arm may go (or soon will): walkers cross while they stand
    }
  }
  return null;
}

/** Seconds until the arm's state changes (green, amber and red each run to the end of their stretch of the cycle). */
export function phaseLeft(l: Light, group: 0 | 1, t: number): number {
  const u = (((t + l.offset + group * PHASE.period / 2) % PHASE.period) + PHASE.period) % PHASE.period;
  return u < PHASE.green ? PHASE.green - u : u < PHASE.green + PHASE.amber ? PHASE.green + PHASE.amber - u : PHASE.period - u;
}
export const STOP_BRAKE = 8;       // m/s2: the hardest braking a car does for an amber light; a car that cannot stop in time goes through
/** The signals as a vehicle agent sees them (S0006 34). `stopDistance`: metres from the front bumper at (x, z) heading (hx, hz) at speed v to the stop line it must stop at, Infinity when it may go on:
 *  red always stops it; amber stops it unless it can pass the line before red (distance <= v x seconds left) or cannot stop any more. `signalled`: a signal controls the junction around (x, z). */
export interface Signals { stopDistance(x: number, z: number, hx: number, hz: number, v: number, reach: number): number; signalled(x: number, z: number): boolean }
export function signalHook(lights: Light[], time: () => number): Signals {
  return {
    stopDistance(x, z, hx, hz, v, reach) {
      const t = time(); let best = Infinity;
      for (const l of lights) {
        if (Math.abs(l.x - x) > 60 || Math.abs(l.z - z) > 60) continue;
        // of the arms of one light that face this vehicle, the one whose axis is nearest its lane is its own (arms of a fork run side by side, and one of them is always red)
        let own: LightArm | null = null, ownAlong = 0, ownSide = 1e9;
        for (const a of l.arms) {
          if (a.tx * hx + a.tz * hz > -0.7) continue;       // a vehicle that still turns towards the line is regulated too (the audit counts a heading within 32 degrees)
          const rx = x - l.x, rz = z - l.z, along = rx * a.tx + rz * a.tz - a.stop, side = Math.abs(rx * -a.tz + rz * a.tx);
          if (side > 4.5 + 0.2 * Math.min(along, 20) || along < 0.02 || along > reach || side >= ownSide) continue;       // the lane may bend away from the straight arm axis on the way in (S0006 39: a lane 5.5 m off the axis 14 m out was not seen)
          own = a; ownAlong = along; ownSide = side;
        }
        if (!own) continue;
        const st = lightState(l, own.group, t);
        if (st === 0) continue;
        if (st === 1 && ((v > 2.5 && ownAlong <= v * (phaseLeft(l, own.group, t) * 0.6 - 0.2)) || ownAlong < v * v / (2 * STOP_BRAKE))) continue;       // amber: a vehicle that is really driving and passes the line before red goes on, one that cannot stop any more goes on, a creeping one stops
        if (ownAlong < best) best = ownAlong;
      }
      return best;
    },
    signalled(x, z) { for (const l of lights) if (Math.abs(l.x - x) < 26 && Math.abs(l.z - z) < 26 && Math.hypot(l.x - x, l.z - z) < 26) return true; return false; },
  };
}
export { PHASE };
