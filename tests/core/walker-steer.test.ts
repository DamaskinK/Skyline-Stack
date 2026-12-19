import { describe, expect, it } from 'vitest';
import {
  flipLaneLat,
  LANE_OFFSET,
  laneJitter,
  MIN_STATIC_SPEED_K,
  MIN_WALKER_SPEED_K,
  PLAZA_LANE_OFFSET,
  steerWalker,
} from '../../js/core/walker-steer.js';
import type { SteerNeighbor } from '../../js/core/walker-steer.js';

interface SimWalker {
  id: number;
  s: number;
  d: 1 | -1;
  baseLane: number;
  lat: number;
  speed: number;
  vx: number;
  vz: number;
  x: number;
  z: number;
  minSpeedK: number;
  minProgress: number;
}

const posOf = (w: SimWalker): [number, number] => {
  // East (+x) has right = +z; West (-x) has right = -z.
  return [w.s, w.d * (w.baseLane + w.lat)];
};

function makeWalker(id: number, s: number, d: 1 | -1, speed: number, baseLane = LANE_OFFSET): SimWalker {
  const w: SimWalker = {
    id, s, d, baseLane, lat: 0, speed, vx: d * speed, vz: 0, x: 0, z: 0, minSpeedK: 1, minProgress: 0,
  };
  [w.x, w.z] = posOf(w);
  return w;
}

function stepSim(
  walkers: SimWalker[],
  statics: { x: number; z: number }[],
  dt: number,
  maxTotal = 0.88,
  blocked?: (x: number, z: number) => boolean,
): { minDist: number; minStaticDist: number } {
  let minDist = Infinity;
  let minStaticDist = Infinity;

  // Snapshot before advancing so updates are order-independent within each step.
  const snap = walkers.map((w) => ({ ...w }));
  for (let i = 0; i < walkers.length; i++) {
    const w = walkers[i];
    const neighbors: SteerNeighbor[] = [];
    for (let j = 0; j < snap.length; j++) {
      if (j === i) continue;
      neighbors.push({ x: snap[j].x, z: snap[j].z, vx: snap[j].vx, vz: snap[j].vz });
    }
    for (const st of statics) {
      neighbors.push({ x: st.x, z: st.z, isStatic: true });
    }

    const res = steerWalker({
      x: w.x,
      z: w.z,
      hx: w.d,
      hz: 0,
      baseLane: w.baseLane,
      lat: w.lat,
      maxLat: 0.85,
      maxTotal,
      speed: w.speed,
      dt,
      neighbors,
      blocked,
      baseX: w.s,
      baseZ: 0,
    });

    if (res.speedK < w.minSpeedK) w.minSpeedK = res.speedK;
    const prevX = w.x, prevZ = w.z;
    const ds = w.d * w.speed * res.speedK * dt;
    w.s += ds;
    w.lat = res.lat;
    [w.x, w.z] = posOf(w);
    w.vx = (w.x - prevX) / dt;
    w.vz = (w.z - prevZ) / dt;
    w.minProgress += Math.abs(ds);
  }

  for (let i = 0; i < walkers.length; i++) {
    for (let j = i + 1; j < walkers.length; j++) {
      const d = Math.hypot(walkers[i].x - walkers[j].x, walkers[i].z - walkers[j].z);
      if (d < minDist) minDist = d;
    }
    for (const st of statics) {
      const d = Math.hypot(walkers[i].x - st.x, walkers[i].z - st.z);
      if (d < minStaticDist) minStaticDist = d;
    }
  }
  return { minDist, minStaticDist };
}

describe('walker-steer', () => {
  it('two head-on walkers pass cleanly without freezing or clipping (both right-lane and dead-center)', () => {
    for (const baseLane of [LANE_OFFSET, 0]) {
      const walkers = [
        makeWalker(1, -5, 1, 1.1, baseLane),
        makeWalker(2, 5, -1, 1.1, baseLane),
      ];
      const dt = 1 / 30;
      let minDist = Infinity;
      let stalledSteps = 0;
      for (let step = 0; step < Math.round(14 / dt); step++) {
        const r = stepSim(walkers, [], dt, 0.88);
        if (r.minDist < minDist) minDist = r.minDist;
        if (walkers.some((w) => Math.abs(w.vx) < 0.2)) stalledSteps++;
      }
      expect(walkers[0].s).toBeGreaterThan(5);
      expect(walkers[1].s).toBeLessThan(-5);
      expect(minDist).toBeGreaterThanOrEqual(0.5);
      expect(stalledSteps).toBe(0);
      expect(walkers[0].minSpeedK).toBeGreaterThanOrEqual(MIN_WALKER_SPEED_K);
      expect(walkers[1].minSpeedK).toBeGreaterThanOrEqual(MIN_WALKER_SPEED_K);
      // Both smoothly return to their preferred lane once clear.
      expect(Math.abs(walkers[0].lat)).toBeLessThan(0.05);
      expect(Math.abs(walkers[1].lat)).toBeLessThan(0.05);
    }
  });

  it('faster walker overtakes slower same-direction walker smoothly', () => {
    const fast = makeWalker(1, -4, 1, 1.35, LANE_OFFSET);
    const slow = makeWalker(2, 0, 1, 0.6, LANE_OFFSET);
    const walkers = [fast, slow];
    const dt = 1 / 30;
    let minDist = Infinity;
    let maxFastLat = 0;
    for (let step = 0; step < Math.round(20 / dt); step++) {
      const r = stepSim(walkers, [], dt, 0.88);
      if (r.minDist < minDist) minDist = r.minDist;
      maxFastLat = Math.max(maxFastLat, Math.abs(fast.lat));
    }
    expect(fast.s).toBeGreaterThan(slow.s + 3);
    expect(minDist).toBeGreaterThanOrEqual(0.5);
    expect(maxFastLat).toBeGreaterThan(0.45);
    expect(fast.minSpeedK).toBeGreaterThanOrEqual(MIN_WALKER_SPEED_K);
    expect(Math.abs(fast.lat)).toBeLessThan(0.1);
  });

  it('6-walker narrow-corridor crowd (3 eastbound, 3 westbound) clears cleanly with zero deadlocks over 20 s', () => {
    const walkers = [
      makeWalker(0, -6.0, 1, 1.15, LANE_OFFSET + laneJitter(0)),
      makeWalker(1, -4.4, 1, 0.95, LANE_OFFSET + laneJitter(1)),
      makeWalker(2, -2.8, 1, 0.85, LANE_OFFSET + laneJitter(2)),
      makeWalker(3, 2.8, -1, 0.9, LANE_OFFSET + laneJitter(3)),
      makeWalker(4, 4.4, -1, 1.05, LANE_OFFSET + laneJitter(4)),
      makeWalker(5, 6.0, -1, 1.2, LANE_OFFSET + laneJitter(5)),
    ];
    const dt = 1 / 30;
    let minDist = Infinity;
    for (let step = 0; step < Math.round(20 / dt); step++) {
      const r = stepSim(walkers, [], dt, 0.88);
      if (r.minDist < minDist) minDist = r.minDist;
    }
    for (const w of walkers) {
      expect(w.minSpeedK).toBeGreaterThanOrEqual(MIN_WALKER_SPEED_K);
      expect(w.minProgress).toBeGreaterThan(10);
      if (w.d === 1) expect(w.s).toBeGreaterThan(6);
      else expect(w.s).toBeLessThan(-6);
    }
    expect(minDist).toBeGreaterThanOrEqual(0.5);
  });

  it('walkers steer around a static standing person cleanly without freezing', () => {
    const walker = makeWalker(1, -4, 1, 1.05, LANE_OFFSET);
    const statics = [{ x: 0, z: LANE_OFFSET }];
    const dt = 1 / 30;
    let minStaticDist = Infinity;
    for (let step = 0; step < Math.round(10 / dt); step++) {
      const r = stepSim([walker], statics, dt, 0.88);
      if (r.minStaticDist < minStaticDist) minStaticDist = r.minStaticDist;
    }
    expect(walker.s).toBeGreaterThan(4);
    expect(minStaticDist).toBeGreaterThanOrEqual(0.5);
    expect(walker.minSpeedK).toBeGreaterThanOrEqual(MIN_STATIC_SPEED_K);
    expect(Math.abs(walker.lat)).toBeLessThan(0.05);
  });

  it('avoids blocked side when choosing overtake direction', () => {
    const walker = makeWalker(1, -3.5, 1, 1.0, 0.25);
    const statics = [{ x: 0, z: 0.25 }];
    // Left side (z < -0.1) is blocked (e.g. a fountain basin or site hoarding).
    const blocked = (_x: number, z: number): boolean => z < -0.1;
    const dt = 1 / 30;
    let everBlocked = false;
    for (let step = 0; step < Math.round(9 / dt); step++) {
      stepSim([walker], statics, dt, 1.15, blocked);
      if (blocked(walker.x, walker.z)) everBlocked = true;
    }
    expect(everBlocked).toBe(false);
    expect(walker.s).toBeGreaterThan(3.5);
  });

  it('flipLaneLat preserves physical world position when reversing direction and plaza offset keeps CW/CCW apart', () => {
    const baseLane = LANE_OFFSET + laneJitter(7);
    const oldLat = 0.22;
    const oldWorldZ = 1 * (baseLane + oldLat);
    const flipped = flipLaneLat(baseLane, oldLat, 0.85, 0.88);
    const newWorldZ = -1 * (baseLane + flipped);
    expect(newWorldZ).toBeCloseTo(oldWorldZ, 6);
    expect(PLAZA_LANE_OFFSET * 2).toBeGreaterThanOrEqual(0.9);
  });
});
