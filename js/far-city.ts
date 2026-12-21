/*
 * File:    js/far-city.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Every building of Kosice within 6 km as two meshes.
 */
// The real city round the near ring (S0005 05): every OpenStreetMap building of Kosice within 6 km of the city site (assets/levels/kosice/far.bin from
// scripts/build-far-city.mjs), classed, with a simplified footprint, drawn on the terrain of js/far-ring.ts. Frame as in far-ring.ts: 1 unit = 1 m, x east, z south,
// origin = the city site. Two meshes for the whole city (draw calls stay flat): baked facades (js/baked-facades.ts, windows light up at dusk) for the blocks that
// matter, and plain vertex-coloured walls and roofs for everything else (family houses, garages, industry, far blocks).
//
// Hook for hand-built models (ticket 13: Business Centre Kosice, Krajsky sud, Steel Arena): put the OSM ids of the footprints a model replaces into
// FAR_MODEL_IDS (or call replaceFarBuildings) before the level is built; those footprints are then left out of the far city and the model's own code adds
// its object to the level group. Ids are way ids (relation ids for multipolygons); scripts/build-far-city.mjs prints the ids of the named big buildings.
import * as THREE from 'three';
import { settings } from './settings.js';
import { FacadeBuilder, addFacadeWall, facadesReady } from './baked-facades.js';
import { PANEL_SCHEMES } from './house-kit.js';
import { STOREY_H } from './textures.js';
import { hash, OLD_PALETTE, ROOF_COLORS } from './near-ring.js';
import { hasSpire } from './core/spire.js';
import { boxHit, ringBox, ringRing } from './core/geometry2d.js';
import type { Box4 } from './core/geometry2d.js';
import type { Pt2 } from './types.js';

/** OSM ids whose footprints are replaced by a model: the far city skips them. */
export const FAR_MODEL_IDS = new Set<number>();
export function replaceFarBuildings(ids: Iterable<number>): void { for (const i of ids) FAR_MODEL_IDS.add(i); }

export const FAR_CLASS = { house: 0, old: 1, panel: 2, flats: 3, office: 4, mall: 5, industry: 6, church: 7, garage: 8, other: 9 } as const;
const DEFAULT_H = [6.5, 15, 27, 18, 21, 12, 9, 14, 3, 11];     // storeys of a typical building of the class, as metres
export interface FarCity { n: number; id: Uint32Array; cls: Uint8Array; h: Float32Array; lv: Uint8Array; off: Uint32Array; np: Uint8Array; pts: Float32Array; cx: Float32Array; cz: Float32Array; area: Float32Array; radius: number }
let CITY: FarCity | null = null;
export const farCity = (): FarCity | null => CITY;

// density of buildings on a 64 m grid round the site, for the ground texture (urban ground only where houses really stand)
const DG = 64, DN = 220;
let dens: Float32Array | null = null;
/** 0..1: how built-up the ground is at (x, z) of the city frame; null when there is no far city. */
export function urbanAt(x: number, z: number): number | null {
  if (!dens) return null;
  const u = x / DG + DN / 2 - 0.5, v = z / DG + DN / 2 - 0.5;
  if (u < 0 || v < 0 || u >= DN - 1 || v >= DN - 1) return 0;
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, a = dens[j * DN + i], b = dens[j * DN + i + 1], c = dens[(j + 1) * DN + i], d = dens[(j + 1) * DN + i + 1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export function setFarCity(buf: ArrayBuffer | undefined): void {
  CITY = null; dens = null;
  if (!buf || buf.byteLength < 12) return;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31524146) return;                       // 'FAR1'
  const n = dv.getUint32(4, true), radius = dv.getInt32(8, true);
  const id = new Uint32Array(n), cls = new Uint8Array(n), h = new Float32Array(n), lv = new Uint8Array(n), off = new Uint32Array(n), np = new Uint8Array(n);
  const cx = new Float32Array(n), cz = new Float32Array(n), area = new Float32Array(n), pts = new Float32Array((buf.byteLength - 12) / 2);
  let o = 12, w = 0;
  for (let i = 0; i < n; i++) {
    id[i] = dv.getUint32(o, true); cls[i] = dv.getUint8(o + 4) & 15; h[i] = dv.getUint8(o + 5) / 2; np[i] = dv.getUint8(o + 6); lv[i] = dv.getUint8(o + 7); o += 8;
    const k = np[i], s = w; off[i] = s;
    let sx = 0, sz = 0, a = 0;
    for (let j = 0; j < k; j++) { pts[w++] = dv.getInt16(o, true) / 2; pts[w++] = dv.getInt16(o + 2, true) / 2; o += 4; sx += pts[w - 2]; sz += pts[w - 1]; }
    for (let j = 0; j < k; j++) { const q = (j + 1) % k; a += pts[s + 2 * j] * pts[s + 2 * q + 1] - pts[s + 2 * q] * pts[s + 2 * j + 1]; }
    if (a < 0) {                                                          // rings run with positive area in (x, z): the outward normal of an edge is (dz, -dx)
      for (let j = 0; j < (k >> 1); j++) { const q = k - 1 - j; for (let t = 0; t < 2; t++) { const tmp = pts[s + 2 * j + t]; pts[s + 2 * j + t] = pts[s + 2 * q + t]; pts[s + 2 * q + t] = tmp; } }
      a = -a;
    }
    cx[i] = sx / k; cz[i] = sz / k; area[i] = a / 2;
  }
  CITY = { n, id, cls, h, lv, off, np, pts, cx, cz, area, radius };
  const g = new Float32Array(DN * DN);
  for (let i = 0; i < n; i++) {
    const u = Math.floor(cx[i] / DG + DN / 2), v = Math.floor(cz[i] / DG + DN / 2);
    if (u >= 0 && v >= 0 && u < DN && v < DN) g[v * DN + u] += Math.min(area[i], 1500) / (DG * DG);
  }
  const b = new Float32Array(DN * DN);                                    // one blur pass, then 0..1
  for (let j = 1; j < DN - 1; j++) for (let i = 1; i < DN - 1; i++) {
    let s = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += g[(j + dj) * DN + i + di] * (di || dj ? 0.6 : 1.6);
    b[j * DN + i] = Math.min(1, s / 6.4 * 3.2);
  }
  dens = b;
}

// ── compact vertex buffer: positions (Float32) and colours (Uint8), flat shaded in the material, so no normals and no uvs ──
export class Buf {
  pos = new Float32Array(3 * 3 * 4096); col = new Uint8Array(3 * 3 * 4096); n = 0;                 // n = vertices
  private grow(): void { const p = new Float32Array(this.pos.length * 2); p.set(this.pos); this.pos = p; const c = new Uint8Array(this.col.length * 2); c.set(this.col); this.col = c; }
  tri(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, c: number[], nx: number, ny: number, nz: number, c2?: number[]): void {
    if (this.n * 3 + 9 > this.pos.length) this.grow();
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0) { [bx, by, bz, cx, cy, cz] = [cx, cy, cz, bx, by, bz]; }
    const p = this.pos, k = this.col; let o = this.n * 3;
    const P = [ax, ay, az, bx, by, bz, cx, cy, cz];
    for (let i = 0; i < 3; i++) {
      p[o] = P[3 * i]; p[o + 1] = P[3 * i + 1]; p[o + 2] = P[3 * i + 2];
      const cc = c2 && P[3 * i + 1] < (ay + by + cy) / 3 - 0.01 ? c2 : c;
      k[o] = cc[0]; k[o + 1] = cc[1]; k[o + 2] = cc[2]; o += 3;
    }
    this.n += 3;
  }
  get empty(): boolean { return this.n === 0; }
  mesh(group: THREE.Object3D, mat: THREE.Material, name: string): THREE.Mesh | null {
    if (this.empty) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.n * 3), 3, true));
    g.computeVertexNormals();   // flat faces (non-indexed): the material shades flat itself, but the AO normal pass of the High preset reads this attribute; without it the far roofs came out black
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = name; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; group.add(m); return m;
  }
}
const rgb = (hex: number, k = 1): number[] => [Math.min(255, ((hex >> 16) & 255) * k), Math.min(255, ((hex >> 8) & 255) * k), Math.min(255, (hex & 255) * k)];
const shade = (c: number[], k: number): number[] => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

export interface FarCityOpts {
  plot: Pt2; nearBox: Box4; clear: { x: number; z: number; r: number }[];
  terrainY(x: number, z: number): number; riverEdge(x: number, z: number): number; exclude: number[][];
  facadeColors?: boolean;
  /** S0006 31: a building whose centre this returns a number >= 0 for goes to its own pair of meshes (`proxies`, one per number) instead of the city meshes, so the flight corridor can swap it for the detailed one. */
  bucket?(x: number, z: number): number;
  /** Permanent outer-detail ring: buildings whose centre this returns true for are returned in `outerMembers` and omitted from the far-city walls/roofs (spires still merge into `city-plain`). */
  outer?(x: number, z: number): boolean;
  /** Mesh name prefix (defaults to 'city'; flight corridor uses 'city-flight' so the base city meshes can be stashed and restored with zero rebuild stall). */
  namePrefix?: string;
}
export interface FarCityResult {
  count: number; baked: number; plain: number; tris: number; skipped: Record<string, number>;
  /** the meshes of every bucket (facades and plain walls/roofs), and the buildings in it: index into the far city and wall height (m) */
  proxies: Map<number, THREE.Mesh[]>; members: Map<number, { i: number; H: number }[]>;
  /** buildings handed off to the plot's permanent outer-detail ring */
  outerMembers: { i: number; H: number }[];
}

// roofs and the wall colour of each class (hex); the plaster of an old-town house comes from the palette of the near ring
const ROOF_HEX = [0xb4573c, 0xa84c36, 0x8a8a86, 0x8f8d88, 0x93969a, 0x9c9c98, 0x8d9094, 0x5e8f7c, 0x8c8a85, 0x9a9690];
const WALL_HEX = [0xe9ddc2, 0xefe2c4, 0xe3e0d7, 0xe6e1d6, 0xc9d3dc, 0xd8d8d4, 0xb9bbbb, 0xe3dccb, 0xa5a39d, 0xdcd3c1];

const ringOf = (C: FarCity, i: number): number[] => Array.from(C.pts.subarray(C.off[i], C.off[i] + 2 * C.np[i]));

/** Builds the meshes of the far city into `group`; returns counts for the checks. */
export function buildFarCity(group: THREE.Object3D, plain: THREE.Material, o: FarCityOpts): FarCityResult | null {
  const C = CITY; if (!C) return null;
  const q = settings.quality, low = q === 'low', plot = o.plot;
  const R = low ? 4800 : 6000, bakedMax = low ? 1800 : q === 'medium' ? 3200 : 4600;
  const skipped: Record<string, number> = {};
  const skip = (k: string): void => { skipped[k] = (skipped[k] || 0) + 1; };
  const bakedMain = facadesReady() ? new FacadeBuilder() : null, bufMain = new Buf();
  interface Cand { i: number; d: number; H: number; key: number }
  const cands: Cand[] = [], exBox = o.exclude.map((r) => ringBox(r)), outerMembers: { i: number; H: number }[] = [];
  let tris = 0;
  for (let i = 0; i < C.n; i++) {
    const cls = C.cls[i], cx = C.cx[i], cz = C.cz[i], a = C.area[i], d = Math.hypot(cx - plot.x, cz - plot.z);
    if (d > R || FAR_MODEL_IDS.has(C.id[i])) continue;
    if (cls === 8 && d > (low ? 1200 : 2200)) continue;                                    // garages and sheds only where they can be seen
    if (cls === 0 && (d > 3600 ? a < 70 : d > 2400 && a < 45)) continue;
    if (low && cls === 0 && d > 3000 && a < 110) continue;
    const s = C.off[i], k = C.np[i];
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let j = 0; j < k; j++) { const x = C.pts[s + 2 * j], z = C.pts[s + 2 * j + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (boxHit([x0, z0, x1, z1], o.nearBox)) { skip('near'); continue; }
    let hit = false;
    for (const c of o.clear) if (Math.hypot(cx - c.x, cz - c.z) < c.r + 0.5 * Math.hypot(x1 - x0, z1 - z0)) { hit = true; break; }
    if (hit) { skip('cleared'); continue; }
    for (let j = 0; j < k; j++) if (o.riverEdge(C.pts[s + 2 * j], C.pts[s + 2 * j + 1]) < 3) { hit = true; break; }
    if (hit) { skip('river'); continue; }
    for (let e = 0; e < o.exclude.length; e++) { if (boxHit([x0, z0, x1, z1], exBox[e], 2) && ringRing(ringOf(C, i), o.exclude[e]) < 1.5) { hit = true; break; } }                // a hand-built model stands here (js/landmarks/sturova.ts)
    if (hit) { skip('model'); continue; }
    const H = C.h[i] || (C.lv[i] ? C.lv[i] * (cls === 2 ? 2.9 : 3.1) + (cls <= 1 ? 2 : 1) : DEFAULT_H[cls] * (0.85 + 0.3 * hash(cx, cz)));
    if (o.outer && o.outer(cx, cz)) {
      outerMembers.push({ i, H });
      if (hasSpire(cls, C.area[i])) {
        const ty = o.terrainY(cx, cz), storeys = Math.max(1, Math.round(H / STOREY_H));
        tris += spire(bufMain, C, i, ty + storeys * STOREY_H, ty);
      }
      continue;
    }
    // which blocks get the baked facades: the near and the tall ones first
    const wantBaked = cls === 1 || cls === 2 || cls === 3 || cls === 4 || cls === 5 || cls === 9 || (cls === 0 && d < 1500) || (cls === 7 && d < 2500);
    cands.push({ i, d, H, key: wantBaked ? d / (H >= 16 ? 1.9 : 1) / (a > 1500 ? 1.4 : 1) : 1e9 });
  }
  const order = cands.map((c) => c.key).filter((k) => k < 1e9).sort((a, b) => a - b), limit = order[Math.min(bakedMax, order.length) - 1] ?? -1;
  let nb = 0, np = 0;
  const pts: THREE.Vector2[] = [], buckets = new Map<number, { baked: FacadeBuilder | null; buf: Buf }>(), members = new Map<number, { i: number; H: number }[]>();
  for (const cd of cands) {
    const i = cd.i, cls = C.cls[i], s = C.off[i], k = C.np[i], cx = C.cx[i], cz = C.cz[i], H = cd.H, seed = hash(cx * 0.37, cz * 0.91);
    const bk = o.bucket ? o.bucket(cx, cz) : -1;
    let baked = bakedMain, buf = bufMain;
    if (bk >= 0) {
      let b = buckets.get(bk); if (!b) { b = { baked: facadesReady() ? new FacadeBuilder() : null, buf: new Buf() }; buckets.set(bk, b); members.set(bk, []); }
      baked = b.baked; buf = b.buf; members.get(bk)?.push({ i, H });
    }
    const ty = o.terrainY(cx, cz), y0 = ty - 0.5;
    let ymin = ty; const ys: number[] = [];
    for (let j = 0; j < k; j++) { const y = o.terrainY(C.pts[s + 2 * j], C.pts[s + 2 * j + 1]); ys.push(y); if (y < ymin) ymin = y; }
    const isBaked = baked && cd.key <= limit && cd.key < 1e9;
    const storeys = Math.max(1, Math.round(H / STOREY_H));
    // Snap baked building top to whole storeys over terrain centre so 1- and 2-storey hillside facades reach the roof cleanly with no floating gap.
    const top = isBaked ? ty + storeys * STOREY_H : ty + H;
    const wallC = cls === 0 || cls === 1 ? rgb(OLD_PALETTE[Math.floor(seed * 977) % OLD_PALETTE.length], 0.96 + 0.08 * hash(seed, 3)) : shade(rgb(WALL_HEX[cls]), 0.93 + 0.14 * hash(seed, 5));
    const wallBottom = shade(wallC, 0.82);
    if (isBaked) {
      const style = cls === 1 || cls === 0 || cls === 7 ? 'old' : cls === 2 ? 'panel' : cls === 3 ? 'resi' : cls === 4 || cls === 5 ? 'office' : 'mid';
      const sc = PANEL_SCHEMES[Math.floor(seed * 7) % PANEL_SCHEMES.length];
      const base = cls === 2 ? sc[0] : cls === 5 ? 0xd9d9d4 : cls === 4 ? 0xdfe3e6 : cls === 3 ? 0xe8e3d6 : cls === 9 ? 0xe2d9c7 : OLD_PALETTE[Math.floor(seed * 977) % OLD_PALETTE.length];
      const plaster = new THREE.Color(base).multiplyScalar(0.94 + 0.12 * hash(cx * 3.1, cz * 1.7)), accent = new THREE.Color(sc[1]);
      for (let j = 0; j < k; j++) {
        const j2 = (j + 1) % k, x0 = C.pts[s + 2 * j], z0 = C.pts[s + 2 * j + 1], x1 = C.pts[s + 2 * j2], z1 = C.pts[s + 2 * j2 + 1], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 0.8) continue;
        const wy0 = Math.min(y0, Math.min(ys[j], ys[j2]) - 0.4);                              // a wall on a slope reaches down to its lower corner
        addFacadeWall({ b: baked as FacadeBuilder, ox: x1, oz: z1, tx: -dx / l, tz: -dz / l, nx: dz / l, nz: -dx / l, len: l, y0: wy0, h: top - wy0, foundation: ty - wy0, storeys, style, pitched: cls <= 1 || cls === 7, loggia: hash(cz, cx + j) > 0.5, end: l < 7, eh: hash(cx + j, cz) > 0.5 ? 1 : 0, q0: Math.floor(hash(cx, cz * 1.3) * 4), plaster, accent, seed: seed * 50 + j, lean: true });
      }
      nb++;
    } else {
      const cc = wallC, bc = wallBottom;
      for (let j = 0; j < k; j++) {
        const j2 = (j + 1) % k, x0 = C.pts[s + 2 * j], z0 = C.pts[s + 2 * j + 1], x1 = C.pts[s + 2 * j2], z1 = C.pts[s + 2 * j2 + 1], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 0.6) continue;
        const nx = dz / l, nz = -dx / l, ya = Math.min(y0, ys[j] - 0.4), yb = Math.min(y0, ys[j2] - 0.4);
        buf.tri(x0, ya, z0, x1, yb, z1, x1, top, z1, cc, nx, 0, nz, bc); buf.tri(x0, ya, z0, x1, top, z1, x0, top, z0, cc, nx, 0, nz, bc);
        tris += 2;
      }
      np++;
    }
    // roof: a hip roof over the oriented box of the footprint for houses, old-town houses and churches, a flat one for the rest
    const roofCol = cls === 0 || cls === 1 ? rgb(0xb4573c, 0.85 + 0.3 * hash(seed, 9)) : cls === 7 ? rgb(hash(seed, 2) > 0.5 ? 0x5e8f7c : 0x7a7f86) : shade(rgb(ROOF_HEX[cls]), 0.92 + 0.16 * hash(seed, 11));
    if (cls === 0 || cls === 1 || cls === 7 || (cls === 9 && C.area[i] < 400 && hash(seed, 1) > 0.5)) tris += hipRoof(buf, C, i, top, cls === 7 ? 1.7 : 0.62, roofCol) ;
    else {
      pts.length = 0; for (let j = 0; j < k; j++) pts.push(new THREE.Vector2(C.pts[s + 2 * j], C.pts[s + 2 * j + 1]));
      const flatY = top + (cls === 2 ? 0.8 : 0.2);
      if (k === 3 || k === 4) { for (let j = 1; j < k - 1; j++) buf.tri(pts[0].x, flatY, pts[0].y, pts[j].x, flatY, pts[j].y, pts[j + 1].x, flatY, pts[j + 1].y, roofCol, 0, 1, 0); tris += k - 2; }
      else { const t = THREE.ShapeUtils.triangulateShape(pts, []); for (const [a, b, c] of t) buf.tri(pts[a].x, flatY, pts[a].y, pts[b].x, flatY, pts[b].y, pts[c].x, flatY, pts[c].y, roofCol, 0, 1, 0); tris += t.length; }
    }
    if (hasSpire(cls, C.area[i])) tris += spire(buf, C, i, top, ty);
  }
  const pfx = o.namePrefix ?? 'city';
  const used = bakedMain && !bakedMain.empty ? bakedMain.mesh(group, false, `${pfx}-facades`) : null;
  if (used) used.frustumCulled = false;
  bufMain.mesh(group, plain, `${pfx}-plain`);
  const proxies = new Map<number, THREE.Mesh[]>();
  for (const [bk, b] of buckets) {
    const list: THREE.Mesh[] = [], f = b.baked && !b.baked.empty ? b.baked.mesh(group, false, `${pfx}-corridor-facades-${bk}`) : null, w = b.buf.mesh(group, plain, `${pfx}-corridor-plain-${bk}`);
    for (const m of [f, w]) if (m) { m.frustumCulled = false; list.push(m); }
    proxies.set(bk, list);
  }
  return { count: nb + np + outerMembers.length, baked: nb, plain: np, tris: tris + nb * 12, skipped, proxies, members, outerMembers };
}

// hip roof over the oriented box of the footprint (the ridge runs along the long side); returns the triangles added
function hipRoof(buf: Buf, C: FarCity, i: number, y: number, ridge: number, col: number[]): number {
  const s = C.off[i], k = C.np[i], cx = C.cx[i], cz = C.cz[i];
  let ux = 1, uz = 0, best = 0;
  for (let j = 0; j < k; j++) { const j2 = (j + 1) % k, dx = C.pts[s + 2 * j2] - C.pts[s + 2 * j], dz = C.pts[s + 2 * j2 + 1] - C.pts[s + 2 * j + 1], l = Math.hypot(dx, dz); if (l > best) { best = l; ux = dx / l; uz = dz / l; } }
  let hu = 0, hv = 0;
  for (let j = 0; j < k; j++) { const dx = C.pts[s + 2 * j] - cx, dz = C.pts[s + 2 * j + 1] - cz; hu = Math.max(hu, Math.abs(dx * ux + dz * uz)); hv = Math.max(hv, Math.abs(-dx * uz + dz * ux)); }
  if (C.area[i] < 0.62 * 4 * hu * hv) {                                                  // not a box: a flat roof
    const pts: THREE.Vector2[] = []; for (let j = 0; j < k; j++) pts.push(new THREE.Vector2(C.pts[s + 2 * j], C.pts[s + 2 * j + 1]));
    const t = THREE.ShapeUtils.triangulateShape(pts, []); for (const [a, b, c] of t) buf.tri(pts[a].x, y + 0.2, pts[a].y, pts[b].x, y + 0.2, pts[b].y, pts[c].x, y + 0.2, pts[c].y, col, 0, 1, 0);
    return t.length;
  }
  hu += 0.3; hv += 0.3;
  const vx = -uz, vz = ux, rl = Math.max(0, hu - hv), rh = Math.min(5.5, Math.max(1.4, hv * ridge));
  const P = (a: number, b: number, up = 0): [number, number, number] => [cx + ux * a + vx * b, y + up, cz + uz * a + vz * b];
  const E0 = P(-hu, -hv), E1 = P(hu, -hv), E2 = P(hu, hv), E3 = P(-hu, hv), R0 = P(-rl, 0, rh), R1 = P(rl, 0, rh);
  const light = (t: [number, number, number][], k2: number): void => { const [a, b, c] = t; buf.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], shade(col, k2), 0, 1, 0); };
  light([E0, E1, R1], 1.0); light([E0, R1, R0], 1.0); light([E2, E3, R0], 0.86); light([E2, R0, R1], 0.86);
  light([E3, E0, R0], 0.93); light([E1, E2, R1], 0.93);
  return 6;
}
// a slim tower with a pyramid spire at one end of a church
export function spire(buf: Buf, C: FarCity, i: number, y: number, ty: number): number {
  const s = C.off[i], cx = C.cx[i], cz = C.cz[i], x = C.pts[s], z = C.pts[s + 1], d = Math.hypot(x - cx, z - cz) || 1, tx = cx + (x - cx) * 0.6, tz = cz + (z - cz) * 0.6, w = 3.2, hh = Math.max(y + 8, ty + 24) - 0, top = hh + 9;
  const w1 = rgb(0xdad3c3), w2 = rgb(0xdad3c3, 0.8), r = rgb(0x5e8f7c);
  void d;
  const c: [number, number][] = [[tx - w, tz - w], [tx + w, tz - w], [tx + w, tz + w], [tx - w, tz + w]];
  for (let j = 0; j < 4; j++) {
    const a = c[j], b = c[(j + 1) % 4], nx = b[1] - a[1], nz = -(b[0] - a[0]);
    buf.tri(a[0], ty - 0.5, a[1], b[0], ty - 0.5, b[1], b[0], hh, b[1], w1, nx, 0, nz, w2); buf.tri(a[0], ty - 0.5, a[1], b[0], hh, b[1], a[0], hh, a[1], w1, nx, 0, nz, w2);
    buf.tri(a[0], hh, a[1], b[0], hh, b[1], tx, top, tz, r, nx, 0.6, nz);
  }
  return 12;
}
