// Are the streets even (S0029)? The measurement behind the audit: it takes the ground layers of a piece of the city as they are drawn (the near ring's plan, a baked
// city tile, or the triangles of the built scene), paints them in their drawing order onto a fine grid of surface kinds and looks for what an eye would call uneven:
//   gap      bare ground (lawn, earth) narrower than GAP between two hard surfaces: a slit, a wedge or a notch
//   sliver   a tongue of a surface narrower than GAP: a spike, a tooth, a sharp corner cut out by another layer
//   crumb    a loose bit of a surface smaller than CRUMB that belongs to nothing
//   corner   a corner of the asphalt's outline that turns by more than CORNER_DEG at once where two carriageways meet (no kerb radius)
//   step     two carriageways end to end whose edges are offset by more than STEP
//   stub     a carriageway that stops square on open ground
//   kerb     street kerbs: a break in the kerb along open street edge, a kerb off the edge, a loose piece shorter than KERB_MIN
//   parkkerb a park kerb on a carriageway, track bed, cycleway, pavement or beside a street kerb
//   lane     a cycleway that stops with nothing at its end
//   walk     a pavement that stops with nothing hard at its end (S0033)
//   lot      a car park no carriageway reaches
//   seam     a street, pavement, bed or cycleway that does not run on across the border of two layers (`seams`)
// Pure and deterministic, no Three.js. Frame: metres, x east, z south.
import { BoxGrid, pointInRing, pointLine, pointSeg, ringArea, ringBox, lineLength } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import { CHAIN_TOL, ribbonQuads, ribbonShape, ringShape, outline, chainPieces, cornersOf, insideTester, wayEnds } from './street-outline.js';
import type { Shape } from './street-outline.js';
import { endOf } from './walk-ends.js';

export const GAP = 0.8, CRUMB = 3, CORNER_DEG = 50, STEP = 0.2, KERB_MIN = 1.5, CELL = 0.125;
export const S = { none: 0, lawn: 1, water: 2, square: 3, path: 4, road: 5, lot: 6, bed: 7, grass: 8, bike: 9, solid: 10 } as const;
export type Surface = keyof typeof S;
const NAME = Object.keys(S) as Surface[];
const UNDER_KERB = 0.15;       // m from the middle line of a kerb: half its width (0.09) and half a cell
export type EvenKind = 'gap' | 'sliver' | 'crumb' | 'corner' | 'step' | 'stub' | 'kerb' | 'parkkerb' | 'lane' | 'walk' | 'lot' | 'seam';
export interface EvenFinding { kind: EvenKind; x: number; z: number; size: number; note: string }

/** The ground layers of one piece of the city as they are drawn. `draw`: in drawing order (what comes later lies on top). */
export interface StreetLayers {
  box: Box4;
  draw: { s: Surface; rings: Ring[] }[];
  cars: { p: Line; w: number; street: boolean }[]; fills: Ring[]; corners: Ring[]; lots: Ring[]; bays?: Ring[]; beds: Ring[]; bikes: { p: Line; w: number }[]; walks?: { p: Line; w: number }[];      // walks: the pavements and footways
  kerbs: number[][]; parkKerbs: number[][];       // straight pieces [x0, z0, x1, z1]
  cut?: Box4;                                      // the cut round the construction site: a pavement ends there rightly
  over?: number;                                   // m from the border of the box: from there on the next layer is on screen (CITY_TILES.seam), loose ends do not count
  zebras: Ring[]; solids: Ring[];                  // solids: houses, landmarks, the site: nothing is measured there
}

/** A grid of surface kinds. */
export class SurfaceMap {
  readonly nx: number; readonly nz: number; readonly a: Uint8Array;
  constructor(readonly box: Box4, readonly cell = CELL) { this.nx = Math.round((box[2] - box[0]) / cell); this.nz = Math.round((box[3] - box[1]) / cell); this.a = new Uint8Array(this.nx * this.nz); }
  ring(r: Ring, v: number): void {
    const b = ringBox(r), c = this.cell, j0 = Math.max(0, Math.ceil((b[1] - this.box[1]) / c - 0.5)), j1 = Math.min(this.nz - 1, Math.floor((b[3] - this.box[1]) / c - 0.5)), n = r.length / 2, xs: number[] = [];
    if (b[2] < this.box[0] || b[0] > this.box[2]) return;
    for (let j = j0; j <= j1; j++) {
      const z = this.box[1] + (j + 0.5) * c; xs.length = 0;
      for (let i = 0, k = n - 1; i < n; k = i++) { const zi = r[2 * i + 1], zk = r[2 * k + 1]; if ((zi > z) !== (zk > z)) xs.push(r[2 * i] + (r[2 * k] - r[2 * i]) * (z - zi) / (zk - zi)); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - this.box[0]) / c - 0.5)), i1 = Math.min(this.nx - 1, Math.ceil((xs[k + 1] - this.box[0]) / c - 0.5) - 1);
        if (i1 >= i0) this.a.fill(v, j * this.nx + i0, j * this.nx + i1 + 1);
      }
    }
  }
  at(x: number, z: number): number { const i = Math.floor((x - this.box[0]) / this.cell), j = Math.floor((z - this.box[1]) / this.cell); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : this.a[j * this.nx + i]; }
}

/** The cells within `r` cells of a set cell (a round brush). */
export function dilate(src: Uint8Array, nx: number, nz: number, r: number): Uint8Array {
  const R = Math.floor(r), far = R + 1, row = new Uint8Array(nx * nz), out = new Uint8Array(nx * nz), r2 = r * r;
  for (let j = 0; j < nz; j++) {
    const o = j * nx; let d = far;
    for (let i = 0; i < nx; i++) { d = src[o + i] ? 0 : Math.min(far, d + 1); row[o + i] = d; }
    d = far; for (let i = nx - 1; i >= 0; i--) { d = src[o + i] ? 0 : Math.min(far, d + 1); if (d < row[o + i]) row[o + i] = d; }
  }
  for (let dz = -R; dz <= R; dz++) {
    const lim = Math.floor(Math.sqrt(r2 - dz * dz) + 1e-9);
    for (let j = Math.max(0, -dz); j < Math.min(nz, nz - dz); j++) { const o = j * nx, s = (j + dz) * nx; for (let i = 0; i < nx; i++) if (row[s + i] <= lim) out[o + i] = 1; }
  }
  return out;
}
const invert = (a: Uint8Array): Uint8Array => { const o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] ? 0 : 1; return o; };
/** Opening: what is left of a set when only the parts a round brush fits into are kept. */
export const opened = (a: Uint8Array, nx: number, nz: number, r: number): Uint8Array => dilate(invert(dilate(invert(a), nx, nz, r)), nx, nz, r);

export interface Blob { cells: number[]; x: number; z: number; box: [number, number, number, number]; next: Map<number, number> }
/** The connected parts (4 neighbours) of a set of cells; `next`: how many cell edges touch each kind of the map around it. */
export function blobs(set: Uint8Array, map: SurfaceMap, minCells = 1): Blob[] {
  const { nx, nz, a, cell, box } = map, seen = new Uint8Array(set.length), out: Blob[] = [], st: number[] = [];
  for (let s = 0; s < set.length; s++) {
    if (!set[s] || seen[s]) continue;
    const cells: number[] = [], next = new Map<number, number>(); st.push(s); seen[s] = 1; let sx = 0, sz = 0, x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1;
    while (st.length) {
      const c = st.pop() as number, i = c % nx, j = (c - i) / nx; cells.push(c); sx += i; sz += j; x0 = Math.min(x0, i); x1 = Math.max(x1, i); z0 = Math.min(z0, j); z1 = Math.max(z1, j);
      for (const [q, ok] of [[c - 1, i > 0], [c + 1, i + 1 < nx], [c - nx, j > 0], [c + nx, j + 1 < nz]] as const) {
        if (!ok) continue;
        if (set[q]) { if (!seen[q]) { seen[q] = 1; st.push(q); } } else next.set(a[q], (next.get(a[q]) ?? 0) + 1);
      }
    }
    if (cells.length < minCells) continue;
    const n = cells.length; out.push({ cells, x: box[0] + (sx / n + 0.5) * cell, z: box[1] + (sz / n + 0.5) * cell, box: [box[0] + x0 * cell, box[1] + z0 * cell, box[0] + (x1 + 1) * cell, box[1] + (z1 + 1) * cell], next });
  }
  return out;
}

export function paint(L: StreetLayers, cell = CELL): SurfaceMap {
  const m = new SurfaceMap(L.box, cell);
  for (const d of L.draw) for (const r of d.rings) m.ring(r, S[d.s]);
  for (const r of L.solids) m.ring(r, S.solid);
  return m;
}
const names = (b: Blob): string => [...b.next].filter(([k]) => k >= 0).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k]) => NAME[k]).join('/');

/** Everything uneven inside the box, `margin` m off its border. */
export function measureEven(L: StreetLayers, opts: { margin?: number; within?: (x: number, z: number) => boolean } = {}): EvenFinding[] {
  const out: EvenFinding[] = [], mg = opts.margin ?? 2, B = L.box, inside = opts.within ?? ((): boolean => true);
  const ok = (x: number, z: number): boolean => x > B[0] + mg && x < B[2] - mg && z > B[1] + mg && z < B[3] - mg && inside(x, z);
  const add = (kind: EvenKind, x: number, z: number, size: number, note: string): void => { if (ok(x, z)) out.push({ kind, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, size: Math.round(size * 100) / 100, note }); };
  const map = paint(L), { a, nx, nz, cell } = map, r = GAP / 2 / cell, ca = cell * cell;
  const pick = (f: (v: number) => boolean): Uint8Array => { const o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) if (f(a[i])) o[i] = 1; return o; };
  // gaps: bare ground the closing of the hard surfaces covers
  const bare = pick((v) => v === S.none || v === S.lawn), wide = opened(bare, nx, nz, r), thin = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) thin[i] = bare[i] && !wide[i] ? 1 : 0;
  for (const b of blobs(thin, map, Math.ceil(0.3 / ca))) { if ([...b.next].some(([k, n]) => k === S.solid && n > 2)) continue; add('gap', b.x, b.z, b.cells.length * ca, `${names(b)}`); }
  // what a kerb covers cannot be seen: only the cells beside it count for slivers and crumbs
  const stones = new BoxGrid<number[]>(4); for (const k of [...L.kerbs, ...L.parkKerbs]) stones.add(k, ringBox(k), UNDER_KERB);
  const seen = (b: Blob): number => { let n = 0; for (const c of b.cells) { const x = B[0] + (c % nx + 0.5) * cell, z = B[1] + (Math.floor(c / nx) + 0.5) * cell; if (!stones.some(x, z, x, z, (k) => pointSeg(x, z, k[0], k[1], k[2], k[3]) < UNDER_KERB)) n++; } return n * ca; };
  // slivers and crumbs of every surface
  const groups: [string, (v: number) => boolean][] = [['asphalt', (v) => v === S.road || v === S.lot], ['paving', (v) => v === S.path || v === S.square], ['bed', (v) => v === S.bed], ['grass bed', (v) => v === S.grass], ['cycleway', (v) => v === S.bike]];
  for (const [name, f] of groups) {
    const set = pick(f), op = opened(set, nx, nz, r), t = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) t[i] = set[i] && !op[i] ? 1 : 0;
    const whole = blobs(set, map).filter((b) => b.cells.length * ca < CRUMB);
    for (const b of whole) { const v = seen(b); if (v > 0.05 && ![...b.next].some(([k, n]) => k === S.solid && n > 2)) add('crumb', b.x, b.z, v, `${name} in ${names(b)}`); }
    for (const b of blobs(t, map, Math.ceil(0.45 / ca))) {
      if (whole.some((w) => b.x > w.box[0] && b.x < w.box[2] && b.z > w.box[1] && b.z < w.box[3])) continue;
      if ([...b.next].some(([k, n]) => k === S.solid && n > 2)) continue;
      const v = seen(b); if (v >= 0.45) add('sliver', b.x, b.z, v, `${name} in ${names(b)}`);
    }
  }
  measureLines(L, map, add);
  return out;
}

function measureLines(L: StreetLayers, map: SurfaceMap, add: (kind: EvenKind, x: number, z: number, size: number, note: string) => void): void {
  const street: Shape[] = [], ghosts: Shape[] = []; let shapes: Shape[] | null = null;
  L.cars.forEach((c) => { (c.street ? street : ghosts).push(ribbonShape(c.street ? 'street' : 'lane', c.p, c.w)); });
  for (const f of L.fills) street.push(ringShape('fill', f));
  for (const f of L.corners) ghosts.push(ringShape('corner', f));
  for (const l of L.lots) ghosts.push(ringShape('lot', l));
  for (const l of L.bays ?? []) ghosts.push(ringShape('bay', l));
  const bedS = L.beds.map((b) => ringShape('bed', b)), all = [...street, ...ghosts], solid = insideTester(L.solids.map((r) => ringShape('solid', r)));
  const onBed = insideTester(bedS), onZebra = insideTester(L.zebras.map((r) => ringShape('zebra', r))), onBike = insideTester(L.bikes.map((b) => ribbonShape('bike', b.p, b.w)));
  const covered = (x: number, z: number): boolean => onBed(x, z) || solid(x, z);
  const pieces = outline(all, bedS);
  // corners: where the outline turns round the ground at one point
  for (const c of chainPieces(pieces)) {
    const n = c.length / 2, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(c[2 * i] - c[2 * i - 2], c[2 * i + 1] - c[2 * i - 1]));
    const ends = Math.hypot(c[0] - c[2 * n - 2], c[1] - c[2 * n - 1]) < CHAIN_TOL; if (cum[n - 1] < 3) continue;
    for (const q of cornersOf(c, cum, CORNER_DEG, ends, 0.25)) {
      if (q.turn < 0 || (!ends && (q.a < 0.4 || cum[n - 1] - q.b < 0.4))) continue;
      const x = c[2 * q.i0], z = c[2 * q.i0 + 1]; let near = false;
      for (let k = 0; k < 8; k++) { const px = x + 0.5 * Math.cos(k * Math.PI / 4), pz = z + 0.5 * Math.sin(k * Math.PI / 4); if (solid(px, pz) || onBed(px, pz)) near = true; }
      if (!near) add('corner', x, z, q.turn, 'asphalt corner without a radius');
    }
  }
  // steps and stubs at the ends of the carriageways
  const g = new BoxGrid<number>(12); L.cars.forEach((c, i) => g.add(i, ringBox(c.p), c.w / 2 + 1));
  const lotIn = insideTester([...L.lots, ...(L.bays ?? [])].map((l) => ringShape('lot', l))), allIn = insideTester(all);
  L.cars.forEach((c, ci) => {
    const n = c.p.length; if (n < 4) return;
    for (const [e, f] of [[0, 2], [n - 2, n - 4]]) {
      const x = c.p[e], z = c.p[e + 1], l = Math.hypot(x - c.p[f], z - c.p[f + 1]) || 1, tx = (x - c.p[f]) / l, tz = (z - c.p[f + 1]) / l, nx = -tz, nz = tx, h = c.w / 2;
      const other = (px: number, pz: number): boolean => allIn(px, pz, (s) => all[s] === shapeOf(ci));
      const ahead = [-0.8, -0.4, 0, 0.4, 0.8].filter((u) => { const px = x + nx * h * u + tx * 0.3, pz = z + nz * h * u + tz * 0.3; return other(px, pz) || covered(px, pz); }).length;
      if (ahead === 0) {
        const kinds = [1, 2, 3].map((d) => map.at(x + tx * d * 0.4, z + tz * d * 0.4));
        if (kinds.some((k) => k === S.solid || k === -1 || k === S.water || k === S.square)) continue;
        if (!kinds.every((k) => k === S.path)) add('stub', x, z, c.w, `${c.street ? 'street' : 'lane'} ends square on ${NAME[kinds[0]]}`);
        continue;
      }
      // the partner that runs on: its edges against ours
      g.some(x - 1, z - 1, x + 1, z + 1, (o) => {
        if (o <= ci && o !== ci) return false; if (o === ci) return false;
        const q = L.cars[o], m = q.p.length;
        for (const [e2, f2] of [[0, 2], [m - 2, m - 4]]) {
          if (Math.hypot(q.p[e2] - x, q.p[e2 + 1] - z) > 0.4) continue;
          const l2 = Math.hypot(q.p[f2] - q.p[e2], q.p[f2 + 1] - q.p[e2 + 1]) || 1, dx = (q.p[f2] - q.p[e2]) / l2, dz = (q.p[f2 + 1] - q.p[e2 + 1]) / l2; if (dx * tx + dz * tz < 0.94) continue;
          for (const sd of [1, -1]) {
            const wide = Math.max(h, q.w / 2), low = Math.min(h, q.w / 2); if (wide - low <= STEP) continue;
            const own = h < q.w / 2, px = x + nx * sd * (low + wide) / 2 + (own ? -tx : dx) * 0.5, pz = z + nz * sd * (low + wide) / 2 + (own ? -tz : dz) * 0.5;
            if (!allIn(px, pz) && !covered(px, pz)) add('step', x + nx * sd * wide, z + nz * sd * wide, wide - low, `width ${(2 * h).toFixed(1)} to ${q.w.toFixed(1)} m`);
          }
        }
        return false;
      });
    }
  });
  function shapeOf(ci: number): Shape { if (!shapes) { shapes = []; let a = 0, b = street.length; L.cars.forEach((c) => shapes!.push(c.street ? all[a++] : all[b++])); } return shapes[ci]; }
  // kerbs along the edges of streets and service ways (not across the end of a service way)
  const acrossEnd = wayEnds(L.cars.filter((c) => !c.street && c.p.length >= 4).flatMap((c) => [[0, 2], [c.p.length - 2, c.p.length - 4]].map(([e, f]) => { const l = Math.hypot(c.p[e] - c.p[f], c.p[e + 1] - c.p[f + 1]) || 1; return { x: c.p[e], z: c.p[e + 1], tx: (c.p[e] - c.p[f]) / l, tz: (c.p[e + 1] - c.p[f + 1]) / l, w: c.w }; })));
  const kg = new BoxGrid<number[]>(4); for (const k of L.kerbs) kg.add(k, [Math.min(k[0], k[2]), Math.min(k[1], k[3]), Math.max(k[0], k[2]), Math.max(k[1], k[3])], 0.4);
  const kerbNear = (x: number, z: number, d: number): boolean => { const l = kg.at(x, z); if (l) for (let k = 0; k < l.length; k++) { const q = kg.item(l[k]); if (pointSeg(x, z, q[0], q[1], q[2], q[3]) < d) return true; } return false; };
  const edge = pieces.filter((p) => p.tag !== 'lot'), bare: { x: number; z: number }[] = [];
  let run = 0, rx = 0, rz = 0;
  const flush = (): void => { if (run > 0.6) add('kerb', rx, rz, run, 'break in the kerb'); run = 0; };
  for (const c of chainPieces(edge)) {
    for (let i = 0; i + 3 < c.length; i += 2) {
      const dx = c[i + 2] - c[i], dz = c[i + 3] - c[i + 1], l = Math.hypot(dx, dz); if (l < 1e-6) continue;
      const n = Math.max(1, Math.round(l / 0.25));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = c[i] + dx * t, z = c[i + 1] + dz * t, ox = x - dz / l * 0.25, oz = z + dx / l * 0.25;
        const free = !acrossEnd(x, z, -dz / l, dx / l) && !onZebra(x, z) && !onZebra(x + dz / l * 0.6, z - dx / l * 0.6) && !covered(ox, oz) && !onBed(x - dz / l * 0.8, z + dx / l * 0.8) && !onBike(ox, oz) && !allIn(ox, oz) && !allIn(ox - dz / l * 0.12, oz + dx / l * 0.12) && !solid(ox - dz / l * 0.4, oz + dx / l * 0.4);
        if (free && !kerbNear(x, z, 0.3)) { if (!run) { rx = x; rz = z; } run += l / n; } else flush();
      }
    }
    flush();
  }
  void bare;
  const edges = new BoxGrid<number[]>(4); for (const p of pieces) edges.add([p.x0, p.z0, p.x1, p.z1], [Math.min(p.x0, p.x1), Math.min(p.z0, p.z1), Math.max(p.x0, p.x1), Math.max(p.z0, p.z1)], 0.5);
  const offEdge = (x: number, z: number): boolean => !edges.some(x, z, x, z, (q) => pointSeg(x, z, q[0], q[1], q[2], q[3]) < 0.25);
  let off = 0, fx = 0, fz = 0;
  for (const k of L.kerbs) { const l = Math.hypot(k[2] - k[0], k[3] - k[1]), n = Math.max(1, Math.round(l / 0.5)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = k[0] + (k[2] - k[0]) * t, z = k[1] + (k[3] - k[1]) * t; if (offEdge(x, z)) { if (!off) { fx = x; fz = z; } off += l / n; } else { if (off > 0.4) add('kerb', fx, fz, off, 'kerb off the street edge'); off = 0; } } }
  if (off > 0.4) add('kerb', fx, fz, off, 'kerb off the street edge');
  for (const c of chainPieces(joinable(L.kerbs), 0.12)) { const l = lineLength(c); if (l < KERB_MIN) add('kerb', c[0], c[1], l, 'loose kerb piece'); }
  // park kerbs on other surfaces
  const hard = new Set<number>([S.road, S.lot, S.bed, S.bike, S.path]);
  for (const k of L.parkKerbs) {
    const l = Math.hypot(k[2] - k[0], k[3] - k[1]), n = Math.max(1, Math.round(l / 0.5)); if (l < 0.05) continue;
    const ux = -(k[3] - k[1]) / l, uz = (k[2] - k[0]) / l; let bad = 0, bx = 0, bz = 0, what = '';
    const end = (): void => { if (bad > 0.6) add('parkkerb', bx, bz, bad, `park kerb on ${what}`); bad = 0; };
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = k[0] + (k[2] - k[0]) * t, z = k[1] + (k[3] - k[1]) * t, v0 = map.at(x, z), v1 = map.at(x + ux * 0.35, z + uz * 0.35), v2 = map.at(x - ux * 0.35, z - uz * 0.35);
      const on = hard.has(v0) && hard.has(v1) && hard.has(v2), twin = kerbNear(x, z, 0.45);
      if (on || twin) { if (!bad) { bx = x; bz = z; what = on ? NAME[v0] : 'a street kerb'; } bad += l / n; } else end();
    }
    end();
  }
  // cycleways that stop with nothing at their end
  L.bikes.forEach((b, bi) => {
    const n = b.p.length; if (n < 4) return;
    for (const [e, f] of [[0, 2], [n - 2, n - 4]]) {
      const x = b.p[e], z = b.p[e + 1], l = Math.hypot(x - b.p[f], z - b.p[f + 1]) || 1, tx = (x - b.p[f]) / l, tz = (z - b.p[f + 1]) / l;
      if (L.bikes.some((o, oi) => oi !== bi && pointLine(x, z, o.p) < o.w / 2 + 0.6)) continue;
      const near = [0.5, 1, 1.5, 2].map((d) => map.at(x + tx * d, z + tz * d));
      if (near.some((v) => v === S.road || v === S.bed || v === S.grass || v === S.solid || v === S.lot || v === -1) || onZebra(x + tx, z + tz) || onZebra(x + tx * 2, z + tz * 2)) continue;
      add('lane', x, z, b.w, `cycleway ends on ${NAME[near[0]]}`);
    }
  });
  // pavements that stop with nothing at their end (S0033 03): nothing hard ahead, beside or under the last bit
  const walks = L.walks ?? [], cut = L.cut, B = L.box, nearZebra = (x: number, z: number): boolean => L.zebras.some((r) => pointInRing(r, x, z) || pointLine(x, z, [...r, r[0], r[1]]) < 2), walkIn = insideTester(walks.map((q) => ribbonShape('walk', q.p, q.w))), bareAt = (x: number, z: number): boolean => { const v = map.at(x, z); return v === S.none || v === S.lawn; };
  walks.forEach((q, qi) => {
    const n = q.p.length; if (n < 4) return;
    for (const last of [false, true]) {
      const { x, z, tx, tz } = endOf(q.p, last), at = (u: number, d: number): [number, number] => [x - tz * u + tx * d, z + tx * u + tz * d];
      if (L.over && (x < B[0] + L.over || x > B[2] - L.over || z < B[1] + L.over || z > B[3] - L.over)) continue;
      if (cut && x > cut[0] && x < cut[2] && z > cut[1] && z < cut[3]) continue;
      if (walkIn(x, z, (s) => s === qi) || nearZebra(x, z) || ![0.3, 0.5].every((d) => [-0.4, 0, 0.4].every((u) => bareAt(...at(u * q.w, d)))) || ![-1, 1].every((s) => bareAt(...at(s * (q.w / 2 + 0.4), -0.4)))) continue;
      add('walk', x, z, q.w, `pavement ends on ${NAME[map.at(...at(0, 0.3))]}`);
    }
  });
  // car parks no carriageway reaches
  const carIn = insideTester(all.filter((s) => s.tag !== 'lot' && s.tag !== 'bay'));
  void lotIn;
  const lots = [...L.lots, ...(L.bays ?? [])];
  for (const r of lots) {
    if (Math.abs(ringArea(r)) < 12) continue; let hit = false;
    for (let i = 0, n = r.length / 2; i < n && !hit; i++) { const j = (i + 1) % n, l = Math.hypot(r[2 * j] - r[2 * i], r[2 * j + 1] - r[2 * i + 1]), k = Math.max(1, Math.ceil(l / 0.5)); for (let s = 0; s < k && !hit; s++) { const x = r[2 * i] + (r[2 * j] - r[2 * i]) * s / k, z = r[2 * i + 1] + (r[2 * j + 1] - r[2 * i + 1]) * s / k; for (const [u, v] of [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4], [0, 0]]) if (carIn(x + u, z + v)) hit = true; } }
    if (!hit && !lots.some((o) => o !== r && touching(o, r))) { let cx = 0, cz = 0; for (let i = 0; i < r.length; i += 2) { cx += r[i]; cz += r[i + 1]; } add('lot', cx / (r.length / 2), cz / (r.length / 2), Math.abs(ringArea(r)), 'no carriageway reaches it'); }
  }
}

const touching = (a: Ring, b: Ring): boolean => { for (let i = 0; i < b.length; i += 2) if (pointInRing(a, b[i], b[i + 1]) || pointLine(b[i], b[i + 1], [...a, a[0], a[1]]) < 0.4) return true; return false; };
/** Kerb pieces turned so that a chain can run through them (a piece may have been written either way round). */
function joinable(k: number[][]): { x0: number; z0: number; x1: number; z1: number }[] { return k.map((q) => ({ x0: q[0], z0: q[1], x1: q[2], z1: q[3] })); }
/** Where what runs across a border does not run on: both sides are read along the border line (`off` m to either side) and the edges of the surfaces compared (`tol`: how far an edge may be off, m). */
export function seams(a: StreetLayers, b: StreetLayers, line: [number, number, number, number], tol = 0.15): EvenFinding[] {
  const l = Math.hypot(line[2] - line[0], line[3] - line[1]), tx = (line[2] - line[0]) / l, tz = (line[3] - line[1]) / l, step = 0.05, n = Math.floor(l / step), out: EvenFinding[] = [];
  const read = (L: StreetLayers, off = 0): Uint8Array => {       // off: the line moved sideways
    const o = new Uint8Array(n), bx: Box4 = [Math.min(line[0], line[2]) - 0.3, Math.min(line[1], line[3]) - 0.3, Math.max(line[0], line[2]) + 0.3, Math.max(line[1], line[3]) + 0.3];
    const put = (r: Ring, v: number): void => {
      const rb = ringBox(r); if (rb[0] > bx[2] || rb[2] < bx[0] || rb[1] > bx[3] || rb[3] < bx[1]) return;
      const ts: number[] = []; for (let i = 0, k = r.length / 2 - 1; i < r.length / 2; k = i++) { const di = (r[2 * i] - line[0]) * -tz + (r[2 * i + 1] - line[1]) * tx - off, dk = (r[2 * k] - line[0]) * -tz + (r[2 * k + 1] - line[1]) * tx - off; if ((di > 0) !== (dk > 0)) { const f = di / (di - dk), x = r[2 * i] + (r[2 * k] - r[2 * i]) * f, z = r[2 * i + 1] + (r[2 * k + 1] - r[2 * i + 1]) * f; ts.push((x - line[0]) * tx + (z - line[1]) * tz); } }
      ts.sort((p, q) => p - q); for (let k = 0; k + 1 < ts.length; k += 2) o.fill(v, Math.max(0, Math.ceil(ts[k] / step - 0.5)), Math.max(0, Math.min(n, Math.ceil(ts[k + 1] / step - 0.5))));
    };
    for (const d of L.draw) for (const r of d.rings) put(r, S[d.s]);
    for (const r of L.solids) put(r, S.solid);
    return o;
  };
  const A = read(a), B = read(b), Aside = [read(a, -tol), read(a, tol)], Bside = [read(b, -tol), read(b, tol)]; const same = (p: number, q: number): boolean => p === q || (p <= 1 && q <= 1) || p === S.solid || q === S.solid || (p === S.lot && q === S.road) || (p === S.road && q === S.lot) || (p === S.none && q === S.square) || (p === S.square && q === S.none);
  for (let i = 0; i < n;) {
    if (same(A[i], B[i])) { i++; continue; }
    let j = i; const p = A[i], q = B[i]; while (j < n && A[j] === p && B[j] === q) j++;
    const len = (j - i) * step, mid = (i + j) >> 1;
    // an edge that crosses the border at a flat angle: off by less than `tol` sideways it still differs along metres of the border
    const near = Aside.some((v) => same(v[mid], q)) && Bside.some((v) => same(v[mid], p));
    if (len > tol && !near) { const t = (i + j) / 2 * step; out.push({ kind: 'seam', x: Math.round((line[0] + tx * t) * 10) / 10, z: Math.round((line[1] + tz * t) * 10) / 10, size: Math.round(len * 100) / 100, note: `${NAME[p]} against ${NAME[q]}` }); }
    i = j;
  }
  return out;
}
export { ribbonQuads };
