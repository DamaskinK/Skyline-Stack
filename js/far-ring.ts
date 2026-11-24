// Middle and far ring of a real-city level: Kosice-style buildings from ~330 m to ~1.5 km (merged per facade variant, no shadows),
// and a stylised horizon: ground texture with fields, woods and the city, rounded wooded hills, the Hornad river.
// Frame as in near-ring.js: 1 unit = 1 m, x east, z south, north = -z, origin = build site.
// Relief: the real heightmap of the Kosice basin (assets/levels/kosice/dem.bin, scripts/build-dem.mjs from AWS Terrain Tiles): Cierna hora and the
// Volovske vrchy rise in the north and west, the Hornad runs about 500 m west of the old town and bends south-east, the basin opens east and south.
import * as THREE from 'three';
import { CAM_OFFSETS } from './config.js';
import { canvas2d } from './textures.js';
import { Builder, hash, insideRing, material, mesh, calmMat, pitchedRoof, OLD_PALETTE, PLAIN_PALETTE, ROOF_COLORS } from './near-ring.js';
import { level, plotOffset } from './level-scene.js';
import { cityById } from './levels.js';
import { loadDistrictProgress } from './settings.js';
import { FacadeBuilder, addFacadeWall, facadesReady } from './baked-facades.js';
import { PANEL_SCHEMES } from './house-kit.js';
import { tileRoofTex, roofTex, STOREY_H, STOREY_W } from './textures.js';
import type { Vec } from './near-ring.js';
import { ringBox, ringRing, circleRing, boxHit } from './core/geometry2d.js';
import type { Box4 } from './core/geometry2d.js';
import type { Pt2 } from './types.js';

const EXT = 6500, TEX = 7000;                      // terrain radius round the plot (the heightmap covers +-7000 m round the city site)
const sstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function vn(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x: number, z: number, o = 4): number { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vn(x * f + i * 17.3, z * f - i * 9.1); a *= 0.5; f *= 2; } return s / (1 - 0.5 ** o); }
const bearing = (x: number, z: number): number => { let b = Math.atan2(x, -z) * 180 / Math.PI; if (b < 0) b += 360; return b; };   // 0 north, 90 east
const gauss = (b: number, c: number, w: number): number => { let d = Math.abs(b - c); if (d > 180) d = 360 - d; return Math.exp(-((d / w) ** 2)); };
// ── real relief ──
// dem.bin: N x N Uint16, decimetres above sea level, cell (i, j) = x from the west, z from the north, +-half metres round the city site.
export interface DemMeta { n: number; half: number; siteElevation: number; riverDz: number; riverZ0: number; riverX: number[] }
let DEM: Uint16Array | null = null, META: DemMeta | null = null;
export function setDem(buf: ArrayBuffer | undefined, meta: DemMeta | undefined): void { if (buf && meta) { DEM = new Uint16Array(buf); META = meta; } }
// elevation above sea level (metres) at (x, z) of the city frame, bilinear, edges clamped; without data a flat 213 m
function elevation(x: number, z: number): number {
  if (!DEM || !META) return 213;
  const n = META.n, c = 2 * META.half / n, u = Math.min(n - 1.001, Math.max(0, (x + META.half) / c - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z + META.half) / c - 0.5));
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, a = DEM[j * n + i], b = DEM[j * n + i + 1], d = DEM[(j + 1) * n + i], e = DEM[(j + 1) * n + i + 1];
  return (a + (b - a) * fx + (d - a) * fz + (a - b - d + e) * fx * fz) / 10;
}
// the Hornad centre line x(z), from the valley floor of the heightmap
const riverX = (z: number): number => {
  if (!META) return -500;
  const f = Math.min(META.riverX.length - 1.001, Math.max(0, (z - META.riverZ0) / META.riverDz)), i = Math.floor(f);
  return META.riverX[i] + (META.riverX[i + 1] - META.riverX[i]) * (f - i);
};
const RIVER_CLEAR = 60;                // the river is up to 96 m wide (34 + 14 either side of its centre); houses stay this far from its centre line

// ground height at (x, z) in metres, relative to the ground of the plot being played (the near ring sits at y = 0): the real relief minus the plot's own
// elevation, flattened to a pad round the plot (flat to 330 m, the real slope from 1100 m) so it never pokes through the near ring.
// Frame of the city: origin = the city's site. A district plot far from it is built with `plot` set: the rings are offset by the plot's position
// (the group moves, nothing is regenerated).
let FLAT: Pt2 | null = null;
export function terrainY(x: number, z: number): number {
  const p = FLAT || { x: 0, z: 0 };
  let h = elevation(x, z) - elevation(p.x, p.z);
  const dx = Math.abs(x - riverX(z)); h -= 3 * (1 - sstep(35, 110, dx));          // the Hornad bed
  return h * sstep(330, 1100, Math.hypot(x - p.x, z - p.z));
}
// city outline: the edge of the built-up area depends on direction (woods close in on the north-west)
const cityRadius = (x: number, z: number): number => { const b = bearing(x, z); return 1500 - 380 * gauss(b, 345, 45) - 300 * gauss(b, 285, 40) + 260 * (fbm(x * 0.002, z * 0.002, 3) - 0.5); };

let groundCache: THREE.CanvasTexture | null = null;
function groundTexture(): THREE.CanvasTexture {
  if (groundCache) return groundCache;
  const N = 768, [c, g] = canvas2d(N, N), img = g.createImageData(N, N), px = img.data;
  const col = (hx: number): number[] => [(hx >> 16) & 255, (hx >> 8) & 255, hx & 255];
  const fields = [0xb2bd66, 0xd2c474, 0x8db057, 0xbf9f5c, 0x9dbb66, 0xc8b86a].map(col);
  const wood = [0x3d6b3a, 0x2f5a35, 0x46733c].map(col), urban = col(0x7b776e), garden = col(0x93a171), riparian = col(0x7fa65c), meadow = col(0x86ad62);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -TEX + (i + 0.5) / N * 2 * TEX, z = -TEX + (j + 0.5) / N * 2 * TEX, d = Math.hypot(x, z), h = elevation(x, z) - (META ? META.siteElevation : 213);
    const slope = Math.hypot(elevation(x + 40, z) - elevation(x - 40, z), elevation(x, z + 40) - elevation(x, z - 40)) / 80;
    const wx = x + (fbm(x * 0.0015, z * 0.0015, 2) - 0.5) * 500, wz = z + (fbm(x * 0.0015 + 9, z * 0.0015, 2) - 0.5) * 500;
    const cell = hash(Math.floor(wx / 210), Math.floor(wz / 150));
    let rgb = fields[Math.floor(cell * 97) % fields.length];
    const wd = fbm(x * 0.0018 + 4, z * 0.0018 + 2, 3);
    if (h > 75 || slope > 0.3 || (h > 40 && wd > 0.4) || (d > 2200 && wd > 0.6)) rgb = wood[Math.floor(hash(Math.floor(wx / 90), Math.floor(wz / 90)) * 3)];
    else if (h > 14 && cell > 0.5) rgb = meadow;
    const R = cityRadius(x, z);
    if (d < R) rgb = hash(Math.floor(x / 64), Math.floor(z / 64)) < 0.07 ? garden : urban;       // streets and yards under the buildings
    else if (d < R + 220) rgb = cell < 0.5 ? garden : rgb;
    if (Math.abs(x - riverX(z)) < 200) rgb = riparian;
    const n = 0.93 + 0.14 * vn(x * 0.05, z * 0.05), k = (j * N + i) * 4;
    px[k] = Math.min(255, rgb[0] * n); px[k + 1] = Math.min(255, rgb[1] * n); px[k + 2] = Math.min(255, rgb[2] * n); px[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return (groundCache = t);
}

// fog that never reaches 100 %: the hills stay a faint layered silhouette against the horizon instead of vanishing
function hazeFog<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        fogFactor = min(fogFactor, 0.30 + 0.36 * clamp((vFogDepth - 1500.0) / 3000.0, 0.0, 1.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
      #endif`);
  };
  return m;
}

function terrainMesh(): THREE.Mesh {
  const K = 72, A = 256, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k <= K; k++) {
    const r = EXT * (k / K) ** 2.2;
    for (let a = 0; a < A; a++) {
      const th = a / A * Math.PI * 2, x = (FLAT ? FLAT.x : 0) + Math.sin(th) * r, z = (FLAT ? FLAT.z : 0) - Math.cos(th) * r;
      pos.push(x, terrainY(x, z) - 0.1, z); uv.push((x + TEX) / (2 * TEX), 1 - (z + TEX) / (2 * TEX));
    }
  }
  for (let k = 0; k < K; k++) for (let a = 0; a < A; a++) {
    const a1 = (a + 1) % A, p0 = k * A + a, p1 = k * A + a1, p2 = (k + 1) * A + a, p3 = (k + 1) * A + a1;
    idx.push(p0, p1, p2, p1, p3, p2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, hazeFog(new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 })));
  m.frustumCulled = false; m.name = 'terrain'; return m;
}

function riverMesh(nearBox: Box4): THREE.Mesh {
  const pos: number[] = [], idx: number[] = [], N = 230, z0 = -6900, z1 = 6900;
  for (let i = 0; i <= N; i++) {
    const z = z0 + (z1 - z0) * i / N, x = riverX(z), w = 34 + 14 * Math.sin(z / 300), y = terrainY(x, z) + 1.6;
    pos.push(x - w, y, z, x + w, y, z);
  }
  for (let i = 0; i < N; i++) {                                                    // a stretch inside the square of the near ring (flat ground at y = 0) is left out
    const za = z0 + (z1 - z0) * i / N, zb = z0 + (z1 - z0) * (i + 1) / N, xa = riverX(za), xb = riverX(zb), wm = 60;
    if (boxHit([Math.min(xa, xb) - wm, za, Math.max(xa, xb) + wm, zb], nearBox)) continue;
    idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = hazeFog(new THREE.MeshStandardMaterial({ color: 0x5d8fb0, roughness: 0.2, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const r = new THREE.Mesh(geo, m); r.frustumCulled = false; r.name = 'hornad'; return r;
}

// ── buildings ──
const rectRing = (cx: number, cz: number, w: number, d: number, rot: number): number[] => {
  const c = Math.cos(rot), s = Math.sin(rot), out: number[] = [];
  for (const [u, v] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) out.push(cx + u * c - v * s, cz + u * s + v * c);
  return out;
};
function addWalls(W: Builder, p: number[], y0: number, h: number): void {
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = p[2 * i], z0 = p[2 * i + 1], x1 = p[2 * j], z1 = p[2 * j + 1], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), reps = Math.max(1, Math.round(l / STOREY_W));
    const nn: Vec = [dz / l, 0, -dx / l], uf = (q: Vec): [number, number] => [Math.hypot(q[0] - x0, q[2] - z0) / l * reps, (q[1] - y0) / STOREY_H];
    const A = [x0, y0, z0], B = [x1, y0, z1], C = [x1, y0 + h, z1], D = [x0, y0 + h, z0];
    W.tri(A, B, C, nn, uf); W.tri(A, C, D, nn, uf);
  }
}

// Circles (city frame) round the sites of the finished towers of the city being played: the middle ring keeps its buildings off them
// so no house stands under a tower (S0002 06). The plot being played is the origin of the near ring and needs none.
const SITE_CLEAR_M = 48;
function finishedSiteCircles(): { x: number; z: number; r: number }[] {
  try {
    const lid = level.id; if (!lid) return [];                                        // no level loaded: nothing finished to clear
    const city = cityById(lid), done = loadDistrictProgress().cities[lid]?.plots || {};
    return (city?.district?.plots || []).filter((p) => p.id !== level.plotId && done[p.id]?.counted && done[p.id].bestHeight > 0)
      .map((p) => { const o = plotOffset(lid, p); return { x: o.x, z: o.z, r: SITE_CLEAR_M }; });
  } catch { return []; }
}

// opts.plot = { x, z }: where the plot (= the origin of the near ring) lies in the city frame, metres (default: the city's site).
// opts.inner: half-size of the square round the plot that the near ring already fills. opts.clear: [{ x, z, r }] circles (city frame) with hand-built landmarks.
export interface MiddleFarOptions { plot?: Pt2; inner?: number; clear?: { x: number; z: number; r: number }[] }
export function buildMiddleFar(opts: MiddleFarOptions = {}): THREE.Group {
  const plot = opts.plot || { x: 0, z: 0 }, inner = opts.inner || 340, clear = [...(opts.clear || []), ...(opts.plot ? finishedSiteCircles() : [])];
  FLAT = opts.plot ? plot : null;
  const group = new THREE.Group(); group.name = 'middle-far-ring';
  group.position.set(-plot.x, 0, -plot.z);                                           // city frame -> frame of the plot
  const inNear = (x: number, z: number): boolean => Math.max(Math.abs(x - plot.x), Math.abs(z - plot.z)) < inner || clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  // a footprint (not only its centre) must stay out of the square the near ring fills, the circles round finished towers and landmarks, the river
  // and every footprint placed before it (S0004 00); the rings placed are kept on userData for the placement audit
  const nearBox: Box4 = [plot.x - inner, plot.z - inner, plot.x + inner, plot.z + inner], clearRings = clear.map((c) => circleRing(c.x, c.z, c.r, 16));
  const footprints: { ring: number[]; box: Box4; kind: string }[] = [], grid = new Map<string, number[]>();
  const fits = (ring: number[]): boolean => {
    const b = ringBox(ring);
    if (boxHit(b, nearBox)) return false;
    for (let i = 0; i < ring.length; i += 2) if (Math.abs(ring[i] - riverX(ring[i + 1])) < RIVER_CLEAR) return false;
    for (const c of clearRings) if (ringRing(ring, c) === 0) return false;
    for (let gx = Math.floor(b[0] / 64); gx <= Math.floor(b[2] / 64); gx++) for (let gz = Math.floor(b[1] / 64); gz <= Math.floor(b[3] / 64); gz++)
      for (const i of grid.get(`${gx},${gz}`) || []) if (boxHit(b, footprints[i].box, 0.5) && ringRing(ring, footprints[i].ring) < 0.5) return false;
    return true;
  };
  const keep = (ring: number[], kind: string): void => {
    const b = ringBox(ring), i = footprints.push({ ring, box: b, kind }) - 1;
    for (let gx = Math.floor(b[0] / 64); gx <= Math.floor(b[2] / 64); gx++) for (let gz = Math.floor(b[1] / 64); gz <= Math.floor(b[3] / 64); gz++) { const k = `${gx},${gz}`; (grid.get(k) || grid.set(k, []).get(k) as number[]).push(i); }
  };
  group.userData.footprints = footprints; group.userData.rules = { near: nearBox, clear: clearRings, riverX, riverClear: RIVER_CLEAR };
  group.add(terrainMesh(), riverMesh(nearBox));

  const walls = new Map<string, { kind: string; hex: number; v: number; b: Builder }>(), tiles = new Builder(), flats = new Builder();
  const wallB = (kind: string, hex: number, v: number): Builder => { const k = `${kind}${hex}${v}`; let e = walls.get(k); if (!e) { e = { kind, hex, v, b: new Builder() }; walls.set(k, e); } return e.b; };
  const baked = facadesReady() ? new FacadeBuilder() : null;
  const ALPHA = 0.14, ca = Math.cos(ALPHA), sa = Math.sin(ALPHA), C = 60;                     // street lattice, turned a little off north
  // the default camera looks north-north-west past the tower: keep tall blocks out of that sector so the tower never melts into one
  const vx = -CAM_OFFSETS[0][0], vz = -CAM_OFFSETS[0][2], vl = Math.hypot(vx, vz);   // from the camera through the tower
  const blocksView = (x0: number, z0: number, h: number): boolean => { const x = x0 - plot.x, z = z0 - plot.z; return h > 22 && (x * vx + z * vz) / vl > 0 && Math.abs(x * vz - z * vx) / vl < 60; };
  const panelHex = [0xe7e3d9, 0xd9ddd8, 0xe8dcc6, 0xdfe4e6];
  let count = 0;
  const place = (kind: string, hex: number, v: number, cx: number, cz: number, w: number, d: number, rot: number, storeys: number, roof: string, rcol: THREE.Color | null, ty: number): boolean => {
    const h = storeys * STOREY_H;
    if (blocksView(cx, cz, h)) return false;
    const p = rectRing(cx, cz, w, d, rot), y0 = ty - 3;
    if (!fits(p)) return false;
    keep(p, kind);
    if (baked) {                                                                   // same atlas cells as the far houses of the near ring (js/baked-facades.ts)
      const style = kind === 'old' ? 'old' : kind === 'panel' ? 'panel' : 'mid', sc = PANEL_SCHEMES[(v + Math.floor(hash(cx, cz) * 7)) % PANEL_SCHEMES.length];
      const plaster = new THREE.Color(kind === 'panel' ? sc[0] : hex).multiplyScalar(0.94 + 0.12 * hash(cx * 3.1, cz * 1.7)), accent = new THREE.Color(sc[1]);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, dx = p[2 * j] - p[2 * i], dz = p[2 * j + 1] - p[2 * i + 1], l = Math.hypot(dx, dz);
        addFacadeWall({ b: baked, ox: p[2 * j], oz: p[2 * j + 1], tx: -dx / l, tz: -dz / l, nx: dz / l, nz: -dx / l, len: l, y0, h: h + 3, foundation: 3, storeys, style, pitched: roof !== 'flat', loggia: hash(cz, cx) > 0.5, end: l < 0.7 * Math.max(w, d), eh: hash(cx + i, cz) > 0.5 ? 1 : 0, q0: Math.floor(hash(cx, cz * 1.3) * 4), plaster, accent, seed: hash(cx, cz) * 50 + i, lean: true });
      }
    } else addWalls(wallB(kind, hex, v), p, y0, h + 3);
    if (roof === 'hip') pitchedRoof(tiles, p, ty + h, rcol as THREE.Color); else if (roof === 'low') pitchedRoof(tiles, p, ty + h, rcol as THREE.Color, 1.3);
    else if (roof !== 'open') {
      const pts: THREE.Vector2[] = []; for (let i = 0; i < p.length; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1]));
      const tris = THREE.ShapeUtils.triangulateShape(pts, []);
      for (const [i, j, k] of tris) flats.tri([pts[i].x, ty + h, pts[i].y], [pts[j].x, ty + h, pts[j].y], [pts[k].x, ty + h, pts[k].y], [0, 1, 0], (q) => [q[0] / 8, q[2] / 8]);
    }
    count++;
    return true;
  };
  const pick = <T,>(a: T[], r: number): T => a[Math.floor(r * a.length * 0.999)];
  for (let iu = -30; iu <= 30; iu++) for (let iv = -30; iv <= 30; iv++) {
    const u = iu * C, v = iv * C, x = u * ca - v * sa, z = u * sa + v * ca;
    if (inNear(x, z)) continue;
    const d = Math.hypot(x, z), R = cityRadius(x, z);
    if (d > R || Math.abs(x - riverX(z)) < 90) continue;
    const b = bearing(x, z), cell = hash(iu * 3.1, iv * 1.7), ty = terrainY(x, z);
    // zone by distance, nudged by direction and noise: old town and pre-war blocks, 1950s blocks, then prefab panel estates
    const dz = d + (fbm(x * 0.0025, z * 0.0025, 3) - 0.5) * 380 - 260 * gauss(b, 190, 45) - 200 * gauss(b, 235, 35) - 150 * gauss(b, 45, 30);
    if (cell < 0.06) continue;                                                       // a park or empty yard
    if (dz < 780) {
      for (let a = 0; a < 2; a++) for (let c2 = 0; c2 < 2; c2++) {
        const r1 = hash(iu * 7.3 + a, iv * 5.9 + c2);
        if (r1 < 0.08) continue;
        const w = 19 + hash(r1 * 91, a) * 9, dd = 17 + hash(r1 * 57, c2) * 9, st = 3 + Math.floor(hash(r1 * 13, iu) * 4);
        const vi = Math.floor(hash(r1 * 71, iv) * OLD_PALETTE.length);
        place('old', OLD_PALETTE[vi], vi, x + (a - 0.5) * 30 * ca - (c2 - 0.5) * 30 * sa + (r1 - 0.5) * 3, z + (a - 0.5) * 30 * sa + (c2 - 0.5) * 30 * ca + (r1 - 0.5) * 3, w, dd, ALPHA, st, 'hip', pick(ROOF_COLORS, hash(r1 * 33, 5)), ty);
      }
    } else if (dz < 1150) {
      for (let s = -1; s <= 1; s += 2) {
        const r1 = hash(iu * 2.9 + s, iv * 4.1);
        if (r1 < 0.1) continue;
        const w = 40 + hash(r1 * 19, 3) * 14, st = 4 + Math.floor(hash(r1 * 29, 4) * 3), vi = Math.floor(hash(r1 * 41, 6) * PLAIN_PALETTE.length);
        place('plain', PLAIN_PALETTE[vi], vi, x - sa * 15 * s, z + ca * 15 * s, w, 13, ALPHA, st, r1 > 0.55 ? 'low' : 'flat', pick(ROOF_COLORS, r1), ty);
      }
    } else if (dz > 1350 && cell > 0.55) {                                            // family houses on the edge
      for (let a = -1; a <= 1; a++) for (let c2 = -1; c2 <= 1; c2++) {
        const r1 = hash(iu * 6.1 + a, iv * 3.7 + c2);
        if (r1 < 0.2) continue;
        const vi = Math.floor(r1 * 977) % OLD_PALETTE.length;
        place('old', OLD_PALETTE[vi], vi, x + a * 19 * ca - c2 * 19 * sa, z + a * 19 * sa + c2 * 19 * ca, 10 + r1 * 3, 9 + r1 * 2, ALPHA, 2, 'hip', pick(ROOF_COLORS, hash(r1 * 5.7, 1)), ty);
      }
    } else {                                                                          // panelaky: parallel slabs and the odd point block
      const reg = hash(Math.floor(x / 420), Math.floor(z / 420)), turn = reg > 0.5 ? Math.PI / 2 : 0, pv = Math.floor(reg * 977) % 4;
      const r1 = hash(iu * 1.3, iv * 8.9), st = 8 + Math.floor(hash(reg * 31, 2) * 5);
      if (r1 < 0.3) place('panel', panelHex[pv], pv, x, z, 20, 20, ALPHA, 10 + Math.floor(r1 * 12), 'flat', null, ty);
      else place('panel', panelHex[pv], pv, x, z, 52 + r1 * 10, 12, ALPHA + turn, st, 'flat', null, ty);
    }
  }
  // church towers, here and there in the old town
  for (let i = 0; i < 9; i++) {
    const a = hash(i, 3.3) * Math.PI * 2, r = 380 + hash(i, 8.1) * 520, x = Math.sin(a) * r, z = -Math.cos(a) * r, ty = terrainY(x, z);
    if (inNear(x, z) || Math.abs(x - riverX(z)) < 90) continue;
    if (!place('old', 0xdad3c3, 99, x, z, 9, 9, ALPHA, 8, 'open', null, ty)) continue;
    const rr = rectRing(x, z, 9, 9, ALPHA); pitchedRoof(tiles, rr, ty + 8 * STOREY_H, new THREE.Color(i % 2 ? 0x5e8f7c : 0xa84c36), 13);
    place('old', 0xdad3c3, 99, x + 13 * Math.cos(ALPHA), z + 13 * Math.sin(ALPHA), 12, 26, ALPHA, 4, 'hip', pick(ROOF_COLORS, i / 9), ty);
  }
  group.userData.count = count;
  if (baked) { const bm = baked.mesh(group, false, 'middle-facades'); if (bm) bm.frustumCulled = false; }
  for (const { kind, hex, v, b } of walls.values()) if (!b.empty) (mesh(b, calmMat(hex, kind, v), group, false) as THREE.Mesh).frustumCulled = false;
  const tm = mesh(tiles, material(tileRoofTex, { vertexColors: true }), group); if (tm) tm.frustumCulled = false;
  const fm = mesh(flats, material(roofTex, { color: 0xa8a8a8 }), group); if (fm) fm.frustumCulled = false;
  return group;
}
