// A cyclist holds the handlebar (S0006 43): hands within 3 cm of the grips, elbow bent, bones keep their length.
import { describe, expect, it } from 'vitest';
import { armPose, FORE, gripOf, shoulderOf, UPPER } from '../../js/core/rider-pose.js';

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('rider arms', () => {
  for (const scale of [0.9, 1, 1.05, 1.1]) for (const side of [-1, 1]) {
    it(`hand on the grip, scale ${scale}, side ${side}`, () => {
      const s = shoulderOf(side, scale), g = gripOf(side), { elbow, hand } = armPose(s, g, [side * 0.5, -1, -0.2]);
      expect(dist(hand, g)).toBeLessThan(0.03);
      expect(dist(s, elbow)).toBeCloseTo(UPPER, 3);
      expect(dist(elbow, hand)).toBeCloseTo(FORE, 3);
      expect(elbow[1]).toBeLessThan(s[1]);                 // the elbow hangs below the shoulder line
    });
  }
  it('is deterministic', () => { expect(armPose(shoulderOf(1), gripOf(1))).toEqual(armPose(shoulderOf(1), gripOf(1))); });
});
