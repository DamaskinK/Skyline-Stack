import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { en, type Texts } from '../../js/lang/en.js';
import { sk } from '../../js/lang/sk.js';
import { ru } from '../../js/lang/ru.js';
import { skForm, ruForm } from '../../js/lang/plural.js';
import * as strings from '../../js/strings.js';
import { WEATHER, DIFFICULTY, BTYPES } from '../../js/config.js';
import { BUILDING_TYPES } from '../../js/building-types.js';
import { DISTRICT_CITIES } from '../../js/levels.js';
import { CUSTOM_LOCATIONS } from '../../js/core/custom.js';

type Lang = 'en' | 'sk' | 'ru';
const ALL: Record<Lang, Texts> = { en, sk, ru };

// Arguments for the functions, by path: the default is numbers that are different from each other, so a swapped or lost one shows.
const ARGS: Record<string, unknown[]> = {
  'S.tutorial.kinds': [['AA', 'BB']], 'S.customNote': ['LOC', 'TYPE', 'WX', 37], 'S.customComplete': ['LOC'], 'S.customFailed': ['LOC'], 'S.districtCard': [false, 'LAND', 731],
  'S.districtClosed': ['LAND'], 'S.menuLoading': ['CITY'], 'S.introPlot': ['PLACE', 31, 37], 'S.filesFailed': ['FILES'], 'S.loadFailed': ['MSG'], 'S.askPreset': ['PRESET'],
  'S.levelFailed': ['CITY'], 'S.plotBuilt': ['NAME'], 'S.plotNotCounted': ['NAME'], 'S.metRequirement': ['REQ'], 'S.neededRequirement': ['WHY', 'REQ'], 'S.districtLine': ['CITY', 31, 37],
  'S.nextCityOpened': ['CITY'], 'S.mapTitle': ['CITY'], 'S.mapResidents': [31, 37, true], 'S.plotAria': [31, 'NAME', 'KIND'], 'S.tag': ['TAG'], 'S.countIt': ['REQ'],
  'S.viewBonus': [31, 'NAMES', 37], 'S.nextWeather': ['WX', 31], 'S.hintNow': ['HINT'], 'S.hintNext': ['HINT'],
};
function flat(o: unknown, path = '', out: Record<string, string> = {}): Record<string, string> {
  if (typeof o === 'string') out[path] = o;
  else if (typeof o === 'function') out[path] = String((o as (...a: unknown[]) => unknown)(...(ARGS[path] ?? [31, 37, 41, 43])));
  else for (const [k, v] of Object.entries(o as object)) flat(v, path ? `${path}.${k}` : k, out);
  return out;
}
const TEXTS = { en: flat(en), sk: flat(sk), ru: flat(ru) };
const EMPTY = new Set(['S.names.block.normal.hint']);   // the normal block has nothing to say
const strip = (s: string): string => s.replace(/<[^>]*>/g, ' ').replace(/https?:\S+/g, ' ');

// The numbers of a line, written the same way: 5 pm = 17:00, the 14th century = XIV, the 1960s, a decimal comma, and the numbers a language says in words.
const numbers = (s: string): string[] => (strip(s)
  .replace(/\b5 pm\b/g, '17:00').replace(/v 60\. rokoch 20\. storočia/g, '1960').replace(/XIV века/g, '14')
  .replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:[.:]\d+)*/g) ?? []).sort();

describe('languages', () => {
  it('have the same keys, with a text in every one', () => {
    for (const l of ['sk', 'ru'] as const) expect(Object.keys(TEXTS[l]).sort()).toEqual(Object.keys(TEXTS.en).sort());
    for (const l of ['en', 'sk', 'ru'] as const) for (const [k, v] of Object.entries(TEXTS[l])) if (!EMPTY.has(k)) expect(v.trim(), `${l} ${k}`).not.toBe('');
  });
  it('keep every number and every inserted name', () => {
    for (const l of ['sk', 'ru'] as const) for (const [k, v] of Object.entries(TEXTS[l])) {
      if (k.startsWith('S.story.credits') || k.startsWith('ABOUT') || k === 'UI.help.aboutList') continue;
      expect(numbers(v), `${l} ${k}: ${v}`).toEqual(numbers(TEXTS.en[k]));
      for (const a of (ARGS[k] ?? []).flat()) if (typeof a === 'string') expect(v.toLowerCase(), `${l} ${k}`).toContain(a.toLowerCase());
    }
  });
  it('keep the markup and the keys of the keyboard', () => {
    const tags = (s: string): string[] => (s.match(/<\/?[a-z]+[^>]*>/g) ?? []);
    for (const l of ['sk', 'ru'] as const) for (const [k, v] of Object.entries(TEXTS[l])) expect(tags(v), `${l} ${k}`).toEqual(tags(TEXTS.en[k]));
    const kbd = (s: string): string[] => (s.match(/<kbd>[A-Z][a-z]*<\/kbd>/g) ?? []).filter((x) => !/Space|Click/.test(x));
    expect(kbd(ru.UI['help.controlsList'])).toEqual(kbd(en.UI['help.controlsList']));
    expect(kbd(sk.UI['help.controlsList']).filter((x) => !x.includes('Medzern'))).toEqual(kbd(en.UI['help.controlsList']));
  });
  it('leave no English line in Slovak and Russian', () => {
    const same = new Set(['[Shift]', 'TAG', 'FXAA', 'SMAA', 'MSAA x4', 'Slow-mo', 'Menu', 'Terasa', 'Kulturpark', 'Newtown', 'Aupark', 'Skyline Stack', 'Bonus', 'Auto', 'Trieda SNP', 'Nerudova', 'Timonova', 'Kostiantyn Damaskin', 'Epilog', 'Trade Center Košice, SIEMENS']);
    const left = (['sk', 'ru'] as const).flatMap((l) => Object.entries(TEXTS[l]).filter(([k, v]) => v === TEXTS.en[k] && /[a-z]{3}/i.test(strip(v)) && !k.startsWith('S.story.credits') && !same.has(v)).map(([k, v]) => `${l} ${k}: ${v}`));
    expect(left).toEqual([]);
  });
  it('take the English names from the data of the game', () => {
    for (const [k, w] of Object.entries(WEATHER)) expect(en.S.names.weather[k as keyof typeof WEATHER]).toEqual({ name: w.name, text: w.text });
    for (const l of Object.values(ALL)) {
      const n = l.S.names;
      expect(Object.keys(n.weather).sort()).toEqual(Object.keys(WEATHER).sort()); expect(Object.keys(n.difficulty)).toEqual(Object.keys(DIFFICULTY)); expect(Object.keys(n.block).sort()).toEqual(Object.keys(BTYPES).sort());
      expect(Object.keys(n.building).sort()).toEqual(Object.keys(BUILDING_TYPES).sort()); expect(Object.keys(n.location).sort()).toEqual(CUSTOM_LOCATIONS.map((c) => c.id).sort());
      expect(Object.keys(n.city).sort()).toEqual(DISTRICT_CITIES.map((c) => c.id).sort()); expect(Object.keys(n.plot).sort()).toEqual(DISTRICT_CITIES.flatMap((c) => c.district!.plots.map((p) => p.id)).sort());
    }
  });
  it('name every landmark a plot can see', () => {
    const ids = new Set(DISTRICT_CITIES.flatMap((c) => c.district!.plots.flatMap((p) => p.landmarksInView)));
    expect(ids.size).toBeGreaterThan(10);
    for (const [lang, texts] of Object.entries(ALL)) expect([...ids].filter((id) => !(texts.S.landmarks as Record<string, string>)[id]), lang).toEqual([]);
  });
  it('name every street the flights pass', () => {
    const names = new Set([...readFileSync('js/core/flight-data.ts', 'utf8').matchAll(/name: '([^']+)'/g)].map((m) => m[1]));
    expect(names.size).toBeGreaterThan(3);
    for (const l of Object.values(ALL)) for (const n of names) expect(Object.keys(l.S.streets), n).toContain(n);
  });
});

describe('plural forms', () => {
  it('Slovak: 1, 2-4, the rest', () => {
    const f = (n: number): string => sk.S.floors(n);
    expect([0, 1, 2, 4, 5, 11, 12, 21, 22, 101].map(f)).toEqual(['0 poschodí', '1 poschodie', '2 poschodia', '4 poschodia', '5 poschodí', '11 poschodí', '12 poschodí', '21 poschodí', '22 poschodí', '101 poschodí']);
    expect([1, 2, 5].map((n) => sk.S.req.lives(n))).toEqual(['stratiť najviac 1 život', 'stratiť najviac 2 životy', 'stratiť najviac 5 životov']);
    expect(skForm(3, 'a', 'b', 'c')).toBe('b');
  });
  it('Russian: by the last digits, 11-14 apart', () => {
    const f = (n: number): string => ru.S.floors(n);
    expect([0, 1, 2, 4, 5, 11, 12, 14, 20, 21, 22, 25, 101, 111, 112].map(f)).toEqual(['0 этажей', '1 этаж', '2 этажа', '4 этажа', '5 этажей', '11 этажей', '12 этажей', '14 этажей', '20 этажей', '21 этаж', '22 этажа', '25 этажей', '101 этаж', '111 этажей', '112 этажей']);
    expect([1, 2, 5, 21].map((n) => ru.S.req.lives(n))).toEqual(['потерять не больше 1 жизни', 'потерять не больше 2 жизней', 'потерять не больше 5 жизней', 'потерять не больше 21 жизни']);
    expect(ru.S.whyShort(21, 3)).toContain('до 21 этажа'); expect(ru.S.whyShort(22, 3)).toContain('до 22 этажей');
    expect(ruForm(-11, 'a', 'b', 'c')).toBe('c');
  });
});

// What the pixel fonts really have, read from the font files (S0037): Press Start 2P has Latin with Slovak and Cyrillic with Ё but no − ▲ ▼; VT323 has no Cyrillic; Handjet has both alphabets.
describe('characters', () => {
  const LATIN = /^[\x20-\x7e\u00a0áäčďéíĺľňóôŕšťúýžÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ·×–„“]*$/, CYRILLIC = /^[\x20-\x7e\u00a0а-яёА-ЯЁšžáčíľéýóúŠŽč·×–«»↑↓]*$/;
  it('of Slovak and Russian are in the fonts', () => {
    for (const [k, v] of Object.entries(TEXTS.sk)) expect(v.replace(/[↑↓]/g, ''), k).toMatch(LATIN);
    for (const [k, v] of Object.entries(TEXTS.ru)) expect(v, k).toMatch(CYRILLIC);
  });
  it('the arrows are in display-font lines only', () => {
    for (const l of ['sk', 'ru'] as const) expect(Object.entries(TEXTS[l]).filter(([, v]) => /[↑↓]/.test(v)).map(([k]) => k).sort()).toEqual(['S.trendDown', 'S.trendUp']);
  });
});

describe('numbers', () => {
  it('are grouped and have the decimal mark of the language', () => {
    expect([en.S.group(1234567), sk.S.group(1234567), ru.S.group(1000), ru.S.group(999)]).toEqual(['1,234,567', '1\u00a0234\u00a0567', '1\u00a0000', '999']);
    expect([en.S.windSpeed(8.25), sk.S.windSpeed(8.5), ru.S.windSpeed(8.5), sk.S.seconds(2.4), ru.S.combo(1.5)]).toEqual(['8.3 m/s', '8,5 m/s', '8,5 м/с', '2,4 s', 'Комбо ×1,5']);
  });
});

describe('the chosen language', () => {
  it('changes the texts at once and tells the listeners', () => {
    let n = 0; strings.onLanguage(() => { n++; });
    strings.useLanguage('ru'); expect(strings.UI['menu.play']).toBe('Играть'); expect(strings.S.gameOver).toBe(ru.S.gameOver); expect(strings.language()).toBe('ru');
    strings.useLanguage('en'); expect(strings.UI['menu.play']).toBe('Play'); expect(n).toBe(2);
  });
  it('accepts the three languages only', () => { expect(['en', 'sk', 'ru', 'de', 'toString', null, 1].map(strings.isLang)).toEqual([true, true, true, false, false, false, false]); });
  it('knows the default player name of every language', () => { expect(['Player', 'Hráč', 'Игрок', 'Fero'].map(strings.isDefaultName)).toEqual([true, true, true, false]); });
  it('the page shows the first line of the boot in the stored language', () => {
    const html = readFileSync('index.html', 'utf8'), code = /<script id="bootLang">([\s\S]*?)<\/script>/.exec(html)![1];
    expect(html).toContain(`id="bootHint">${en.UI['boot.first']}<`); expect(html).toContain('<html lang="en">');
    const run = (stored: string | null): [string, string] => {
      const root = { lang: 'en' }, hint = { textContent: en.UI['boot.first'] };
      new Function('document', 'localStorage', code)({ documentElement: root, getElementById: () => hint }, { getItem: () => stored });
      return [root.lang, hint.textContent];
    };
    for (const l of ['en', 'sk', 'ru'] as const) expect(run(JSON.stringify({ lang: l }))).toEqual([l, ALL[l].UI['boot.first']]);
    for (const bad of [null, '{', '{}', '{"lang":"de"}', '{"lang":5}']) expect(run(bad)).toEqual(['en', en.UI['boot.first']]);
  });
  it('is never compared or stored by a shown name', () => {
    for (const f of readdirSync('js').filter((x) => x.endsWith('.ts'))) expect(readFileSync(`js/${f}`, 'utf8'), f).not.toMatch(/\.(name|label) ===? '(Fog|Clear|Rain|Snow|Storm|Auto|Easy|Normal|Hard)'/);
  });
});
