// Passengers in the trams and buses (S0007 08), plain data, no Three.js: where a passenger sits or stands inside each body of a vehicle (its own frame:
// x right of the heading is -x as the door side, y up, z forward, metres), and how many ride in each vehicle. At a stop the stop life (js/stop-life.ts)
// lets people off and on through the doors (`visit`); the count inside follows. Deterministic: the first count of a vehicle comes from its key.
const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
export type Vehicle = 'bus12' | 'bus18_front' | 'bus18_rear' | 'tram_front' | 'tram_rear';
/** The inside of a body: half its width, from z0 to z1 along it (without the driver's cab), the floor, and the doorways (z of their middle, on the right side, -x). */
export interface Box { half: number; z0: number; z1: number; floor: number; doors: number[] }
export const DOOR_W = 1.3;             // m: a doorway (bus and tram)
// the frames of js/buses.ts and scripts/blender/bus.py (bus12: origin on the rear axle; bus18: on the joint pivot) and of js/trams.ts and scripts/blender/tram.py
// (a section: origin half way between its pivots, z = that point's distance from the nose minus the distance)
export const VEHICLE_BOX: Record<Vehicle, Box> = {
  bus12: { half: 1.2, z0: -3.2, z1: 8.2, floor: 0.36, doors: [7.5, 2.6, -1.5] },
  bus18_front: { half: 1.2, z0: 1.4, z1: 9.9, floor: 0.36, doors: [9.15, 5.0] },
  bus18_rear: { half: 1.2, z0: -8.1, z1: -1.1, floor: 0.36, doors: [-1.7, -6.5] },
  tram_front: { half: 1.17, z0: -5.98, z1: 7.3, floor: 0.36, doors: [5.7, -2.9] },
  tram_rear: { half: 1.17, z0: -6.15, z1: 3.88, floor: 0.36, doors: [0.5, -4.85] },
};
/** A place: where the hips are (x, z in the body's frame), sitting at `y` (the seat) or standing on the floor, facing `rot` (radians about y, 0: forward +z). */
export interface Place { x: number; z: number; y: number; sit: boolean; rot: number }
export const TRAM_SEAT = 0.84;       // m above the road: the seat surfaces of the tram
/** The seats of the bus model, per body (scripts/blender/bus.py, extras.seats of buses.glb, assets/levels/kosice/buses-seats.json): seats [x, y, z, rot], the cushion's
 *  middle, its height and facing; stand [x, y, z], on the floor by the doors. */
export type BusSeats = Record<string, { seats: number[][]; stand: number[][] } | undefined>;
/** Takes the seats of the bus model (js/buses.ts, when it loads): until then a bus has no places and nobody rides in it. A standing passenger faces the doors (-x). */
export function setBusSeats(data: BusSeats): void {
  for (const k of ['bus12', 'bus18_front', 'bus18_rear'] as const) {
    const d = data[k]; if (!d) continue;
    PLACES[k] = [...d.seats.map(([x, y, z, rot]) => ({ x, y, z, rot, sit: true })), ...d.stand.map(([x, y, z]) => ({ x, y, z, rot: -Math.PI / 2, sit: false }))];
    FILL[k] = fillOf(k);
  }
}
// the tram's seats as scripts/blender/tram.py `interior` lays them: pairs against both walls in the window runs between the doors (d: metres from the nose)
const TRAM_DOORS: [number, number][] = [[3.05, 4.35], [11.65, 12.95], [18.95, 20.25], [24.3, 25.6]];
function tramPlaces(b: Box, dmid: number, d0: number, d1: number): Place[] {
  const out: Place[] = [];
  for (const sx of [-1, 1]) {
    const runs: [number, number][] = []; let a = d0;
    for (const [c0, c1] of TRAM_DOORS) if (sx === -1 && c1 > d0 && c0 < d1) { if (c0 > a) runs.push([a, c0]); a = Math.max(a, c1); }
    if (d1 > a) runs.push([a, d1]);
    for (const [ra, rb] of runs) {
      const a2 = ra + (ra > d0 + 0.01 ? 0.5 : 0.3), b2 = rb - (rb < d1 - 0.01 ? 0.5 : 0.3), n = Math.floor((b2 - a2) / 0.82);
      for (let k = 0; k < n; k++) {
        const zc = dmid - (a2 + 0.41 + k * 0.82), back = k % 2 === 0 ? 1 : -1;       // (the backrest on the +z side for an even row: that pair faces back)
        for (const x of [0.55, 0.93]) out.push({ x: sx * x, z: zc + back * 0.13, y: TRAM_SEAT, sit: true, rot: back > 0 ? Math.PI : 0 });
      }
    }
  }
  b.doors.forEach((d, i) => { for (const dz of [-1.05, 1.05]) { const z = d + dz; if (z > b.z0 + 0.3 && z < b.z1 - 0.3 && (i + (dz > 0 ? 1 : 0)) % 2 === 0) out.push({ x: 0.1, z, y: b.floor, sit: false, rot: Math.PI / 2 }); } });
  return out;
}
export const PLACES: Record<Vehicle, Place[]> = {
  bus12: [], bus18_front: [], bus18_rear: [],
  tram_front: tramPlaces(VEHICLE_BOX.tram_front, 9.4, 2.1, 15.38), tram_rear: tramPlaces(VEHICLE_BOX.tram_rear, 20.1, 16.22, 26.25),
};
/** Places in the order they fill: the seats spread through the vehicle (a fixed shuffle), so a few passengers do not all sit at the front, and every
 *  fifth one stands at a door (a short ride). */
function fillOf(k: Vehicle): number[] {
  const idx = PLACES[k].map((_, i) => i), seats = idx.filter((i) => PLACES[k][i].sit).sort((a, b) => hash(`${k}${a}`) - hash(`${k}${b}`)), stand = idx.filter((i) => !PLACES[k][i].sit);
  const out: number[] = [];
  for (const i of seats) { if (out.length % 5 === 3 && stand.length) out.push(stand.shift() as number); out.push(i); }
  return [...out, ...stand];
}
export const FILL: Record<Vehicle, number[]> = Object.fromEntries((Object.keys(PLACES) as Vehicle[]).map((k) => [k, fillOf(k)])) as Record<Vehicle, number[]>;
/** All places of a vehicle (a bus12, an articulated bus, a tram), body by body. */
export const capOf = (v: 'bus12' | 'bus18' | 'tram'): number => v === 'bus12' ? PLACES.bus12.length : v === 'bus18' ? PLACES.bus18_front.length + PLACES.bus18_rear.length : PLACES.tram_front.length + PLACES.tram_rear.length;

/** How many ride in each vehicle (key: 'b' + bus slot, 't' + tram slot). */
export class Passengers {
  private n = new Map<string, number>();
  /** The passengers of a vehicle with room for `cap`: at first between one and three fifths of it. */
  count(key: string, cap: number): number {
    let v = this.n.get(key);
    if (cap <= 0) return 0;
    if (v === undefined) { v = 1 + Math.floor(hash(key) * Math.max(1, Math.round(cap * 0.6))); this.n.set(key, v); }
    return Math.min(cap, v);
  }
  /** At a stop: `off` get off, then `board` get on (never fewer than none, never more than `cap`). */
  visit(key: string, off: number, board: number, cap: number): void { this.n.set(key, Math.min(cap, Math.max(0, this.count(key, cap) - off) + board)); }
  clear(): void { this.n.clear(); }
}
