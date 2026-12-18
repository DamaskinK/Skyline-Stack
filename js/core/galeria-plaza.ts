// OC Galeria plaza furniture and shoppers (S0008 08): plain data and deterministic simulation in the mall's fitted (u, w) frame
// (origin (-1430, 690) in the Kosice city frame, turned 13.2 degrees; same grid as scripts/blender/galeria.py).
// Everything stands on the plaza paving (y = 0.06) or lawn edge (y = 0.04), clear of all walls, the fountain basin, existing planters,
// lamps, and surrounding roads/car-park aisles. Boards and flags carry no foreign brands (only Galeria's own colour palette).

export const GALERIA_ORIGIN = { x: -1430, z: 690 };
export const GALERIA_TH = (13.2 * Math.PI) / 180;
export const PLAZA_Y = 0.06;
export const LAWN_Y = 0.04;

const C = Math.cos(GALERIA_TH), S = Math.sin(GALERIA_TH);

/** (u, w) in Galeria's local grid -> (x, z) in the Galeria group frame (metres, x east, z south). */
export function uwToLocal(u: number, w: number): [number, number] {
  return [u * C + w * S, -u * S + w * C];
}
/** (u, w) in Galeria's local grid -> (x, z) in the Kosice city frame. */
export function uwToCity(u: number, w: number): [number, number] {
  const [x, z] = uwToLocal(u, w);
  return [GALERIA_ORIGIN.x + x, GALERIA_ORIGIN.z + z];
}

export interface PlazaBench { u: number; w: number; rot: number; y: number }   // rot in (u, w): 0 faces +w, Math.PI/2 faces +u
export interface PlazaFlowerBox { u: number; w: number; rot: number; y: number; bloom: number }
export interface PlazaBikeRack { u: number; w: number; rot: number; y: number; bikes: number[] }   // bike frame colours
export interface PlazaFlag { u: number; w: number; y: number; h: number; col1: number; col2: number; phase: number }
export interface PlazaBin { u: number; w: number; y: number }

export interface DoorRef { id: string; uLeaf: number; wLeaf: number; uFront: number; wFront: number }

/** Fitted (u, w) coordinates of Galeria's entrances (exact match to scripts/blender/galeria.py DOORS). */
export const GALERIA_DOORS: Record<string, DoorRef> = {
  main1: { id: 'main1', uLeaf: 6.1, wLeaf: 53.84, uFront: 3.4, wFront: 53.84 },
  main2: { id: 'main2', uLeaf: 6.1, wLeaf: 50.83, uFront: 3.4, wFront: 50.83 },
  main3: { id: 'main3', uLeaf: 6.1, wLeaf: 47.82, uFront: 3.4, wFront: 47.82 },
  hall: { id: 'hall', uLeaf: -14.46, wLeaf: 9.85, uFront: -14.46, wFront: 11.4 },
  pavilion: { id: 'pavilion', uLeaf: -52.5, wLeaf: 1.7, uFront: -54.0, wFront: 1.7 },
  toryska1: { id: 'toryska1', uLeaf: 12.22, wLeaf: 73.7, uFront: 12.22, wFront: 75.5 },
  toryska2: { id: 'toryska2', uLeaf: 38.95, wLeaf: 73.7, uFront: 38.95, wFront: 75.5 },
  toryska3: { id: 'toryska3', uLeaf: 65.89, wLeaf: 73.7, uFront: 65.89, wFront: 75.5 },
};

/** Fountain basin (unfitted exact rectangle in galeria.py). */
export const FOUNTAIN_BOX = { u0: -38.8, u1: -4.9, w0: 16.4, w1: 33.8 };

/** Existing tree planters and lamp posts baked into galeria.glb (fitted u, w). */
export const MODEL_PLANTERS: [number, number][] = [
  [1.09, 15.32], [1.09, 23.34], [1.09, 31.37], [1.09, 39.39], [-3.72, 58.45], [-3.72, 66.48],
];
export const MODEL_LAMPS: [number, number][] = [[-45.8, 40.39], [-25.79, 40.39], [-11.75, 30.36]];

// Benches (local +z faces forward from the backrest; rot = 0 faces +w, rot = Math.PI faces -w, rot = Math.PI/2 faces +u)
export const GALERIA_BENCHES: PlazaBench[] = [
  // Four benches along the south side of the fountain, facing south toward the open plaza
  { u: -33.0, w: 35.6, rot: 0, y: PLAZA_Y },
  { u: -25.0, w: 35.6, rot: 0, y: PLAZA_Y },
  { u: -17.0, w: 35.6, rot: 0, y: PLAZA_Y },
  { u: -10.0, w: 35.6, rot: 0, y: PLAZA_Y },
  // Two benches on the east side of the fountain, facing east toward the main shopfronts
  { u: -3.1, w: 20.5, rot: Math.PI / 2, y: PLAZA_Y },
  { u: -3.1, w: 29.0, rot: Math.PI / 2, y: PLAZA_Y },
  // Two benches along the south plaza rim facing north toward the fountain
  { u: -38.0, w: 43.2, rot: Math.PI, y: PLAZA_Y },
  { u: -18.0, w: 43.2, rot: Math.PI, y: PLAZA_Y },
  // Two benches flanking the south entrance walkway, facing east toward the main doors
  { u: -5.8, w: 47.2, rot: Math.PI / 2, y: PLAZA_Y },
  { u: -5.8, w: 55.2, rot: Math.PI / 2, y: PLAZA_Y },
];

// Rectangular stone flower boxes with green shrubs & bright blossoms (pink, yellow, red, lavender)
export const GALERIA_FLOWER_BOXES: PlazaFlowerBox[] = [
  // Flanking the main entrance promenade
  { u: -5.8, w: 44.2, rot: Math.PI / 2, y: PLAZA_Y, bloom: 0xe86a8a },
  { u: -5.8, w: 50.2, rot: Math.PI / 2, y: PLAZA_Y, bloom: 0xf2c94c },
  { u: -5.8, w: 52.2, rot: Math.PI / 2, y: PLAZA_Y, bloom: 0xe85a4f },
  { u: -5.8, w: 61.5, rot: Math.PI / 2, y: PLAZA_Y, bloom: 0xb67be8 },
  // Along the south fountain rim between benches
  { u: -36.8, w: 35.6, rot: 0, y: PLAZA_Y, bloom: 0xf2c94c },
  { u: -21.0, w: 35.6, rot: 0, y: PLAZA_Y, bloom: 0xe86a8a },
  { u: -6.5, w: 35.6, rot: 0, y: PLAZA_Y, bloom: 0xe85a4f },
  // West & north plaza accents (on solid paving, clear of the OSM grass strips)
  { u: -36.8, w: 15.0, rot: 0, y: PLAZA_Y, bloom: 0xb67be8 },
  { u: -39.8, w: 35.6, rot: 0, y: PLAZA_Y, bloom: 0xe86a8a },
  { u: -30.5, w: 43.2, rot: 0, y: PLAZA_Y, bloom: 0xf2c94c },
];

// Bike racks (3 steel U-hoops each) with 2 colourful parked bikes per rack
export const GALERIA_BIKE_RACKS: PlazaBikeRack[] = [
  { u: -5.8, w: 64.0, rot: Math.PI / 2, y: PLAZA_Y, bikes: [0xd0382e, 0x2f6fb0] },
  { u: -12.5, w: 43.2, rot: 0, y: PLAZA_Y, bikes: [0x2f8a4c, 0xe0a52a] },
  { u: -3.2, w: 15.0, rot: Math.PI / 2, y: PLAZA_Y, bikes: [0x6b3f98, 0xd8d2c0] },
];

// Tall flagpoles with neutral colour-block banners in Galeria's own palette (no foreign brands)
export const GALERIA_FLAGS: PlazaFlag[] = [
  { u: -42.5, w: 43.2, y: PLAZA_Y, h: 7.4, col1: 0xd0261f, col2: 0xf0eee6, phase: 0.0 },
  { u: -24.0, w: 43.2, y: PLAZA_Y, h: 7.4, col1: 0x2a63b8, col2: 0xe6bf1e, phase: 1.1 },
  { u: -47.8, w: 49.0, y: LAWN_Y, h: 7.4, col1: 0x2f8a4c, col2: 0xf0eee6, phase: 2.3 },
  { u: -47.8, w: 55.4, y: LAWN_Y, h: 7.4, col1: 0x6b3f98, col2: 0xe6bf1e, phase: 3.4 },
  { u: -5.8, w: 70.2, y: PLAZA_Y, h: 7.4, col1: 0xd0261f, col2: 0x2a63b8, phase: 4.5 },
  { u: 1.6, w: 71.2, y: PLAZA_Y, h: 7.4, col1: 0xe6bf1e, col2: 0x2f8a4c, phase: 5.6 },
];

export const GALERIA_BINS: PlazaBin[] = [
  { u: -29.0, w: 35.6, y: PLAZA_Y },
  { u: -13.5, w: 35.6, y: PLAZA_Y },
  { u: -5.8, w: 48.8, y: PLAZA_Y },
  { u: -3.1, w: 24.8, y: PLAZA_Y },
];

// ── Shoppers walking in & out of Galeria's doors + sitting on plaza benches ──

export interface ShopperPose {
  u: number;
  w: number;
  y: number;
  heading: number;   // radians in (u, w): 0 = +w, Math.PI/2 = +u
  speed: number;     // 0 when seated or paused, > 0 when walking
  phase: number;     // gait cycle
  sit: boolean;
  visible: boolean;  // false while briefly inside the mall between entering and exiting a door
}

interface WalkSegment {
  pts: [number, number][];   // polyline in (u, w)
  speed: number;             // m/s
  dwellStart: number;        // seconds hidden inside mall at start (0 if outdoor waypoint)
  dwellEnd: number;          // seconds hidden inside mall at end (0 if outdoor waypoint)
  offset: number;            // phase offset in seconds
  y?: number;
}

const D = GALERIA_DOORS;

// 12 shoppers continuously walking to and from the mall doors (stepping in, pausing inside, and emerging out).
export const SHOPPER_PATHS: WalkSegment[] = [
  // Main entrance (plaza) — 6 shoppers coming and going from the fountain plaza, north shops, and Toryska
  { pts: [[D.main1.uLeaf, D.main1.wLeaf], [D.main1.uFront, D.main1.wFront], [-1.0, 49.0], [-4.0, 40.0], [-22.0, 39.2], [-36.0, 39.2]], speed: 1.32, dwellStart: 3.5, dwellEnd: 0.4, offset: 0.0 },
  { pts: [[D.main2.uLeaf, D.main2.wLeaf], [D.main2.uFront, D.main2.wFront], [-0.5, 51.5], [-0.8, 63.0], [-0.8, 72.2]], speed: 1.26, dwellStart: 4.0, dwellEnd: 0.5, offset: 5.5 },
  { pts: [[D.main3.uLeaf, D.main3.wLeaf], [D.main3.uFront, D.main3.wFront], [-0.8, 45.0], [-0.8, 28.0], [-0.8, 13.5]], speed: 1.38, dwellStart: 3.0, dwellEnd: 0.4, offset: 11.0 },
  { pts: [[D.main1.uLeaf, D.main1.wLeaf], [D.main1.uFront, D.main1.wFront], [0.8, 56.5], [0.8, 68.5], [-2.5, 72.5]], speed: 1.22, dwellStart: 4.5, dwellEnd: 0.5, offset: 16.5 },
  { pts: [[D.main2.uLeaf, D.main2.wLeaf], [D.main2.uFront, D.main2.wFront], [-1.5, 42.0], [-14.0, 39.5], [-42.0, 39.5]], speed: 1.30, dwellStart: 3.5, dwellEnd: 0.4, offset: 22.0 },
  { pts: [[D.main3.uLeaf, D.main3.wLeaf], [D.main3.uFront, D.main3.wFront], [-1.6, 46.5], [-1.6, 36.0], [-1.6, 17.0]], speed: 1.24, dwellStart: 3.8, dwellEnd: 0.5, offset: 8.2 },
  // Hall shop entrance (north plaza) — 2 shoppers
  { pts: [[D.hall.uLeaf, D.hall.wLeaf], [D.hall.uFront, D.hall.wFront], [-14.5, 13.2], [-34.0, 13.2], [-45.5, 13.2]], speed: 1.28, dwellStart: 3.5, dwellEnd: 0.4, offset: 3.0 },
  { pts: [[D.hall.uLeaf, D.hall.wLeaf], [D.hall.uFront, D.hall.wFront], [-14.5, 13.2], [-1.2, 13.2], [-1.2, 34.0]], speed: 1.34, dwellStart: 4.2, dwellEnd: 0.4, offset: 14.0 },
  // Pavilion car-park entrance (west side under the canopy, staying strictly on the pavement east of the road) — 2 shoppers
  { pts: [[D.pavilion.uLeaf, D.pavilion.wLeaf], [D.pavilion.uFront, D.pavilion.wFront], [-54.0, 12.2], [-47.5, 13.5], [-39.0, 13.5]], speed: 1.30, dwellStart: 3.5, dwellEnd: 0.4, offset: 2.0 },
  { pts: [[D.pavilion.uLeaf, D.pavilion.wLeaf], [D.pavilion.uFront, D.pavilion.wFront], [-54.2, 7.0], [-54.2, 13.5], [-46.5, 13.5], [-31.0, 13.5]], speed: 1.22, dwellStart: 4.0, dwellEnd: 0.5, offset: 12.5 },
  // Toryska street shopfronts (strictly on the wide mall pavement at w = 76.0, 7 m north of Toryska carriageway) — 2 shoppers
  { pts: [[D.toryska1.uLeaf, D.toryska1.wLeaf], [D.toryska1.uFront, D.toryska1.wFront], [26.0, 76.2], [D.toryska2.uFront, D.toryska2.wFront], [D.toryska2.uLeaf, D.toryska2.wLeaf]], speed: 1.30, dwellStart: 3.2, dwellEnd: 3.2, offset: 4.5, y: 0.05 },
  { pts: [[D.toryska2.uLeaf, D.toryska2.wLeaf], [D.toryska2.uFront, D.toryska2.wFront], [52.0, 76.2], [D.toryska3.uFront, D.toryska3.wFront], [D.toryska3.uLeaf, D.toryska3.wLeaf]], speed: 1.25, dwellStart: 3.6, dwellEnd: 3.6, offset: 15.0, y: 0.05 },
];

// 6 seated shoppers resting on the plaza benches (indices into GALERIA_BENCHES + lateral offset along the bench)
const SEATED_SPECS: { bench: number; side: number }[] = [
  { bench: 0, side: -0.45 },
  { bench: 1, side: 0.4 },
  { bench: 2, side: -0.35 },
  { bench: 4, side: 0.35 },
  { bench: 7, side: -0.4 },
  { bench: 8, side: 0.35 },
];

export const SHOPPER_COUNT = SHOPPER_PATHS.length + SEATED_SPECS.length;

function polyCum(pts: [number, number][]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return cum;
}
const PATH_CUM = SHOPPER_PATHS.map((p) => polyCum(p.pts));

function samplePoly(pts: [number, number][], cum: number[], dist: number): [number, number, number] {
  const total = cum[cum.length - 1];
  const d = Math.max(0, Math.min(total, dist));
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < d) i++;
  const seg = Math.max(1e-6, cum[i + 1] - cum[i]);
  const f = (d - cum[i]) / seg;
  const du = pts[i + 1][0] - pts[i][0], dw = pts[i + 1][1] - pts[i][1];
  return [pts[i][0] + du * f, pts[i][1] + dw * f, Math.atan2(du, dw)];
}

/** Deterministic poses of all 18 Galeria shoppers (12 walking to/from doors + 6 seated on benches) at time `t` (seconds). */
export function shoppersAt(t: number): ShopperPose[] {
  const out: ShopperPose[] = [];
  for (let i = 0; i < SHOPPER_PATHS.length; i++) {
    const p = SHOPPER_PATHS[i], cum = PATH_CUM[i], len = cum[cum.length - 1];
    const legT = len / p.speed;
    const cycle = p.dwellStart + legT + p.dwellEnd + legT;
    const tc = (((t + p.offset) % cycle) + cycle) % cycle;
    const y = p.y ?? PLAZA_Y;
    if (tc < p.dwellStart) {
      // Hidden inside the mall door at start
      const [u, w] = p.pts[0];
      out.push({ u, w, y, heading: 0, speed: 0, phase: 0, sit: false, visible: false });
    } else if (tc < p.dwellStart + legT) {
      // Walking outward from start to end
      const s = (tc - p.dwellStart) * p.speed;
      const [u, w, h] = samplePoly(p.pts, cum, s);
      out.push({ u, w, y, heading: h, speed: p.speed, phase: (t + p.offset) * p.speed * 4.5, sit: false, visible: true });
    } else if (tc < p.dwellStart + legT + p.dwellEnd) {
      // Paused at end (hidden if end is also a door, otherwise standing briefly before turning back)
      const [u, w] = p.pts[p.pts.length - 1];
      const hidden = p.dwellEnd >= 2.0;
      const prev = p.pts[p.pts.length - 2];
      out.push({ u, w, y, heading: Math.atan2(u - prev[0], w - prev[1]), speed: 0, phase: 0, sit: false, visible: !hidden });
    } else {
      // Walking back from end into the door
      const s = len - (tc - p.dwellStart - legT - p.dwellEnd) * p.speed;
      const [u, w, h] = samplePoly(p.pts, cum, s);
      out.push({ u, w, y, heading: h + Math.PI, speed: p.speed, phase: (t + p.offset) * p.speed * 4.5, sit: false, visible: true });
    }
  }
  for (const s of SEATED_SPECS) {
    const b = GALERIA_BENCHES[s.bench];
    // Bench runs along its local x-axis: (cos(rot), -sin(rot)) in (u, w), facing (sin(rot), cos(rot))
    const tx = Math.cos(b.rot), tw = -Math.sin(b.rot), fx = Math.sin(b.rot), fw = Math.cos(b.rot);
    out.push({
      u: b.u + tx * s.side + fx * 0.08,
      w: b.w + tw * s.side + fw * 0.08,
      y: b.y,
      heading: b.rot,
      speed: 0,
      phase: 0,
      sit: true,
      visible: true,
    });
  }
  return out;
}

/** True when (u, w) lies inside one of Galeria's solid building walls (excluding the open recessed entrance porches). */
export function inGaleriaWall(u: number, w: number, margin = 0.25): boolean {
  // Check if inside one of the open recessed entrance porches (allowed for shoppers stepping into/out of a door)
  if (u >= 3.8 && u <= 6.35 && w >= 46.5 && w <= 55.2) return false;       // main entrance porch (3 doors)
  if (u >= -16.8 && u <= -12.0 && w >= 9.65 && w <= 10.6) return false;    // hall shop porch
  if (u >= -52.6 && u <= -50.2 && w >= -0.4 && w <= 3.0) return false;     // pavilion car-park porch
  if (w >= 73.45 && w <= 74.3 && (Math.abs(u - 12.22) < 1.8 || Math.abs(u - 38.95) < 1.8 || Math.abs(u - 65.89) < 1.8)) return false;  // Toryska shop porches
  // Main block (east of plaza): u >= 4.2 - margin, w in [10.2 - margin, 74.0 + margin]
  if (u > 4.2 - margin && u < 88 && w > 10.2 - margin && w < 74.0 + margin) return true;
  // Hall & pavilion (north of plaza): u in [-50.4 - margin, 4.2 + margin], w in [-92, 10.2 + margin]
  if (u > -50.4 - margin && u < 4.2 + margin && w > -92 && w < 10.2 + margin) return true;
  return false;
}

/** True when (u, w) lies inside the plaza fountain basin (with margin). */
export function inFountain(u: number, w: number, margin = 0.35): boolean {
  return u > FOUNTAIN_BOX.u0 - margin && u < FOUNTAIN_BOX.u1 + margin && w > FOUNTAIN_BOX.w0 - margin && w < FOUNTAIN_BOX.w1 + margin;
}
