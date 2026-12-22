/*
 * File:    js/near-ring.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: The streets, buildings and parks around a plot, drawn from OpenStreetMap data.
 */
// The near ring of a level: real streets, building footprints, parks and water from OpenStreetMap (assets/levels/<id>/osm.json,
// made by scripts/build-osm-level.mjs), with CC0 kit props (street lights, bushes, parked cars) instanced.
// Frame: 1 unit = 1 m, x east, z south, origin = build site = tower. A small paved plaza stays clear around the tower.
// Draw calls: ground layers, one wall mesh per facade variant, one roof mesh, a few instanced props.
import * as THREE from 'three';
import { calmFacade, STOREY_W, STOREY_H, roofTex, tileRoofTex, sidewalkTex, canvas2d, toTex } from './textures.js';
import { glowMats, GROUND_Y, setBusModel } from './world.js';
import { ParkedCars, LOD0_RANGE } from './cars.js';
import { StopLife } from './stop-life.js';
import { buildStreetLife } from './street-life.js';
import { buildStreetDetail } from './street-detail.js';
import { surface } from './surfaces.js';
import { addTrees, addHedges, addFlowerBeds } from './vegetation.js';
import { planGround, pavedField } from './core/ground-plan.js';
import { addLivingGround, earthMaterial, lawnGeometry, lawnMaterial } from './ground-life.js';
import { GROUND, PAVED } from './config.js';
import { settings } from './settings.js';
import { roofWings, wingsFromBoxes } from './core/roof-wings.js';
import type { RoofOverride } from './core/landmark-sites.js';
import type { SquareSpec } from './core/square.js';
import { buildSquareBenches } from './square-benches.js';
import { planNearRing, slabBox, PLAZA_HALF, PAD_HALF, BASIN_MAX, hash, insideRing, polyArea } from './core/placement.js';
import { LAYER_Y } from './core/layers.js';
import { boxRing, offsetLine, offsetMitre, pointInRing, pointLine, ringBox, ringRing, roadLine } from './core/geometry2d.js';
import { fitSiteOutline, inSite, SITE_GATE_W } from './core/site-outline.js';
import { laneJoins } from './core/road-ends.js';
const GATE_REACH = 6;          // m: a service way that ends this close in front of the site gate is drawn on up to it (S0008 06)
import type { Circle } from './core/placement.js';
import { buildOldTracks, buildTramLine } from './trams.js';
import { HouseKit, addHouse, addDormers, PANEL_SCHEMES } from './house-kit.js';
import type { RoofInfo } from './house-kit.js';
import { FacadeBuilder } from './baked-facades.js';
import { buildRoofProps, membraneMaterial, tileMaterial } from './roof-props.js';
import type { LevelAssets, OsmExtract } from './types.js';
import { aniso } from './aniso.js';
import { xmasOn } from './christmas.js';

export { PLAZA_HALF, PAD_HALF, hash, insideRing, polyArea };
/** A roof of the near ring: `tile` (pitched, with its ridge), `metal` (standing-seam pitched) or flat (`panel`, `old`, `mid`, with the footprint and its winding sign). */
export interface RoofSite { kind: 'tile' | 'metal' | 'panel' | 'old' | 'mid'; h: number; dist: number; hv: number; roof?: RoofInfo; color?: THREE.Color; p?: number[]; sign?: number; gable?: boolean; inner?: boolean[]; mech?: 'lift' | 'vents' }

export const OLD_PALETTE = [0xefe2c4, 0xe8c9b4, 0xe9d89a, 0xc9ddc6, 0xc3d2de, 0xe4a99a, 0xf0ebe0];   // pastel plaster of the historic centre
export const PLAIN_PALETTE = [0xe6e1d6, 0xd6d9d2, 0xdcd3c1];
// S0004 13 modern kit: white plaster and dark metal roofs of the renovated barracks, white / grey render with cladding of the new flats, office frames and fins (Aupark green)
export const BK_PALETTE = [0xf3f1eb, 0xeeebe3, 0xf6f4ef], BK_ROOF = [0x48556e, 0x52607a, 0x424e66];
export const RS_PALETTE = [0xf2f2ef, 0xe8e8e5, 0xdcdddb, 0xefebe3], RS_CLAD = [0x3c4046, 0x8a5e40, 0xb0533c, 0x6b7076];
export const OF_PALETTE = [0xc9ccd0, 0xb9b5ae, 0xdedfdc, 0x9da3aa], OF_FIN = [0x7fb23a, 0xa9afb5, 0xe6e6e2, 0x3d4a5a];
export const MID_PALETTE = [0xe6e1d6, 0xdcd3c1, 0xe8dcc0, 0xd7c9a8, 0xe3d6c4, 0xd3d8cf];   // 1930s-50s blocks: plaster in pale ochre and grey
export const ROOF_COLORS = [0xb4573c, 0xa84c36, 0x9a5a44, 0x8a4a3a, 0xc0623f, 0x7d5a4c, 0xb0523a].map((c) => new THREE.Color(c));

// ground heights: every layer a real step above the one below, plus a depth bias for the far distance
export const LAYER = { ...LAYER_Y, plaza: GROUND_Y.walk };   // bike lanes and their paint sit above roads and footway
export const BIAS = { urban: 1, park: 2, square: 3.8, water: 3, road: 4, lot: 4.5, bed: 5, path: 5.2, plaza: 7, basin: 9, bike: 6, mark: 8, oldtrack: 6.6, rail: 8 };   // the plaza top always wins over the flat layers around it
const ROAD_KEYS = new Set<string>(['road', 'lot', 'mark', 'bike', 'oldtrack']);
const CURB_COLOR = new THREE.Color(0xb9b4a8), RIM_COLOR = new THREE.Color(0xa8a498);

// ── tiny geometry builder (non-indexed, world-space uv) ──
export type Vec = number[];                                      // [x, y, z] (or [x, z]) in metres
export type UvFn = (p: Vec) => [number, number];
export class Builder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = [];
  tri(a: Vec, b: Vec, c: Vec, n: Vec, uvf: UvFn, color?: THREE.Color): void {
    // flip the winding when the geometric normal points away from n
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    if (gx * n[0] + gy * n[1] + gz * n[2] < 0) [b, c] = [c, b];
    for (const p of [a, b, c]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); const t = uvf(p); this.uv.push(t[0], t[1]); if (color) this.col.push(color.r, color.g, color.b); }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
  get empty(): boolean { return this.pos.length === 0; }
}
const UP: Vec = [0, 1, 0];

export function fillPoly(b: Builder, p: number[], y: number, scale: number, n: Vec = UP, grow = 0, color?: THREE.Color): void {
  const pts: THREE.Vector2[] = []; for (let i = 0; i < p.length; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1]));
  if (pts.length < 3) return;
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const uvf: UvFn = (q) => [q[0] / scale, q[2] / scale];
  // grow: push every triangle outwards by a few cm so T-junction cracks between neighbours never show the layer below
  const gp = (a: THREE.Vector2, c: { x: number; y: number }): Vec => { if (!grow) return [a.x, y, a.y]; const dx = a.x - c.x, dz = a.y - c.y, d = Math.hypot(dx, dz) || 1; return [a.x + dx / d * grow, y, a.y + dz / d * grow]; };
  for (const [i, j, k] of tris) {
    const c = { x: (pts[i].x + pts[j].x + pts[k].x) / 3, y: (pts[i].y + pts[j].y + pts[k].y) / 3 };
    b.tri(gp(pts[i], c), gp(pts[j], c), gp(pts[k], c), n, uvf, color);
  }
}
// a polyline with a width, as one flat strip: both edges are mitred offsets of the line (js/core/geometry2d.ts), so bends have no gaps, no wedges and no
// hexagon patches, and the uv stay world-space (the pattern is one continuous surface, overlaps of streets at a junction stay invisible)
export function ribbon(b: Builder, p: number[], w: number, y: number, scale: number): void {
  const uvf: UvFn = (q) => [q[0] / scale, q[2] / scale], h = w / 2;
  if (p.length < 4) return;
  let L = offsetLine(p, h), R = offsetLine(p, -h);
  if (L.length !== R.length) { L = offsetMitre(p, h); R = offsetMitre(p, -h); }      // a fold dropped on one side only would pair vertices that do not belong together: spikes across the map (S0006 38)
  const n = Math.min(L.length, R.length) / 2;
  for (let i = 0; i + 1 < n; i++) {
    const A = [L[2 * i], y, L[2 * i + 1]], B = [R[2 * i], y, R[2 * i + 1]], C = [R[2 * i + 2], y, R[2 * i + 3]], D = [L[2 * i + 2], y, L[2 * i + 3]];
    if (Math.hypot(C[0] - B[0], C[2] - B[2]) + Math.hypot(D[0] - A[0], D[2] - A[2]) < 2e-3) continue;
    if (Math.hypot(A[0] - B[0], A[2] - B[2]) > 2.2 * w || Math.hypot(D[0] - C[0], D[2] - C[2]) > 2.2 * w) continue;       // a mitre never reaches further than 2 x the half width: a longer cross edge is a vertex of another bend (a spike, S0006 38)
    b.tri(A, B, C, UP, uvf); b.tri(A, C, D, UP, uvf);
  }
}
// a straight upright prism along an edge (width w, from y0 to y1), extended by w/2 at both ends so corners close; vertex-coloured
// `lateral` (S0028 01, tram rails): uv = the vertex's sideways offset from the middle line, so js/rail-width.ts can widen it
export function stripe(b: Builder, x0: number, z0: number, x1: number, z1: number, w: number, y0: number, y1: number, color: THREE.Color, lateral = false): void {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 1e-3) return;
  const ux = dx / l, uz = dz / l, nx = -uz * w / 2, nz = ux * w / 2, e = w / 2;
  const a = [x0 - ux * e, z0 - uz * e], c = [x1 + ux * e, z1 + uz * e];
  const k: UvFn = lateral ? (p) => { const s = (p[0] - x0) * -uz + (p[2] - z0) * ux; return [-uz * s, ux * s]; } : () => [0, 0];
  const P = (q: number[], s: number, y: number): Vec => [q[0] + nx * s, y, q[1] + nz * s];
  const quad = (A: Vec, B: Vec, C: Vec, D: Vec, n: Vec) => { b.tri(A, B, C, n, k, color); b.tri(A, C, D, n, k, color); };
  quad(P(a, 1, y1), P(a, -1, y1), P(c, -1, y1), P(c, 1, y1), UP);
  quad(P(a, 1, y0), P(c, 1, y0), P(c, 1, y1), P(a, 1, y1), [-uz, 0, ux]);
  quad(P(a, -1, y0), P(a, -1, y1), P(c, -1, y1), P(c, -1, y0), [uz, 0, -ux]);
  quad(P(a, -1, y0), P(a, 1, y0), P(a, 1, y1), P(a, -1, y1), [-ux, 0, -uz]);
  quad(P(c, -1, y0), P(c, -1, y1), P(c, 1, y1), P(c, 1, y0), [ux, 0, uz]);
}

export function material(map: THREE.Texture | null, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial { const m = new THREE.MeshStandardMaterial({ map, roughness: 1, ...o }); return m; }
export function layerMat(map: THREE.Texture | null, key: keyof typeof BIAS, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = material(map, o); m.polygonOffset = true; m.polygonOffsetFactor = -BIAS[key]; m.polygonOffsetUnits = -BIAS[key];
  if (ROAD_KEYS.has(key)) m.userData.snowRoad = true;   // S0017 04: under snow the carriageways, car parks, paint and tram tracks stay ploughed, dark and wet (js/weather-look.ts)
  return m;
}
const distSeg = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)); return Math.hypot(px - ax - t * dx, pz - az - t * dz); };
/** Concrete slabs of 2 m with joints and a little wear (the uv of the paved squares run 4 m to a tile); made on first use, always the same. */
let squareMap: THREE.Texture | null = null;
export function squareTex(): THREE.Texture {
  if (squareMap) return squareMap;
  const [c, x] = canvas2d(128, 128); x.fillStyle = '#cfccc4'; x.fillRect(0, 0, 128, 128);
  let s = 11; const r = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.02 + r() * 0.04})`; x.fillRect(r() * 128, r() * 128, 2 + r() * 6, 2 + r() * 6); }
  x.strokeStyle = 'rgba(70,65,58,.4)'; x.lineWidth = 1.5; x.strokeRect(0, 0, 128, 128); x.beginPath(); x.moveTo(64, 0); x.lineTo(64, 128); x.moveTo(0, 64); x.lineTo(128, 64); x.stroke();
  return (squareMap = toTex(c, true));
}
/** Small grey setts (about 25 x 19 cm in the picture, a touch larger than real ones) in staggered rows, no two stones alike; the uv of the paved squares run 4 m to a tile; made on first use, always the same. */
let settsMap: THREE.Texture | null = null;
export function settsTex(): THREE.Texture {
  if (settsMap) return settsMap;
  const N = 512, [c, x] = canvas2d(N, N); x.fillStyle = '#5d5b57'; x.fillRect(0, 0, N, N);      // the joints
  let s = 29; const r = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rowH = 24;                                                                           // 4 m / 21 rows = 19 cm to a row; a touch larger than real setts, so they read from the game camera
  for (let row = 0, y = 0; y < N; row++, y += rowH) {
    let xx = -r() * 14;
    while (xx < N) {
      const w = 20 + r() * 10, g = 118 + Math.floor(r() * 62), warm = Math.floor(r() * 8);
      x.fillStyle = `rgb(${g + warm},${g + warm * 0.6},${g})`;
      x.fillRect(xx + 0.8, y + 0.8, w - 1.6, rowH - 1.6);
      if (r() < 0.25) { x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(xx + 1, y + 1, w - 2, 2.5); }
      xx += w;
    }
  }
  return (settsMap = toTex(c, true));
}
export const tile = (t: THREE.Texture, rep = 1): THREE.Texture => { const c = t.clone(); c.repeat.set(rep, rep); c.needsUpdate = true; return c; };
export function mesh(b: Builder, mat: THREE.Material, group: THREE.Object3D, shadow = false): THREE.Mesh | null {
  if (b.empty) return null;
  const m = new THREE.Mesh(b.geometry(), mat); m.receiveShadow = true; m.castShadow = shadow; group.add(m); return m;
}

// ── kit props: one InstancedMesh per sub-mesh of the glTF, so a piece is a draw call or two however often it is placed ──
export function instanceKit(src: THREE.Object3D | null | undefined, list: number[][], targetHeight: number, group: THREE.Object3D, { shadow = true, lengthFit = 0, small = false } = {}): THREE.InstancedMesh[] {
  const made: THREE.InstancedMesh[] = [];
  if (!src || !list.length) return made;
  const root = src.clone(true); root.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  const k = lengthFit ? lengthFit / Math.max(size.x, size.z, 1e-3) : targetHeight / Math.max(size.y, 1e-3);
  const base = new THREE.Matrix4(), place = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  root.traverse((o) => {
    const sm = o as THREE.Mesh;
    if (!sm.isMesh) return;
    const im = new THREE.InstancedMesh(sm.geometry, sm.material, list.length);
    base.copy(sm.matrixWorld);
    list.forEach(([x, y, z, r], i) => {
      place.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, r), new THREE.Vector3(k, k, k));
      im.setMatrixAt(i, place.clone().multiply(base));
    });
    im.castShadow = shadow; im.receiveShadow = true; if (small) im.userData.smallShadow = true; group.add(im); made.push(im);
  });
  return made;
}

const calmMats = new Map<string, THREE.MeshStandardMaterial>();
// shared by the near and middle ring: one material per kind / colour / lit-window variant
export function calmMat(hex: number, kind: string, v = 0, vc = false): THREE.MeshStandardMaterial {
  const k = `${hex}-${kind}-${v}-${vc ? 1 : 0}`;
  if (!calmMats.has(k)) {
    const fa = calmFacade(hex, kind, v);
    // plaster relief from a CC0 normal map; vc: the mesh carries a small per-building tint in its vertex colours
    const m = new THREE.MeshStandardMaterial({ map: fa.map, emissiveMap: fa.emis, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.9, vertexColors: vc, ...surface('plaster', [3, 2], 0.7) });
    glowMats.push(m); calmMats.set(k, m);
  }
  return calmMats.get(k) as THREE.MeshStandardMaterial;
}
function hullArea(p: number[]): number {
  const pts: [number, number][] = []; for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const hull: [number, number][] = [];
  for (const q of pts) { while (hull.length >= 2 && cr(hull[hull.length - 2], hull[hull.length - 1], q) <= 0) hull.pop(); hull.push(q); }
  const lo = hull.length + 1;
  for (let i = pts.length - 2; i >= 0; i--) { const q = pts[i]; while (hull.length >= lo && cr(hull[hull.length - 2], hull[hull.length - 1], q) <= 0) hull.pop(); hull.push(q); }
  hull.pop();
  let a = 0; for (let i = 0; i < hull.length; i++) { const j = (i + 1) % hull.length; a += hull[i][0] * hull[j][1] - hull[j][0] * hull[i][1]; }
  return Math.abs(a) / 2;
}
const convexish = (p: number[], area: number): boolean => area > 12 && area / Math.max(1, hullArea(p)) > 0.86;
// Roof axis of a footprint that is (nearly) a rectangle: the direction of its longest edge, or null when the shape is not one (an L, a trapezoid, a
// curve): the ridge of a hip roof over such a footprint runs skewed, so those get a flat roof (S0004 15). Every vertex must lie within
// max(0.7 m, 9 % of the half width) of the edge of the bounding rectangle in that frame, and the footprint must fill 85 % of the rectangle.
export function rectAxis(p: number[]): [number, number] | null {
  const n = p.length / 2; if (n < 3) return null;
  let best = 0, ax: [number, number] = [1, 0];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = p[2 * j] - p[2 * i], dz = p[2 * j + 1] - p[2 * i + 1], l = Math.hypot(dx, dz); if (l > best) { best = l; ax = [dx / l, dz / l]; } }
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let i = 0; i < n; i++) { const u = p[2 * i] * ax[0] + p[2 * i + 1] * ax[1], v = -p[2 * i] * ax[1] + p[2 * i + 1] * ax[0]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const tol = Math.max(0.7, 0.09 * Math.min(u1 - u0, v1 - v0) / 2);
  for (let i = 0; i < n; i++) {
    const u = p[2 * i] * ax[0] + p[2 * i + 1] * ax[1], v = -p[2 * i] * ax[1] + p[2 * i + 1] * ax[0];
    if (Math.min(u - u0, u1 - u, v - v0, v1 - v) > tol) return null;
  }
  return Math.abs(polyArea(p)) / Math.max(1, (u1 - u0) * (v1 - v0)) > 0.85 ? ax : null;
}
// hip roof over a roughly convex footprint: the ridge runs along the long axis, eave ring at height h
export function pitchedRoof(b: Builder, p: number[], h: number, color: THREE.Color, rhFixed = 0, eave = 0, inner?: boolean[], rhMax = 5.5): RoofInfo {   // inner[i]: edge i runs against the next wing of an L / U roof (S0006 41): no eave and no fascia there
  const n = p.length / 2; let cx = 0, cz = 0, sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < n; i++) { cx += p[2 * i]; cz += p[2 * i + 1]; } cx /= n; cz /= n;
  for (let i = 0; i < n; i++) { const dx = p[2 * i] - cx, dz = p[2 * i + 1] - cz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
  const ra = rectAxis(p), th = ra ? Math.atan2(ra[1], ra[0]) : 0.5 * Math.atan2(2 * sxz, sxx - szz), c = Math.cos(th), s = Math.sin(th);
  let hu = 0, hv = 0;
  for (let i = 0; i < n; i++) { const dx = p[2 * i] - cx, dz = p[2 * i + 1] - cz; hu = Math.max(hu, Math.abs(dx * c + dz * s)); hv = Math.max(hv, Math.abs(-dx * s + dz * c)); }
  let ax: [number, number] = [c, s]; if (hv > hu) { ax = [-s, c]; [hu, hv] = [hv, hu]; }
  const rh = rhFixed || Math.min(rhMax, Math.max(1.6, hv * 0.7)), rl = Math.max(0, hu - hv);
  const E: Vec[] = [], T: Vec[] = [], sg = polyArea(p) >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const dx = p[2 * i] - cx, dz = p[2 * i + 1] - cz, u = Math.max(-rl, Math.min(rl, dx * ax[0] + dz * ax[1]));
    let ox = 0, oz = 0, oy = h;
    if (eave) {                                   // eaves: the eave ring is pushed out along the mitred edge normals and dips a little
      const q = (i + n - 1) % n, j = (i + 1) % n; let m = 0;
      for (const [a, c] of [[q, i], [i, j]]) { if (inner?.[a]) continue; const ex = p[2 * c] - p[2 * a], ez = p[2 * c + 1] - p[2 * a + 1], l = Math.hypot(ex, ez) || 1; ox += ez / l * sg; oz += -ex / l * sg; m++; }
      if (m) { const ml = Math.hypot(ox, oz) || 1, k = m === 1 ? eave : eave / Math.max(0.55, ml / 2); ox = ox / ml * k; oz = oz / ml * k; oy = h - eave * 0.3; }
    }
    E.push([p[2 * i] + ox, oy, p[2 * i + 1] + oz]); T.push([cx + ax[0] * u, h + rh, cz + ax[1] * u]);
  }
  const uvf: UvFn = (q) => [q[0] / 4, q[2] / 4];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = E[j][0] - E[i][0], ez = E[j][2] - E[i][2];
    for (const [A, B, C] of [[E[i], E[j], T[j]], [E[i], T[j], T[i]]]) {
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz); if (l < 1e-6) continue;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      b.tri(A, B, C, [nx / l, ny / l, nz / l], slopeUv(E[i], ex, ez, [nx / l, ny / l, nz / l]) ?? uvf, color);
    }
    if (eave && !inner?.[i]) {                    // fascia board under the eave edge, a shade darker
      const d = color.clone().multiplyScalar(0.72), ex = E[j][0] - E[i][0], ez = E[j][2] - E[i][2], l = Math.hypot(ex, ez) || 1, nn = [ez / l * sg, 0, -ex / l * sg];
      const lo = (q: Vec): Vec => [q[0], q[1] - 0.28, q[2]];
      b.tri(E[i], E[j], lo(E[j]), nn, uvf, d); b.tri(E[i], lo(E[j]), lo(E[i]), nn, uvf, d);
    }
  }
  return { cx, cz, ax, hu, hv, rh, rl, h };
}


// Standing-seam sheet metal (S0004 18): dark coated steel, a seam every 0.5 m running up the slope (u = 4 m per repeat, 8 seams), a little sheen
let metalTex: THREE.CanvasTexture | null = null;
function metalRoofMaterial(): THREE.MeshStandardMaterial {
  if (!metalTex) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 8; const g = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) {
      g.fillStyle = '#ffffff'; g.fillRect(i * 32, 0, 32, 8);
      g.fillStyle = '#9a9a9a'; g.fillRect(i * 32, 0, 2, 8);        // groove
      g.fillStyle = '#e4e4e4'; g.fillRect(i * 32 + 2, 0, 3, 8);    // raised seam, lit edge
      g.fillStyle = '#d6d6d6'; g.fillRect(i * 32 + 5 + (i % 3), 0, 7, 8);
    }
    metalTex = new THREE.CanvasTexture(c); metalTex.wrapS = metalTex.wrapT = THREE.RepeatWrapping; metalTex.colorSpace = THREE.SRGBColorSpace; metalTex.anisotropy = aniso();
  }
  return material(metalTex, { vertexColors: true, roughness: 0.5, metalness: 0.45 });
}

// Tile UVs of a roof face (S0004 16): u along the eave (horizontal, direction ex, ez), v up the slope, 4 m per repeat; so the tile courses run level on every face.
function slopeUv(o: Vec, ex: number, ez: number, n: Vec): UvFn | null {
  const el = Math.hypot(ex, ez); if (el < 1e-4) return null;
  const e = [ex / el, 0, ez / el];
  let w = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]];      // n x e lies in the face, across the eave
  if (w[1] < 0) w = [-w[0], -w[1], -w[2]];
  return (q) => { const dx = q[0] - o[0], dy = q[1] - o[1], dz = q[2] - o[2]; return [(dx * e[0] + dz * e[2]) / 4, (dx * w[0] + dy * w[1] + dz * w[2]) / 4]; };
}

// Gable roof over a four-cornered footprint (S0004 02): the ridge runs along the long side, eaves 0.45 m, barge 0.2 m, the gable ends are plain plaster (`fill`).
// Returns the roof for dormers, or null when the footprint is not a rectangle.
function gableRoof(tiles: Builder, fill: Builder, p: number[], h: number, color: THREE.Color, plaster: THREE.Color): RoofInfo | null {
  if (p.length !== 8 || !rectAxis(p)) return null;
  const l01 = Math.hypot(p[2] - p[0], p[3] - p[1]), l12 = Math.hypot(p[4] - p[2], p[5] - p[3]);
  if (Math.max(l01, l12) < 1.25 * Math.min(l01, l12) || Math.min(l01, l12) < 5) return null;
  const long = l01 >= l12 ? 0 : 1, a0 = p[2 * long + 2] - p[2 * long], a1 = p[2 * long + 3] - p[2 * long + 1], al = Math.hypot(a0, a1);
  const ax: [number, number] = [a0 / al, a1 / al], bx: [number, number] = [-ax[1], ax[0]];
  let cx = 0, cz = 0; for (let i = 0; i < 4; i++) { cx += p[2 * i] / 4; cz += p[2 * i + 1] / 4; }
  let hu = 0, hv = 0; for (let i = 0; i < 4; i++) { const dx = p[2 * i] - cx, dz = p[2 * i + 1] - cz; hu = Math.max(hu, Math.abs(dx * ax[0] + dz * ax[1])); hv = Math.max(hv, Math.abs(dx * bx[0] + dz * bx[1])); }
  const rh = Math.min(4.4, Math.max(2.2, hv * 0.62)), ev = hv + 0.45, eu = hu + 0.2, uvf: UvFn = (q) => [q[0] / 4, q[2] / 4];
  const P = (u: number, v: number, y: number): Vec => [cx + ax[0] * u + bx[0] * v, y, cz + ax[1] * u + bx[1] * v];
  for (const s of [-1, 1]) {
    const nrm = [bx[0] * s * rh, ev, bx[1] * s * rh], nl = Math.hypot(nrm[0], nrm[1], nrm[2]), n: Vec = [nrm[0] / nl, nrm[1] / nl, nrm[2] / nl];
    const e0 = P(-eu, s * ev, h - 0.15), e1 = P(eu, s * ev, h - 0.15), r0 = P(-eu, 0, h + rh + 0.2 * rh / ev), r1 = P(eu, 0, h + rh + 0.2 * rh / ev);
    const su = slopeUv(e0, e1[0] - e0[0], e1[2] - e0[2], n) ?? uvf;
    tiles.tri(e0, e1, r1, n, su, color); tiles.tri(e0, r1, r0, n, su, color);
  }
  for (const s of [-1, 1]) {                                  // gable triangles in the wall plane
    const A = P(s * hu, -hv, h), B = P(s * hu, hv, h), C = P(s * hu, 0, h + rh);
    fill.tri(A, B, C, [ax[0] * s, 0, ax[1] * s], (q) => [q[0] + q[2], q[1]], plaster);
  }
  return { cx, cz, ax, hu: hu + 0.4, hv, rh, rl: hu - 0.2, h };
}


// Unmapped ground between the OSM areas (S0005 14): packed earth and gravel with worn patches, a few weeds and stones, 12 m per repeat. Never a flat grey plane.
export const groundTex = (() => {
  const [c, x] = canvas2d(256, 256); x.fillStyle = '#8c8372'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) { x.fillStyle = hash(i, 11) > 0.5 ? 'rgba(120,108,88,.22)' : 'rgba(170,160,140,.20)'; x.beginPath(); x.ellipse(hash(i, 12) * 256, hash(i, 13) * 256, 18 + hash(i, 14) * 34, 12 + hash(i, 15) * 24, hash(i, 16) * 3, 0, 6.3); x.fill(); }
  for (let i = 0; i < 1400; i++) { const g = hash(i, 21); x.fillStyle = g > 0.7 ? 'rgba(210,200,180,.35)' : g > 0.35 ? 'rgba(70,60,48,.22)' : 'rgba(110,125,70,.30)'; x.fillRect(hash(i, 22) * 256, hash(i, 23) * 256, 1 + hash(i, 24) * 2, 1 + hash(i, 25) * 2); }
  return toTex(c, true);
})();

// A garage, shed or kiosk (S0005 14): one storey, flat bitumen roof with a low lip, no windows, no chimney. Garages get metal up-and-over doors in mixed faded
// colours on the long side that faces open ground; a kiosk (under 15 m2) gets a serving window and an awning. The roof stays inside the footprint, so it never clips a neighbour.
const GARAGE_WALL = [0xb9b4a6, 0xaaa597, 0xc4bca8, 0xa9937c, 0xb3aea2, 0x9d9a92].map((c) => new THREE.Color(c));
const GARAGE_DOOR = [0x7d93a0, 0x9a5f4e, 0x6f8c68, 0xb7a26c, 0x9ea3a6, 0x5f7189, 0xa8553f, 0x8f7aa0].map((c) => new THREE.Color(c));
const KIOSK_COL = [0xd9c9a3, 0x8fb0c4, 0xc8665a, 0xe0d9c6].map((c) => new THREE.Color(c));
const DARK_LIP = new THREE.Color(0x3a3836), DOOR_RIB = new THREE.Color(0x55524e), GLASS = new THREE.Color(0x26323a);
interface GarageSinks { walls: Builder; relief: Builder; roof: Builder }
function addGarage(s: GarageSinks, p: number[], sign: number, area: number, hv: number, rings: number[][], self: number[]): number {
  const n = p.length / 2, kiosk = area < 15, h = kiosk ? 2.9 : 2.5 + 0.25 * hv;
  const wallC = (kiosk ? KIOSK_COL[Math.floor(hv * 311) % KIOSK_COL.length] : GARAGE_WALL[Math.floor(hv * 977) % GARAGE_WALL.length]).clone().multiplyScalar(0.94 + 0.1 * hash(hv, 4));
  const E: { i: number; l: number; t: number[]; nn: number[] }[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = p[2 * i], z0 = p[2 * i + 1], dx = p[2 * j] - x0, dz = p[2 * j + 1] - z0, l = Math.hypot(dx, dz); if (l < 0.05) continue;
    const nn = [dz / l * sign, 0, -dx / l * sign], A = [x0, 0, z0], B = [p[2 * j], 0, p[2 * j + 1]], C = [p[2 * j], h, p[2 * j + 1]], D = [x0, h, z0];
    s.walls.tri(A, B, C, nn, NO_UV, wallC); s.walls.tri(A, C, D, nn, NO_UV, wallC);
    stripe(s.relief, x0, z0, p[2 * j], p[2 * j + 1], 0.16, h - 0.02, h + 0.16, DARK_LIP);
    E.push({ i, l, t: [dx / l, dz / l], nn });
  }
  fillPoly(s.roof, p, h + 0.01, 8);
  // front: the longest edge whose outer side (2 m out) is not inside another footprint
  const free = (e: typeof E[number]) => { const j = (e.i + 1) % n, mx = (p[2 * e.i] + p[2 * j]) / 2 + e.nn[0] * 2, mz = (p[2 * e.i + 1] + p[2 * j + 1]) / 2 + e.nn[2] * 2; return !rings.some((r) => r !== self && insideRing(r, mx, mz)); };
  const front = E.filter((e) => e.l >= 2.2 && free(e)).sort((a, b) => b.l - a.l)[0];
  if (front) {
    const x0 = p[2 * front.i], z0 = p[2 * front.i + 1];
    if (kiosk) {
      const hw = Math.min(front.l * 0.6, 1.8) / 2, c = front.l / 2;
      wallBox(s.relief, x0, z0, front.t, front.nn, c - hw, c + hw, 1.05, 2.0, 0.05, GLASS);
      wallBox(s.relief, x0, z0, front.t, front.nn, c - hw - 0.15, c + hw + 0.15, 2.05, 2.2, 0.9, GARAGE_DOOR[Math.floor(hv * 733) % GARAGE_DOOR.length]);
      wallBox(s.relief, x0, z0, front.t, front.nn, c - hw, c + hw, 0.95, 1.05, 0.3, DOOR_RIB);
    } else {
      const cnt = Math.max(1, Math.floor(front.l / 3.0)), slot = front.l / cnt, dw = Math.min(2.7, slot - 0.45);
      for (let k = 0; k < cnt; k++) {
        const c = (k + 0.5) * slot, col = GARAGE_DOOR[Math.floor(hash(hv * 91 + k, k * 7 + 2) * 977) % GARAGE_DOOR.length].clone().multiplyScalar(0.85 + 0.15 * hash(k, hv));
        wallBox(s.relief, x0, z0, front.t, front.nn, c - dw / 2, c + dw / 2, 0, 2.12, 0.07, col);
        for (let r = 1; r <= 4; r++) wallBox(s.relief, x0, z0, front.t, front.nn, c - dw / 2, c + dw / 2, r * 0.42 - 0.02, r * 0.42 + 0.02, 0.1, DOOR_RIB);   // panel joints
        wallBox(s.relief, x0, z0, front.t, front.nn, c - 0.25, c + 0.25, 0.95, 1.0, 0.11, DOOR_RIB);     // handle
      }
    }
  }
  return h;
}


function addBays(b: Builder, p: number[], skip: (x: number, z: number) => boolean = () => false): void {
  if (Math.abs(polyArea(p)) < 40) return;
  const n = p.length / 2; let bi = 0, bl = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(p[2 * j] - p[2 * i], p[2 * j + 1] - p[2 * i + 1]); if (l > bl) { bl = l; bi = i; } }
  const j0 = (bi + 1) % n, ax = (p[2 * j0] - p[2 * bi]) / bl, az = (p[2 * j0 + 1] - p[2 * bi + 1]) / bl, bx = -az, bz = ax;
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let i = 0; i < n; i++) { const u = p[2 * i] * ax + p[2 * i + 1] * az, v = p[2 * i] * bx + p[2 * i + 1] * bz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const W = v1 - v0; if (W < 4.5 || u1 - u0 < 6) return;
  const P = (u: number, v: number): [number, number] => [ax * u + bx * v, az * u + bz * v], inP = (u: number, v: number) => { const [x, z] = P(u, v); return insideRing(p, x, z); };
  const rows: [number, number][] = W >= 11 ? [[v0, v0 + 5], [v1, v1 - 5]] : [[v0, v1]];
  for (const [va, vb] of rows) {
    const m = (v: number) => v + (vb > va ? 0.3 : -0.3);
    for (let u = u0 + 1.3; u < u1 - 0.8; u += 2.6) {
      if (!inP(u, m(va)) || !inP(u, vb - (vb > va ? 0.3 : -0.3)) || !inP(u, (va + vb) / 2)) continue;
      const [x0, z0] = P(u, va), [x1, z1] = P(u, vb);
      if (skip(x0, z0) || skip(x1, z1) || skip((x0 + x1) / 2, (z0 + z1) / 2)) continue;       // S0006 03: not inside the hoarding, not on a street
      ribbon(b, [x0, z0, x1, z1], 0.11, LAYER.mark, 3);
    }
    if (rows.length === 2) { const [x0, z0] = P(u0 + 1.3, vb), [x1, z1] = P(u1 - 0.8, vb); if (!skip(x0, z0) && !skip(x1, z1) && !skip((x0 + x1) / 2, (z0 + z1) / 2) && inP(u0 + 1.3, vb + (vb > va ? -0.3 : 0.3)) && inP(u1 - 0.8, vb + (vb > va ? -0.3 : 0.3))) ribbon(b, [x0, z0, x1, z1], 0.11, LAYER.mark, 3); }
  }
}

// A box that sticks out of a wall: `u0..u1` along the wall from its start (unit vector t), `y0..y1` up, `out` metres along the outward normal n.
// Five faces (the one against the wall is hidden), vertex-coloured; merged by the caller into one relief mesh.
const NO_UV: UvFn = () => [0, 0];
function wallBox(b: Builder, x0: number, z0: number, t: Vec, n: Vec, u0: number, u1: number, y0: number, y1: number, out: number, color: THREE.Color): void {
  const P = (u: number, y: number, o: number): Vec => [x0 + t[0] * u + n[0] * o, y, z0 + t[1] * u + n[2] * o];
  const quad = (A: Vec, B: Vec, C: Vec, D: Vec, nn: Vec) => { b.tri(A, B, C, nn, NO_UV, color); b.tri(A, C, D, nn, NO_UV, color); };
  quad(P(u0, y0, out), P(u1, y0, out), P(u1, y1, out), P(u0, y1, out), n);
  quad(P(u0, y1, 0), P(u0, y1, out), P(u1, y1, out), P(u1, y1, 0), UP);
  quad(P(u0, y0, 0), P(u1, y0, 0), P(u1, y0, out), P(u0, y0, out), [0, -1, 0]);
  quad(P(u0, y0, 0), P(u0, y0, out), P(u0, y1, out), P(u0, y1, 0), [-t[0], 0, -t[1]]);
  quad(P(u1, y0, 0), P(u1, y1, 0), P(u1, y1, out), P(u1, y0, out), [t[0], 0, t[1]]);
}
// Window frame layout of the two calm facade kinds (matches calmFacade in textures.js): sill and lintel boxes and side jambs.
// Fractions of one storey tile; two windows at 1/4 and 3/4 of the tile width.
const WIN = {
  old:   { w: 1.4, sillY: 0.62, sillH: 0.13, sillOut: 0.2, lintelY: 2.62, lintelH: 0.16, lintelOut: 0.16, jamb: 0.1, jambY0: 0.75, jambY1: 2.6, jambOut: 0.07 },
  plain: { w: 2.05, sillY: 0.8, sillH: 0.11, sillOut: 0.15, lintelY: 2.49, lintelH: 0.12, lintelOut: 0.1, jamb: 0.09, jambY0: 0.9, jambY1: 2.48, jambOut: 0.05 },
};

// `towers`: circles round the sites of the finished towers of the other plots inside this extract (towerCircles in js/core/placement.ts).
// Every placement rule (what may stand where) lives in js/core/placement.ts; this file only draws the plan. The plan is on `group.userData.plan`
// so the browser audit can compare it with the objects of the scene.
export function buildNearRing(osm0: OsmExtract, kit: LevelAssets = {}, hide: Set<string> | null = null, towers: Circle[] = [], landmarks: number[][] = [], modelParks: number[][] = [], extras: { paved?: number[][]; woods?: number[][]; trims?: number[]; lots?: number[][]; roofs?: RoofOverride[]; square?: SquareSpec | null; view?: { yaw?: number; scale?: number } } = {}): THREE.Group {
  const plan = planNearRing(osm0, { towers, landmarks, modelParks, paved: extras.paved, trims: extras.trims, woods: extras.woods, lots: extras.lots, square: extras.square }), osm = plan.osm;
  const group = new THREE.Group(); group.name = 'near-ring'; group.userData.plan = plan;

  // ── ground ──
  const urban = new Builder(), water = new Builder(), road = new Builder(), path = new Builder();
  const H = osm.half;
  fillPoly(urban, [-H, -H, H, -H, H, H, -H, H], LAYER.urban, 12);
  const curbs = new Builder(), basinWater = new Builder();
  const inPlaza = (x: number, z: number) => Math.abs(x) < PLAZA_HALF + 0.6 && Math.abs(z) < PLAZA_HALF + 0.6;
  const carLines = osm.roads.filter((r) => r.k === 'main' || r.k === 'street').map((r) => ({ l: roadLine(r.p, r.w), h: r.w / 2 - 0.4 })), onRoad = (x: number, z: number): boolean => carLines.some((c) => pointLine(x, z, c.l) < c.h);       // S0006 38: a park edge that runs along the middle of a street gets no kerb and no fence
  const edgeOnRoad = (x0: number, z0: number, x1: number, z1: number): boolean => [0.1, 0.3, 0.5, 0.7, 0.9].some((t) => onRoad(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t));
  // water: river and big lakes stay a flat surface; small water (fountains, pools) is a basin: stone rim, water a little below its top
  for (const g of osm.water) {
    if (Math.abs(polyArea(g.p)) >= BASIN_MAX) { fillPoly(water, g.p, LAYER.water, 8, UP, 0.05); continue; }
    fillPoly(basinWater, g.p, 0.32, 8, UP, 0.05);
    for (let i = 0, n = g.p.length / 2; i < n; i++) { const j = (i + 1) % n; stripe(curbs, g.p[2 * i], g.p[2 * i + 1], g.p[2 * j], g.p[2 * j + 1], 0.9, 0, 0.55, RIM_COLOR); }
  }
  // parks get a low kerb, except where the edge lies inside another park (overlapping OSM polygons) or under the plaza
  const pbox = osm.parks.map((g) => { let a: number[] = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < g.p.length; i += 2) { a = [Math.min(a[0], g.p[i]), Math.min(a[1], g.p[i + 1]), Math.max(a[2], g.p[i]), Math.max(a[3], g.p[i + 1])]; } return a; });
  const FENCE = new THREE.Color(0x4f5d52);     // dog park (leisure=dog_park): fenced field, 1.2 m wire fence on thin posts
  for (const g of osm.parks) if (g.k === 'dogpark') for (let i = 0, n = g.p.length / 2; i < n; i++) { const j = (i + 1) % n; if (edgeOnRoad(g.p[2 * i], g.p[2 * i + 1], g.p[2 * j], g.p[2 * j + 1])) continue; stripe(curbs, g.p[2 * i], g.p[2 * i + 1], g.p[2 * j], g.p[2 * j + 1], 0.06, 0, 1.2, FENCE); }
  osm.parks.forEach((g, gi) => {
    if (Math.abs(polyArea(g.p)) < 30) return;
    for (let i = 0, n = g.p.length / 2; i < n; i++) {
      const j = (i + 1) % n, x0 = g.p[2 * i], z0 = g.p[2 * i + 1], x1 = g.p[2 * j], z1 = g.p[2 * j + 1], mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      if (inPlaza(mx, mz) || edgeOnRoad(x0, z0, x1, z1)) continue;
      let covered = false;
      for (let k = 0; k < osm.parks.length && !covered; k++) { const bx = pbox[k]; if (k !== gi && mx > bx[0] && mx < bx[2] && mz > bx[1] && mz < bx[3] && Math.abs(polyArea(osm.parks[k].p)) >= 30 && insideRing(osm.parks[k].p, mx, mz)) covered = true; }
      if (!covered) stripe(curbs, x0, z0, x1, z1, 0.3, 0, 0.14, CURB_COLOR);
    }
  });
  const outline = fitSiteOutline(plan), gate = outline.gate;
  for (const r of osm.roads) {
    if (r.k !== 'walk' && r.k !== 'path') ribbon(road, roadLine(r.p, r.w), r.w, LAYER.road, 9);
    // S0008 06: a service way the site cut, whose end lies before the gate, runs on to the hoarding (it ended in the grass short of the pad); the traffic does not drive it
    if (r.k === 'lane') for (const e of [0, r.p.length - 2]) {
      const x = r.p[e], z = r.p[e + 1], gx = gate.at[0] + gate.nx * 0.3, gz = gate.at[1] + gate.nz * 0.3, along = (x - gx) * gate.nx + (z - gz) * gate.nz, across = Math.abs((x - gx) * gate.nz - (z - gz) * gate.nx);
      if (along > 0.2 && along < GATE_REACH && across < SITE_GATE_W / 2 - r.w / 2 + 0.6) ribbon(road, [x, z, x - gate.nx * along, z - gate.nz * along], r.w, LAYER.road, 9);
    }
  }
  for (const j of laneJoins(osm.roads, (x, z) => inSite(outline, x, z, 4) || Math.max(Math.abs(x), Math.abs(z)) > osm.half - 2)) ribbon(road, j.p, j.w, LAYER.road, 9);     // S0008 06: a service way that ends just short of the road it leads to
  for (const f of plan.fills) fillPoly(road, f, LAYER.road, 9);   // S0006 38: rounded junction corners and width tapers, on the carriageway layer
  // S0006 44: a footway that lies wholly inside a paved square (1.5 m in from its edge) is not drawn on it: the square is open (people still walk it)
  const inSquare = (p: number[]): boolean => (plan.site.paved ?? []).some((g) => { for (let i = 0; i < p.length; i += 2) { if (!insideRing(g.r, p[i], p[i + 1])) return false; for (let k = 0; k < g.r.length; k += 2) { const j = (k + 2) % g.r.length; if (distSeg(p[i], p[i + 1], g.r[k], g.r[k + 1], g.r[j], g.r[j + 1]) < 1.5) return false; } } return true; });
  for (const q of plan.paths) { if (inSquare(q.p)) continue; ribbon(path, q.p, q.w, LAYER.path, 3); }       // S0006 38: footways and sidewalks, cut off the asphalt   // S0004 18: the sidewalk of each main road and street, beyond kerb and bike lane
  // S0006 44: the paved squares of Kulturpark (concrete slabs, 2 m), under every road, path and car park that crosses them
  if (plan.site.paved?.length) {
    const sq = new Builder(), setts = new Builder(), sqRing = plan.square?.ring;
    for (const g of plan.site.paved) fillPoly(sqRing && g.r.length === sqRing.length && g.r.every((v, i) => v === sqRing[i]) ? setts : sq, g.r, LAYER.square, 4);
    mesh(sq, layerMat(squareTex(), 'square', { color: 0xffffff, ...surface('plaster', 4, 0.35) }), group);
    mesh(setts, layerMat(settsTex(), 'square', { color: 0xffffff, roughness: 0.95 }), group);      // S0008 05: the square of Aupark is paved with small grey setts
    if (plan.square) { const sb = buildSquareBenches(plan.square); if (sb) group.add(sb); }
  }
  // car parks: asphalt a few cm above the streets, so a lot that overlaps a street or a park never shares its plane
  const lot = new Builder();
  // S0008 06: an underground car park is not a surface: OSM draws its outline under a square or a lawn (Kulturpark, Aupark), its asphalt lay over the service road there
  const drawnLots = (osm.parking || []).filter((g) => g.pk !== 'underground' && Math.abs(polyArea(g.p)) > 40);
  for (const g of drawnLots) fillPoly(lot, g.p, LAYER.lot, 9, UP, 0.04);
  const bays = new Builder();      // S0005 14: white bay lines on every car park: rows of 2.6 m bays along the long side, 5 m deep from each long edge (one row across a narrow strip)
  // a bay line is left out where the hoarding of the construction site stands (the site took the lot over) and where a street, a sidewalk or a bike lane is drawn over the lot (S0006 03)
  const paved = [...plan.site.carriage, ...plan.site.foot, ...plan.site.bikes, ...plan.walks.map((w, i) => ({ p: w.p, w: w.w, box: ringBox(w.p), id: i }))];
  const skipBay = (x: number, z: number): boolean => {
    if (inSite(outline, x, z, 1)) return true;
    for (const s of paved) if (x > s.box[0] - s.w && x < s.box[2] + s.w && z > s.box[1] - s.w && z < s.box[3] + s.w && pointLine(x, z, s.p) < s.w / 2 + 0.3) return true;
    return false;
  };
  const planBays = (plan.roads as { bays?: { x: number; z: number; rot: number; w: number; l: number }[] } | null | undefined)?.bays;
  if (planBays) for (const b of planBays) {        // S0007 05: the lines of the road plan's bays (the parked cars stand in them)
    const stall = boxRing(b.x, b.z, b.w / 2, b.l / 2, b.rot);
    if (!drawnLots.some((g) => stall.every((_, i) => i % 2 || pointInRing(g.p, stall[i], stall[i + 1])))) fillPoly(lot, stall, LAYER.lot, 9, UP, 0.04);      // a stall that no drawn car park holds whole gets its own asphalt (S0007 06: a kerb bay poking out of a thin strip)
    const hx = Math.sin(b.rot), hz = Math.cos(b.rot), rx = hz, rz = -hx, along = b.w < b.l;       // stalls: lines along the car at both sides; parallel bays: lines across at both ends
    for (const k of [-1, 1]) {
      const [cx, cz] = along ? [b.x + rx * k * b.w / 2, b.z + rz * k * b.w / 2] : [b.x + hx * k * b.l / 2, b.z + hz * k * b.l / 2], [dx, dz, h] = along ? [hx, hz, b.l / 2] : [rx, rz, b.w / 2];
      const x0 = cx - dx * h, z0 = cz - dz * h, x1 = cx + dx * h, z1 = cz + dz * h;
      if (!skipBay(cx, cz)) ribbon(bays, [x0, z0, x1, z1], 0.11, LAYER.mark, 3);
    }
  } else for (const g of osm.parking || []) addBays(bays, g.p, skipBay);
  mesh(bays, layerMat(null, 'mark', { color: 0xe6e3d8, roughness: 0.8 }), group);
  const cobble = tile(sidewalkTex); cobble.wrapS = cobble.wrapT = THREE.RepeatWrapping;
  group.userData.paved = pavedField(plan);      // S0006 21: squares and pedestrian zones are cobble edge to edge, never earth; earth is for the yards and wasteland far from any footway
  // Match paved squares' cobblestone relief & roughness to path/plaza ribbons (2 m per repeat in world space: 6 / 12 == 1.5 / 3) so footways blend seamlessly across squares
  const urbanMat = earthMaterial(layerMat(tile(groundTex), 'urban', { color: 0xffffff, roughness: 1, ...surface('cobble', 6, 1.1) }), { mask: group.userData.paved as Uint8Array, size: PAVED.size, half: osm.half, cobble, tint: new THREE.Color(0x9b968c) });
  const prevUrbanCompile = urbanMat.onBeforeCompile;
  urbanMat.onBeforeCompile = (sh, r) => {
    prevUrbanCompile.call(urbanMat, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(1.0, roughnessFactor, texture2D(uPaved, vEw / (2.0 * uPavedHalf) + 0.5).r);`)
      .replace('#include <normal_fragment_maps>', `vec3 _un0 = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(_un0, normal, texture2D(uPaved, vEw / (2.0 * uPavedHalf) + 0.5).r));`);
  };
  urbanMat.customProgramCacheKey = () => 'urban-paved-cobble';
  mesh(urban, urbanMat, group);
  // S0006 04: the lawn (grass texture, relief, mowed strips) and what grows on it, from the seeded ground plan (js/core/ground-plan.ts)
  const ground = planGround(plan, GROUND[settings.quality]);
  group.userData.ground = ground;
  const lawn = new THREE.Mesh(lawnGeometry(ground, LAYER.park, GROUND[settings.quality].edge, 0.05, plan.site.paved?.length ? (x, z) => plan.site.paved!.some((g) => insideRing(g.r, x, z)) : undefined), lawnMaterial(BIAS.park)); lawn.name = 'lawn'; lawn.receiveShadow = true; lawn.userData.groundLayer = LAYER.park; group.add(lawn);
  mesh(water, layerMat(null, 'water', { color: 0x3b79a8, roughness: 0.15, metalness: 0.1 }), group);
  mesh(road, layerMat(null, 'road', { color: 0x2b2d31, ...surface('asphalt', 3, 0.9) }), group);
  mesh(lot, layerMat(null, 'lot', { color: 0x3d3f44, ...surface('asphalt', 3, 0.9) }), group);
  mesh(path, layerMat(tile(sidewalkTex), 'path', { color: 0x9b968c, ...surface('cobble', 1.5, 1.1) }), group);
  const basinCurbs = mesh(curbs, layerMat(null, 'basin', { vertexColors: true, roughness: 0.95 }), group, true); if (basinCurbs) basinCurbs.userData.smallShadow = true;   // low rims: near cascade only
  mesh(basinWater, layerMat(null, 'basin', xmasOn() ? { color: 0xd4e4ee, roughness: 0.35, metalness: 0 } : { color: 0x4f8fb5, roughness: 0.12, metalness: 0.1 }), group);   // S0013 10: frozen at Christmas

  // the plaza slab at the origin: a 6 cm step with a curb, same as the procedural city had
  {
    // trimmed by the hulls of the hand-built landmark models that reach into it (the pavilion of Kulturpark stands 9 m from the tower): 0.5 m cells, merged into runs per row
    const SB = slabBox(plan.site.pad), SX = SB[2] - SB[0], SZ = SB[3] - SB[1];       // the square PLAZA_HALF, trimmed to the pad of the site (S0006 21): streets that pass the site are never paved over
    const hulls = plan.site.landmarks.filter((o) => o.box[0] < SB[2] && o.box[2] > SB[0] && o.box[1] < SB[3] && o.box[3] > SB[1]);
    let g: THREE.BufferGeometry;
    if (!hulls.length) g = new THREE.BoxGeometry(SX, LAYER.plaza, SZ).translate((SB[0] + SB[2]) / 2, LAYER.plaza / 2, (SB[1] + SB[3]) / 2);
    else {
      const C = 0.5, nx = Math.round(SX / C), nz = Math.round(SZ / C), Y = LAYER.plaza, free: boolean[][] = [];
      for (let j = 0; j < nz; j++) {
        free.push([]);
        for (let i = 0; i < nx; i++) { const x0 = SB[0] + i * C, z0 = SB[1] + j * C; free[j].push(!hulls.some((h) => h.box[0] < x0 + C && h.box[2] > x0 && h.box[1] < z0 + C && h.box[3] > z0 && ringRing([x0, z0, x0 + C, z0, x0 + C, z0 + C, x0, z0 + C], h.r) === 0)); }
      }
      const pos: number[] = [], nor: number[] = [], idx: number[] = [];
      const quad = (a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number): void => {      // counter-clockwise seen from the normal side
        const k = pos.length / 3; for (const v of [a, b, c, d]) { pos.push(v[0], v[1], v[2]); nor.push(nx, ny, nz); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      };
      for (let j = 0; j < nz; j++) {
        const z0 = SB[1] + j * C; let i0 = -1;
        for (let i = 0; i <= nx; i++) {                                                                                  // tops: one quad per run of free cells in a row
          const ok = i < nx && free[j][i];
          if (ok && i0 < 0) i0 = i;
          if (!ok && i0 >= 0) { const xa = SB[0] + i0 * C, xb = SB[0] + i * C; quad([xa, Y, z0], [xa, Y, z0 + C], [xb, Y, z0 + C], [xb, Y, z0], 0, 1, 0); i0 = -1; }
        }
        for (let i = 0; i < nx; i++) {                                                                                   // sides where the next cell is taken or outside
          if (!free[j][i]) continue;
          const x0 = SB[0] + i * C, x1 = x0 + C, z1 = z0 + C;
          if (i === 0 || !free[j][i - 1]) quad([x0, 0, z1], [x0, Y, z1], [x0, Y, z0], [x0, 0, z0], -1, 0, 0);
          if (i === nx - 1 || !free[j][i + 1]) quad([x1, 0, z0], [x1, Y, z0], [x1, Y, z1], [x1, 0, z1], 1, 0, 0);
          if (j === 0 || !free[j - 1][i]) quad([x0, 0, z0], [x0, Y, z0], [x1, Y, z0], [x1, 0, z0], 0, 0, -1);
          if (j === nz - 1 || !free[j + 1][i]) quad([x1, 0, z1], [x1, Y, z1], [x0, Y, z1], [x0, 0, z1], 0, 0, 1);
        }
      }
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); g.setIndex(idx);
    }
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3, p.getZ(i) / 3);       // same stone and scale as the paths around it
    const m = new THREE.Mesh(g, layerMat(tile(sidewalkTex), 'plaza', { color: 0x9b968c, ...surface('cobble', 1.5, 1.1) })); m.receiveShadow = true; group.add(m);
  }

  // ── buildings: walls grouped by facade kind and colour, pitched tile roofs and flat roofs in two meshes ──
  // Historic centre (small footprints, no tall height tag): 2-4 storey baroque / classicist houses, pastel plaster, red hip roofs.
  // Everything larger or taller: plain calm facade, flat roof.
  const walls = new Map<string, { kind: string; v: number; b: Builder }>(), tiles = new Builder(), metal = new Builder(), flats = new Builder(), relief = new Builder();   // metal: standing-seam roofs of the renovated barracks
  const spots: Record<string, { x: number; z: number; h: number; storeys: number; d: number }> = {}; group.userData.houseSpots = spots;     // nearest house of each style (screenshot poses)
  const panels: { p: number[]; sign: number; storeys: number; seed: number }[] = []; group.userData.panels = panels;     // the panel blocks as the house kit drew them (S0006 14: balcony garlands of the Christmas theme)
  const roofs: RoofSite[] = []; group.userData.roofs = roofs;        // every roof that stands: perches for the pigeons (js/birds.ts), roof props (js/roof-props.ts)
  const frameR = settings.quality === 'low' ? 75 : 110, kitR = settings.quality === 'low' ? 32 : 48;     // window frames only where the camera can see them; cornices and plinths everywhere
  const PLINTH = new THREE.Color(0x8c8579), SILL = new THREE.Color(0xf1ece0), FLAT_WHITE = new THREE.Color(0xffffff), flatCol = new THREE.Color(), tint = new THREE.Color(), band = new THREE.Color();
  // S0004 02: houses are assembled from the Blender module kit (js/house-kit.ts); `?houses=procedural` or a kit that failed to load keeps the procedural facades
  const hk = new URLSearchParams(location.search).get('houses') === 'procedural' ? null : HouseKit.from(kit.housekit as THREE.Object3D | undefined, kit.modernkit as THREE.Object3D | undefined);
  const far = new FacadeBuilder();                          // houses beyond the kit radius: baked atlas walls (js/baked-facades.ts)
  const fill = new Builder();                                // plain wall for edges too short for a bay, and gable ends
  const shadowWalls = new Builder();                         // walls pushed 0.9 m into the house: the modules do not cast shadows, this does (invisible in the colour pass)
  const garage: GarageSinks = { walls: new Builder(), relief, roof: new Builder() }, ringList = osm.buildings.map((b) => b.p);
  const wallB = (kind: string, v: number): Builder => { const k = kind + v; let e = walls.get(k); if (!e) { e = { kind, v, b: new Builder() }; walls.set(k, e); } return e.b; };
  for (const site of plan.site.buildings) {                  // the footprints that stand: none near the tower, none on top of another (js/core/placement.ts)
    const bd = osm.buildings[site.i], p = bd.p, n = p.length / 2;
    let cx = 0, cz = 0;
    for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; }
    cx /= n; cz /= n;
    if (hide && hide.has(bd.n as string)) continue;          // replaced by a hand-built landmark model
    const hv = hash(cx, cz), area = Math.abs(polyArea(p));
    if (area < 8 && bd.k !== 'church') continue;             // pillars, plinths and pedestals (an OSM footprint of 3-4 m2 is no house): drawn as nothing, still an obstacle in the plan
    const tiny = bd.k !== 'church' && (area < 15 || (area < 45 && (bd.h ?? 0) < 5.5));    // a kiosk, a transformer hut, a shed, a garage (under 45 m2 and not tagged taller than 5 m): one storey with a roof, never a 7-14 m blank pillar (S0004 18: the untagged garages of Kulturpark got 2-4 storeys)
    if (tiny) { addGarage(garage, p, polyArea(p) >= 0 ? 1 : -1, area, hv, ringList, p); continue; }     // S0005 14: garages, sheds and kiosks are drawn as what they are
    const modern = !tiny && hk?.modern ? bd.m : undefined;                 // S0004 13: renovated barracks, new flats, offices (OSM class from scripts/build-osm-level.mjs)
    const bh = bd.h ?? 0, panel = !tiny && !modern && ((bd.lv ?? 0) >= 5 || (bd.a && bh >= 12));                // estates: prefab blocks (plot extracts carry the flats tag and the level count)
    const old = tiny || (!modern && bd.k !== 'theatre' && area < 2200 && !(bh > 20) && !panel);
    let storeys: number;
    if (tiny) storeys = 1;
    else if (modern) storeys = Math.min(20, Math.max(1, Math.round((bh >= 3 ? bh : modern === 'barracks' ? 10 + hv * 4 : modern === 'resi' ? 14 + hv * 7 : 14 + hv * 14) / STOREY_H)));
    else if (bd.k === 'church') storeys = 6;
    else if (old) storeys = bh >= 3 ? Math.min(6, Math.max(2, Math.round(bh / STOREY_H))) : 2 + Math.floor(hv * 3);
    else storeys = Math.min(20, Math.max(2, Math.round((bh >= 3 ? bh : 9 + hv * 8) / STOREY_H)));
    const h = storeys * STOREY_H;
    { const kind = modern ?? (old ? 'old' : panel ? 'panel' : 'mid'), d0 = Math.hypot(cx, cz), cur = spots[kind]; if (d0 > 30 && (!cur || d0 < cur.d)) spots[kind] = { x: cx, z: cz, h, storeys, d: d0 }; }
    const v = Math.floor(hv * 1000) % OLD_PALETTE.length;
    const W = old ? wallB('old', bd.k === 'church' ? 99 : v) : wallB('plain', Math.floor(hv * 977) % PLAIN_PALETTE.length);
    // S0006 41: L-shaped and courtyard footprints of the old town get one hip roof per rectangular wing, a slanted convex one a single hip roof (red tiles, not a flat grey lid)
    const ov = extras.roofs?.find((r) => insideRing(p, r.at[0], r.at[1]));
    const simple = (old || modern === 'barracks') && area < 1500 && convexish(p, area) && rectAxis(p) !== null;
    const wings = !ov?.wings && !simple && old && !modern && !tiny && area < 2200 ? roofWings(p) : null, slanted = !ov?.wings && !simple && !wings && old && !modern && area < 1500 && convexish(p, area);
    const pitched = simple || !!wings || slanted || !!ov?.wings, wk = old ? 'old' : 'plain', dist = Math.hypot(cx, cz);
    const shade = 0.93 + 0.13 * hash(cx * 3.1, cz * 1.7), warm = (hash(cz, cx * 2.3) - 0.5) * 0.06;     // slight plaster variation per building
    tint.setRGB(shade * (1 + warm), shade, shade * (1 - warm));
    band.setHex(bd.k === 'church' ? 0xdad3c3 : old ? OLD_PALETTE[v] : PLAIN_PALETTE[Math.floor(hv * 977) % PLAIN_PALETTE.length]).multiplyScalar(1.06 * shade);
    const sign = polyArea(p) >= 0 ? 1 : -1;                    // outward normal of edge d is (dz, -dx) for counter-clockwise rings
    if (hk) {
      const sc = Math.floor(hv * 733) % PANEL_SCHEMES.length;
      const mi = Math.floor(hv * 977), MP = modern === 'barracks' ? BK_PALETTE : modern === 'resi' ? RS_PALETTE : OF_PALETTE, MA = modern === 'barracks' ? BK_ROOF : modern === 'resi' ? RS_CLAD : OF_FIN;
      const base = modern ? MP[mi % MP.length] : old ? OLD_PALETTE[v] : panel ? PANEL_SCHEMES[sc][0] : MID_PALETTE[mi % MID_PALETTE.length];
      const plaster = new THREE.Color(base).multiply(tint), roofCol = ROOF_COLORS[Math.floor(hv * 7919) % ROOF_COLORS.length];
      const accent = modern ? new THREE.Color(MA[Math.floor(hv * 7919) % MA.length]) : old ? roofCol : new THREE.Color(PANEL_SCHEMES[sc][1]);
      if (panel && !old && !modern && !ov?.style) panels.push({ p, sign, storeys, seed: hv });
      const short = addHouse(hk, { p, sign, style: ov?.style ?? modern ?? (old ? 'old' : panel ? 'panel' : 'mid'), storeys, h, pitched, near: dist < kitR, plaster, accent, seed: hv, loggia: hash(cz * 1.3, cx) > (modern === 'barracks' ? 0.3 : modern === 'office' ? 0.35 : 0.5), gate: hash(cx * 2.1, cz) > 0.45, far });
      {                                                      // shadow proxy: the footprint ring pushed inwards along the mitred normals (deeper than the loggias)
        const q: number[] = [];
        for (let i = 0; i < n; i++) {
          const a = (i + n - 1) % n, j = (i + 1) % n, e1x = p[2 * i] - p[2 * a], e1z = p[2 * i + 1] - p[2 * a + 1], e2x = p[2 * j] - p[2 * i], e2z = p[2 * j + 1] - p[2 * i + 1];
          const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1, n1x = e1z / l1 * sign, n1z = -e1x / l1 * sign, n2x = e2z / l2 * sign, n2z = -e2x / l2 * sign;
          const k = 0.9 / Math.max(0.35, 1 + n1x * n2x + n1z * n2z);
          q.push(p[2 * i] - (n1x + n2x) * k, p[2 * i + 1] - (n1z + n2z) * k);
        }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, ex = q[2 * j] - q[2 * i], ez = q[2 * j + 1] - q[2 * i + 1], l = Math.hypot(ex, ez); if (l < 0.05) continue;
          const nn = [ez / l * sign, 0, -ex / l * sign], A = [q[2 * i], 0, q[2 * i + 1]], B = [q[2 * j], 0, q[2 * j + 1]], C = [q[2 * j], h, q[2 * j + 1]], D = [q[2 * i], h, q[2 * i + 1]];
          shadowWalls.tri(A, B, C, nn, () => [0, 0]); shadowWalls.tri(A, C, D, nn, () => [0, 0]);
        }
      }
      for (const e of short) {                                // a stub of wall between two corners: flat plaster
        const l = Math.hypot(e.x1 - e.x0, e.z1 - e.z0), nn = [(e.z1 - e.z0) / l * sign, 0, -(e.x1 - e.x0) / l * sign], uf: UvFn = (q) => [Math.hypot(q[0] - e.x0, q[2] - e.z0), q[1]];
        const A = [e.x0, 0, e.z0], B = [e.x1, 0, e.z1], C = [e.x1, h, e.z1], D = [e.x0, h, e.z0];
        fill.tri(A, B, C, nn, uf, plaster); fill.tri(A, C, D, nn, uf, plaster);
      }
    } else {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = p[2 * i], z0 = p[2 * i + 1], x1 = p[2 * j], z1 = p[2 * j + 1], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      const nn = [dz / l * sign, 0, -dx / l * sign], reps = Math.max(1, Math.round(l / STOREY_W));   // whole windows per wall, none cut
      const uf: UvFn = (q) => [Math.hypot(q[0] - x0, q[2] - z0) / l * reps, q[1] / STOREY_H];
      const A = [x0, 0, z0], B = [x1, 0, z1], C = [x1, h, z1], D = [x0, h, z0];
      W.tri(A, B, C, nn, uf, tint); W.tri(A, C, D, nn, uf, tint);
      // relief: plinth, cornice (or a thin stringcourse under the eaves), window sills / lintels / jambs
      const t = [dx / l, dz / l];
      wallBox(relief, x0, z0, t, nn, 0, l, 0, 0.7, 0.1, PLINTH);
      if (pitched) wallBox(relief, x0, z0, t, nn, 0, l, h - 0.55, h - 0.38, 0.1, band);
      else { wallBox(relief, x0, z0, t, nn, 0, l, h - 0.42, h, 0.3, band); wallBox(relief, x0, z0, t, nn, 0, l, h - 0.62, h - 0.46, 0.14, band); }
      if (dist < frameR && l > 2.2) {
        const F = WIN[wk as keyof typeof WIN], tw = l / reps;
        for (let r = 0; r < reps; r++) for (const f of [0.25, 0.75]) {
          const uc = (r + f) * tw, hw = F.w / 2;
          if (uc - hw < 0.05 || uc + hw > l - 0.05) continue;
          for (let s2 = 0; s2 < storeys; s2++) {
            const y = s2 * STOREY_H;
            wallBox(relief, x0, z0, t, nn, uc - hw - 0.04, uc + hw + 0.04, y + F.sillY, y + F.sillY + F.sillH, F.sillOut, SILL);
            wallBox(relief, x0, z0, t, nn, uc - hw, uc + hw, y + F.lintelY, y + F.lintelY + F.lintelH, F.lintelOut, SILL);
            if (settings.quality !== 'low') {
              wallBox(relief, x0, z0, t, nn, uc - hw, uc - hw + F.jamb, y + F.jambY0, y + F.jambY1, F.jambOut, SILL);
              wallBox(relief, x0, z0, t, nn, uc + hw - F.jamb, uc + hw, y + F.jambY0, y + F.jambY1, F.jambOut, SILL);
            }
          }
        }
      }
    }
    }
    if (ov?.flatColor) flatCol.setRGB(ov.flatColor[0], ov.flatColor[1], ov.flatColor[2]); else flatCol.copy(FLAT_WHITE);
    if (ov?.wings) {
      const mw = wingsFromBoxes(p, ov.wings.boxes, ov.wings.anchor, ov.wings.axis), mc = new THREE.Color(ov.metalColor ?? 0x4d5b76);
      fillPoly(flats, p, h - 0.06, 8, UP, 0, flatCol);
      for (let k = 0; k < mw.length; k++) {
        const w = mw[k], rcw = mc.clone().multiplyScalar(0.95 + 0.1 * hash(cx + k * 7.1, cz - k * 3.3)), roof = pitchedRoof(metal, w.r, h, rcw, 0, 0.5, w.inner, ov.wings.rhMax ?? 5.5);
        roofs.push({ kind: 'metal', h, roof, dist, hv: hv + k * 0.137, color: rcw, p: w.r, sign, inner: w.inner });
      }
    } else if (wings) {
      const rc = ROOF_COLORS[Math.floor(hv * 7919) % ROOF_COLORS.length], plasterC = new THREE.Color(OLD_PALETTE[v]).multiply(tint);
      fillPoly(flats, p, h - 0.06, 8, UP, 0, FLAT_WHITE);                        // under the wings: slivers between them never show the sky
      for (let k = 0; k < wings.length; k++) {
        const w = wings[k], rcw = rc.clone().multiplyScalar(0.94 + 0.12 * hash(cx + k * 7.1, cz - k * 3.3)), roof = pitchedRoof(tiles, w.r, h, rcw, 0, 0.5, w.inner);
        if (hk && dist < kitR) addDormers(hk, roof, rcw, plasterC, hv + k * 0.137);
        roofs.push({ kind: 'tile', h, roof, dist, hv: hv + k * 0.137, color: rcw, p: w.r, sign, inner: w.inner });
      }
    } else if (pitched) {
      const rc = modern ? new THREE.Color(BK_ROOF[Math.floor(hv * 7919) % BK_ROOF.length]) : ROOF_COLORS[Math.floor(hv * 7919) % ROOF_COLORS.length], plasterC = new THREE.Color(OLD_PALETTE[v]).multiply(tint);
      const gable = hk && hash(cx * 1.9, cz * 0.7) < 0.4 ? gableRoof(modern ? metal : tiles, fill, p, h, rc, plasterC) : null, roof = gable ?? pitchedRoof(modern ? metal : tiles, p, h, rc, 0, 0.5);
      if (hk && dist < kitR && !modern) addDormers(hk, roof, rc, plasterC, hv);       // the barracks have plain metal roofs
      roofs.push({ kind: modern ? 'metal' : 'tile', h, roof, dist, hv, color: rc, p, sign, gable: !!gable });
    } else {
      fillPoly(flats, p, h, 8, UP, 0, flatCol);
      roofs.push({ kind: panel ? 'panel' : old ? 'old' : 'mid', h, p, sign, dist, hv, mech: ov?.mech });
      if (!hk) for (let i = 0; i < n; i++) { const j = (i + 1) % n; stripe(relief, p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1], 0.22, h, h + 0.5, band); }   // parapet
    }
  }
  if (hk) {
    group.userData.houseModules = hk.count;
    hk.build(group);
    far.mesh(group);
    mesh(fill, material(null, { vertexColors: true, roughness: 0.93, ...surface('plaster', [0.4, 0.4], 0.5) }), group, true);
    const sw = mesh(shadowWalls, material(null, { colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide }), group, true);
    if (sw) { sw.receiveShadow = false; sw.name = 'house-shadow'; }
  }
  for (const { kind, v, b } of walls.values()) {
    if (b.empty) continue;
    mesh(b, calmMat(v === 99 ? 0xdad3c3 : kind === 'old' ? OLD_PALETTE[v] : PLAIN_PALETTE[v], kind, v, true), group, true);
  }
  mesh(tiles, tileMaterial(kit) ?? material(tile(tileRoofTex), { vertexColors: true, ...surface('roof', 3, 1.1) }), group, true);
  mesh(metal, metalRoofMaterial(), group, true);
  mesh(garage.walls, material(null, { vertexColors: true, roughness: 0.95 }), group, true);
  mesh(garage.roof, material(tile(roofTex), { color: 0x57534e, roughness: 0.95 }), group);       // bitumen membrane
  mesh(relief, material(null, { vertexColors: true, roughness: 0.9 }), group, false);   // no shadow casting: the details are too small to show in the shadow map
  mesh(flats, membraneMaterial(kit) ?? material(tile(roofTex), { color: 0xb8b8b8, vertexColors: true }), group);
  buildRoofProps(group, roofs, kit);                         // S0004 16: machine rooms, vents, masts, dishes, chimneys, roof windows, gutters (js/roof-props.ts)

  // ── trees in parks, bushes on park corners, street lights, parked cars: all placed by the plan (js/core/placement.ts) ──
  const { trees, bushes, lamps, hedges, beds } = plan;
  // trees (several canopy lumps, tints, wind sway), hedge rows along park kerbs, flower beds (js/vegetation.js)
  addTrees(group, trees, LAYER.park, { ...extras.view, walls: plan.site.buildings.map(({ i }) => osm.buildings[i]).map((b) => ({ p: b.p, h: (b.h ?? 0) >= 3 ? b.h as number : (b.lv ?? 3) * 3.4 })) });
  addHedges(group, hedges, LAYER.park);
  addFlowerBeds(group, beds, LAYER.park);
  addFlowerBeds(group, ground.beds as [number, number, number, number, number][], LAYER.park, false);       // S0006 04: beds by the entrances of houses on a lawn
  addLivingGround(group, ground, LAYER.park, BIAS.park + 1.5);
  instanceKit(kit.bush, bushes.map(([x, z]) => [x, LAYER.park, z, hash(x, z) * 6]), 1.1, group, { shadow: false });
  instanceKit(kit.streetlight, lamps, 6, group);
  // the nearest first (the plan sorted them): the preset and the finished plots decide how many are shown (People.applyTraffic)
  const cars = plan.cars.map(([x, , z, r], i) => [x, plan.carKinds[i] === 'lot' ? LAYER.lot + 0.03 : 0.04, z, r]);
  // S0006 17: the same Slovak fleet as the moving traffic (js/cars.ts), LOD by the distance to the camera (People.updateLife refreshes it)
  group.userData.parked = kit.cars ? new ParkedCars(kit.cars as THREE.Object3D, cars, group, () => LOD0_RANGE[settings.quality]) : null;
  setBusModel(kit.buses as THREE.Object3D | undefined);       // S0005 08: DPMK buses of the level (assets/levels/kosice/buses.glb) in the traffic
  // tram lines (rails in a track bed, overhead wire and poles, stops, trams): js/trams.js
  group.userData.tram = buildTramLine(osm, { group, plan, model: kit.tram as THREE.Object3D | undefined });
  buildOldTracks(plan, group);       // S0006 40: the old tracks of Hlavna (no tram runs on them)
  // bus stops (S0005 09): people wait at the shelters and the tram platforms (the buses serve the stops of their lines: js/core/road-transit.ts)
  StopLife.use(group, plan.busStops, group.userData.tram, plan);
  // street furniture, bike lanes, seats and standing spots for the people (js/street-life.js)
  const life = buildStreetLife(osm, kit, { group, plan });
  group.userData.life = life;
  const detail = buildStreetDetail(plan, group);       // kerbs, crossings, markings, traffic lights, bikes, name plates (js/street-detail.js)
  group.userData.streetLights = detail.lights; group.userData.detailCounts = detail.counts;
  (group.userData.tram as { setSignals(l: unknown): void } | null)?.setSignals(detail.lights?.lights || null);      // trams stop at the line on red (S0006 01)
  group.userData.walkRoutes = plan.routes.walk.map((p) => ({ p, off: 0.5, d: routeD(p), len: lineLen(p) }));
  group.userData.walkRoutes.crossings = plan.crossings;      // S0006 36: the zebras walkers cross on
  group.userData.walkRoutes.life = life;      // People.setRoutes picks the life data (seats, bike routes, basins) up from here
  return group;
}

const routeD = (p: number[]): number => { let d = 1e9; for (let i = 0; i < p.length; i += 2) d = Math.min(d, Math.hypot(p[i], p[i + 1])); return d; };
const lineLen = (p: number[]): number => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
export function mergeParts(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const [g0, c] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, color = new THREE.Color(c);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(color.r, color.g, color.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
