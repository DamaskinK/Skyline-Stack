/*
 * File:    js/far-ring.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Relief of the Kosice basin and the ground beyond the near ring.
 */
// Middle and far ring of a real-city level: the real relief (two heightmaps: 14 km in detail, 40 km coarse), the Hornad, and the real city of OpenStreetMap
// buildings (js/far-city.ts) from the edge of the near ring to 6 km; ground texture with fields, woods and the built-up area.
// Frame as in near-ring.js: 1 unit = 1 m, x east, z south, north = -z, origin = build site.
// Relief: the real heightmap of the Kosice basin (assets/levels/kosice/dem.bin, scripts/build-dem.mjs from AWS Terrain Tiles): Cierna hora and the
// Volovske vrchy rise in the north and west, the Hornad runs about 500 m west of the old town and bends south-east, the basin opens east and south.
import * as THREE from 'three';
import { canvas2d } from './textures.js';
import { hash } from './near-ring.js';
import { level, plotOffset } from './level-scene.js';
import { cityById } from './levels.js';
import { loadDistrictProgress } from './settings.js';
import { HAZE_FOG_GLSL } from './baked-facades.js';
import { buildFarCity, replaceFarBuildings, urbanAt, farCity } from './far-city.js';
import type { FarCityOpts, FarCityResult } from './far-city.js';
import { paintLand, buildFarTrees } from './far-land.js';
import { settings } from './settings.js';
import { aniso } from './aniso.js';
import { landmarkFootprints } from './landmarks/sturova.js';
import { landmarkFootprints as civicFootprints } from './landmarks/galeria.js';
import { landmarkFootprints as parkFootprints } from './landmarks/kulturpark.js';
import { FAR_IDS as auparkFarIds, landmarkFootprints as auparkFootprints } from './landmarks/aupark.js';
import { FAR_IDS as casinoFarIds, landmarkFootprints as casinoFootprints } from './landmarks/casinohotel.js';
import { FAR_IDS as dargovFarIds, landmarkFootprints as dargovFootprints } from './landmarks/dargov.js';
import { FAR_IDS as urbanFarIds, landmarkFootprints as urbanFootprints } from './landmarks/urbanmall.js';
import { FAR_IDS as duettFarIds, landmarkFootprints as duettFootprints } from './landmarks/duettcsob.js';
import { KOSICE_LANDMARKS } from './core/landmark-sites.js';
import { circleRing } from './core/geometry2d.js';
import type { Box4 } from './core/geometry2d.js';
import { inOuterRing } from './core/corridor.js';
import type { OuterRing } from './core/corridor.js';
import type { Pt2 } from './types.js';

const EXT = 6500, TEX = 9000, EXT2 = 20000, TEX2 = 20000, EXT_A = 2200, TEX_A = 4000;                      // terrain radius round the plot (the detailed heightmap covers +-7000 m round the city site; the outer ring runs to 20 km)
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
// dem2.bin: the same layout, coarser and wider (+-20 km, 100 m cells): Cierna hora, the Volovske vrchy and the hills round the basin close the horizon.
export interface DemMeta { n: number; half: number; siteElevation: number; riverDz: number; riverZ0: number; riverX: number[] }
export interface Dem2Meta { n: number; half: number }
let DEM: Uint16Array | null = null, META: DemMeta | null = null, DEM2: Uint16Array | null = null, META2: Dem2Meta | null = null;
let PLOT_ELEV = 213;
export function setDem(buf: ArrayBuffer | undefined, meta: DemMeta | undefined, buf2?: ArrayBuffer, meta2?: Dem2Meta): void {
  if (buf && meta) { DEM = new Uint16Array(buf); META = meta; }
  if (buf2 && meta2) { DEM2 = new Uint16Array(buf2); META2 = meta2; } else { DEM2 = null; META2 = null; }
}
const sample = (d: Uint16Array, n: number, half: number, x: number, z: number): number => {
  const c = 2 * half / n, u = Math.min(n - 1.001, Math.max(0, (x + half) / c - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z + half) / c - 0.5));
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, a = d[j * n + i], b = d[j * n + i + 1], e = d[(j + 1) * n + i], f = d[(j + 1) * n + i + 1];
  return (a + (b - a) * fx + (e - a) * fz + (a - b - e + f) * fx * fz) / 10;
};
// elevation above sea level (metres) at (x, z) of the city frame, bilinear, edges clamped; without data a flat 213 m.
// The detailed map rules inside 5.2 km and fades into the coarse one by 6.6 km (the coarse one alone beyond).
function elevation(x: number, z: number): number {
  if (!DEM || !META) return 213;
  const m = Math.max(Math.abs(x), Math.abs(z)), e1 = m < 6600 ? sample(DEM, META.n, META.half, x, z) : 0;
  if (!DEM2 || !META2) return sample(DEM, META.n, META.half, x, z);
  const e2 = sample(DEM2, META2.n, META2.half, x, z);
  return m < 5200 ? e1 : m > 6600 ? e2 : e1 + (e2 - e1) * sstep(5200, 6600, m);
}
// ── the Hornad, from OpenStreetMap (scripts/build-river.mjs: waterway=river line, width from the riverbank polygons) ──
// river.json: p = [x, z, widthLeft, widthRight, ...] every dz metres, north to south. EDGE is a 20 m grid of the distance to the nearest bank edge
// (negative in the water), the one thing the ground, the houses and the water mesh ask for.
export interface RiverData { dz: number; p: number[] }
let RIVER: RiverData | null = null;
const EG = 20, EN = 720, EHALF = EG * EN / 2;
let EDGE: Float32Array | null = null;
export function setRiver(r: RiverData | undefined): void {
  RIVER = r && r.p?.length ? r : null; EDGE = null;
  if (!RIVER) return;
  const g = new Float32Array(EN * EN).fill(1e4), p = RIVER.p, n = p.length / 4, R = 170;
  for (let i = 0; i < n; i++) {
    const x = p[4 * i], z = p[4 * i + 1], hw = (p[4 * i + 2] + p[4 * i + 3]) / 2, cu = Math.floor((x + EHALF) / EG), cv = Math.floor((z + EHALF) / EG), r = Math.ceil(R / EG);
    for (let dv = -r; dv <= r; dv++) for (let du = -r; du <= r; du++) {
      const u = cu + du, v = cv + dv; if (u < 0 || v < 0 || u >= EN || v >= EN) continue;
      const e = Math.hypot(-EHALF + (u + 0.5) * EG - x, -EHALF + (v + 0.5) * EG - z) - hw;
      if (e < g[v * EN + u]) g[v * EN + u] = e;
    }
  }
  EDGE = g;
}
/** metres from the bank edge of the Hornad at (x, z) of the city frame: negative in the water, large far from it. */
export function riverEdge(x: number, z: number): number {
  if (!EDGE) return 1e4;
  const u = Math.min(EN - 1.001, Math.max(0, (x + EHALF) / EG - 0.5)), v = Math.min(EN - 1.001, Math.max(0, (z + EHALF) / EG - 0.5)), i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const a = EDGE[j * EN + i], b = EDGE[j * EN + i + 1], c = EDGE[(j + 1) * EN + i], d = EDGE[(j + 1) * EN + i + 1];
  return Math.min(a, b, c, d) > 1e3 ? 1e4 : a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
// x of the river at z (compat for the placement audit): the first sample at or below z
const riverX = (z: number): number => {
  if (!RIVER) return -1e5;
  const p = RIVER.p, k = Math.min(p.length / 4 - 1, Math.max(0, Math.round((z - p[1]) / RIVER.dz)));
  return p[4 * k];
};
const RIVER_CLEAR = 0;                // houses of the far city stay out of the water itself (riverEdge < 3)

// ground height at (x, z) in metres, relative to the ground of the plot being played (the near ring sits at y = 0): the real relief minus the plot's own
// elevation, flattened to a pad round the plot (flat to 330 m, the real slope from 1100 m) so it never pokes through the near ring.
// Frame of the city: origin = the city's site. A district plot far from it is built with `plot` set: the rings are offset by the plot's position
// (the group moves, nothing is regenerated).
let FLAT: Pt2 | null = null;
export function terrainY(x: number, z: number): number {
  const p = FLAT || { x: 0, z: 0 };
  let h = elevation(x, z) - PLOT_ELEV;
  return h * sstep(330, 1100, Math.hypot(x - p.x, z - p.z));
}
// city outline: the edge of the built-up area depends on direction (woods close in on the north-west)
const cityRadius = (x: number, z: number): number => { const b = bearing(x, z); return 1500 - 380 * gauss(b, 345, 45) - 300 * gauss(b, 285, 40) + 260 * (fbm(x * 0.002, z * 0.002, 3) - 0.5); };

const groundCache: (THREE.CanvasTexture | null)[] = [null, null, null];
const TEXN = (): number[] => settings.quality === 'high' ? [3072, 1024, 4096] : settings.quality === 'medium' ? [2048, 1024, 3072] : [1536, 768, 2048];   // final size: mid, outer, detail
// the ground colour of both textures: fields, woods by height and slope, meadows; urban ground where OpenStreetMap buildings really stand (js/far-city.ts)
function groundTexture(outer: boolean, detail = false): THREE.CanvasTexture {
  const slot = outer ? 1 : detail ? 2 : 0, cached = groundCache[slot]; if (cached) return cached;
  const N = outer ? 384 : detail ? 384 : 448, span = outer ? TEX2 : detail ? TEX_A : TEX, [c, g] = canvas2d(N, N), img = g.createImageData(N, N), px = img.data, sl = outer ? 150 : 40;
  const col = (hx: number): number[] => [(hx >> 16) & 255, (hx >> 8) & 255, hx & 255];
  const fields = [0xb2bd66, 0xd2c474, 0x8db057, 0xbf9f5c, 0x9dbb66, 0xc8b86a].map(col);
  const wood = [0x3d6b3a, 0x2f5a35, 0x46733c].map(col), urban = col(0x8e8a7c), garden = col(0x93a171), riparian = col(0x6f9d4e), mud = col(0x7d6f55), meadow = col(0x86ad62), high = col(0x6b7a58);
  const site = META ? META.siteElevation : 213;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -span + (i + 0.5) / N * 2 * span, z = -span + (j + 0.5) / N * 2 * span, d = Math.hypot(x, z), h = elevation(x, z) - site;
    const slope = Math.hypot(elevation(x + sl, z) - elevation(x - sl, z), elevation(x, z + sl) - elevation(x, z - sl)) / (2 * sl);
    const wx = x + (fbm(x * 0.0015, z * 0.0015, 2) - 0.5) * 500, wz = z + (fbm(x * 0.0015 + 9, z * 0.0015, 2) - 0.5) * 500;
    const cell = hash(Math.floor(wx / 210), Math.floor(wz / 150));
    let rgb = fields[Math.floor(cell * 97) % fields.length];
    const wd = fbm(x * 0.0018 + 4, z * 0.0018 + 2, 3);
    if (h > 75 || slope > 0.3 || (h > 40 && wd > 0.4) || (d > 2200 && wd > 0.6)) rgb = wood[Math.floor(hash(Math.floor(wx / 90), Math.floor(wz / 90)) * 3)];
    else if (h > 14 && cell > 0.5) rgb = meadow;
    if (h > 800) rgb = high;                                                               // above the tree line of the Volovske vrchy
    const u = urbanAt(x, z);
    if (u !== null) { if (u > 0.1) rgb = hash(Math.floor(x / 64), Math.floor(z / 64)) < 0.07 || u < 0.2 ? garden : urban; else if (u > 0.025 && cell < 0.6) rgb = garden; }   // streets and yards under the buildings
    else if (!outer) { const R = cityRadius(x, z); if (d < R) rgb = hash(Math.floor(x / 64), Math.floor(z / 64)) < 0.07 ? garden : urban; else if (d < R + 220) rgb = cell < 0.5 ? garden : rgb; }
    const re = riverEdge(x, z);                                                            // the Hornad: wet mud at the water, lush grass on the embankments, then the fields
    if (re < 6) rgb = mud; else if (re < 70) rgb = re < 20 || cell < 0.7 ? riparian : rgb;
    const n = 0.93 + 0.14 * vn(x * 0.05, z * 0.05), k = (j * N + i) * 4;
    px[k] = Math.min(255, rgb[0] * n); px[k + 1] = Math.min(255, rgb[1] * n); px[k + 2] = Math.min(255, rgb[2] * n); px[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const F = TEXN()[slot], [big, bg] = canvas2d(F, F);                                   // the computed colours, enlarged, then the real land cover of OpenStreetMap over them
  bg.imageSmoothingQuality = 'high'; bg.drawImage(c, 0, 0, F, F); paintLand(bg, F, span, { streetsMin: outer ? 1.6 : 1.1 });
  const t = new THREE.CanvasTexture(big); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return (groundCache[slot] = t);
}

// fog that never reaches 100 %: the hills stay a faint layered silhouette against the horizon instead of vanishing (not in thick fog and rain: fogFar < 500 m)
const hazeCap = (): string => HAZE_FOG_GLSL;
function hazeFog<M extends THREE.Material>(m: M): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', hazeCap()); };
  return m;
}
/** Vertex-coloured, flat-shaded material of the plain walls and roofs of the far city. */
let plainMat: THREE.MeshStandardMaterial | null = null;
export const plainMaterial = (): THREE.MeshStandardMaterial => plainMat ??= hazeFog(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 }));

// a polar mesh round the plot between the radii r0 and r1 (rings follow (k / K) ^ pow); `span` is the half-size of the ground texture, `drop` sinks it under a neighbour
function terrainMesh(r0: number, r1: number, K: number, A: number, pow: number, span: number, tex: THREE.Texture, drop: number, name: string): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k <= K; k++) {
    const r = r0 + (r1 - r0) * (k / K) ** pow;
    for (let a = 0; a < A; a++) {
      const th = a / A * Math.PI * 2, x = (FLAT ? FLAT.x : 0) + Math.sin(th) * r, z = (FLAT ? FLAT.z : 0) - Math.cos(th) * r;
      pos.push(x, terrainY(x, z) - 0.1 - drop, z); uv.push((x + span) / (2 * span), 1 - (z + span) / (2 * span));
    }
  }
  for (let k = 0; k < K; k++) for (let a = 0; a < A; a++) {
    const a1 = (a + 1) % A, p0 = k * A + a, p1 = k * A + a1, p2 = (k + 1) * A + a, p3 = (k + 1) * A + a1;
    idx.push(p0, p1, p2, p1, p3, p2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, hazeFog(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })));
  m.frustumCulled = false; m.name = name; return m;
}

// the water: a ribbon along the real centre line, wider than the bank so the terrain cuts the shore, soft (faded) at its edges and where it meets the near ring
function riverMesh(nearBox: Box4): THREE.Mesh | null {
  if (!RIVER) return null;
  const p = RIVER.p, n = p.length / 4, pos: number[] = [], col: number[] = [], idx: number[] = [], W = [-1.0, -0.55, 0, 0.55, 1.0];
  const bx = (x: number, z: number): number => Math.hypot(Math.max(nearBox[0] - x, 0, x - nearBox[2]), Math.max(nearBox[1] - z, 0, z - nearBox[3]));
  for (let i = 0; i < n; i++) {
    const x = p[4 * i], z = p[4 * i + 1], wl = p[4 * i + 2], wr = p[4 * i + 3], a = p[4 * Math.max(0, i - 1)], b = p[4 * Math.min(n - 1, i + 1)];
    const dx = b - a, dz = p[4 * Math.min(n - 1, i + 1) + 1] - p[4 * Math.max(0, i - 1) + 1], l = Math.hypot(dx, dz) || 1, lx = dz / l, lz = -dx / l;   // left bank looking downstream
    const along = Math.min(sstep(0, 500, (i + 1) * RIVER.dz), sstep(0, 500, (n - i) * RIVER.dz)), fade = along * sstep(40, 220, bx(x, z));
    for (const t of W) {
      const o = t < 0 ? -t * (wr + 9) : t * (wl + 9), s = t < 0 ? -1 : 1, px = x + s * lx * o, pz = z + s * lz * o, edge = Math.abs(t) === 1;
      pos.push(px, terrainY(px, pz) + 0.32, pz); col.push(0.30, 0.47, 0.56, edge ? 0 : fade);
    }
  }
  const K = W.length;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < K - 1; k++) {
    const a = i * K + k, b = a + 1, c = (i + 1) * K + k, d = c + 1;
    if (Math.max(col[4 * a + 3], col[4 * b + 3], col[4 * c + 3], col[4 * d + 3]) <= 0) continue;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = hazeFog(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.4, envMapIntensity: 1.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const r = new THREE.Mesh(geo, m); r.frustumCulled = false; r.name = 'hornad'; return r;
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
// S0006 31: the far city of the last build can be made again with a bucket function (js/corridor.ts takes the buildings along a flight out into meshes of their own and swaps them for detailed ones)
interface FarState {
  group: THREE.Group;
  opts: FarCityOpts;
  outer: OuterRing | null;
  outerMembers: { i: number; H: number }[] | null;
  stashed: THREE.Object3D[] | null;
}
let FAR_STATE: FarState | null = null;
export interface MiddleFarSnapshot { farState: FarState | null; flat: Pt2 | null; plotElev: number }
export function saveMiddleFarState(): MiddleFarSnapshot { return { farState: FAR_STATE, flat: FLAT, plotElev: PLOT_ELEV }; }
export function restoreMiddleFarState(s: MiddleFarSnapshot): void { FAR_STATE = s.farState; FLAT = s.flat; PLOT_ELEV = s.plotElev; }
export const farOuterRing = (): OuterRing | null => FAR_STATE?.outer ?? null;
export const farExcludeRings = (): number[][] => FAR_STATE?.opts.exclude ?? [];
/** Consumes the pending outer-ring building list produced by the latest `buildMiddleFar`. */
export function takeFarOuterContext(): { group: THREE.Group; outer: OuterRing; members: { i: number; H: number }[]; exclude: number[][] } | null {
  const st = FAR_STATE;
  if (!st || !st.outer || !st.outerMembers) return null;
  const members = st.outerMembers;
  st.outerMembers = null;
  return { group: st.group, outer: st.outer, members, exclude: st.opts.exclude };
}
/** Stashes the base far-city meshes (hidden, kept in place for disposal) and builds bucketed flight-corridor far-city meshes (`city-flight-*`). */
export function beginCorridorFarCity(bucket: (x: number, z: number) => number): { group: THREE.Group; result: FarCityResult } | null {
  const st = FAR_STATE, C = farCity(); if (!st || !C) return null;
  const oldFlight: THREE.Object3D[] = [];
  st.group.traverse((o) => { if (/^city-flight-/.test(o.name)) oldFlight.push(o); });
  for (const o of oldFlight) { st.group.remove(o); (o as THREE.Mesh).geometry?.dispose(); }
  if (!st.stashed) {
    const base: THREE.Object3D[] = [];
    for (const c of st.group.children) if (c.name === 'city-facades' || c.name === 'city-plain') { c.visible = false; base.push(c); }
    st.stashed = base;
  }
  const result = buildFarCity(st.group, plainMaterial(), { ...st.opts, bucket, namePrefix: 'city-flight' });
  return result ? { group: st.group, result } : null;
}
/** Removes flight-corridor far-city meshes (`city-flight-*`) and restores the stashed 2-mesh base far city with zero rebuild cost. */
export function endCorridorFarCity(): void {
  const st = FAR_STATE; if (!st) return;
  const drop: THREE.Object3D[] = [];
  st.group.traverse((o) => { if (/^city-flight-/.test(o.name)) drop.push(o); });
  for (const o of drop) { st.group.remove(o); (o as THREE.Mesh).geometry?.dispose(); }
  if (st.stashed) {
    for (const o of st.stashed) o.visible = true;
    st.stashed = null;
  }
}
export function rebuildFarCity(bucket: (x: number, z: number) => number): { group: THREE.Group; result: FarCityResult } | null {
  const st = FAR_STATE, C = farCity(); if (!st || !C) return null;
  const drop: THREE.Object3D[] = []; st.group.traverse((o) => { if (/^city-(facades|plain|corridor)/.test(o.name)) drop.push(o); });
  for (const o of drop) { st.group.remove(o); (o as THREE.Mesh).geometry?.dispose(); }
  const result = buildFarCity(st.group, plainMaterial(), { ...st.opts, bucket });
  return result ? { group: st.group, result } : null;
}
export interface MiddleFarOptions { plot?: Pt2; inner?: number; clear?: { x: number; z: number; r: number }[]; outer?: OuterRing | null }
export function buildMiddleFar(opts: MiddleFarOptions = {}): THREE.Group {
  const plot = opts.plot || { x: 0, z: 0 }, inner = opts.inner || 340, clear = [...(opts.clear || []), ...(opts.plot ? finishedSiteCircles() : [])];
  const outer = opts.outer ?? null;
  FLAT = opts.plot ? plot : null; PLOT_ELEV = elevation(plot.x, plot.z);
  const group = new THREE.Group(); group.name = 'middle-far-ring';
  group.position.set(-plot.x, 0, -plot.z);                                           // city frame -> frame of the plot
  // a footprint must stay out of the square the near ring fills, the circles round finished towers and landmarks, and the river
  const nearBox: Box4 = [plot.x - inner, plot.z - inner, plot.x + inner, plot.z + inner];
  group.userData.footprints = [];                                                    // the city is real OpenStreetMap data: the audit checks only the rules below
  group.userData.rules = { near: nearBox, clear: clear.map((c) => circleRing(c.x, c.z, c.r, 16)), riverX, riverClear: RIVER_CLEAR };
  group.add(terrainMesh(0, EXT_A, 48, 256, 1.8, TEX_A, groundTexture(false, true), 0, 'terrain'), terrainMesh(EXT_A - 100, EXT, 40, 256, 1.0, TEX, groundTexture(false), 0.4, 'terrain-mid'), terrainMesh(EXT - 150, EXT2, 56, 512, 1.5, TEX2, groundTexture(true), 0.7, 'terrain-outer'), ...(riverMesh(nearBox) ? [riverMesh(nearBox) as THREE.Mesh] : []));
  replaceFarBuildings(auparkFarIds); replaceFarBuildings(casinoFarIds); replaceFarBuildings(dargovFarIds); replaceFarBuildings(urbanFarIds); replaceFarBuildings(duettFarIds);
  const farOpts: FarCityOpts = {
    plot, nearBox, clear, terrainY, riverEdge,
    exclude: [...landmarkFootprints(), ...civicFootprints(KOSICE_LANDMARKS), ...parkFootprints(KOSICE_LANDMARKS), ...auparkFootprints(KOSICE_LANDMARKS), ...casinoFootprints(KOSICE_LANDMARKS), ...dargovFootprints(KOSICE_LANDMARKS), ...urbanFootprints(KOSICE_LANDMARKS), ...duettFootprints(KOSICE_LANDMARKS)].map((f) => f.ring),
    outer: outer ? (x, z) => inOuterRing(outer, x, z) : undefined,
  };
  const res = buildFarCity(group, plainMaterial(), farOpts);
  FAR_STATE = { group, opts: farOpts, outer, outerMembers: res?.outerMembers ?? null, stashed: null };
  const tr = buildFarTrees(group, plainMaterial(), { plot, nearBox, clear, terrainY, riverEdge });
  optimizeFarTrees(group, plot);
  const { proxies: _p, members: _m, outerMembers: _o, ...resInfo } = res ?? ({} as Partial<NonNullable<typeof res>>); void _p; void _m; void _o;     // the meshes stay out of the plain-data summary the checks read
  group.userData.count = res?.count || 0; group.userData.city = res && { ...resInfo, trees: tr };
  return group;
}

// Compact low-poly far-tree meshes + spatial quadrant splitting so distant trees behind the camera are frustum-culled
// and both High and Low draw far fewer triangles without changing far-land.ts or vegetation.ts.
function antiprism(rTop: number, rBot: number, yTop: number, yBot: number): THREE.BufferGeometry {
  const T: [number, number, number][] = [], B: [number, number, number][] = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, b = a + Math.PI / 4;
    T.push([Math.cos(a) * rTop, yTop, -Math.sin(a) * rTop]);
    B.push([Math.cos(b) * rBot, yBot, -Math.sin(b) * rBot]);
  }
  const pos: number[] = [];
  const tri = (p: [number, number, number], q: [number, number, number], r: [number, number, number]): void => {
    pos.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]);
  };
  tri(T[0], T[1], T[2]); tri(T[0], T[2], T[3]);
  tri(B[0], B[2], B[1]); tri(B[0], B[3], B[2]);
  for (let k = 0; k < 4; k++) {
    const kn = (k + 1) % 4, kp = (k + 3) % 4;
    tri(B[kp], B[k], T[k]);
    tri(T[k], B[k], T[kn]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function mergeColored(parts: [THREE.BufferGeometry, number, boolean][]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], base = new THREE.Color();
  for (const [g0, hex, shaded] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal;
    base.setHex(hex);
    g.computeBoundingBox();
    const bb = g.boundingBox as THREE.Box3, hgt = Math.max(1e-3, bb.max.y - bb.min.y);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const k = shaded ? 0.78 + 0.4 * (p.getY(i) - bb.min.y) / hgt : 1;
      col.push(Math.min(1, base.r * k), Math.min(1, base.g * k), Math.min(1, base.b * k));
    }
    if (g !== g0) g.dispose();
    g0.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
const leanFarTreeGeo = (blob: boolean): THREE.BufferGeometry => blob
  ? mergeColored([[antiprism(1.9, 2.5, 6.5, 2.7), 0x33692e, true]])                                                                    // 12 tris (was 20)
  : mergeColored([
    [new THREE.CylinderGeometry(0.22, 0.36, 2.6, 4, 1, true).translate(0, 1.3, 0), 0x7a5230, false],                                   // 8 tris open trunk
    [antiprism(1.52, 2.02, 5.45, 2.55), 0x2f5e2c, true],                                                                               // 12 tris lower crown
    [new THREE.OctahedronGeometry(1.55, 0).scale(1, 0.96, 1).translate(0.7, 5.6, 0.3), 0x457834, true],                                // 8 tris upper crown (28 total, was 60)
  ]);

function optimizeFarTrees(group: THREE.Group, plot: Pt2): void {
  const split = settings.quality !== 'low';
  const targets = group.children.filter((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh && !!c.userData.farTrees);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  for (const im of targets) {
    const isBlob = im.name === 'far-trees-blob', geo = leanFarTreeGeo(isBlob), oldGeo = im.geometry;
    if (!split) {
      im.geometry = geo; oldGeo.dispose();
      im.computeBoundingSphere(); im.frustumCulled = true;
      continue;
    }
    const buckets: number[][] = [[], [], [], []], arr = im.instanceMatrix.array;
    for (let i = 0; i < im.count; i++) {
      const q = (arr[i * 16 + 12] >= plot.x ? 1 : 0) + (arr[i * 16 + 14] >= plot.z ? 2 : 0);
      buckets[q].push(i);
    }
    const baseName = im.name, mat = im.material;
    group.remove(im);
    for (let q = 0; q < 4; q++) {
      const list = buckets[q]; if (!list.length) continue;
      const qi = new THREE.InstancedMesh(geo, mat, list.length);
      qi.name = `${baseName}-q${q}`; qi.userData.farTrees = true; qi.frustumCulled = true;
      qi.castShadow = im.castShadow; qi.receiveShadow = im.receiveShadow;
      for (let k = 0; k < list.length; k++) {
        const src = list[k];
        im.getMatrixAt(src, m); qi.setMatrixAt(k, m);
        if (im.instanceColor) { im.getColorAt(src, col); qi.setColorAt(k, col); }
      }
      qi.computeBoundingSphere();
      group.add(qi);
    }
    oldGeo.dispose(); im.dispose();
  }
}
