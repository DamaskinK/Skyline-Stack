// Builds the far city of a level from OpenStreetMap buildings (S0005 05): every building within RADIUS metres of the city site, classed, simplified, one compact binary file.
//   node scripts/build-far-city.mjs [cacheDir]      (default cacheDir: <os tmp>/skyline-far-osm; raw Overpass answers per tile are cached there, outside the repo)
// Fetch: 4 x 4 tiles, one Overpass query each, 2 s apart, with the mirror list and User-Agent of scripts/build-osm-level.mjs; a tile that no Overpass mirror answers
// is read from the main OSM API in 0.1 deg2 pieces (bbox calls, 2 s apart, same User-Agent).
// Output assets/levels/kosice/far.bin (little endian):
//   header: 'FAR1', u32 count, i32 radius, then `count` records:
//   u32 OSM id (way, or relation when bit 4 of the class byte is set) | u8 class (low nibble) + flags (bit 4 = relation id) | u8 height in half metres (0 = class default)
//   | u8 point count n (3..8) | u8 levels (0 = unknown) | n x (i16 x, i16 z) in half metres, origin = the city site, x east, z south, positive shoelace area in (x, z).
// Classes: 0 family house, 1 old-town house, 2 panel block, 3 modern flats, 4 modern office, 5 shopping centre, 6 industry, 7 church (building=church|cathedral), 8 garage / shed, 9 other mid-size.
// Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SITE = { lat: 48.72100, lon: 21.25755 }, RADIUS = 6000, TILES = 4;
const CORE = { lat: 48.72028, lon: 21.25811, r: 520 };               // the compact old town round the cathedral
const MIRRORS = ['https://lz4.overpass-api.de/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const UA = 'skyline-stack-level-build/1.0';
const cache = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'skyline-far-osm'));
const outDir = path.resolve(import.meta.dirname, '../assets/levels/kosice');
fs.mkdirSync(cache, { recursive: true });
const mLat = 111320, mLon = 111320 * Math.cos(SITE.lat * Math.PI / 180);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toXZ = (g) => [(g.lon - SITE.lon) * mLon, -(g.lat - SITE.lat) * mLat];

// ── fetch ──
const tileBox = (i, j) => {                                             // i west->east, j north->south, metres from the site
  const s = 2 * RADIUS / TILES, x0 = -RADIUS + i * s, x1 = x0 + s, z0 = -RADIUS + j * s, z1 = z0 + s;
  return [SITE.lat - z1 / mLat, SITE.lon + x0 / mLon, SITE.lat - z0 / mLat, SITE.lon + x1 / mLon];       // south, west, north, east
};
const bboxStr = (b) => b.map((v) => v.toFixed(5)).join(',');
async function overpass(b) {
  const q = `[out:json][timeout:180];(way["building"](${bboxStr(b)});relation["building"](${bboxStr(b)});way["landuse"~"^(industrial|retail|commercial|military|railway)$"](${bboxStr(b)}););out geom;`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const url = MIRRORS[attempt % MIRRORS.length];
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, body: 'data=' + encodeURIComponent(q) });
      const t = await r.text();
      if (r.ok && t.startsWith('{')) return JSON.parse(t).elements;
      console.error(`${url}: HTTP ${r.status}`);
    } catch (e) { console.error(`${url}: ${e.message}`); }
    await sleep(4000 * (1 + attempt));
  }
  return null;
}
const attr = (s, k) => { const m = s.match(new RegExp(`\\b${k}="([^"]*)"`)); return m ? m[1] : null; };
const unesc = (v) => v.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
async function osmApi(b) {                                              // the main OSM API: raw data of small boxes, 2 s apart (usage policy), simple multipolygons only
  const [s, w, n, e] = b, STEP = 0.08, out = [];
  for (let la = s; la < n; la += STEP) for (let lo = w; lo < e; lo += STEP * 1.5) {
    const bb = [la, lo, Math.min(n, la + STEP), Math.min(e, lo + STEP * 1.5)];
    let xml = null;
    for (let attempt = 0; attempt < 3 && !xml; attempt++) {
      await sleep(2000 * (1 + attempt * 3));
      try { const r = await fetch(`https://api.openstreetmap.org/api/0.6/map?bbox=${bb[1]},${bb[0]},${bb[3]},${bb[2]}`, { headers: { 'user-agent': UA } }); if (r.ok) xml = await r.text(); else console.error(`OSM API: HTTP ${r.status}`); } catch (err) { console.error(`OSM API: ${err.message}`); }
    }
    if (!xml) return null;
    const nodes = new Map();
    for (const m of xml.matchAll(/<node ([^>]*?)\/?>/g)) nodes.set(attr(m[1], 'id'), { lat: +attr(m[1], 'lat'), lon: +attr(m[1], 'lon') });
    for (const m of xml.matchAll(/<way ([^>]*?)>([\s\S]*?)<\/way>/g)) {
      const tags = {}; for (const t of m[2].matchAll(/<tag k="([^"]*)" v="([^"]*)"\s*\/>/g)) tags[unesc(t[1])] = unesc(t[2]);
      if (!tags.building && !/^(industrial|retail|commercial|military|railway)$/.test(tags.landuse || '')) continue;
      out.push({ type: 'way', id: +attr(m[1], 'id'), tags, geometry: [...m[2].matchAll(/<nd ref="(\d+)"/g)].map((x) => nodes.get(x[1])).filter(Boolean) });
    }
  }
  return out;
}
const elements = new Map();
for (let j = 0; j < TILES; j++) for (let i = 0; i < TILES; i++) {
  const file = path.join(cache, `tile_${i}_${j}.json`);
  let els;
  if (fs.existsSync(file)) els = JSON.parse(fs.readFileSync(file, 'utf8'));
  else {
    await sleep(2000);
    els = (await overpass(tileBox(i, j))) || (await osmApi(tileBox(i, j)));
    if (!els) throw new Error(`tile ${i},${j}: no Overpass mirror and no OSM API answer`);
    fs.writeFileSync(file, JSON.stringify(els));
  }
  for (const e of els) elements.set(`${e.type[0]}${e.id}`, e);
  console.error(`tile ${i},${j}: ${els.length} elements (${elements.size} so far)`);
}

// ── classify ──
const areaOf = (p) => { let a = 0; for (let i = 0, n = p.length / 2; i < n; i++) { const j = (i + 1) % n; a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]; } return a / 2; };
const inPoly = (ring, x, z) => { let c = false; for (let i = 0, n = ring.length / 2, j = n - 1; i < n; j = i++) { const xi = ring[2 * i], zi = ring[2 * i + 1], xj = ring[2 * j], zj = ring[2 * j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const flat = (geom) => geom.flatMap((g) => toXZ(g));
const closedRing = (g) => g && g.length > 3 && g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon;
const inds = [];                                                        // industrial / military / railway land
for (const e of elements.values()) if (e.type === 'way' && e.tags?.landuse && closedRing(e.geometry)) { const p = flat(e.geometry); p.length -= 2; inds.push({ p, kind: e.tags.landuse }); }
const MALL = /Aupark|Optima|Gal[eé]ria|Cassovia|Tesco|Kaufland|Lidl|Billa|Hypernova|Hyper|Shopping|Forum|Mall|Terminal/i;
const CORE_X = (CORE.lon - SITE.lon) * mLon, CORE_Z = -(CORE.lat - SITE.lat) * mLat;
const GARAGE = /^(garage|garages|carport|shed|roof|hut|cabin|service|kiosk|container|toilets|barn|stable|greenhouse|farm_auxiliary|allotment_house|boathouse|parking|bunker|ruins|construction)$/;
const INDUS = /^(industrial|warehouse|factory|manufacture|storage_tank|silo|hangar|hall|depot|transformer_tower|power|digester)$/;
const HOUSE = /^(house|detached|semidetached_house|terrace|bungalow|farm|cabin|residential_house|villa)$/;
function simplify(p, tol) {                                              // Douglas-Peucker on a closed ring, p = [x, z, ...]; starts from the two farthest points
  const n = p.length / 2; if (n <= 4) return p;
  let a = 0, b = 0, best = -1;
  for (let i = 0; i < n; i++) { const d = Math.hypot(p[2 * i] - p[0], p[2 * i + 1] - p[1]); if (d > best) { best = d; b = i; } }
  const keep = new Array(n).fill(false); keep[a] = keep[b] = true;
  const dist = (i, s, e) => { const ax = p[2 * s], az = p[2 * s + 1], bx = p[2 * e], bz = p[2 * e + 1], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1e-9; return Math.abs((p[2 * i] - ax) * dz - (p[2 * i + 1] - az) * dx) / l; };
  const rec = (s, e) => { let m = -1, d = 0; for (let i = s + 1; i < e; i++) { const v = dist(i, s, e); if (v > d) { d = v; m = i; } } if (m >= 0 && d > tol) { keep[m] = true; rec(s, m); rec(m, e); } };
  const lo = Math.min(a, b), hi = Math.max(a, b);
  rec(lo, hi);
  const q = [];
  // second half: indices hi..n-1, 0..lo
  const idx = []; for (let i = hi; i < n; i++) idx.push(i); for (let i = 0; i <= lo; i++) idx.push(i);
  const recB = (s, e) => { let m = -1, d = 0; for (let k = s + 1; k < e; k++) { const v = dist(idx[k], idx[s], idx[e]); if (v > d) { d = v; m = k; } } if (m >= 0 && d > tol) { keep[idx[m]] = true; recB(s, m); recB(m, e); } };
  recB(0, idx.length - 1);
  for (let i = 0; i < n; i++) if (keep[i]) q.push(p[2 * i], p[2 * i + 1]);
  return q;
}
const simplified = (p) => { let tol = 0.9, q = simplify(p, tol); while (q.length / 2 > 8 && tol < 12) { tol *= 1.4; q = simplify(p, tol); } return q; };

const out = [], stats = new Array(10).fill(0), named = [];
const consider = (e, ring, relation) => {
  const t = e.tags || {}; if (!t.building || t['building:part'] || t.building === 'roof') return;
  let p = flat(ring); p.length -= 2;
  if (p.length < 6) return;
  const a0 = Math.abs(areaOf(p)); if (a0 < 25) return;
  let cx = 0, cz = 0; for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; } cx /= p.length / 2; cz /= p.length / 2;
  if (Math.hypot(cx, cz) > RADIUS) return;
  let q = simplified(p); if (q.length < 6) return;
  if (areaOf(q) < 0) { const r = []; for (let i = q.length - 2; i >= 0; i -= 2) r.push(q[i], q[i + 1]); q = r; }    // positive shoelace area in (x, z): the outward normal of an edge is (dz, -dx)
  const b = t.building, lv = parseFloat(t['building:levels']) || 0, hh = parseFloat(t.height) || 0, year = parseInt(t.start_date, 10) || 0, name = t.name || '';
  if (lv < 0 && !hh) return;                                             // S0028: only storeys below ground (an underground garage): nothing stands there
  const core = Math.hypot(cx - CORE_X, cz - CORE_Z) < CORE.r;
  let xs = q.filter((_, i) => i % 2 === 0), zs = q.filter((_, i) => i % 2 === 1), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs);
  const aspect = Math.max(w, d) / Math.max(1, Math.min(w, d));
  const indLand = inds.some((r) => r.kind === 'industrial' && inPoly(r.p, cx, cz));
  let cls, h = hh;
  if (/^(church|cathedral)$/.test(b)) cls = 7;                          // only a church building gets the steep roof and the spire (S0008 01); chapels, monasteries, synagogues and shrines fall through to their own tags
  else if (GARAGE.test(b)) cls = a0 > 400 && /^(barn|greenhouse|farm_auxiliary)$/.test(b) ? 6 : 8;
  else if (INDUS.test(b) || t.man_made === 'works') cls = 6;
  else if (t.shop === 'mall' || MALL.test(name) && a0 > 1200 || (/^(retail|commercial|supermarket)$/.test(b) && a0 >= 3500)) cls = 5;
  else if (/^(office|hotel)$/.test(b) || t.office || /^(retail|commercial|supermarket)$/.test(b)) cls = core ? 1 : (lv >= 4 || a0 >= 900 || hh >= 14) ? 4 : (indLand ? 6 : 9);
  else if (indLand && !HOUSE.test(b) && a0 > 120) cls = 6;
  else if (core && !/^(school|hospital|university|college)$/.test(b)) cls = year >= 1995 ? 3 : 1;
  else if (HOUSE.test(b)) cls = 0;
  else if (/^(apartments|residential|dormitory|yes)$/.test(b) || !b) {
    const tall = lv >= 5 || hh >= 15;
    if (tall) cls = year >= 1996 || (name && year >= 1990) ? 3 : (!year && aspect < 1.4 && a0 >= 260 && a0 <= 700 && (lv >= 8 || hh >= 24) && b === 'apartments') ? 3 : 2;   // compact tall blocks without a date: the 2000s flats; slabs stay panel
    else if (!lv && !hh && a0 >= 450 && aspect >= 2.2) cls = 2;                                  // an unlabelled long slab on an estate
    else if (lv === 4 && a0 >= 350 && aspect >= 2 && year < 1996) cls = 2;
    else if (year >= 1996 && (lv >= 3 || b === 'apartments')) cls = 3;
    else if (a0 < 260 && lv <= 3) cls = 0;
    else cls = a0 < 160 ? 0 : 9;
  } else cls = a0 < 160 ? 0 : 9;
  if (cls === 9 && (/^(school|kindergarten|hospital|university|college|public|civic|government)$/.test(b) || t.amenity)) cls = core ? 1 : 9;
  if (!h && lv) h = cls === 2 ? lv * 2.9 + 1 : lv * 3.1 + (cls === 0 || cls === 1 ? 2 : 1);
  if (hh >= 255 / 2) h = 127;
  stats[cls]++;
  const rec = { id: e.id, rel: relation, cls, h: h ? Math.min(127, h) : 0, lv: Math.min(255, Math.round(lv)), q };
  out.push(rec);
  if (name && /Aupark|Optima|Gal[eé]ria|Steel|Krajsk|Business|Cassovia|Hypernova|Tesco|Kaufland|U\. ?S\. ?Steel|Dom ?Kultury/i.test(name)) named.push(`${relation ? 'r' : 'w'}${e.id} ${name} cls ${cls} h ${rec.h} area ${Math.round(a0)} at ${Math.round(cx)},${Math.round(cz)}`);
};
for (const e of elements.values()) {
  if (e.type === 'way' && e.tags?.building && closedRing(e.geometry)) consider(e, e.geometry, false);
  else if (e.type === 'relation' && e.tags?.building) {
    for (const m of e.members || []) if (m.type === 'way' && m.role === 'outer' && closedRing(m.geometry)) consider(e, m.geometry, true);
  }
}
out.sort((a, b) => a.cls - b.cls || a.id - b.id);
let bytes = 12; for (const r of out) bytes += 8 + r.q.length * 2;
const buf = Buffer.alloc(bytes); let o = 0;
buf.write('FAR1', 0, 'latin1'); buf.writeUInt32LE(out.length, 4); buf.writeInt32LE(RADIUS, 8); o = 12;
for (const r of out) {
  buf.writeUInt32LE(r.id >>> 0, o); buf[o + 4] = r.cls | (r.rel ? 16 : 0); buf[o + 5] = Math.round(r.h * 2); buf[o + 6] = r.q.length / 2; buf[o + 7] = r.lv; o += 8;
  for (const v of r.q) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 2))), o); o += 2; }
}
fs.writeFileSync(path.join(outDir, 'far.bin'), buf);
console.log(`far.bin ${(buf.length / 1048576).toFixed(2)} MB, ${out.length} buildings; classes house ${stats[0]} old ${stats[1]} panel ${stats[2]} flats ${stats[3]} office ${stats[4]} mall ${stats[5]} industry ${stats[6]} church ${stats[7]} garage ${stats[8]} other ${stats[9]}`);
for (const n of named) console.log(n);
