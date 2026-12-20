// The New Year fireworks of the Christmas finale (S0006 14, rebuilt in S0017 02) as pure rules: the show is planned once along the finale camera path,
// so every burst opens in view, through the whole flyover and with a crescendo at the end. The sparks move on the GPU (js/fireworks.ts): each one is a
// fixed start, velocity and time, and its place at time t is `sparkAt`. Same seed, same path, same show.
import { CHRISTMAS } from '../config.js';

export type BurstKind = 'peony' | 'ring' | 'willow' | 'crackle';
export const KINDS: readonly BurstKind[] = ['peony', 'ring', 'willow', 'crackle'];
export type V3 = [number, number, number];
export interface Burst { t0: number; at: V3; ground: number; kind: BurstKind; col: V3; col2: V3; tilt: number; spin: number }
export interface Show { bursts: Burst[]; sparks: number; trail: number }
/** The camera of the finale: where it is and what it looks at, `t` seconds in. */
export interface CameraPath { dur: number; pose(t: number): { p: V3; l: V3 } }

// warm gold and silver beside the clear colours of a New Year sky
const PALETTE: V3[] = [[1, 0.25, 0.2], [1, 0.78, 0.28], [0.35, 0.8, 1], [0.45, 1, 0.45], [1, 0.45, 0.85], [0.95, 0.95, 1], [0.7, 0.5, 1], [1, 0.55, 0.15]];
const GOLD: V3 = [1, 0.72, 0.3];
function rng(seed: number): () => number {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = <T>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];
function kindOf(u: number): BurstKind {
  const K = CHRISTMAS.fireworks.kinds; let acc = 0;
  for (const k of KINDS) { acc += K[k].share; if (u < acc) return k; }
  return 'peony';
}

/** Burst times: salvos through the flyover from `from`, then the crescendo of the last seconds. */
export function showTimes(dur: number, seed: number = CHRISTMAS.fireworks.seed): number[] {
  const F = CHRISTMAS.fireworks, r = rng(seed ^ 0x5bd1e995), out: number[] = [], end = dur - 1.2, cres = end - F.crescendo.sec;
  for (let t = F.from; t < cres;) {
    const n = 1 + Math.floor(r() * F.salvo);                               // a salvo of 1..salvo shells, a few tenths apart
    for (let i = 0; i < n && t < cres; i++) { out.push(t); t += 0.18 + r() * 0.3; }
    t += Math.min(3, F.every * n * (0.6 + r() * 0.8) - 0.3);              // the sky is never dark for long
  }
  for (let t = Math.max(cres, F.from); t < end; t += F.crescendo.every * (0.6 + r() * 0.8)) out.push(t);
  return out;
}

/** The show of a finale: every burst placed ahead of the camera at its time, above the ground. `quality` picks sparks per burst and trail points. */
export function planShow(path: CameraPath, ground: (x: number, z: number) => number, quality: string, seed: number = CHRISTMAS.fireworks.seed): Show {
  const F = CHRISTMAS.fireworks, r = rng(seed), bursts: Burst[] = [];
  const cres = path.dur - 1.2 - F.crescendo.sec;
  for (const t0 of showTimes(path.dur, seed)) {
    const { p, l } = path.pose(Math.min(path.dur, t0 + 0.6));            // where the camera will be looking when the shell opens
    let dx = l[0] - p[0], dz = l[2] - p[2]; const h = Math.hypot(dx, dz) || 1; dx /= h; dz /= h;
    const cr = t0 >= cres ? 0.7 : 1;                                     // the crescendo packs closer round the middle of the frame
    const yaw = (r() * 2 - 1) * F.yaw * cr, cy = Math.cos(yaw), sy = Math.sin(yaw), fx = dx * cy - dz * sy, fz = dx * sy + dz * cy;
    // a ray in the upper half of the frame; when the burst would be too low on it, it moves out along the same ray (so it stays in view)
    const pitch0 = Math.atan2(l[1] - p[1], h), pitch = Math.max(pitch0 + F.pitch[0] + r() * (F.pitch[1] - F.pitch[0]), Math.min(0.04, pitch0 + F.pitch[1]));
    let d = (F.distMin + r() * (F.distMax - F.distMin)) * (0.6 + 0.4 * cr);
    const g0 = ground(p[0] + fx * d, p[2] + fz * d), low = g0 + F.minAbove - p[1];
    if (p[1] + d * Math.sin(pitch) < g0 + F.minAbove && pitch > 0.01) d = Math.min(F.distCap, low / Math.sin(pitch));
    const x = p[0] + fx * d * Math.cos(pitch), z = p[2] + fz * d * Math.cos(pitch);
    const dh = d * Math.cos(pitch), g = ground(x, z), top = p[1] + dh * Math.tan(pitch0 + 0.27);   // `top`: a shell radius below the upper edge of the frame there
    const y = Math.max(g + F.lowest, Math.min(g + F.maxAbove, top, Math.max(g + F.minAbove, p[1] + d * Math.sin(pitch))));
    const kind = t0 >= cres && r() < 0.35 ? 'crackle' : kindOf(r());
    const col = kind === 'willow' ? GOLD : pick(r, PALETTE), col2 = kind === 'crackle' ? [1, 0.95, 0.8] as V3 : pick(r, PALETTE);
    bursts.push({ t0, at: [x, y, z], ground: g, kind, col, col2, tilt: r() * 1.2 - 0.6, spin: r() * Math.PI * 2 });
  }
  return { bursts, sparks: F.sparks[quality] ?? F.sparks.high, trail: F.trail[quality] ?? F.trail.high };
}

/** Particles of one burst: the rocket head and its trail, the flash and the sparks. */
export const burstSize = (s: Pick<Show, 'sparks' | 'trail'>): number => 1 + s.trail + 1 + s.sparks;
/** Is anything of the burst on screen at time t (the rocket climbing, or sparks alive)? */
export const burstLive = (b: Burst, t: number): boolean => t >= b.t0 - CHRISTMAS.fireworks.rise && t <= b.t0 + CHRISTMAS.fireworks.kinds[b.kind].life;

/** The start velocity (m/s) of spark `i` of `n` of a burst: a sphere (peony, willow, crackle) or a tilted ring. No random numbers: even directions. */
export function sparkVelocity(b: Burst, i: number, n: number): V3 {
  const K = CHRISTMAS.fireworks.kinds[b.kind];
  if (b.kind === 'ring') {
    const a = i / n * Math.PI * 2 + b.spin, ct = Math.cos(b.tilt), st = Math.sin(b.tilt), x = Math.cos(a), z = Math.sin(a);
    const sp = K.speed * (i % 7 === 0 ? 0.45 : 1);                        // a few sparks stay in the middle: a dot in the ring
    return [x * sp, -z * st * sp, z * ct * sp];
  }
  const y = 1 - (i + 0.5) / n * 2, rr = Math.sqrt(1 - y * y), a = i * 2.399963 + b.spin, sp = K.speed * (0.82 + 0.18 * ((i * 5) % 3) / 2);
  return [Math.cos(a) * rr * sp, y * sp, Math.sin(a) * rr * sp];
}

/** Where a spark of `b` with start velocity `v` is at time t (null before the burst or after its life), and how bright (0..1). Mirrors the shader. */
export function sparkAt(b: Burst, v: V3, t: number): { p: V3; a: number } | null {
  const K = CHRISTMAS.fireworks.kinds[b.kind], age = t - b.t0;
  if (age < 0 || age > K.life) return null;
  const run = (1 - Math.exp(-K.drag * age)) / K.drag, fall = K.gravity * age * age / 2, u = age / K.life;
  return { p: [b.at[0] + v[0] * run, b.at[1] + v[1] * run - fall, b.at[2] + v[2] * run], a: Math.pow(1 - u, b.kind === 'willow' ? 0.7 : 1.3) * Math.min(1, age / 0.08) };
}

/** Sparks alive at time t over the whole show (the rockets climbing count one each): for checks. */
export function litAt(show: Show, t: number): number {
  let n = 0;
  for (const b of show.bursts) { const age = t - b.t0; if (age < 0 && age > -CHRISTMAS.fireworks.rise) n++; else if (age >= 0 && age <= CHRISTMAS.fireworks.kinds[b.kind].life) n += show.sparks; }
  return n;
}
