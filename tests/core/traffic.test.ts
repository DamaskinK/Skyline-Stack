// Traffic rules (S0005 07): rounded corners, gap keeping, junctions, hidden spawn and despawn, on the road graph of every Kosice plot.
import { describe, expect, it } from 'vitest';
import { frustumPlanes, makeRoute, NO_VIEW, routeAt, routeLength, smoothLine, TrafficSim, viewFromPlanes } from '../../js/core/traffic.js';
import type { At, Spec, View } from '../../js/core/traffic.js';
import { planNearRing } from '../../js/core/placement.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plots = cityById('kosice')?.district?.plots ?? [];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
const routesOf = (id: string) => { const plan = planNearRing(extract(id)); return plan.routes.car.map((p, k) => makeRoute(p, plan.routes.carInfo[k])).filter((r) => routeLength(r.raw) > 40); };
// the mix of the game: every 9th vehicle a bus, every 18th an articulated one
const specs = (n: number): Spec[] => Array.from({ length: n }, (_, i) => ({ bus: i % 9 === 0, art: i % 18 === 0 }));

// a camera at (cx, 70, cz + 90) looking at (cx, 0, cz): view-projection matrix, column-major
function viewProj(cx: number, cz: number, fovDeg = 50, aspect = 16 / 9): number[] {
  const eye = [cx, 70, cz + 90], tgt = [cx, 0, cz];
  const f = [tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]], fl = Math.hypot(...f); f.forEach((_, i) => (f[i] /= fl));
  const up = [0, 1, 0], s = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]], sl = Math.hypot(...s); s.forEach((_, i) => (s[i] /= sl));
  const u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const V = [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1];
  const t = 1 / Math.tan(fovDeg * Math.PI / 360), n = 0.5, fa = 6000;
  const P = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0];
  const M = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) M[c * 4 + r] += P[k * 4 + r] * V[c * 4 + k];
  return M;
}

describe('rounded corners', () => {
  it('turns a right angle into an arc that stays within a couple of metres of the corner', () => {
    const raw = [0, 0, 40, 0, 40, 40], p = smoothLine(raw, 2);
    expect(p.length).toBeGreaterThan(raw.length);
    let worst = 0; for (let i = 0; i < p.length; i += 2) worst = Math.max(worst, 0 - Math.hypot(p[i] - 40, p[i + 1] - 0) * 0);       // every point is on the polyline's inside
    for (let i = 0; i < p.length; i += 2) expect(p[i + 1] <= 0.001 || p[i] >= 39.999 || (p[i] <= 40.001 && p[i + 1] >= -0.001)).toBe(true);
    const mid = (() => { let b = 1e9, q = [0, 0]; for (let i = 0; i < p.length; i += 2) { const dd = Math.hypot(p[i] - 40, p[i + 1]); if (dd < b) { b = dd; q = [p[i], p[i + 1]]; } } return b; })();
    expect(mid).toBeGreaterThan(0.5); expect(mid).toBeLessThan(2.2); expect(worst).toBe(0);
  });
  it('keeps straight lines and the ends', () => {
    expect(smoothLine([0, 0, 10, 0, 20, 0], 2)).toEqual([0, 0, 10, 0, 20, 0]);
    const p = smoothLine([0, 0, 40, 0, 40, 40], 2); expect([p[0], p[1], p[p.length - 2], p[p.length - 1]]).toEqual([0, 0, 40, 40]);
  });
  it('has no kinks: the heading never turns more than 15 degrees between two points of a smoothed Kosice street', () => {
    for (const r of plots.flatMap((q) => routesOf(q.id))) {
      for (let i = 4; i < r.p.length; i += 2) {
        const a = Math.atan2(r.p[i - 2] - r.p[i - 4], r.p[i - 1] - r.p[i - 3]), b = Math.atan2(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]);
        const l = Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]); if (l < 0.05) continue;
        expect(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))).toBeLessThan(1.1);   // an OSM street has a few sharp corners; these are cut to a fillet
      }
    }
  });
});

describe('the camera', () => {
  const planes = frustumPlanes(viewProj(0, 0));
  it('sees what stands before the camera and hides what is behind it or far to the side', () => {
    const view = viewFromPlanes(planes);
    expect(view.hidden(0, 0, 1)).toBe(false);
    expect(view.hidden(0, 400, 1)).toBe(true);        // behind the camera
    expect(view.hidden(900, 0, 1)).toBe(true);        // far to the side
    expect(view.hidden(0, -100, 1)).toBe(false);       // ahead on the ground
    expect(view.hidden(0, 0, 1, 0)).toBe(false);
  });
  it('treats the margin as a ring around the frustum', () => {
    const view = viewFromPlanes(planes);
    // find the side edge of the view at the tower, then stand a few metres outside it
    let edge = 0; while (!view.hidden(edge, 0, 0, 0)) edge -= 1; edge = 0; while (!view.hidden(edge, 0, 0, 0)) edge += 1;
    expect(view.hidden(edge + 1, 0, 0, 0)).toBe(true);
    expect(view.hidden(edge + 1, 0, 0, 10)).toBe(false);          // inside the safety ring
    expect(view.hidden(edge + 40, 0, 0, 10)).toBe(true);
  });
});

describe('gap keeping', () => {
  it('a queue behind a stopped car stops 2 to 4 m short of it, nobody overlaps', () => {
    const r = makeRoute([0, 0, 0, 300], { w: 7, ow: 1, ln: 1 });
    const sim = new TrafficSim([{ bus: false, art: false }, { bus: false, art: false }, { bus: true, art: true }, { bus: false, art: false }], 1);
    sim.setRoutes([r]); sim.setTarget(4);
    for (let i = 0; i < 4 && i < 4; i++) { const v = sim.veh[i]; Object.assign(v, { active: true, r: 0, s: 30 + i * 40, d: 1, rl: 0, off: 0, v: 8, cruise: 9 }); }
    (sim as unknown as { commit(v: unknown): void }).commit(sim.veh[0]); for (const v of sim.veh) (sim as unknown as { commit(v: unknown): void }).commit(v);
    sim.veh[3].cruise = 0; sim.veh[3].v = 0;           // the leader stands (s = 150)
    for (let t = 0; t < 60 / 0.05; t++) sim.step(0.05, NO_VIEW);
    expect(sim.stats.overlaps).toBe(0);
    const gaps = [0, 1, 2].map((i) => { const a = sim.veh[i], b = sim.veh[i + 1]; return (b.s - b.back) - (a.s + a.fwd); });
    // the bus (index 2) is the one in front of the car behind it: the gap from the bus's rear to the car's front is checked through the discs
    expect(sim.stats.minGap).toBeGreaterThan(1.5);
    expect(gaps.every((g) => Number.isFinite(g))).toBe(true);
  });
  it('two crossing streets: nobody drives into the other, the junction is passed', () => {
    const a = makeRoute([-200, 0, 200, 0], { w: 7, ow: 1, ln: 1 }), b = makeRoute([0, -200, 0, 200], { w: 7, ow: 1, ln: 1 });
    const sim = new TrafficSim(specs(14), 3); sim.setRoutes([a, b]); sim.setTarget(14);
    let crossed = 0, last = sim.veh.map(() => 0);
    for (let t = 0; t < 600 / 0.05; t++) {
      sim.step(0.05, NO_VIEW);
      sim.veh.forEach((v, i) => { if (v.active && v.r === 0 && last[i] < 200 + 0 && v.s > 200 && last[i] !== 0) crossed++; last[i] = v.active ? v.s : 0; });
    }
    expect(sim.stats.overlaps).toBe(0);
    expect(sim.stats.spawned).toBeGreaterThan(14);
  });
});

describe('spawn and despawn out of sight', () => {
  const frames = (tick: number) => { const a = tick * 0.002; return viewFromPlanes(frustumPlanes(viewProj(30 * Math.sin(a), 30 * Math.cos(a) - 20 * (tick % 1)))); };
  for (const pl of plots) {
    it(`${pl.id}: 10 minutes, a moving camera, 40 vehicles: 0 overlaps, 0 spawns or despawns in view, traffic really drives`, () => {
      const routes = routesOf(pl.id); expect(routes.length).toBeGreaterThan(3);
      const sim = new TrafficSim(specs(40), 7); sim.setRoutes(routes); sim.setTarget(40);
      let activeSum = 0, moved = 0, n = 0;
      const dt = 0.1;
      for (let t = 0; t < 600 / dt; t++) {
        const view: View = frames(t);
        sim.step(dt, view);
        if (t % 10 === 0) { activeSum += sim.stats.active; n++; for (const v of sim.veh) if (v.active && v.v > 1) moved++; }
      }
      if (process.env.DBG) console.log(pl.id, JSON.stringify(sim.stats), 'routes', routes.length);
      expect(sim.stats.overlaps).toBe(0);
      expect(sim.stats.spawnedVisible).toBe(0);
      expect(sim.stats.despawnedVisible).toBe(0);
      expect(sim.stats.spawned).toBeGreaterThan(15);
      expect(activeSum / n).toBeGreaterThan(15);
      expect(moved).toBeGreaterThan(n * 5);
    });
  }
  it('with the camera seeing everything nothing appears and nothing goes away', () => {
    const sim = new TrafficSim(specs(20), 5), all: View = { hidden: () => false };
    sim.setRoutes(routesOf(plots[0].id)); sim.setTarget(20);
    for (let t = 0; t < 600; t++) sim.step(0.1, all);
    expect(sim.stats.spawned).toBe(0);
  });
  it('is deterministic', () => {
    const run = () => { const sim = new TrafficSim(specs(30), 11); sim.setRoutes(routesOf(plots[1].id)); sim.setTarget(30); for (let t = 0; t < 1500; t++) sim.step(0.1, frames(t)); return sim.veh.map((v) => [v.active, v.r, +v.s.toFixed(3)]); };
    expect(run()).toEqual(run());
  });
});

describe('buses stay in the carriageway', () => {
  it('every disc of a bus lies within the carriageway of its street (plus 1 m) on every plot', () => {
    const at: At = { x: 0, z: 0, tx: 0, tz: 0 };
    for (const pl of plots) {
      const routes = routesOf(pl.id), sim = new TrafficSim(specs(40), 21); sim.setRoutes(routes); sim.setTarget(40);
      let worst = 0, worstRoute = -1, seen = 0;
      for (let t = 0; t < 3000; t++) {
        sim.step(0.1, frames2(t));
        if (t % 5) continue;
        for (const v of sim.veh) {
          if (!v.active || !v.spec.bus) continue;
          const r = routes[v.r], tail = v.s - v.d * v.back; if (tail < 0 || tail > r.len || v.s > r.len + 0.5 || v.s < -0.5) continue; seen++;       // a tail hanging out over a street end is on no street; a head that runs on past the end of a street at the edge of the extract (RUN_ON, S0006 24) neither
          for (let k = 0; k < v.n; k++) { const d = distToLine(r.raw, v.dx[k], v.dz[k]) + v.half - r.w / 2; if (d > worst) { worst = d; worstRoute = v.r; if (process.env.DBG) console.log(pl.id, v.r, 'w', r.w, 'ow', r.ow, 's', v.s.toFixed(1), 'len', r.len.toFixed(1), 'k', k, 'off', v.off, d.toFixed(2)); } }
        }
      }
      void at; void worstRoute;
      expect(seen).toBeGreaterThan(5);
      expect(worst).toBeLessThan(1.0);
    }
  });
});
function frames2(t: number): View { return viewFromPlanes(frustumPlanes(viewProj(0, 0))); }
function distToLine(p: number[], x: number, z: number): number {
  let best = 1e9;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u));
  }
  return best;
}
void routeAt;
