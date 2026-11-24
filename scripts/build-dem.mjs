// Builds the heightmap of the Kosice basin from open elevation data (S0005 04).
//   node scripts/build-dem.mjs [cacheDir]      (default cacheDir: <os tmp>/skyline-dem; it must be an empty folder or one made by this script)
// Source: AWS Terrain Tiles, Terrarium PNG, zoom 13 (https://registry.opendata.aws/terrain-tiles/): elevation = R*256 + G + B/256 - 32768 metres.
// Output (assets/levels/kosice/): dem.bin = N x N Uint16 little endian, decimetres above sea level, row j = z from north (-HALF) to south, column i = x from west;
//   dem.json = { n, half, ... river } where river is the Hornad centre line x(z) (lowest valley floor near the old guess), sampled every `dz` metres.
// Frame as in the game: origin = the city site, x east, z south, metres. The tiles are only read (zlib + PNG filters), nothing is run from the cache.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const SITE = { lat: 48.72100, lon: 21.25755 }, HALF = 7000, N = 512, Z = 13, TILE = 256;
const cache = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'skyline-dem'));
const out = path.resolve(import.meta.dirname, '../assets/levels/kosice');
fs.mkdirSync(cache, { recursive: true });
const mLat = 111320, mLon = 111320 * Math.cos(SITE.lat * Math.PI / 180);
const merc = (lat, lon) => { const n = 2 ** Z * TILE; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n]; };   // world pixel
const [px0, py0] = merc(SITE.lat + HALF / mLat, SITE.lon - HALF / mLon), [px1, py1] = merc(SITE.lat - HALF / mLat, SITE.lon + HALF / mLon);
const tx0 = Math.floor(px0 / TILE) - 1, tx1 = Math.floor(px1 / TILE) + 1, ty0 = Math.floor(py0 / TILE) - 1, ty1 = Math.floor(py1 / TILE) + 1;

function decodePng(buf) {                                   // 8-bit RGB or RGBA, non-interlaced: what Terrarium tiles are
  let pos = 8, w = 0, h = 0, ch = 3; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported PNG'); ch = data[9] === 6 ? 4 : data[9] === 2 ? 3 : 0; if (!ch) throw new Error('unsupported colour type'); }
    else if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * ch, img = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? img[y * stride + x - ch] : 0, b = y ? img[(y - 1) * stride + x] : 0, c = x >= ch && y ? img[(y - 1) * stride + x - ch] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      img[y * stride + x] = v & 255;
    }
  }
  return { w, h, ch, img };
}

const tiles = new Map();
for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
  const file = path.join(cache, `z${Z}_${tx}_${ty}.png`);
  if (!fs.existsSync(file)) {
    const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`);
    if (!res.ok) throw new Error(`tile ${tx}/${ty}: HTTP ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  tiles.set(`${tx},${ty}`, decodePng(fs.readFileSync(file)));
}
const elev = (X, Y) => {                                    // world pixel (integers) -> metres
  const t = tiles.get(`${Math.floor(X / TILE)},${Math.floor(Y / TILE)}`); if (!t) throw new Error('outside the tiles');
  const k = ((Y % TILE) * TILE + (X % TILE)) * t.ch; return t.img[k] * 256 + t.img[k + 1] + t.img[k + 2] / 256 - 32768;
};
const bilinear = (X, Y) => { const x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; return (elev(x, y) * (1 - fx) + elev(x + 1, y) * fx) * (1 - fy) + (elev(x, y + 1) * (1 - fx) + elev(x + 1, y + 1) * fx) * fy; };

const cell = 2 * HALF / N, data = new Uint16Array(N * N), grid = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  let s = 0;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {       // mean of 3 x 3 samples over the cell
    const x = -HALF + (i + (a + 0.5) / 3) * cell, z = -HALF + (j + (b + 0.5) / 3) * cell;
    const [X, Y] = merc(SITE.lat - z / mLat, SITE.lon + x / mLon); s += bilinear(X, Y);
  }
  grid[j * N + i] = s / 9; data[j * N + i] = Math.round(s / 9 * 10);
}
// Hornad: for every 100 m of z the lowest point of the valley floor within +-400 m of the previous guess, then smoothed
const dz = 100, rows = Math.round(2 * HALF / dz) + 1, river = new Array(rows).fill(0), mid = Math.round((HALF + 500) / dz);
const track = (from, step) => {                                    // follow the valley floor away from the seed at z = 0 (about 560 m west of the site, as found in the data)
  let guess = -560;
  for (let r = from; r >= 0 && r < rows; r += step) {
    const z = -HALF + r * dz, j = Math.min(N - 1, Math.floor((z + HALF) / cell));
    let best = guess, bh = 1e9;
    const W = z < 1000 ? 200 : 300, K = z < 1000 ? 0.03 : 0.008;      // stiff in the city and north of it, free where the valley bends south-east
    for (let x = guess - W; x <= guess + W; x += 20) {
      const i = Math.min(N - 1, Math.max(0, Math.floor((x + HALF) / cell))), h = grid[j * N + i] + Math.abs(x - guess) * K;
      if (h < bh) { bh = h; best = x; }
    }
    river[r] = best; guess = guess * 0.4 + best * 0.6;
  }
};
track(mid, 1); track(mid - 1, -1);
const smooth = river.map((_, i) => { let s = 0, n = 0; for (let k = -5; k <= 5; k++) if (river[i + k] !== undefined) { s += river[i + k]; n++; } return Math.round(s / n); });
fs.writeFileSync(path.join(out, 'dem.bin'), Buffer.from(data.buffer));
const siteH = grid[Math.floor(HALF / cell) * N + Math.floor(HALF / cell)];
fs.writeFileSync(path.join(out, 'dem.json'), JSON.stringify({ n: N, half: HALF, site: SITE, siteElevation: Math.round(siteH * 10) / 10, riverDz: dz, riverZ0: -HALF, riverX: smooth }) + '\n');
console.log(`dem.bin ${N}x${N} (${cell.toFixed(1)} m cells), site ${siteH.toFixed(1)} m, min ${grid.reduce((a, b) => Math.min(a, b)).toFixed(0)}, max ${grid.reduce((a, b) => Math.max(a, b)).toFixed(0)}, river x ${Math.min(...smooth)}..${Math.max(...smooth)}`);

// ── second, coarser map to +-20 km (S0005 05): Cierna hora, the Volovske vrchy and the hills round the basin close the horizon ──
// Terrarium zoom 11 (~50 m pixels), 400 x 400 cells of 100 m -> dem2.bin (Uint16 decimetres, same layout as dem.bin) and dem2.json { n, half }.
const HALF2 = 20000, N2 = 400, Z2 = 11;
const merc2 = (lat, lon) => { const n = 2 ** Z2 * TILE; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n]; };
const [qx0, qy0] = merc2(SITE.lat + HALF2 / mLat, SITE.lon - HALF2 / mLon), [qx1, qy1] = merc2(SITE.lat - HALF2 / mLat, SITE.lon + HALF2 / mLon);
const tiles2 = new Map();
for (let ty = Math.floor(qy0 / TILE) - 1; ty <= Math.floor(qy1 / TILE) + 1; ty++) for (let tx = Math.floor(qx0 / TILE) - 1; tx <= Math.floor(qx1 / TILE) + 1; tx++) {
  const file = path.join(cache, `z${Z2}_${tx}_${ty}.png`);
  if (!fs.existsSync(file)) {
    const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z2}/${tx}/${ty}.png`);
    if (!res.ok) throw new Error(`tile z${Z2} ${tx}/${ty}: HTTP ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  tiles2.set(`${tx},${ty}`, decodePng(fs.readFileSync(file)));
}
const elev2 = (X, Y) => { const t = tiles2.get(`${Math.floor(X / TILE)},${Math.floor(Y / TILE)}`); if (!t) throw new Error('outside the tiles'); const k = ((Y % TILE) * TILE + (X % TILE)) * t.ch; return t.img[k] * 256 + t.img[k + 1] + t.img[k + 2] / 256 - 32768; };
const bil2 = (X, Y) => { const x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; return (elev2(x, y) * (1 - fx) + elev2(x + 1, y) * fx) * (1 - fy) + (elev2(x, y + 1) * (1 - fx) + elev2(x + 1, y + 1) * fx) * fy; };
const cell2 = 2 * HALF2 / N2, data2 = new Uint16Array(N2 * N2);
let max2 = 0;
for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) {
  let s = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const x = -HALF2 + (i + (a + 0.5) / 2) * cell2, z = -HALF2 + (j + (b + 0.5) / 2) * cell2;
    const [X, Y] = merc2(SITE.lat - z / mLat, SITE.lon + x / mLon); s += bil2(X, Y);
  }
  data2[j * N2 + i] = Math.round(s / 4 * 10); max2 = Math.max(max2, s / 4);
}
fs.writeFileSync(path.join(out, 'dem2.bin'), Buffer.from(data2.buffer));
fs.writeFileSync(path.join(out, 'dem2.json'), JSON.stringify({ n: N2, half: HALF2 }) + '\n');
console.log(`dem2.bin ${N2}x${N2} (${cell2.toFixed(0)} m cells, +-${HALF2 / 1000} km), max ${max2.toFixed(0)} m`);
