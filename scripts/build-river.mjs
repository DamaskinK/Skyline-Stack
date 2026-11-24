// Builds the real Hornad (S0005 05) from OpenStreetMap: the waterway=river centre line and its width from the riverbank / natural=water polygons.
//   node scripts/build-river.mjs [cacheDir]      (default cacheDir: <os tmp>/skyline-far-osm; the raw answer is cached there, outside the repo)
// Output assets/levels/kosice/river.json = { site, dz, p: [x, z, widthLeft, widthRight, ...] } sampled every dz metres along the river from the north to the south,
// x east, z south, origin = the city site; "left" is the left bank looking downstream. Mirrors and User-Agent as in scripts/build-osm-level.mjs.
// Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SITE = { lat: 48.72100, lon: 21.25755 }, HALF = 7600, DZ = 20;
const MIRRORS = ['https://lz4.overpass-api.de/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const UA = 'skyline-stack-level-build/1.0';
const cache = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'skyline-far-osm')), file = path.join(cache, 'river_raw.json');
const out = path.resolve(import.meta.dirname, '../assets/levels/kosice/river.json');
fs.mkdirSync(cache, { recursive: true });
const mLat = 111320, mLon = 111320 * Math.cos(SITE.lat * Math.PI / 180);
const toXZ = (g) => [(g.lon - SITE.lon) * mLon, -(g.lat - SITE.lat) * mLat];
const bb = [SITE.lat - HALF / mLat, SITE.lon - HALF / mLon, SITE.lat + HALF / mLat, SITE.lon + HALF / mLon].map((v) => v.toFixed(5)).join(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let els;
if (fs.existsSync(file)) els = JSON.parse(fs.readFileSync(file, 'utf8'));
else {
  const q = `[out:json][timeout:120];(way["waterway"="river"](${bb});way["waterway"="riverbank"](${bb});way["natural"="water"](${bb});relation["natural"="water"](${bb});relation["waterway"="riverbank"](${bb}););out geom;`;
  for (let attempt = 0; attempt < 10 && !els; attempt++) {
    try {
      const r = await fetch(MIRRORS[attempt % MIRRORS.length], { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, body: 'data=' + encodeURIComponent(q) });
      const t = await r.text(); if (r.ok && t.startsWith('{')) els = JSON.parse(t).elements; else console.error(`HTTP ${r.status}`);
    } catch (e) { console.error(e.message); }
    if (!els) await sleep(4000 * (1 + attempt));
  }
  if (!els) throw new Error('no Overpass mirror answered');
  fs.writeFileSync(file, JSON.stringify(els));
}
const xz = (geom) => geom.map(toXZ);
const key = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
// join open pieces (arrays of [x, z]) into chains by their end points
function chain(pieces) {
  const left = pieces.map((p) => p.slice()), done = [];
  while (left.length) {
    let c = left.pop(), grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], a = key(c[0]), b = key(c.at(-1)), pa = key(p[0]), pb = key(p.at(-1));
        if (b === pa) c = c.concat(p.slice(1)); else if (b === pb) c = c.concat(p.slice().reverse().slice(1)); else if (a === pb) c = p.slice(0, -1).concat(c); else if (a === pa) c = p.slice().reverse().slice(0, -1).concat(c); else continue;
        left.splice(i, 1); grew = true; break;
      }
    }
    done.push(c);
  }
  return done;
}
const lines = els.filter((e) => e.type === 'way' && e.tags?.waterway === 'river' && /Horn[aá]d/i.test(e.tags.name || '')).map((e) => xz(e.geometry));
if (!lines.length) throw new Error('no waterway=river named Hornad in the answer');
const centre = chain(lines).sort((a, b) => b.length - a.length)[0];
if (centre[0][1] > centre.at(-1)[1]) centre.reverse();                    // north (small z) first
// resample every DZ metres
const pts = [];
{
  let acc = 0, next = 0;
  for (let i = 1; i < centre.length; i++) {
    const [x0, z0] = centre[i - 1], [x1, z1] = centre[i], l = Math.hypot(x1 - x0, z1 - z0);
    while (next <= acc + l) { const f = (next - acc) / l, px = x0 + (x1 - x0) * f, pz = z0 + (z1 - z0) * f; if (Math.abs(px) <= HALF && Math.abs(pz) <= HALF) pts.push([px, pz]); next += DZ; }
    acc += l;
  }
}
// water polygons that touch the river line
const rings = [];
const near = (ring) => ring.some(([x, z]) => pts.some((p, i) => i % 5 === 0 && Math.hypot(p[0] - x, p[1] - z) < 120));
for (const e of els) {
  const t = e.tags || {};
  if (!(t.natural === 'water' || t.waterway === 'riverbank')) continue;
  if (e.type === 'way' && e.geometry && key(toXZ(e.geometry[0])) === key(toXZ(e.geometry.at(-1)))) { const r = xz(e.geometry); if (near(r)) rings.push(r); }
  else if (e.type === 'relation') for (const r of chain((e.members || []).filter((m) => m.role === 'outer' && m.geometry).map((m) => xz(m.geometry)))) if (key(r[0]) === key(r.at(-1)) && near(r)) rings.push(r);
}
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
// nearest edge hit of the ray (x, z) + t * (dx, dz), t in (0, 150]
function ray(x, z, dx, dz) {
  let best = 150;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, az] = r[j], [bx, bz] = r[i], ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - x) * ez - (az - z) * ex) / den, u = ((ax - x) * dz - (az - z) * dx) / den;
    if (t > 0.5 && t < best && u >= 0 && u <= 1) best = t;
  }
  return best;
}
const W = [];
let covered = 0;
for (let i = 0; i < pts.length; i++) {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l;
  const [x, z] = pts[i], inside = rings.some((r) => inRing(r, x, z));
  // looking downstream (south, +z) the left bank is the east side (+x): normal = (-tz, tx) turned left is (tz, -tx) in x-east z-south axes
  const lx = tz, lz = -tx;
  if (inside) { covered++; W.push([Math.max(6, ray(x, z, lx, lz)), Math.max(6, ray(x, z, -lx, -lz))]); } else W.push([20, 20]);
}
// smooth over 7 samples (140 m), clamp to a believable 8 .. 60 m
const sm = W.map((_, i) => { let l = 0, r = 0, n = 0; for (let k = -3; k <= 3; k++) if (W[i + k]) { l += W[i + k][0]; r += W[i + k][1]; n++; } return [Math.min(60, Math.max(8, l / n)), Math.min(60, Math.max(8, r / n))]; });
const p = []; pts.forEach(([x, z], i) => p.push(Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(sm[i][0] * 10) / 10, Math.round(sm[i][1] * 10) / 10));
fs.writeFileSync(out, JSON.stringify({ site: SITE, dz: DZ, p }) + '\n');
const widths = sm.map((w) => w[0] + w[1]).sort((a, b) => a - b);
console.log(`river.json: ${pts.length} samples over ${(pts.length * DZ / 1000).toFixed(1)} km, ${rings.length} water polygons, ${covered} samples inside one, width median ${widths[widths.length >> 1].toFixed(0)} m (min ${widths[0].toFixed(0)}, max ${widths.at(-1).toFixed(0)}); z ${pts[0][1].toFixed(0)}..${pts.at(-1)[1].toFixed(0)}, x at z~0: ${(pts.find((q) => q[1] > 0) || [0])[0].toFixed(0)}`);
