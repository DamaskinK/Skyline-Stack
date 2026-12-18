import { describe, expect, it } from 'vitest';
import { squareSpec, JUZNA_AT } from '../../js/core/landmark-sites.js';
import { benchCircles, benchRings, detourRoute, FOOT, seatSpots } from '../../js/core/square.js';
import { pointInRing, ringRing } from '../../js/core/geometry2d.js';

const spec = squareSpec('kosice', JUZNA_AT)!;

describe('the square between Aupark and the monument (S0008 05)', () => {
  it('exists only for the plots near Juzna trieda, in the frame of the plot', () => {
    expect(spec).toBeTruthy();
    expect(squareSpec('kosice', { x: 0, z: 0 })).toBeNull();
    expect(squareSpec('newtown', JUZNA_AT)).toBeNull();
    const far = squareSpec('kosice', { x: JUZNA_AT.x + 30, z: JUZNA_AT.z })!;
    expect(far.benches[0].x).toBeCloseTo(spec.benches[0].x - 30, 6);
  });
  it('keeps every bench on the paving, clear of the other benches and of the edge', () => {
    for (const b of spec.benches) expect(pointInRing(spec.ring, b.x, b.z)).toBe(true);
    const rings = spec.benches.map(benchRings);
    for (let i = 0; i < rings.length; i++) for (let j = i + 1; j < rings.length; j++) for (const a of rings[i]) for (const c of rings[j]) expect(ringRing(a, c)).toBeGreaterThan(0.05);
  });
  it('seats people on the rim, never on a kerb, at most four to a bench', () => {
    for (const b of spec.benches) {
      const s = seatSpots(b);
      if (b.cls === 'kerb') expect(s).toHaveLength(0); else expect(s.length).toBeGreaterThan(0);
      expect(s.length).toBeLessThanOrEqual(4);
      for (const q of s) { const d = Math.hypot(q.x - b.x, q.z - b.z); expect(d).toBeLessThan(b.s); expect(d).toBeGreaterThan(b.s * (b.cls === 'ring' ? 0.45 : 0)); }
    }
  });
  it('leads every walking line round the benches, keeping the footing and a body clear', () => {
    const circles = benchCircles(spec.benches);
    for (const line of spec.routes) {
      const out = detourRoute(line, circles);
      for (let i = 0; i + 3 < out.length; i += 2) for (let k = 0; k <= 20; k++) {
        const t = k / 20, x = out[i] + (out[i + 2] - out[i]) * t, z = out[i + 1] + (out[i + 3] - out[i + 1]) * t;
        for (const b of spec.benches) expect(Math.hypot(x - b.x, z - b.z)).toBeGreaterThanOrEqual(b.s * FOOT + 0.7);
      }
      expect(out.slice(0, 2)).toEqual(line.slice(0, 2)); expect(out.slice(-2)).toEqual(line.slice(-2));
    }
  });
  it('is deterministic', () => {
    const c = benchCircles(spec.benches);
    expect(detourRoute(spec.routes[0], c)).toEqual(detourRoute(spec.routes[0], c));
  });
});
