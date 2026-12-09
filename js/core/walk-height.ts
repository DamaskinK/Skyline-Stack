// How high the feet of a walker or a dog stand above the flat ground (S0006 33). The flat ground layers are a few millimetres thick, so a walker keeps a flat 5 cm
// almost everywhere; what stands higher and may lie on a route must be stepped on: the kerbs of the streets and parks (14-15 cm), steps, and the decks and seat blocks of a model
// (Kulturpark). `WalkHeight` holds the up-facing tops of those as data (read from the meshes by js/walk-height.ts) and answers `lift(x, z)`: the top of the highest surface under
// the point, 0 on plain ground. Pure and deterministic.

export const TOP_CELL = 0.1, TOP_SLOPE = 0.3, TOP_REACH = 5;           // tops are kept per 10 cm cell; between cells the height falls 30 cm per metre, over 5 cells (a step up, not a pop)
const MIN_TOP = 0.08, MAX_TOP = 1.3;                                    // lower than MIN_TOP are the ground layers themselves, higher than MAX_TOP are roofs and awnings a walker passes under
const KEY = (ix: number, iz: number): number => (ix + 32768) * 65536 + (iz + 32768);
export const COARSE = 2;

export class WalkHeight {
  private tops = new Map<number, number>();
  private near = new Set<number>();                                     // coarse (2 m) cells round the walking routes: only there tops are kept
  private has = new Set<number>();                                      // coarse cells with a kept top in or next to them
  /** Allow tops within `r` m of the point (call along every walking route before `addTop`). */
  allow(x: number, z: number, r = 1.5): void {
    for (let ix = Math.floor((x - r) / COARSE); ix <= Math.floor((x + r) / COARSE); ix++) for (let iz = Math.floor((z - r) / COARSE); iz <= Math.floor((z + r) / COARSE); iz++) this.near.add(KEY(ix, iz));
  }
  isAllowed(x: number, z: number): boolean { return this.near.has(KEY(Math.floor(x / COARSE), Math.floor(z / COARSE))); }
  /** The top of an up-facing surface at (x, z); kept where a route comes near and the surface stands above the ground layers but under the roofs. */
  addTop(x: number, z: number, h: number): void {
    if (h < MIN_TOP || h > MAX_TOP || !this.isAllowed(x, z)) return;
    const key = KEY(Math.floor(x / TOP_CELL), Math.floor(z / TOP_CELL)), o = this.tops.get(key);
    if (o === undefined || h > o) this.tops.set(key, h);
    const cx = Math.floor(x / COARSE), cz = Math.floor(z / COARSE);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.has.add(KEY(cx + i, cz + j));
  }
  get topCount(): number { return this.tops.size; }
  /** The top of the highest surface under (x, z), 0 on plain ground. */
  lift(x: number, z: number): number {
    if (!this.has.has(KEY(Math.floor(x / COARSE), Math.floor(z / COARSE)))) return 0;
    const cx = Math.floor(x / TOP_CELL), cz = Math.floor(z / TOP_CELL); let best = 0;
    for (let ix = cx - TOP_REACH; ix <= cx + TOP_REACH; ix++) for (let iz = cz - TOP_REACH; iz <= cz + TOP_REACH; iz++) {
      const h = this.tops.get(KEY(ix, iz)); if (h === undefined) continue;
      const v = h - TOP_SLOPE * Math.hypot((ix + 0.5) * TOP_CELL - x, (iz + 0.5) * TOP_CELL - z);
      if (v > best) best = v;
    }
    return best;
  }
}

/** Feet height of a walker at (x, z): the flat `base` (5 cm), or 2 cm over the surface when that is higher. */
export const footY = (wh: WalkHeight | null, x: number, z: number, base = 0.05): number => {
  if (!wh) return base;
  const l = wh.lift(x, z); return l > 0.03 ? Math.max(base, l + 0.02) : base;
};
