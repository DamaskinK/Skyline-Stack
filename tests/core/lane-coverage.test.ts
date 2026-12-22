// S0007 07: every lane a car can reach from the plot edge by the street plan carries traffic. (How long the multi-lane streets stay empty is printed with DBG=1:
// the ask of the ticket, main lanes never empty over about 20 s, is not met at 90 cars and is open for the developer, see the ticket comments.)
// The fleet of High (js/config.ts PLOT_CARS, ROAD_TRAMS) on the real plot data, after the warm-up the game runs at plot load, for 5 game minutes on each of three seeds (S0007 08: a side
// street sees one to four cars in 5 minutes, on some seeds none by chance, so the three runs count together).
import { describe, expect, it } from 'vitest';
import { RoadTraffic, STEP, WARM_S } from '../../js/core/road-traffic.js';
import type { CarSpec, Net, Seg } from '../../js/core/road-traffic.js';
import { transitOf, tramTracks } from '../../js/core/road-transit.js';
import { planNearRing } from '../../js/core/placement.js';
import type { OsmExtract } from '../../js/types.js';
import { PLOT_CARS, plotView, ROAD_TRAMS } from '../../js/config.js';
import { LEVELS } from '../../js/levels.js';

const MIN_CARS = 1;          // cars every lane sees in 5 minutes
const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const specs = (n: number): CarSpec[] => [
  ...Array.from({ length: n }, (_, i): CarSpec => (i % 9 === 0 ? { len: i % 18 === 0 ? 18.75 : 12.1, wid: 2.55, kind: 'bus' } : { len: [4.2, 4.6, 3.7, 4.0, 4.5, 4.7, 4.9][i % 7], wid: [1.8, 1.8, 1.7, 1.75, 1.85, 1.8, 1.9][i % 7] })),
  ...Array.from({ length: ROAD_TRAMS }, (): CarSpec => ({ len: 26.6, wid: 2.65, kind: 'tram' })),
];
/** The lanes a car can reach from a plot edge by the street plan: from a driven lane into any lane that starts at the junction (complex) it ends at, other than back along its
 *  own street (a lane whose only ways on the signals never let through, S0007 06, is not driven). */
function reachable(net: Net): Set<number> {
  const lanes = net.segs.filter((s) => !s.move && !s.bay && !s.hub && !s.only && s.live), out = new Set<number>(), todo = lanes.filter((s) => s.src).map((s) => s.id);
  while (todo.length) {
    const a = net.segs[todo.pop() as number]; if (out.has(a.id)) continue; out.add(a.id);
    if (a.to < 0) continue;
    for (const b of lanes) if (b.from >= 0 && net.comp[b.from] === net.comp[a.to] && !(b.cw === a.cw && b.d === -a.d) && !out.has(b.id)) todo.push(b.id);
  }
  return out;
}

describe('every lane is fed', () => {
  for (const id of ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral']) it(`${id}: in 5 game minutes of seeds 1 to 6 every street lane a car can reach sees a car`, () => {
    const plan = planNearRing(JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract), roads = plan.roads!, half = plan.osm.half;
    const make = (seed: number): RoadTraffic => { const t = new RoadTraffic(roads, specs(PLOT_CARS[id]), { half, lights: plan.detail.lights, seed, transit: transitOf(roads, { stops: plan.busStops, tracks: tramTracks(plan) }), rails: plan.tramLines.map((r) => r.p), view: plotView(LEVELS[0].district!.plots.find((p) => p.id === id)) }); t.setTarget(PLOT_CARS[id]); t.setTramTarget(ROAD_TRAMS); return t; }, t = make(1);       // S0007 08: the cars of the plot in the game
    const segs = t.net.segs, cws = roads.carriageways, reach = reachable(t.net);
    const inPlot = (s: Seg): boolean => { for (let i = 0; i < s.p.length; i += 2) if (Math.max(Math.abs(s.p[i]), Math.abs(s.p[i + 1])) < half) return true; return false; };
    // the lanes: of a street, in the plot, reachable from its edge and leading out of the plot again (a dead end is not driven: S0007 06); not a lane whose every way in
    // the signals never let through (S0007 06: Kuzmanyho from Sturova in the Business centre, a matter of signal timing, not of the moves)
    const lanes = segs.filter((s) => !s.move && !s.bay && !s.hub && !s.only && s.live && reach.has(s.id) && (s.src || !s.into.length || s.into.some((m) => segs[m].live)) && (cws[s.cw].k === 'main' || cws[s.cw].k === 'street') && inPlot(s));
    // main lanes (printed only): two lanes or more in their direction, on a street that runs to the plot edge
    const main = new Set(lanes.filter((s) => s.n >= 2 && cws[s.cw].ends.includes('edge') && s.len >= 60).map((s) => s.id));
    const seen = new Map(lanes.map((s) => [s.id, new Set<number>()])), last = new Map(lanes.map((s) => [s.id, 0])), gap = new Map(lanes.map((s) => [s.id, 0]));
    // Six runs for every plot and lane (S0040; three before). A side-street lane fed by one turn sees 1 to 4 cars in 300 s, by chance none (S0007 08). Counted over seeds 1 to 30, the lanes with the
    // fewest cars, as cars in a run -> to be expected in six: Tajovskeho L20 of Hlavna south 1.4 -> 8 (1.6 -> 10 before S0040; 11 of its 30 runs are empty, 5 before), a lane at Galeria L11 of Terasa
    // 1.5 -> 9, Skladna L36 of Kulturpark 2.6 -> 16, Mojmirova L60 of Juzna 3.6 -> 22, Vratna L23 of the cathedral 35 -> 212. So a fed lane is empty in all six about once in 400 sets of seeds.
    for (let seed = 1; seed <= 6; seed++) {
      const t = make(seed);
      last.forEach((_, i) => last.set(i, 0));
      for (let k = 0; k < WARM_S / STEP; k++) t.step();
      for (let k = 1; k <= 300 / STEP; k++) {
        t.step();
        const on = new Set<number>(); for (const c of t.cars) if (c.active && c.kind === 'car') { seen.get(c.seg)?.add(c.id + seed * 1e5); on.add(c.seg); }
        for (const s of lanes) { if (on.has(s.id)) last.set(s.id, k * STEP); gap.set(s.id, Math.max(gap.get(s.id) as number, k * STEP - (last.get(s.id) as number))); }
      }
    }
    if (process.env.DBG) console.log('COV', id, 'lanes', lanes.length, 'zero', lanes.filter((s) => !(seen.get(s.id) as Set<number>).size).map((s) => 'L' + s.id).join(','), 'under5', lanes.filter((s) => (seen.get(s.id) as Set<number>).size < 5).length, 'main', [...main].map((m) => `L${m}n${segs[m].n}:${(gap.get(m) as number).toFixed(0)}s/${(seen.get(m) as Set<number>).size}`).join(' '));
    const name = (s: Seg): string => `L${s.id} ${cws[s.cw].name ?? 'cw' + s.cw} (${s.p[0].toFixed(0)},${s.p[1].toFixed(0)})`;
    expect(lanes.filter((s) => (seen.get(s.id) as Set<number>).size < MIN_CARS).map((s) => `${name(s)}: ${(seen.get(s.id) as Set<number>).size} cars`)).toEqual([]);
  }, 120000);
});
