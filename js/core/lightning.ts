// Lightning over the city in a storm (S0036): when it strikes, how far away, how its light flickers and when its thunder arrives. Pure: the random numbers come in as `r`.
// Only a look and a sound; the strike that hits the tower is an event of the run (js/core/run.ts).
import { AIR } from '../config.js';

export interface Strike { wait: number; dist: number; az: number; seed: number }     // s until it comes, metres away, its direction off the middle of the view (rad), the shape of its path
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** The next strike after this one. Far ones are more common than near ones; most fall where the camera looks. */
export function nextStrike(r: () => number, first = false): Strike {
  const B = AIR.bolt, wait = first ? B.first : lerp(B.every[0], B.every[1], r()), dist = lerp(B.dist[0], B.dist[1], 1 - Math.pow(r(), 1.5)), inView = r() < 0.75, a = r() * 2 - 1;
  return { wait, dist, az: inView ? a * 0.55 : a * Math.PI, seed: Math.floor(r() * 900) };
}
/** 0 near .. 1 far. */
export const farness = (dist: number): number => { const [a, b] = AIR.bolt.dist; return Math.min(1, Math.max(0, (dist - a) / (b - a))); };
/** Light of the strike `t` seconds after it began, 0..1: a leader, the main stroke, one or two weaker ones down the same path. `reduced`: one soft rise and fall, no flicker. */
export function boltLight(t: number, reduced = false): number {
  const L = AIR.bolt.life; if (t < 0 || t >= L) return 0;
  if (reduced) return 0.45 * Math.sin(Math.PI * t / L);
  const hit = (at: number, top: number, tau: number): number => (t < at ? 0 : top * Math.exp(-(t - at) / tau));
  return Math.min(1, Math.max(hit(0, 1, 0.075), hit(0.16, 0.7, 0.05), hit(0.27, 0.85, 0.11))) * (1 - Math.max(0, t - L * 0.7) / (L * 0.3));
}
/** How strongly the whole scene lights up (game.flashV) at the peak. */
export const flashOf = (dist: number): number => lerp(AIR.bolt.flash[0], AIR.bolt.flash[1], Math.sqrt(farness(dist)));
/** Seconds from the flash to its thunder: the real 343 m/s, pressed together beyond a kilometre so that a player still ties the two. */
export function thunderDelay(dist: number): number { const real = dist / 343, M = AIR.bolt.delayMax; return real < 2.5 ? real : 2.5 + (M - 2.5) * (1 - Math.exp(-(real - 2.5) / 4)); }
