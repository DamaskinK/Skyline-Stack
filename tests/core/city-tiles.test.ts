// S0016: the detailed city corridor (js/core/city-tiles.ts): the tile and chunk grid of the story zone, triangle clipping at tile and plot edges,
// and the chunks a camera path needs, so a flight or the finale never shows a part of the zone that is not built.
import { describe, it, expect } from 'vitest';
import { clipTris } from '../../js/core/city-tiles.js';

// area of the triangles of a flat [x, y, z, ...] list, seen from above
const area = (pos: number[]): number => {
  let a = 0;
  for (let i = 0; i < pos.length; i += 9) a += Math.abs((pos[i + 3] - pos[i]) * (pos[i + 8] - pos[i + 2]) - (pos[i + 6] - pos[i]) * (pos[i + 5] - pos[i + 2])) / 2;
  return a;
};

describe('clipTris', () => {
  // a 10 x 10 square at y = 1 as two triangles, normals up, uv = x / 10, z / 10
  const square = { pos: [0, 1, 0, 10, 1, 0, 10, 1, 10, 0, 1, 0, 10, 1, 10, 0, 1, 10], nor: Array.from({ length: 6 }, () => [0, 1, 0]).flat(), uv: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], col: [] as number[] };
  it('keeps the part inside the box, with the area of the overlap', () => {
    const out = clipTris(square, [5, -5, 20, 4]);
    expect(area(out.pos)).toBeCloseTo(5 * 4, 6);
    for (let i = 0; i < out.pos.length; i += 3) { expect(out.pos[i]).toBeGreaterThanOrEqual(5 - 1e-9); expect(out.pos[i + 2]).toBeLessThanOrEqual(4 + 1e-9); expect(out.pos[i + 1]).toBe(1); }
  });
  it('carries uv and normals along the cut', () => {
    const out = clipTris(square, [5, -5, 20, 4]);
    for (let v = 0; v < out.pos.length / 3; v++) { expect(out.uv[2 * v]).toBeCloseTo(out.pos[3 * v] / 10, 9); expect(out.uv[2 * v + 1]).toBeCloseTo(out.pos[3 * v + 2] / 10, 9); expect(out.nor[3 * v + 1]).toBe(1); }
  });
  it('keeps everything inside a box round it and drops everything outside one', () => {
    expect(area(clipTris(square, [-1, -1, 11, 11]).pos)).toBeCloseTo(100, 6);
    expect(clipTris(square, [20, 20, 30, 30]).pos.length).toBe(0);
  });
  it('two neighbour boxes share the square without a gap or an overlap', () => {
    expect(area(clipTris(square, [-5, -5, 3.3, 15]).pos) + area(clipTris(square, [3.3, -5, 15, 15]).pos)).toBeCloseTo(100, 6);
  });
});

// ── the grid and the chunks a camera path needs ──
import { readFileSync } from 'node:fs';
import { GRID, ZONE, chunkAt, chunkBox, chunkCount, chunksNear, tileBox } from '../../js/core/city-tiles.js';
import { buildFlight, chooseStart, settlePose, departFrom, toFrame } from '../../js/core/flight-path.js';
import type { Ground } from '../../js/core/flight-path.js';
import { flightRoute, POIS } from '../../js/core/flight-data.js';
import { menuShots, menuPose, MENU_PATH_SECONDS } from '../../js/core/menu-path.js';
import { CITY_TILES } from '../../js/config.js';
import { cityById } from '../../js/levels.js';

describe('grid', () => {
  it('the tiles cover the story zone and every point of it lies in exactly one chunk, inside that chunk\'s box', () => {
    expect(GRID.x0).toBeLessThanOrEqual(ZONE[0]); expect(GRID.z0).toBeLessThanOrEqual(ZONE[1]);
    expect(GRID.x0 + GRID.nx * GRID.tile).toBeGreaterThanOrEqual(ZONE[2]); expect(GRID.z0 + GRID.nz * GRID.tile).toBeGreaterThanOrEqual(ZONE[3]);
    for (let x = ZONE[0]; x <= ZONE[2]; x += 37) for (let z = ZONE[1]; z <= ZONE[3]; z += 37) {
      const c = chunkAt(x, z), b = chunkBox(c);
      expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThan(chunkCount());
      expect(x >= b[0] && x < b[2] && z >= b[1] && z < b[3]).toBe(true);
    }
    expect(chunkAt(GRID.x0 - 1, 0)).toBe(-1);
    expect(tileBox(0, 0)).toEqual([GRID.x0, GRID.z0, GRID.x0 + GRID.tile, GRID.z0 + GRID.tile]);
  });
});

// the real flights (as tests/core/flight-path.test.ts builds them): the relief round the plot flown to, the menu camera of the plot left
const city = cityById('kosice')!, plots = city.district!.plots;
const off = (id: string) => { const a = city.site as { lat: number; lon: number }, b = plots.find((p) => p.id === id)!.site as { lat: number; lon: number }; return { x: (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), z: -(b.lat - a.lat) * 111320 }; };
const dem = new Uint16Array(readFileSync('assets/levels/kosice/dem.bin').buffer.slice(0)), dm = JSON.parse(readFileSync('assets/levels/kosice/dem.json', 'utf8')) as { n: number; half: number };
const elev = (x: number, z: number): number => {
  const c = 2 * dm.half / dm.n, u = Math.min(dm.n - 1.001, Math.max(0, (x + dm.half) / c - 0.5)), v = Math.min(dm.n - 1.001, Math.max(0, (z + dm.half) / c - 0.5)), i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const a = dem[j * dm.n + i], b = dem[j * dm.n + i + 1], e = dem[(j + 1) * dm.n + i], f = dem[(j + 1) * dm.n + i + 1];
  return (a + (b - a) * fx + (e - a) * fz + (a - b - e + f) * fx * fz) / 10;
};
const sstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const groundOf = (id: string): Ground => { const o = off(id), e0 = elev(o.x, o.z); return (x, z) => (elev(x + o.x, z + o.z) - e0) * sstep(330, 1100, Math.hypot(x, z)); };
const routeOf = (a: string | null, b: string) => { const o = off(b); return flightRoute(a, b).map((w) => ({ ...w, x: w.x - o.x, z: w.z - o.z })); };
const flightOf = (a: string | null, b: string) => {
  const o = off(b), r = routeOf(a, b);
  const leave = a ? (() => { const q = menuPose(menuShots(a)[0], MENU_PATH_SECONDS * 0.9, MENU_PATH_SECONDS); return departFrom(toFrame({ p: q.p, l: q.l }, off(a), o), [off(a).x - o.x, 0, off(a).z - o.z], r.length ? [r[0].x, 0, r[0].z] : [0, 0, 0]); })() : null;
  const { start, route } = chooseStart(leave, o, r);
  start.p[1] = Math.max(start.p[1], 45);
  return buildFlight({ start, end: settlePose(0, plots.find((p) => p.id === b)!.camYaw ?? 0, 1), route, pois: (POIS[b] ?? []).map((p) => ({ ...p, x: p.x - o.x, z: p.z - o.z })), ground: groundOf(b) });
};
const hops: [string | null, string][] = [
  [null, 'terasa'], [null, 'hlavna-south'], [null, 'kulturpark'], [null, 'juzna'], [null, 'cathedral'],
  ['terasa', 'hlavna-south'], ['hlavna-south', 'kulturpark'], ['kulturpark', 'juzna'], ['juzna', 'cathedral'], ['cathedral', 'terasa'],
];

describe('chunks a flight needs', () => {
  const R = RANGES.view.high, H = CITY_TILES.plotHalf;
  for (const [a, b] of hops) it(`${a ?? 'menu'} -> ${b}: every ground point of the zone within the view distance of the camera, outside the plot square, is in a needed chunk`, () => {
    const f = flightOf(a, b), o = off(b), path = f.path.map((q) => ({ x: q[0] + o.x, z: q[2] + o.z })), need = new Set(chunksNear(path, R));
    expect(need.size).toBeGreaterThan(0); expect(need.size).toBeLessThanOrEqual(chunkCount());
    let missed = 0, seen = 0;
    for (let k = 0; k < path.length; k += 25) {
      const cx = path[k].x, cz = path[k].z;
      for (let dx = -R; dx <= R; dx += 20) for (let dz = -R; dz <= R; dz += 20) {
        if (dx * dx + dz * dz > R * R) continue;
        const x = cx + dx, z = cz + dz;
        if (x < ZONE[0] || x > ZONE[2] || z < ZONE[1] || z > ZONE[3] || (Math.abs(x - o.x) < H && Math.abs(z - o.z) < H)) continue;
        seen++; if (!need.has(chunkAt(x, z))) missed++;
      }
    }
    expect(seen).toBeGreaterThan(0); expect(missed).toBe(0);
  });
  it('a path far out of the zone needs nothing, and chunks come in the order the path meets them', () => {
    expect(chunksNear([{ x: 9000, z: 9000 }, { x: 9100, z: 9000 }], 500)).toEqual([]);
    const west = chunkAt(-1900, 500), east = chunkAt(600, 500), need = chunksNear([{ x: -1900, z: 500 }, { x: 600, z: 500 }], 100);
    expect(need[0]).toBe(west); expect(need[need.length - 1]).toBe(east);
  });
});

// ── slicing flat layers to a grid (the relief is laid on per vertex, so a big triangle must not span cells) ──
import { gridSlice } from '../../js/core/city-tiles.js';
import { RANGES } from '../../js/core/draw-range.js';
describe('gridSlice', () => {
  const big = { pos: [-3, 0.03, -2, 31, 0.03, 4, 7, 0.03, 29], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [-3, -2, 31, 4, 7, 29], col: [] as number[] };
  it('keeps the area and leaves every piece inside one cell of the grid, with the uv carried along', () => {
    const out = gridSlice(big, 6.5, 0.25, -0.5);
    expect(area(out.pos)).toBeCloseTo(area(big.pos), 6);
    for (let i = 0; i < out.pos.length; i += 9) {
      const cx = (out.pos[i] + out.pos[i + 3] + out.pos[i + 6]) / 3, cz = (out.pos[i + 2] + out.pos[i + 5] + out.pos[i + 8]) / 3;
      const ci = Math.floor((cx - 0.25) / 6.5), cj = Math.floor((cz + 0.5) / 6.5);
      for (let k = 0; k < 9; k += 3) {
        expect(out.pos[i + k]).toBeGreaterThanOrEqual(0.25 + ci * 6.5 - 1e-6); expect(out.pos[i + k]).toBeLessThanOrEqual(0.25 + (ci + 1) * 6.5 + 1e-6);
        expect(out.pos[i + k + 2]).toBeGreaterThanOrEqual(-0.5 + cj * 6.5 - 1e-6); expect(out.pos[i + k + 2]).toBeLessThanOrEqual(-0.5 + (cj + 1) * 6.5 + 1e-6);
        expect(out.pos[i + k + 1]).toBeCloseTo(0.03, 9);
      }
    }
    for (let v = 0; v < out.pos.length / 3; v++) { expect(out.uv[2 * v]).toBeCloseTo(out.pos[3 * v], 6); expect(out.uv[2 * v + 1]).toBeCloseTo(out.pos[3 * v + 2], 6); }
  });
  it('passes a triangle that lies in one cell through unchanged', () => {
    const small = { pos: [1, 0, 1, 2, 0, 1, 1, 0, 2], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [0, 0, 1, 0, 0, 1], col: [] as number[] };
    expect(gridSlice(small, 6.5, 0, 0)).toEqual(small);
  });
});
