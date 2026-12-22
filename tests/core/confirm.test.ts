import { describe, it, expect } from 'vitest';
import { runAtStake, scoreAtStake, customAtStake } from '../../js/core/confirm.js';
import { PRESETS } from '../../js/core/gfx.js';

describe('nothing is lost without a question (S0032 01)', () => {
  it('a run is at stake only while it is played and has a floor', () => {
    expect(runAtStake('play', 1)).toBe(true);
    expect(runAtStake('play', 0)).toBe(false);
    expect(runAtStake('play', undefined)).toBe(false);
    expect(runAtStake('over', 8)).toBe(false);
    expect(runAtStake('menu', 8)).toBe(false);
  });
  it('a score is at stake on an Endless result that was not saved', () => {
    expect(scoreAtStake(true, false, 120)).toBe(true);
    expect(scoreAtStake(true, true, 120)).toBe(false);
    expect(scoreAtStake(false, false, 120)).toBe(false);   // a level has no high-score form
    expect(scoreAtStake(true, false, 0)).toBe(false);
  });
  it('Custom values are at stake only when no preset button brings them back', () => {
    const own = { ...PRESETS.high, aa: 'off' as const };
    expect(customAtStake(true, own)).toBe(true);
    expect(customAtStake(false, own)).toBe(false);
    expect(customAtStake(true, { ...PRESETS.medium })).toBe(false);
  });
});
