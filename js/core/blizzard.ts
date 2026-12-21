// The snow as drawn (S0022): how much falls in which weather, how the storm breathes with the gusts, and how far the wind has carried it. Pure maths,
// no Three.js. A look only: it reads the gust curve and the wind direction of the physics and gives nothing back.
import { SNOWFALL } from '../config.js';
import { fadeStep } from './fade.js';
import type { WeatherKind } from '../types.js';

/** What a weather asks for: `fall` = share of the flakes in the air (0..1), `storm` = how much of a blizzard it is (0..1). */
export interface SnowGoal { fall: number; storm: number }
export function snowGoal(kind: WeatherKind, xmas: boolean): SnowGoal {
  if (kind === 'snow') return { fall: 1, storm: 1 };
  return { fall: xmas ? SNOWFALL.festive[kind] : 0, storm: 0 };
}

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The strength of the gust as drawn, 0 (lull) to 1, from the raw gust curve of the physics (js/physics.ts gustAt, -1..1), so the picture swells exactly when the wind does. */
export const gustLevel = (raw: number): number => smooth(SNOWFALL.gust.from, SNOWFALL.gust.to, raw);

export interface StormState {
  fall: number; storm: number; gust: number;
  build: number;                      // 0..1: how far the drifts have grown (slowly, while it storms)
  dx: number; dz: number;             // unit wind direction, eased
  speed: number;                      // m/s along the wind, as drawn
  vel: [number, number, number];      // velocity of the flakes (m/s)
  off: [number, number, number];      // how far the flakes were carried, wrapped at WRAP
  travel: number;                     // metres the haze and the drifting snow moved along the wind
  plume: number;                      // clock of the plumes: runs with the wind
}
/** Offsets wrap here: a multiple of every layer's box (112, 56 and 14 m) times the eighths of the flakes' own speeds, so no flake jumps. */
export const BOXES = [112, 56, 14] as const, WRAP = 896;
export const newStorm = (): StormState => ({ fall: 0, storm: 0, gust: 0, build: 0, dx: 1, dz: 0, speed: 0, vel: [0, 0, 0], off: [0, 0, 0], travel: 0, plume: 0 });

/** One frame. `raw`: the gust curve now; `angle`: the wind's direction (rad); `instant`: the scene was cut, show the goal at once; `reduced`: the player asked for less motion. */
export function stepStorm(s: StormState, dt: number, goal: SnowGoal, raw: number, angle: number, instant = false, reduced = false): StormState {
  const F = SNOWFALL.fade, W = SNOWFALL.wind, V = SNOWFALL.fallSpeed;
  if (instant) { s.fall = goal.fall; s.storm = goal.storm; s.build = goal.storm > 0 ? Math.max(s.build, 0.25) : 0; }
  else {
    s.fall = fadeStep(s.fall, goal.fall, F.fall, dt); s.storm = fadeStep(s.storm, goal.storm, F.storm, dt);
    s.build = goal.storm > 0 ? fadeStep(s.build, 1, F.build, dt) : fadeStep(s.build, 0, F.thaw, dt);
  }
  s.gust += ((reduced ? 0.4 : gustLevel(raw)) - s.gust) * (instant ? 1 : 1 - Math.exp(-Math.max(0, dt) / F.gust));
  const k = instant ? 1 : 1 - Math.exp(-Math.max(0, dt) / F.turn), x = s.dx + (Math.cos(angle) - s.dx) * k, z = s.dz + (Math.sin(angle) - s.dz) * k, l = Math.hypot(x, z);
  if (l > 1e-3) { s.dx = x / l; s.dz = z / l; }
  const blow = (W.lull + (W.gust - W.lull) * s.gust) * (reduced ? SNOWFALL.reduced : 1);
  s.speed = W.calm + (blow - W.calm) * s.storm;
  s.vel[0] = s.dx * s.speed; s.vel[1] = -(V.calm + (V.storm - V.calm) * s.storm); s.vel[2] = s.dz * s.speed;
  for (let i = 0; i < 3; i++) { const o = (s.off[i] + s.vel[i] * dt) % WRAP; s.off[i] = o < 0 ? o + WRAP : o; }
  s.travel += s.speed * dt; s.plume += s.speed * dt / 18;
  return s;
}

/** Edges of roofs the wind can tear snow off: midpoint, outward direction, half length, roof height; the highest and nearest roofs first. */
export interface RoofEdge { x: number; y: number; z: number; nx: number; nz: number; half: number }
export function roofEdges(roofs: { r: ArrayLike<number>; h: number }[], max: number, reach = 190): RoofEdge[] {
  const all: (RoofEdge & { score: number })[] = [];
  for (const { r, h } of roofs) {
    const n = r.length / 2; let area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += r[2 * i] * r[2 * j + 1] - r[2 * j] * r[2 * i + 1]; }
    const sg = area > 0 ? 1 : -1; let best: (RoofEdge & { score: number })[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = r[2 * i], z0 = r[2 * i + 1], dx = r[2 * j] - x0, dz = r[2 * j + 1] - z0, l = Math.hypot(dx, dz), x = x0 + dx / 2, z = z0 + dz / 2, d = Math.hypot(x, z);
      if (l < 5 || d > reach || d < 14) continue;
      best.push({ x, y: h, z, nx: dz / l * sg, nz: -dx / l * sg, half: Math.min(l / 2, 14), score: h * Math.min(1, l / 14) - d * 0.12 });
    }
    best = best.sort((a, b) => b.score - a.score).slice(0, 3); all.push(...best);       // no roof takes them all
  }
  return all.sort((a, b) => b.score - a.score).slice(0, max).map(({ score: _s, ...e }) => { void _s; return e; });
}
