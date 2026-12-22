// S0028: the far city's data has no impossible house. An underground garage (building:levels = -1) once wrapped round in its byte to 255 storeys and stood as a 126 m slab.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const buf = readFileSync(new URL('../../assets/levels/kosice/far.bin', import.meta.url));

describe('far.bin', () => {
  it('has only storeys and heights that stand in Kosice (the tallest is a 100 m chimney), and is read to its last byte', () => {
    let o = 12; const bad: number[] = [];
    for (let i = 0; i < buf.readUInt32LE(4); i++) { if (buf[o + 5] / 2 > 100 || buf[o + 7] > 30) bad.push(buf.readUInt32LE(o)); o += 8 + 4 * buf[o + 6]; }
    expect(bad).toEqual([]); expect(o).toBe(buf.length);
  });
});
