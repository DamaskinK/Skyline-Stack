// The air of the weather as drawn (S0036): how much rain, mist, sand and cloud shadow there is, how it blends from one weather to the next, and how far the wind has
// carried it. Pure maths, no Three.js. A look only: it reads the wind and the gust curve of the physics and gives nothing back. The blizzard has its own (js/core/blizzard.ts).
import { AIR, CFG } from '../config.js';
import { fadeStep } from './fade.js';
import { gustLevel } from './blizzard.js';
import type { AirLook, WeatherKind } from '../types.js';

export const AIR_FIELDS = Object.keys(AIR.look.clear) as (keyof AirLook)[];
/** Offsets wrap here: a multiple of every layer's box (96, 48 and 16 m) times the eighths of the drops' own speeds, so no drop jumps. */
export const AIR_BOXES = [96, 48, 16] as const, AIR_WRAP = 768;

export interface AirState {
  look: AirLook;
  gust: number;                       // 0 (lull) .. 1, eased
  dx: number; dz: number;             // unit wind direction, eased
  speed: number;                      // m/s of the wind, as the wind panel shows it, eased
  blow: number;                       // the same before the player's wish for less motion calms it: for the ear
  vel: [number, number, number];      // of the drops (m/s)
  off: [number, number, number];      // how far the drops were carried, wrapped at AIR_WRAP
  run: [number, number];              // how far the wind lines and leaves were carried (x, z), wrapped
  travel: number;                     // metres the sheets of rain, the mist and the cloud shadows moved along the wind
  shade: [number, number];            // where the cloud shadows are (x, z)
}
export const newAir = (): AirState => ({ look: { ...AIR.look.clear }, gust: 0, dx: 1, dz: 0, speed: 0, blow: 0, vel: [0, 0, 0], off: [0, 0, 0], run: [0, 0], travel: 0, shade: [0, 0] });

const wrap = (v: number, w: number): number => { const o = v % w; return o < 0 ? o + w : o; };

/** The wind the air shows (physics units): the run's own while it moves; while the run stands still (free camera) the same weather blows on at the gust `raw`, with the plot's own strength `scale`. */
export const airWind = (base: number, gust: number, raw: number, live: number | null, scale = 1): number => live ?? Math.max(0, base + gust * raw) * scale;

/** One frame. `wind`: speed in physics units; `raw`: the gust curve now; `angle`: the wind's direction (rad); `instant`: the scene was cut, show the goal at once; `reduced`: the player asked for less motion. */
export function stepAir(s: AirState, dt: number, kind: WeatherKind, wind: number, raw: number, angle: number, instant = false, reduced = false): AirState {
  const G = AIR.look[kind], F = AIR.fade, d = Math.max(0, dt), L = s.look;
  for (const k of AIR_FIELDS) {
    // how heavy the drops are only matters while some fall: rain that ends keeps its size and thins out, rain that starts has its own at once
    if (k === 'heavy' && G.rain === 0) continue;
    L[k] = instant || (k === 'heavy' && L.rain < 0.02) ? G[k] : fadeStep(L[k], G[k], k === 'bend' ? F.bend : F.all, d);
  }
  const ease = (tau: number): number => (instant ? 1 : 1 - Math.exp(-d / tau)), calm = reduced ? AIR.reduced : 1;
  s.gust += ((reduced ? 0.4 : gustLevel(raw)) - s.gust) * ease(F.gust);
  const k = ease(F.turn), x = s.dx + (Math.cos(angle) - s.dx) * k, z = s.dz + (Math.sin(angle) - s.dz) * k, l = Math.hypot(x, z);
  if (l > 1e-3) { s.dx = x / l; s.dz = z / l; }
  s.blow += (wind * CFG.windShow - s.blow) * ease(F.gust);
  s.speed += (Math.min(AIR.wind.max * 1.4, wind * CFG.windShow) * calm - s.speed) * ease(F.gust);
  const grain = L.sand / Math.max(0.001, L.sand + L.rain), carry = Math.min(AIR.wind.max, s.speed * (AIR.wind.rain + (AIR.wind.sand - AIR.wind.rain) * grain)), V = AIR.fall;
  s.vel[0] = s.dx * carry; s.vel[2] = s.dz * carry; s.vel[1] = -((V.drizzle + (V.heavy - V.drizzle) * L.heavy) * (1 - grain) + V.sand * grain);
  for (let i = 0; i < 3; i++) s.off[i] = wrap(s.off[i] + s.vel[i] * d, AIR_WRAP);
  s.run[0] = wrap(s.run[0] + s.dx * s.speed * 1.5 * d, AIR_WRAP); s.run[1] = wrap(s.run[1] + s.dz * s.speed * 1.5 * d, AIR_WRAP);
  s.travel += (1.5 + Math.min(s.speed, 22) * 0.8) * d * calm;
  const cloud = 3.6 + Math.min(s.speed, 16) * 0.4; s.shade[0] += s.dx * cloud * d; s.shade[1] += s.dz * cloud * d;
  return s;
}

/** Share of the drops to draw (0..1) and whether anything of the air mesh shows at all. `night` 0..1 turns the light round the lamps on. */
export const airDrops = (L: AirLook): number => Math.min(1, Math.max(L.rain, L.sand));
export const leafShow = (L: AirLook, speed: number): number => L.leaf * Math.min(0.9, Math.max(0, speed - 5.5) * 0.13);
export const streakShow = (L: AirLook, speed: number): number => L.streak * Math.min(0.5, Math.max(0, speed - 8) * 0.035);
export const haloShow = (L: AirLook, night: number): number => L.halo * Math.min(1, Math.max(0, (night - 0.12) / 0.75));
export function airShows(L: AirLook, speed: number, night: number): boolean { return airDrops(L) > 0.004 || leafShow(L, speed) > 0.01 || streakShow(L, speed) > 0.005 || haloShow(L, night) > 0.01; }
