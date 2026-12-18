// S0008 06: no service way ends in the grass near a plot's site. Every end of a drawn service way ('lane') within 60 m of the site leads to something: another
// carriageway (or a join onto one, js/core/road-ends.ts), a drawn car park, the site gate, a building, a footway that carries on, paved ground or the plot edge.
import { describe, expect, it } from 'vitest';
import { cityById } from '../../js/levels.js';
import { landmarkRings, modelParkRings, pavedRings, buildingTrims, woodRings } from '../../js/core/landmark-sites.js';
import { pointInRing, pointLine, roadLine } from '../../js/core/geometry2d.js';
import { planNearRing, towerCircles, polyArea } from '../../js/core/placement.js';
import { fitSiteOutline, inSite } from '../../js/core/site-outline.js';
import { laneJoins } from '../../js/core/road-ends.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const city = cityById('kosice')!, plots = city.district!.plots;
const offsetOf = (id: string): { x: number; z: number } => {
  const c = city.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)!.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
const planOf = (id: string) => {
  const osm = JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract, off = offsetOf(id);
  return planNearRing(osm, { towers: towerCircles(city.site, plots, id, osm.half), landmarks: landmarkRings('kosice', off), modelParks: modelParkRings('kosice', off), paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off) });
};

describe('service way ends near the site', () => {
  for (const { id } of plots) {
    it(`${id}: every service way end within 60 m of the site leads to something`, () => {
      const plan = planOf(id), roads = plan.osm.roads, o = fitSiteOutline(plan);
      const cars = roads.map((r, i) => ({ r, i, l: roadLine(r.p, r.w) })).filter(({ r }) => r.k === 'main' || r.k === 'street' || r.k === 'lane');
      const joins = laneJoins(roads, (x, z) => inSite(o, x, z, 4));
      const lots = (plan.osm.parking ?? []).filter((g) => g.pk !== 'underground' && Math.abs(polyArea(g.p)) > 40);
      const foot = roads.filter((r) => r.k === 'path' || r.k === 'walk'), green = plan.osm.parks.filter((g) => g.k !== 'pitch');
      const loose: string[] = [];
      for (const { r, i } of cars) {
        if (r.k !== 'lane') continue;
        for (const e of [0, r.p.length - 2]) {
          const x = r.p[e], z = r.p[e + 1];
          if (Math.hypot(x, z) > 60 + 15) continue;
          if (Math.max(Math.abs(x), Math.abs(z)) > plan.osm.half - 2) continue;                                          // the plot edge
          if (cars.some((c) => c.i !== i && pointLine(x, z, c.l) < c.r.w / 2 + 0.05)) continue;                         // on another carriageway
          if (joins.some((j) => Math.hypot(j.p[0] - x, j.p[1] - z) < 1e-6)) continue;                                   // joined onto one
          if (lots.some((g) => pointInRing(g.p, x, z) || pointLine(x, z, [...g.p, g.p[0], g.p[1]]) < 1)) continue;      // a car park
          if (inSite(o, x, z, 3.5) && Math.hypot(x - o.gate.at[0], z - o.gate.at[1]) < 6) continue;                    // the site gate
          if (plan.site.buildings.some((b) => pointLine(x, z, [...b.r, b.r[0], b.r[1]]) < 3)) continue;               // a building (a yard, a garage)
          if (plan.site.landmarks.some((b) => pointLine(x, z, [...b.r, b.r[0], b.r[1]]) < 3 || pointInRing(b.r, x, z))) continue;
          if (foot.some((f) => pointLine(x, z, f.p) < 1.5)) continue;                                                  // a footway carries on
          if (!green.some((g) => pointInRing(g.p, x, z))) continue;                                                     // paved ground (a yard), not grass
          loose.push(`${r.id ?? '?'} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
      }
      expect(loose).toEqual([]);
    });
  }
});
