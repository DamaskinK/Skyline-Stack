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
    t += Math.min(1.6, F.every * n * (0.6 + r() * 0.8) - 0.3);            // the sky is never dark for long
  }
  for (let t = Math.max(cres, F.from); t < end; t += F.crescendo.every * (0.6 + r() * 0.8)) out.push(t);
  return out;
}

/** The show of a finale: every burst placed in the frame of the camera at its time, above the ground. About two in five open low over the roofs,
 *  close to the camera, the rest high and further out. `quality` picks sparks per burst and trail points. */
export function planShow(path: CameraPath, ground: (x: number, z: number) => number, quality: string, seed: number = CHRISTMAS.fireworks.seed): Show {
  const F = CHRISTMAS.fireworks, r = rng(seed), bursts: Burst[] = [];
  const cres = path.dur - 1.2 - F.crescendo.sec, vf = F.fov / 2 * Math.PI / 180, hf = Math.atan(Math.tan(vf) * F.aspect);
  for (const t0 of showTimes(path.dur, seed)) {
    const { p, l } = path.pose(Math.min(path.dur, t0 + F.aim));         // where the camera is while the shell is at its fullest
    // the heading: the camera's look over the shell's life (when it turns, the shell sits between where it looks first and last, and nearer the middle)
    const head = (t: number): number[] => { const q = path.pose(Math.min(path.dur, t)), ex = q.l[0] - q.p[0], ez = q.l[2] - q.p[2], el = Math.hypot(ex, ez) || 1; return [ex / el, ez / el]; };
    const h0 = head(t0 + 0.3), h1 = head(t0 + 2.2), turn = Math.acos(Math.max(-1, Math.min(1, h0[0] * h1[0] + h0[1] * h1[1])));
    let dx = h0[0] + h1[0], dz = h0[1] + h1[1]; const hl = Math.hypot(dx, dz); if (hl < 1e-3) { dx = h1[0]; dz = h1[1]; } else { dx /= hl; dz /= hl; }
    const h = Math.hypot(l[0] - p[0], l[2] - p[2]) || 1;
    const pa = path.pose(Math.min(path.dur, t0 + 0.3)).p, pb = path.pose(Math.min(path.dur, t0 + 2.2)).p;
    const ahead = Math.max(0, ((pb[0] - pa[0]) * dx + (pb[2] - pa[2]) * dz) / 1.9) * 1.5;   // m/s the camera flies towards the shell: it opens that much further out, so it is not overflown
    const cr = t0 >= cres, kind: BurstKind = cr && r() < 0.35 ? 'crackle' : kindOf(r()), K = F.kinds[kind];
    const low = r() < F.lowShare, T = low ? F.low : F.high;
    const wide = Math.max(0.05, hf * F.spread * (cr ? 0.8 : 1) - turn / 2), yaw = -wide + r() * wide * (1 + F.right);   // positive yaw is to the right, where the credits scroll: mostly left of them
    const cy = Math.cos(yaw), sy = Math.sin(yaw), fx = dx * cy - dz * sy, fz = dx * sy + dz * cy;
    // low shells close over the roofs, high ones far out; then fitted into the frame: a low one whole, a high one at least 40 % of its reach under the
    // top edge (its sparks fall into view). The finale camera looks down on the towers, so a high shell stands in the top band of the frame.
    const pitch0 = Math.atan2(l[1] - p[1], h), d = T.dist[0] + r() * (T.dist[1] - T.dist[0]) + ahead, x = p[0] + fx * d, z = p[2] + fz * d, g = ground(x, z);
    const m = Math.atan(K.speed / K.drag * (low ? 0.75 : 0.4) / d), top = pitch0 + vf - m, bottom = pitch0 - vf + m;
    let y = g + T.above[0] + r() * (T.above[1] - T.above[0]);
    if (Math.atan2(y - p[1], d) > top) y = p[1] + d * Math.tan(top);
    if (Math.atan2(y - p[1], d) < bottom) y = p[1] + d * Math.tan(bottom);
    y = Math.max(g + F.lowest, Math.min(g + F.maxAbove, y));
    const col = kind === 'willow' ? GOLD : pick(r, PALETTE), col2 = kind === 'crackle' ? [1, 0.95, 0.8] as V3 : pick(r, PALETTE);
    bursts.push({ t0, at: [x, y, z], ground: g, kind, col, col2, tilt: r() * 1.2 - 0.6, spin: r() * Math.PI * 2 });
  }
  const show = { bursts, sparks: F.sparks[quality] ?? F.sparks.high, trail: F.trail[quality] ?? F.trail.high };
  fill(show, path, ground, rng(seed ^ 0x2545f491));
  return show;
}

/** S0032 02: a shell is placed for one view, so where the camera sprints and swings between two towers it leaves the frame at once. Before the
 *  crescendo every moment with fewer than `fill.min` shells in the frame gets more, each the one of `fill.tries` places that stays in view where the
 *  sky is emptiest. Its own random numbers: the planned shells stay as they are. */
function fill(show: Show, path: CameraPath, ground: (x: number, z: number) => number, r: () => number): void {
  const F = CHRISTMAS.fireworks, C = F.fill, cres = path.dur - 1.2 - F.crescendo.sec;
  const ty = Math.tan(F.fov / 2 * Math.PI / 180), tx = ty * F.aspect, one = (b: Burst, t: number): number => framedAt({ ...show, bursts: [b] }, path, t);
  const ticks: number[] = []; for (let t = C.from; t < cres; t += C.step) ticks.push(t);
  const have = ticks.map((t) => framedAt(show, path, t));
  for (let k = 0; k < ticks.length; k++) {
    while (have[k] < C.min) {
      const t = ticks[k], t0 = t - C.lead, { p, l } = path.pose(t + C.lead);
      const fw = [l[0] - p[0], l[1] - p[1], l[2] - p[2]], fl = Math.hypot(fw[0], fw[1], fw[2]) || 1, f = fw.map((v) => v / fl);
      const rl = Math.hypot(f[0], f[2]) || 1, rt = [-f[2] / rl, 0, f[0] / rl], up = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]];
      let best: Burst | null = null, most = 0;
      for (let i = 0; i < C.tries; i++) {
        const kind = kindOf(r()), d = C.dist[0] + r() * (C.dist[1] - C.dist[0]), sx = (r() * 1.6 - 0.9) * tx * F.spread, sy = (r() * 1.2 - 0.4) * ty;
        const [x, h, z] = [0, 1, 2].map((a) => p[a] + d * (f[a] + sx * rt[a] + sy * up[a])), g = ground(x, z);
        const y = Math.max(g + F.lowest, Math.min(g + F.maxAbove, h)), col = kind === 'willow' ? GOLD : pick(r, PALETTE);
        const b: Burst = { t0, at: [x, y, z], ground: g, kind, col, col2: kind === 'crackle' ? [1, 0.95, 0.8] : pick(r, PALETTE), tilt: r() * 1.2 - 0.6, spin: r() * Math.PI * 2 };
        if (!one(b, t)) continue;
        let gain = 0;
        for (let j = k; j < ticks.length && ticks[j] <= t0 + F.kinds[kind].life; j++) if (one(b, ticks[j])) gain += have[j] < C.min ? C.min - have[j] : have[j] >= C.most ? -1 : 0;
        if (gain > most) { most = gain; best = b; }
      }
      if (!best) break;   // no place in view (the ground fills the frame)
      show.bursts.push(best);
      for (let j = k; j < ticks.length; j++) have[j] += one(best, ticks[j]);
    }
  }
  show.bursts.sort((a, b) => a.t0 - b.t0);   // the sound goes through them in order
}

/** How many bursts are open (sparks alive) at time t with their middle inside the frame of the finale camera (`fov` vertical degrees, `aspect`). */
export function framedAt(show: Show, path: CameraPath, t: number, fov: number = CHRISTMAS.fireworks.fov, aspect: number = CHRISTMAS.fireworks.aspect): number {
  const { p, l } = path.pose(Math.min(path.dur, t)), f = [l[0] - p[0], l[1] - p[1], l[2] - p[2]], fl = Math.hypot(f[0], f[1], f[2]) || 1;
  const fw = [f[0] / fl, f[1] / fl, f[2] / fl], rl = Math.hypot(fw[0], fw[2]) || 1, rt = [-fw[2] / rl, 0, fw[0] / rl];
  const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]], ty = Math.tan(fov / 2 * Math.PI / 180), tx = ty * aspect;
  let n = 0;
  for (const b of show.bursts) {
    const age = t - b.t0; if (age < 0 || age > CHRISTMAS.fireworks.kinds[b.kind].life) continue;
    const q = [b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]], zz = q[0] * fw[0] + q[1] * fw[1] + q[2] * fw[2];
    if (zz <= 1) continue;
    const xx = (q[0] * rt[0] + q[2] * rt[2]) / zz, yy = (q[0] * up[0] + q[1] * up[1] + q[2] * up[2]) / zz;
    if (Math.abs(xx) <= tx && Math.abs(yy) <= ty) n++;
  }
  return n;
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
