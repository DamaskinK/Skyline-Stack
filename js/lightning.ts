// Lightning over the city (S0036): a strike is drawn in the sky dome (js/world.ts), it lights the clouds round it and the whole scene, and its thunder follows after the
// time the sound needs. The strike that hits the tower (an event of the run) is drawn by js/fx.ts. The rules are in js/core/lightning.ts. A look and a sound only.
import { camera } from './world.js';
import { airU } from './air-shader.js';
import { boltLight, flashOf, nextStrike, thunderDelay } from './core/lightning.js';

let next = nextStrike(Math.random, true), t = -1, dist = 0, count = 0;
const queue: { at: number; dist: number }[] = [];
const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** The last strike: for the browser checks. */
export const skyNow = { flash: 0, dist: 0, strikes: 0, thunders: 0 };
if (typeof window !== 'undefined') (window as unknown as { __wxSky: unknown }).__wxSky = skyNow;

/** Per frame. `on`: a thunderstorm is shown and time runs. Returns the light this strike adds to the scene now (0..1); `thunder(dist)` is called when a strike is heard. */
export function updateLightning(dt: number, on: boolean, thunder: (dist: number) => void): number {
  if (on) next.wait -= dt; else next.wait = Math.max(next.wait, 1.5);
  if (on && next.wait <= 0) {
    // a direction off the middle of the view, so most strikes are seen
    const e = camera.matrixWorld.elements, a = Math.atan2(-e[10], -e[8]) + next.az;
    airU.uAirBolt.value.set(Math.cos(a), Math.sin(a), 0, next.seed + (1 - Math.min(0.99, next.dist / 4000)));
    t = 0; dist = next.dist; count++; queue.push({ at: thunderDelay(dist), dist }); next = nextStrike(Math.random);
    skyNow.dist = dist; skyNow.strikes = count;
  }
  for (let i = queue.length - 1; i >= 0; i--) { queue[i].at -= dt; if (queue[i].at <= 0) { if (on) { thunder(queue[i].dist); skyNow.thunders++; } queue.splice(i, 1); } }
  const light = t >= 0 ? boltLight(t, reduce?.matches ?? false) : 0; if (t >= 0) { t += dt; if (light === 0 && t > 0.1) t = -1; }
  airU.uAirBolt.value.z = light; skyNow.flash = light;
  return light * flashOf(dist);
}
