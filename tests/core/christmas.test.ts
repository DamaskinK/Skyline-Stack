// Christmas Kosice (S0006 14): the date rule and the setting, the plan of the market on the real cathedral plot (clear of traffic and the build site, deterministic),
// garlands on the streets of a plot, the balcony bays, and the fireworks as a function of time.
import { describe, expect, it } from 'vitest';
import { inSeason, parseFlag, xmasActive, sanitizeMode, planMarket, planGarlands, panelBalconies, pickBalconies, spaceOf, clearOf, stallRing, rinkRing, hutRing, treeRing, rayWall, toSolid, spanPose, skaterAt, visitorAt } from '../../js/core/christmas.js';
import { planBursts, fillBurst, burstSize, burstLive } from '../../js/core/fireworks.js';
import { CHRISTMAS } from '../../js/config.js';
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

describe('fireworks', () => {
  const bursts = planBursts(0, 0, 0);
  it('plans the same show for the same seed and a different one for another', () => { expect(planBursts(0, 0, 0)).toEqual(bursts); expect(planBursts(0, 0, 0, 5)).not.toEqual(bursts); expect(bursts.length).toBe(CHRISTMAS.fireworks.bursts); });
  it('bursts stay inside the ring and height band', () => {
    for (const b of bursts) { const r = Math.hypot(b.x, b.z); expect(r).toBeGreaterThanOrEqual(CHRISTMAS.fireworks.distMin - 1); expect(r).toBeLessThanOrEqual(CHRISTMAS.fireworks.distMax + 1); expect(b.y).toBeGreaterThanOrEqual(CHRISTMAS.fireworks.heightMin); expect(b.y).toBeLessThanOrEqual(CHRISTMAS.fireworks.heightMax); }
  });
  it('sparks are lit during a burst, dark before and after, and the same at the same time', () => {
    const b = bursts[0], n = burstSize(), lit = (t: number): number => { const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); fillBurst(b, t, pos, col, 0); let k = 0; for (let i = 0; i < n; i++) if (col[i * 3] + col[i * 3 + 1] + col[i * 3 + 2] > 0.02) k++; return k; };
    expect(burstLive(b, b.t0 + 1)).toBe(true); expect(burstLive(b, b.t0 + 99)).toBe(false);
    expect(lit(b.t0 + 1)).toBeGreaterThan(CHRISTMAS.fireworks.sparks * 0.8); expect(lit(b.t0 + CHRISTMAS.fireworks.life + 1)).toBe(0); expect(lit(b.t0 - 30)).toBe(0); expect(lit(b.t0 - 0.4)).toBe(1);   // only the rocket climbs
    const a = new Float32Array(n * 3), c = new Float32Array(n * 3), a2 = new Float32Array(n * 3), c2 = new Float32Array(n * 3); fillBurst(b, b.t0 + 1.3, a, c, 0); fillBurst(b, b.t0 + 1.3, a2, c2, 0); expect(a).toEqual(a2);
  });
  it('sparks fall under gravity: later is lower than a ballistic line', () => {
    const b = { ...bursts[0], shape: 'ball' as const }, n = burstSize(), p1 = new Float32Array(n * 3), p2 = new Float32Array(n * 3), c = new Float32Array(n * 3);
    fillBurst(b, b.t0 + 1, p1, c, 0); fillBurst(b, b.t0 + 3, p2, c, 0);
    let mean1 = 0, mean2 = 0; for (let i = 1; i < n; i++) { mean1 += p1[i * 3 + 1]; mean2 += p2[i * 3 + 1]; } expect(mean2 / (n - 1)).toBeLessThan(mean1 / (n - 1));
  });
});
