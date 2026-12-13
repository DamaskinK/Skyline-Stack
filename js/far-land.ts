// Land cover of the far ring (S0005 15): parks, woods, fields, allotments, cemeteries, industrial and residential land, water, pitches, streets and tram lines
// of OpenStreetMap (assets/levels/kosice/land.bin from scripts/build-far-land.mjs). It does two things:
//   paintLand(): draws the polygons and lines into a ground texture (js/far-ring.ts), so the ground between the real buildings is green where Kosice is green;
//   farTrees(): trees for parks, woods, gardens, courtyards of the estates and both sides of the streets (candidates are made once, a plot takes its share by distance).
// Frame as in far-ring.ts: 1 unit = 1 m, x east, z south, origin = the city site.
import * as THREE from 'three';
import { farCity } from './far-city.js';
import { farTreeGeometry } from './vegetation.js';
import { settings } from './settings.js';
import { hash } from './near-ring.js';

export const AREA = { wood: 0, scrub: 1, park: 2, field: 3, allot: 4, cemetery: 5, industry: 6, resid: 7, comm: 8, water: 9, pitch: 10, wet: 11, mil: 12 } as const;
export const LINE = { motorway: 0, primary: 1, secondary: 2, tertiary: 3, street: 4, tram: 5, rail: 6, river: 7 } as const;
export interface LandArea { kind: number; rings: Float32Array[] }
export interface LandLine { kind: number; p: Float32Array }
interface Land { areas: LandArea[]; lines: LandLine[]; radius: number }
let LAND: Land | null = null, CANDIDATES: Candidates | null = null;
export const landLoaded = (): boolean => !!LAND;
/** The land cover polygons and the street and tram lines of the loaded city (city frame), for the detail along the flight routes (js/corridor.ts); null when no land file is loaded. */
export const landData = (): { areas: LandArea[]; lines: LandLine[] } | null => LAND;

export function setLand(buf: ArrayBuffer | undefined): void {
  LAND = null; CANDIDATES = null;
  if (!buf || buf.byteLength < 16) return;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31444e4c) return;                        // 'LND1'
  const na = dv.getUint32(4, true), nl = dv.getUint32(8, true), radius = dv.getInt32(12, true), areas: LandArea[] = [], lines: LandLine[] = [];
  let o = 16;
  for (let i = 0; i < na; i++) {
    const kind = dv.getUint8(o), nr = dv.getUint8(o + 1), rings: Float32Array[] = []; o += 2;
    for (let r = 0; r < nr; r++) {
      const n = dv.getUint16(o, true), p = new Float32Array(n * 2); o += 2;
      for (let k = 0; k < 2 * n; k++, o += 2) p[k] = dv.getInt16(o, true) / 2;
      rings.push(p);
    }
    areas.push({ kind, rings });
  }
  for (let i = 0; i < nl; i++) {
    const kind = dv.getUint8(o), n = dv.getUint16(o + 1, true), p = new Float32Array(n * 2); o += 3;
    for (let k = 0; k < 2 * n; k++, o += 2) p[k] = dv.getInt16(o, true) / 2;
    lines.push({ kind, p });
  }
  LAND = { areas, lines, radius };
}

// ── painting ──
const AREA_COLOR: Record<number, string> = {
  [AREA.wood]: '#355f33', [AREA.scrub]: '#5d7f43', [AREA.park]: '#7fae55', [AREA.field]: '#c4bb6c', [AREA.allot]: '#8fae5a', [AREA.cemetery]: '#6f9a55',
  [AREA.industry]: '#8d8a82', [AREA.resid]: '#93a874', [AREA.comm]: '#9b988c', [AREA.water]: '#5a8596', [AREA.pitch]: '#6fae55', [AREA.wet]: '#6b8f5e', [AREA.mil]: '#8a9272',
};
// back to front: big land uses first, small ones (parks, pitches, water) over them
const AREA_ORDER = [AREA.field, AREA.resid, AREA.comm, AREA.mil, AREA.industry, AREA.scrub, AREA.wood, AREA.allot, AREA.cemetery, AREA.park, AREA.wet, AREA.pitch, AREA.water];
const ROAD = [{ w: 15, c: '#5f6064', k: '#a9a79c' }, { w: 11, c: '#5a5b5f', k: '#aaa89e' }, { w: 9, c: '#5f6064', k: '#b0aea4' }, { w: 7, c: '#68696d', k: '#b4b2a8' }, { w: 5, c: '#74757a', k: '#b8b6ac' }];

// a small tile of canopy blobs, drawn as a pattern over woods and parks so a forest reads as a crowd of crowns from above
function canopyTile(base: string, dark: string, light: string, n: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < n; i++) {
    const x = hash(i, 3) * 128, y = hash(i, 9) * 128, r = 5 + hash(i, 17) * 6, c2 = hash(i, 23) < 0.5 ? dark : light;
    for (const dx of [-128, 0, 128]) for (const dy of [-128, 0, 128]) { g.fillStyle = c2; g.globalAlpha = 0.55; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); }
  }
  g.globalAlpha = 1; return c;
}

/** Paints the land cover into the context of a ground texture that covers x, z in [-span, span] of the city frame (N pixels a side). */
export function paintLand(g: CanvasRenderingContext2D, N: number, span: number, o: { streetsMin?: number } = {}): void {
  if (!LAND) return;
  const s = N / (2 * span);                                                // pixels per metre
  g.save(); g.setTransform(s, 0, 0, s, N / 2, N / 2); g.lineJoin = 'round'; g.lineCap = 'round';
  const pat = (b: string, d: string, l: string, n: number, tileM: number): CanvasPattern | string => {
    const p = g.createPattern(canopyTile(b, d, l, n), 'repeat'); if (!p) return b;
    p.setTransform(new DOMMatrix().scale(tileM / 128)); return p;
  };
  const forest = s > 0.1 ? pat('#355f33', '#2a5230', '#477a3d', 46, 46) : '#355f33';                       // the crowns are visible only where a metre is more than a few pixels
  const park = s > 0.1 ? pat('#80b055', '#6a9c47', '#98c46a', 26, 38) : '#7fae55';
  const byKind: LandArea[][] = Array.from({ length: 13 }, () => []);
  for (const a of LAND.areas) byKind[a.kind].push(a);
  for (const k of AREA_ORDER) {
    g.fillStyle = k === AREA.wood ? forest : k === AREA.park || k === AREA.pitch ? (k === AREA.park ? park : AREA_COLOR[k]) : AREA_COLOR[k];
    for (const a of byKind[k]) {
      g.beginPath();
      for (const r of a.rings) { g.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) g.lineTo(r[i], r[i + 1]); g.closePath(); }
      g.fill('evenodd');
    }
  }
  const mpp = 1 / s, min = (w: number): number => Math.max(w, (o.streetsMin ?? 1.1) * mpp);   // never thinner than about a pixel
  const stroke = (l: LandLine, w: number, c: string): void => {
    const p = l.p; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.lineWidth = w; g.strokeStyle = c; g.stroke();
  };
  const lines = (k: number): LandLine[] => LAND!.lines.filter((l) => l.kind === k);
  const rail = lines(LINE.rail), tram = lines(LINE.tram);
  for (const l of rail) stroke(l, min(3.2), '#7b786e');
  for (let k = 4; k >= 0; k--) {                                           // small streets first, motorways on top; pavement edge under the asphalt
    const set = lines(k), r = ROAD[k];
    if (r.w * s < 1.2 && k === 4) { for (const l of set) stroke(l, min(r.w), '#7d7d80'); continue; }   // too fine at this scale: one soft line
    for (const l of set) stroke(l, min(r.w + 2.6), r.k);
    for (const l of set) stroke(l, min(r.w), r.c);
  }
  for (const l of tram) stroke(l, min(2.2), '#3f3f44');
  g.restore();
}

// ── masks for the trees: what lies at a spot (kind of land, building, street) on a 5 m grid round the site ──
const MC = 5, MN = 2800, MH = MC * MN / 2;                                 // cell, cells a side, half-size (+-7 km)
const mi = (x: number): number => Math.floor((x + MH) / MC);

/** even-odd scanline fill of rings (x, z in metres) into `grid` with `value` (or its bit when `or`). */
function fillRings(grid: Uint8Array, rings: Float32Array[], value: number, or: boolean): void {
  let z0 = 1e9, z1 = -1e9;
  for (const r of rings) for (let i = 1; i < r.length; i += 2) { if (r[i] < z0) z0 = r[i]; if (r[i] > z1) z1 = r[i]; }
  const j0 = Math.max(0, mi(z0)), j1 = Math.min(MN - 1, mi(z1)); if (j1 < j0) return;
  const rows: number[][] = Array.from({ length: j1 - j0 + 1 }, () => []);
  for (const r of rings) {
    const n = r.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xa = r[2 * j], za = r[2 * j + 1], xb = r[2 * i], zb = r[2 * i + 1]; if (za === zb) continue;
      const lo = Math.min(za, zb), hi = Math.max(za, zb), ja = Math.max(j0, Math.ceil((lo + MH) / MC - 0.5)), jb = Math.min(j1, Math.floor((hi + MH) / MC - 0.5));
      for (let jj = ja; jj <= jb; jj++) { const zc = -MH + (jj + 0.5) * MC; rows[jj - j0].push(xa + (xb - xa) * (zc - za) / (zb - za)); }
    }
  }
  for (let jj = j0; jj <= j1; jj++) {
    const xs = rows[jj - j0].sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] + MH) / MC - 0.5)), i1 = Math.min(MN - 1, Math.floor((xs[k + 1] + MH) / MC - 0.5));
      for (let i = i0; i <= i1; i++) grid[jj * MN + i] = or ? grid[jj * MN + i] | value : value;
    }
  }
}
function stampLine(grid: Uint8Array, p: Float32Array, half: number, bit: number): void {
  const r = Math.max(1, Math.ceil(half / MC - 0.2));
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, len = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(len / (MC * 0.7)));
    for (let t = 0; t <= n; t++) {
      const x = ax + dx * t / n, z = az + dz * t / n, ci = mi(x), cj = mi(z);
      for (let b = -r + 1; b <= r - 1; b++) for (let a = -r + 1; a <= r - 1; a++) {
        const u = ci + a, v = cj + b; if (u < 0 || v < 0 || u >= MN || v >= MN) continue;
        grid[v * MN + u] |= bit;
      }
    }
  }
}

// ── tree candidates: [x, z, class, hash] made once; class: 0 street, 1 park / garden, 2 wood, 3 courtyard / garden of the estates and houses, 4 allotment / cemetery / scrub ──
export interface Candidates { x: Float32Array; z: Float32Array; cls: Uint8Array; h: Float32Array; n: number }
const BUILDING = 1, STREET = 2, ESTATE = 4;
function makeCandidates(): Candidates {
  const x: number[] = [], z: number[] = [], cls: number[] = [], hh: number[] = [];
  const kind = new Uint8Array(MN * MN).fill(255), occ = new Uint8Array(MN * MN);
  if (LAND) {
    const byKind: LandArea[][] = Array.from({ length: 13 }, () => []);
    for (const a of LAND.areas) byKind[a.kind].push(a);
    for (const k of AREA_ORDER) for (const a of byKind[k]) fillRings(kind, a.rings, k, false);
    for (const l of LAND.lines) if (l.kind <= LINE.street) stampLine(occ, l.p, [8, 5.5, 4.5, 3.5, 2.6][l.kind], STREET); else if (l.kind === LINE.tram) stampLine(occ, l.p, 2, STREET);
  }
  const c = farCity();
  if (c) {
    for (let i = 0; i < c.n; i++) {
      const s = c.off[i], k = c.np[i], ring = c.pts.subarray(s, s + 2 * k);
      fillRings(occ, [ring], BUILDING, true);
      if (c.cls[i] === 2 || c.cls[i] === 3) {                              // estates of blocks: green courtyards
        const R = 42, ci = mi(c.cx[i]), cj = mi(c.cz[i]), r = Math.ceil(R / MC);
        for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const u = ci + a, v = cj + b; if (u >= 0 && v >= 0 && u < MN && v < MN && a * a + b * b <= r * r) occ[v * MN + u] |= ESTATE; }
      }
    }
  }
  const blocked = (u: number, v: number): boolean => {                     // a building or a street here or in the next cell
    for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) { const a = u + du, b = v + dv; if (a >= 0 && b >= 0 && a < MN && b < MN && occ[b * MN + a] & (BUILDING | STREET)) return true; }
    return false;
  };
  const put = (px: number, pz: number, k: number, h: number): void => { x.push(px); z.push(pz); cls.push(k); hh.push(h); };
  // areas: a jittered grid, one tree per stride cell, only on free cells
  for (let j = 0; j < MN; j += 3) for (let i = 0; i < MN; i += 3) {
    const k = kind[j * MN + i]; if (k === 255 || k === AREA.field || k === AREA.industry || k === AREA.water || k === AREA.pitch || k === AREA.mil || k === AREA.wet) continue;
    const jx = hash(i, j), jz = hash(j + 71, i + 13), px = -MH + (i + jx * 3) * MC, pz = -MH + (j + jz * 3) * MC;
    const u = mi(px), v = mi(pz); if (u < 0 || v < 0 || u >= MN || v >= MN || kind[v * MN + u] !== k) continue;
    if (k === AREA.wood) { if (hash(i * 3, j + 4) < 0.5 && !blocked(u, v)) put(px, pz, 2, hash(j, i + 5)); continue; }
    if (blocked(u, v)) continue;
    if (k === AREA.park) put(px, pz, 1, hash(i + 3, j));
    else if (k === AREA.scrub || k === AREA.allot || k === AREA.cemetery) { if (hash(i, j + 9) < 0.55) put(px, pz, 4, hash(i + 1, j)); }
    else if (k === AREA.resid || k === AREA.comm) {                           // gardens and courtyards: dense between blocks, sparse between houses
      const est = occ[v * MN + u] & ESTATE; if (hash(i + 7, j) < (est ? 0.62 : k === AREA.resid ? 0.3 : 0.1)) put(px, pz, 3, hash(i, j + 2));
    }
  }
  // streets: both sides, every ~16 m, more on the big ones, none on tram lines and motorways
  if (LAND) for (const l of LAND.lines) {
    if (l.kind < LINE.primary || l.kind > LINE.street) continue;
    const p = l.p, half = [8, 5.5, 4.5, 3.5, 2.6][l.kind], keep = [0, 0.9, 0.9, 0.85, 0.6][l.kind]; let carry = 0, side = 1;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len;
      for (let t = carry; t < len; t += 15 + hash(Math.round(ax), Math.round(az + t)) * 5) {
        const px0 = ax + dx / len * t, pz0 = az + dz / len * t, hs = hash(Math.round(px0 * 3), Math.round(pz0 * 3));
        side = -side; if (hs > keep) continue;
        const off = half + 3.2 + hs * 1.5, px = px0 + nx * off * side, pz = pz0 + nz * off * side, u = mi(px), v = mi(pz);
        if (u < 1 || v < 1 || u >= MN - 1 || v >= MN - 1) continue;
        const kd = kind[v * MN + u]; if (kd === AREA.water || kd === AREA.wood || kd === AREA.industry && l.kind === LINE.street) continue;
        const o = occ[v * MN + u]; if (o & BUILDING) continue;
        if (blockedByBuildingOnly(occ, u, v)) continue;
        put(px, pz, 0, hs);
      }
      carry = Math.max(0, carry + Math.ceil((len - carry) / 16) * 16 - len);
    }
  }
  return { x: Float32Array.from(x), z: Float32Array.from(z), cls: Uint8Array.from(cls), h: Float32Array.from(hh), n: x.length };
}
function blockedByBuildingOnly(occ: Uint8Array, u: number, v: number): boolean {
  for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) if (occ[(v + dv) * MN + u + du] & BUILDING) return true;
  return false;
}
export function treeCandidates(): Candidates | null { if (!LAND) return null; return (CANDIDATES ??= makeCandidates()); }

// ── the trees of a plot: a share of the candidates by distance, in three tiers (two instanced meshes: crowns with trunks up to 2.2 km, single-crown blobs beyond) ──
export interface TreeOpts { plot: { x: number; z: number }; nearBox: [number, number, number, number]; clear: { x: number; z: number; r: number }[]; terrainY: (x: number, z: number) => number; riverEdge: (x: number, z: number) => number }
const TINT: number[][] = [[0xffffff, 0xf2ffd8, 0xe4f4c8, 0xffeec8], [0xffffff, 0xeaffd6, 0xd8f0b8, 0xf6ffe0], [0xa6c79a, 0xb4d0a0, 0x9cbd92, 0xc0d6a8], [0xffffff, 0xf2ffd8, 0xe4f4c8, 0xdfeedf], [0xe4f4c8, 0xd8e8a8, 0xf2f2c0, 0xc8e0a0]];
const MID_R = 2200, FAR_R = 7000;
export function buildFarTrees(group: THREE.Object3D, mat: THREE.Material, o: TreeOpts): { mid: number; blob: number } {
  const c = treeCandidates(); if (!c) return { mid: 0, blob: 0 };
  const q = settings.quality === 'high' ? 1 : settings.quality === 'medium' ? 0.6 : 0.28;
  const capMid = Math.round(15000 * q), capBlob = Math.round(18000 * q), [bx0, bz0, bx1, bz1] = o.nearBox;
  const mid: number[] = [], blob: number[] = [];                           // candidate indices
  const sstep = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < c.n; i++) {
    const x = c.x[i], z = c.z[i], d = Math.hypot(x - o.plot.x, z - o.plot.z); if (d > FAR_R) continue;
    if (x > bx0 - 4 && x < bx1 + 4 && z > bz0 - 4 && z < bz1 + 4) continue;
    const k = c.cls[i], r = hash(i, 77);
    if (d < MID_R) { if (r < 1 - 0.5 * sstep(500, MID_R, d)) mid.push(i); }
    else if (k !== 0 && k !== 3) { if (r < (k === 2 ? 0.34 : k === 1 ? 0.3 : 0.12) * (1 - 0.5 * sstep(3500, FAR_R, d))) blob.push(i); }
  }
  const thin = (list: number[], cap: number): number[] => { if (list.length <= cap) return list; const p = cap / list.length; return list.filter((i) => hash(i, 191) < p); };
  const out = { mid: 0, blob: 0 }, obj = new THREE.Object3D(), col = new THREE.Color();
  for (const [list0, cap, isBlob] of [[mid, capMid, false], [blob, capBlob, true]] as [number[], number, boolean][]) {
    const list = thin(list0, cap).filter((i) => {
      const x = c.x[i], z = c.z[i];
      if (o.riverEdge(x, z) < 5) return false;
      for (const cl of o.clear) if (Math.hypot(x - cl.x, z - cl.z) < cl.r) return false;
      return true;
    });
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(farTreeGeometry(isBlob), mat, list.length);
    list.forEach((i, n) => {
      const x = c.x[i], z = c.z[i], h = c.h[i], k = c.cls[i], d = Math.hypot(x - o.plot.x, z - o.plot.z);
      const s = isBlob ? (1.1 + d / 5000) * (0.8 + h * 0.5) : 1.25 * (k === 2 ? 1.1 + h * 0.6 : k === 0 ? 0.85 + h * 0.4 : 0.9 + h * 0.5);
      obj.position.set(x, o.terrainY(x, z) - 0.1, z); obj.rotation.y = h * 12; obj.scale.set(s * (0.9 + h * 0.2), s * (0.85 + ((h * 7) % 1) * 0.4), s * (0.9 + h * 0.2)); obj.updateMatrix();
      im.setMatrixAt(n, obj.matrix); im.setColorAt(n, col.setHex(TINT[k][Math.floor(h * 997) % 4]));
    });
    im.frustumCulled = false; im.name = isBlob ? 'far-trees-blob' : 'far-trees'; im.userData.farTrees = true; group.add(im);
    out[isBlob ? 'blob' : 'mid'] = list.length;
  }
  return out;
}
