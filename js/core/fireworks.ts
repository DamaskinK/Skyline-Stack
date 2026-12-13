// Fireworks over the city in the finale of the Christmas version (S0006 14), as a pure function of time: the same seed and the same time give the same sparks.
// A burst is planned once (where, when, colour, shape); `fillBurst` writes the positions and colours of its sparks at time t into flat arrays for one Points object.
import { CHRISTMAS } from '../config.js';

export interface Burst { t0: number; x: number; y: number; z: number; groundY: number; col: [number, number, number]; col2: [number, number, number]; shape: 'ball' | 'ring' | 'palm'; tilt: number; spin: number }
const PALETTE: [number, number, number][] = [[1, 0.35, 0.25], [1, 0.82, 0.3], [0.45, 0.85, 1], [0.6, 1, 0.5], [1, 0.55, 0.9], [1, 1, 1], [0.8, 0.6, 1]];
const SHAPES: Burst['shape'][] = ['ball', 'ring', 'palm', 'ball'];
function rng(seed: number): () => number {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The bursts of a show round (cx, cz): one every `every` seconds from `from`, each in a ring of distMin..distMax metres, a different bearing than the one before. */
export function planBursts(cx: number, cz: number, groundY = 0, seed: number = CHRISTMAS.fireworks.seed): Burst[] {
  const F = CHRISTMAS.fireworks, r = rng(seed), out: Burst[] = [];
  let bearing = r() * Math.PI * 2;
  for (let i = 0; i < F.bursts; i++) {
    bearing += 1.9 + r() * 1.4;                                     // about a third of a turn on, so neighbours differ
    const d = F.distMin + r() * (F.distMax - F.distMin), y = F.heightMin + r() * (F.heightMax - F.heightMin);
    const c1 = PALETTE[Math.floor(r() * PALETTE.length)], c2 = PALETTE[Math.floor(r() * PALETTE.length)];
    out.push({ t0: F.from + i * F.every * (0.7 + r() * 0.6), x: cx + Math.cos(bearing) * d, y: groundY + y, z: cz + Math.sin(bearing) * d, groundY, col: c1, col2: c2, shape: SHAPES[Math.floor(r() * SHAPES.length)], tilt: r() * 1.2 - 0.6, spin: r() * Math.PI });
  }
  return out;
}
/** Particles one burst needs: the rocket plus its sparks. */
export const burstSize = (): number => CHRISTMAS.fireworks.sparks + 1;
/** Is the burst on screen at time t (rising, or sparks alive)? */
export const burstLive = (b: Burst, t: number): boolean => t >= b.t0 - CHRISTMAS.fireworks.rise && t <= b.t0 + CHRISTMAS.fireworks.life;

/** Writes `burstSize()` particles of `b` at time `t` into pos/col from particle index `at` on. A dead spark gets colour 0 (additive blending: invisible). */
export function fillBurst(b: Burst, t: number, pos: Float32Array, col: Float32Array, at: number): void {
  const F = CHRISTMAS.fireworks, n = F.sparks, age = t - b.t0;
  const put = (i: number, x: number, y: number, z: number, r: number, g: number, bl: number): void => { const k = (at + i) * 3; pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; col[k] = r; col[k + 1] = g; col[k + 2] = bl; };
  // the rocket climbs on an eased line, bright and white-gold, and is gone at the burst
  if (age < 0 && age > -F.rise) { const u = 1 + age / F.rise, e = 1 - (1 - u) * (1 - u); put(0, b.x, b.groundY + (b.y - b.groundY) * e, b.z, 1, 0.9, 0.6); } else put(0, b.x, b.y, b.z, 0, 0, 0);
  const alive = age >= 0 && age <= F.life, fade = alive ? Math.pow(1 - age / F.life, 1.1) * (age < 0.12 ? age / 0.12 : 1) * F.gain : 0, drag = 1.7, run = (1 - Math.exp(-drag * age)) / drag;
  const ct = Math.cos(b.tilt), st = Math.sin(b.tilt);
  for (let i = 0; i < n; i++) {
    if (!alive) { put(i + 1, b.x, b.y, b.z, 0, 0, 0); continue; }
    let dx: number, dy: number, dz: number, sp = F.speed;
    if (b.shape === 'ring') { const a = i / n * Math.PI * 2 + b.spin; dx = Math.cos(a); dy = 0; dz = Math.sin(a); const ty = dy * ct - dz * st; dz = dy * st + dz * ct; dy = ty; }
    else {                                                       // fibonacci sphere: even directions without any random number
      const y = 1 - (i + 0.5) / n * 2, rr = Math.sqrt(1 - y * y), a = i * 2.399963 + b.spin; dx = Math.cos(a) * rr; dy = y; dz = Math.sin(a) * rr;
      if (b.shape === 'palm') { dy = Math.abs(dy) * 0.55 + 0.45; sp *= 0.85 + 0.3 * ((i * 7) % 5) / 4; } else sp *= 0.8 + 0.2 * ((i * 5) % 3) / 2;
    }
    const mix = (i % 2) * 0.55, g = F.gravity * age * age / 2;
    const r = b.col[0] * (1 - mix) + b.col2[0] * mix, gr = b.col[1] * (1 - mix) + b.col2[1] * mix, bl = b.col[2] * (1 - mix) + b.col2[2] * mix, tw = 0.7 + 0.3 * Math.sin(age * 24 + i * 1.7);
    put(i + 1, b.x + dx * sp * run, b.y + dy * sp * run - g, b.z + dz * sp * run, r * fade * tw, gr * fade * tw, bl * fade * tw);
  }
}
