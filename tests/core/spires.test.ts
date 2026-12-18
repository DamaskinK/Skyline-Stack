// S0008 01: which buildings of the far city may carry a tower with a spire. The class of far.bin comes from the OSM tags (scripts/build-far-city.mjs):
// church 7 only for building=church|cathedral; chapels, monasteries, synagogues and wayside shrines are houses of their own class.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { hasSpire, CHURCH_CLASS } from '../../js/core/spire.js';

const buf = readFileSync(new URL('../../assets/levels/kosice/far.bin', import.meta.url));
// OSM ways of buildings tagged building=church|cathedral over 220 m2 (checked against Overpass on 2026-12-15, with their names)
const SPIRES: Record<number, string> = {
  22895889: 'Dóm svätej Alžbety (cathedral; its model stands in the plot and the far city leaves it out)', 72624657: 'Kresťanské centrum Apoštolskej cirkvi', 47010340: 'Kostol svätých košických mučeníkov',
  50218208: 'svätej Rodiny', 48358523: 'Kostol sv. Antona Paduánskeho', 52280359: 'Kostol sv. Gorazda', 27036582: 'Kostol Nanebovzatia Panny Márie', 48379555: 'Kostol Najsvätejšej Trojice',
  175580658: 'Evanjelický a. v. kostol', 48856941: 'Kostol zmŕtvychvstalého Krista', 168713035: 'Kostol Kráľovnej pokoja', 48941790: 'Evanjelický a. v. kostol', 51964379: 'sv. Dominika Savia',
  47844269: 'Chrám Narodenia Presvätej Bohorodičky', 48358487: 'Kostol sv. Michala archanjela', 49981033: 'Kostol sv. Ladislava', 167234645: 'Kostol sv. Petra a Pavla', 168872325: 'Zosnutia Panny Márie',
  170172582: 'Kostol Sedembolestnej Panny Márie', 508401868: 'Kostol sv. Rity', 52280396: 'Chrám sv. Petra a Pavla', 531030144: 'Chrám Presvätej Bohorodičky', 48379587: 'Kalvínsky kostol',
  23950017: 'Kostol Božieho milosrdenstva', 51573791: 'Cirkevný zbor Košice - Bratská jednota baptistov', 52111527: 'Kostol sv. Anny', 51248606: 'Kostol sv. Bartolomeja', 47693267: 'Kostol Krista Kráľa',
  49361378: 'Kostol Najsvätejšej Trojice', 48870765: 'Kostol sv. Ondreja', 51071345: 'Kostol sv. Štefana Uhorského', 50218213: 'Chrám Božej Múdrosti', 50000802: 'Kostol Ducha Svätého'
};
// these had a spire before S0008 01 and are not church buildings: monasteries, chapels, synagogues
const LOST = [48941743, 48941781, 508401870, 168579844, 25720528, 52167984, 167497316];

// far.bin: 'FAR1', u32 count, i32 radius, then per building u32 id | u8 class (low nibble) | u8 h | u8 n | u8 levels | n x (i16 x, i16 z) in half metres
function read(): { id: number; cls: number; area: number }[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), n = dv.getUint32(4, true), out = []; let o = 12;
  for (let i = 0; i < n; i++) {
    const id = dv.getUint32(o, true), cls = dv.getUint8(o + 4) & 15, k = dv.getUint8(o + 6); o += 8;
    const p: number[] = []; for (let j = 0; j < 2 * k; j++) p.push(dv.getInt16(o + 2 * j, true) / 2); o += 4 * k;
    let a = 0; for (let j = 0; j < k; j++) { const q = (j + 1) % k; a += p[2 * j] * p[2 * q + 1] - p[2 * q] * p[2 * j + 1]; }
    out.push({ id, cls, area: Math.abs(a) / 2 });
  }
  return out;
}

describe('spires', () => {
  const city = read();
  it('only the listed church buildings carry a spire', () => {
    const got = city.filter((b) => hasSpire(b.cls, b.area)).map((b) => b.id).sort((a, b) => a - b);
    expect(got).toEqual(Object.keys(SPIRES).map(Number).sort((a, b) => a - b));
  });
  it('a small church has no spire and a building of another class never has one', () => {
    expect(hasSpire(CHURCH_CLASS, 219)).toBe(false); expect(hasSpire(CHURCH_CLASS, 221)).toBe(true); expect(hasSpire(1, 5000)).toBe(false);
  });
  it('monasteries, synagogues and chapels are not of the church class', () => {
    for (const id of LOST) { const b = city.find((c) => c.id === id); expect(b, String(id)).toBeDefined(); expect(b!.cls).not.toBe(CHURCH_CLASS); }
  });
});
