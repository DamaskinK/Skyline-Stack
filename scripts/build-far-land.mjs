// Builds the land cover of the far ring of a level from OpenStreetMap (S0005 15): parks, woods, fields, allotments, cemeteries, industrial and residential land,
// water, pitches, and the streets and tram lines, within RADIUS metres of the city site, as one compact binary file the game paints into the ground texture
// and scatters its trees from (js/far-land.ts).
//   node scripts/build-far-land.mjs [cacheDir]      (default cacheDir: <os tmp>/skyline-far-land; raw Overpass answers per tile are cached there, outside the repo)
// Fetch as in scripts/build-far-city.mjs: 5 x 5 tiles, one Overpass query each, 2 s apart, same mirror list and User-Agent.
// Output assets/levels/kosice/land.bin (little endian):
//   header 'LND1', u32 area count, u32 line count, i32 radius;
//   areas: u8 kind | u8 ring count | per ring: u16 point count, n x (i16 x, i16 z) in half metres, origin = the city site, x east, z south
//   lines: u8 kind | u16 point count | n x (i16 x, i16 z) in half metres
// Area kinds: 0 forest/wood, 1 scrub, 2 park/garden/grass/meadow/village green, 3 farmland/orchard/vineyard, 4 allotments, 5 cemetery, 6 industrial/quarry/railway land,
//   7 residential, 8 commercial/retail, 9 water, 10 pitch/sports/playground, 11 wetland/reed, 12 military/other
// Line kinds: 0 motorway/trunk, 1 primary, 2 secondary, 3 tertiary, 4 residential/unclassified/service street, 5 tram, 6 railway, 7 river/canal (stream)
// Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SITE = { lat: 48.72100, lon: 21.25755 }, RADIUS = 9000, TILES = 5, STREET_R = 3600;   // residential streets only this close; bigger roads everywhere
const MIRRORS = ['https://lz4.overpass-api.de/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const UA = 'skyline-stack-level-build/1.0';
const cache = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'skyline-far-land'));
const outDir = path.resolve(import.meta.dirname, '../assets/levels/kosice');
fs.mkdirSync(cache, { recursive: true });
const mLat = 111320, mLon = 111320 * Math.cos(SITE.lat * Math.PI / 180);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toXZ = (g) => [(g.lon - SITE.lon) * mLon, -(g.lat - SITE.lat) * mLat];
const tileBox = (i, j) => {
  const s = 2 * RADIUS / TILES, x0 = -RADIUS + i * s, x1 = x0 + s, z0 = -RADIUS + j * s, z1 = z0 + s;
  return [SITE.lat - z1 / mLat, SITE.lon + x0 / mLon, SITE.lat - z0 / mLat, SITE.lon + x1 / mLon];
};
const bb = (b) => b.map((v) => v.toFixed(5)).join(',');
async function overpass(b) {
  const B = bb(b);
  const q = `[out:json][timeout:240];(`
    + `way["landuse"~"^(forest|meadow|grass|farmland|farmyard|orchard|vineyard|allotments|cemetery|industrial|quarry|railway|residential|commercial|retail|recreation_ground|village_green|military|greenfield|brownfield|construction|garages)$"](${B});`
    + `relation["landuse"~"^(forest|meadow|grass|farmland|orchard|vineyard|allotments|cemetery|industrial|quarry|residential|commercial|retail|recreation_ground|village_green|military)$"](${B});`
    + `way["natural"~"^(wood|scrub|grassland|water|wetland|heath|bare_rock|scree)$"](${B});relation["natural"~"^(wood|scrub|grassland|water|wetland)$"](${B});`
    + `way["leisure"~"^(park|garden|pitch|playground|golf_course|sports_centre|stadium|track|nature_reserve|common)$"](${B});relation["leisure"~"^(park|garden|pitch|golf_course|sports_centre|stadium|nature_reserve)$"](${B});`
    + `way["waterway"~"^(riverbank|dock)$"](${B});`
    + `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|residential|unclassified|living_street|service)$"](${B});`
    + `way["railway"~"^(tram|rail)$"](${B});way["waterway"~"^(river|canal|stream)$"](${B}););out geom;`;
  for (let attempt = 0; attempt < 10; attempt++) {
    const url = MIRRORS[attempt % MIRRORS.length];
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, body: 'data=' + encodeURIComponent(q) });
      const t = await r.text();
      if (r.ok && t.startsWith('{')) return JSON.parse(t).elements;
      console.error(`${url}: HTTP ${r.status}`);
    } catch (e) { console.error(`${url}: ${e.message}`); }
    await sleep(5000 * (1 + attempt));
  }
  throw new Error('no Overpass mirror answered');
}
const elements = new Map();
for (let j = 0; j < TILES; j++) for (let i = 0; i < TILES; i++) {
  const file = path.join(cache, `tile_${i}_${j}.json`);
  let els;
  if (fs.existsSync(file)) els = JSON.parse(fs.readFileSync(file, 'utf8'));
  else { await sleep(2000); els = await overpass(tileBox(i, j)); fs.writeFileSync(file, JSON.stringify(els)); }
  for (const e of els) elements.set(`${e.type[0]}${e.id}`, e);
  console.error(`tile ${i},${j}: ${els.length} elements (${elements.size} so far)`);
}

// ── classify ──
function simplify(p, tol, closed) {                                       // Douglas-Peucker, p = [x, z, ...]
  const n = p.length / 2; if (n <= (closed ? 4 : 2)) return p;
  const keep = new Array(n).fill(false); keep[0] = keep[n - 1] = true;
  const dist = (i, s, e) => { const ax = p[2 * s], az = p[2 * s + 1], dx = p[2 * e] - ax, dz = p[2 * e + 1] - az, l = Math.hypot(dx, dz) || 1e-9; return Math.abs((p[2 * i] - ax) * dz - (p[2 * i + 1] - az) * dx) / l; };
  const stack = [[0, n - 1]];
  while (stack.length) { const [s, e] = stack.pop(); let m = -1, d = 0; for (let i = s + 1; i < e; i++) { const v = dist(i, s, e); if (v > d) { d = v; m = i; } } if (m >= 0 && d > tol) { keep[m] = true; stack.push([s, m], [m, e]); } }
  const q = []; for (let i = 0; i < n; i++) if (keep[i]) q.push(p[2 * i], p[2 * i + 1]);
  return q;
}
const flat = (geom) => geom.flatMap((g) => toXZ(g));
const closedRing = (g) => g && g.length > 3 && g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon;
const areaKind = (t) => {
  const lu = t.landuse, nat = t.natural, le = t.leisure;
  if (t.waterway === 'riverbank' || t.waterway === 'dock' || nat === 'water' || t.water) return 9;
  if (nat === 'wetland') return 11;
  if (lu === 'forest' || nat === 'wood') return 0;
  if (nat === 'scrub' || nat === 'heath') return 1;
  if (le === 'pitch' || le === 'playground' || le === 'sports_centre' || le === 'stadium' || le === 'track') return 10;
  if (le === 'park' || le === 'garden' || le === 'common' || le === 'nature_reserve' || lu === 'grass' || lu === 'meadow' || lu === 'village_green' || lu === 'recreation_ground' || lu === 'greenfield' || nat === 'grassland') return 2;
  if (lu === 'farmland' || lu === 'orchard' || lu === 'vineyard' || lu === 'farmyard') return 3;
  if (lu === 'allotments') return 4;
  if (lu === 'cemetery') return 5;
  if (lu === 'industrial' || lu === 'quarry' || lu === 'railway' || lu === 'brownfield' || lu === 'construction' || lu === 'garages' || nat === 'bare_rock' || nat === 'scree') return 6;
  if (lu === 'residential') return 7;
  if (lu === 'commercial' || lu === 'retail') return 8;
  if (lu === 'military') return 12;
  if (le === 'golf_course') return 2;
  return -1;
};
const HW = { motorway: 0, trunk: 0, motorway_link: 0, trunk_link: 0, primary: 1, primary_link: 1, secondary: 2, secondary_link: 2, tertiary: 3, tertiary_link: 3, residential: 4, unclassified: 4, living_street: 4, service: 4 };
const areas = [], lines = [], seenLine = new Set();
const ringOf = (geom) => { let p = flat(geom); p.length -= 2; return simplify(p, 3.5, true); };
const keepRing = (q) => q.length >= 6;
for (const e of elements.values()) {
  const t = e.tags || {};
  if (e.type === 'way' && t.highway === undefined && t.railway === undefined && !(t.waterway && /^(river|canal|stream)$/.test(t.waterway))) {
    const k = areaKind(t); if (k < 0 || !closedRing(e.geometry)) continue;
    const q = ringOf(e.geometry); if (keepRing(q)) areas.push({ kind: k, rings: [q] });
  } else if (e.type === 'relation') {
    const k = areaKind(t); if (k < 0) continue;
    const rings = []; for (const m of e.members || []) if (m.type === 'way' && (m.role === 'outer' || m.role === 'inner') && closedRing(m.geometry)) { const q = ringOf(m.geometry); if (keepRing(q)) rings.push(q); }
    if (rings.length) areas.push({ kind: k, rings: rings.sort((a, b) => b.length - a.length).slice(0, 255) });   // the ring count is one byte                     // unclosed member ways (a ring split over several ways) are skipped: the rest still paints
  } else if (e.type === 'way' && e.geometry) {
    let k = -1;
    if (t.highway) { k = HW[t.highway] ?? -1; if (k === 4 && t.highway === 'service' && /^(parking_aisle|driveway|drive-through)$/.test(t.service || '')) k = -1; }
    else if (t.railway === 'tram') k = 5; else if (t.railway === 'rail') k = 6; else if (/^(river|canal|stream)$/.test(t.waterway || '')) k = 7;
    if (k < 0 || seenLine.has(e.id)) continue; seenLine.add(e.id);
    let p = flat(e.geometry); if (p.length < 4) continue;
    if (k === 4 && !p.some((v, i) => i % 2 === 0 && Math.hypot(v, p[i + 1]) < STREET_R)) continue;
    if (k === 7 && t.waterway === 'stream') continue;                      // the Hornad has its own mesh; streams add nothing at this scale
    p = simplify(p, 2.5, false); if (p.length >= 4) lines.push({ kind: k, p });
  }
}
const clip = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 2)));
let bytes = 16; for (const a of areas) bytes += 2 + a.rings.reduce((s, r) => s + 2 + r.length * 2, 0); for (const l of lines) bytes += 3 + l.p.length * 2;
const buf = Buffer.alloc(bytes); let o = 0;
buf.write('LND1', 0, 'latin1'); buf.writeUInt32LE(areas.length, 4); buf.writeUInt32LE(lines.length, 8); buf.writeInt32LE(RADIUS, 12); o = 16;
for (const a of areas) { buf[o++] = a.kind; buf[o++] = a.rings.length; for (const r of a.rings) { buf.writeUInt16LE(r.length / 2, o); o += 2; for (const v of r) { buf.writeInt16LE(clip(v), o); o += 2; } } }
for (const l of lines) { buf[o++] = l.kind; buf.writeUInt16LE(l.p.length / 2, o); o += 2; for (const v of l.p) { buf.writeInt16LE(clip(v), o); o += 2; } }
fs.writeFileSync(path.join(outDir, 'land.bin'), buf);
const ac = new Array(13).fill(0), lc = new Array(8).fill(0); for (const a of areas) ac[a.kind]++; for (const l of lines) lc[l.kind]++;
console.log(`land.bin ${(buf.length / 1048576).toFixed(2)} MB, ${areas.length} areas [${ac.join(' ')}], ${lines.length} lines [${lc.join(' ')}]`);
