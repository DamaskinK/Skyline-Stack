// City detail along the flight routes and plot outer-detail ring (S0006 31): corridor, chunks, road runs, streaming window, and outer-ring partitioning.
import { describe, it, expect } from 'vitest';
import {
  corridorOf, chunkCount, chunkAt, chunkBox, locate, splitByChunk, visibleChunks, boxDist,
  inOuterRing, inOuterCircle, outerRingBox, clipBoxOutside, splitByCircle,
} from '../../js/core/corridor.js';
import type { OuterRing } from '../../js/core/corridor.js';
import { CORRIDOR as C } from '../../js/config.js';

const o = { half: C.half, chunk: C.chunk, step: C.step, maxLen: C.maxLen };
// a straight path along x, one point per metre, then a bend to the south
const line = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i, z: 0 }));

describe('corridorOf', () => {
  it('thins the path out and measures it', () => {
    const c = corridorOf(line(500), o)!;
    expect(c.pts.length / 2).toBeLessThan(40); expect(c.length).toBeGreaterThan(470); expect(c.length).toBeLessThan(500);
    expect(c.cum[0]).toBe(0); for (let i = 1; i < c.cum.length; i++) expect(c.cum[i]).toBeGreaterThan(c.cum[i - 1]);
  });
  it('is cut at maxLen', () => { expect(corridorOf(line(C.maxLen + 800), o)!.length).toBeLessThanOrEqual(C.maxLen + 1); });
  it('is null for a path of one point', () => { expect(corridorOf(line(1), o)).toBeNull(); });
  it('keeps going where the path leaves a region and comes back (the orbit round the plot)', () => {
    const loop = [...line(300), ...Array.from({ length: 300 }, (_, i) => ({ x: 300 - i, z: 400 }))];
    expect(corridorOf(loop, { ...o, maxLen: 2000 })!.length).toBeGreaterThan(590);
  });
});

describe('chunks', () => {
  const c = corridorOf(line(520), o)!;
  it('cut the path into chunk-long stretches', () => { expect(chunkCount(c)).toBe(Math.ceil(c.length / C.chunk)); });
  it('a point belongs to the chunk of its nearest path position, or to none beyond half', () => {
    expect(chunkAt(c, 10, 5)).toBe(0); expect(chunkAt(c, 250, -(C.half - 10))).toBe(2);
    expect(chunkAt(c, 250, C.half + 1)).toBe(-1); expect(chunkAt(c, 250, -(C.half + 1))).toBe(-1);
    expect(chunkAt(c, 10000, 0)).toBe(-1);
  });
  it('every point within half of the path is in exactly one chunk and inside that chunk\'s box', () => {
    const span = C.half + 20;
    for (let x = -100; x < 640; x += 17) for (let z = -span; z < span; z += 17) {
      const k = chunkAt(c, x, z), d = locate(c, x, z).d;
      if (d > C.half) { expect(k).toBe(-1); continue; }
      expect(k).toBeGreaterThanOrEqual(0); const b = chunkBox(c, k);
      expect(x).toBeGreaterThanOrEqual(b[0] - 1e-6); expect(x).toBeLessThanOrEqual(b[2] + 1e-6); expect(z).toBeGreaterThanOrEqual(b[1] - 1e-6); expect(z).toBeLessThanOrEqual(b[3] + 1e-6);
    }
  });
  it('boxDist is 0 inside and the plain distance outside', () => { expect(boxDist([0, 0, 10, 10], 5, 5)).toBe(0); expect(boxDist([0, 0, 10, 10], 13, 14)).toBe(5); });
});

describe('splitByChunk', () => {
  const c = corridorOf(line(520), o)!;
  it('a road across three chunks comes out as three runs that meet', () => {
    const runs = splitByChunk(c, [0, 20, 520, 20]);
    expect(runs.map((r) => r.chunk)).toEqual([0, 1, 2, 3, 4].slice(0, runs.length));
    for (let i = 1; i < runs.length; i++) { const a = runs[i - 1].p, b = runs[i].p; expect(b[0]).toBeCloseTo(a[a.length - 2], 6); }   // the next run starts where the last one ended
  });
  it('drops what lies outside the corridor', () => { expect(splitByChunk(c, [0, C.half + 120, 500, C.half + 120])).toEqual([]); });
});

describe('visibleChunks (streaming window)', () => {
  const len = Math.ceil(C.show.high + C.hyst + C.half + 500);
  const c = corridorOf(line(len), o)!, R = C.show.high, H = C.hyst;
  it('a chunk within R of the camera shows; one beyond R + hyst does not', () => {
    const v = visibleChunks(c, 0, 0, R, H, null);
    expect(v[0]).toBe(true); expect(v[chunkCount(c) - 1]).toBe(false);
  });
  it('along the whole flight every chunk the camera can see within R is built and shown (no pop-in)', () => {
    let prev: boolean[] | null = null;
    for (let x = 0; x <= c.length; x += 5) {
      const v = visibleChunks(c, x, 100, R, H, prev); prev = v;
      for (let k = 0; k < chunkCount(c); k++) if (boxDist(chunkBox(c, k), x, 100) <= R) expect(v[k]).toBe(true);
    }
  });
  it('hysteresis: a chunk that showed stays on until R + hyst, a chunk that was off needs R', () => {
    const k = chunkCount(c) - 1, box = chunkBox(c, k), x = box[0] - (R + H / 2);
    const on = visibleChunks(c, x, 0, R, H, new Array(chunkCount(c)).fill(true));
    const off = visibleChunks(c, x, 0, R, H, new Array(chunkCount(c)).fill(false));
    expect(on[k]).toBe(true); expect(off[k]).toBe(false);
  });
  it('a camera that flies the path never turns a chunk on and off more than once on the way in', () => {
    const flips: number[] = new Array(chunkCount(c)).fill(0); let prev: boolean[] | null = null;
    for (let x = 0; x <= c.length; x += 4) { const v = visibleChunks(c, x, 120, R, H, prev); if (prev) v.forEach((b, k) => { if (b !== prev![k]) flips[k]++; }); prev = v; }
    for (const f of flips) expect(f).toBeLessThanOrEqual(2);
  });
});

describe('outer-detail ring & clipping', () => {
  const ring: OuterRing = { cx: 100, cz: -50, radius: 525, ext: [-150, -300, 350, 200] };

  it('inOuterRing excludes ext strictly and accepts points out to radius', () => {
    expect(inOuterRing(ring, 100, -50)).toBe(false);     // plot centre (inside ext)
    expect(inOuterRing(ring, 349, -50)).toBe(false);     // 1 m inside ext
    expect(inOuterRing(ring, 351, -50)).toBe(true);      // 1 m outside ext, inside radius
    expect(inOuterRing(ring, 625, -50)).toBe(true);      // exactly on radius (d = 525)
    expect(inOuterRing(ring, 626, -50)).toBe(false);     // outside radius
    expect(inOuterCircle(ring, 100, -50)).toBe(true);
    expect(outerRingBox(ring)).toEqual([-425, -575, 625, 475]);
  });

  it('clipBoxOutside removes any overhang into ext while preserving exact area outside ext', () => {
    const ext: [number, number, number, number] = [0, 0, 100, 100];
    expect(clipBoxOutside(-20, 10, -5, 20, ext)).toEqual([[-20, 10, -5, 20]]);   // disjoint
    expect(clipBoxOutside(10, 10, 90, 90, ext)).toEqual([]);                     // wholly inside
    // straddling the west edge: only [-4, 10, 0, 20] remains
    expect(clipBoxOutside(-4, 10, 6, 20, ext)).toEqual([[-4, 10, 0, 20]]);
    // straddling the north-west corner: area outside = 10*10 - 6*4 = 76
    const pieces = clipBoxOutside(-4, -6, 6, 4, ext);
    let area = 0;
    for (const [x0, z0, x1, z1] of pieces) {
      expect(x1).toBeGreaterThan(x0); expect(z1).toBeGreaterThan(z0);
      // midpoint must never lie inside ext
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      expect(mx > ext[0] && mx < ext[2] && mz > ext[1] && mz < ext[3]).toBe(false);
      area += (x1 - x0) * (z1 - z0);
    }
    expect(area).toBeCloseTo(76, 6);
  });

  it('splitByCircle partitions roads exactly at the circle boundary with zero gap or overlap', () => {
    const res = splitByCircle([-200, 0, 200, 0], 0, 0, 100);
    expect(res.inside.length).toBe(1);
    expect(res.outside.length).toBe(2);
    expect(res.inside[0][0]).toBeCloseTo(-100, 5);
    expect(res.inside[0][res.inside[0].length - 2]).toBeCloseTo(100, 5);
    expect(res.outside[0][res.outside[0].length - 2]).toBeCloseTo(-100, 5);
    expect(res.outside[1][0]).toBeCloseTo(100, 5);
  });

  it('Low preset keeps outerScale at 0 so Low adds 0 draw calls', () => {
    expect(C.outerScale.low).toBe(0);
    expect(C.outerScale.high).toBeGreaterThanOrEqual(2);
    expect(C.outerScale.medium).toBeGreaterThan(1);
  });
});
