// Adds the bus network to the existing plot extracts (S0005 09) without rebuilding anything else:
//   node scripts/build-osm-transit.mjs            reads each plot box from the OSM API (api.openstreetmap.org/api/0.6/map, 2 s apart, own User-Agent)
//   OSM_XML_DIR=<dir> node ...                    uses saved <plotId>.xml files instead of the network
// For every plot of assets/levels/kosice/plots/*.json it writes
//   busStops: [{ p: [x, z], n: name, sp?: [x, z] }]   platforms (highway=bus_stop / public_transport=platform, bus) with the nearest bus stop_position
//   busLines: [{ p: [x, z, ...], ref: '12,18' }]      the ways of route=bus relations (one entry per way, ref = the lines using it)
// Same frame as build-osm-level.mjs (metres, x east, z south, origin = plot site). Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.join(here, '..', 'assets', 'levels', 'kosice', 'plots');
const UA = 'skyline-stack-level-build/1.0', HALF = 270, KEEP = 250, mLat = 111320, r1 = (v) => Math.round(v * 10) / 10;
const attr = (s, k) => { const m = s.match(new RegExp(`\\b${k}="([^"]*)"`)); return m ? m[1] : null; };
const unesc = (v) => v.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const tagsOf = (body) => { const t = {}; for (const m of body.matchAll(/<tag k="([^"]*)" v="([^"]*)"\s*\/>/g)) t[unesc(m[1])] = unesc(m[2]); return t; };
function parse(xml) {
  const nodes = new Map(), ways = new Map(), rels = [];
  for (const m of xml.matchAll(/<node ([^>]*?)(\/>|>([\s\S]*?)<\/node>)/g)) nodes.set(attr(m[1], 'id'), { lat: +attr(m[1], 'lat'), lon: +attr(m[1], 'lon'), tags: m[3] ? tagsOf(m[3]) : {} });
  for (const m of xml.matchAll(/<way ([^>]*?)>([\s\S]*?)<\/way>/g)) ways.set(attr(m[1], 'id'), { refs: [...m[2].matchAll(/<nd ref="(\d+)"/g)].map((x) => x[1]), tags: tagsOf(m[2]) });
  for (const m of xml.matchAll(/<relation ([^>]*?)>([\s\S]*?)<\/relation>/g)) rels.push({ tags: tagsOf(m[2]), ways: [...m[2].matchAll(/<member type="way" ref="(\d+)" role="([^"]*)"/g)].map((x) => ({ id: x[1], role: x[2] })) });
  return { nodes, ways, rels };
}
async function load(pl) {
  if (process.env.OSM_XML_DIR) return fs.readFileSync(path.join(process.env.OSM_XML_DIR, `${pl}.xml`), 'utf8');
  return null;
}
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && (!process.env.ONLY_PLOT || process.env.ONLY_PLOT.split(',').includes(f.replace('.json', ''))));   // ONLY_PLOT=a,b: just those plots
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), site = j.site, id = f.replace('.json', '');
  const mLon = mLat * Math.cos(site.lat * Math.PI / 180), toXZ = (p) => [(p.lon - site.lon) * mLon, -(p.lat - site.lat) * mLat];
  const dLat = HALF / mLat, dLon = HALF / mLon, bbox = [site.lon - dLon, site.lat - dLat, site.lon + dLon, site.lat + dLat].map((v) => v.toFixed(5)).join(',');
  let xml = await load(id);
  for (let attempt = 0; attempt < 4 && !xml; attempt++) {
    await new Promise((r) => setTimeout(r, 2000 * (1 + attempt * 3)));
    try { const r = await fetch(`https://api.openstreetmap.org/api/0.6/map?bbox=${bbox}`, { headers: { 'user-agent': UA } }); if (r.ok) xml = await r.text(); else console.error(`${id}: HTTP ${r.status}`); } catch (e) { console.error(`${id}: ${e.message}`); }
  }
  if (!xml) { console.error(`${id}: no data, left as it is`); continue; }
  if (process.env.SAVE_XML_DIR) fs.writeFileSync(path.join(process.env.SAVE_XML_DIR, `${id}.xml`), xml);
  const { nodes, ways, rels } = parse(xml), inside = (x, z) => Math.abs(x) < KEEP && Math.abs(z) < KEEP;
  // stops: platforms for buses, plus the stop positions on the carriageway
  const plat = [], pos = [];
  for (const n of nodes.values()) {
    const t = n.tags, [x, z] = toXZ(n), isBus = t.bus === 'yes' || t.highway === 'bus_stop';
    if (!inside(x, z) || t.bus === 'no') continue;
    if (t.highway === 'bus_stop' || (t.public_transport === 'platform' && isBus && !t.railway)) plat.push({ x, z, n: t.name || '' });
    else if (t.public_transport === 'stop_position' && t.bus === 'yes' && !t.railway) pos.push({ x, z });
  }
  const busStops = [];
  for (const q of plat) {
    if (busStops.some((b) => Math.hypot(b.p[0] - q.x, b.p[1] - q.z) < 4)) continue;
    const s = { p: [r1(q.x), r1(q.z)], n: q.n }, near = pos.filter((u) => Math.hypot(u.x - q.x, u.z - q.z) < 25).sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0];
    if (near) s.sp = [r1(near.x), r1(near.z)];
    busStops.push(s);
  }
  // lines: every way of a route=bus relation once, with the refs of the lines that use it
  const byWay = new Map();
  for (const r of rels) {
    if (r.tags.route !== 'bus') continue;
    for (const m of r.ways) if (!/^(platform|stop|stop_entry_only|stop_exit_only|platform_entry_only|platform_exit_only|forward_stop|backward_stop)/.test(m.role)) {
      const w = ways.get(m.id); if (!w) continue;
      const e = byWay.get(m.id) || { w, refs: new Set() }; if (r.tags.ref) e.refs.add(r.tags.ref); byWay.set(m.id, e);
    }
  }
  const busLines = [];
  for (const { w, refs } of byWay.values()) {
    const pts = w.refs.map((k) => nodes.get(k)).filter(Boolean).map((p) => toXZ(p)), p = pts.flatMap(([x, z]) => [r1(x), r1(z)]);
    if (p.length >= 4 && pts.some(([x, z]) => inside(x, z))) busLines.push({ p, ref: [...refs].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(',') });
  }
  j.busStops = busStops; j.busLines = busLines;
  fs.writeFileSync(path.join(dir, f), JSON.stringify(j));
  console.log(`${id}: bus stops ${busStops.length} (${busStops.filter((s) => s.sp).length} with a stop position), bus line ways ${busLines.length}, lines ${[...new Set(busLines.flatMap((l) => l.ref.split(',')))].join(' ')}`);
}
