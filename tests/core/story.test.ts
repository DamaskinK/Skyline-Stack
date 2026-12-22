import { describe, it, expect } from 'vitest';
import { PLOT_ORDER, prologueDue, epilogueDue, sanitize, markSeen, replayed, startLine, endLine, flightLine, flightLineIndex, finaleDue, variantOf, endKey, FINALE_KEY, isSeen } from '../../js/core/story.js';
import { buildFinale, type Waypoint } from '../../js/core/finale-path.js';
import { STORY } from '../../js/config.js';
import { S } from '../../js/strings.js';

const fresh = sanitize(null);
describe('story rules', () => {
  it('stored state is made safe', () => {
    expect(sanitize(null).seen).toEqual([]);
    expect(sanitize({ v: 2, seen: ['a'] }).seen).toEqual([]);
    expect(sanitize({ v: 1, seen: ['a', 3, 'b'] }).seen).toEqual(['a', 'b']);
  });
  it('the five plots tell the arc in the order of the flights', () => { expect([...PLOT_ORDER]).toEqual(['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']); });
  it('a briefing shows once per plot, only in Kosice', () => {
    expect(startLine(fresh, 'kosice', 'juzna')?.key).toBe('start:juzna');
    expect(startLine(markSeen(fresh, 'start:juzna'), 'kosice', 'juzna')).toBeNull();
    expect(startLine(fresh, 'kosice', 'terasa')?.key).toBe('start:terasa');
    expect(startLine(fresh, 'prague', 'juzna')).toBeNull();
    expect(startLine(fresh, 'kosice', 'nowhere')).toBeNull();
  });
  it('the prologue plays once, before Terasa only; the epilogue once after a won cathedral run', () => {
    expect(prologueDue(fresh, 'kosice', 'terasa')).toBe(true);
    expect(prologueDue(fresh, 'kosice', 'juzna')).toBe(false);
    expect(prologueDue(markSeen(fresh, 'prologue'), 'kosice', 'terasa')).toBe(false);
    expect(epilogueDue(fresh, 'kosice', 'cathedral', true)).toBe(true);
    expect(epilogueDue(fresh, 'kosice', 'cathedral', false)).toBe(false);
    expect(epilogueDue(fresh, 'kosice', 'terasa', true)).toBe(false);
    expect(epilogueDue(markSeen(fresh, 'epilogue'), 'kosice', 'cathedral', true)).toBe(false);
  });
  it('the end line reacts to the result', () => {
    expect(variantOf({ counts: false, stars: 0 })).toBe('lost');
    expect(variantOf({ counts: true, stars: 1 })).toBe('one');
    expect(variantOf({ counts: true, stars: 2 })).toBe('two');
    expect(variantOf({ counts: true, stars: 3 })).toBe('three');
    expect(endLine(fresh, 'kosice', 'terasa', { counts: false, stars: 0, perfects: 20 })).toMatchObject({ variant: 'lost', note: false });
    expect(endLine(fresh, 'kosice', 'terasa', { counts: true, stars: 3, perfects: STORY.perfectNote })).toMatchObject({ variant: 'three', note: true });
    expect(endLine(fresh, 'kosice', 'terasa', { counts: true, stars: 1, perfects: STORY.perfectNote - 1 })).toMatchObject({ variant: 'one', note: false });
  });
  it('a lost line and a won line are separate: losing first does not hide the win', () => {
    const lost = endLine(fresh, 'kosice', 'juzna', { counts: false, stars: 0, perfects: 0 });
    const st = markSeen(fresh, lost!.key);
    expect(endLine(st, 'kosice', 'juzna', { counts: false, stars: 0, perfects: 0 })).toBeNull();
    expect(endLine(st, 'kosice', 'juzna', { counts: true, stars: 2, perfects: 0 })?.key).toBe(endKey('juzna', 'two'));
  });
  it('two stars and three stars share the won key: shown once', () => { expect(endKey('juzna', 'two')).toBe(endKey('juzna', 'three')); });
  it('a flight line shows once per arrival plot; the second line starts with the first reveal', () => {
    expect(flightLine(fresh, 'kosice', 'cathedral')?.key).toBe('fly:cathedral');
    expect(flightLine(markSeen(fresh, 'fly:cathedral'), 'kosice', 'cathedral')).toBeNull();
    const shots = [{ kind: 'liftoff' }, { kind: 'route' }, { kind: 'reveal' }, { kind: 'reveal' }, { kind: 'settle' }];
    expect([0, 1, 2, 3, 4].map((i) => flightLineIndex(shots, i))).toEqual([0, 0, 1, 1, 1]);
    expect(flightLineIndex([{ kind: 'route' }], 0)).toBe(0);
  });
  it('the finale runs once after a won cathedral run', () => {
    expect(finaleDue(fresh, 'kosice', 'cathedral', true)).toBe(true);
    expect(finaleDue(fresh, 'kosice', 'cathedral', false)).toBe(false);
    expect(finaleDue(fresh, 'kosice', 'juzna', true)).toBe(false);
    expect(finaleDue(markSeen(fresh, FINALE_KEY), 'kosice', 'cathedral', true)).toBe(false);
  });
  it('replay makes every line new again', () => { expect(isSeen(replayed(), 'start:juzna')).toBe(false); expect(replayed().seen).toEqual([]); });
  it('every plot has start, two flight subtitles and all four end lines, plus all three CC-BY credits', () => {
    for (const p of PLOT_ORDER) {
      expect(S.story.start[p]?.length).toBeGreaterThanOrEqual(2); expect(S.story.start[p]?.length).toBeLessThanOrEqual(5);
      for (const l of S.story.start[p]) expect(l.length).toBeGreaterThan(10);
      expect(S.story.fly[p]?.length).toBe(2);
      for (const l of S.story.fly[p]) expect(l.length).toBeGreaterThan(5);
      for (const v of ['lost', 'one', 'two', 'three'] as const) expect(S.story.end[p]?.[v]?.length).toBeGreaterThan(10);
    }
    expect(S.story.finale.length).toBeGreaterThanOrEqual(2);
    expect(S.story.prologue.length).toBe(3); expect(S.story.epilogue.length).toBe(2);
    const allCredits = S.story.credits.flatMap((c) => c.lines).join('\n');
    expect(allCredits).toContain('"Dvorak Polka" Kevin MacLeod (incompetech.com)');
    expect(allCredits).toContain('"Neon Laser Horizon" Kevin MacLeod (incompetech.com)');
    expect(allCredits).toContain('"City Ambiance (New York)" by knufds, https://freesound.org/s/345948, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)');
  });
});

describe('finale path', () => {
  const raw: Waypoint[] = [
    { p: [10, 60, 0], l: [0, 55, 0], w: 0 },
    { p: [400, 500, 900], l: [-300, 0, -500], w: 5 },
    { p: [-1500, 150, -700], l: [-1700, 60, -900], w: 6 },
    { p: [-300, 140, -200], l: [-420, 70, -260], w: 5 },
    { p: [10, 60, 0], l: [0, 55, 0], w: 5 },
  ];
  const wps = raw.map((w, i) => ({ ...w, w: i ? Math.hypot(w.p[0] - raw[i - 1].p[0], w.p[1] - raw[i - 1].p[1], w.p[2] - raw[i - 1].p[2]) : 0 }));   // legs weighted by their length, as the UI builds them
  const DUR = STORY.finaleSec, path = buildFinale(wps, DUR, () => 0, 60);
  it('starts at the first waypoint and ends at the last', () => {
    expect(path.pose(0).p).toEqual([10, 60, 0]);
    const e = path.pose(DUR).p; expect(Math.hypot(e[0] - 10, e[1] - 60, e[2])).toBeLessThan(1e-6);
  });
  it('stays finite and smooth, and keeps the minimum height over the ground', () => {
    const g = (x: number): number => Math.min(120, Math.max(0, (-x - 1000) * 0.2)), p2 = buildFinale(wps, DUR, g, 60);
    let prev = p2.pose(0).p, worst = 0;
    for (let t = 0.1; t <= DUR + 12; t += 0.1) {
      const q = p2.pose(t), d = Math.hypot(q.p[0] - prev[0], q.p[1] - prev[1], q.p[2] - prev[2]) / 0.1;
      worst = Math.max(worst, d); prev = q.p;
      expect(q.p.every(Number.isFinite) && q.l.every(Number.isFinite)).toBe(true);
      expect(q.p[1]).toBeGreaterThanOrEqual(g(q.p[0]) + 60 - 1e-9);
    }
    expect(worst).toBeLessThan(200);   // m/s
  });
  it('rests (speed zero) at every waypoint', () => {
    const sum = wps.reduce((a, w) => a + w.w, 0); let at = 0; for (let i = 1; i < wps.length - 1; i++) { at += wps[i].w / sum * DUR; const a = path.pose(at - 0.02).p, b = path.pose(at + 0.02).p; expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 0.04).toBeLessThan(25); }
  });
});

describe('finale camera look-up (S0032 02)', () => {
  it('raises the look in the middle of a leg that asks for it, not at its ends and not the camera', () => {
    const at = (lift?: number) => buildFinale([{ p: [0, 100, 0], l: [100, 30, 0], w: 0 }, { p: [1000, 100, 0], l: [1100, 30, 0], w: 1, lift }], 10, () => 0, 60);
    const a = at(), b = at(24);
    for (const t of [0, 10]) expect(b.pose(t)).toEqual(a.pose(t));
    expect(b.pose(5).p).toEqual(a.pose(5).p);
    expect(b.pose(5).l[1]).toBeCloseTo(a.pose(5).l[1] + 24);
  });
});
