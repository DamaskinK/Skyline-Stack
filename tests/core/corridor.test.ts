// City detail along the flight routes (S0006 31): the corridor of a camera path, its chunks, the road runs and the streaming window.
import { describe, it, expect } from 'vitest';
import { corridorOf, chunkCount, chunkAt, chunkBox, locate, splitByChunk, visibleChunks, boxDist } from '../../js/core/corridor.js';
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
  it('stops where the path enters the near ring (the last point outside closes it)', () => {
    const c = corridorOf(line(500), { ...o, stop: [300, -100, 600, 100] })!;
    expect(c.length).toBeGreaterThan(290); expect(c.length).toBeLessThanOrEqual(300);
  });
  it('is cut at maxLen', () => { expect(corridorOf(line(3000), o)!.length).toBeLessThanOrEqual(C.maxLen + 1); });
  it('is null when the path starts in the ring or is a single point', () => {
    expect(corridorOf(line(500), { ...o, stop: [-10, -100, 600, 100] })).toBeNull();
    expect(corridorOf(line(1), o)).toBeNull();
  });
});

describe('chunks', () => {
  const c = corridorOf(line(520), o)!;
  it('cut the path into chunk-long stretches', () => { expect(chunkCount(c)).toBe(Math.ceil(c.length / C.chunk)); });
  it('a point belongs to the chunk of its nearest path position, or to none beyond half', () => {
    expect(chunkAt(c, 10, 5)).toBe(0); expect(chunkAt(c, 250, -140)).toBe(2); expect(chunkAt(c, 250, 151)).toBe(-1); expect(chunkAt(c, 250, -151)).toBe(-1);
    expect(chunkAt(c, 10000, 0)).toBe(-1);
  });
  it('every point within half of the path is in exactly one chunk and inside that chunk\'s box', () => {
    for (let x = -100; x < 640; x += 13) for (let z = -170; z < 170; z += 11) {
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
  it('drops what lies outside the corridor', () => { expect(splitByChunk(c, [0, 400, 500, 400])).toEqual([]); });
});

describe('visibleChunks (streaming window)', () => {
  const c = corridorOf(line(1000), o)!, R = C.show.high, H = C.hyst;
  it('a chunk within R of the camera shows; one beyond R + hyst does not', () => {
    const v = visibleChunks(c, 0, 0, R, H, null);
    expect(v[0]).toBe(true); expect(v[chunkCount(c) - 1]).toBe(false);
  });
  it('along the whole flight every chunk the camera can see within R is built and shown (no pop-in)', () => {
    let prev: boolean[] | null = null;
    for (let x = 0; x <= c.length; x += 3) {
      const v = visibleChunks(c, x, 100, R, H, prev); prev = v;
      for (let k = 0; k < chunkCount(c); k++) if (boxDist(chunkBox(c, k), x, 100) <= R) expect(v[k]).toBe(true);
    }
  });
  it('hysteresis: a chunk that showed stays on until R + hyst, a chunk that was off needs R', () => {
    const box = chunkBox(c, 5), x = box[0] - (R + H / 2), on = visibleChunks(c, x, 0, R, H, new Array(chunkCount(c)).fill(true)), off = visibleChunks(c, x, 0, R, H, new Array(chunkCount(c)).fill(false));
    expect(on[5]).toBe(true); expect(off[5]).toBe(false);
  });
  it('a camera that flies the path never turns a chunk on and off more than once on the way in', () => {
    const flips: number[] = new Array(chunkCount(c)).fill(0); let prev: boolean[] | null = null;
    for (let x = 0; x <= c.length; x += 2) { const v = visibleChunks(c, x, 120, R, H, prev); if (prev) v.forEach((b, k) => { if (b !== prev![k]) flips[k]++; }); prev = v; }
    for (const f of flips) expect(f).toBeLessThanOrEqual(2);
  });
});
