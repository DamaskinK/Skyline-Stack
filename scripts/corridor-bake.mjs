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
export { planNearRing, evenWidths, TOWER_R, platformRing } from './js/core/placement.ts';
export { nearRingSites, modelParkRings, pavedRings, buildingTrims, woodRings, buildingRoofs, squareSpec } from './js/core/landmark-sites.ts';
export { roadLine, pointLine, pointInRing, ringArea, offsetLine, boxRing, packRing } from './js/core/geometry2d.ts';
export { GRID, tileBox } from './js/core/city-tiles.ts';
export { layersOfPlan } from './js/core/road-layers.ts';
export { EXTRACT_CUT } from './js/core/walk-ends.ts';
export { planHeads } from './js/core/signal-heads.ts';
export { surfacePatches } from './js/core/surface-patches.ts';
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
  // S0040: the bus stops are in the extracts of the plots only
  const busStops = plots.flatMap((p) => { const f = path.join(dir, '..', 'plots', `${p.id}.json`); return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')).busStops || []).map((b) => ({ ...b, p: [b.p[0] + p.x, b.p[1] + p.z], ...(b.sp ? { sp: [b.sp[0] + p.x, b.sp[1] + p.z] } : {}) })) : []; });
  console.log(`bus stops: ${busStops.length}`);
  fs.mkdirSync(dir, { recursive: true });
  const index = { v: 3, q: Q, source: 'OpenStreetMap contributors, ODbL', frame: 'city frame: metres, x east, z south, origin = the city site', grid: K.GRID, plots: plots.map((p) => ({ id: p.id, x: r2(p.x), z: r2(p.z) })), plotHalf: PLOT_HALF, tiles: [] };
  const plotMask = (pts) => { let m = 0; plots.forEach((p, k) => { for (let i = 0; i < pts.length; i += 2) if (Math.abs(pts[i] - p.x) < PLOT_HALF && Math.abs(pts[i + 1] - p.z) < PLOT_HALF) { m |= 1 << k; break; } }); return m; };
  let total = 0; const t0 = Date.now(), fur = {}, heads = [], HEADS = ['car', 'mast', 'ped', 'tram'];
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
      routes: [], busStops: busStops.filter((b) => inBox(C, b.p[0], b.p[1])).map((b) => ({ ...b, p: to(b.p), ...(b.sp ? { sp: to(b.sp) } : {}) })), busLines: [],
    };
    if (!osm.roads.length && !osm.buildings.length) continue;
    const sites = K.nearRingSites('kosice', O);
    const plan = K.planNearRing(osm, {
      towers: plots.map((p) => ({ x: p.x - O.x, z: p.z - O.z, r: K.TOWER_R })), landmarks: sites.landmarks, lots: sites.lots, ground: sites.ground, tile: true, modelParks: K.modelParkRings('kosice', O),
      paved: K.pavedRings('kosice', O), trims: K.buildingTrims('kosice', O), woods: K.woodRings('kosice', O), square: K.squareSpec('kosice', O),
      // S0033 03: where a tile and its neighbours, or a tile and a near ring (it hands over EXTRACT_CUT inside PLOT_HALF, and what lies between is cut off in its extract), must decide alike about the ends of pavements
      keep: {
        edge: (x, z) => { const X = x + O.x, Z = z + O.z, e = K.EXTRACT_CUT; return X < C[0] + e || X > C[2] - e || Z < C[1] + e || Z > C[3] - e || plots.some((p) => { const d = Math.max(Math.abs(X - p.x), Math.abs(Z - p.z)); return d > PLOT_HALF - e && d < PLOT_HALF; }); },
        line: (x, z) => { const u = (x + O.x - B[0]) / (B[2] - B[0]), v = (z + O.z - B[1]) / (B[3] - B[1]); return Math.abs(u - Math.round(u)) * (B[2] - B[0]) < 2 || Math.abs(v - Math.round(v)) * (B[3] - B[1]) < 2; },
      },
    });
    const P = plan.osm, d = plan.detail, own = (x, z) => inBox(B, x + O.x, z + O.z), touches = (p, m = 0) => hit(boxOf(p.map((v, k) => (k % 2 ? v + O.z : v + O.x))), [B[0] - m, B[1] - m, B[2] + m, B[3] + m]);       // m: how far the thing reaches to either side of its line (S0029: a street whose centre line runs just outside the tile was cut along the border)
    const t = { v: 1, i, j, box: B, source: zone.source };
    // the ground of the streets as the near ring draws it (js/core/street-surface.ts, S0029): carriageways [width, 1 street / 0 service way], fills, corners, footways, the bits of them on grass beds
    const S = plan.surface, L = K.layersOfPlan(plan), wide = 48;       // m: read so far round the tile, a slit that crosses the border is seen whole from both sides (S0033 03)
    L.box = [B[0] - O.x - wide, B[1] - O.z - wide, B[2] - O.x + wide, B[3] - O.z + wide];
    t.patches = K.surfacePatches(L).filter((g) => touches(g.p)).map((g) => [['path', 'road', 'bed', 'top'].indexOf(g.k), ...back(g.p)]);
    t.car = S.cars.filter((r) => touches(r.p, r.w / 2)).map((r) => [r2(r.w), r.street ? 1 : 0, ...back(r.p)]);
    t.fills = S.fills.filter((p) => touches(p)).map(back); t.corners = S.corners.filter((p) => touches(p)).map(back);
    t.paths = S.paths.filter((q) => touches(q.p, q.w / 2)).map((q) => [r2(q.w), ...back(q.p)]); t.over = S.over.filter((q) => touches(q.p, q.w / 2)).map((q) => [r2(q.w), ...back(q.p)]);
    const sq = plan.square?.ring;
    t.paved = (plan.site.paved ?? []).filter((g) => touches(g.r)).map((g) => [sq && g.r.length === sq.length && g.r.every((v, k) => v === sq[k]) ? 1 : 0, ...back(g.r)]);
    t.courts = (plan.site.courts ?? []).filter((g) => touches(g.r)).map((g) => back(g.r));
    t.cut = S.cut.filter((p) => touches(p)).map(back);
    t.lots = S.lots.filter((p) => touches(p)).map(back); t.bays = S.bays.filter((p) => touches(p)).map(back); t.lotCorners = S.lotCorners.filter((p) => touches(p)).map(back);
    t.kerbs = S.kerbs.filter(([x0, z0, x1, z1]) => own((x0 + x1) / 2, (z0 + z1) / 2)).flatMap(back);
    t.curbs = S.parkKerbs.flatMap(([x0, z0, x1, z1]) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3)), o = []; for (let k = 0; k < n; k++) { const c = [x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n, x0 + (x1 - x0) * (k + 1) / n, z0 + (z1 - z0) * (k + 1) / n]; if (own((c[0] + c[2]) / 2, (c[1] + c[3]) / 2)) o.push(...back(c)); } return o; });      // in 3 m pieces, each in the tile that holds its middle
    const paint = [], quad = (cx, cz, tx, tz, hl, hw) => { if (own(cx, cz)) paint.push(...back([cx, cz]), r2(tx * 1000) / 1000, r2(tz * 1000) / 1000, r2(hl), r2(hw)); };
    for (const z of d.zebras) { const tx = Math.sin(z.rot), tz = Math.cos(z.rot), nx = -tz, nz = tx, n = Math.floor(z.w + 1e-3); for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 1.0; quad(z.x + nx * o, z.z + nz * o, tx, tz, 1.5, 0.25); } }
    for (const s of d.stopLines) { const tx = Math.sin(s.rot), tz = Math.cos(s.rot); quad(s.x + tz * s.w / 2, s.z - tx * s.w / 2, -tz, tx, s.w / 2, 0.2); }
    for (const [x0, z0, x1, z1] of d.dashes) { const l = Math.hypot(x1 - x0, z1 - z0) || 1; quad((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / l, (z1 - z0) / l, l / 2, 0.07); }
    for (const b of plan.roads?.bays ?? []) {      // the white lines of the parking bays (js/near-ring.ts)
      const hx = Math.sin(b.rot), hz = Math.cos(b.rot), rx = hz, rz = -hx, along = b.w < b.l;
      for (const k of [-1, 1]) { const [cx, cz] = along ? [b.x + rx * k * b.w / 2, b.z + rz * k * b.w / 2] : [b.x + hx * k * b.l / 2, b.z + hz * k * b.l / 2], [dx, dz, h] = along ? [hx, hz, b.l / 2] : [rx, rz, b.w / 2]; quad(cx, cz, dx, dz, h, 0.055); }
    }
    t.paint = paint;
    // track beds (paved beside a road, grass elsewhere), bed aprons, rails at the real gauge, the old tracks of Hlavna, bike lanes
    t.beds = S.beds.runs.filter((b) => b.p.length >= 4 && touches(b.p, 1.6)).map((b) => [b.paved ? 1 : 0, ...back(b.p)]);
    t.bedFills = S.beds.pavedAprons.filter((p) => touches(p)).map(back); t.grassFills = S.beds.grassAprons.filter((p) => touches(p)).map(back);
    t.zebras = d.zebras.map((z) => K.boxRing(z.x, z.z, z.w / 2 + 0.75, 1.75, z.rot)).filter((p) => touches(p)).map(back);
    t.plats = plan.platforms.map((q) => K.platformRing(plan.tramLines[q.line], q.s, q.side, q.off ?? 2.75, q.w ?? 2.2, q.r || 7)).filter((p) => touches(p)).map(back);
    t.rails = plan.tramLines.flatMap((r) => [-1, 1].map((s) => K.offsetLine(r.p, s * 1.435 / 2))).filter((p) => touches(p, 1)).map(back);
    t.old = plan.oldTracks.filter((p) => p.length >= 4 && touches(p, 1.5)).map(back);
    t.bikes = plan.bikeLanes.filter((l) => l.p.length >= 4 && touches(l.p, l.w / 2)).map((l) => [r2(l.w), l.cycleway ? (l.ow ? 2 : 1) : 0, ...back(l.p)]);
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
    // S0040: the street furniture as the near ring places it, for the whole city in one file (js/city-furniture.ts): places in 1/Q m of the city frame, directions in 1/1000 rad
    const put = (k, x, z, r) => { if (own(x, z)) { const [X, Z] = back([x, z]); (fur[k] ??= []).push(Math.round(X * Q), Math.round(Z * Q), Math.round(r * 1000)); } };
    for (const [x, , z, r] of plan.benches) put('bench', x, z, r);
    for (const [k, list] of Object.entries(plan.items)) for (const [x, , z, r] of list) put(k, x, z, r);
    for (const [x, z] of plan.bushes) put('bush', x, z, 0); for (const [x, z, r] of plan.hedges) put('hedge', x, z, r); for (const [x, z, r] of plan.poles) put('pole', x, z, r);
    for (const [x, , z, r] of plan.lamps) put('streetlight', x, z, r); for (const [x, , z, r] of plan.cars) put('car', x, z, r);
    for (const h of K.planHeads(d.lights)) if (own(h.px, h.pz)) heads.push(HEADS.indexOf(h.kind), ...[...back([h.x, h.z]), h.rot * 1000 / Q, ...back([h.px, h.pz])].map((v) => Math.round(v * Q)));       // the heads of the traffic lights with the foot of their pole
    // encode: every coordinate relative to the tile corner in 1/Q m; lines cut to the tile (plus a margin) and thinned, rings cut to the tile
    const E = encoder(B), pairs = (list, head) => list.flatMap((row) => E.lines(row.slice(head)).map((c) => [...row.slice(0, head).map((v) => Math.round(v * Q)), ...c]));
    const T = { v: 3, q: Q, i, j, box: B, source: zone.source,
      car: pairs(t.car, 2), paths: pairs(t.paths, 1), over: pairs(t.over, 1), beds: pairs(t.beds, 1), bikes: pairs(t.bikes, 2), rails: t.rails.flatMap((p) => E.lines(p, 0.02)), old: t.old.flatMap((p) => E.lines(p, 0.02)),
      fills: t.fills.map(E.ring).filter(Boolean), corners: t.corners.map(E.ring).filter(Boolean), lotCorners: t.lotCorners.map(E.ring).filter(Boolean), grassFills: t.grassFills.map(E.ring).filter(Boolean), zebras: t.zebras.map(E.ring).filter(Boolean), plats: t.plats.map(E.ring).filter(Boolean),
      patches: t.patches.map((g) => { const r = E.ring(g.slice(1)); return r && [g[0], ...K.packRing(r, 1)]; }).filter((r) => r && r.length >= 7), lots: t.lots.map(E.ring).filter(Boolean), bays: t.bays.map(E.ring).filter(Boolean), bedFills: t.bedFills.map(E.ring).filter(Boolean), water: t.water.map(E.ring).filter(Boolean),
      courts: t.courts.map(E.ring).filter(Boolean), cut: t.cut.map(E.ring).filter(Boolean), paved: t.paved.map((g) => { const r = E.ring(g.slice(1)); return r && [g[0], ...r]; }).filter(Boolean), parks: t.parks.map((g) => { const r = E.ring(g.slice(1)); return r && [g[0], ...r]; }).filter(Boolean),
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
  fs.writeFileSync(path.join(dir, 'furniture.json'), JSON.stringify({ v: 1, q: Q, heads, items: fur }));
  console.log(`corridor: ${index.tiles.length} tiles, ${(total / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
