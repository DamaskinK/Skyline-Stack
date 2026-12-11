import { describe, it, expect } from 'vitest';
import { ARM_FORE, ARM_UPPER, aimDepth, lookSplit, rayAngleDeg, solvePointArm, type V3 } from '../../js/core/foreman-pose.js';

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('foreman pointing IK math', () => {
  it('keeps upper arm and forearm bone lengths exact across all screen directions', () => {
    const shoulder: V3 = [-0.205, 1.328, 0];
    const pole: V3 = [-0.55, -0.85, -0.35];
    const targets: V3[] = [
      [2.8, 0.9, 1.4],    // far right low (stability/anchor)
      [2.8, 2.2, 1.4],    // far right high (lives)
      [-1.3, 0.4, 0.6],   // left low (wind)
      [-1.1, 2.1, 0.7],   // left high (residents)
      [0.1, 1.6, 0.8],    // center (block/marker)
    ];
    for (const t of targets) {
      const sol = solvePointArm(shoulder, t, pole);
      expect(dist(shoulder, sol.elbow)).toBeCloseTo(ARM_UPPER, 4);
      expect(dist(sol.elbow, sol.wrist)).toBeCloseTo(ARM_FORE, 4);
      // hand ray aims straight at the 3D target point
      const toT = [t[0] - sol.wrist[0], t[1] - sol.wrist[1], t[2] - sol.wrist[2]] as V3;
      const toTLen = Math.hypot(...toT);
      expect(dot(sol.dirHand, [toT[0] / toTLen, toT[1] / toTLen, toT[2] / toTLen])).toBeCloseTo(1, 5);
    }
  });

  it('recomputes hand direction cleanly even when wrist is pushed forward to clear the chest', () => {
    const shoulder: V3 = [-0.205, 1.328, 0];
    const aim: V3 = [2.5, 1.2, 0.4];
    const sol = solvePointArm(shoulder, aim, [-0.55, -0.85, -0.35], 0.91, (w) => [w[0], w[1], Math.max(0.28, w[2])]);
    expect(sol.wrist[2]).toBeGreaterThanOrEqual(0.28);
    expect(dist(shoulder, sol.elbow)).toBeCloseTo(ARM_UPPER, 4);
    expect(dist(sol.elbow, sol.wrist)).toBeCloseTo(ARM_FORE, 4);
    const toT = [aim[0] - sol.wrist[0], aim[1] - sol.wrist[1], aim[2] - sol.wrist[2]] as V3;
    const n = Math.hypot(...toT);
    expect(dot(sol.dirHand, [toT[0] / n, toT[1] / n, toT[2] / n])).toBeCloseTo(1, 5);
  });

  it('gives deeper aim plane for across-chest reaches than left-side reaches', () => {
    expect(aimDepth(3.5, -0.3)).toBeGreaterThan(aimDepth(-1.2, -0.3));
    expect(aimDepth(0, 0)).toBeGreaterThan(0.3);
  });

  it('clamps torso/head/eye look angles smoothly', () => {
    const r = lookSplit(4, 2, 1);
    expect(r.bodyTurnOffset).toBeGreaterThan(0);
    expect(r.headYaw).toBeGreaterThan(0);
    expect(r.headPitch).toBeLessThan(0);   // looking up => negative X pitch
    expect(Math.abs(r.eyeShiftX)).toBeLessThanOrEqual(0.0056);
    expect(Math.abs(r.eyeShiftY)).toBeLessThanOrEqual(0.0046);
  });

  it('measures 2D finger ray angular error accurately', () => {
    expect(rayAngleDeg({ x: 100, y: 100 }, { x: 150, y: 100 }, { x: 300, y: 100 })).toBeCloseTo(0, 5);
    expect(rayAngleDeg({ x: 100, y: 100 }, { x: 150, y: 100 }, { x: 100, y: 200 })).toBeCloseTo(90, 5);
    expect(rayAngleDeg({ x: 100, y: 100 }, { x: 100, y: 100 }, { x: 200, y: 200 })).toBe(180);
  });
});
