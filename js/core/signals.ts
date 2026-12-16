// Signal rules of trams and walkers (S0006 01). The cycle itself is `lightState` of js/core/street-detail.ts:
// two groups per junction, group 1 half a period after group 0, so two crossing approaches never show green together (an all-red moment
// of 1 s lies between). A tram looks at the arms of the lights near it and stops at the stop line of an arm that shows red, or amber
// when it can still stop. Deterministic: only the clock decides. (Cars, buses and trams of a road plan obey the lights in js/core/road-traffic.ts.)
import { lightState, PHASE } from './street-detail.js';
import type { Light, LightArm } from './street-detail.js';

/** Amber lets a vehicle through when its stop line is closer than this (metres): AMBER_CLEAR by default; trams (slow brakes) use TRAM_CLEAR. */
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
/** Walkers may start across the zebra of arm `a` (the "walk" lamp of its pedestrian signals): its cars stand at red and red lasts at least WALK_TIME more seconds. */
export function walkOpen(l: Light, a: LightArm, t: number): boolean {
  const s = t + l.offset + a.group * PHASE.period / 2, u = ((s % PHASE.period) + PHASE.period) % PHASE.period, need = walkNeed(a.walk ?? a.zw);
  if (lightState(l, a.group, t) !== 2) return false;
  if (!walkWide(a)) return PHASE.period - u >= need;
  return u < PHASE.green + PHASE.amber + WIDE_OPEN;
}
/** S0013 07: the walk lamp is steady green from the start of the red of its cars until WALK_FLASH s before their green, so it stays green while the walkers who started
 *  last are crossing (they started with walkNeed left, so they are nearly over when it ends; on every plot that is at least the length / CROSS_SPEED less 1 s of the zebra). */
export function walkGreen(l: Light, a: LightArm, t: number): boolean {
  const s = t + l.offset + a.group * PHASE.period / 2, u = ((s % PHASE.period) + PHASE.period) % PHASE.period;
  return lightState(l, a.group, t) === 2 && u < PHASE.period - WALK_FLASH;
}
/** The walk lamp flashes (S0013 05, 07): for the last WALK_FLASH s of the red of its cars its green lights on and off every half second (its red stays dark); nobody starts across. */
export function walkFlash(l: Light, a: LightArm, t: number): boolean {
  return lightState(l, a.group, t) === 2 && !walkGreen(l, a, t);
}
export const WALK_FLASH = 2;
/** S0007 08: two zebras of a divided road walked as one (`walk`, up to 21 m) take the walkers nearly the whole red, which is the whole green of the cars that turn into that road: on Terasa a right turn never
 *  got away. There the walkers start only in the first WIDE_OPEN s of the red (S0013 05: in every cycle, 6 s of green and WALK_FLASH s flashing, so the lamp is seen; the last
 *  walkers finish in the first seconds of the cars' green, and the cars give way to them on the zebra). */
export const WIDE_OPEN = 6;
export const walkWide = (a: LightArm): boolean => walkNeed(a.walk ?? a.zw) > PHASE.period - PHASE.green - PHASE.amber - 1;       // (more than the red less 1 s)
/** Is a green arrow that lights `at` s into the cycle for `len` s lit at time t? (S0007 08: the cars and the drawn lamp ask the same question.) */
export const arrowLit = (at: number, len: number, t: number): boolean => (((t - at) % PHASE.period) + PHASE.period) % PHASE.period < len;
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
