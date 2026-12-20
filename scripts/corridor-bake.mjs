// S0016: bakes the detailed city corridor of Kosice. Called by `node scripts/build-osm-level.mjs kosice corridor` with the OSM extract of the whole story zone
// (city frame: metres, x east, z south, origin = the city's site). Every tile of the grid (js/core/city-tiles.ts) is planned by the same code as a plot's near ring
// (`planNearRing` of js/core/placement.ts, bundled here by esbuild): road plan, junction fills, sidewalks, kerbs, zebras, stop lines, lane paint, bike lanes, track beds and
// the buildings that stand. The drawing data of each tile goes to assets/levels/kosice/corridor/<i>_<j>.json; js/city-tiles.ts draws it. Nothing is planned in the browser.
// A tile is planned with CONTEXT metres of the city round it, in a frame whose origin lies FRAME_OFF metres north of the tile (the construction-site rules of a
// plot work round the origin; there they find nothing). Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const CONTEXT = 100, FRAME_OFF = 400, FRAME_HALF = 800;
// OSM buildings replaced by hand-built landmark models (js/landmarks/kosice.ts `hide`; that module needs the browser, so the names are listed here)
const HIDE = new Set(['Dóm svätej Alžbety', 'Kaplnka sv. Michala', 'Národné divadlo Košice', 'Urbanova veža']);
const PLOT_HALF = 250;      // the keep square of a plot extract (scripts/build-osm-level.mjs PLOT_KEEP)

const r2 = (v) => Math.round(v * 100) / 100;
const boxOf = (p) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; };
const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const inBox = (b, x, z) => x >= b[0] && x < b[2] && z >= b[1] && z < b[3];
// the pieces of a polyline inside box b (cut where it crosses an edge)
function clipLine(p, b) {
  const out = []; let cur = null;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], dx = bx - ax, dz = bz - az;
    let t0 = 0, t1 = 1, ok = true;
    for (const [q, d] of [[ax - b[0], -dx], [b[2] - ax, dx], [az - b[1], -dz], [b[3] - az, dz]]) {
      if (Math.abs(d) < 1e-12) { if (q < 0) { ok = false; break; } continue; }
      const t = q / d; if (d < 0) { if (t > t1) { ok = false; break; } if (t > t0) t0 = t; } else { if (t < t0) { ok = false; break; } if (t < t1) t1 = t; }
    }
    if (!ok || t1 - t0 < 1e-9) { cur = null; continue; }
    const x0 = ax + dx * t0, z0 = az + dz * t0, x1 = ax + dx * t1, z1 = az + dz * t1;
    if (cur && t0 === 0) cur.push(x1, z1); else { cur = [x0, z0, x1, z1]; out.push(cur); }
    if (t1 < 1) cur = null;
  }
  return out.filter((q) => q.length >= 4);
}

// ── compact output: coordinates in units of 1/Q m from the tile's north-west corner (integers), lines cut to the tile plus a margin and thinned ──
const Q = 20, LINE_MARGIN = 12;
function simplify(p, tol) {                                   // Douglas-Peucker on a flat [x, z, ...] line, ends kept
  const n = p.length / 2; if (n <= 2) return p;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let best = -1, bd = tol;
    const ax = p[2 * a], az = p[2 * a + 1], dx = p[2 * b] - ax, dz = p[2 * b + 1] - az, l2 = dx * dx + dz * dz || 1e-12;
    for (let k = a + 1; k < b; k++) { const t = Math.max(0, Math.min(1, ((p[2 * k] - ax) * dx + (p[2 * k + 1] - az) * dz) / l2)), d = Math.hypot(p[2 * k] - ax - t * dx, p[2 * k + 1] - az - t * dz); if (d > bd) { bd = d; best = k; } }
    if (best >= 0) { keep[best] = 1; st.push([a, best], [best, b]); }
  }
  const out = []; for (let k = 0; k < n; k++) if (keep[k]) out.push(p[2 * k], p[2 * k + 1]); return out;
}
function clipRing(r, b) {                                     // Sutherland-Hodgman of a ring by box b
  let poly = []; for (let i = 0; i < r.length; i += 2) poly.push([r[i], r[i + 1]]);
  for (const [ax, v, sg] of [[0, b[0], 1], [0, b[2], -1], [1, b[1], 1], [1, b[3], -1]]) {
    const next = [];
    for (let i = 0; i < poly.length; i++) { const A = poly[i], C = poly[(i + 1) % poly.length], da = (A[ax] - v) * sg, dc = (C[ax] - v) * sg; if (da >= 0) next.push(A); if ((da >= 0) !== (dc >= 0)) { const t = da / (da - dc); next.push([A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t]); } }
    poly = next; if (poly.length < 3) return null;
  }
  return poly.flat();
}
function encoder(B) {
  const q = (p) => p.map((v, k) => Math.round((v - (k % 2 ? B[1] : B[0])) * Q));
  const M = [B[0] - LINE_MARGIN, B[1] - LINE_MARGIN, B[2] + LINE_MARGIN, B[3] + LINE_MARGIN], R = [B[0] - 1, B[1] - 1, B[2] + 1, B[3] + 1];
  return {
    q,
    lines: (p, tol = 0.04) => clipLine(p, M).map((c) => q(simplify(c, tol))).filter((c) => c.length >= 4),
    ring: (r) => { const c = clipRing(r, R); return c && c.length >= 6 ? q(c) : null; },
  };
}
// consecutive pieces [x0, z0, x1, z1] that meet (kerbs along a street) as polylines
function chain(segs) {
  const out = []; let cur = null;
  for (let k = 0; k < segs.length; k += 4) {
    const x0 = segs[k], z0 = segs[k + 1], x1 = segs[k + 2], z1 = segs[k + 3];
    if (cur && Math.hypot(cur[cur.length - 2] - x0, cur[cur.length - 1] - z0) < 0.02) cur.push(x1, z1); else { cur = [x0, z0, x1, z1]; out.push(cur); }
  }
  return out;
}

export async function bakeCorridor(zone, { root, dir, trimJuzna }) {
  const out = path.join(os.tmpdir(), `corridor-core-${process.pid}.mjs`);
  await build({
    stdin: {
      // the landmark modules that add their footprints to the hulls when they load (js/landmarks/sturova.ts, galeria.ts)
      contents: `import './js/landmarks/sturova.ts';
import './js/landmarks/galeria.ts';
export { KOSICE_LANDMARKS } from './js/core/landmark-sites.ts';
export { planNearRing, evenWidths, TOWER_R } from './js/core/placement.ts';
export { nearRingSites, modelParkRings, pavedRings, buildingTrims, woodRings, buildingRoofs, squareSpec } from './js/core/landmark-sites.ts';
export { roadLine, pointLine, pointInRing, ringArea, offsetLine } from './js/core/geometry2d.ts';
export { GRID, tileBox } from './js/core/city-tiles.ts';
export { LEVELS } from './js/levels.ts';`,
      resolveDir: root, loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    // the landmark modules are read only for their footprints: three and every module of theirs outside js/core become empty stand-ins
    plugins: [{ name: 'stub', setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => (/landmarks[\\/]/.test(a.importer) && !/core\//.test(a.path) ? { path: a.path, namespace: 'stub' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'const f = function () { return p; }; const p = new Proxy(f, { get: (_t, k) => (k === "__esModule" ? false : p), construct: () => p }); module.exports = p;', loader: 'js' }));
    } }],
  });
  const K = await import(out); fs.rmSync(out, { force: true });
  console.log(`landmark hulls: ${Object.keys(K.KOSICE_LANDMARKS).length}`);
  const city = K.LEVELS.find((l) => l.id === 'kosice'), site = city.site;
  const plots = city.district.plots.map((p) => ({ id: p.id, x: (p.site.lon - site.lon) * 111320 * Math.cos(site.lat * Math.PI / 180), z: -(p.site.lat - site.lat) * 111320 }));
  // the tail of Juzna trieda as the Juzna plot cuts it (scripts/build-osm-level.mjs trimJuzna works in the frame of that plot)
  const jz = plots.find((p) => p.id === 'juzna'), shift = (o, dx, dz) => o.roads.forEach((r) => { r.p = r.p.map((v, i) => (i % 2 ? v + dz : v + dx)); });
  shift(zone, -jz.x, -jz.z); trimJuzna(zone); shift(zone, jz.x, jz.z);
  const base = K.evenWidths({ ...zone, half: 1e5 });
  fs.mkdirSync(dir, { recursive: true });
  const index = { v: 2, q: Q, source: 'OpenStreetMap contributors, ODbL', frame: 'city frame: metres, x east, z south, origin = the city site', grid: K.GRID, plots: plots.map((p) => ({ id: p.id, x: r2(p.x), z: r2(p.z) })), plotHalf: PLOT_HALF, tiles: [] };
  const plotMask = (pts) => { let m = 0; plots.forEach((p, k) => { for (let i = 0; i < pts.length; i += 2) if (Math.abs(pts[i] - p.x) < PLOT_HALF && Math.abs(pts[i + 1] - p.z) < PLOT_HALF) { m |= 1 << k; break; } }); return m; };
  let total = 0; const t0 = Date.now();
  for (let j = 0; j < K.GRID.nz; j++) for (let i = 0; i < K.GRID.nx; i++) {
    const B = K.tileBox(i, j), C = [B[0] - CONTEXT, B[1] - CONTEXT, B[2] + CONTEXT, B[3] + CONTEXT];
    const O = { x: (B[0] + B[2]) / 2, z: B[1] - FRAME_OFF }, to = (p) => p.map((v, k) => (k % 2 ? v - O.z : v - O.x)), back = (p) => p.map((v, k) => r2(k % 2 ? v + O.z : v + O.x));
    const polys = (list) => list.filter((g) => hit(boxOf(g.p), C)).map((g) => ({ ...g, p: to(g.p) }));
    const lines = (list, keepProps) => list.flatMap((r) => clipLine(r.p, C).map((p) => (keepProps ? { ...r, p: to(p) } : { p: to(p) })));
    const osm = {
      id: 'kosice/corridor', source: zone.source, half: FRAME_HALF,
      roads: lines(base.roads, true), rails: lines(base.rails || []), oldRails: lines(base.oldRails || []),
      stops: (base.stops || []).filter(([x, z]) => inBox(C, x, z)).map(to),
      parking: polys(base.parking || []), buildings: polys(base.buildings), parks: polys(base.parks), water: polys(base.water), names: [],
      crossings: (base.crossings || []).filter((c) => inBox(C, c.p[0], c.p[1])).map((c) => ({ ...c, p: to(c.p) })),
      signals: (base.signals || []).filter((c) => inBox(C, c.p[0], c.p[1])).map((c) => ({ ...c, p: to(c.p) })),
      routes: [], busStops: [], busLines: [],
    };
    if (!osm.roads.length && !osm.buildings.length) continue;
    const sites = K.nearRingSites('kosice', O);
    const plan = K.planNearRing(osm, {
      towers: plots.map((p) => ({ x: p.x - O.x, z: p.z - O.z, r: K.TOWER_R })), landmarks: sites.landmarks, lots: sites.lots, modelParks: K.modelParkRings('kosice', O),
      paved: K.pavedRings('kosice', O), trims: K.buildingTrims('kosice', O), woods: K.woodRings('kosice', O), square: K.squareSpec('kosice', O),
    });
    const P = plan.osm, d = plan.detail, own = (x, z) => inBox(B, x + O.x, z + O.z), touches = (p) => hit(boxOf(p.map((v, k) => (k % 2 ? v + O.z : v + O.x))), B);
    const t = { v: 1, i, j, box: B, source: zone.source };
    // carriageways as the near ring draws them (js/near-ring.ts: ribbon of roadLine(r.p, r.w)), junction fills, sidewalks and footways
    t.car = P.roads.filter((r) => (r.k === 'main' || r.k === 'street' || r.k === 'lane') && r.p.length >= 4).map((r) => ({ w: r.w, p: K.roadLine(r.p, r.w) })).filter((r) => touches(r.p)).map((r) => [r2(r.w), ...back(r.p)]);
    t.fills = plan.fills.filter(touches).map(back);
    t.paths = plan.paths.filter((q) => q.p.length >= 4 && touches(q.p)).map((q) => [r2(q.w), ...back(q.p)]);
    const sq = plan.square?.ring;
    t.paved = (plan.site.paved ?? []).filter((g) => touches(g.r)).map((g) => [sq && g.r.length === sq.length && g.r.every((v, k) => v === sq[k]) ? 1 : 0, ...back(g.r)]);
    t.lots = (P.parking || []).filter((g) => g.pk !== 'underground' && Math.abs(K.ringArea(g.p)) > 40 && touches(g.p)).map((g) => back(g.p));
    // kerbs (none across a zebra, as js/street-detail.ts), park kerbs (as js/near-ring.ts), paint quads [cx, cz, tx, tz, half length, half width]
    const zb = d.zebras.map((z) => ({ x: z.x, z: z.z, tx: Math.sin(z.rot), tz: Math.cos(z.rot), hw: z.w / 2 + 0.12, hd: 1.65 }));
    const onZebra = (x, z) => zb.some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.tx + dz * b.tz) < b.hd && Math.abs(-dx * b.tz + dz * b.tx) < b.hw; });
    t.kerbs = d.kerbs.filter(([x0, z0, x1, z1]) => own((x0 + x1) / 2, (z0 + z1) / 2) && !(zb.length && (onZebra((x0 + x1) / 2, (z0 + z1) / 2) || onZebra(x0 + (x1 - x0) * 0.25, z0 + (z1 - z0) * 0.25) || onZebra(x0 + (x1 - x0) * 0.75, z0 + (z1 - z0) * 0.75)))).flatMap(([x0, z0, x1, z1]) => back([x0, z0, x1, z1]));
    const carLines = P.roads.filter((r) => r.k === 'main' || r.k === 'street').map((r) => ({ l: K.roadLine(r.p, r.w), h: r.w / 2 - 0.4 })), onRoad = (x, z) => carLines.some((c) => K.pointLine(x, z, c.l) < c.h);
    const edgeOnRoad = (x0, z0, x1, z1) => [0.1, 0.3, 0.5, 0.7, 0.9].some((s) => onRoad(x0 + (x1 - x0) * s, z0 + (z1 - z0) * s));
    t.curbs = [];
    P.parks.forEach((g, gi) => {
      if (Math.abs(K.ringArea(g.p)) < 30) return;
      for (let a = 0, n = g.p.length / 2; a < n; a++) {
        const b = (a + 1) % n, x0 = g.p[2 * a], z0 = g.p[2 * a + 1], x1 = g.p[2 * b], z1 = g.p[2 * b + 1];
        if (!own((x0 + x1) / 2, (z0 + z1) / 2) || edgeOnRoad(x0, z0, x1, z1)) continue;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        if (P.parks.some((q, k) => k !== gi && Math.abs(K.ringArea(q.p)) >= 30 && K.pointInRing(q.p, mx, mz))) continue;
        t.curbs.push(...back([x0, z0, x1, z1]));
      }
    });
    const paint = [], quad = (cx, cz, tx, tz, hl, hw) => { if (own(cx, cz)) paint.push(...back([cx, cz]), r2(tx * 1000) / 1000, r2(tz * 1000) / 1000, r2(hl), r2(hw)); };
    for (const z of d.zebras) { const tx = Math.sin(z.rot), tz = Math.cos(z.rot), nx = -tz, nz = tx, n = Math.floor(z.w / 1.0); for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 1.0; quad(z.x + nx * o, z.z + nz * o, tx, tz, 1.5, 0.25); } }
    for (const s of d.stopLines) { const tx = Math.sin(s.rot), tz = Math.cos(s.rot); quad(s.x + tz * s.w / 2, s.z - tx * s.w / 2, -tz, tx, s.w / 2, 0.2); }
    for (const [x0, z0, x1, z1] of d.dashes) { const l = Math.hypot(x1 - x0, z1 - z0) || 1; quad((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / l, (z1 - z0) / l, l / 2, 0.07); }
    for (const b of plan.roads?.bays ?? []) {      // the white lines of the parking bays (js/near-ring.ts)
      const hx = Math.sin(b.rot), hz = Math.cos(b.rot), rx = hz, rz = -hx, along = b.w < b.l;
      for (const k of [-1, 1]) { const [cx, cz] = along ? [b.x + rx * k * b.w / 2, b.z + rz * k * b.w / 2] : [b.x + hx * k * b.l / 2, b.z + hz * k * b.l / 2], [dx, dz, h] = along ? [hx, hz, b.l / 2] : [rx, rz, b.w / 2]; quad(cx, cz, dx, dz, h, 0.055); }
    }
    t.paint = paint;
    // track beds (paved beside a road, grass elsewhere), bed aprons, rails at the real gauge, the old tracks of Hlavna, bike lanes
    t.beds = plan.tramBeds.filter((b) => b.p.length >= 4 && touches(b.p)).map((b) => [b.paved ? 1 : 0, ...back(b.p)]);
    t.bedFills = (plan.bedFills ?? []).filter(touches).map(back);
    t.rails = plan.tramLines.flatMap((r) => [-1, 1].map((s) => K.offsetLine(r.p, s * 1.435 / 2))).filter(touches).map(back);
    t.old = plan.oldTracks.filter((p) => p.length >= 4 && touches(p)).map(back);
    t.bikes = plan.bikeLanes.filter((l) => l.p.length >= 4 && touches(l.p)).map((l) => [r2(l.w), l.cycleway ? (l.ow ? 2 : 1) : 0, ...back(l.p)]);
    t.parks = P.parks.filter((g) => touches(g.p)).map((g) => [g.k === 'pitch' ? 1 : g.k === 'wood' ? 2 : 0, ...back(g.p)]);
    t.water = P.water.filter((g) => touches(g.p)).map((g) => back(g.p));
    // the buildings that stand (centre in the tile), with the plots whose near ring draws them (any corner inside the plot's square)
    t.bld = [];
    for (const s of plan.site.buildings) {
      const b = P.buildings[s.i], p = b.p; if (HIDE.has(b.n)) continue;
      let cx = 0, cz = 0; for (let k = 0; k < p.length; k += 2) { cx += p[k]; cz += p[k + 1]; } cx /= p.length / 2; cz /= p.length / 2;
      if (!own(cx, cz)) continue;
      const q = back(p), o = { p: q, m: plotMask(q) };
      for (const k of ['h', 'lv', 'a', 'k', 'm']) if (b[k] !== undefined) o[k === 'm' ? 'st' : k] = b[k];
      t.bld.push(o);
    }
    t.trees = plan.trees.filter(([x, z]) => own(x, z)).flatMap(([x, z, s, k]) => { const [X, Z] = back([x, z]); return [X, Z, r2(s), k, plotMask([X, Z])]; });
    t.lamps = plan.lamps.filter((l) => own(l[0], l[2])).flatMap((l) => { const [X, Z] = back([l[0], l[2]]); return [X, Z, r2(l[3]), plotMask([X, Z])]; });
    // encode: every coordinate relative to the tile corner in 1/Q m; lines cut to the tile (plus a margin) and thinned, rings cut to the tile
    const E = encoder(B), pairs = (list, head) => list.flatMap((row) => E.lines(row.slice(head)).map((c) => [...row.slice(0, head).map((v) => Math.round(v * Q)), ...c]));
    const T = { v: 2, q: Q, i, j, box: B, source: zone.source,
      car: pairs(t.car, 1), paths: pairs(t.paths, 1), beds: pairs(t.beds, 1), bikes: pairs(t.bikes, 2), rails: t.rails.flatMap((p) => E.lines(p, 0.02)), old: t.old.flatMap((p) => E.lines(p, 0.02)),
      fills: t.fills.map(E.ring).filter(Boolean), lots: t.lots.map(E.ring).filter(Boolean), bedFills: t.bedFills.map(E.ring).filter(Boolean), water: t.water.map(E.ring).filter(Boolean),
      paved: t.paved.map((g) => { const r = E.ring(g.slice(1)); return r && [g[0], ...r]; }).filter(Boolean), parks: t.parks.map((g) => { const r = E.ring(g.slice(1)); return r && [g[0], ...r]; }).filter(Boolean),
      kerbs: chain(t.kerbs).map((c) => E.q(simplify(c, 0.02))), curbs: chain(t.curbs).map(E.q),
      paint: t.paint.map((v, k) => (k % 6 < 2 ? Math.round((v - B[k % 6]) * Q) : k % 6 < 4 ? Math.round(v * 1000) : Math.round(v * 100))),
      bld: t.bld.map((o) => ({ ...o, p: E.q(o.p) })),
      trees: t.trees.map((v, k) => (k % 5 < 2 ? Math.round((v - B[k % 5]) * Q) : k % 5 === 2 ? Math.round(v * 100) : v)),
      lamps: t.lamps.map((v, k) => (k % 4 < 2 ? Math.round((v - B[k % 4]) * Q) : k % 4 === 2 ? Math.round(v * 1000) : v)),
    };
    const s = JSON.stringify(T), file = `${i}_${j}.json`;
    fs.writeFileSync(path.join(dir, file), s); total += s.length;
    index.tiles.push({ i, j, file, kb: Math.round(s.length / 1024), n: { car: t.car.length, bld: t.bld.length, kerbs: t.kerbs.length / 4, paint: t.paint.length / 6 } });
    console.log(`tile ${i}_${j}: ${(s.length / 1024).toFixed(0)} KB, carriageways ${t.car.length}, buildings ${t.bld.length}, kerbs ${t.kerbs.length / 4}, paint ${t.paint.length / 6}, beds ${t.beds.length}, paths ${t.paths.length}`);
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
  console.log(`corridor: ${index.tiles.length} tiles, ${(total / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
