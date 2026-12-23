import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { LEVELS, NEWTOWN } from '../../js/levels.js';
import { shippedStill, stillKey, staleStillKeys, stillAllowed } from '../../js/core/still-keys.js';
import { parseFlag, xmasActive, sanitizeMode } from '../../js/core/christmas.js';
import { campaignOf, CAMPAIGN_KEY } from '../../js/core/xmas-campaign.js';

describe('plot stills', () => {
  it('keeps the two seasons apart', () => { expect(stillKey('terasa', true)).not.toBe(stillKey('terasa', false)); });
  it('drops the old keys, whose season is unknown, and nothing else', () => {
    expect(staleStillKeys(['skyline_still_v1_terasa', stillKey('terasa', true), stillKey('juzna', false), 'skyline_settings_v2'])).toEqual(['skyline_still_v1_terasa']);
  });
  it('keeps no snowbound picture as the normal one (a snow weather outside Christmas)', () => {
    expect(stillAllowed(false, 0.6)).toBe(false); expect(stillAllowed(false, 0)).toBe(true); expect(stillAllowed(true, 0.85)).toBe(true);
  });
});

describe('shipped pictures (S0042)', () => {
  it('has one of every plot for both seasons, so no plot loads without its place behind the text', () => {
    const plots = [...LEVELS, NEWTOWN].flatMap((l) => l.district?.plots.map((p) => p.id) ?? []); expect(plots.length).toBe(10);
    for (const id of plots) for (const xmas of [true, false]) expect(existsSync(shippedStill(id, xmas)), shippedStill(id, xmas)).toBe(true);
  });
});

// the page decides the season of the boot screen before the game's modules load (index.html); it must agree with the game
describe('season of the boot screen', () => {
  const code = /<script id="season">([\s\S]*?)<\/script>/.exec(readFileSync('index.html', 'utf8'))![1];
  const run = (search: string, stored: unknown, campaign: string | null, now: Date, webdriver = false): boolean => {
    const set = new Set<string>();
    class At extends Date { constructor() { super(now.getTime()); } }
    new Function('document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'Date', code)(
      { body: { classList: { add: (c: string) => set.add(c) } } }, { search },
      { getItem: (k: string) => (k === 'skyline_settings_v2' && stored !== undefined ? JSON.stringify({ xmas: stored }) : null) },
      { getItem: (k: string) => (k === CAMPAIGN_KEY ? campaign : null) }, { webdriver }, At);
    return set.has('xmas');
  };
  it('agrees with the game for every mode, flag, date and campaign', () => {
    const dates = [new Date(2026, 10, 30), new Date(2026, 11, 1), new Date(2027, 0, 6), new Date(2027, 0, 7), new Date(2026, 6, 1)];
    for (const search of ['', '?xmas=1', '?xmas=0', '?xmas=auto', '?campaign=xmas', '?a=1&xmas=on', '?xmas=off', '?xmas=nonsense', '?campaign=normal'])
      for (const stored of [undefined, 'on', 'off', 'auto', 'junk']) for (const campaign of [null, 'xmas']) for (const now of dates) for (const bot of [false, true]) {
        const c = campaignOf(new URLSearchParams(search).get('campaign') ?? campaign);
        const want = c === 'xmas' || xmasActive(sanitizeMode(stored), now, parseFlag(search), bot);
        expect(run(search, stored, campaign, now, bot), `${search} ${stored} ${campaign} ${now.toDateString()} ${bot}`).toBe(want);
      }
  });
});
