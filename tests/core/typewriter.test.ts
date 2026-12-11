import { describe, it, expect } from 'vitest';
import { schedule, shownCount, pauseAfter, blips, blipPitch, type TypeTiming } from '../../js/core/typewriter.js';

const T: TypeTiming = { cps: 50, pauseComma: 100, pauseEnd: 300, pauseSoft: 150 };

describe('typewriter timing', () => {
  it('shows one character per 1000/cps ms and all of them at the end', () => {
    const s = schedule('abcd', T);
    expect(shownCount(s, 0)).toBe(1); expect(shownCount(s, 19)).toBe(1); expect(shownCount(s, 20)).toBe(2); expect(shownCount(s, 79)).toBe(4);
    expect(shownCount(s, s.total)).toBe(4); expect(shownCount(s, 1e6)).toBe(4);
  });
  it('pauses after a comma and a full stop but not inside a number or an ellipsis', () => {
    expect(pauseAfter(',', ' ', T)).toBe(100); expect(pauseAfter('.', ' ', T)).toBe(300); expect(pauseAfter('!', undefined, T)).toBe(300);
    expect(pauseAfter('.', '5', T)).toBe(0); expect(pauseAfter('.', '.', T)).toBe(0); expect(pauseAfter('a', ' ', T)).toBe(0);
    const s = schedule('a, b', T); expect(s.starts[3] - s.starts[2]).toBeCloseTo(20, 5); expect(s.starts[2] - s.starts[1]).toBeCloseTo(20 + 100, 5);
  });
  it('is monotonic and an empty line is done at once', () => {
    const s = schedule('Hello there. Fine, thanks!', T);
    for (let i = 1; i < s.starts.length; i++) expect(s.starts[i]).toBeGreaterThan(s.starts[i - 1]);
    expect(shownCount(schedule('', T), 0)).toBe(0);
  });
  it('blips sound on every 2nd letter, never on spaces or marks', () => {
    const text = 'ab, cd.';
    const v = [...text].map((_, i) => blips(text, i, 2));
    expect(v).toEqual([true, false, false, false, true, false, false]);
    expect(blips(text, 99, 2)).toBe(false);
  });
  it('the pitch of a letter is fixed, varies between letters and stays inside the spread', () => {
    expect(blipPitch('a', 0.2)).toBe(blipPitch('A', 0.2));
    const ps = new Set([...'abcdefgh'].map((c) => blipPitch(c, 0.2))); expect(ps.size).toBeGreaterThan(3);
    for (const p of ps) { expect(p).toBeGreaterThanOrEqual(0.8); expect(p).toBeLessThanOrEqual(1.2); }
  });
});
