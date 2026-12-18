import { describe, it, expect } from 'vitest';
import { xmasDistrict, xmasUnlocked, campaignOf, XMAS_TARGETS, XMAS_STARS, XMAS_GOAL } from '../../js/core/xmas-campaign.js';
import { levelById } from '../../js/levels.js';
import { sanitize, markSeen, EPILOGUE_KEY, PLOT_ORDER } from '../../js/core/story.js';
import { starsFor } from '../../js/core/stars.js';
import { plotStars, recordPlot, resultCounts, plotOf } from '../../js/core/district.js';
import { sanitizeDistrict, emptyDistrictProgress, recordCityPlot, cityProgress } from '../../js/core/district-progress.js';

const normal = levelById('kosice')!.district!;
const xmas = xmasDistrict(normal);
const win = { height: 40, reached: true, livesLost: 0, perfects: 3, landings: 5 };   // flawless, 60 % perfect

describe('Christmas Kosice targets and stars', () => {
  it('every Christmas plot is higher than the same plot of the normal campaign, in the plot order', () => {
    expect(xmas.plots.map((p) => p.id)).toEqual([...PLOT_ORDER]);
    for (const p of normal.plots) { const x = xmas.plots.find((q) => q.id === p.id)!; expect(x.target).toBeGreaterThan(p.target); expect(x.target).toBe(XMAS_TARGETS[p.id]); }
    expect(xmas.plots.map((p) => p.target)).toEqual([18, 20, 24, 28, 32]);
    expect(xmas.goal).toBe(XMAS_GOAL);
  });
  it('the base district is not changed and sites, types and requirements stay', () => {
    expect(normal.plots.map((p) => p.target)).toEqual([12, 14, 16, 20, 22]);
    expect(normal.plots.every((p) => !p.stars)).toBe(true);
    xmas.plots.forEach((p, i) => { expect(p.site).toEqual(normal.plots[i].site); expect(p.buildingType).toBe(normal.plots[i].buildingType); expect(p.require).toEqual(normal.plots[i].require); });
  });
  it('the stars are stricter: 2 needs no life lost, 3 needs 60 % perfect', () => {
    const one = { reached: true, livesLost: 1, perfects: 5, landings: 5 };
    expect(starsFor(one)).toBe(3);                         // the normal rules: one life lost still gives star 2, 50 % gives star 3
    expect(starsFor(one, XMAS_STARS)).toBe(2);             // here 1 life lost: no 2nd star, but 100 % perfect gives the 3rd
    expect(starsFor({ reached: true, livesLost: 0, perfects: 5, landings: 10 })).toBe(3);
    expect(starsFor({ reached: true, livesLost: 0, perfects: 5, landings: 10 }, XMAS_STARS)).toBe(2);   // 50 % is not enough here
    expect(starsFor(win, XMAS_STARS)).toBe(3);
    expect(starsFor({ ...win, reached: false }, XMAS_STARS)).toBe(0);
    const t = xmas.plots[0];
    expect(plotStars(t, { ...win, livesLost: 1 })).toBe(2);
    expect(plotStars(normal.plots[0], { ...win, livesLost: 1 })).toBe(3);
  });
  it('a plot counts at the Christmas target, not at the normal one', () => {
    expect(resultCounts(xmas.plots[0], { ...win, height: 12, reached: false })).toBe(false);
    expect(resultCounts(xmas.plots[0], win)).toBe(true);
  });
});

describe('Christmas Kosice progress', () => {
  it('is its own object: recording on the Christmas district never touches the normal progress', () => {
    const normalProg = recordCityPlot(emptyDistrictProgress(), 'kosice', normal, 'terasa', win);
    const xmasProg = recordCityPlot(emptyDistrictProgress(), 'kosice', xmas, 'terasa', win);
    expect(cityProgress(normalProg, 'kosice').plots.terasa.stars).toBe(3);
    expect(cityProgress(xmasProg, 'kosice').plots.terasa.counted).toBe(true);
    expect(normalProg.cities.kosice.plots.terasa.bestHeight).toBe(40);
  });
  it('plots open in order like the normal campaign', () => {
    let p = recordPlot(xmas, {}, 'hlavna-south', win);
    expect(plotOf(p, 'hlavna-south').bestHeight).toBe(0);            // plot 2 is still closed
    p = recordPlot(xmas, p, 'terasa', win);
    p = recordPlot(xmas, p, 'hlavna-south', win);
    expect(plotOf(p, 'hlavna-south').counted).toBe(true);
  });
  it('a stored object survives sanitising', () => {
    const p = recordCityPlot(emptyDistrictProgress(), 'kosice', xmas, 'terasa', win);
    expect(sanitizeDistrict(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
});

describe('Christmas Kosice unlock', () => {
  it('is locked on a fresh profile and opens when the epilogue has been seen', () => {
    expect(xmasUnlocked(sanitize(null), false)).toBe(false);
    expect(xmasUnlocked(markSeen(sanitize(null), 'prologue'), false)).toBe(false);
    expect(xmasUnlocked(markSeen(sanitize(null), EPILOGUE_KEY), false)).toBe(true);   // an old save that saw it
  });
  it('stays open after a story replay (the unlock was stored)', () => {
    expect(xmasUnlocked(sanitize(null), true)).toBe(true);
  });
  it('the campaign id is read safely', () => {
    expect(campaignOf('xmas')).toBe('xmas');
    expect(campaignOf(null)).toBe('normal');
    expect(campaignOf('anything')).toBe('normal');
  });
});
