// Plain 2D geometry for the placement rules and the placement audit (no Three.js): polygons, polylines with a width, circles and
// oriented boxes in the ground plane. Frame: metres, flat [x, z, x, z, ...] lists. Deterministic, no allocation tricks.

export type Ring = number[];       // closed polygon, flat, first point not repeated
export type Line = number[];       // open polyline, flat
export type Box4 = [number, number, number, number];   // x0, z0, x1, z1

export function ringBox(p: number[]): Box4 {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < z0) z0 = p[i + 1]; if (p[i + 1] > z1) z1 = p[i + 1]; }
  return [x0, z0, x1, z1];
}
export const boxHit = (a: Box4, b: Box4, m = 0): boolean => a[0] <= b[2] + m && a[2] >= b[0] - m && a[1] <= b[3] + m && a[3] >= b[1] - m;

export function ringArea(p: Ring): number { let a = 0; for (let i = 0, n = p.length / 2; i < n; i++) { const j = (i + 1) % n; a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]; } return a / 2; }

export function pointInRing(p: Ring, x: number, z: number): boolean {
  let c = false;
  for (let i = 0, n = p.length / 2, j = n - 1; i < n; j = i++) {
    const xi = p[2 * i], zi = p[2 * i + 1], xj = p[2 * j], zj = p[2 * j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// A uniform grid of items filed by box (S0015 05): it only narrows down which items a caller tests, so a caller that keeps its exact test
// gets the same answer as a loop over every item. `add` files an item in every cell its box (grown by `pad`) touches; `at` lists the items
// of the cell of a point; `some` visits each item whose cell touches a box once, in the order they were added, until the test says yes.
export class BoxGrid<T> {
  private cells = new Map<number, number[]>();
  private items: T[] = [];
  private seen: number[] = [];
  private stamp = 0;
  constructor(readonly cell = 8) {}
  private key(i: number, j: number): number { return (i + 32768) * 65536 + (j + 32768); }
  get size(): number { return this.items.length; }
  add(item: T, b: Box4, pad = 0): void {
    const n = this.items.length; this.items.push(item); this.seen.push(0);
    const c = this.cell, i0 = Math.floor((b[0] - pad) / c), i1 = Math.floor((b[2] + pad) / c), j0 = Math.floor((b[1] - pad) / c), j1 = Math.floor((b[3] + pad) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = this.key(i, j); const a = this.cells.get(k); if (a) a.push(n); else this.cells.set(k, [n]); }
  }
  // indices into the items, in the order they were added
  at(x: number, z: number): readonly number[] | undefined { return this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))); }
  item(n: number): T { return this.items[n]; }
  some(x0: number, z0: number, x1: number, z1: number, test: (item: T) => boolean): boolean {
    const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(z0 / c), j1 = Math.floor(z1 / c);
    if (i0 === i1 && j0 === j1) { const a = this.cells.get(this.key(i0, j0)); if (a) for (let k = 0; k < a.length; k++) if (test(this.items[a[k]])) return true; return false; }
    const st = ++this.stamp;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = this.cells.get(this.key(i, j)); if (!a) continue;
      for (let k = 0; k < a.length; k++) { const n = a[k]; if (this.seen[n] === st) continue; this.seen[n] = st; if (test(this.items[n])) return true; }
    }
    return false;
  }
}

// Squared distance from a point to the segment (x0, z0)-(x1, z1) (no sqrt, no allocations).
export function pointSegSq(x: number, z: number, x0: number, z0: number, x1: number, z1: number): number {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - x0) * dx + (z - z0) * dz) / l2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const rx = x - x0 - dx * t, rz = z - z0 - dz * t;
  return rx * rx + rz * rz;
}
// distance from a point to the segment (x0, z0)-(x1, z1)
export function pointSeg(x: number, z: number, x0: number, z0: number, x1: number, z1: number): number {
  return Math.sqrt(pointSegSq(x, z, x0, z0, x1, z1));
}
export function pointLine(x: number, z: number, p: Line): number {
  let d2 = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3];
    if (d2 !== Infinity) {
      const minX = x0 < x1 ? x0 : x1, maxX = x0 > x1 ? x0 : x1;
      const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
      const dx2 = dx * dx;
      if (dx2 > d2 * (1 + 1e-12) + 1e-18) continue;
      const minZ = z0 < z1 ? z0 : z1, maxZ = z0 > z1 ? z0 : z1;
      const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
      if (dx2 + dz * dz > d2 * (1 + 1e-12) + 1e-18) continue;
    }
    const sd2 = pointSegSq(x, z, x0, z0, x1, z1);
    if (sd2 < d2) d2 = sd2;
  }
  return d2 === Infinity ? Infinity : Math.sqrt(d2);
}
// Exact boolean test for `pointLine(x, z, p) < limit` with optional polyline bbox reject and zero sqrt.
export function pointLineWithin(x: number, z: number, p: Line, limit: number, box?: Box4): boolean {
  if (limit <= 0) return false;
  if (box && (x < box[0] - limit - 1e-9 || x > box[2] + limit + 1e-9 || z < box[1] - limit - 1e-9 || z > box[3] + limit + 1e-9)) return false;
  const lim2 = limit * limit, rej2 = lim2 * (1 + 1e-12) + 1e-18;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3];
    const minX = x0 < x1 ? x0 : x1, maxX = x0 > x1 ? x0 : x1;
    const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
    const dx2 = dx * dx;
    if (dx2 > rej2) continue;
    const minZ = z0 < z1 ? z0 : z1, maxZ = z0 > z1 ? z0 : z1;
    const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
    if (dx2 + dz * dz > rej2) continue;
    if (pointSegSq(x, z, x0, z0, x1, z1) < lim2) return true;
  }
  return false;
}
const orient = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
export function segsCross(a0x: number, a0z: number, a1x: number, a1z: number, b0x: number, b0z: number, b1x: number, b1z: number): boolean {
  if ((a0x > a1x ? a0x : a1x) < (b0x < b1x ? b0x : b1x) || (b0x > b1x ? b0x : b1x) < (a0x < a1x ? a0x : a1x) ||
      (a0z > a1z ? a0z : a1z) < (b0z < b1z ? b0z : b1z) || (b0z > b1z ? b0z : b1z) < (a0z < a1z ? a0z : a1z)) return false;
  const d1 = orient(b0x, b0z, b1x, b1z, a0x, a0z), d2 = orient(b0x, b0z, b1x, b1z, a1x, a1z);
  if (!((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0))) return false;
  const d3 = orient(a0x, a0z, a1x, a1z, b0x, b0z), d4 = orient(a0x, a0z, a1x, a1z, b1x, b1z);
  return (d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0);
}
function segSegSq(a0x: number, a0z: number, a1x: number, a1z: number, b0x: number, b0z: number, b1x: number, b1z: number): number {
  if (segsCross(a0x, a0z, a1x, a1z, b0x, b0z, b1x, b1z)) return 0;
  let d = pointSegSq(a0x, a0z, b0x, b0z, b1x, b1z);
  let t = pointSegSq(a1x, a1z, b0x, b0z, b1x, b1z); if (t < d) d = t;
  t = pointSegSq(b0x, b0z, a0x, a0z, a1x, a1z); if (t < d) d = t;
  t = pointSegSq(b1x, b1z, a0x, a0z, a1x, a1z); if (t < d) d = t;
  return d;
}
export function segSeg(a0x: number, a0z: number, a1x: number, a1z: number, b0x: number, b0z: number, b1x: number, b1z: number): number {
  const d2 = segSegSq(a0x, a0z, a1x, a1z, b0x, b0z, b1x, b1z);
  return d2 === 0 ? 0 : Math.sqrt(d2);
}

// Helper: squared distance from the edges of ring `r` to segment (x0, z0)-(x1, z1), early-out against `maxD2` (without pointInRing checks).
function ringEdgesSegSq(r: Ring, x0: number, z0: number, x1: number, z1: number, initD2: number): number {
  let d2 = initD2;
  const sMinX = x0 < x1 ? x0 : x1, sMaxX = x0 > x1 ? x0 : x1, sMinZ = z0 < z1 ? z0 : z1, sMaxZ = z0 > z1 ? z0 : z1;
  const n = r.length;
  for (let i = 0; i < n; i += 2) {
    const j = i + 2 < n ? i + 2 : 0;
    const ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1];
    if (d2 !== Infinity) {
      const aMinX = ax < bx ? ax : bx, aMaxX = ax > bx ? ax : bx;
      const dx = aMaxX < sMinX ? sMinX - aMaxX : sMaxX < aMinX ? aMinX - sMaxX : 0;
      const dx2 = dx * dx;
      const rej2 = d2 * (1 + 1e-12) + 1e-18;
      if (dx2 > rej2) continue;
      const aMinZ = az < bz ? az : bz, aMaxZ = az > bz ? az : bz;
      const dz = aMaxZ < sMinZ ? sMinZ - aMaxZ : sMaxZ < aMinZ ? aMinZ - sMaxZ : 0;
      if (dx2 + dz * dz > rej2) continue;
    }
    const sd2 = segSegSq(ax, az, bx, bz, x0, z0, x1, z1);
    if (sd2 < d2) { d2 = sd2; if (d2 === 0) return 0; }
  }
  return d2;
}
// Smallest distance between a ring (its area counts, so 0 when it holds the point or the segment) and the segment.
export function ringSeg(r: Ring, x0: number, z0: number, x1: number, z1: number): number {
  if (pointInRing(r, x0, z0) || pointInRing(r, x1, z1)) return 0;
  const d2 = ringEdgesSegSq(r, x0, z0, x1, z1, Infinity);
  return d2 === 0 ? 0 : d2 === Infinity ? Infinity : Math.sqrt(d2);
}
// Exact boolean test for `ringSeg(r, x0, z0, x1, z1) < limit` with optional ring bbox reject and zero sqrt.
export function ringSegWithin(r: Ring, x0: number, z0: number, x1: number, z1: number, limit: number, box?: Box4): boolean {
  if (limit <= 0) return false;
  const sMinX = x0 < x1 ? x0 : x1, sMaxX = x0 > x1 ? x0 : x1, sMinZ = z0 < z1 ? z0 : z1, sMaxZ = z0 > z1 ? z0 : z1;
  if (box && (sMinX > box[2] + limit + 1e-9 || sMaxX < box[0] - limit - 1e-9 || sMinZ > box[3] + limit + 1e-9 || sMaxZ < box[1] - limit - 1e-9)) return false;
  if ((!box || (x0 >= box[0] && x0 <= box[2] && z0 >= box[1] && z0 <= box[3])) && pointInRing(r, x0, z0)) return true;
  if ((!box || (x1 >= box[0] && x1 <= box[2] && z1 >= box[1] && z1 <= box[3])) && pointInRing(r, x1, z1)) return true;
  const lim2 = limit * limit, rej2 = lim2 * (1 + 1e-12) + 1e-18;
  const n = r.length;
  for (let i = 0; i < n; i += 2) {
    const j = i + 2 < n ? i + 2 : 0;
    const ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1];
    const aMinX = ax < bx ? ax : bx, aMaxX = ax > bx ? ax : bx;
    const dx = aMaxX < sMinX ? sMinX - aMaxX : sMaxX < aMinX ? aMinX - sMaxX : 0;
    const dx2 = dx * dx;
    if (dx2 > rej2) continue;
    const aMinZ = az < bz ? az : bz, aMaxZ = az > bz ? az : bz;
    const dz = aMaxZ < sMinZ ? sMinZ - aMaxZ : sMaxZ < aMinZ ? aMinZ - sMaxZ : 0;
    if (dx2 + dz * dz > rej2) continue;
    if (segSegSq(ax, az, bx, bz, x0, z0, x1, z1) < lim2) return true;
  }
  return false;
}
// Smallest distance between a ring (area counts) and a polyline: how far an object stands from the centre line of a road, with the
// road's half width to be compared with it. `box` (optional) is the ring's bounding box, `reach` the largest distance of interest.
export function ringLine(r: Ring, p: Line, box: Box4 = ringBox(r), reach = Infinity): number {
  let d2 = Infinity, lastV = -2;
  const bx0 = box[0], bz0 = box[1], bx1 = box[2], bz1 = box[3];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3];
    const sx0 = x0 < x1 ? x0 : x1, sx1 = x0 > x1 ? x0 : x1, sz0 = z0 < z1 ? z0 : z1, sz1 = z0 > z1 ? z0 : z1;
    if (sx0 > bx1 + reach || sx1 < bx0 - reach || sz0 > bz1 + reach || sz1 < bz0 - reach) continue;
    if (d2 !== Infinity) {
      const dx = sx0 > bx1 ? sx0 - bx1 : sx1 < bx0 ? bx0 - sx1 : 0;
      const dx2 = dx * dx, rej2 = d2 * (1 + 1e-12) + 1e-18;
      if (dx2 > rej2) continue;
      const dz = sz0 > bz1 ? sz0 - bz1 : sz1 < bz0 ? bz0 - sz1 : 0;
      if (dx2 + dz * dz > rej2) continue;
    }
    if (lastV !== i && x0 >= bx0 && x0 <= bx1 && z0 >= bz0 && z0 <= bz1 && pointInRing(r, x0, z0)) return 0;
    if (x1 >= bx0 && x1 <= bx1 && z1 >= bz0 && z1 <= bz1 && pointInRing(r, x1, z1)) return 0;
    lastV = i + 2;
    d2 = ringEdgesSegSq(r, x0, z0, x1, z1, d2);
    if (d2 === 0) return 0;
  }
  return d2 === Infinity ? Infinity : Math.sqrt(d2);
}
// Exact boolean test for `ringLine(r, p, box, limit) < limit` with optional ring and polyline bboxes, zero sqrt.
export function ringLineWithin(r: Ring, p: Line, limit: number, box: Box4 = ringBox(r), pBox?: Box4): boolean {
  if (limit <= 0) return false;
  if (pBox && !boxHit(box, pBox, limit + 1e-9)) return false;
  const lim2 = limit * limit, rej2 = lim2 * (1 + 1e-12) + 1e-18;
  const bx0 = box[0], bz0 = box[1], bx1 = box[2], bz1 = box[3], rn = r.length;
  let lastV = -2;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3];
    const sx0 = x0 < x1 ? x0 : x1, sx1 = x0 > x1 ? x0 : x1, sz0 = z0 < z1 ? z0 : z1, sz1 = z0 > z1 ? z0 : z1;
    if (sx0 > bx1 + limit + 1e-9 || sx1 < bx0 - limit - 1e-9 || sz0 > bz1 + limit + 1e-9 || sz1 < bz0 - limit - 1e-9) continue;
    const dx = sx0 > bx1 ? sx0 - bx1 : sx1 < bx0 ? bx0 - sx1 : 0;
    const dx2 = dx * dx;
    if (dx2 > rej2) continue;
    const dz = sz0 > bz1 ? sz0 - bz1 : sz1 < bz0 ? bz0 - sz1 : 0;
    if (dx2 + dz * dz > rej2) continue;
    if (lastV !== i && x0 >= bx0 && x0 <= bx1 && z0 >= bz0 && z0 <= bz1 && pointInRing(r, x0, z0)) return true;
    if (x1 >= bx0 && x1 <= bx1 && z1 >= bz0 && z1 <= bz1 && pointInRing(r, x1, z1)) return true;
    lastV = i + 2;
    for (let k = 0; k < rn; k += 2) {
      const m = k + 2 < rn ? k + 2 : 0;
      const ax = r[k], az = r[k + 1], bx = r[m], bz = r[m + 1];
      const aMinX = ax < bx ? ax : bx, aMaxX = ax > bx ? ax : bx;
      const ex = aMaxX < sx0 ? sx0 - aMaxX : sx1 < aMinX ? aMinX - sx1 : 0;
      const ex2 = ex * ex;
      if (ex2 > rej2) continue;
      const aMinZ = az < bz ? az : bz, aMaxZ = az > bz ? az : bz;
      const ez = aMaxZ < sz0 ? sz0 - aMaxZ : sz1 < aMinZ ? aMinZ - sz1 : 0;
      if (ex2 + ez * ez > rej2) continue;
      if (segSegSq(ax, az, bx, bz, x0, z0, x1, z1) < lim2) return true;
    }
  }
  return false;
}
// Smallest distance between two rings (areas count: 0 when they overlap or one holds the other).
export function ringRing(a: Ring, b: Ring): number {
  if (pointInRing(b, a[0], a[1]) || pointInRing(a, b[0], b[1])) return 0;
  let bMinX = Infinity, bMinZ = Infinity, bMaxX = -Infinity, bMaxZ = -Infinity;
  for (let i = 0; i < b.length; i += 2) { const x = b[i], z = b[i + 1]; if (x < bMinX) bMinX = x; if (x > bMaxX) bMaxX = x; if (z < bMinZ) bMinZ = z; if (z > bMaxZ) bMaxZ = z; }
  let d2 = Infinity;
  const an = a.length;
  for (let i = 2; i < an; i += 2) {
    const x = a[i], z = a[i + 1];
    if (x >= bMinX && x <= bMaxX && z >= bMinZ && z <= bMaxZ && pointInRing(b, x, z)) return 0;
  }
  for (let i = 0; i < an; i += 2) {
    const j = i + 2 < an ? i + 2 : 0;
    d2 = ringEdgesSegSq(b, a[i], a[i + 1], a[j], a[j + 1], d2);
    if (d2 === 0) return 0;
  }
  return d2 === Infinity ? Infinity : Math.sqrt(d2);
}
// `ringRing(a, b) < limit`, the same answer for every input (S0015 05): the same inside tests, then each edge pair until one is nearer than
// `limit` (sqrt is monotonic, so some pair is nearer exactly when the smallest distance is). Pairs whose boxes lie further than `limit` apart are skipped.
export function ringRingBelow(a: Ring, b: Ring, limit: number): boolean {
  if (pointInRing(b, a[0], a[1]) || pointInRing(a, b[0], b[1])) return 0 < limit;
  let bMinX = Infinity, bMinZ = Infinity, bMaxX = -Infinity, bMaxZ = -Infinity;
  for (let i = 0; i < b.length; i += 2) { const x = b[i], z = b[i + 1]; if (x < bMinX) bMinX = x; if (x > bMaxX) bMaxX = x; if (z < bMinZ) bMinZ = z; if (z > bMaxZ) bMaxZ = z; }
  const an = a.length, bn = b.length;
  for (let i = 2; i < an; i += 2) { const x = a[i], z = a[i + 1]; if (x >= bMinX && x <= bMaxX && z >= bMinZ && z <= bMaxZ && pointInRing(b, x, z)) return 0 < limit; }
  if (!(limit > 0)) return false;
  const rej2 = limit * limit * (1 + 1e-9) + 1e-12;
  for (let i = 0; i < an; i += 2) {
    const j = i + 2 < an ? i + 2 : 0, x0 = a[i], z0 = a[i + 1], x1 = a[j], z1 = a[j + 1];
    const sMinX = x0 < x1 ? x0 : x1, sMaxX = x0 > x1 ? x0 : x1, sMinZ = z0 < z1 ? z0 : z1, sMaxZ = z0 > z1 ? z0 : z1;
    for (let k = 0; k < bn; k += 2) {
      const m = k + 2 < bn ? k + 2 : 0, ax = b[k], az = b[k + 1], bx = b[m], bz = b[m + 1];
      const ex = (ax > bx ? ax : bx) < sMinX ? sMinX - (ax > bx ? ax : bx) : sMaxX < (ax < bx ? ax : bx) ? (ax < bx ? ax : bx) - sMaxX : 0;
      const ez = (az > bz ? az : bz) < sMinZ ? sMinZ - (az > bz ? az : bz) : sMaxZ < (az < bz ? az : bz) ? (az < bz ? az : bz) - sMaxZ : 0;
      if (ex * ex + ez * ez > rej2) continue;
      const d2 = segSegSq(ax, az, bx, bz, x0, z0, x1, z1);
      if ((d2 === 0 ? 0 : Math.sqrt(d2)) < limit) return true;
    }
  }
  return false;
}
// Exact boolean test for `ringRing(a, b) === 0` with precomputed bboxes.
export function ringsOverlap(a: Ring, b: Ring, aBox?: Box4, bBox?: Box4): boolean {
  if (aBox && bBox && !boxHit(aBox, bBox, 1e-9)) return false;
  if (pointInRing(b, a[0], a[1]) || pointInRing(a, b[0], b[1])) return true;
  const an = a.length, bn = b.length;
  for (let i = 0; i < an; i += 2) {
    const j = i + 2 < an ? i + 2 : 0;
    const x0 = a[i], z0 = a[i + 1], x1 = a[j], z1 = a[j + 1];
    const sMinX = x0 < x1 ? x0 : x1, sMaxX = x0 > x1 ? x0 : x1, sMinZ = z0 < z1 ? z0 : z1, sMaxZ = z0 > z1 ? z0 : z1;
    if (bBox && (sMinX > bBox[2] + 1e-9 || sMaxX < bBox[0] - 1e-9 || sMinZ > bBox[3] + 1e-9 || sMaxZ < bBox[1] - 1e-9)) continue;
    for (let k = 0; k < bn; k += 2) {
      const m = k + 2 < bn ? k + 2 : 0;
      if (segSegSq(b[k], b[k + 1], b[m], b[m + 1], x0, z0, x1, z1) === 0) return true;
    }
  }
  return false;
}
// Exact boolean test for `ringRing(a, b) < limit` with precomputed bboxes and zero sqrt.
export function ringRingWithin(a: Ring, b: Ring, limit: number, aBox?: Box4, bBox?: Box4): boolean {
  if (limit <= 0) return false;
  if (aBox && bBox && !boxHit(aBox, bBox, limit + 1e-9)) return false;
  if (pointInRing(b, a[0], a[1]) || pointInRing(a, b[0], b[1])) return true;
  const lim2 = limit * limit, rej2 = lim2 * (1 + 1e-12) + 1e-18;
  const an = a.length, bn = b.length;
  let lastV = -2;
  for (let i = 0; i < an; i += 2) {
    const j = i + 2 < an ? i + 2 : 0;
    const x0 = a[i], z0 = a[i + 1], x1 = a[j], z1 = a[j + 1];
    const sMinX = x0 < x1 ? x0 : x1, sMaxX = x0 > x1 ? x0 : x1, sMinZ = z0 < z1 ? z0 : z1, sMaxZ = z0 > z1 ? z0 : z1;
    if (bBox) {
      const dx = sMinX > bBox[2] ? sMinX - bBox[2] : sMaxX < bBox[0] ? bBox[0] - sMaxX : 0;
      const dx2 = dx * dx;
      if (dx2 > rej2) continue;
      const dz = sMinZ > bBox[3] ? sMinZ - bBox[3] : sMaxZ < bBox[1] ? bBox[1] - sMaxZ : 0;
      if (dx2 + dz * dz > rej2) continue;
      if (lastV !== i && x0 >= bBox[0] && x0 <= bBox[2] && z0 >= bBox[1] && z0 <= bBox[3] && pointInRing(b, x0, z0)) return true;
      if (x1 >= bBox[0] && x1 <= bBox[2] && z1 >= bBox[1] && z1 <= bBox[3] && pointInRing(b, x1, z1)) return true;
      lastV = j;
    } else {
      if (lastV !== i && pointInRing(b, x0, z0)) return true;
      if (pointInRing(b, x1, z1)) return true;
      lastV = j;
    }
    for (let k = 0; k < bn; k += 2) {
      const m = k + 2 < bn ? k + 2 : 0;
      const bx0 = b[k], bz0 = b[k + 1], bx1 = b[m], bz1 = b[m + 1];
      const bMinX = bx0 < bx1 ? bx0 : bx1, bMaxX = bx0 > bx1 ? bx0 : bx1;
      const ex = bMaxX < sMinX ? sMinX - bMaxX : sMaxX < bMinX ? bMinX - sMaxX : 0;
      const ex2 = ex * ex;
      if (ex2 > rej2) continue;
      const bMinZ = bz0 < bz1 ? bz0 : bz1, bMaxZ = bz0 > bz1 ? bz0 : bz1;
      const ez = bMaxZ < sMinZ ? sMinZ - bMaxZ : sMaxZ < bMinZ ? bMinZ - sMaxZ : 0;
      if (ex2 + ez * ez > rej2) continue;
      if (segSegSq(bx0, bz0, bx1, bz1, x0, z0, x1, z1) < lim2) return true;
    }
  }
  return false;
}
// Area shared by two rings, by sampling a grid inside the overlap of their boxes (step metres): good to a fraction of a square metre.
export function overlapArea(a: Ring, b: Ring, step = 0.5): number {
  const A = ringBox(a), B = ringBox(b), x0 = Math.max(A[0], B[0]), x1 = Math.min(A[2], B[2]), z0 = Math.max(A[1], B[1]), z1 = Math.min(A[3], B[3]);
  if (x0 >= x1 || z0 >= z1) return 0;
  let n = 0;
  for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) if (pointInRing(a, x, z) && pointInRing(b, x, z)) n++;
  return n * step * step;
}

export function circleRing(x: number, z: number, r: number, n = 10): Ring {
  const out: number[] = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; out.push(x + Math.cos(a) * r, z + Math.sin(a) * r); }
  return out;
}
// Box centred on (x, z) with half sizes hx (local x) and hz (local z), turned by `rot` the way THREE's rotation.y turns an object
// (local +z goes to world (sin rot, cos rot), local +x to (cos rot, -sin rot)).
export function boxRing(x: number, z: number, hx: number, hz: number, rot: number): Ring {
  const c = Math.cos(rot), s = Math.sin(rot), out: number[] = [];
  for (const [u, v] of [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]) out.push(x + u * c + v * s, z - u * s + v * c);
  return out;
}
// Pieces of a polyline that keep `gap` metres away from every ring (cut at the crossing, found by sampling the segments every
// `step` metres and refining by bisection). Pieces shorter than `minLen` are dropped.
export function lineOutside(p: Line, rings: { r: Ring; box: Box4 }[], gap = 0, minLen = 2, step = 0.5): Line[] {
  const gap2 = gap * gap, useGrid = rings.length > 16;
  const cell = 16, grid = useGrid ? new Map<number, { r: Ring; box: Box4 }[]>() : null;
  if (grid) {
    let pMinX = Infinity, pMinZ = Infinity, pMaxX = -Infinity, pMaxZ = -Infinity;
    for (let i = 0; i < p.length; i += 2) { const x = p[i], z = p[i + 1]; if (x < pMinX) pMinX = x; if (x > pMaxX) pMaxX = x; if (z < pMinZ) pMinZ = z; if (z > pMaxZ) pMaxZ = z; }
    for (const o of rings) {
      const b = o.box;
      if (b[2] + gap < pMinX || b[0] - gap > pMaxX || b[3] + gap < pMinZ || b[1] - gap > pMaxZ) continue;
      const i0 = Math.floor((b[0] - gap) / cell), i1 = Math.floor((b[2] + gap) / cell);
      const j0 = Math.floor((b[1] - gap) / cell), j1 = Math.floor((b[3] + gap) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = (i + 32768) * 65536 + (j + 32768);
        let a = grid.get(k); if (!a) { a = []; grid.set(k, a); }
        a.push(o);
      }
    }
  }
  const bad = (x: number, z: number): boolean => {
    const list = grid ? grid.get((Math.floor(x / cell) + 32768) * 65536 + (Math.floor(z / cell) + 32768)) : rings;
    if (!list) return false;
    for (let oi = 0; oi < list.length; oi++) {
      const o = list[oi], b = o.box;
      if (x < b[0] - gap || x > b[2] + gap || z < b[1] - gap || z > b[3] + gap) continue;
      const r = o.r;
      if (pointInRing(r, x, z)) return true;
      if (gap > 0) for (let i = 0, rn = r.length; i < rn; i += 2) {
        const j = i + 2 < rn ? i + 2 : 0;
        if (pointSegSq(x, z, r[i], r[i + 1], r[j], r[j + 1]) < gap2) return true;
      }
    }
    return false;
  };
  const out: Line[] = []; let cur: Line | null = null;
  const flush = (): void => { if (cur && lineLength(cur) >= minLen) out.push(cur); cur = null; };
  const n = p.length / 2;
  if (n < 2) return out;
  let prevBad = bad(p[0], p[1]);
  if (!prevBad) cur = [p[0], p[1]];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, l = Math.hypot(dx, dz), k = Math.max(1, Math.ceil(l / step));
    let px = x0, pz = z0;
    for (let s = 1; s <= k; s++) {
      const x = x0 + dx * s / k, z = z0 + dz * s / k, b = bad(x, z);
      if (b !== prevBad) {
        let lo = 0, hi = 1;                                   // bisect the crossing between the two samples
        for (let it = 0; it < 8; it++) { const m = (lo + hi) / 2; if (bad(px + (x - px) * m, pz + (z - pz) * m) === prevBad) lo = m; else hi = m; }
        const cx = px + (x - px) * lo, cz = pz + (z - pz) * lo;
        if (b) { if (cur) cur.push(cx, cz); flush(); } else cur = [cx, cz];
      }
      prevBad = b; px = x; pz = z;
    }
    if (!prevBad && cur) cur.push(p[i + 2], p[i + 3]);
  }
  flush();
  return out;
}
export function lineLength(p: Line): number { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; }
// Polyline moved sideways by off metres (left of the travel direction for off > 0), like the bike lanes and track edges use it.
/** A polyline moved sideways by `off` metres (left of the travel direction for off > 0): mitred at the bends (the offset edges meet in one point, so the
 *  distance to the source stays `off` along the whole line, limit 2x), and cleaned of the folds a tight inner bend would make. Same vertex count unless a fold is dropped. */
export function offsetLine(p: Line, off: number): Line {
  const n = p.length / 2; if (n < 2) return p.slice();
  const out = offsetMitre(p, off);
  // an inner bend tighter than the offset turns an edge round (it runs against its source segment): drop the vertex that starts it
  const keep: number[] = [out[0], out[1]];
  for (let i = 1; i < n; i++) {
    const ox = out[2 * i] - out[2 * i - 2], oz = out[2 * i + 1] - out[2 * i - 1], sx = p[2 * i] - p[2 * i - 2], sz = p[2 * i + 1] - p[2 * i - 1];
    if (i < n - 1 && ox * sx + oz * sz < 0) continue;
    keep.push(out[2 * i], out[2 * i + 1]);
  }
  return dropReversed(thinPoints(cutLoops(thinPoints(keep))), p);
}
/** The mitred offset of a polyline with exactly one vertex per source vertex (no fold is dropped): a ribbon drawn from the left and right offset of a line pairs vertex i with vertex i (S0006 38). */
export function offsetMitre(p: Line, off: number): Line {
  const n = p.length / 2; if (n < 2) return p.slice();
  const nx: number[] = [], nz: number[] = [];                   // left unit normal of every segment (a zero-length segment takes the previous one)
  for (let i = 0; i + 1 < n; i++) {
    const dx = p[2 * i + 2] - p[2 * i], dz = p[2 * i + 3] - p[2 * i + 1], l = Math.hypot(dx, dz);
    if (l > 1e-6) { nx.push(-dz / l); nz.push(dx / l); } else { nx.push(nx.length ? nx[nx.length - 1] : 0); nz.push(nz.length ? nz[nz.length - 1] : 1); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 2, i), ax = nx[a], az = nz[a], bx = nx[b], bz = nz[b];
    let mx = ax + bx, mz = az + bz; const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) { mx = ax; mz = az; } else { mx /= ml; mz /= ml; }
    const k = off / Math.max(0.5, mx * ax + mz * az);
    out.push(p[2 * i] + mx * k, p[2 * i + 1] + mz * k);
  }
  return out;
}

/** Vertices closer than 0.3 m to the one before (the mitre of a corner squeezed into a short segment) are merged: they only make spikes. The first and last stay. */
function thinPoints(p: Line): Line {
  const out: number[] = [p[0], p[1]], n = p.length / 2;
  for (let i = 1; i < n; i++) {
    if (i < n - 1 && Math.hypot(p[2 * i] - out[out.length - 2], p[2 * i + 1] - out[out.length - 1]) < 0.3) continue;
    out.push(p[2 * i], p[2 * i + 1]);
  }
  return out;
}

/** A segment of an offset line that runs against the nearest segment of its source (a spike at a tight inner corner) loses the vertex it starts at. */
function dropReversed(q: Line, src: Line): Line {
  const n = src.length / 2; if (q.length < 6 || n < 2) return q;
  const out = q.slice();
  for (let i = 1; i + 2 < out.length / 2; i++) {
    const mx = (out[2 * i] + out[2 * i + 2]) / 2, mz = (out[2 * i + 1] + out[2 * i + 3]) / 2, dx = out[2 * i + 2] - out[2 * i], dz = out[2 * i + 3] - out[2 * i + 1];
    let best = Infinity, sx = 0, sz = 0;
    for (let k = 0; k + 1 < n; k++) { const d = pointSeg(mx, mz, src[2 * k], src[2 * k + 1], src[2 * k + 2], src[2 * k + 3]); if (d < best) { best = d; sx = src[2 * k + 2] - src[2 * k]; sz = src[2 * k + 3] - src[2 * k + 1]; } }
    if (dx * sx + dz * sz < 0) { out.splice(2 * i, 2); i--; }
  }
  // a spike: the line turns back by more than 150 degrees and one of the two segments is under 1.2 m
  for (let i = 1; i + 1 < out.length / 2; i++) {
    const ax = out[2 * i] - out[2 * i - 2], az = out[2 * i + 1] - out[2 * i - 1], bx = out[2 * i + 2] - out[2 * i], bz = out[2 * i + 3] - out[2 * i + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6 || Math.min(la, lb) > 1.2) continue;
    if ((ax * bx + az * bz) / (la * lb) < -0.87) { out.splice(2 * i, 2); i--; }
  }
  return out;
}

/** An offset line of a bend tighter than the offset (a hairpin, the end of a street that turns back) loops: it crosses itself. The loop is cut at the crossing (S0006 03),
 *  so the kerb, bike lane and ribbon along it never zig-zag back over themselves. Lines of more than 400 points are left alone. */
export function cutLoops(p: Line): Line {
  const n = p.length / 2; if (n < 4 || n > 400) return p;
  let out = p, again = true, guard = 0;
  while (again && guard++ < 8) {
    again = false;
    const m = out.length / 2;
    for (let i = 0; i + 1 < m && !again; i++) for (let j = i + 2; j + 1 < m; j++) {
      const ax = out[2 * i], az = out[2 * i + 1], bx = out[2 * i + 2], bz = out[2 * i + 3], cx = out[2 * j], cz = out[2 * j + 1], dx = out[2 * j + 2], dz = out[2 * j + 3];
      if (!segsCross(ax, az, bx, bz, cx, cz, dx, dz)) continue;
      const r = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx), t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / r;
      out = [...out.slice(0, 2 * i + 2), ax + (bx - ax) * t, az + (bz - az) * t, ...out.slice(2 * j + 2)];
      again = true; break;
    }
  }
  return out;
}

/** Round the corners of a polyline: at every vertex a quadratic Bezier; its middle lies half the tangent length times sin(turn/2) off the vertex, at most about `maxDev` metres. */
export function smoothLine(p: Line, maxDev: number): Line {
  const n = p.length / 2; if (n < 3) return p.slice();
  const out = [p[0], p[1]];
  for (let i = 1; i < n - 1; i++) {
    const vx = p[2 * i], vz = p[2 * i + 1], ax = vx - p[2 * i - 2], az = vz - p[2 * i - 1], bx = p[2 * i + 2] - vx, bz = p[2 * i + 3] - vz;
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) { out.push(vx, vz); continue; }
    const phi = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));      // turning angle
    if (phi < 0.04) { out.push(vx, vz); continue; }
    const t = Math.min(2 * maxDev / Math.max(0.2, Math.sin(phi / 2)), 0.45 * la, 0.45 * lb);
    const x0 = vx - ax / la * t, z0 = vz - az / la * t, x1 = vx + bx / lb * t, z1 = vz + bz / lb * t, N = Math.max(3, Math.ceil(phi / 0.14));
    for (let k = 0; k <= N; k++) { const u = k / N, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u; out.push(w0 * x0 + w1 * vx + w2 * x1, w0 * z0 + w1 * vz + w2 * z1); }
  }
  out.push(p[2 * n - 2], p[2 * n - 1]);
  return out;
}
/** Rounding of a carriageway: the deviation the street lines use, so the drawn kerbs and lanes are one curve. */
export const carriageDev = (w: number): number => Math.min(2.4, Math.max(1.2, w * 0.28));
const roadLines = new WeakMap<Line, Line>();
/** The street line of a road for everything that is drawn or placed along it (road surface, kerbs, bike lane, sidewalk, centre line): corners rounded once, memoised per road. */
export function roadLine(p: Line, w: number, carriage = true): Line {
  let q = roadLines.get(p);
  if (!q) { q = smoothLine(p, carriage ? carriageDev(w) : Math.min(1.2, Math.max(0.5, w * 0.28))); roadLines.set(p, q); }
  return q;
}

/** A ring as short integers: the first point in units of 1/q m, then the steps from point to point (S0029: the patches of a plot extract and of a city tile). */
export function packRing(p: Ring, q: number): number[] {
  const o: number[] = []; let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { const a = Math.round(p[i] * q), b = Math.round(p[i + 1] * q); if (i && a === x && b === z) continue; o.push(a - x, b - z); x = a; z = b; } return o;
}
export function unpackRing(o: number[], q: number, x0 = 0, z0 = 0): Ring { const p: Ring = []; let x = 0, z = 0; for (let i = 0; i + 1 < o.length; i += 2) { x += o[i]; z += o[i + 1]; p.push(x0 + x / q, z0 + z / q); } return p; }
