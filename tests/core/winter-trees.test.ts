import { describe, it, expect } from 'vitest';
import { winterPick, winterUsesLod, winterShown, winterView, WINTER_FESTIVE } from '../../js/core/winter-trees.js';
import { WINTER_TREES } from '../../js/config.js';

// a park all round the site: a tree every 9 m out to 200 m, none on the pad
const park: [number, number][] = [];
for (let x = -200; x <= 200; x += 9) for (let z = -200; z <= 200; z += 9) if (Math.hypot(x, z) > 20) park.push([x + Math.sin(z) * 2, z + Math.cos(x) * 2]);
const decorated = (v: string[]): [number, number][] => park.filter((_, i) => v[i] === WINTER_FESTIVE);
const VIEWS = [-95, 195, 120, -125, 0].map((yaw) => ({ yaw, scale: 1 }));

describe('winter trees', () => {
  it('is deterministic', () => { expect(winterPick(park, VIEWS[0])).toEqual(winterPick(park, VIEWS[0])); });
  it('has plain firs most, bare trees second, decorated few', () => {
    const v = winterPick(park, VIEWS[0]), n = (p: string) => v.filter((s) => s.startsWith(p)).length;
    expect(n('spruce')).toBeGreaterThan(n('bare')); expect(n('bare')).toBeGreaterThan(n('festive') * 3); expect(n('festive')).toBeGreaterThan(3);
  });
  it('puts 2 or 3 decorated trees in the play view of every site', () => {
    for (const view of VIEWS) {
      const { inFrame } = winterView(view), seen = decorated(winterPick(park, view)).filter(([x, z]) => inFrame(x, z)).length;
      expect(seen).toBeGreaterThanOrEqual(2); expect(seen).toBeLessThanOrEqual(3);
    }
  });
  it('never puts two decorated trees side by side', () => {
    for (const view of VIEWS) {
      const d = decorated(winterPick(park, view));
      for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) expect(Math.hypot(d[i][0] - d[j][0], d[i][1] - d[j][1])).toBeGreaterThanOrEqual(WINTER_TREES.gap / 2);
    }
  });
  it('decorates only trees the camera can see: a wall in front hides them', () => {
    const view = VIEWS[4], { eye, inFrame, seen } = winterView(view);
    // a tall wall across the middle of the frame, between the camera and the far half of it
    const wall = { p: [-12, -12, 12, -12, 12, 12, -12, 12], h: 60 }, blocked = winterView({ ...view, walls: [wall] });
    const hidden = park.filter(([x, z]) => inFrame(x, z) && seen(x, z) && !blocked.seen(x, z));
    expect(hidden.length).toBeGreaterThan(0); expect(eye[1]).toBeGreaterThan(10);
    for (const [x, z] of decorated(winterPick(park, { ...view, walls: [wall] })).filter(([x, z]) => inFrame(x, z))) expect(blocked.seen(x, z)).toBe(true);
  });
  it('still decorates two when only a few trees are in view and they stand close', () => {
    const few: [number, number][] = [[25, 25], [31, 27], [37, 29], [-150, -150]], v = winterPick(few, { yaw: 0, scale: 1 });
    expect(v.slice(0, 3).filter((s) => s === WINTER_FESTIVE).length).toBe(2);
  });
  it('uses the lod far away and on Low', () => {
    expect(winterUsesLod(10, 10, false)).toBe(false); expect(winterUsesLod(200, 0, false)).toBe(true); expect(winterUsesLod(10, 10, true)).toBe(true);
  });
  it('swaps with hysteresis only in Christmas mode', () => {
    expect(winterShown(0.15, false, true)).toBe(false);
    expect(winterShown(0.15, true, true)).toBe(true);
    expect(winterShown(0.25, false, true)).toBe(true);
    expect(winterShown(0.05, true, true)).toBe(false);
    expect(winterShown(0.25, false, false)).toBe(false);
    expect(winterShown(1.0, false, false)).toBe(false);
    expect(winterShown(0.85, true, false)).toBe(false);
    expect(winterShown(1.0, false)).toBe(false);
  });
});
