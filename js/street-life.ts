// Street furniture and bike lanes for an OpenStreetMap near ring: benches, bins, bike racks, bollards, planters, kiosks,
// bus stops and street signs (own low-poly, instanced), red bike lanes with white markings, and the spots where people
// sit, stand and cyclists ride. Returns data for People (js/fx.js): { sit, stand, bikeRoutes, basins }.
import * as THREE from 'three';
import { glowMats } from './world.js';
import { Builder, LAYER, layerMat, mergeParts, mesh, instanceKit } from './near-ring.js';
import { buildShopfronts } from './shopfronts.js';
import { xmasOn } from './christmas.js';
import type { Plan } from './core/placement.js';
import { offsetLine, offsetMitre } from './core/geometry2d.js';
import type { LevelAssets, OsmExtract } from './types.js';

const Y = 0.05;                       // ground height of the footways
const BIKE_COLOR = 0xa8483c, MARK = 0xf2efe6;
type Part = [THREE.BufferGeometry, number];     // geometry, colour
const cyl = (r0: number, r1: number, h: number, y: number, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0);
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// ── furniture shapes: merged and vertex-coloured, one InstancedMesh each ──
const SMALL_PROPS = new Set(['bin', 'bollard', 'rack', 'planter']);   // under a metre: they cast only into the near shadow cascade (js/csm.ts)
export const SHAPES: Record<string, () => Part[]> = {
  bin: () => [[cyl(0.26, 0.22, 0.75, 0.4), 0x3d5a45], [cyl(0.28, 0.28, 0.06, 0.8), 0x2b2f2c], [box(0.1, 0.04, 0.02, 0, 0.62, 0.27), 0xd8d2c0]],
  bollard: () => [[cyl(0.09, 0.09, 0.8, 0.4, 6), 0x4a4d52], [cyl(0.092, 0.092, 0.08, 0.66, 6), 0xe8e4d8]],
  rack: () => [-0.55, 0, 0.55].map((x) => [new THREE.TorusGeometry(0.3, 0.025, 4, 10, Math.PI).translate(x, 0.02, 0), 0x6b7078]),
  planter: () => [[box(1.1, 0.55, 1.1, 0, 0.275, 0), 0xb4ac9a], [box(1.0, 0.04, 1.0, 0, 0.56, 0), 0x5a4330], [new THREE.IcosahedronGeometry(0.46, 0).scale(1, 0.8, 1).translate(0, 0.88, 0), 0x4f9a48], [new THREE.IcosahedronGeometry(0.28, 0).translate(0.22, 1.1, 0.1), 0xe86a8a]],
  kiosk: () => [[box(2.2, 2.2, 2.2, 0, 1.1, 0), 0xdfd8c6], [box(2.5, 0.16, 2.5, 0, 2.3, 0), 0x3a5f7a], [box(1.4, 0.7, 0.04, 0, 1.3, 1.12), 0x1d2a33], [box(2.2, 0.12, 0.7, 0, 1.75, 1.4), 0xc6483c], [box(1.4, 0.08, 0.5, 0, 0.95, 1.35), 0x8a7a62]],
  // A Kosice (DPMK) bus shelter (S0005 09): dark metal frame, glass back and left side, a bench, a lit timetable case, a flat roof; beside it the blue-white stop
  // sign on a pole (right) and a timetable post (left). Local +z faces the street.
  stop: () => {
    const FR = 0x2b3036, GL = 0xa9cdda, GL2 = 0x8fb8c8, W = 0xeeeeea, BL = 0x1f5fae;
    const out: Part[] = [[box(3.5, 0.1, 1.5, 0, 2.55, 0.0), FR], [box(3.5, 0.04, 1.5, 0, 2.62, 0.0), 0x4b535c], [box(3.5, 0.18, 0.04, 0, 2.44, 0.73), FR]];
    for (const x of [-1.72, 1.72]) for (const z of [-0.62, 0.62]) out.push([box(0.07, 2.5, 0.07, x, 1.25, z), FR]);
    out.push([box(3.5, 0.07, 0.07, 0, 0.12, -0.62), FR], [box(3.5, 0.06, 0.06, 0, 2.38, -0.62), FR]);
    for (const [k, x] of [-1.15, 0, 1.15].entries()) out.push([box(1.12, 2.1, 0.03, x, 1.25, -0.62), k % 2 ? GL2 : GL], [box(0.05, 2.2, 0.06, x + 0.575, 1.25, -0.62), FR]);
    out.push([box(0.03, 2.1, 1.12, -1.72, 1.25, 0.0), GL], [box(0.06, 0.07, 1.3, -1.72, 0.12, 0.0), FR]);          // left side glass
    out.push([box(0.5, 0.8, 0.045, 1.15, 1.35, -0.58), W], [box(0.5, 0.1, 0.05, 1.15, 1.82, -0.58), BL]);          // the timetable case on the back glass
    out.push([box(2.2, 0.06, 0.42, -0.2, 0.46, -0.36), 0x7a5a3a], [box(0.06, 0.44, 0.34, -1.2, 0.22, -0.36), FR], [box(0.06, 0.44, 0.34, 0.8, 0.22, -0.36), FR]);   // bench
    out.push([box(0.09, 3.3, 0.09, 2.15, 1.65, 0.15), 0x55606b], [box(0.52, 0.62, 0.05, 2.15, 3.1, 0.15), BL], [box(0.4, 0.2, 0.065, 2.15, 3.12, 0.15), W], [box(0.3, 0.07, 0.07, 2.15, 3.16, 0.15), BL], [box(0.07, 0.07, 0.07, 2.04, 3.0, 0.15), BL], [box(0.07, 0.07, 0.07, 2.26, 3.0, 0.15), BL], [box(0.4, 0.05, 0.065, 2.15, 2.88, 0.15), W]);   // DPMK stop sign: blue plate, white band, white pictogram
    out.push([box(0.07, 2.3, 0.07, -2.1, 1.15, 0.15), 0x55606b], [box(0.44, 0.62, 0.04, -2.1, 1.7, 0.15), W], [box(0.44, 0.1, 0.05, -2.1, 2.05, 0.15), BL]);    // timetable post
    return out;
  },
  sign: () => [[box(0.07, 2.6, 0.07, 0, 1.3, 0), 0x4a4d52]]   // the name plate is drawn by js/street-detail.ts,
};
// ── life that grows with the district (S0002 06): shopfronts, cafe terraces, a street musician ──
// A cafe terrace as on Hlavna in summer: two round tables, four chairs (seat 0.5 m), one big parasol and a planter at each street-side corner (S0006 45); local +z faces the street
const PLANTER = (x: number, z: number): Part[] => [[box(0.5, 0.42, 0.5, x, 0.21, z), 0xb4ac9a], [new THREE.IcosahedronGeometry(0.3, 0).scale(1, 0.9, 1).translate(x, 0.62, z), 0x4f9a48], [new THREE.IcosahedronGeometry(0.16, 0).translate(x + 0.1, 0.84, z), 0xe86a8a]];
const TERRACE_SET = (): Part[] => [[cyl(0.04, 0.04, 2.45, 1.22, 6), 0xd8d2c0], ...PLANTER(-1.45, 1.0), ...PLANTER(1.45, 1.0),
  ...[-0.8, 0.8].flatMap((x): Part[] => [[cyl(0.36, 0.36, 0.04, 0.74, 10), 0x3a3d44], [cyl(0.04, 0.04, 0.72, 0.37, 6), 0x2b2f36],
    ...[-0.62, 0.62].flatMap((z): Part[] => [[box(0.4, 0.05, 0.4, x, 0.47, z), 0x6b4f32], [box(0.4, 0.45, 0.05, x, 0.72, z + Math.sign(z) * 0.18), 0x6b4f32],
      ...[[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]].map(([dx, dz]): Part => [box(0.04, 0.45, 0.04, x + dx, 0.225, z + dz), 0x2b2f36])]),
    [cyl(0.07, 0.07, 0.12, 0.8, 6), 0xe8e4d8]])];
const TERRACE_PARASOL = (): Part[] => [[new THREE.ConeGeometry(1.5, 0.5, 8).translate(0, 2.7, 0), 0xffffff], [cyl(0.05, 0.05, 0.1, 2.98, 6), 0xd8d2c0]];
const BUSK_CASE = (): Part[] => [[box(0.9, 0.14, 0.38, 0, 0.07, 0), 0x1b1b1d], [box(0.8, 0.02, 0.28, 0, 0.145, 0), 0x7a2030], [box(0.12, 0.02, 0.1, 0.1, 0.16, 0), 0xe0b84a], [box(0.42, 0.5, 0.28, 1.0, 0.25, -0.1), 0x2a2a2a]];
const AWNING_COLORS = [0xc6483c, 0x2f6fb0, 0x3f8f4a, 0xe0a52a, 0x8a4aa8, 0xe8e4d8];
const glassMat = new THREE.MeshStandardMaterial({ color: 0x6f8ea0, emissive: 0xffc468, emissiveIntensity: 0, roughness: 0.25, metalness: 0.1 });
glowMats.push(glassMat);               // world.js lights these windows as night falls, like the shop windows of the procedural city
// What is out at each count of finished plots (index = plots, 0..5), as shares of what the scene could hold
// shares of what the plot could hold (S0006 45: the shop fronts are part of the street, a half of them is open from the start; the cafe terraces and the musician come with the district)
export const LIFE_STEPS = { shops: [0.5, 0.6, 0.72, 0.86, 1, 1], terraces: [0, 0.12, 0.3, 0.55, 0.8, 1], musicians: [0, 0, 0, 0, 1, 1] };
export const furnitureMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });

function dashes(b: Builder, p: number[], y: number, every = 3, len = 1.3, w = 0.12): void {
  let carry = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, l = Math.hypot(dx, dz); if (l < 0.01) continue;
    const ux = dx / l, uz = dz / l, nx = -uz * w / 2, nz = ux * w / 2;
    for (let s = carry; s < l - len; s += every) {
      const a = [x0 + ux * s, z0 + uz * s], c = [x0 + ux * (s + len), z0 + uz * (s + len)];
      const A = [a[0] + nx, y, a[1] + nz], B = [a[0] - nx, y, a[1] - nz], C = [c[0] - nx, y, c[1] - nz], D = [c[0] + nx, y, c[1] + nz];
      b.tri(A, B, C, [0, 1, 0], () => [0, 0], new THREE.Color(MARK)); b.tri(A, C, D, [0, 1, 0], () => [0, 0], new THREE.Color(MARK));
    }
    carry = ((carry - l) % every + every) % every;
  }
}
function strip(b: Builder, p: number[], w: number, y: number, color: number): void {   // flat ribbon, vertex-coloured: both edges mitred (js/core/geometry2d.ts), so a bend has no gap and no overlap
  if (p.length < 4) return;
  let L = offsetLine(p, w / 2), R = offsetLine(p, -w / 2); if (L.length !== p.length || R.length !== p.length) { L = offsetMitre(p, w / 2); R = offsetMitre(p, -w / 2); }       // S0006 38: one fold dropped on one side only would pair the wrong vertices (S0007 09: and so would folds dropped on both sides at different vertices: the long east lane of Hlavna lost its red)
  const c = new THREE.Color(color), n = Math.min(L.length, R.length) / 2;
  for (let i = 0; i + 1 < n; i++) {
    const A = [L[2 * i], y, L[2 * i + 1]], B = [R[2 * i], y, R[2 * i + 1]], C = [R[2 * i + 2], y, R[2 * i + 3]], D = [L[2 * i + 2], y, L[2 * i + 3]];
    if (Math.hypot(C[0] - B[0], C[2] - B[2]) + Math.hypot(D[0] - A[0], D[2] - A[2]) < 2e-3) continue;
    if (Math.hypot(A[0] - B[0], A[2] - B[2]) > 2.2 * w || Math.hypot(D[0] - C[0], D[2] - C[2]) > 2.2 * w) continue;       // a spike of another bend (S0006 38)
    b.tri(A, B, C, [0, 1, 0], () => [0, 0], c); b.tri(A, C, D, [0, 1, 0], () => [0, 0], c);
  }
}

/** A stone arch over the mouth of an alley: a beam 1.1 m deep from wall to wall with a shallow arch under it (spring 2.85 m, rise 0.5 m, top 3.7 m); the underside is darker. */
function archOver(b: Builder, a: { x: number; z: number; ux: number; uz: number; span: number }): void {
  const STONE = new THREE.Color(0xd9cdb4), UNDER = new THREE.Color(0x6a6257), px = -a.uz, pz = a.ux, half = a.span / 2 + 0.2, D = 0.55, YS = 2.85, RISE = 0.5, YT = 3.7, K = 8;
  const P = (u: number, y: number, w: number): number[] => [a.x + px * u + a.uz * 0 + a.ux * w, y, a.z + pz * u + a.uz * w];
  const under = (u: number): number => YS + RISE * Math.max(0, 1 - (u / (a.span / 2)) ** 2);
  const uvf = (): [number, number] => [0, 0];
  for (let i = 0; i < K; i++) {
    const u0 = -a.span / 2 + a.span * i / K, u1 = -a.span / 2 + a.span * (i + 1) / K, y0 = under(u0), y1 = under(u1);
    for (const w of [-D, D]) { const n = [a.ux * Math.sign(w), 0, a.uz * Math.sign(w)]; b.tri(P(u0, y0, w), P(u1, y1, w), P(u1, YT, w), n, uvf, STONE); b.tri(P(u0, y0, w), P(u1, YT, w), P(u0, YT, w), n, uvf, STONE); }
    b.tri(P(u0, y0, -D), P(u1, y1, -D), P(u1, y1, D), [0, -1, 0], uvf, UNDER); b.tri(P(u0, y0, -D), P(u1, y1, D), P(u0, y0, D), [0, -1, 0], uvf, UNDER);
  }
  // the ends reach 0.2 m into the walls; the top is a plain slab
  for (const w of [-D, D]) for (const sgn of [-1, 1]) { const u = sgn * a.span / 2, n = [a.ux * Math.sign(w), 0, a.uz * Math.sign(w)]; b.tri(P(u, YS, w), P(u + sgn * 0.2, YS, w), P(u + sgn * 0.2, YT, w), n, uvf, STONE); b.tri(P(u, YS, w), P(u + sgn * 0.2, YT, w), P(u, YT, w), n, uvf, STONE); }
  b.tri(P(-half, YT, -D), P(half, YT, -D), P(half, YT, D), [0, 1, 0], uvf, STONE); b.tri(P(-half, YT, -D), P(half, YT, D), P(-half, YT, D), [0, 1, 0], uvf, STONE);
}

// What the near ring hands to the street life: where to add, and the plan (js/core/placement.ts) that says where everything stands.
export interface LifeHost { group: THREE.Group; plan: Plan }
export interface Spot { x: number; z: number; rot: number; y?: number; mate?: boolean; sq?: boolean }
export interface LifeRoute { p: number[]; len: number; d: number; loop?: boolean }
// Plots outside the centre that still get lively crowds on Medium and High (without raising plan.centre shopfront/terrace counts or Low draw calls)
const LIVELY_PLOTS: ReadonlySet<string> = new Set(['kosice/juzna']);

export function buildStreetLife(osm: OsmExtract, kit: LevelAssets, { group, plan }: LifeHost) {
  const basins = plan.site.basins.map((b) => b.r);
  // ── bike lanes: the planned pieces, already cut at houses and water ──
  const bikeB = new Builder(), markB = new Builder();
  for (const l of plan.bikeLanes) {
    strip(bikeB, l.p, l.w, LAYER.bike, BIKE_COLOR);
    if (l.cycleway) { if (!l.ow) dashes(markB, l.p, LAYER.mark); } else strip(markB, offsetLine(l.p, 0.8), 0.1, LAYER.mark, MARK);
  }
  const bikeRoutes: LifeRoute[] = plan.bikeRoutes;
  if (!bikeB.empty) { const m = mesh(bikeB, layerMat(null, 'bike', { vertexColors: true, roughness: 0.95 }), group); (m as THREE.Mesh).name = 'bike-lanes'; }
  if (!markB.empty) mesh(markB, layerMat(null, 'mark', { vertexColors: true, roughness: 0.9 }), group);

  // ── alleys (S0006 45): the ground between the house walls is darker, a long narrow one has a stone arch over its mouth ──
  const shadeB = new Builder(), archB = new Builder(), SHADE = new THREE.Color(0x0d0f13);
  for (const a of plan.alleys) {
    const f = a.floor;
    for (let i = 0; i + 7 < f.length; i += 4) {
      const A = [f[i], LAYER.mark, f[i + 1]], B = [f[i + 2], LAYER.mark, f[i + 3]], C = [f[i + 6], LAYER.mark, f[i + 7]], D = [f[i + 4], LAYER.mark, f[i + 5]];
      shadeB.tri(A, B, C, [0, 1, 0], () => [0, 0], SHADE); shadeB.tri(A, C, D, [0, 1, 0], () => [0, 0], SHADE);
    }
    if (a.arch) archOver(archB, a.arch);
  }
  if (!shadeB.empty) { const m = mesh(shadeB, layerMat(null, 'mark', { vertexColors: true, roughness: 1, transparent: true, opacity: 0.45, depthWrite: false }), group); if (m) m.name = 'alley-shade'; }
  if (!archB.empty) { const m = mesh(archB, layerMat(null, 'mark', { vertexColors: true, roughness: 0.9, flatShading: true }), group, true); if (m) { m.name = 'alley-arches'; const mm = m.material as THREE.MeshStandardMaterial; mm.polygonOffset = false; } }

  // ── furniture along the footways, seats and standing spots ──
  const { items, benches } = plan, sit: Spot[] = plan.sit.map((q) => ({ ...q, y: Y })), stand: Spot[] = plan.stand;
  const terraces: Spot[] = plan.terraces, musicians: Spot[] = plan.musicians;
  const batch = (name: string, parts: () => Part[], list: Spot[], tint: boolean, shadow = false): THREE.InstancedMesh | null => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(mergeParts(parts()), name.includes('glass') ? glassMat : furnitureMat, list.length), c = new THREE.Color();
    list.forEach((q, i) => { o.position.set(q.x, Y, q.z); o.rotation.set(0, q.rot, 0); o.scale.setScalar(1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (tint) im.setColorAt(i, c.setHex(AWNING_COLORS[(i * 5 + 1) % AWNING_COLORS.length])); });
    im.castShadow = shadow; im.receiveShadow = true; im.name = name; im.frustumCulled = false; group.add(im); return im;
  };
  const o = new THREE.Object3D();
  const shopRow = buildShopfronts(plan.shops, group);
  const terraceIm = [batch('terrace-set', TERRACE_SET, terraces, false, true), batch('terrace-parasol', TERRACE_PARASOL, terraces, true, true)].filter((m): m is THREE.InstancedMesh => !!m);
  const buskIm = [batch('busker-props', BUSK_CASE, musicians, false)].filter((m): m is THREE.InstancedMesh => !!m);
  const life = {
    shown: { shops: 0, terraces: 0, musicians: 0 }, terraces, musicians,
    // n = finished plots of the district (0-5): what is out in the street
    setProgress(this: { shown: { shops: number; terraces: number; musicians: number } }, n: number) {
      const k = Math.max(0, Math.min(5, Math.round(n)));
      const set = (ims: THREE.InstancedMesh[], want: number, have: number): number => { const c = Math.min(want, have); for (const im of ims) im.count = c; return c; };
      this.shown.shops = shopRow.setShare(LIFE_STEPS.shops[k]); this.shown.terraces = set(terraceIm, xmasOn() ? 0 : Math.ceil(LIFE_STEPS.terraces[k] * terraces.length), terraces.length);   // S0013 10: no summer terraces (nor their guests) at Christmas this.shown.musicians = set(buskIm, Math.ceil(LIFE_STEPS.musicians[k] * musicians.length), musicians.length);
      return this.shown;
    },
  };
  for (const [name, list] of Object.entries(items)) {
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(mergeParts(SHAPES[name]()), furnitureMat, list.length);
    list.forEach(([x, y, z, r], i) => { o.position.set(x, y, z); o.rotation.set(0, r, 0); o.scale.setScalar(1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = true; im.receiveShadow = true; im.name = 'furniture-' + name; if (SMALL_PROPS.has(name)) im.userData.smallShadow = true; group.add(im);
  }
  instanceKit(kit.bench, benches, 0, group, { lengthFit: 2.0, small: true });
  return { sit, stand, bikeRoutes, basins, events: life, crowd: plan.centre ? 1 : 0, lively: LIVELY_PLOTS.has(osm.id ?? '') ? 1 : 0, counts: { benches: benches.length, ...Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v.length])), lanes: plan.bikeLanes.filter((l) => !l.cycleway).length, shops: shopRow.units, terraces: terraces.length, musicians: musicians.length } };
}
