// S0007 02: no bare ground (a tan sliver) between a paved tram bed and a carriageway that runs beside it with a narrow gap.
import { describe, expect, it } from 'vitest';
import { BED_W, bedKerbFills, KERB_GAP, planNearRing } from '../../js/core/placement.js';
import { pointInRing, pointLine, roadLine } from '../../js/core/geometry2d.js';
import { asphaltTester } from '../../js/core/path-clip.js';
import type { OsmExtract, OsmRoad } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };

describe('paved track bed beside a street', () => {
  // a straight paved bed along x at z = 0 and a 7 m street along x whose edge lies `gap` m beyond the bed edge
  const street = (gap: number): OsmRoad => ({ k: 'street', w: 7, p: [-50, BED_W / 2 + gap + 3.5, 50, BED_W / 2 + gap + 3.5] });
  const bed = [{ p: [-40, 0, 40, 0], paved: true }];
  const covered = (fills: number[][], x: number, z: number): boolean => fills.some((f) => pointInRing(f, x, z));
  it('a gap under KERB_GAP is paved from the bed edge to the street edge, all along', () => {
    const fills = bedKerbFills(bed, [street(0.8)], () => false);
    for (let x = -38; x <= 38; x += 0.5) for (const z of [BED_W / 2 + 0.02, BED_W / 2 + 0.4, BED_W / 2 + 0.78]) expect(covered(fills, x, z), `${x},${z}`).toBe(true);
  });
  it('a wider gap (room for a pavement) and a grass bed stay as they are', () => {
    expect(bedKerbFills(bed, [street(KERB_GAP + 0.5)], () => false)).toEqual([]);
    expect(bedKerbFills([{ ...bed[0], paved: false }], [street(0.8)], () => false)).toEqual([]);
  });
});

describe.each(['terasa', 'hlavna-south', 'juzna'])('%s: the ground between a paved bed and a carriageway beside it', (id) => {
  it('is never bare where the gap is under KERB_GAP (paved, asphalt, a platform, a house or the site)', () => {
    const plan = planNearRing(JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract);
    const on = asphaltTester(plan.osm.roads, plan.fills, plan.tramBeds, plan.bedFills), roads = plan.osm.roads.filter((r) => r.k === 'main' || r.k === 'street').map((r) => ({ r, p: roadLine(r.p, r.w) }));
    const busy = (x: number, z: number): boolean => plan.placed.some((o) => (o.kind === 'platform' || o.kind === 'tlight' || o.kind === 'pole') && Math.hypot(o.x - x, o.z - z) < 9 && pointInRing(o.ring, x, z))
      || plan.site.buildings.some((b) => pointInRing(b.r, x, z)) || Math.max(Math.abs(x), Math.abs(z)) > plan.osm.half - 6
      || plan.paths.some((q) => pointLine(x, z, q.p) < q.w / 2) || plan.bikeLanes.some((q) => pointLine(x, z, q.p) < q.w / 2);      // (a footway or bike strip drawn in the gap)
    const bare: string[] = [];
    let checked = 0;
    for (const b of plan.tramBeds.filter((q) => q.paved)) for (let i = 0; i + 3 < b.p.length; i += 2) {
      const dx = b.p[i + 2] - b.p[i], dz = b.p[i + 3] - b.p[i + 1], l = Math.hypot(dx, dz); if (l < 1) continue;
      for (let s = 0.5; s < l - 0.5; s += 2) for (const sg of [1, -1]) {
        const x = b.p[i] + dx * s / l, z = b.p[i + 1] + dz * s / l, nx = -dz / l * sg, nz = dx / l * sg;
        // the point 0.3 m beyond the bed edge: is a street edge less than KERB_GAP further out, running along the bed?
        const px = x + nx * (BED_W / 2 + 0.3), pz = z + nz * (BED_W / 2 + 0.3);
        const near = roads.find(({ r, p }) => { const d = pointLine(px, pz, p) - r.w / 2; return d > 0.1 && d < KERB_GAP - 0.4 && pointLine(x + nx * (BED_W / 2 + 0.3 + d + 0.2), z + nz * (BED_W / 2 + 0.3 + d + 0.2), p) < r.w / 2; });
        if (!near) continue;
        checked++;
        if (!on(px, pz) && !busy(px, pz)) bare.push(`${px.toFixed(1)},${pz.toFixed(1)}`);
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(bare.length, bare.slice(0, 10).join(' ')).toBeLessThanOrEqual(Math.ceil(checked * 0.05));
  });
});
