// S0029: closes the slits between the street surfaces of every plot. Reads assets/levels/<id>/plots/<plotId>.json, plans the near ring exactly as the game does
// (`planNearRing` of js/core/placement.ts), finds the slits (js/core/surface-patches.ts) and writes them back into the extract as `patches`. The city tiles get theirs in
// scripts/corridor-bake.mjs; a slit that crosses the line where the near ring hands over to the tiles is taken from them, so the tiles come first. Run both after every change of
// the extract or of the street rules (tests/core/even-roads.test.ts says when the patches are out of date):
//   node scripts/build-osm-level.mjs kosice corridor
//   node scripts/road-patches.mjs kosice
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), id = process.argv[2] ?? 'kosice';
const out = path.join(os.tmpdir(), `road-patches-${process.pid}.mjs`);
await build({ stdin: { contents: `import './js/landmarks/sturova.ts';\nimport './js/landmarks/galeria.ts';\nexport { planNearRing, towerCircles } from './js/core/placement.ts';\nexport { nearRingSites, modelParkRings, pavedRings, buildingTrims, woodRings, squareSpec } from './js/core/landmark-sites.ts';\nexport { layersOfPlan, patchesOfTiles } from './js/core/road-layers.ts';\nexport { CITY_TILES } from './js/config.ts';\nexport { surfacePatches } from './js/core/surface-patches.ts';\nexport { packRing } from './js/core/geometry2d.ts';\nexport { LEVELS } from './js/levels.ts';`, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
  // the landmark modules are read only for their footprints (as in scripts/corridor-bake.mjs)
  plugins: [{ name: 'stub', setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (/landmarks[\\/]/.test(a.importer) && !/core\//.test(a.path) ? { path: a.path, namespace: 'stub' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'const f = function () { return p; }; const p = new Proxy(f, { get: (_t, k) => (k === "__esModule" ? false : p), construct: () => p }); module.exports = p;', loader: 'js' }));
  } }] });
const K = await import(out); fs.rmSync(out, { force: true });
const city = K.LEVELS.find((l) => l.id === id), c0 = city.site, plots = city.district.plots;
const dir = path.join(root, 'assets', 'levels', id, 'corridor'), tiles = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^\d+_\d+\.json$/.test(f)).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : [];
for (const p of plots) {
  const file = path.join(root, 'assets', 'levels', id, 'plots', `${p.id}.json`), osm = JSON.parse(fs.readFileSync(file, 'utf8')); delete osm.patches;
  const off = { x: (p.site.lon - c0.lon) * 111320 * Math.cos(c0.lat * Math.PI / 180), z: -(p.site.lat - c0.lat) * 111320 }, sites = K.nearRingSites(id, off);
  const plan = K.planNearRing(osm, { towers: K.towerCircles(c0, plots, p.id, osm.half), landmarks: sites.landmarks, modelParks: K.modelParkRings(id, off), paved: K.pavedRings(id, off), trims: K.buildingTrims(id, off), woods: K.woodRings(id, off), lots: sites.lots, ground: sites.ground, square: K.squareSpec(id, off) });
  osm.patches = K.surfacePatches(K.layersOfPlan(plan), { tile: K.patchesOfTiles(tiles, off), h: K.CITY_TILES.plotHalf - K.CITY_TILES.seam }).map((q) => ({ k: q.k, p: K.packRing(q.p, 10) }));
  const s = JSON.stringify(osm); fs.writeFileSync(file, s);
  console.log(`${p.id}: ${osm.patches.length} patches, ${(s.length / 1024).toFixed(0)} KB`);
}
