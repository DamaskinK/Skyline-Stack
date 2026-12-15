// Pedestrian crossings (S0006 36), plain data and rules, no Three.js. People cross a carriageway only on a zebra:
//  - at a signalled arm only while its "walk" lamp is lit (`walkOpen` of js/core/signals.ts: the cars of the arm stand at red and enough red is left to get across);
//  - at an unsignalled zebra only when no car comes that cannot stop (cars stopped before the zebra, or far away, let them go); a waiting walker at the kerb makes the cars brake (`zebraYield`).
// A crossing walker walks a short line over one zebra (a lead-in on each pavement, the zebra between), waits at the kerb (0.9 m beyond the zebra end, in a small group),
// crosses, rests a few seconds and walks back. Frame: metres, x east, z south. Deterministic: a seeded generator picks the rests and the speeds.
import { CROSS_SPEED, walkNeed, walkOpen } from './signals.js';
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
}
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
    out.push({ x: q.x, z: q.z, tx, tz, ux, uz, half, lead0: l0, lead1: l1, lats: lats.sort((a, b) => a - b), d, ...(q.ax !== undefined && q.az !== undefined ? { ax: q.ax, az: q.az } : {}) });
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
  for (let k = 0; k <= n && !inside && !car.dx; k++) { const u = n ? k / n : 0; inside = onZebra(c, car.fx + (rx0 - car.fx) * u, car.fz + (rz0 - car.fz) * u, 0.3); }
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
 *  unsignalled: every car coming at the zebra within reach has stopped, or needs longer to arrive than the walker needs to cross (plus FAR_TIME). */
export type Signal = { l: Light; a: LightArm };
export function mayCross(c: Crossing, arm: Signal | Signal[] | null, t: number, scan: CarScan, need: number): boolean {
  const arms = arm ? (Array.isArray(arm) ? arm : [arm]) : [];
  if (!crossOpen(arms, t)) return false;
  let go = true;
  scan(c.x, c.z, 60, (car) => {
    if (!go) return;
    const k = carVsZebra(c, car);
    if (k.inside) { go = false; return; }
    const near = Math.hypot(car.mx - c.x, car.mz - c.z);
    if (k.gap === Infinity) { if (car.v > CAR_STOP_V && near < 9) go = false; return; }       // a car that turns near the zebra
    if (k.gap < -0.3) return;                                                                  // past the zebra
    if (car.v <= CAR_STOP_V) { if (k.gap < 0.3) go = false; return; }                         // stands before the zebra
    if (arms.length) { if (k.gap < car.v * car.v / 6 + 3) go = false; return; }                        // at a signal the cars of the arm stand; one that still comes must be able to stop
    if (k.gap / car.v < need + FAR_TIME) go = false;                                           // unsignalled: it cannot be far enough, wait until it stands
  });
  return go;
}

/** What the cars need to know about a zebra: how many walkers are on it, how many wait at the kerb to cross, and whether a signal rules it. */
export interface ZebraState { c: Crossing; on: number; want: number; sig: boolean; arms?: Signal[]; lights?: Light[] | null }       // arms, lights: the signals the zebra is bound to (bindZebras)
/** The states of the crossings of a plot, not yet bound to its signals (`stepZebraWalkers` binds them to the lights it is given). */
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
    // a car already inside STOP_BODY_MARGIN of an empty unsignalled zebra keeps walkers on the kerb via carVsZebra, so it clears the crossing instead of mutual-waiting
    if (!strict && z.on === 0 && onZebra(z.c, bx, bz, STOP_BODY_MARGIN)) continue;
    if (gap - YIELD_SLACK < best) best = gap - YIELD_SLACK;
  }
  return best;
}
export const PROBE_GROW = 0.6;

/** Seconds a walker needs from the wait line to the far end of the zebra. */
export const crossNeed = (c: Crossing, speed = CROSS_SPEED): number => Math.max(walkNeed(c.half) * CROSS_SPEED / speed, 0);

// ── the walker ──
export interface CrossWalker {
  c: Crossing; s: number; d: 1 | -1; speed: number; lat: number; rest: number; state: 'walk' | 'wait' | 'rest'; stood: boolean; rng: () => number;
}
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A walker at a seeded spot of the pavement near one end, heading for the zebra. `slot`: its place in the group (the lateral offset). */
export function newCrossWalker(c: Crossing, slot: number, seed: number): CrossWalker {
  const rng = mulberry32(seed), d: 1 | -1 = rng() < 0.5 ? 1 : -1, back = d > 0 ? c.lead0 - WAIT_BEYOND : c.lead1 - WAIT_BEYOND;
  const s = d > 0 ? rng() * Math.max(0, back) : pathLength(c) - rng() * Math.max(0, back);
  return { c, s, d, speed: CROSS_SPEED * (0.97 + rng() * 0.13), lat: c.lats[slot % c.lats.length], rest: rng() * 3, state: 'rest', stood: false, rng };
}
/** Distance of the wait line from the start of the walk in the walker's own direction, and the start and end of the carriageway part. */
const lineOf = (w: CrossWalker): { wait: number; zin: number; zout: number; len: number } => {
  const c = w.c, len = pathLength(c), lead = w.d > 0 ? c.lead0 : c.lead1;
  return { wait: lead - WAIT_BEYOND, zin: lead - EDGE_MARGIN, zout: lead + 2 * c.half + EDGE_MARGIN, len };
};
/** Is the walker on the carriageway part (the stripes and the road strip beyond)? */
export function walkerOn(w: CrossWalker): boolean {
  const l = lineOf(w), p = w.d > 0 ? w.s : l.len - w.s; return p > l.zin && p < l.zout;
}
/** Is the walker standing at the kerb with the wish to cross, or stepping off the wait line toward the stripes (no blind gap before `walkerOn`)? */
export function walkerWants(w: CrossWalker): boolean {
  const l = lineOf(w), p = w.d > 0 ? w.s : l.len - w.s;
  return w.state === 'wait' || (w.state === 'walk' && p >= l.wait && p <= l.zin);
}

/** One step: walk toward the zebra, wait at the wait line while the crossing is not free, cross, rest at the far pavement, turn back. `arms`: the signals of the crossing
 *  (`crossArms`; none at an unsignalled zebra). Returns true in the step the walker leaves the kerb (passes the wait line toward the stripes). */
export function stepCrossWalker(w: CrossWalker, dt: number, t: number, scan: CarScan, arms: Signal[] = []): boolean {
  if (w.rest > 0) { w.rest -= dt; w.state = 'rest'; return false; }
  const l = lineOf(w), need = crossNeed(w.c, w.speed), p0 = w.d > 0 ? w.s : l.len - w.s;
  let p = p0 + w.speed * dt; w.state = 'walk';
  if (p0 < l.wait && p >= l.wait) { if (!mayCross(w.c, arms, t, scan, need)) { p = l.wait; w.state = 'wait'; } }
  else if (p0 >= l.wait && p0 <= l.wait + 1e-9 && w.stood) { if (!mayCross(w.c, arms, t, scan, need)) { p = l.wait; w.state = 'wait'; } }
  w.stood = w.state === 'wait';
  const left = p0 <= l.wait + 1e-9 && p > l.wait + 1e-9;
  if (p >= l.len) { w.s = w.d > 0 ? l.len : 0; w.d = (-w.d) as 1 | -1; w.rest = (w.c.half > 4.5 ? w.c.half + 1 : 3) + w.rng() * 6; w.state = 'rest'; w.stood = false; return left; }
  w.s = w.d > 0 ? p : l.len - p;
  return left;
}
/** S0013 01: one step of all the walkers of the zebras at signal time t: the zebras are bound to `lights` (their arms rule the walkers and the lamps alike), every walker steps
 *  with the signals of its own zebra (a walker whose zebra is not in `zs` stands), and `on` / `want` of each zebra are counted for the cars. `left(w)`: a walker leaves the kerb. */
export function stepZebraWalkers(zs: ZebraState[], walkers: CrossWalker[], lights: Light[] | null | undefined, t: number, dt: number, scan: CarScan, left?: (w: CrossWalker) => void): void {
  bindZebras(zs, lights);
  for (const z of zs) { z.on = 0; z.want = 0; }
  for (const w of walkers) {
    const z = zs.find((q) => q.c === w.c); if (!z) continue;
    if (stepCrossWalker(w, dt, t, scan, z.arms ?? [])) left?.(w);
    if (walkerOn(w)) z.on++; else if (walkerWants(w)) z.want++;
  }
}
