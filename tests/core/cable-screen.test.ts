import { describe, it, expect } from 'vitest';
import { screenSegment } from '../../js/core/cable-screen.js';

describe('screenSegment: a cable in pixels of the picture (S0030)', () => {
  it('maps clip coordinates to pixels with the origin at the bottom left, and keeps 1/w for depth', () => {
    const s = screenSegment([0, 0, 0, 10], [20, 10, 0, 20], 200, 100);
    expect(s).toEqual({ x0: 100, y0: 50, x1: 200, y1: 75, invW0: 0.1, invW1: 0.05 });
  });
  it('cuts a segment that reaches behind the camera at the near plane', () => {
    const s = screenSegment([0, 0, 0, 2], [0, 4, 0, -2], 200, 100, 1);
    expect(s?.invW1).toBeCloseTo(1, 10);
    expect(s?.y1).toBeCloseTo(100, 10);
  });
  it('gives nothing for a segment wholly behind the camera or of no length', () => {
    expect(screenSegment([0, 0, 0, -1], [1, 1, 0, -3], 200, 100)).toBeNull();
    expect(screenSegment([1, 1, 0, 5], [1, 1, 0, 5], 200, 100)).toBeNull();
  });
});
