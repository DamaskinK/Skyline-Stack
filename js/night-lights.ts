// Where the lights of the night are that glow in snow, rain and mist: the street lamps of the plot on show and the head and tail lights of the nearest cars.
// Shared by js/blizzard.ts (S0022) and js/weather-air.ts (S0036).
import { scene, camera, traffic, nearProc } from './world.js';
import { newtownFurniture } from './core/placement.js';
import type { Plan } from './core/placement.js';

const LAMP_Y = 5.6;
export interface LampSpot { x: number; y: number; z: number; foot: number }       // the lamp itself and the ground under it
/** The heads of the street lamps of the plot on show, the nearest to the tower first. */
export function lampSpots(): LampSpot[] {
  const near = scene.getObjectByName('near-ring') ?? null, plan = near?.userData.plan as Plan | undefined, ox = near?.position.x ?? 0, oz = near?.position.z ?? 0;
  const lamps: number[][] = plan ? plan.lamps.map(([x, y, z, rot]) => [x + ox, y, z + oz, rot]) : near ? [] : newtownFurniture().lamps.map(([x, z, rot]) => [x + nearProc.position.x, 0.06, z + nearProc.position.z, rot]);
  lamps.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]));
  return lamps.map(([x, y, z, rot]) => ({ x: x - Math.cos(rot) * 1.3, y: y + LAMP_Y, z: z + Math.sin(rot) * 1.3, foot: y }));      // the arm of the street lamp model
}
export interface CarSpot { x: number; z: number; hx: number; hz: number; bus: boolean; show: number; to: number }     // heading; how much of it shows at its distance; +1: it comes towards the camera
/** The vehicles nearest to the camera, within `reach` metres. */
export function carSpots(max: number, reach = 190): CarSpot[] {
  const c = camera.position;
  return traffic.spots().map((s) => ({ ...s, d: Math.hypot(s.x - c.x, s.z - c.z) })).filter((s) => s.d < reach).sort((a, b) => a.d - b.d).slice(0, max)
    .map((s) => ({ x: s.x, z: s.z, hx: s.hx, hz: s.hz, bus: s.bus, show: Math.min(1, (reach - s.d) / 50), to: ((c.x - s.x) * s.hx + (c.z - s.z) * s.hz) / Math.max(s.d, 1) }));
}
