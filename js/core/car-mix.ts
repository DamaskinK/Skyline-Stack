// Which car is which (S0006 17): the seven bodies of assets/levels/kosice/cars.glb (scripts/blender/cars.py), how often each is seen on Slovak
// streets, and the paint colours. Pure and seeded: the same vehicle index always gets the same body and colour (moving traffic and parked cars).
export const BODIES = ['liftback', 'estate', 'small', 'hatch', 'suv', 'saloon', 'van'] as const;
export type Body = (typeof BODIES)[number];
/** Real sizes in metres (the GLB extras say the same): length, width. */
export const SIZE: Record<Body, { len: number; wid: number }> = {
  liftback: { len: 4.69, wid: 1.83 }, estate: { len: 4.69, wid: 1.83 }, small: { len: 4.11, wid: 1.78 }, hatch: { len: 4.31, wid: 1.8 },
  suv: { len: 4.52, wid: 1.86 }, saloon: { len: 4.63, wid: 1.78 }, van: { len: 4.9, wid: 1.9 },
};
// Octavia (two bodies), Fabia / i20, Ceed / i30 / Golf, compact SUVs: high; Corolla / A4 saloons: medium; small vans: low (ticket 17)
const SHARE: Record<Body, number> = { liftback: 14, estate: 10, small: 14, hatch: 14, suv: 22, saloon: 10, van: 4 };
/** Paint on Slovak streets (sRGB hex, weight): silver, grey, black and white dominate, some blue, red, dark green, a little beige and brown. */
export const PALETTE: [number, number][] = [
  [0xb9bdc3, 22], [0x6d7279, 18], [0x17191c, 18], [0xeeeeec, 18], [0x2d4a7a, 7], [0x9a1d22, 6], [0x23402f, 4], [0xc7b898, 3], [0x5a3f33, 2], [0x3c4a52, 2],
];
const pickW = <T>(items: [T, number][], u: number): T => {
  let t = 0; for (const [, w] of items) t += w;
  let x = u * t; for (const [v, w] of items) { if ((x -= w) < 0) return v; }
  return items[items.length - 1][0];
};
// small integer hash to [0, 1): no state, so any index can be asked in any order
export function unit(seed: number, i: number, k = 0): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35) ^ Math.imul(k + 1, 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export interface Look { body: number; colour: number }
/** Body index (into BODIES) and paint colour of vehicle `i` of the stream `seed`. */
export function carLook(seed: number, i: number): Look {
  const body = BODIES.indexOf(pickW(BODIES.map((b): [Body, number] => [b, SHARE[b]]), unit(seed, i, 1)));
  return { body, colour: pickW(PALETTE, unit(seed, i, 2)) };
}
export const TRAFFIC_SEED = 1706, PARKED_SEED = 1717;
