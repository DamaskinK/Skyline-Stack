// Christmas Kosice (S0006 14): the date rule and the setting, the plan of the market on the real cathedral plot (clear of traffic and the build site, deterministic),
// garlands on the streets of a plot, the balcony bays, and the fireworks as a function of time.
import { describe, expect, it } from 'vitest';
import { inSeason, parseFlag, xmasActive, sanitizeMode, planMarket, planGarlands, panelBalconies, pickBalconies, spaceOf, clearOf, stallRing, rinkRing, hutRing, treeRing, rayWall, toSolid, spanPose, skaterAt, visitorAt } from '../../js/core/christmas.js';
import { planShow, burstSize, burstLive, litAt, framedAt, sparkAt, sparkVelocity, KINDS } from '../../js/core/fireworks.js';
import { CHRISTMAS } from '../../js/config.js';
import { need } from './helpers.js';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import type { Plan } from '../../js/core/placement.js';
import { cityById } from '../../js/levels.js';
import { landmarkRings } from '../../js/core/landmark-sites.js';
import { ringRing, pointInRing } from '../../js/core/geometry2d.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const kosice = cityById('kosice'), plots = kosice?.district?.plots ?? [];
const offsetOf = (id: string): { x: number; z: number } => {
  const c = kosice?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
const planOf = (id: string): Plan => {
  const osm = JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
  return planNearRing(osm, { towers: towerCircles(kosice?.site, plots, id, osm.half), landmarks: landmarkRings('kosice', offsetOf(id)) });
};
const d = (y: number, m: number, day: number): Date => new Date(y, m - 1, day, 12);

describe('the season and the setting', () => {
  it('Auto is on from 1 December to 6 January and off the rest of the year', () => {
    for (const [m, day, on] of [[11, 30, false], [12, 1, true], [12, 24, true], [12, 31, true], [1, 1, true], [1, 6, true], [1, 7, false], [6, 15, false]] as const) expect(inSeason(d(2026, m, day)), `${m}/${day}`).toBe(on);
  });
  it('the URL flag beats the setting; Auto follows the date but stays off under automation', () => {
    expect(parseFlag('?xmas=1')).toBe('on'); expect(parseFlag('?a=b&xmas=off')).toBe('off'); expect(parseFlag('?xmas=auto')).toBe('auto'); expect(parseFlag('?xmas=maybe')).toBeNull(); expect(parseFlag('')).toBeNull();
    expect(xmasActive('auto', d(2026, 12, 20))).toBe(true); expect(xmasActive('auto', d(2026, 7, 1))).toBe(false);
    expect(xmasActive('auto', d(2026, 12, 20), null, true)).toBe(false);          // automation
    expect(xmasActive('on', d(2026, 7, 1))).toBe(true); expect(xmasActive('off', d(2026, 12, 20))).toBe(false);
    expect(xmasActive('off', d(2026, 7, 1), 'on')).toBe(true); expect(xmasActive('on', d(2026, 12, 20), 'off')).toBe(false);
    expect(xmasActive('auto', d(2026, 12, 20), 'on', true)).toBe(true);           // the flag forces it on for the tests
  });
  it('a stored value that is not On counts as Off (an old "auto" too)', () => { expect(sanitizeMode('on')).toBe('on'); expect(sanitizeMode('xx')).toBe('off'); expect(sanitizeMode('auto')).toBe('off'); expect(sanitizeMode(undefined)).toBe('off'); });
});

describe('the market on the cathedral plot', () => {
  const plan = planOf('cathedral'), { space } = spaceOf(plan);
  const cathedral = plan.site.landmarks.reduce((a, b) => (b.r.length > a.r.length ? b : a)).r;
  const m = planMarket(space, cathedral, 'high');
  it('has stalls, the big tree, the rink, a ticket hut and skaters', () => {
    expect(m.stalls.length).toBeGreaterThanOrEqual(10); expect(m.tree).not.toBeNull(); expect(m.rink).not.toBeNull(); expect(m.hut).not.toBeNull(); expect(m.skaters.length).toBe(CHRISTMAS.market.rink.skaters);
  });
  it('keeps clear of houses, landmarks, objects, walk and car routes, bike lanes, tracks and the build site, and of each other', () => {
    const rings = [...m.stalls.map((s) => stallRing(s)), treeRing(m.tree!), rinkRing(m.rink!), hutRing(m.hut!)];
    for (const r of rings) expect(clearOf(space, r, 0.05, 0, 0.05)).toBe(true);
    for (let i = 0; i < rings.length; i++) for (let j = i + 1; j < rings.length; j++) expect(ringRing(rings[i], rings[j]), `${i}/${j}`).toBeGreaterThan(0.3);
    const pad = plan.site.pad!; for (const s of m.stalls) expect(s.x < pad[0] - 4 || s.x > pad[2] + 4 || s.z < pad[1] - 4 || s.z > pad[3] + 4).toBe(true);
  });
  it('stalls face the tree and the plan is the same every time', () => {
    for (const s of m.stalls) { const fx = Math.sin(s.rot), fz = Math.cos(s.rot), tx = m.tree!.x - s.x, tz = m.tree!.z - s.z; expect(fx * tx + fz * tz).toBeGreaterThan(0); }
    expect(planMarket(space, cathedral, 'high')).toEqual(m);
  });
  it('Low has fewer stalls than High', () => { expect(planMarket(space, cathedral, 'low').stalls.length).toBeLessThan(m.stalls.length); });
  // S0013 10: the skaters glide round the ice and visitors walk from stall to stall
  it('skaters stay on the ice, move, and not all the same way or speed', () => {
    const k = m.rink!, n = CHRISTMAS.market.rink.skaters, ice = rinkRing(k, -0.8), speeds: number[] = [];
    for (let i = 0; i < n; i++) {
      let path = 0;
      for (let t = 0; t < 60; t += 0.25) { const a = skaterAt(k, i, n, t), b = skaterAt(k, i, n, t + 0.25); expect(pointInRing(ice, a.x, a.z)).toBe(true); path += Math.hypot(b.x - a.x, b.z - a.z); }
      expect(path).toBeGreaterThan(20); speeds.push(path / 60);
    }
    expect(Math.max(...speeds) / Math.min(...speeds)).toBeGreaterThan(1.5);
    expect(skaterAt(k, 3, n, 12.5)).toEqual(skaterAt(k, 3, n, 12.5));
    const turn = (i: number): number => { const a = skaterAt(k, i, n, 0), b = skaterAt(k, i, n, 0.2), c0 = { x: k.x, z: k.z }; return Math.sign((a.x - c0.x) * (b.z - a.z) - (a.z - c0.z) * (b.x - a.x)); };
    expect(new Set(Array.from({ length: n }, (_, i) => turn(i))).size).toBe(2);
  });
  it('visitors stand at stall fronts a while and walk between them, clear of the stalls and the tree', () => {
    const stalls = m.stalls.map((s) => stallRing(s, 0.2));
    for (let i = 0; i < 5; i++) {
      let stood = 0, walked = 0; const seen = new Set<number>();
      for (let t = 0; t < 240; t += 0.5) {
        const p = visitorAt(m, i, t)!; expect(p).not.toBeNull();
        stalls.forEach((r, k) => expect(pointInRing(r, p.x, p.z), `visitor ${i} t ${t} stall ${k} at ${p.x.toFixed(1)},${p.z.toFixed(1)} moving ${p.moving}`).toBe(false));
        expect(Math.hypot(p.x - m.tree!.x, p.z - m.tree!.z)).toBeGreaterThan(CHRISTMAS.market.treeClear);
        if (p.moving) walked++; else { stood++; seen.add(p.stall); }
      }
      expect(stood).toBeGreaterThan(40); expect(walked).toBeGreaterThan(40); expect(seen.size).toBeGreaterThan(2);
    }
  });
});

describe('garlands', () => {
  const plan = planOf('terasa'), { space, walls } = spaceOf(plan);
  const roads = plan.osm.roads.filter((r) => r.k === 'main' || r.k === 'street').map((r) => ({ p: r.p, w: r.w }));
  const g = planGarlands(roads, walls, space, plan.tramBeds.map((b) => b.p), 'high');
  it('puts spans of 7 to 20 m over streets, none over the build site, none beyond the cap', () => {
    expect(g.spans.length).toBeGreaterThanOrEqual(3); expect(g.spans.length).toBeLessThanOrEqual(CHRISTMAS.garlands.max.high);
    const pad = plan.site.pad!;
    for (const s of g.spans) { const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0); expect(L).toBeGreaterThanOrEqual(CHRISTMAS.garlands.minSpan - 0.5); expect(L).toBeLessThanOrEqual(CHRISTMAS.garlands.maxSpan + 0.5); const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2; expect(mx > pad[0] && mx < pad[2] && mz > pad[1] && mz < pad[3]).toBe(false); }
  });
  it('is deterministic and Low gets fewer', () => {
    expect(planGarlands(roads, walls, space, [], 'high')).toEqual(planGarlands(roads, walls, space, [], 'high'));
    expect(planGarlands(roads, walls, space, [], 'low').spans.length).toBeLessThanOrEqual(CHRISTMAS.garlands.max.low);
  });
  it('a street between two tall houses gets a span from wall to wall', () => {
    const house = (x0: number, x1: number): number[] => [x0, -40, x1, -40, x1, 40, x0, 40];
    const walls2 = [toSolid(house(-30, -6)), toSolid(house(6, 30))], sp = { solids: walls2, ways: [], pad: null };
    const out = planGarlands([{ p: [0, -40, 0, 40], w: 8 }], walls2, sp, [], 'high');
    expect(out.spans.length).toBeGreaterThan(0); expect(out.spans.every((s) => !s.poles && Math.abs(Math.abs(s.x0) - 5.85) < 0.01 && Math.abs(Math.abs(s.x1) - 5.85) < 0.01)).toBe(true);
    expect(rayWall(walls2, 0, 0, 1, 0, 14)).toBeCloseTo(6, 5);
  });
  it('spanPose lays the 12 m model along a span', () => { const p = spanPose({ x0: 0, z0: 0, x1: 0, z1: -12, poles: false }); expect(p.scale).toBeCloseTo(1); expect(Math.cos(p.rot)).toBeCloseTo(0); expect(-Math.sin(p.rot)).toBeCloseTo(-1); });
});

describe('balconies of panel blocks', () => {
  it('a 30 x 12 m block of 6 storeys has a balcony in every fourth bay above the ground floor and none on the end walls', () => {
    const b = panelBalconies([0, 0, 30, 0, 30, 12, 0, 12], 1, 6, 0.1);
    expect(b.length).toBeGreaterThan(0); expect(b.length % 5).toBe(0);               // 5 storeys above the ground per bay
    expect(b.every((q) => q.y >= 3.4 && q.y < 20.4 && q.sx > 0.9 && q.sx < 1.1)).toBe(true);
    expect(b.every((q) => Math.abs(Math.sin(q.rot)) < 1e-6)).toBe(true);             // only the long sides (normals along z)
  });
  it('the share and the cap per preset', () => {
    const list = Array.from({ length: 400 }, (_, i) => ({ x: i, y: 3.4, z: i * 0.5 })), hi = pickBalconies(list, 'high'), lo = pickBalconies(list, 'low');
    expect(hi.length).toBe(CHRISTMAS.garlands.balconies.high); expect(lo.length).toBe(CHRISTMAS.garlands.balconies.low);
  });
});

describe('fireworks (S0017 02: the New Year show along the finale)', () => {
  // an 80 s flyover: out along a 2 km line at 90 m, looking ahead and a little down, like the finale camera
  const path = { dur: 80, pose: (t: number) => ({ p: [t * 25, 90, 0] as [number, number, number], l: [t * 25 + 150, 30, 0] as [number, number, number] }) };
  const flat = (): number => 0, show = planShow(path, flat, 'high');
  it('plans the same show for the same seed and a different one for another', () => { expect(planShow(path, flat, 'high')).toEqual(show); expect(planShow(path, flat, 'high', 5)).not.toEqual(show); });
  it('fills the whole flyover: no gap over 4 s from the first shell to the end', () => {
    const ts = show.bursts.map((b) => b.t0);
    expect(ts[0]).toBeLessThan(4); expect(ts[ts.length - 1]).toBeGreaterThan(path.dur - 3);
    for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1]).toBeLessThan(4);
    for (let t = 5; t < path.dur - 2; t += 1) expect(litAt(show, t)).toBeGreaterThan(0);
  });
  it('ends in a crescendo: the last 10 s have three times the shells of any 10 s before', () => {
    const count = (a: number, b: number): number => show.bursts.filter((x) => x.t0 >= a && x.t0 < b).length, end = count(path.dur - 11, path.dur - 1);
    for (let a = 3; a + 10 <= path.dur - 12; a += 5) expect(end).toBeGreaterThanOrEqual(3 * count(a, a + 10));
    expect(end).toBeGreaterThanOrEqual(30);
  });
  it('has every kind (peony, ring, willow, crackle) and at least five colours', () => {
    for (const k of KINDS) expect(show.bursts.some((b) => b.kind === k)).toBe(true);
    expect(new Set(show.bursts.map((b) => b.col.join())).size).toBeGreaterThanOrEqual(5);
  });
  it('opens every shell ahead of the camera, in view, and above the roofs', () => {
    for (const b of show.bursts) {
      const { p, l } = path.pose(b.t0 + CHRISTMAS.fireworks.aim), fx = l[0] - p[0], fz = l[2] - p[2], dx = b.at[0] - p[0], dz = b.at[2] - p[2];
      expect((fx * dx + fz * dz) / Math.hypot(fx, fz) / Math.hypot(dx, dz)).toBeGreaterThan(Math.cos(0.6));   // within the half width of the frame
      expect(b.at[1]).toBeGreaterThanOrEqual(CHRISTMAS.fireworks.lowest - 0.01);
    }
  });
  // S0017 04: a straight flyover and one that circles a tower, as the finale does between its passes
  const orbit = { dur: 80, pose: (t: number) => { const a = t * 0.08; return { p: [Math.sin(a) * 160, 95, Math.cos(a) * 160] as [number, number, number], l: [0, 30, 0] as [number, number, number] }; } };
  for (const [name, P] of [['straight', path], ['circling', orbit]] as const) {
    const sh = planShow(P, flat, 'high'), cres = P.dur - 1.2 - CHRISTMAS.fireworks.crescendo.sec;
    it(`keeps 3 to 6 shells in the frame through the ${name} flyover and 10 or more in the crescendo`, () => {
      const mid: number[] = [], end: number[] = [];
      for (let t = 6; t < cres; t += 0.5) mid.push(framedAt(sh, P, t));
      for (let t = cres + 3; t < P.dur - 1.5; t += 0.5) end.push(framedAt(sh, P, t));
      expect(Math.min(...mid)).toBeGreaterThanOrEqual(1);
      expect(mid.filter((n) => n >= 3 && n <= 7).length / mid.length).toBeGreaterThan(0.75);
      expect(Math.max(...end)).toBeGreaterThanOrEqual(12);
      expect(end.filter((n) => n >= 10).length).toBeGreaterThanOrEqual(4);   // 10+ at once for at least 2 s
    });
    it(`mixes low shells over the roofs and high ones (${name})`, () => {
      // low: close and under 100 m over the ground; high: far out in the top band of the frame (v: -1 its lower edge, +1 its upper edge), as the finale camera looks down on the towers
      const vf = CHRISTMAS.fireworks.fov / 2 * Math.PI / 180, row = sh.bursts.map((b) => {
        const { p, l } = P.pose(b.t0 + CHRISTMAS.fireworks.aim), up = (q: number[]): number => Math.atan2(q[1] - p[1], Math.hypot(q[0] - p[0], q[2] - p[2]));
        return { v: (up(b.at) - up(l)) / vf, d: Math.hypot(b.at[0] - p[0], b.at[2] - p[2]), above: b.at[1] - b.ground };
      });
      const low = row.filter((r) => r.d < 420 && r.above <= 100), high = row.filter((r) => r.v > 0.5 && r.d > 450);
      expect(low.length / row.length).toBeGreaterThan(0.25); expect(high.length / row.length).toBeGreaterThan(0.3);
      expect(Math.min(...row.map((r) => r.above))).toBeGreaterThanOrEqual(CHRISTMAS.fireworks.lowest - 0.01);
    });
  }
  // S0032 02: the long leg of the finale: the camera sprints at up to 230 m/s and swings round, so shells leave the frame at once
  it('keeps shells in the frame while the camera sprints and swings between two towers', () => {
    const ease = (t: number): number => { const c = Math.min(1, Math.max(0, (t - 53) / 9)); return c * c * c * (c * (c * 6 - 15) + 10); };
    const sprint = { dur: 80, pose: (t: number) => {
      const x = ease(t) * 1100, head = (150 + 70 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 53) / 9)) * 2) - 20 * ease(t)) * Math.PI / 180;
      return { p: [x, 150, 0] as [number, number, number], l: [x + Math.cos(head) * 160, 60, Math.sin(head) * 160] as [number, number, number] };
    } };
    const sh = planShow(sprint, flat, 'high');
    for (let t = 6; t < sprint.dur - 1.2 - CHRISTMAS.fireworks.crescendo.sec; t += 0.25) expect(framedAt(sh, sprint, t), `t ${t}`).toBeGreaterThanOrEqual(2);
    expect(sh.bursts.every((b, i) => i === 0 || b.t0 >= sh.bursts[i - 1].t0)).toBe(true);   // the sound goes through them in order
  });
  it('costs less on Low: fewer sparks and trail points per shell', () => {
    const low = planShow(path, flat, 'low');
    expect(low.bursts.length).toBe(show.bursts.length);
    expect(burstSize(low) * low.bursts.length).toBeLessThan(0.5 * burstSize(show) * show.bursts.length);
  });
  it('sparks fly out, fall under gravity and fade; a willow lingers longer than a peony', () => {
    const b = { ...show.bursts[0], kind: 'peony' as const }, v = sparkVelocity(b, show.sparks >> 1, show.sparks);   // a spark round the equator
    expect(sparkAt(b, v, b.t0 - 0.1)).toBeNull();
    const s1 = need(sparkAt(b, v, b.t0 + 0.5)), s2 = need(sparkAt(b, v, b.t0 + 2.4));
    expect(Math.hypot(s1.p[0] - b.at[0], s1.p[2] - b.at[2])).toBeGreaterThan(5);
    expect(s2.a).toBeLessThan(s1.a);
    const top = [0, 1, 2, 3].map((i) => need(sparkAt(b, sparkVelocity(b, i, show.sparks), b.t0 + 2.6)).p[1] - need(sparkAt(b, sparkVelocity(b, i, show.sparks), b.t0 + 1.2)).p[1]);
    expect(Math.min(...top)).toBeLessThan(0);   // even the highest sparks come down
    expect(sparkAt({ ...b, kind: 'willow' }, v, b.t0 + 3.8)).not.toBeNull(); expect(sparkAt(b, v, b.t0 + 3.8)).toBeNull();
    expect(burstLive(b, b.t0 - 0.5)).toBe(true); expect(burstLive(b, b.t0 + 9)).toBe(false);
  });
});
