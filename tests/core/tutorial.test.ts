import { describe, it, expect } from 'vitest';
import { STEPS, begin, next, skip, onEvent, holds, canContinue, stepOf, stored, sanitize, replayed, shouldRun, type Clip, type TutState, type TutEvent } from '../../js/core/tutorial.js';
import { MOODS } from '../../js/core/foreman-pose.js';
import { TUTORIAL } from '../../js/config.js';

const drop: TutEvent = { type: 'drop' };
const land = (kind: 'perfect' | 'good' | 'risky', combo = 0): TutEvent => ({ type: 'land', kind, combo });
const at = (id: string): TutState => ({ ...begin(), step: STEPS.findIndex((x) => x.id === id) });

describe('tutorial step machine', () => {
  it('starts at the welcome step, which holds the game and waits for a tap', () => {
    const s = begin();
    expect(stepOf(s)?.id).toBe('welcome'); expect(holds(s)).toBe(true); expect(canContinue(s)).toBe(true);
    expect(next(s).step).toBe(1);
  });
  it('waits for the player: a tap does not skip a step that waits for an action', () => {
    const s = at('drop');
    expect(holds(s)).toBe(false); expect(canContinue(s)).toBe(false);
    expect(next(s)).toBe(s);
  });
  it('the drop step is done by the first landing, not by the drop itself', () => {
    let s = at('drop');
    s = onEvent(s, drop); expect(stepOf(s)?.id).toBe('drop'); expect(s.drops).toBe(1);
    s = onEvent(s, land('risky')); expect(stepOf(s)?.id).toBe('timing');
  });
  it('a perfect drop is done only by a perfect landing', () => {
    let s = at('perfect');
    s = onEvent(onEvent(s, drop), land('good')); expect(stepOf(s)?.id).toBe('perfect');
    s = onEvent(onEvent(s, drop), land('perfect', 1)); expect(stepOf(s)?.id).toBe('combo'); expect(s.drops).toBe(0);
  });
  it('a combo needs the configured number of perfects in a row', () => {
    let s = at('combo');
    s = onEvent(s, land('perfect', 1)); expect(stepOf(s)?.id).toBe('combo');
    s = onEvent(s, land('perfect', TUTORIAL.comboNeeded)); expect(stepOf(s)?.id).toBe('wind');
  });
  it('the right-hand panel is explained after the wind, one step each, every one with a ring on its HUD element', () => {
    const ids = STEPS.map((x) => x.id), w = ids.indexOf('wind');
    expect(ids.slice(w + 1, w + 6)).toEqual(['stability', 'slowmo', 'anchor', 'steady', 'nextblock']);
    for (const id of ['stability', 'slowmo', 'anchor', 'steady', 'nextblock'] as const) { const d = STEPS[ids.indexOf(id)]; expect(d.wait).toBe('tap'); expect(d.target).not.toBe('none'); }
  });
  it('luck steps show Continue after their drops so nobody is blocked for ever', () => {
    let s = at('perfect');
    for (let i = 0; i < TUTORIAL.patience.perfect - 1; i++) s = onEvent(s, drop);
    expect(canContinue(s)).toBe(false);
    s = onEvent(s, drop); expect(canContinue(s)).toBe(true);
    expect(stepOf(next(s))?.id).toBe('combo'); expect(next(s).drops).toBe(0);
  });
  it('the tap steps run through to done and then stay done', () => {
    let s = at('wind');
    for (const id of ['stability', 'slowmo', 'anchor', 'steady', 'nextblock', 'population', 'lives', 'done']) { s = next(s); expect(stepOf(s)?.id).toBe(id); expect(holds(s)).toBe(true); }
    s = next(s); expect(s.phase).toBe('done'); expect(stepOf(s)).toBeNull(); expect(next(s)).toBe(s);
    expect(onEvent(s, drop)).toBe(s);
  });
  it('skip ends the tutorial from any step and counts as seen', () => {
    for (const st of STEPS) { const s = skip(at(st.id)); expect(s.phase).toBe('skipped'); expect(stored(s).done).toBe(true); expect(stepOf(s)).toBeNull(); }
    expect(skip(skip(begin())).phase).toBe('skipped');
  });
  it('counts lives lost on the way', () => {
    expect(onEvent(onEvent(begin(), { type: 'lifeLost' }), { type: 'lifeLost' }).lost).toBe(2);
  });
  it('every step has a text-able id, a known wait, a valid clip/mood, and unique ids', () => {
    const clips = new Set<Clip>(['idle', 'talk', 'point', 'wave', 'cheer', 'facepalm', 'walk', 'think', 'thumbsup', 'worried', 'surprised']);
    expect(new Set(STEPS.map((x) => x.id)).size).toBe(STEPS.length);
    for (const st of STEPS) {
      expect(st.wait === 'tap' || st.patience >= 0).toBe(true);
      expect(clips.has(st.clip)).toBe(true);
      expect(MOODS[st.mood]).toBeDefined();
    }
    expect(STEPS[STEPS.length - 1].wait).toBe('tap');
    const byId = Object.fromEntries(STEPS.map((s) => [s.id, s]));
    expect(byId.welcome.mood).toBe('happy');
    expect(byId.combo.mood).toBe('proud');
    expect(byId.combo.clip).toBe('thumbsup');
    expect(byId.wind.mood).toBe('worried');
    expect(byId.stability.mood).toBe('stern');
    expect(byId.lives.mood).toBe('worried');
    expect(byId.done.clip).toBe('cheer');
  });
});

describe('tutorial storage and replay', () => {
  it('a state left half way is not stored as seen; done and skipped are', () => {
    expect(stored(begin()).done).toBe(false);
    expect(stored({ ...begin(), phase: 'done' }).done).toBe(true);
    expect(stored(skip(begin())).done).toBe(true);
  });
  it('survives a round trip through JSON and rejects junk', () => {
    expect(sanitize(JSON.parse(JSON.stringify(stored(skip(begin())))))).toEqual({ v: 1, done: true });
    for (const junk of [null, undefined, 5, 'x', [], {}, { v: 2, done: true }, { v: 1, done: 'yes' }, { done: true }]) expect(sanitize(junk)).toEqual({ v: 1, done: false });
  });
  it('replay makes the tutorial run again', () => {
    const ctx = { mode: 'plot', cityId: 'kosice', plotId: 'terasa' };
    expect(shouldRun({ v: 1, done: true }, ctx)).toBe(false);
    expect(shouldRun(replayed(), ctx)).toBe(true);
  });
  it('runs on the first play of Terasa only', () => {
    const fresh = sanitize(null);
    expect(shouldRun(fresh, { mode: 'plot', cityId: 'kosice', plotId: 'terasa' })).toBe(true);
    expect(shouldRun(fresh, { mode: 'plot', cityId: 'kosice', plotId: 'hlavna' })).toBe(false);
    expect(shouldRun(fresh, { mode: 'plot', cityId: 'newtown', plotId: 'terasa' })).toBe(false);
    expect(shouldRun(fresh, { mode: 'endless', cityId: 'kosice', plotId: null })).toBe(false);
  });
});
