// City detail around plots and along the flight routes (S0006 31). The far city of js/far-city.ts is plain blocks and a painted ground; around each plot
// (outer-detail ring on High/Medium, ~2x the near-ring radius) and along the flight path outside it, this module builds near-ring quality: baked house-kit facades
// with cornices, tile roofs with eaves and wings, flat membrane roofs, asphalt with sidewalks, kerbs and painted lines, lawn and earth on the terrain, street lights.
// Data: the OpenStreetMap buildings of far.bin and the streets and land cover of land.bin (no new download). Pure maths live in js/core/corridor.ts.
// How it runs:
//   - `buildOuterRing` (during plot build on High/Medium, skipped on Low for 0 extra draw calls) merges a circular skirt around the plot (`osm.half * outerScale`)
//     into one group cached with the plot; far-city skips those buildings permanently (their church spires stay merged into `city-plain`).
//   - `Corridor.prepare` (behind the plot loader) stashes the base far-city meshes, builds bucketed flight proxies for buildings outside the outer ring, and builds
//     chunked detail along the flight path (clipped strictly outside both `ext` and the outer ring so nothing is ever duplicated or z-fights).
//   - `Corridor.update` (every frame of the flight) toggles chunks within `CORRIDOR.show`; `Corridor.release` drops the flight detail and restores the base 2-mesh far city.
import * as THREE from 'three';
import { CORRIDOR as K } from './config.js';
import { settings } from './settings.js';
import {
  corridorOf, chunkAt, chunkBox, chunkCount, splitByChunk, visibleChunks,
  inOuterRing, inOuterCircle, outerRingBox, clipBoxOutside, splitByCircle,
} from './core/corridor.js';
import type { Corridor as Cor, OuterRing } from './core/corridor.js';
import {
  beginCorridorFarCity, endCorridorFarCity, takeFarOuterContext, farOuterRing, farExcludeRings,
  terrainY, riverEdge, plainMaterial,
} from './far-ring.js';
import { farCity, urbanAt, Buf, spire } from './far-city.js';
import { hasSpire } from './core/spire.js';
import { landData, AREA } from './far-land.js';
import type { LandArea, LandLine } from './far-land.js';
import { FacadeBuilder, addFacadeWall, facadesReady } from './baked-facades.js';
import { PANEL_SCHEMES } from './house-kit.js';
import { STOREY_H, tileRoofTex, roofTex, sidewalkTex } from './textures.js';
import { Builder, fillPoly, layerMat, material, tile, pitchedRoof, rectAxis, hash, instanceKit, BIAS, OLD_PALETTE, ROOF_COLORS } from './near-ring.js';
import { roofWings } from './core/roof-wings.js';
import { membraneMaterial, tileMaterial } from './roof-props.js';
import { lawnMaterial, earthMaterial } from './ground-life.js';
import { surface } from './surfaces.js';
import { boxHit, lineOutside, offsetMitre, pointInRing, pointSeg, ringBox } from './core/geometry2d.js';
import type { Box4 } from './core/geometry2d.js';
import type { Pt2 } from './types.js';

interface Detail { group: THREE.Group; proxies: THREE.Mesh[]; tris: number }
interface Road { kind: number; p: number[]; id: number; w: number }
interface State { cor: Cor; off: Pt2; details: Detail[]; shown: boolean[] | null; parent: THREE.Object3D; mats: Mats }
let state: State | null = null;
export interface CorridorInfo { chunks: number; length: number; buildings: number; churches: number; roads: number; tris: number; ms: number }
export interface OuterRingInfo { radius: number; buildings: number; roads: number; tris: number; ms: number }
let info: CorridorInfo | null = null;
let outerInfo: OuterRingInfo | null = null;

const UP: number[] = [0, 1, 0];
const CURB = new THREE.Color(0xb9b4a8), MARK = new THREE.Color(0xe6e3d8), BED = new THREE.Color(0x3b3e3b), WHITE = new THREE.Color(0xffffff);
const ROOF_HEX = [0xb4573c, 0xa84c36, 0x8a8a86, 0x8f8d88, 0x93969a, 0x9c9c98, 0x8d9094, 0x5e8f7c, 0x8c8a85, 0x9a9690];                                   // as the far city (js/far-city.ts)
const WALL_HEX = [0xe9ddc2, 0xefe2c4, 0xe3e0d7, 0xe6e1d6, 0xc9d3dc, 0xd8d8d4, 0xb9bbbb, 0xe3dccb, 0xa5a39d, 0xdcd3c1];
const GREEN = new Set<number>([AREA.wood, AREA.scrub, AREA.park, AREA.field, AREA.allot, AREA.cemetery, AREA.resid, AREA.pitch, AREA.wet]);
const LIFT = { earth: 0.03, lawn: 0.045, walk: 0.06, road: 0.08, bed: 0.088, mark: 0.1 };                                                                   // metres over the terrain: layer order of js/core/layers.ts

interface Mats { tiles: THREE.Material; flats: THREE.Material; road: THREE.Material; walk: THREE.Material; roadDetail: THREE.Material; lawn: THREE.Material; earth: THREE.Material }
function makeMats(kit: Record<string, unknown>): Mats {
  return {
    tiles: tileMaterial(kit) ?? material(tile(tileRoofTex), { vertexColors: true, ...surface('roof', 3, 1.1) }),
    flats: membraneMaterial(kit) ?? material(tile(roofTex), { color: 0xb8b8b8, vertexColors: true }),
    road: layerMat(null, 'road', { color: 0x3a3c40, ...surface('asphalt', 3, 0.9) }),
    walk: layerMat(tile(sidewalkTex), 'square', { color: 0x9b968c, ...surface('cobble', 1.5, 1.1) }),
    roadDetail: layerMat(null, 'mark', { vertexColors: true, roughness: 0.9 }),
    lawn: lawnMaterial(BIAS.park),
    earth: earthMaterial(layerMat(null, 'urban', { color: 0x9a968a, roughness: 1 })),
  };
}
function disposeMats(m: Mats): void {
  for (const mat of Object.values(m)) (mat as THREE.Material).dispose();
}

// ── memoised bounding boxes for land.bin areas and lines (computed once per loaded city) ──
interface LandCache { green: { a: LandArea; box: Box4 }[]; roads: { ln: LandLine; id: number; box: Box4 }[] }
const landCache = new WeakMap<object, LandCache>();
function getLandCache(land: { areas: LandArea[]; lines: LandLine[] }): LandCache {
  let c = landCache.get(land);
  if (c) return c;
  const green: { a: LandArea; box: Box4 }[] = [], roads: { ln: LandLine; id: number; box: Box4 }[] = [];
  for (const a of land.areas) {
    if (!GREEN.has(a.kind)) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const r0 = a.rings[0];
    for (let i = 0; i < r0.length; i += 2) { const x = r0[i], z = r0[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    green.push({ a, box: [x0, z0, x1, z1] });
  }
  land.lines.forEach((ln, id) => {
    if (ln.kind > 5) return;                                                                 // rail, river: not drawn here
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < ln.p.length; i += 2) { const x = ln.p[i], z = ln.p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    roads.push({ ln, id, box: [x0, z0, x1, z1] });
  });
  c = { green, roads };
  landCache.set(land, c);
  return c;
}

// ── spatial hashes: O(1) junction and building/landmark hit tests ──
interface Seg { x0: number; z0: number; x1: number; z1: number; id: number; hw: number }
class SegIndex {
  private cells = new Map<number, Seg[]>(); private S = 32;
  add(s: Seg): void { for (let i = Math.floor((Math.min(s.x0, s.x1) - s.hw) / this.S); i <= Math.floor((Math.max(s.x0, s.x1) + s.hw) / this.S); i++) for (let j = Math.floor((Math.min(s.z0, s.z1) - s.hw) / this.S); j <= Math.floor((Math.max(s.z0, s.z1) + s.hw) / this.S); j++) { const k = i * 100003 + j; (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(s); } }
  /** true when another street (not `id`, not running along the tangent (tx, tz) within 25 degrees) comes within its half width x junction + `extra` of the point: a kerb or a line stops there */
  crossed(x: number, z: number, id: number, tx: number, tz: number, extra: number): boolean {
    for (const s of this.cells.get(Math.floor(x / this.S) * 100003 + Math.floor(z / this.S)) ?? []) {
      if (s.id === id) continue;
      const l = Math.hypot(s.x1 - s.x0, s.z1 - s.z0) || 1;
      if (Math.abs((s.x1 - s.x0) * tz - (s.z1 - s.z0) * tx) / l < 0.42) continue;
      if (pointSeg(x, z, s.x0, s.z0, s.x1, s.z1) < s.hw * K.junction + extra) return true;
    }
    return false;
  }
}

class RingIndex {
  private cells = new Map<number, { r: number[]; box: Box4 }[]>(); private S = 32;
  addAll(rings: readonly number[][]): void {
    for (const r of rings) {
      if (r.length < 6) continue;
      const box = ringBox(r), entry = { r, box };
      for (let i = Math.floor(box[0] / this.S); i <= Math.floor(box[2] / this.S); i++)
        for (let j = Math.floor(box[1] / this.S); j <= Math.floor(box[3] / this.S); j++) {
          const k = i * 100003 + j;
          (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(entry);
        }
    }
  }
  hit(x: number, z: number): boolean {
    const list = this.cells.get(Math.floor(x / this.S) * 100003 + Math.floor(z / this.S));
    if (!list) return false;
    for (const e of list) {
      if (x < e.box[0] || x > e.box[2] || z < e.box[1] || z > e.box[3]) continue;
      if (pointInRing(e.r, x, z)) return true;
    }
    return false;
  }
}

const resample = (p: number[], max: number): number[] => {
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], k = Math.max(1, Math.ceil(Math.hypot(dx, dz) / max)); for (let j = 1; j <= k; j++) out.push(p[i - 2] + dx * j / k, p[i - 1] + dz * j / k); }
  return out;
};
// a polyline of width w as a strip that follows the terrain (the vertices are 8 m apart at most), world-space uv
function ribbonT(b: Builder, p: number[], w: number, lift: number, uvScale: number, color?: THREE.Color): void {
  const L = offsetMitre(p, w / 2), R = offsetMitre(p, -w / 2), n = Math.min(L.length, R.length) / 2, uvf = (q: number[]): [number, number] => [q[0] / uvScale, q[2] / uvScale];
  const V = (a: number[], i: number): number[] => [a[2 * i], terrainY(a[2 * i], a[2 * i + 1]) + lift, a[2 * i + 1]];
  for (let i = 0; i + 1 < n; i++) {
    if (Math.hypot(L[2 * i] - R[2 * i], L[2 * i + 1] - R[2 * i + 1]) > 2.2 * w || Math.hypot(L[2 * i + 2] - R[2 * i + 2], L[2 * i + 3] - R[2 * i + 3]) > 2.2 * w) continue;   // a mitre of a bend tighter than the width: skip, never a spike
    const A = V(L, i), B = V(R, i), C = V(R, i + 1), D = V(L, i + 1);
    b.tri(A, B, C, UP, uvf, color); b.tri(A, C, D, UP, uvf, color);
  }
}
const strip = (b: Builder, x0: number, z0: number, x1: number, z1: number, w: number, lift: number, color: THREE.Color): void => {     // a short painted strip on the road
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 0.05) return;
  const nx = -dz / l * w / 2, nz = dx / l * w / 2, y0 = terrainY(x0, z0) + lift, y1 = terrainY(x1, z1) + lift, uvf = (): [number, number] => [0, 0];
  const A = [x0 + nx, y0, z0 + nz], B = [x0 - nx, y0, z0 - nz], C = [x1 - nx, y1, z1 - nz], D = [x1 + nx, y1, z1 + nz];
  b.tri(A, B, C, UP, uvf, color); b.tri(A, C, D, UP, uvf, color);
};
function kerbPiece(b: Builder, x0: number, z0: number, x1: number, z1: number): void {       // a 3D stripe of the kerb: top and the two long sides
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 0.05) return;
  const ux = dx / l, uz = dz / l, nx = -uz * K.kerbW / 2, nz = ux * K.kerbW / 2, ya = terrainY(x0, z0) + LIFT.road, yb = terrainY(x1, z1) + LIFT.road, uvf = (): [number, number] => [0, 0];
  const P = (x: number, z: number, s: number, y: number): number[] => [x + nx * s, y, z + nz * s];
  const quad = (A: number[], B: number[], C: number[], D: number[], n: number[]): void => { b.tri(A, B, C, n, uvf, CURB); b.tri(A, C, D, n, uvf, CURB); };
  quad(P(x0, z0, 1, ya + K.kerbH), P(x0, z0, -1, ya + K.kerbH), P(x1, z1, -1, yb + K.kerbH), P(x1, z1, 1, yb + K.kerbH), UP);
  quad(P(x0, z0, 1, ya), P(x1, z1, 1, yb), P(x1, z1, 1, yb + K.kerbH), P(x0, z0, 1, ya + K.kerbH), [-uz, 0, ux]);
  quad(P(x0, z0, -1, ya), P(x0, z0, -1, ya + K.kerbH), P(x1, z1, -1, yb + K.kerbH), P(x1, z1, -1, yb), [uz, 0, -ux]);
}

// ── ground: lawn where the land cover is green, earth elsewhere, on a shared world lattice clipped strictly outside `ext` ──
function fillMask(mask: Uint8Array, nx: number, nz: number, gx0: number, gz0: number, c: number, rings: Float32Array[]): void {
  for (let j = 0; j < nz; j++) {
    const z = gz0 + (j + 0.5) * c, xs: number[] = [];
    for (const r of rings) for (let i = 0, n = r.length / 2, q = n - 1; i < n; q = i++) { const zi = r[2 * i + 1], zq = r[2 * q + 1]; if ((zi > z) !== (zq > z)) xs.push(r[2 * i] + (z - zi) / (zq - zi) * (r[2 * q] - r[2 * i])); }
    xs.sort((a, b) => a - b);
    for (let t = 0; t + 1 < xs.length; t += 2) for (let i = Math.max(0, Math.ceil((xs[t] - gx0) / c - 0.5)); i <= Math.min(nx - 1, Math.floor((xs[t + 1] - gx0) / c - 0.5)); i++) mask[j * nx + i] = 1;
  }
}
function groundMeshes(
  g: THREE.Group, box: Box4, ext: Box4, mats: Mats,
  accept: (x: number, z: number) => boolean, excludeIdx: RingIndex | null, namePrefix: string,
): number {
  const land = landData(), lc = land ? getLandCache(land) : null;
  const emitQuad = (m: { pos: number[]; uv: number[] }, x0: number, z0: number, x1: number, z1: number, lift: number): void => {
    const a = [x0, terrainY(x0, z0) + lift, z0], b = [x1, terrainY(x1, z0) + lift, z0], d = [x1, terrainY(x1, z1) + lift, z1], e = [x0, terrainY(x0, z1) + lift, z1];
    for (const v of [a, e, d, a, d, b]) { m.pos.push(v[0], v[1], v[2]); m.uv.push(v[0] / 2.6, v[2] / 2.6); }       // counter-clockwise seen from above
  };
  const emit = (m: { pos: number[]; uv: number[] }, x0: number, z0: number, x1: number, z1: number, lift: number): void => {
    for (const q of clipBoxOutside(x0, z0, x1, z1, ext)) emitQuad(m, q[0], q[1], q[2], q[3], lift);
  };
  const lawn = { pos: [] as number[], uv: [] as number[] }, earth = { pos: [] as number[], uv: [] as number[] };
  const C = K.cell, ex0 = Math.floor(box[0] / C) * C, ez0 = Math.floor(box[1] / C) * C;
  for (let z = ez0; z < box[3]; z += C) for (let x = ex0; x < box[2]; x += C) if (accept(x + C / 2, z + C / 2)) emit(earth, x, z, x + C, z + C, LIFT.earth);
  const c = K.lawnCell, gx0 = Math.floor(box[0] / c) * c, gz0 = Math.floor(box[1] / c) * c, nx = Math.ceil((box[2] - gx0) / c), nz = Math.ceil((box[3] - gz0) / c), green = new Uint8Array(nx * nz);
  if (lc) for (const g0 of lc.green) {
    if (!boxHit(g0.box, box)) continue;
    fillMask(green, nx, nz, gx0, gz0, c, g0.a.rings);
  }
  const maxRun = Math.max(1, Math.round(K.lawnRun / c));
  for (let j = 0; j < nz; j++) {
    let i0 = -1;
    for (let i = 0; i <= nx; i++) {
      let on = false;
      if (i < nx) {
        const cx = gx0 + (i + 0.5) * c, cz = gz0 + (j + 0.5) * c;
        on = accept(cx, cz) && (green[j * nx + i] === 1 || (urbanAt(cx, cz) ?? 1) < K.lawnBelow) && riverEdge(cx, cz) >= 2 && !(excludeIdx && excludeIdx.hit(cx, cz));
      }
      if (on && i0 < 0) i0 = i;
      if (i0 >= 0 && (!on || i - i0 >= maxRun)) { emit(lawn, gx0 + i0 * c, gz0 + j * c, gx0 + i * c, gz0 + (j + 1) * c, LIFT.lawn); i0 = on ? i : -1; }
    }
  }
  let tris = 0;
  for (const [m, mat, name] of [[lawn, mats.lawn, 'lawn'], [earth, mats.earth, 'earth']] as [typeof lawn, THREE.Material, string][]) {
    if (!m.pos.length) continue;
    const geo = new THREE.BufferGeometry(), n = m.pos.length / 3;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2));
    const nor = new Float32Array(n * 3); for (let q = 1; q < nor.length; q += 3) nor[q] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (name === 'lawn') geo.setAttribute('aMow', new THREE.BufferAttribute(new Float32Array(n), 1));
    const me = new THREE.Mesh(geo, mat); me.name = `${namePrefix}-${name}`; me.receiveShadow = false; g.add(me); tris += n / 3;
  }
  return tris;
}

// ── buildings: the same footprints, heights and colours as the far city, with the walls of the house kit and the roofs of the near ring ──
function buildings(
  g: THREE.Group, list: { i: number; H: number }[], mats: Mats, namePrefix: string, includeSpires: boolean,
): { tris: number; rings: number[][] } {
  const C = farCity(); if (!C || !list.length) return { tris: 0, rings: [] };
  const walls = new FacadeBuilder(), tiles = new Builder(), flats = new Builder(), spires = includeSpires ? new Buf() : null, rings: number[][] = [];
  const col = new THREE.Color();
  for (const { i, H } of list) {
    const cls = C.cls[i], s = C.off[i], k = C.np[i], cx = C.cx[i], cz = C.cz[i], seed = hash(cx * 0.37, cz * 0.91), ty = terrainY(cx, cz), p = Array.from(C.pts.subarray(s, s + 2 * k));
    rings.push(p);
    const storeys = Math.max(1, Math.round(H / STOREY_H)), top = ty + (cls === 8 ? H : storeys * STOREY_H), y0 = ty - 0.5, pitchedKind = cls <= 1 || cls === 7;
    const baseY = top - storeys * STOREY_H;                                                   // ensures foundation reaches down slopes and storeys meet `top` with zero roof gap
    const style = cls === 1 || cls === 0 || cls === 7 ? 'old' : cls === 2 ? 'panel' : cls === 3 ? 'resi' : cls === 4 || cls === 5 ? 'office' : 'mid';
    const sc = PANEL_SCHEMES[Math.floor(seed * 7) % PANEL_SCHEMES.length];
    const base = cls === 2 ? sc[0] : cls === 5 ? 0xd9d9d4 : cls === 4 ? 0xdfe3e6 : cls === 3 ? 0xe8e3d6 : cls === 9 ? 0xe2d9c7 : cls === 0 || cls === 1 || cls === 7 ? OLD_PALETTE[Math.floor(seed * 977) % OLD_PALETTE.length] : WALL_HEX[cls];
    const plaster = new THREE.Color(base).multiplyScalar(0.94 + 0.12 * hash(cx * 3.1, cz * 1.7)), accent = new THREE.Color(sc[1]);
    for (let j = 0; j < k; j++) {
      const j2 = (j + 1) % k, x0 = p[2 * j], z0 = p[2 * j + 1], x1 = p[2 * j2], z1 = p[2 * j2 + 1], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
      if (l < 0.8) continue;
      const wy0 = Math.min(y0, baseY - 0.1, Math.min(terrainY(x0, z0), terrainY(x1, z1)) - 0.4);
      addFacadeWall({
        b: walls, ox: x1, oz: z1, tx: -dx / l, tz: -dz / l, nx: dz / l, nz: -dx / l, len: l,
        y0: wy0, h: top - wy0, foundation: baseY - wy0, storeys,
        style: style === 'resi' || style === 'office' ? 'mid' : style,
        pitched: pitchedKind, loggia: hash(cz, cx + j) > 0.5, end: l < 7, eh: hash(cx + j, cz) > 0.5 ? 1 : 0,
        q0: Math.floor(hash(cx, cz * 1.3) * 4), plaster, accent, seed: seed * 50 + j, lean: storeys === 1,
      });
    }
    if (spires && hasSpire(cls, C.area[i])) spire(spires, C, i, top, ty);                     // the slim tower of a church, as in the far city
    // roofs: pitched tile roofs (one hip roof over a rectangular footprint, one per wing of an L or U) for houses, old-town blocks and churches, a flat membrane roof for the rest
    const area = Math.abs(C.area[i]), rc = ROOF_COLORS[Math.floor(seed * 7919) % ROOF_COLORS.length], ra = pitchedKind && area < 1500 ? rectAxis(p) : null;
    const wings = pitchedKind && !ra && area < 2200 ? roofWings(p) : null;
    if (ra) pitchedRoof(tiles, p, top, rc, 0, 0.5);
    else if (wings) { fillPoly(flats, p, top - 0.06, 8, UP, 0, WHITE); for (let q = 0; q < wings.length; q++) pitchedRoof(tiles, wings[q].r, top, rc.clone().multiplyScalar(0.94 + 0.12 * hash(cx + q * 7.1, cz - q * 3.3)), 0, 0.5, wings[q].inner); }
    else fillPoly(flats, p, top + (cls === 2 ? 0.8 : storeys === 1 ? 0.02 : 0.1), 8, UP, 0, col.setHex(ROOF_HEX[cls]).lerp(WHITE, 0.55).multiplyScalar(0.9 + 0.12 * hash(seed, 11)));
  }
  let tris = 0;
  const w = walls.mesh(g, false, `${namePrefix}-facades`); if (w) { w.castShadow = false; tris += w.geometry.attributes.position.count / 3; }
  for (const [b, mat, name] of [[tiles, mats.tiles, `${namePrefix}-tiles`], [flats, mats.flats, `${namePrefix}-flats`]] as [Builder, THREE.Material, string][]) {
    if (b.empty) continue;
    const m = new THREE.Mesh(b.geometry(), mat); m.name = name; m.receiveShadow = false; g.add(m); tris += b.pos.length / 9;
  }
  const sp = spires ? spires.mesh(g, plainMaterial(), `${namePrefix}-spires`) : null;
  if (sp) { sp.frustumCulled = true; sp.geometry.computeBoundingSphere(); tris += sp.geometry.attributes.position.count / 3; }
  return { tris, rings };
}

/**
 * Builds the plot's permanent outer-detail ring (`osm.half` -> `osm.half * CORRIDOR.outerScale[quality]`) as one merged group inside `middle-far-ring`.
 * Runs on High and Medium only (skipped on Low so Low adds 0 draw calls). Cached automatically inside `plotCache`.
 */
export function buildOuterRing(kit: Record<string, unknown>): OuterRingInfo | null {
  const ctx = takeFarOuterContext(), C = farCity(), land = landData();
  if (!ctx || !C || !land || !facadesReady()) { outerInfo = null; return null; }
  const t0 = performance.now(), { group: parent, outer, members, exclude } = ctx;
  const ext = outer.ext, extRing = [ext[0], ext[1], ext[2], ext[1], ext[2], ext[3], ext[0], ext[3]];
  const ob = outerRingBox(outer), lc = getLandCache(land), mats = makeMats(kit);
  const runs: Road[] = [], index = new SegIndex();
  for (const r of lc.roads) {
    if (!boxHit(r.box, ob)) continue;
    const w = K.roadW[r.ln.kind];
    for (const piece of lineOutside(Array.from(r.ln.p), [{ r: extRing, box: ext }], 0, 4, 2)) {
      for (const seg of splitByCircle(piece, outer.cx, outer.cz, outer.radius, 2).inside) {
        const res = resample(seg, 8);
        runs.push({ kind: r.ln.kind, p: res, id: r.id, w });
        for (let i = 0; i + 3 < seg.length; i += 2) index.add({ x0: seg[i], z0: seg[i + 1], x1: seg[i + 2], z1: seg[i + 3], id: r.id, hw: w / 2 });
      }
    }
  }
  const excludeIdx = new RingIndex(); excludeIdx.addAll(exclude);
  const g = new THREE.Group(); g.name = 'outer-detail-ring';
  let tris = groundMeshes(g, ob, ext, mats, (x, z) => inOuterRing(outer, x, z), excludeIdx, 'outer');
  const b = buildings(g, members, mats, 'outer', false); tris += b.tris;
  const houseIdx = new RingIndex(); houseIdx.addAll(b.rings); houseIdx.addAll(exclude);
  tris += roads(g, runs, index, mats, houseIdx, kit, 'outer', settings.quality !== 'low');
  parent.add(g);
  outerInfo = { radius: outer.radius, buildings: members.length, roads: runs.length, tris: Math.round(tris), ms: Math.round(performance.now() - t0) };
  parent.userData.outer = outerInfo;
  return outerInfo;
}

/** Info of the latest `buildOuterRing`, or null. */
export const outerRingInfo = (): OuterRingInfo | null => outerInfo;

/** The corridor of the last `prepare`, or null. */
export const corridorState = (): { chunks: number; shown: boolean[] | null; info: CorridorInfo | null } | null => state && { chunks: state.details.length, shown: state.shown, info };

export const Corridor = {
  get active(): boolean { return !!state; },
  get info(): CorridorInfo | null { return info; },
  /**
   * Builds the detail along `path` (the camera path of the flight, one point per metre, in the frame of the plot at city offset `off`; `half` = half size of the plot's OpenStreetMap extract).
   * Resolves when everything is built; all chunks are shown (so the caller can upload them), `update` picks the visible ones.
   */
  async prepare(path: readonly { x: number; z: number }[], off: Pt2, half: number, kit: Record<string, unknown>): Promise<CorridorInfo | null> {
    this.release();
    const t0 = performance.now(), C = farCity(), land = landData();
    if (!C || !land || !facadesReady()) return null;
    const ext: Box4 = [off.x - half, off.z - half, off.x + half, off.z + half];
    const outer: OuterRing | null = farOuterRing();
    // Coarser streaming chunks (300 m with outer ring, 200 m on Low) keep flight draw calls tight with zero pop-in (show.high = 780 m).
    const chunkLen = outer ? K.chunk * 3 : K.chunk * 2;
    const cor = corridorOf(path.map((p) => ({ x: p.x + off.x, z: p.z + off.z })), { half: K.half, chunk: chunkLen, step: K.step, maxLen: K.maxLen });
    if (!cor) return null;
    const far = beginCorridorFarCity((x, z) => chunkAt(cor, x, z)); if (!far) return null;
    const n = chunkCount(cor), mats = makeMats(kit), details: Detail[] = [];
    // the streets of the corridor: land.bin lines, cut outside the extract and outside any active outer ring, split per chunk
    let cb: Box4 = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < cor.pts.length; i += 2) cb = [Math.min(cb[0], cor.pts[i]), Math.min(cb[1], cor.pts[i + 1]), Math.max(cb[2], cor.pts[i]), Math.max(cb[3], cor.pts[i + 1])];
    cb = [cb[0] - K.half, cb[1] - K.half, cb[2] + K.half, cb[3] + K.half];
    const extRing = [ext[0], ext[1], ext[2], ext[1], ext[2], ext[3], ext[0], ext[3]], runs: Road[][] = Array.from({ length: n }, () => []), index = new SegIndex();
    const lc = getLandCache(land), exclude = farExcludeRings(), excludeIdx = new RingIndex(); excludeIdx.addAll(exclude);
    let nroads = 0;
    for (const lr of lc.roads) {
      if (!boxHit(lr.box, cb)) continue;
      const w = K.roadW[lr.ln.kind];
      for (const piece of lineOutside(Array.from(lr.ln.p), [{ r: extRing, box: ext }], 0, 4, 2)) {
        const parts = outer ? splitByCircle(piece, outer.cx, outer.cz, outer.radius, 2).outside : [piece];
        for (const part of parts) for (const r of splitByChunk(cor, part)) {
          if (r.p.length < 4) continue;
          runs[r.chunk].push({ kind: lr.ln.kind, p: resample(r.p, 8), id: lr.id, w }); nroads++;
          for (let i = 0; i + 3 < r.p.length; i += 2) index.add({ x0: r.p[i], z0: r.p[i + 1], x1: r.p[i + 2], z1: r.p[i + 3], id: lr.id, hw: w / 2 });
        }
      }
    }
    const withLamps = settings.quality !== 'low';
    let tris = 0, nb = 0, nc = 0;
    for (let k = 0; k < n; k++) {
      const g = new THREE.Group(); g.name = `corridor-${k}`;
      const members = far.result.members.get(k) ?? [];
      const accept = (x: number, z: number): boolean =>
        !(x > ext[0] && x < ext[2] && z > ext[1] && z < ext[3]) &&
        !(outer && inOuterCircle(outer, x, z)) &&
        chunkAt(cor, x, z) === k;
      tris += groundMeshes(g, chunkBox(cor, k), ext, mats, accept, excludeIdx, 'corridor');
      const b = buildings(g, members, mats, 'corridor', true); tris += b.tris; nb += members.length;
      for (const m of members) if (C.cls[m.i] === 7 && C.area[m.i] > 220) nc++;
      const houseIdx = new RingIndex(); houseIdx.addAll(b.rings); houseIdx.addAll(exclude);
      tris += roads(g, runs[k], index, mats, houseIdx, kit, 'corridor', withLamps);
      far.group.add(g);
      details.push({ group: g, proxies: far.result.proxies.get(k) ?? [], tris: 0 });
      await new Promise((r) => setTimeout(r, 0));                                            // the loader stays alive between chunks
    }
    state = { cor, off, details, shown: null, parent: far.group, mats };
    info = { chunks: n, length: cor.length, buildings: nb, churches: nc, roads: nroads, tris, ms: performance.now() - t0 };
    return info;
  },
  /** Shows the detail of the chunks near the camera (plot frame) and the far-city proxy of the others; call every frame of a flight. Returns the number of chunks with detail. */
  update(cam: { x: number; z: number }): number {
    if (!state) return 0;
    const R = K.show[settings.quality] ?? K.show.high, v = visibleChunks(state.cor, cam.x + state.off.x, cam.z + state.off.z, R, K.hyst, state.shown);
    let on = 0;
    for (let k = 0; k < v.length; k++) {
      if (state.shown && state.shown[k] === v[k]) { if (v[k]) on++; continue; }
      const d = state.details[k]; d.group.visible = v[k]; for (const m of d.proxies) m.visible = !v[k]; if (v[k]) on++;
    }
    state.shown = v; return on;
  },
  /** Everything on (to upload the buffers and compile the shaders once) or back to what `update` decided. */
  showAll(on: boolean): void { if (!state) return; for (const d of state.details) { d.group.visible = on; if (on) for (const m of d.proxies) m.visible = false; } if (!on) { for (const d of state.details) for (const m of d.proxies) m.visible = true; state.shown = null; } },
  /** The flight is over (or the level changes): the detail goes, the stashed 2-mesh far city comes back cleanly with zero leftover proxy draw calls. */
  release(): void {
    if (!state) return;
    for (const d of state.details) {
      d.group.removeFromParent();
      d.group.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();  // never dispose shared GLTF geometry on InstancedMesh
        else if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      });
    }
    disposeMats(state.mats);
    endCorridorFarCity();
    state = null;
  },
  /** The level was replaced: the groups went with it. */
  reset(): void { state = null; info = null; },
};

// ── streets: asphalt, sidewalks, merged kerbs + markings + tram beds/rails, street lights ──
function roads(
  g: THREE.Group, list: Road[], index: SegIndex, mats: Mats, houseIdx: RingIndex,
  kit: Record<string, unknown>, namePrefix: string, withLamps: boolean,
): number {
  if (!list.length) return 0;
  const road = new Builder(), walk = new Builder(), detail = new Builder(), lamps: number[][] = [];
  for (const r of list) {
    const w = K.roadW[r.kind], p = r.p;
    if (r.kind === 5) {                                                                // tram: a dark bed and two rails
      ribbonT(detail, p, w, LIFT.bed, 6, BED);
      for (const s of [-1, 1]) ribbonT(detail, offsetMitre(p, s * 0.72), 0.13, LIFT.mark, 6, MARK);
      continue;
    }
    if (K.walkW[r.kind] > 0) ribbonT(walk, p, w + 2 * K.walkW[r.kind], LIFT.walk, 3);
    ribbonT(road, p, w, LIFT.road, 9);
    // along the street: kerbs on both sides, edge lines on the big streets, dashes in the middle, lamps every K.lampEvery metres on alternate sides
    let run = 0, lampAt = K.lampEvery * (0.3 + 0.5 * hash(p[0], p[1])), side = hash(p[1], p[0]) > 0.5 ? 1 : -1;
    const E = [offsetMitre(p, w / 2 + K.kerbW / 2), offsetMitre(p, -(w / 2 + K.kerbW / 2))], I = r.kind <= 2 ? [offsetMitre(p, w / 2 - 0.55), offsetMitre(p, -(w / 2 - 0.55))] : [];
    for (let i = 0; i + 1 < p.length / 2; i++) {
      const dx = p[2 * i + 2] - p[2 * i], dz = p[2 * i + 3] - p[2 * i + 1], l = Math.hypot(dx, dz); if (l < 0.01) continue;
      const tx = dx / l, tz = dz / l, mx = (p[2 * i] + p[2 * i + 2]) / 2, mz = (p[2 * i + 1] + p[2 * i + 3]) / 2, cross = index.crossed(mx, mz, r.id, tx, tz, 0.8);
      if (!cross && r.kind !== 0) for (const e of E) if (e.length === p.length) kerbPiece(detail, e[2 * i], e[2 * i + 1], e[2 * i + 2], e[2 * i + 3]);
      if (!cross) for (const e of I) if (e.length === p.length) strip(detail, e[2 * i], e[2 * i + 1], e[2 * i + 2], e[2 * i + 3], K.markW, LIFT.mark, MARK);
      if (!cross && r.kind >= 1 && r.kind <= 3) {                                    // dashes: K.dashOn metres painted, K.dashOff metres bare, the phase runs on along the street
        let s = 0;
        while (s < l) {
          const ph = run % (K.dashOn + K.dashOff), seg = Math.min(l - s, ph < K.dashOn ? K.dashOn - ph : K.dashOn + K.dashOff - ph);
          if (ph < K.dashOn) strip(detail, p[2 * i] + tx * s, p[2 * i + 1] + tz * s, p[2 * i] + tx * (s + seg), p[2 * i + 1] + tz * (s + seg), K.markW, LIFT.mark, MARK);
          s += seg; run += seg;
        }
      } else run += l;
      if (withLamps && r.kind >= 1 && r.kind <= 4) {
        lampAt -= l;
        if (lampAt <= 0) {
          lampAt += K.lampEvery; side = -side;
          const off = w / 2 + K.walkW[r.kind] * 0.55, lx = mx - tz * side * off, lz = mz + tx * side * off;
          if (!cross && !houseIdx.hit(lx, lz) && !index.crossed(lx, lz, r.id, tx, tz, 2)) lamps.push([lx, terrainY(lx, lz) + LIFT.walk, lz, Math.atan2(tz * side, -tx * side)]);
        }
      }
    }
  }
  let tris = 0;
  for (const [b, mat, name] of [[walk, mats.walk, 'walk'], [road, mats.road, 'road'], [detail, mats.roadDetail, 'road-detail']] as [Builder, THREE.Material, string][]) {
    if (b.empty) continue;
    const m = new THREE.Mesh(b.geometry(), mat); m.name = `${namePrefix}-${name}`; m.receiveShadow = false; g.add(m); tris += b.pos.length / 9;
  }
  if (withLamps && lamps.length && kit.streetlight) instanceKit(kit.streetlight as THREE.Object3D, lamps, 6, g, { shadow: false });
  return tris;
}
