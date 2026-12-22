// S0033 02: people on foot stay off the asphalt. A walker of a walking route (js/fx.ts) keeps to its right hand side and steps aside for others, up to WALK_REACH beside the line: nowhere
// along the line may that be on a carriageway (deeper than the 0.3 m the traffic soak allows), except where a zebra is.
import { describe, expect, it } from 'vitest';
import { asphaltTester, WALK_REACH } from '../../js/core/path-clip.js';
import { onZebra } from '../../js/core/crossings.js';
import { planNearRing } from '../../js/core/placement.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };

describe('walking routes (S0033 02)', () => {
  for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) it(`${id}: a walker who steps aside is still on the pavement`, () => {
    const plan = planNearRing(JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract), on = asphaltTester(plan.osm.roads, plan.fills, plan.tramBeds), bad: string[] = [];
    plan.routes.walk.forEach((p, ri) => {
      let s = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz) || 1, n = Math.ceil(l / 0.2);
        for (let k = 0; k <= n; k++) for (const side of [-WALK_REACH, 0, WALK_REACH]) {
          const x = p[i] + dx * k / n - dz / l * side, z = p[i + 1] + dz * k / n + dx / l * side;
          if (on(x, z, 0.3) && !plan.crossings.some((c) => onZebra(c, x, z, 0.3))) bad.push(`route ${ri} at ${(s + l * k / n).toFixed(1)} m, side ${side}: ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
        s += l;
      }
    });
    expect(bad).toEqual([]);
  });
});
