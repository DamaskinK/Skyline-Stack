// The living ground of a near ring (S0006 04), as plain data (no Three.js): a raster "lawn field" of the parks, and from it the seeded plan of the
// lawn relief, tall-grass clumps, wildflowers, shrubs along walls and fences, flower beds by entrances, worn earth where footpaths meet a lawn and leaf
// litter under trees. Deterministic: the same plan and the same preset give the same ground, no Math.random.
//
// The field marks every cell that is lawn and measures, in metres, how far it lies from anything that is not free lawn: the edge of the park, a part
// that two parks cover twice, a pitch, carriageways, bike lanes, tram beds, sidewalks, footways, houses, water, landmark footprints (the hulls of the hand-built
// models, so nothing grows inside Kulturpark or any landmark), car parks, finished towers, the plaza, the construction site outline and every object the
// placement plan put down. Clumps, flowers, shrubs and beds are only planted where that distance leaves room; the relief fades to nothing near all of it,
// so objects, kerbs and paths keep standing on the flat layer they were placed on.
import type { GroundCfg } from '../config.js';
import { PAVED } from '../config.js';
import { boxRing, pointInRing, ringArea, ringBox, type Ring } from './geometry2d.js';
import { padBox, slabBox, hash, type Plan } from './placement.js';
import { fitSiteOutline } from './site-outline.js';

type Rec = number[];
const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lat = (ix: number, iz: number, s: number): number => hash(ix * 1.713 + s * 17.3, iz * 2.371 - s * 5.1);
/** Smooth value noise in 0..1 (one lattice cell = one unit of the argument). */
export function vnoise(x: number, z: number, s = 0): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = lat(ix, iz, s), b = lat(ix + 1, iz, s), c = lat(ix, iz + 1, s), d = lat(ix + 1, iz + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Mowing 0 (wild) to 1 (kept short, striped) by the kind of park. */
export const MOW: Record<string, number> = { park: 0.75, wood: 0, dogpark: 0.3, pitch: 1 };

// squared-distance transform (Felzenszwalb): cells to the nearest seed.
// Pass 1 scans rows linearly (no parabola hull needed for a 0/1 seed). Pass 2 runs inlined Felzenszwalb per column.
function edt(seed: Uint8Array, nx: number, nz: number, buf?: Float32Array, par?: { d: Float32Array; v: Int32Array; z: Float32Array }): Float32Array {
  const N = nx * nz, INF = 1e9, SQRT_INF = 1e6;
  const f = buf && buf.length >= N ? buf : new Float32Array(N);
  const n = Math.max(nx, nz);
  const d = par && par.d.length >= n ? par.d : new Float32Array(n);
  const v = par && par.v.length >= n ? par.v : new Int32Array(n);
  const z = par && par.z.length >= n + 1 ? par.z : new Float32Array(n + 1);
  // Row pass: exact 1D squared distance in each row via forward/backward linear scan (cache-sequential, branch-light).
  for (let y = 0; y < nz; y++) {
    const row = y * nx;
    let dist = INF;
    for (let x = 0; x < nx; x++) {
      if (seed[row + x]) dist = 0;
      else if (dist < INF) dist++;
      f[row + x] = dist < INF ? dist * dist : INF;
    }
    dist = INF;
    for (let x = nx - 1; x >= 0; x--) {
      if (seed[row + x]) dist = 0;
      else if (dist < INF) dist++;
      if (dist < INF) {
        const d2 = dist * dist;
        if (d2 < f[row + x]) f[row + x] = d2;
      }
    }
  }
  // Column pass: inlined 1D parabola lower envelope (skips INF cells so Float32Array stays exact up to 4096^2).
  const out = new Float32Array(N);
  for (let x = 0; x < nx; x++) {
    let k = -1;
    for (let q = 0; q < nz; q++) {
      const fq = f[q * nx + x];
      if (fq >= INF) continue;
      const q2 = fq + q * q;
      if (k < 0) { k = 0; v[0] = q; z[0] = -INF; z[1] = INF; continue; }
      let s: number;
      for (;;) {
        const p = v[k];
        s = (q2 - (f[p * nx + x] + p * p)) / (2 * (q - p));
        if (s <= z[k] && k > 0) k--;
        else break;
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    if (k < 0) {
      for (let q = 0; q < nz; q++) out[q * nx + x] = SQRT_INF;
      continue;
    }
    let j = 0;
    for (let q = 0; q < nz; q++) {
      while (z[j + 1] < q) j++;
      const p = v[j], dq = q - p;
      d[q] = dq * dq + f[p * nx + x];
    }
    for (let q = 0; q < nz; q++) out[q * nx + x] = Math.sqrt(d[q]);
  }
  return out;
}

export class Lawn {
  ox = 0; oz = 0; nx = 0; nz = 0;
  cover!: Uint8Array;           // parks over the cell (0, 1, 2 = overlap)
  solid!: Uint8Array;           // the cell holds something that is not lawn (a pitch, a road, a house, an object ...)
  kind!: Uint8Array;            // mowing of the cell, 0..255
  dA!: Float32Array;            // cells to the nearest thing that is not free lawn (footways count)
  dB!: Float32Array;            // the same, but a footway is not an obstacle (worn earth lies against it)
  dR!: Float32Array;            // like dA, and a cell two parks cover is an obstacle too (relief)
  constructor(public cell: number, public cfg: GroundCfg) {}
  get empty(): boolean { return this.nx === 0; }
  private at(arr: Float32Array, x: number, z: number): number {
    if (this.empty) return 0;
    const gx = (x - this.ox) / this.cell - 0.5, gz = (z - this.oz) / this.cell - 0.5, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const g = (i: number, j: number): number => (i < 0 || j < 0 || i >= this.nx || j >= this.nz) ? 0 : arr[j * this.nx + i];
    const m = g(ix, iz) * (1 - fx) * (1 - fz) + g(ix + 1, iz) * fx * (1 - fz) + g(ix, iz + 1) * (1 - fx) * fz + g(ix + 1, iz + 1) * fx * fz;
    return Math.max(0, (m - 0.5) * this.cell);       // metres from the edge of the nearest obstacle
  }
  /** Metres of free lawn around the point (0 = not on free lawn). */
  clear(x: number, z: number): number { return this.at(this.dA, x, z); }
  clearB(x: number, z: number): number { return this.at(this.dB, x, z); }
  clearR(x: number, z: number): number { return this.at(this.dR, x, z); }
  cellOf(x: number, z: number): number { const i = Math.floor((x - this.ox) / this.cell), j = Math.floor((z - this.oz) / this.cell); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i; }
  /** True when the point is lawn and nothing stands on its cell. */
  isLawn(x: number, z: number): boolean { const c = this.cellOf(x, z); return c >= 0 && this.cover[c] > 0 && !this.solid[c]; }
  /** Mowing 0..1 at a point (0 off the lawn). */
  mow(x: number, z: number): number { const c = this.cellOf(x, z); return c < 0 || !this.cover[c] ? 0 : this.kind[c] / 255; }
  /** Height of the lawn above its flat layer, metres: gentle mounds from noise, zero near everything the lawn shares with other things. */
  height(x: number, z: number): number {
    const c = this.cfg; if (this.empty || c.relief <= 0) return 0;
    const m = smooth(c.reliefStart, c.reliefFull, this.clearR(x, z)); if (m <= 0) return 0;
    const n = vnoise(x / 19, z / 19, 3) * 0.62 + vnoise(x / 7.5, z / 7.5, 4) * 0.38;
    return c.relief * m * smooth(0.42, 0.78, n);
  }
  /** Unit normal of the lawn at a point (central differences of the height). */
  normal(x: number, z: number, out: [number, number, number] = [0, 1, 0]): [number, number, number] {
    const e = 0.6, gx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), gz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
    out[0] = -gx / l; out[1] = 1 / l; out[2] = -gz / l; return out;
  }
}

export interface GroundPlan {
  lawn: Lawn;
  clumps: Rec[];       // [x, z, scale, rotation, tint 0..1]
  flowers: Rec[];      // [x, z, scale, rotation, colour index]
  shrubs: Rec[];       // [x, z, scale, rotation, variant 0..2]
  beds: Rec[];         // [x, z, rotation, length, width]  (same shape as plan.beds)
  leaves: Rec[];       // [x, z, radius, rotation, tint 0..1]
  dirt: Rec[];         // [x, z, radius, rotation, 0..1]
  area: number;        // m2 of lawn
  parks: { p: Ring; mow: number; pitch: boolean }[];
}

const KEEP_OUT_PLACED = /^(dash|kerb|manhole|drain)$/;

/** Everything that may not carry grass, as the lawn field sees it. */
export function planGround(plan: Plan, cfg: GroundCfg): GroundPlan {
  const lawn = new Lawn(cfg.cell, cfg), osm = plan.osm, site = plan.site, c = cfg.cell;
  const parks = osm.parks.filter((g) => Math.abs(ringArea(g.p)) > 4).map((g) => ({ p: g.p, mow: MOW[g.k ?? 'park'] ?? 0.6, pitch: g.k === 'pitch', box: ringBox(g.p), dog: g.k === 'dogpark' }));
  const out: GroundPlan = { lawn, clumps: [], flowers: [], shrubs: [], beds: [], leaves: [], dirt: [], area: 0, parks: parks.map(({ p, mow, pitch }) => ({ p, mow, pitch })) };
  if (!parks.length) return out;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const g of parks) { x0 = Math.min(x0, g.box[0]); z0 = Math.min(z0, g.box[1]); x1 = Math.max(x1, g.box[2]); z1 = Math.max(z1, g.box[3]); }
  x0 = Math.max(x0, -osm.half); z0 = Math.max(z0, -osm.half); x1 = Math.min(x1, osm.half); z1 = Math.min(z1, osm.half);
  if (x1 <= x0 || z1 <= z0) return out;
  const nx = Math.ceil((x1 - x0) / c) + 2, nz = Math.ceil((z1 - z0) / c) + 2;
  lawn.ox = x0 - c; lawn.oz = z0 - c; lawn.nx = nx; lawn.nz = nz;
  const N = nx * nz, cover = new Uint8Array(N), kind = new Uint8Array(N), solid = new Uint8Array(N), foot = new Uint8Array(N);
  const cx = (i: number): number => lawn.ox + (i + 0.5) * c, cz = (j: number): number => lawn.oz + (j + 0.5) * c;
  const rangeX = (a: number, b: number): [number, number] => [Math.max(0, Math.floor((a - lawn.ox) / c)), Math.min(nx - 1, Math.floor((b - lawn.ox) / c))];
  const rangeZ = (a: number, b: number): [number, number] => [Math.max(0, Math.floor((a - lawn.oz) / c)), Math.min(nz - 1, Math.floor((b - lawn.oz) / c))];
  const stampDisc = (g: Uint8Array, x: number, z: number, r: number): void => {
    const [i0, i1] = rangeX(x - r - c, x + r + c), [j0, j1] = rangeZ(z - r - c, z + r + c), r2 = (r + c * 0.35) * (r + c * 0.35);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = cx(i) - x, dz = cz(j) - z; if (dx * dx + dz * dz <= r2) g[j * nx + i] = 1; }
  };
  const stampLine = (g: Uint8Array, p: number[], half: number): void => {
    const rad = half + c * 0.35, r2 = rad * rad, pad = half + c;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], bx = p[k + 2], bz = p[k + 3];
      if (Math.max(ax, bx) < x0 - half - 2 || Math.min(ax, bx) > x1 + half + 2 || Math.max(az, bz) < z0 - half - 2 || Math.min(az, bz) > z1 + half + 2) continue;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const [i0, i1] = rangeX(Math.min(ax, bx) - pad, Math.max(ax, bx) + pad);
      const [j0, j1] = rangeZ(Math.min(az, bz) - pad, Math.max(az, bz) + pad);
      for (let j = j0; j <= j1; j++) {
        const pz = cz(j), row = j * nx;
        for (let i = i0; i <= i1; i++) {
          const px = cx(i);
          let t = 0;
          if (l2 > 1e-12) { t = ((px - ax) * dx + (pz - az) * dz) / l2; if (t < 0) t = 0; else if (t > 1) t = 1; }
          const ex = ax + dx * t - px, ez = az + dz * t - pz;
          if (ex * ex + ez * ez <= r2) g[row + i] = 1;
        }
      }
    }
  };
  const stampRing = (g: Uint8Array, r: Ring, grow = 0, box = ringBox(r)): void => {
    if (box[2] < x0 - grow || box[0] > x1 + grow || box[3] < z0 - grow || box[1] > z1 + grow) return;
    const [i0, i1] = rangeX(box[0] - grow - c, box[2] + grow + c), [j0, j1] = rangeZ(box[1] - grow - c, box[3] + grow + c);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = cx(i), z = cz(j);
      if (x < box[0] - grow || x > box[2] + grow || z < box[1] - grow || z > box[3] + grow) continue;
      if (pointInRing(r, x, z)) g[j * nx + i] = 1;
    }
    if (grow > 0) for (let k = 0, n = r.length / 2; k < n; k++) { const m = (k + 1) % n; stampLine(g, [r[2 * k], r[2 * k + 1], r[2 * m], r[2 * m + 1]], grow); }
  };
  // 1. the lawn: cells inside a park; a pitch is flat and bare of clumps (its cells are solid)
  for (const g of parks) {
    const [i0, i1] = rangeX(g.box[0], g.box[2]), [j0, j1] = rangeZ(g.box[1], g.box[3]), v = Math.round(g.mow * 255);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!pointInRing(g.p, cx(i), cz(j))) continue;
      const k = j * nx + i; cover[k] = Math.min(2, cover[k] + 1); kind[k] = Math.max(kind[k], v); if (g.pitch) solid[k] = 1;
    }
  }
  // 2. what is not lawn
  for (const s of site.carriage) stampLine(solid, s.p, s.w / 2 + 0.25);
  for (const s of site.bikes) stampLine(solid, s.p, s.w / 2 + 0.25);
  for (const s of site.tram) stampLine(solid, s.p, s.w / 2 + 0.25);
  for (const w of plan.walks) stampLine(solid, w.p, w.w / 2 + 0.2);
  for (const s of site.foot) stampLine(s.walk ? solid : foot, s.p, s.w / 2 + 0.2);
  for (const b of site.buildings) stampRing(solid, b.r, 0.3, b.box);
  for (const b of [...site.basins, ...site.river, ...site.landmarks]) stampRing(solid, b.r, 0.9, b.box);
  for (const b of site.paved ?? []) stampRing(solid, b.r, 0.3, b.box);       // S0006 44: the paved squares of Kulturpark
  for (const g of osm.parking || []) stampRing(solid, g.p, 0.4);
  for (const t of site.towers) stampDisc(solid, t.x, t.z, t.r + 1.5);
  { const P = padBox(site.pad); stampRing(solid, boxRing((P[0] + P[2]) / 2, (P[1] + P[3]) / 2, (P[2] - P[0]) / 2 + 1, (P[3] - P[1]) / 2 + 1, 0), 0.2); }
  const so = fitSiteOutline(plan); stampRing(solid, boxRing((so.x0 + so.x1) / 2, (so.z0 + so.z1) / 2, (so.x1 - so.x0) / 2 + 1, (so.z1 - so.z0) / 2 + 1, 0), 0.2);
  for (const o of plan.placed) {
    if (KEEP_OUT_PLACED.test(o.kind)) continue;
    let r = 0; for (let k = 0; k < o.ring.length; k += 2) r = Math.max(r, Math.hypot(o.ring[k] - o.x, o.ring[k + 1] - o.z));
    stampDisc(solid, o.x, o.z, Math.max(0.3, r));
  }
  // 3. clearance fields: only dA is read before placing shrubs and beds; dB/dR are built once after they are stamped.
  const edtBuf = new Float32Array(N), edtDim = Math.max(nx, nz), edtPar = { d: new Float32Array(edtDim), v: new Int32Array(edtDim), z: new Float32Array(edtDim + 1) };
  const seedA = new Uint8Array(N), seedTmp = new Uint8Array(N);
  const rebuild = (onlyA: boolean): void => {
    lawn.cover = cover; lawn.solid = solid; lawn.kind = kind;
    for (let k = 0; k < N; k++) seedA[k] = (!cover[k] || solid[k] || foot[k]) ? 1 : 0;
    lawn.dA = edt(seedA, nx, nz, edtBuf, edtPar);
    if (onlyA) return;
    for (let k = 0; k < N; k++) seedTmp[k] = (!cover[k] || solid[k]) ? 1 : 0;
    lawn.dB = edt(seedTmp, nx, nz, edtBuf, edtPar);
    for (let k = 0; k < N; k++) seedTmp[k] = seedA[k] | (cover[k] > 1 ? 1 : 0);
    lawn.dR = edt(seedTmp, nx, nz, edtBuf, edtPar);
  };
  rebuild(true);
  for (let k = 0; k < N; k++) if (cover[k] && !solid[k]) out.area += c * c;

  // 4. what grows on it. Candidates are taken near the tower first when a cap bites (the camera lives there).
  const near = (a: Rec): number => Math.hypot(a[0], a[1]);
  const cap = (list: Rec[], max: number): Rec[] => list.length <= max ? list : list.sort((a, b) => near(a) - near(b)).slice(0, max);

  // shrubs along the walls of houses that stand on a lawn (not at the entrance) and along the fence of a dog park, bed pairs flanking the entrance
  const shrubs: Rec[] = [], beds: Rec[] = [], spacing = 10 / Math.max(0.1, cfg.shrub);
  const planted = (x: number, z: number, r: number): boolean => lawn.clear(x, z) >= r;
  for (const b of site.buildings) {
    const p = b.r, n = p.length / 2, sg = ringArea(p) >= 0 ? 1 : -1; let best = 0, bi = 0;
    if (n < 3 || Math.abs(ringArea(p)) < 50) continue;
    for (let q = 0; q < n; q++) { const m = (q + 1) % n, l = Math.hypot(p[2 * m] - p[2 * q], p[2 * m + 1] - p[2 * q + 1]); if (l > best) { best = l; bi = q; } }
    for (let q = 0; q < n; q++) {
      const m = (q + 1) % n, ax = p[2 * q], az = p[2 * q + 1], dx = p[2 * m] - ax, dz = p[2 * m + 1] - az, l = Math.hypot(dx, dz); if (l < 5) continue;
      const tx = dx / l, tz = dz / l, nxn = tz * sg, nzn = -tx * sg;      // outward normal (x east, z south: counter-clockwise rings have the outside on the right)
      const door = q === bi;
      for (let s = 1.2 + hash(ax, az) * spacing * 0.5; s < l - 1.2; s += spacing * (0.7 + 0.6 * hash(ax + s, az))) {
        if (door && Math.abs(s - l / 2) < 4.2) continue;
        const x = ax + tx * s + nxn * 0.95, z = az + tz * s + nzn * 0.95;
        if (hash(x, z) < 0.45 || !planted(x, z, 0.5)) continue;
        shrubs.push([x, z, 0.75 + hash(z, x) * 0.5, hash(x, z + 1) * 6.283, Math.floor(hash(x + 2, z) * 3)]);
      }
      if (door) {      // flower beds either side of the entrance, along the wall
        const mx = ax + dx / 2, mz = az + dz / 2, rot = Math.atan2(-tz, tx);
        for (const t of [-1, 1]) {
          const x = mx + tx * t * 3.6 + nxn * 1.5, z = mz + tz * t * 3.6 + nzn * 1.5;
          const ok = [[0, 0], [1.4, 0], [-1.4, 0], [0, 0.55], [0, -0.55]].every(([u, v]) => planted(x + tx * u + nxn * v, z + tz * u + nzn * v, 0.4));
          if (ok) beds.push([x, z, rot, 3.2, 1.2]);
        }
      }
    }
  }
  for (const g of parks) {
    if (!g.dog) continue;
    const p = g.p, n = p.length / 2, sg = ringArea(p) >= 0 ? 1 : -1;
    for (let q = 0; q < n; q++) {
      const m = (q + 1) % n, ax = p[2 * q], az = p[2 * q + 1], dx = p[2 * m] - ax, dz = p[2 * m + 1] - az, l = Math.hypot(dx, dz); if (l < 4) continue;
      const tx = dx / l, tz = dz / l, nxn = -tz * sg, nzn = tx * sg;       // inward
      for (let s = 0.8; s < l - 0.8; s += spacing * (0.7 + 0.6 * hash(ax + s, az))) {
        const x = ax + tx * s + nxn * 0.8, z = az + tz * s + nzn * 0.8;
        if (hash(x, z) < 0.35 || !planted(x, z, 0.45)) continue;
        shrubs.push([x, z, 0.7 + hash(z, x) * 0.5, hash(x, z + 1) * 6.283, Math.floor(hash(x + 2, z) * 3)]);
      }
    }
  }
  out.shrubs = cap(shrubs, cfg.maxShrub); out.beds = cap(beds, cfg.beds);
  for (const [x, z, sc] of out.shrubs) stampDisc(solid, x, z, 0.55 * sc);
  for (const [x, z, rot, l, w] of out.beds) stampRing(solid, boxRing(x, z, l / 2, w / 2, rot), 0.2);
  if (out.shrubs.length || out.beds.length) {
    rebuild(false);
  } else {
    for (let k = 0; k < N; k++) seedTmp[k] = (!cover[k] || solid[k]) ? 1 : 0;
    lawn.dB = edt(seedTmp, nx, nz, edtBuf, edtPar);
    for (let k = 0; k < N; k++) seedTmp[k] = seedA[k] | (cover[k] > 1 ? 1 : 0);
    lawn.dR = edt(seedTmp, nx, nz, edtBuf, edtPar);
  }
  out.area = 0; for (let k = 0; k < N; k++) if (cover[k] && !solid[k]) out.area += c * c;
  const onPark = (x: number, z: number): boolean => parks.some((g) => x >= g.box[0] && x <= g.box[2] && z >= g.box[1] && z <= g.box[3] && pointInRing(g.p, x, z));
  const clumps: Rec[] = [], flowers: Rec[] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!cover[k] || solid[k] || foot[k]) continue;
    const x = cx(i) + (hash(i, j) - 0.5) * c, z = cz(j) + (hash(j + 3, i) - 0.5) * c, free = lawn.clear(x, z); if (free < 0.7 || !onPark(x, z)) continue;
    const mow = kind[k] / 255, meadow = smooth(0.3, 0.72, vnoise(x / 10, z / 10, 1)), edge = 1 + 1.6 * smooth(4, 1.2, free);
    const wild = (1 - 0.7 * mow) * (0.5 + 1.3 * meadow) * edge;
    if (hash(x * 1.7, z * 0.9) < cfg.clump / 100 * c * c * wild) clumps.push([x, z, 0.75 + hash(z, x) * 0.7, hash(x + 1, z) * 6.283, hash(x, z + 9)]);
    // wildflowers come in drifts: a cluster centre where the meadow noise is high, kept off the mown parts
    const drift = smooth(0.52, 0.74, vnoise(x / 8 + 40, z / 8 + 17, 2)) * (1 - 0.7 * mow);
    if (free > 1 && hash(x * 0.6 + 4, z * 1.3) < cfg.flower / 100 * c * c / 6 * (0.15 + 4 * drift) * (drift > 0.02 ? 1 : 0)) {
      const col = Math.floor(hash(x, z + 5) * 6), n = 4 + Math.floor(hash(z, x + 2) * 6);
      for (let q = 0; q < n; q++) {
        const a = hash(x + q, z) * 6.283, r = Math.sqrt(hash(q + 7, z + x)) * 1.1, fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r;
        if (lawn.clear(fx, fz) < 0.55 || !onPark(fx, fz)) continue;
        flowers.push([fx, fz, 0.8 + hash(fx, fz) * 0.6, hash(fz, fx) * 6.283, hash(q, x) < 0.8 ? col : (col + 2) % 6]);
      }
    }
  }
  out.clumps = cap(clumps, cfg.maxClump); out.flowers = cap(flowers, cfg.maxFlower);

  // leaf litter under the trees: a patch as wide as the crown's shadow, kept inside the lawn
  const leaves: Rec[] = [];
  for (const [x, z, sc] of plan.trees) {
    if (lawn.mow(x, z) <= 0 && lawn.cellOf(x, z) < 0) continue;
    for (const k of [2.5, 1.9, 1.4]) {      // the widest patch whose rim is on the lawn (7 of 8 points: another trunk may stand on the rim)
      const r = k * sc; let on = 0;
      for (let q = 0; q < 8; q++) if (lawn.isLawn(x + Math.cos(q * 0.785) * r * 0.95, z + Math.sin(q * 0.785) * r * 0.95)) on++;
      if (on >= 7 && lawn.mow(x, z) > 0) { leaves.push([x, z, r, hash(x, z) * 6.283, hash(z, x)]); break; }
    }
  }
  out.leaves = cap(leaves, cfg.maxLeaf);

  // worn earth where a footway (not a sidewalk) runs along a lawn: a patch of dirt against the path, bigger where the path ends on the grass
  const dirt: Rec[] = [];
  for (const s of site.foot) {
    if (s.walk || s.w > 4.5) continue;
    const p = s.p;
    const tryPatch = (px: number, pz: number, tx: number, tz: number, big: boolean, side: number): void => {
      const r = big ? 1.5 + hash(px, pz) * 0.8 : 0.9 + hash(pz, px) * 0.7;
      const x = px - tz * side * (s.w / 2 + r * 0.45), z = pz + tx * side * (s.w / 2 + r * 0.45);
      if (lawn.mow(x, z) > 0.9 || lawn.clearB(x, z) < r * 0.75) return;
      dirt.push([x, z, r, hash(x, z) * 6.283, hash(z, x)]);
    };
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], bx = p[k + 2], bz = p[k + 3], l = Math.hypot(bx - ax, bz - az); if (l < 1) continue;
      const tx = (bx - ax) / l, tz = (bz - az) / l;
      for (let t = 2 + hash(ax, az) * 4; t < l - 1; t += 5 + hash(ax + t, az) * 7) {
        const side = hash(ax + t, az + 1) < 0.5 ? -1 : 1;
        if (hash(ax, az + t) < 0.5) tryPatch(ax + tx * t, az + tz * t, tx, tz, false, side);
      }
    }
    for (const [ei, k2] of [[0, 2], [p.length - 2, p.length - 4]] as [number, number][]) {      // the two ends of the path: a trampled shortcut beyond it
      const ex = p[ei], ez = p[ei + 1], dx = ex - p[k2], dz = ez - p[k2 + 1], l = Math.hypot(dx, dz); if (l < 0.5) continue;
      const r = 1.4 + hash(ex, ez) * 0.7, x = ex + dx / l * r * 0.45, z = ez + dz / l * r * 0.45;
      if (lawn.mow(x, z) > 0.9 || lawn.clearB(x, z) < r * 0.7) continue;
      dirt.push([x, z, r, hash(x, z) * 6.283, hash(z, x)]);
    }
  }
  out.dirt = cap(dirt, cfg.maxDirt);
  return out;
}

/** The mask of paved ground over the whole ring (S0006 21): `size` x `size` cells, row j = z, column i = x, x and z from -half to +half. 255 = paved (cobble, no earth, no worn dirt),
 *  0 = bare earth. Paved within `PAVED.reach` metres of a footway or cycleway of the source network (never cut by the site) or of the slab under the tower, fading over `PAVED.soft`. */
export function pavedField(plan: Plan, size = PAVED.size): Uint8Array {
  const half = plan.osm.half, cell = 2 * half / size, seed = new Uint8Array(size * size);
  const cellOf = (v: number): number => Math.floor((v + half) / cell);
  const mark = (x: number, z: number): void => { const i = cellOf(x), j = cellOf(z); if (i >= 0 && i < size && j >= 0 && j < size) seed[j * size + i] = 1; };
  const lines = (plan.source?.roads ?? plan.osm.roads).filter((r) => r.k === 'walk' || r.k === 'path');
  for (const r of lines) for (let k = 0; k + 3 < r.p.length; k += 2) {
    const ax = r.p[k], az = r.p[k + 1], bx = r.p[k + 2], bz = r.p[k + 3], st = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.5)));
    for (let s = 0; s <= st; s++) mark(ax + (bx - ax) * s / st, az + (bz - az) * s / st);
  }
  const sb = slabBox(plan.site.pad);
  for (let z = sb[1]; z <= sb[3]; z += cell * 0.5) for (let x = sb[0]; x <= sb[2]; x += cell * 0.5) mark(x, z);
  const dist = edt(seed, size, size), out = new Uint8Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(255 * (1 - smooth(PAVED.reach, PAVED.reach + PAVED.soft, dist[i] * cell)));
  return out;
}
