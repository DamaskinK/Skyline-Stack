/*
 * File:    js/core/crossings.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Rules of pedestrians on zebra crossings.
 */
// Pedestrian crossings (S0006 36), plain data and rules, no Three.js. People cross a carriageway only on a zebra:
//  - at a signalled arm only while its "walk" lamp is lit (`walkOpen` of js/core/signals.ts: the cars of the arm stand at red and enough red is left to get across);
//  - at an unsignalled zebra only when no car comes that cannot stop (cars stopped before the zebra, or far away, let them go); a waiting walker at the kerb makes the cars brake (`zebraYield`).
// A crossing walker walks a short line over one zebra (a lead-in on each pavement, the zebra between), waits at the kerb (0.9 m beyond the zebra end, in a small group),
// crosses, rests a few seconds and walks back. Frame: metres, x east, z south. Deterministic: a seeded generator picks the rests and the speeds.
import { CROSS_SPEED, walkNeed, walkOpen } from './signals.js';
import { ACCEL, safeSpeed, ZEBRA_GAP } from './road-traffic.js';
import type { Light, LightArm } from './street-detail.js';

export { CROSS_SPEED };
export const ZEBRA_HALF_DEPTH = 1.7;     // half the width of the zebra stripes along the street (js/core/street-detail.ts boxRing)
export const WAIT_BEYOND = 0.9;          // m: a waiting walker stands this far beyond the end of the zebra (0.55 m beyond the carriageway edge)
export const MIN_LEAD = 1.4, MAX_LEAD = 2.6;     // m: pavement room beyond each end of the zebra a crossing needs / uses
export const EDGE_MARGIN = 0.4;          // m: the carriageway counts as crossed from this far beyond the end of the zebra
export const BODY_MARGIN = 1.6;          // m: a walker does not step off the kerb while a vehicle body is closer than this (beyond its own half width) to the zebra
export const STOP_BODY_MARGIN = 1.05;    // m: clearance before the zebra inside which a stopped car blocks walkers (and past which an unsignalled yield clears it so neither holds the other)
export const CAR_STOP_V = 0.5;           // m/s: a car slower than this stands
export const FAR_TIME = 2.5;             // s: a car must need this much longer than the walker to reach the zebra to count as far
export const YIELD_SLACK = 0.4;          // m: cars stop this much farther from the zebra edge than the driving rule asks (so a standing car is never within 1.5 m of a walker)

export interface Crossing {
  x: number; z: number;                   // centre of the zebra
  tx: number; tz: number;                 // along the street (the cars)
  ux: number; uz: number;                 // across the street, from side 0 to side 1 (the walkers)
  half: number;                           // half the length of the zebra stripes (across the street)
  lead0: number; lead1: number;           // pavement room beyond the zebra end on side 0 / side 1 (free along every line of `lats`)
  lats: number[];                         // lateral offsets along the street of the free lines over the zebra (the slots of a group at the kerb)
  d: number;                              // distance of the centre from the tower
  ax?: number; az?: number;               // S0007 01: the place of the zebra whose signal rules the crossing, when it is not the centre (two zebras over a divided road walked as one)
  // S0013 02: the walkers keep right. lanes[0]: the lateral offsets of the walkers that cross from side 0 to side 1 (the + half along the street), lanes[1]: the other way (the - half);
  // each lane is a waiting place at its kerb and a line over the zebra. ways[side]: how the walkers come to and go from that end.
  lanes?: [number[], number[]]; ways?: [Way, Way];
}
/** S0013 02: the way to and from one end of a crossing: along the pavement line `e` m beyond the zebra end, free `m` m toward -t and `p` m toward +t; or (e 0) straight on beyond the end
 *  to `out` m. */
export interface Way { e: number; m: number; p: number; out: number }
export interface CarNear { fx: number; fz: number; mx: number; mz: number; hx: number; hz: number; v: number; dx?: ArrayLike<number>; dz?: ArrayLike<number>; n?: number; half?: number }       // dx/dz/n/half: the discs of the body (they follow a bend; without them the body is the line front-centre-rear)
/** Calls `visit` for every moving or standing vehicle within `r` m of (x, z): its front bumper, its centre, heading and speed. */
export type CarScan = (x: number, z: number, r: number, visit: (c: CarNear) => void) => void;

export const pathLength = (c: Crossing): number => c.lead0 + 2 * c.half + c.lead1;
/** The point at path distance `s` (0 = the far end of the pavement on side 0) and lateral offset `lat` along the street. */
export function crossPoint(c: Crossing, s: number, lat = 0, out: number[] = [0, 0]): number[] {
  const k = s - c.lead0 - c.half; out[0] = c.x + c.ux * k + c.tx * lat; out[1] = c.z + c.uz * k + c.tz * lat; return out;
}
/** Is the point on the carriageway part of the crossing (the zebra and the strip of road beyond its ends), `grow` m wider on every side? */
export function onZebra(c: Crossing, x: number, z: number, grow = 0): boolean {
  const dx = x - c.x, dz = z - c.z;
  return Math.abs(dx * c.tx + dz * c.tz) <= ZEBRA_HALF_DEPTH + grow && Math.abs(dx * c.ux + dz * c.uz) <= c.half + EDGE_MARGIN + grow;
}

/** The crossings of a plan's zebras. `ok(x, z)` tells whether a walker may stand there (not on asphalt, a bike lane, in a house, on a pole ...); the pavement beyond a zebra end is sampled
 *  at 0.5 .. MAX_LEAD m beyond it on three lateral offsets, `lead` is the farthest distance that is free all the way, a crossing needs MIN_LEAD on both ends. `bed(x, z)`: a tram track lies there. */
export const OVER_MAX = 3;      // m: the widest bike strip a crossing line steps over (S0007 01)
/** S0013 02: the lanes of one direction over a zebra, from the middle out (the other direction takes the same offsets on the other half), 0.55 m apart: two walkers never come closer than BODY_W. */
export const LANES = [0.3, 0.85, 1.4], BODY_W = 0.5;
/** S0013 02: the pavement line the walkers come and go along lies at least this far beyond the zebra end (a body width behind the waiting places); it is free this far to both sides at most / at least on one side. */
export const STUB_MIN = WAIT_BEYOND + BODY_W, RUN_MAX = 7, RUN_MIN = 4;
export function planCrossWalks(zebras: { x: number; z: number; rot: number; w: number; ax?: number; az?: number }[], ok: (x: number, z: number) => boolean, bed: (x: number, z: number) => boolean, reach = 160, max = 24,
  opt: { over?: (x: number, z: number) => boolean } = {}): Crossing[] {      // over: a bike strip the line may step over beyond the waiting place (never ending, waiting or resting on it)
  const out: Crossing[] = [];
  for (const q of zebras) {
    const tx = Math.sin(q.rot), tz = Math.cos(q.rot), ux = tz, uz = -tx, half = q.w / 2, d = Math.hypot(q.x, q.z);
    if (d > reach || half < 2) continue;
    let track = false; for (let s = -half - 1; s <= half + 1 && !track; s += 1) for (const lat of [-1.6, 0, 1.6]) if (bed(q.x + ux * s + tx * lat, q.z + uz * s + tz * lat)) { track = true; break; }
    if (track) continue;
    // each lateral line along the zebra (a pedestrian signal post may stand on one) has its own free room beyond both ends; up to three lines, 0.55 m or more apart, make the slots of a group
    const leadAt = (sg: number, lat: number): number => {
      let free = 0, before = 0, over = 0, after = 0;       // in steps of 0.3 m from 0.5 m beyond the end: the last free one, the last one before a bike strip, the strip, the pavement behind it
      for (let e = 0.5; e <= WAIT_BEYOND + 0.1 + 1e-6; e += 0.1) if (!ok(q.x + ux * sg * (half + e) + tx * lat, q.z + uz * sg * (half + e) + tz * lat)) return 0;     // S0007 02: the waiting place itself, in fine steps
      for (let k = 0; 0.5 + 0.3 * k <= MAX_LEAD + 0.3 * over + 1e-6; k++) {
        const e = 0.5 + 0.3 * k, x = q.x + ux * sg * (half + e) + tx * lat, z = q.z + uz * sg * (half + e) + tz * lat;
        if (ok(x, z)) { free = e; if (over) after++; continue; }
        // S0007 01: a bike strip beyond the waiting place is stepped over once, onto the pavement behind it
        if (opt.over && !after && e > WAIT_BEYOND + 0.3 && 0.3 * over < OVER_MAX && opt.over(x, z)) { if (!over) before = free; over++; continue; }
        break;
      }
      if (over && 0.3 * after < MIN_LEAD) return Math.min(MAX_LEAD, before);        // too little pavement behind the strip: the line ends before it
      return Math.min(MAX_LEAD + 0.3 * over, free);
    };
    const lats: number[] = []; let l0 = Infinity, l1 = Infinity;
    for (const lat of [0, -0.6, 0.6, -1.2, 1.2, -0.3, 0.3, -0.9, 0.9]) {
      if (lats.length >= 3 || lats.some((o) => Math.abs(o - lat) < 0.55)) continue;
      const a0 = leadAt(-1, lat), a1 = leadAt(1, lat); if (a0 < MIN_LEAD || a1 < MIN_LEAD) continue;
      lats.push(lat); l0 = Math.min(l0, a0); l1 = Math.min(l1, a1);
    }
    if (!lats.length) continue;
    // S0013 02: keep-right lanes (the + half along the street for the walkers from side 0), and the way to and from each end: the pavement line behind the waiting places, free along
    // the street to one side or both, or else straight on beyond the end. A lane needs its way at both ends.
    const cand = [1, -1].map((h) => LANES.map((v) => h * v).filter((lat) => leadAt(-1, lat) >= MIN_LEAD && leadAt(1, lat) >= MIN_LEAD)), lanesAll = [...cand[0], ...cand[1]];
    const ways: [Way, Way] = [{ e: 0, m: 0, p: 0, out: 0 }, { e: 0, m: 0, p: 0, out: 0 }];
    const fits = (w: Way, sg: number, lat: number): boolean => (w.e > 0 ? leadAt(sg, lat) >= w.e - 1e-6 && lat >= -w.m && lat <= w.p : w.out > 0 && straight(sg, lat) >= w.out - 1e-6);
    const at = (sg: number, e: number, a: number): [number, number] => [q.x + ux * sg * (half + e) + tx * a, q.z + uz * sg * (half + e) + tz * a];
    const straight = (sg: number, lat: number): number => { let L = 0, over = 0; for (let e = 0.5; e <= RUN_MAX + 1e-6; e += 0.3) { const [x, z] = at(sg, e, lat); if (ok(x, z)) { L = e; continue; } if (opt.over && e > WAIT_BEYOND + 0.3 && 0.3 * over < OVER_MAX && opt.over(x, z)) { over++; continue; } break; } return L; };
    for (const side of [0, 1] as const) {
      const sg = side ? 1 : -1, run = (e: number, dir: number): number => { let L = -0.3; for (let a = 0; a <= RUN_MAX + 1e-6; a += 0.3) { const [x, z] = at(sg, e, dir * a); if (!ok(x, z)) break; L = a; } return L; };
      let best = 0;
      for (let e = STUB_MIN; e <= MAX_LEAD + OVER_MAX + 1e-6; e += 0.1) {
        const m = Math.max(0, run(e, -1)), p = Math.max(0, run(e, 1)); if (Math.max(m, p) < RUN_MIN) continue;
        const w: Way = { e, m, p, out: 0 }, kept = lanesAll.filter((lat) => fits(w, sg, lat)).length; if (!kept) continue;
        const score = 100 * kept + Math.min(m, RUN_MIN) + Math.min(p, RUN_MIN) + 0.01 * (m + p) - 0.1 * e;
        if (score > best + 1e-9) { best = score; ways[side] = w; }
      }
      if (!best) { const outs = lanesAll.map((lat) => straight(sg, lat)).filter((L) => L >= RUN_MIN); if (outs.length) ways[side] = { e: 0, m: 0, p: 0, out: Math.min(RUN_MAX, ...outs) }; }
    }
    // (an end without a way, a narrow island or a pavement that leads nowhere, is crossed to and from: the walkers who reach it turn back, `fits` asks only the lead)
    const open = (side: 0 | 1): boolean => ways[side].e > 0 || ways[side].out > 0;
    const lanes = cand.map((ls) => ls.filter((lat) => ([0, 1] as const).every((side) => (open(side) ? fits(ways[side], side ? 1 : -1, lat) : true)))) as [number[], number[]];
    out.push({ x: q.x, z: q.z, tx, tz, ux, uz, half, lead0: l0, lead1: l1, lats: lats.sort((a, b) => a - b), d, ...(q.ax !== undefined && q.az !== undefined ? { ax: q.ax, az: q.az } : {}), lanes, ways });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, max);
}

/** S0013 01: every signal arm whose zebra lies on crossing `c` (one; two for the zebras of a divided road walked as one). Their walk lamps stand at the crossing, and a walker
 *  steps out only while all of them are green (`crossOpen`), so the lamps and the walkers obey one rule. Empty for an unsignalled zebra. */
export function crossArms(lights: Light[] | null | undefined, c: Crossing): Signal[] {
  const out: Signal[] = [];
  if (lights) for (const l of lights) for (const a of l.arms) if (a.zx !== undefined && a.zz !== undefined && onZebra(c, a.zx, a.zz, 0.3)) out.push({ l, a });
  const own = armOf(lights, c); if (own && !out.some((s) => s.a === own.a)) out.push(own);
  return out;
}
/** May a walker step onto a crossing ruled by `arms` at time t (the walk lamps of all of them green; always, when there are none)? */
export const crossOpen = (arms: Signal[], t: number): boolean => arms.every(({ l, a }) => walkOpen(l, a, t));
/** The signal arm that regulates the zebra of crossing `c` (its stop line and walk lamp), or null for an unsignalled zebra. */
export function armOf(lights: Light[] | null | undefined, c: { x: number; z: number; ax?: number; az?: number }): { l: Light; a: LightArm } | null {
  const x = c.ax ?? c.x, z = c.az ?? c.z;
  if (lights) for (const l of lights) for (const a of l.arms) if (a.zx !== undefined && a.zz !== undefined && Math.abs(a.zx - x) < 0.05 && Math.abs(a.zz - z) < 0.05) return { l, a };
  return null;
}

/** Where a car stands relative to a zebra: `inside` (front bumper or centre on the stripes or the road strip beyond them), else `gap`: metres along its heading from the front bumper to the near edge
 *  of the stripes when it drives along the street toward them and is in a lane over the zebra (Infinity when it is not coming at them, negative when past the near edge). */
export function carVsZebra(c: Crossing, car: CarNear): { inside: boolean; gap: number } {
  // the body: its discs (a disc of radius `half` on the stripes or the road strip beyond them is inside), else the line from the front bumper back past the centre (sampled every 1.5 m)
  let inside = false;
  if (car.dx && car.dz && car.n) {
    if (car.v <= CAR_STOP_V) {
      inside = onZebra(c, car.fx, car.fz, STOP_BODY_MARGIN);
      for (let k = 1; k < car.n && !inside; k++) inside = onZebra(c, car.dx[k], car.dz[k], BODY_MARGIN + (car.half ?? 0));
    } else for (let k = 0; k < car.n && !inside; k++) inside = onZebra(c, car.dx[k], car.dz[k], BODY_MARGIN + (car.half ?? 0));
  }
  const rx0 = 2 * car.mx - car.fx, rz0 = 2 * car.mz - car.fz, n = Math.min(16, Math.ceil(Math.hypot(car.fx - rx0, car.fz - rz0) / 1.5));
  for (let k = 0; k <= n && !inside && !car.dx; k++) {
    const u = n ? k / n : 0, px = car.fx + (rx0 - car.fx) * u, pz = car.fz + (rz0 - car.fz) * u;
    const gt = k === 0 && car.v <= CAR_STOP_V ? STOP_BODY_MARGIN : BODY_MARGIN;
    const dx = px - c.x, dz = pz - c.z;
    inside = Math.abs(dx * c.tx + dz * c.tz) <= ZEBRA_HALF_DEPTH + gt && Math.abs(dx * c.ux + dz * c.uz) <= c.half + EDGE_MARGIN + 0.3;
  }
  return { inside, gap: rayGap(c, car.fx, car.fz, car.hx, car.hz) };
}
/** Metres along the heading (hx, hz) from the point (fx, fz) to where the ray enters the stripes of crossing `c` (grown 0.3 m along the street and RAY_SIDE m across it, the body half width and the bend of a turn);
 *  negative when the point is already inside, Infinity when the ray misses (a car that does not come at the zebra). Cars that drive along the street and cars that turn into it are the same case. */
export const RAY_SIDE = 0.9;
export function rayGap(c: Crossing, fx: number, fz: number, hx: number, hz: number): number {
  const rx = fx - c.x, rz = fz - c.z, o = [rx * c.tx + rz * c.tz, rx * c.ux + rz * c.uz], d = [hx * c.tx + hz * c.tz, hx * c.ux + hz * c.uz], h = [ZEBRA_HALF_DEPTH + 0.3, c.half + EDGE_MARGIN + RAY_SIDE];
  let lo = -Infinity, hi = Infinity;
  for (let k = 0; k < 2; k++) {
    if (Math.abs(d[k]) < 1e-6) { if (Math.abs(o[k]) > h[k]) return Infinity; continue; }
    let t1 = (-h[k] - o[k]) / d[k], t2 = (h[k] - o[k]) / d[k]; if (t1 > t2) { const q = t1; t1 = t2; t2 = q; }
    lo = Math.max(lo, t1); hi = Math.min(hi, t2);
  }
  if (lo > hi || hi < 0) return Infinity;       // misses, or the stripes lie behind the car
  return lo < 0 ? -1 : lo;                      // already on them: too late to stop
}

/** May a walker step onto the zebra now? `need`: seconds the walker needs to cross. Signalled (`arm`): the walk lamp must be lit and no car stands on the stripes or comes faster than it could stop;
 *  unsignalled: every car coming at the zebra within reach has stopped, or needs longer to arrive than the walker needs to cross (plus FAR_TIME), or (S0013 02: a careful person who has
 *  shown its wish for LOOK_S, `asked` s) is stopping: it can still stop before the zebra on its planned braking. */
export type Signal = { l: Light; a: LightArm };
export function mayCross(c: Crossing, arm: Signal | Signal[] | null, t: number, scan: CarScan, need: number, asked = 0): boolean {
  const arms = arm ? (Array.isArray(arm) ? arm : [arm]) : [];
  if (!crossOpen(arms, t)) return false;
  let go = true;
  scan(c.x, c.z, 60, (car) => {
    if (!go) return;
    const k = carVsZebra(c, car);
    if (k.inside) { go = false; return; }
    const near = Math.hypot(car.mx - c.x, car.mz - c.z);
    if (k.gap === Infinity && arms.length) { if (car.v > CAR_STOP_V && near < 9) go = false; return; }       // a car that turns near the zebra
    if (k.gap < -0.3) return;                                                                  // past the zebra
    if (car.v <= CAR_STOP_V) { if (k.gap < 0.3) go = false; return; }                         // stands before the zebra
    if (arms.length) { if (k.gap < car.v * car.v / 6 + 3) go = false; return; }                        // at a signal the cars of the arm stand; one that still comes must be able to stop
    if (!calm(c, car, k.gap, need, asked >= LOOK_S)) go = false;                               // unsignalled: far enough or stopping, else wait until it stands
  });
  return go;
}

/** What the cars need to know about a zebra: how many walkers are on it, how many wait at the kerb to cross, and whether a signal rules it. */
export interface ZebraState { c: Crossing; on: number; want: number; sig: boolean; at?: number[]; arms?: Signal[]; lights?: Light[] | null; busy?: number; free?: number; hold?: number }       // arms, lights: the signals the zebra is bound to (bindZebras); busy, hold: S0013 02, the cars' turn (stepWalkerPool)
/** The states of the crossings of a plot, not yet bound to its signals (`stepWalkerPool` binds them to the lights it is given). */
export const zebraStates = (cs: Crossing[]): ZebraState[] => cs.map((c) => ({ c, on: 0, want: 0, sig: false, arms: [], lights: undefined }));
/** Binds every zebra to the arms of `lights` that rule it (once per set of lights): `arms` and `sig` are what the walkers and the cars of that zebra obey. */
export function bindZebras(zs: ZebraState[], lights: Light[] | null | undefined): void {
  for (const z of zs) if (z.lights !== (lights ?? null)) { z.lights = lights ?? null; z.arms = crossArms(lights, z.c); z.sig = z.arms.length > 0; }
}
/** The yield rule of the cars (S0006 36), the `YieldQuery` of js/core/road-traffic.ts: metres from the front bumper at (bx, bz) heading (hx, hz) to the point where it must stand, `reach` m ahead at most, Infinity when it may go on.
 *  A zebra with a walker on it stops the cars that come at it; an unsignalled zebra also stops them for a walker who waits at the kerb (at a signal the lamps rule the walkers' turn, not the cars' politeness). */
export function zebraYield(zs: ZebraState[], bx: number, bz: number, hx: number, hz: number, reach: number, probe?: (ahead: number, out: number[]) => void, strict = false): number {       // strict (a vehicle that appears): a signalled zebra with walkers waiting counts too, they may step out before the car has found its place
  let best = Infinity; const q = [0, 0];
  for (const z of zs) {
    if (!(z.on > 0 || ((!z.sig || strict) && z.want > 0)) || Math.abs(z.c.x - bx) > reach + 8 || Math.abs(z.c.z - bz) > reach + 8) continue;
    let gap = rayGap(z.c, bx, bz, hx, hz);
    if (probe) {       // the way the vehicle will drive, a turn included: where its bumper first reaches the stripes (or the road strip beyond them)
      gap = Infinity;
      for (let L = 0; L <= reach; L += L < 8 ? 0.5 : 1.5) { probe(L, q); if (onZebra(z.c, q[0], q[1], PROBE_GROW)) { gap = L === 0 ? -1 : L; break; } }
    }
    if (gap === Infinity || gap < -0.3 || gap > reach) continue;
    if (probe && z.sig && z.c.half > WIDE_HALF && z.at && gap >= 0) { const k = (q[0] - z.c.x) * z.c.ux + (q[1] - z.c.z) * z.c.uz; let near = false; for (let i = 0; i < z.at.length; i += 2) { const off = (k - z.at[i]) * z.at[i + 1]; if (off > -WIDE_SIDE && off < WIDE_CLEAR) near = true; } if (!near) continue; }
    // a car already inside STOP_BODY_MARGIN of an empty unsignalled zebra keeps walkers on the kerb via carVsZebra, so it clears the crossing instead of mutual-waiting
    if (!strict && z.on === 0 && onZebra(z.c, bx, bz, STOP_BODY_MARGIN)) continue;
    if (gap - YIELD_SLACK < best) best = gap - YIELD_SLACK;
  }
  return best;
}
export const PROBE_GROW = 0.6;
/** S0013 05: on a signalled walk over a divided road (half length over WIDE_HALF m) the walkers are on it in every cycle for most of the cross street's green, so a car turning into that road
 *  gives way only to those within WIDE_CLEAR m of where it crosses the stripes (along the walk) and walking toward it, or within WIDE_SIDE m of it, not to someone on the far carriageway. */
export const WIDE_HALF = 7, WIDE_CLEAR = 7, WIDE_SIDE = 3;

/** Seconds a walker needs from the wait line to the far end of the zebra. */
export const crossNeed = (c: Crossing, speed = CROSS_SPEED): number => Math.max(walkNeed(c.half) * CROSS_SPEED / speed, 0);

// ── the walkers (S0013 02) ──
// A zebra walker is one person for one crossing: it comes along the pavement (or straight on) to the waiting place of its lane at the kerb, waits for the lamp or a gap, crosses
// in its lane (keep right: the walkers of the two directions never share a lane), and goes on along the pavement on the far side, where it leaves. A moment later a new person
// comes on at the zebra that had the fewest so far, so every zebra of the plot sees people, and nobody walks back and forth. At an end without a way on (a narrow island) the
// walker turns back. Every lane holds one walker until it has stepped onto the carriageway: at the kerb they stand side by side a lane apart, on the zebra a lane apart too, and
// one who catches up with the walker ahead on its way keeps FOLLOW_GAP behind. At an unsignalled zebra a walker shows its wish to cross only to cars that can stop on their
// planned braking (mayAsk) and steps out when they are far or stopping (mayCross); after CAR_TURN s of walkers the cars of the junction get their turn (stepWalkerPool).
export const FOLLOW_GAP = 0.7;           // m: a walker keeps this far behind the one ahead on its way
export const ASK_SLACK = 5;             // m: a car must be able to stop this much before its planned stop at the zebra for a walker to ask it to
export const LOOK_S = 1;                // s: a walker who has shown its wish watches the cars this long before it steps out in front of one that is stopping
export const CAR_TURN = 6, CAR_GO = 6, CLEAR_S = 3, TURN_GROUP = 30;  // s: unsignalled zebras with walkers on them or waiting this long (with no pause of CLEAR_S) give the cars CAR_GO once they are clear; m: the zebras of one junction
export const CAR_TOP = 12.5;            // m/s: the fastest a car drives near a zebra (a walker reckons with it)
export const TURN_NEAR = 60;            // m: a car on a turn this near an unsignalled zebra may turn toward it
export const COME_BACK = [0.5, 2.5];         // s: the pause before the next person comes on (shortest, longest)
export interface CrossWalker {
  id: number;                            // the person (a new one every time a walker comes on: js/fx.ts dresses it anew)
  c: Crossing; d: 1 | -1; lat: number;   // the crossing, the direction (1: from side 0 to side 1) and the lane of this life
  lat2: number;                          // the lane of the way back where the far end has no way on (NaN otherwise)
  path: number[]; cum: number[];         // the walk: points (k across from the centre, side 0 negative; a along the street) and the metres to each
  s: number; stops: number[]; road: [number, number][];      // metres walked; the waiting places (path metres); the stretches on the carriageway
  speed: number; state: 'walk' | 'wait' | 'gone'; stood: boolean; rest: number; rng: () => number;
  ask: boolean; asked: number;          // waits at the kerb with the wish to cross, which the cars see (an unsignalled zebra: only once every car can stop on its planned braking), and since how long
  held: boolean;                         // stands behind the walker ahead
  crossed: number;                       // carriageways crossed in all (the soaks)
}
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const sideOf = (d: 1 | -1): 0 | 1 => (d > 0 ? 0 : 1);           // the side a walker of direction d starts on
const sgOf = (side: 0 | 1): number => (side ? 1 : -1);
export const hasWay = (w: Way | undefined): boolean => !!w && (w.e > 0 || w.out > 0);
/** The way on at side `side` for a walker in lane `lat` coming in (`into` true) or going out: points from the far end of the way to the waiting place (in) or back (out). */
function wayPoints(c: Crossing, side: 0 | 1, lat: number, into: boolean): number[] {
  const w = (c.ways as [Way, Way])[side], k = (e: number): number => sgOf(side) * (c.half + e), pts: number[] = [];
  if (w.e > 0) {
    const own = lat >= 0 ? 1 : -1, room = (dir: number): number => (dir > 0 ? w.p : w.m), dir = room(own) >= RUN_MIN ? own : -own, L = Math.min(RUN_MAX, room(dir));       // keep right: come and go on the side of the own half
    pts.push(k(w.e), dir * L, k(w.e), lat);
  } else pts.push(k(w.out), lat);
  if (!into) { const r: number[] = []; for (let i = pts.length - 2; i >= 0; i -= 2) r.push(pts[i], pts[i + 1]); return r; }
  return pts;
}
/** Crossing c with its ways cut where `ok(x, z)` is false (the construction site, js/fx.ts): a way that keeps less than RUN_MIN ends there (the walkers turn back at that end), and a lane
 *  the cut way no longer reaches is dropped. */
export function clipWays(c: Crossing, ok: (x: number, z: number) => boolean): Crossing {
  if (!c.ways || !c.lanes) return c;
  const at = (side: 0 | 1, e: number, a: number): boolean => ok(c.x + c.ux * sgOf(side) * (c.half + e) + c.tx * a, c.z + c.uz * sgOf(side) * (c.half + e) + c.tz * a);
  const ways = c.ways.map((w, side): Way => {
    if (w.e > 0) {
      const run = (dir: number, max: number): number => { let L = 0; for (let a = 0; a <= max + 1e-6; a += 0.3) { if (!at(side as 0 | 1, w.e, dir * a)) return Math.max(0, L); L = a; } return max; };
      const m = run(-1, w.m), p = run(1, w.p); return Math.max(m, p) >= RUN_MIN ? { ...w, m, p } : { e: 0, m: 0, p: 0, out: 0 };
    }
    if (w.out > 0) { for (let e = 0.5; e <= w.out + 1e-6; e += 0.3) for (const lat of [...c.lanes![0], ...c.lanes![1]]) if (!at(side as 0 | 1, e, lat)) return { e: 0, m: 0, p: 0, out: 0 }; }
    return w;
  }) as [Way, Way];
  const reach = (lat: number): boolean => ways.every((w) => w.e <= 0 || (lat >= -w.m && lat <= w.p));
  return { ...c, ways, lanes: [c.lanes[0].filter(reach), c.lanes[1].filter(reach)] };
}
/** Where a walker of lane lat comes on at side `side` (k across, a along the street). */
const startOf = (c: Crossing, side: 0 | 1, lat: number): [number, number] => { const p = wayPoints(c, side, lat, true); return [p[0], p[1]]; };
/** Lays out a new life of walker w: crossing c, direction d, lane lat. */
export function startWalk(w: CrossWalker, c: Crossing, d: 1 | -1, lat: number, lat2 = NaN): void {
  const A = sideOf(d), B = (1 - A) as 0 | 1, kw = (side: 0 | 1): number => sgOf(side) * (c.half + WAIT_BEYOND);
  const p = [...wayPoints(c, A, lat, true)], stops: number[] = [], road: [number, number][] = [];
  const cum = (): number => { let L = 0; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return L; };
  const over = (): void => { const s0 = cum(); stops.push(s0); road.push([s0 + WAIT_BEYOND - EDGE_MARGIN, s0 + 2 * c.half + WAIT_BEYOND + EDGE_MARGIN]); };
  p.push(kw(A), lat); over(); p.push(kw(B), lat);       // (the way in ends at the waiting place; the zebra in the lane)
  if (Number.isNaN(lat2)) p.push(...wayPoints(c, B, lat, false));
  else { p.push(kw(B), lat2); over(); p.push(kw(A), lat2, ...wayPoints(c, A, lat2, false)); }       // no way on: a step to the lane of the way back, and over again
  const clean: number[] = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) if (Math.hypot(p[i] - clean[clean.length - 2], p[i + 1] - clean[clean.length - 1]) > 1e-6) clean.push(p[i], p[i + 1]);
  const cu = [0]; for (let i = 2; i < clean.length; i += 2) cu.push(cu[cu.length - 1] + Math.hypot(clean[i] - clean[i - 2], clean[i + 1] - clean[i - 1]));
  Object.assign(w, { c, d, lat, lat2, path: clean, cum: cu, s: 0, stops, road, state: 'walk', stood: false, rest: 0, ask: false, asked: 0, held: false, speed: CROSS_SPEED * (0.97 + w.rng() * 0.13) });
}
/** A walker that comes on after `rest` s (seeded). */
export function newCrossWalker(seed: number, rest = 0): CrossWalker {
  return { id: 0, c: null as unknown as Crossing, d: 1, lat: 0, lat2: NaN, path: [], cum: [], s: 0, stops: [], road: [], speed: CROSS_SPEED, state: 'gone', stood: false, rest, rng: mulberry32(seed), ask: false, asked: 0, held: false, crossed: 0 };
}
/** Where walker w stands (world x, z) and which way it walks (hx, hz): out[0..3]. */
export function walkerAt(w: CrossWalker, out: number[] = [0, 0, 0, 1]): number[] {
  const p = w.path, n = p.length / 2; let i = 1; while (i < n - 1 && w.cum[i] < w.s) i++;
  const L = w.cum[i] - w.cum[i - 1] || 1, u = Math.max(0, Math.min(1, (w.s - w.cum[i - 1]) / L)), k = p[2 * i - 2] + (p[2 * i] - p[2 * i - 2]) * u, a = p[2 * i - 1] + (p[2 * i + 1] - p[2 * i - 1]) * u;
  const c = w.c, dk = (p[2 * i] - p[2 * i - 2]) / L, da = (p[2 * i + 1] - p[2 * i - 1]) / L;
  out[0] = c.x + c.ux * k + c.tx * a; out[1] = c.z + c.uz * k + c.tz * a; out[2] = c.ux * dk + c.tx * da; out[3] = c.uz * dk + c.tz * da; return out;
}
/** Is the walker on the carriageway part (the stripes and the road strip beyond)? */
export function walkerOn(w: CrossWalker): boolean { return w.state !== 'gone' && w.road.some(([a, b]) => w.s > a && w.s < b); }
/** Is the walker standing at the kerb with the wish to cross, or stepping off the waiting place toward the stripes (no blind gap before `walkerOn`)? */
export function walkerWants(w: CrossWalker): boolean {
  return (w.state === 'wait' && w.ask) || (w.state === 'walk' && w.stops.some((q, i) => w.s > q && w.s <= w.road[i][0]));
}
/** May a walker at the kerb of unsignalled crossing c show the wish to cross (the cars then give way)? Only while no car would have to brake harder than it plans to: every car
 *  coming at the zebra stands, is past, turns off, is far (it would arrive after the walker is over, as in mayCross) or can still stop before the zebra on its planned braking
 *  (js/core/road-traffic.ts safeSpeed, the curve it brakes on for walkers). */
export function mayAsk(c: Crossing, scan: CarScan, need: number): boolean {
  let ok = true;
  scan(c.x, c.z, 60, (car) => {
    if (!ok) return;
    const k = carVsZebra(c, car);
    if (k.inside) { ok = false; return; }
    if (k.gap < -0.3 || car.v <= CAR_STOP_V) return;
    if (!calm(c, car, k.gap, need, true)) ok = false;
  });
  return ok;
}
/** Seconds a car at speed v needs for `gap` m when it speeds up (ACCEL) to CAR_TOP: a car that has just started off is not judged by its speed of now. */
function arrival(gap: number, v: number): number {
  const ta = Math.max(0, (CAR_TOP - v) / ACCEL), da = v * ta + ACCEL * ta * ta / 2;
  return gap <= da ? (Math.sqrt(v * v + 2 * ACCEL * gap) - v) / ACCEL : ta + (gap - da) / CAR_TOP;
}
/** Is a moving car coming at unsignalled crossing c (`gap` from carVsZebra) far enough for a walker to cross before it arrives, or (`stopping` asked) able to stop before the zebra on
 *  its planned braking with ASK_SLACK to spare? A car on a turn within TURN_NEAR, not yet heading at the zebra, counts at the nearest its front can be to the stripes (the straight
 *  distance less the stripes and half a car): it may turn toward them. */
function calm(c: Crossing, car: CarNear, gap: number, need: number, stopping: boolean): boolean {
  if (gap === Infinity) { const near = Math.hypot(car.mx - c.x, car.mz - c.z); if (near >= TURN_NEAR || car.hx * (c.x - car.mx) + car.hz * (c.z - car.mz) <= 0) return true; gap = Math.max(0, near - Math.max(c.half, 2) - 2.5); }       // (one that drives away does not come)
  return arrival(gap, car.v) >= need + FAR_TIME || (stopping && car.v <= safeSpeed(gap - ZEBRA_GAP - ASK_SLACK));
}
const _a = [0, 0, 0, 1], _b = [0, 0, 0, 1], AHEAD_COS = 0.8;       // (scratch points; the cone in which a walker sees another ahead)
/** One step of walker w: walk on, wait at a waiting place while the crossing is not free (`arms`: its signals), keep behind the walker ahead (`limit`: the most metres it may walk).
 *  Returns true in the step it leaves the kerb (passes a waiting place toward the stripes). */
export function stepCrossWalker(w: CrossWalker, dt: number, t: number, scan: CarScan, arms: Signal[] = [], limit = Infinity, hold = false): boolean {
  if (w.state === 'gone') { w.rest -= dt; return false; }
  const need = crossNeed(w.c, w.speed), s0 = w.s; let s = Math.min(s0 + w.speed * dt, Math.max(s0, limit)), left = false; w.state = 'walk'; w.held = s < s0 + w.speed * dt - 1e-9;
  for (const q of w.stops) {
    if (s0 <= q + 1e-9 && s > q + 1e-9) {       // (it looks at the line, standing or walking up)
      if (hold || !mayCross(w.c, arms, t, scan, need, w.ask ? w.asked : 0)) { s = q; w.state = 'wait'; w.held = false; if (hold) { w.ask = false; w.asked = 0; } else if (w.ask) w.asked += dt; else w.ask = arms.length > 0 || mayAsk(w.c, scan, need); }
      else { left = true; w.ask = false; w.asked = 0; }
      break;
    }
  }
  w.stood = w.state === 'wait';
  for (const [a, b] of w.road) if (s0 < b && s >= b) w.crossed++;
  w.s = s;
  if (s >= w.cum[w.cum.length - 1] - 1e-9) { w.state = 'gone'; w.rest = COME_BACK[0] + w.rng() * (COME_BACK[1] - COME_BACK[0]); }
  return left;
}

/** The walkers of the zebras of a plot and who comes on next (deterministic: a seeded generator). */
export interface WalkerPool { zs: ZebraState[]; walkers: CrossWalker[]; rng: () => number; seen: Map<Crossing, number>; people: number; groups?: ZebraState[][]; groupsFor?: Light[] | null }       // groups: the cars' turn (built for the signals the zebras are bound to)
export function newWalkerPool(zs: ZebraState[], n: number, seed: number): WalkerPool {
  const rng = mulberry32(seed);
  return { zs, rng, seen: new Map(), people: 0, walkers: Array.from({ length: n }, (_, i) => newCrossWalker(seed * 131 + i * 7919 + 1, rng() * COME_BACK[1] * 2)) };
}
/** The unsignalled zebras in groups of those within TURN_GROUP of each other (chains count). */
function turnGroups(zs: ZebraState[]): ZebraState[][] {
  const free = zs.filter((z) => !z.sig), seen = new Set<ZebraState>(), out: ZebraState[][] = [];
  for (const z of free) {
    if (seen.has(z)) continue;
    const g = [z]; seen.add(z);
    for (let i = 0; i < g.length; i++) for (const o of free) if (!seen.has(o) && Math.hypot(o.c.x - g[i].c.x, o.c.z - g[i].c.z) < TURN_GROUP) { seen.add(o); g.push(o); }
    out.push(g);
  }
  return out;
}
/** Puts walker w on at the zebra with the fewest people so far that has a free lane at an end with a way (ties: seeded). False when no lane is free. */
function comeOn(pool: WalkerPool, w: CrossWalker): boolean {
  const taken = (c: Crossing, d: 1 | -1, lat: number): boolean => pool.walkers.some((o) => o !== w && o.state !== 'gone' && o.c === c && ((o.d === d && o.lat === lat && o.s <= o.road[0][0]) || (o.d === -d && o.lat2 === lat && o.road.length > 1 && o.s <= o.road[1][0])));
  const opts: { c: Crossing; d: 1 | -1; lat: number; lat2: number; seen: number; r: number }[] = [];
  for (const z of pool.zs) {
    const c = z.c; if (!c.lanes || !c.ways) continue;
    for (const d of [1, -1] as const) {
      const A = sideOf(d), B = (1 - A) as 0 | 1; if (!hasWay(c.ways[A])) continue;
      const lat = c.lanes[A].find((v) => !taken(c, d, v)); if (lat === undefined) continue;
      let lat2 = NaN;
      if (!hasWay(c.ways[B])) {       // no way on at the far end: back over in a lane of the other way, or (no such lane) in its own while nobody else is on this crossing
        const back = c.lanes[B].find((v) => !taken(c, -d as 1 | -1, v));
        if (back !== undefined) lat2 = back; else if (!c.lanes[B].length && !pool.walkers.some((o) => o !== w && o.state !== 'gone' && o.c === c)) lat2 = lat; else continue;
      }
      // the place it comes on at is free (nobody within FOLLOW_GAP)
      const k = startOf(c, A, lat), x = c.x + c.ux * k[0] + c.tx * k[1], z = c.z + c.uz * k[0] + c.tz * k[1];
      if (pool.walkers.some((o) => o !== w && o.state !== 'gone' && (walkerAt(o, _b), Math.hypot(_b[0] - x, _b[1] - z) < FOLLOW_GAP + 0.1))) continue;
      opts.push({ c, d, lat, lat2, seen: pool.seen.get(c) ?? 0, r: pool.rng() });
    }
  }
  if (!opts.length) return false;
  opts.sort((a, b) => a.seen - b.seen || a.r - b.r);
  const o = opts[0]; pool.seen.set(o.c, o.seen + 1); w.id = ++pool.people; startWalk(w, o.c, o.d, o.lat, o.lat2); return true;
}
/** One step of all the walkers at signal time t: the zebras are bound to `lights` (their arms rule the walkers and the lamps alike), the walkers come on, walk, wait and cross,
 *  and `on` / `want` of each zebra are counted for the cars. `left(w)`: a walker leaves the kerb. */
export function stepWalkerPool(pool: WalkerPool, lights: Light[] | null | undefined, t: number, dt: number, scan: CarScan, left?: (w: CrossWalker) => void): void {
  const zs = pool.zs; bindZebras(zs, lights);
  for (const z of zs) { z.on = 0; z.want = 0; if (z.at) z.at.length = 0; }
  for (const w of pool.walkers) {
    if (w.state === 'gone') { w.rest -= dt; if (w.rest > 0 || !comeOn(pool, w)) continue; }
    const z = zs.find((q) => q.c === w.c); if (!z) { w.state = 'gone'; continue; }
    // the walker ahead on the way (within 37 degrees of its heading, not coming the other way): it closes up to FOLLOW_GAP, then walks at the pace of that one, and never comes nearer than BODY_W
    let limit = Infinity;
    if (w.state !== 'gone') {
      walkerAt(w, _a);
      for (const o of pool.walkers) {
        if (o === w || o.state === 'gone') continue;
        walkerAt(o, _b); const dx = _b[0] - _a[0], dz = _b[1] - _a[1], d = Math.hypot(dx, dz);
        if (d > FOLLOW_GAP + 0.3 || dx * _a[2] + dz * _a[3] < AHEAD_COS * d || _a[2] * _b[2] + _a[3] * _b[3] < -0.2) continue;       // (two walkers never both see the other ahead: no deadlock)
        const room = d - FOLLOW_GAP;
        limit = Math.min(limit, w.s + (room > 0 ? room : d > BODY_W + 0.1 && o.state === 'walk' && !o.held ? Math.min(o.speed, w.speed) * dt : 0));
      }
    }
    if (stepCrossWalker(w, dt, t, scan, z.arms ?? [], limit, (z.hold ?? 0) > 0)) left?.(w);
  }
  for (const w of pool.walkers) { if (w.state === 'gone') continue; const z = zs.find((q) => q.c === w.c); if (z) { if (walkerOn(w)) { z.on++; walkerAt(w, _b); (z.at ??= []).push((_b[0] - z.c.x) * z.c.ux + (_b[1] - z.c.z) * z.c.uz, w.d); } else if (walkerWants(w)) z.want++; } }
  // the cars' turn at the unsignalled zebras of a junction (those within TURN_GROUP of each other: a car turning there crosses two of them): walkers that have held the cars CAR_TURN s
  // with no pause of CLEAR_S on all of them let them go for CAR_GO s once the zebras are clear (a stream of people never stops the street)
  if (!pool.groups || pool.groupsFor !== (lights ?? null)) { pool.groups = turnGroups(zs); pool.groupsFor = lights ?? null; }
  for (const g of pool.groups) {
    const on = g.some((z) => z.on > 0), any = g.some((z) => z.on + z.want > 0), h = g[0];
    if ((h.hold ?? 0) > 0) { const left = on ? (h.hold as number) : (h.hold as number) - dt; for (const z of g) { z.hold = left; z.busy = z.free = 0; } continue; }
    h.free = any ? 0 : (h.free ?? 0) + dt;
    h.busy = h.free > CLEAR_S ? 0 : (h.busy ?? 0) + dt;       // (a moment between two walkers does not end it)
    if (h.busy > CAR_TURN) for (const z of g) { z.hold = CAR_GO; z.busy = 0; }
  }
}
