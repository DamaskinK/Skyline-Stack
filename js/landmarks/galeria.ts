// OC Galeria and the civic centre on Trieda SNP (S0006 09 and 18, plaza life S0008 08): the mall with its plaza and parking house, its surface car park and pylon,
// Trade Center Kosice (the SIEMENS office), the police building next to it and the Magistrat (city hall) with its terrace and square. Modelled in Blender on their OpenStreetMap
// footprints (scripts/blender/galeria.py and civic.py; data (c) OpenStreetMap contributors, ODbL).
// S0008 08 adds the plaza furniture (benches, flower boxes, bike racks with parked bikes, tall neutral colour-block flags, bins) in one merged mesh and 18 shoppers
// (12 walking in and out of Galeria's doors + 6 seated on the plaza benches) in one CPU-skinned mesh, both inside LODs so they cost zero draw calls from distant plots.
// Frame: the city frame of js/landmarks (x east, z south, metres from the Kosice site); every GLB has its origin at ORIGIN[id] and no rotation, y = 0 is the
// ground at that origin. The footprints (hulls and keep-clear polygons) are plain data in js/core/landmark-sites.ts, so the placement plan keeps trees, benches,
// cars, walkers and streets off them and drops the generic houses on the same footprints. Missing GLBs are skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';
import { settings } from '../settings.js';
import { windClock } from '../vegetation.js';
import { buildFigure } from '../people/figure.js';
import type { Outfit } from '../people/styles.js';
import { goesAt } from '../draw-ranges.js';
import { KOSICE_YARDS } from '../core/landmark-sites.js';
import {
  GALERIA_ORIGIN, GALERIA_TH, GALERIA_BENCHES, GALERIA_FLOWER_BOXES, GALERIA_BIKE_RACKS, GALERIA_FLAGS, GALERIA_BINS,
  SHOPPER_PATHS, SHOPPER_COUNT, shoppersAt,
} from '../core/galeria-plaza.js';

type Id = 'galeria' | 'galerialot' | 'tradecenter' | 'police' | 'magistrat';
export const ORIGIN: Record<Id, { x: number; z: number }> = {
  galeria: GALERIA_ORIGIN, galerialot: GALERIA_ORIGIN,
  tradecenter: { x: -1564, z: 679 }, police: { x: -1577, z: 717 }, magistrat: { x: -1765, z: 760 },
};
const NAME: Record<Id, string> = { galeria: 'galeria', galerialot: 'galeria-lot', tradecenter: 'trade-center', police: 'police', magistrat: 'magistrat' };
const HEIGHT: Record<Id, number> = { galeria: 27, galerialot: 25.5, tradecenter: 32.6, police: 20.4, magistrat: 27.8 };
// Footprints the far ring must not build over (key = KOSICE_LANDMARKS entry of js/core/landmark-sites.ts)
const FOOT: Record<Id, string> = { galeria: 'galeria', galerialot: 'galeria-lot', tradecenter: 'trade-center', police: 'police', magistrat: 'magistrat' };
const LOD_DIST: Record<Id, number[]> = {
  galeria: [0, 250, 600], galerialot: [0, 250, 600], tradecenter: [0, 220, 500], police: [0, 220, 500], magistrat: [0, 300, 650],
};

/** Circles (city frame) the procedural middle ring keeps clear (r = half the footprint plus a block's reach). */
export const clearance = [
  { x: -1766, z: 758, r: 100 },    // Magistrat with its square
  { x: -1564, z: 679, r: 42 },     // Trade Center
  { x: -1577, z: 717, r: 38 },     // police
  { x: -1425, z: 672, r: 122 },    // Galeria with its plaza
  { x: -1542, z: 764, r: 62 },     // Galeria surface car park and pylon
];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return (Object.keys(ORIGIN) as Id[]).filter((id) => rings[FOOT[id]]).map((id) => ({ id: NAME[id], ring: rings[FOOT[id]], h: HEIGHT[id] })).concat(KOSICE_YARDS.map((ring, i) => ({ id: `yard-${i}`, ring, h: 0 })));      // S0041: nor in the loading bay
}

// ── Plaza furniture & props: one merged vertex-coloured mesh (1 draw call within LOD range, 0 beyond) ──
type ColoredPart = [THREE.BufferGeometry, number];
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0: number, r1: number, h: number, y: number, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0);

function rod(a: [number, number, number], b: [number, number, number], r: number): THREE.BufferGeometry {
  const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.CylinderGeometry(r, r, v.length(), 5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

function addTransformed(out: ColoredPart[], parts: ColoredPart[], u: number, y: number, w: number, rot: number): void {
  const m = new THREE.Matrix4().makeRotationY(rot).setPosition(u, y, w);
  for (const [g, c] of parts) { g.applyMatrix4(m); out.push([g, c]); }
}

/** Wooden-slat & dark-steel plaza bench (2.0 m wide, seat at y = 0.46 m, local +z forward). */
function benchParts(): ColoredPart[] {
  const WOOD = 0x8b6239, WOOD2 = 0x7a542f, STEEL = 0x2b3036;
  return [
    // Two seat slats and two backrest slats
    [box(2.0, 0.055, 0.2, 0, 0.46, 0.11), WOOD],
    [box(2.0, 0.055, 0.2, 0, 0.46, -0.12), WOOD2],
    [box(2.0, 0.15, 0.05, 0, 0.7, -0.24), WOOD],
    [box(2.0, 0.14, 0.05, 0, 0.87, -0.26), WOOD2],
    // Three cast-steel supports and armrests
    ...[-0.86, 0, 0.86].flatMap((x): ColoredPart[] => [
      [box(0.07, 0.44, 0.44, x, 0.22, 0), STEEL],
      [box(0.06, 0.48, 0.06, x, 0.68, -0.24), STEEL],
    ]),
    [box(0.06, 0.05, 0.44, -0.95, 0.62, -0.02), STEEL],
    [box(0.06, 0.05, 0.44, 0.95, 0.62, -0.02), STEEL],
  ];
}

/** Rectangular concrete flower box (1.6 x 0.72 m, 0.56 m tall) with dark soil, green shrubs, and bright blooms. */
function flowerBoxParts(bloom: number): ColoredPart[] {
  const STONE = 0xb8b2a6, RIM = 0xc9c3b8, SOIL = 0x56412f, LEAF = 0x458b3f, LEAF2 = 0x579e47;
  return [
    [box(1.6, 0.52, 0.72, 0, 0.26, 0), STONE],
    [box(1.68, 0.07, 0.78, 0, 0.535, 0), RIM],
    [box(1.48, 0.04, 0.6, 0, 0.555, 0), SOIL],
    [new THREE.IcosahedronGeometry(0.34, 0).scale(1.15, 0.75, 0.85).translate(-0.42, 0.76, 0), LEAF],
    [new THREE.IcosahedronGeometry(0.36, 0).scale(1.1, 0.8, 0.88).translate(0.02, 0.8, 0.03), LEAF2],
    [new THREE.IcosahedronGeometry(0.33, 0).scale(1.15, 0.72, 0.85).translate(0.45, 0.75, -0.02), LEAF],
    [new THREE.IcosahedronGeometry(0.18, 0).translate(-0.48, 0.96, 0.1), bloom],
    [new THREE.IcosahedronGeometry(0.2, 0).translate(0.04, 1.03, -0.05), bloom],
    [new THREE.IcosahedronGeometry(0.17, 0).translate(0.46, 0.94, 0.08), bloom],
  ];
}

/** Steel bike rack (3 U-hoops on a base rail) with parked colourful low-poly bicycles. */
function bikeRackParts(bikeColors: number[]): ColoredPart[] {
  const STEEL = 0x5e656d, TIRE = 0x1b1b1d;
  const out: ColoredPart[] = [
    [box(1.7, 0.04, 0.12, 0, 0.02, 0), STEEL],
    ...[-0.65, 0, 0.65].map((x): ColoredPart => [new THREE.TorusGeometry(0.34, 0.026, 5, 10, Math.PI).translate(x, 0.04, 0), STEEL]),
  ];
  bikeColors.forEach((col, i) => {
    const bx = i === 0 ? -0.32 : 0.34, bz = i === 0 ? 0.08 : -0.06;
    const rear: [number, number, number] = [bx, 0.34, bz - 0.54], front: [number, number, number] = [bx, 0.34, bz + 0.54];
    const bb: [number, number, number] = [bx, 0.3, bz - 0.12], seat: [number, number, number] = [bx, 0.78, bz - 0.3], head: [number, number, number] = [bx, 0.72, bz + 0.38];
    out.push(
      [new THREE.TorusGeometry(0.33, 0.024, 5, 12).rotateY(Math.PI / 2).translate(bx, 0.34, bz - 0.54), TIRE],
      [new THREE.TorusGeometry(0.33, 0.024, 5, 12).rotateY(Math.PI / 2).translate(bx, 0.34, bz + 0.54), TIRE],
      [rod(rear, bb, 0.02), col], [rod(bb, seat, 0.02), col], [rod(seat, head, 0.02), col],
      [rod(bb, head, 0.022), col], [rod(rear, seat, 0.018), col], [rod(head, front, 0.02), col],
      [box(0.09, 0.04, 0.2, bx, 0.8, bz - 0.3), TIRE],
      [box(0.48, 0.03, 0.03, bx, 0.8, bz + 0.4), TIRE],
    );
  });
  return out;
}

/** Tall brushed-steel flagpole with a sculpted gently waving two-tone banner flag (double-sided thickness, zero foreign brands). */
function flagParts(h: number, col1: number, col2: number, phase: number): ColoredPart[] {
  const POLE = 0xd4d8dc, BASE = 0x3b4047, FINIAL = 0xe8c44a;
  const out: ColoredPart[] = [
    [cyl(0.18, 0.22, 0.18, 0.09, 8), BASE],
    [cyl(0.045, 0.075, h, h / 2, 7), POLE],
    [new THREE.SphereGeometry(0.095, 7, 5).translate(0, h + 0.06, 0), FINIAL],
    // Short banner arm at top so vertical mall flags stay readable even in light breeze
    [box(1.15, 0.04, 0.04, 0.6, h - 0.14, 0), POLE],
  ];
  // Vertical colour-blocked mall banner (1.1 m wide x 3.1 m tall) made from 4 gently curved wave slices
  const W = 1.1, H = 3.1, yTop = h - 0.18, segs = 4, sw = W / segs;
  for (let k = 0; k < segs; k++) {
    const xc = 0.08 + (k + 0.5) * sw;
    const zWave = Math.sin(phase + k * 0.95) * 0.09;
    const zWaveLow = Math.sin(phase + k * 0.95 + 0.65) * 0.14;
    // Upper block (col1) and lower accent block (col2) — Galeria's geometric panel motif
    out.push(
      [box(sw + 0.01, H * 0.64, 0.035, xc, yTop - H * 0.32, zWave), col1],
      [box(sw + 0.01, H * 0.36, 0.035, xc, yTop - H * 0.82, zWaveLow), col2],
    );
  }
  return out;
}

/** Plaza litter bin (matches js/street-life.ts style). */
function binParts(): ColoredPart[] {
  return [
    [cyl(0.26, 0.22, 0.76, 0.38, 8), 0x3d5a45],
    [cyl(0.28, 0.28, 0.06, 0.79, 8), 0x2b2f2c],
    [box(0.1, 0.04, 0.02, 0, 0.62, 0.27), 0xd8d2c0],
  ];
}

function mergeColored(parts: ColoredPart[]): THREE.BufferGeometry {
  let count = 0;
  const list = parts.map(([g, hex]): [THREE.BufferGeometry, THREE.Color] => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.getAttribute('normal')) n.computeVertexNormals();
    count += n.attributes.position.count;
    return [n, new THREE.Color(hex)];
  });
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
  let off = 0;
  for (const [g, c] of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, off * 3);
    nor.set(g.attributes.normal.array, off * 3);
    for (let i = 0; i < n; i++) { col[(off + i) * 3] = c.r; col[(off + i) * 3 + 1] = c.g; col[(off + i) * 3 + 2] = c.b; }
    off += n;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

function buildPlazaProps(low: boolean): THREE.Group {
  const parts: ColoredPart[] = [];
  for (const b of GALERIA_BENCHES) addTransformed(parts, benchParts(), b.u, b.y, b.w, b.rot);
  for (const f of GALERIA_FLOWER_BOXES) addTransformed(parts, flowerBoxParts(f.bloom), f.u, f.y, f.w, f.rot);
  for (const r of GALERIA_BIKE_RACKS) addTransformed(parts, bikeRackParts(r.bikes), r.u, r.y, r.w, r.rot);
  for (const fl of GALERIA_FLAGS) addTransformed(parts, flagParts(fl.h, fl.col1, fl.col2, fl.phase), fl.u, fl.y, fl.w, 0.35);
  for (const bn of GALERIA_BINS) addTransformed(parts, binParts(), bn.u, bn.y, bn.w, 0);
  const geo = mergeColored(parts);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'galeria-plaza-props'; mesh.castShadow = !low; mesh.receiveShadow = true;
  const lod = goesAt(mesh, 'props'); lod.name = 'galeria-plaza-props';
  const g = new THREE.Group(); g.name = 'galeria-plaza-props';
  g.position.set(GALERIA_ORIGIN.x, 0, GALERIA_ORIGIN.z); g.rotation.y = GALERIA_TH;
  g.add(lod); g.userData.tris = geo.attributes.position.count / 3;
  return g;
}

// ── Shoppers walking in & out of Galeria's doors + sitting on plaza benches: one CPU-skinned mesh (1 draw call within LOD, 0 beyond) ──
const SHOPPER_OUTFITS: Outfit[] = [
  { w: 1, top: 0xd0382e, bottom: 0x252a36, shoes: 0xeeeeee, hair: 0x2b1d14, hairStyle: 'short', bag: 'shoulder', bagCol: 0x4a3426 },
  { w: 1, top: 0x2f6fb0, bottom: 0x22262e, shoes: 0x2a2a2a, hair: 0x7b532f, hairStyle: 'long', coat: 'short', coatCol: 0xd8cdb8, bag: 'shoulder', bagCol: 0x8a332b },
  { w: 1, top: 0x3b8a57, bottom: 0x303642, shoes: 0xd8d8d4, hair: 0x1a1410, hairStyle: 'short', bag: 'backpack', bagCol: 0x2b3a4a },
  { w: 1, top: 0xe6a82e, bottom: 0x283248, shoes: 0x333336, hair: 0xb9893a, hairStyle: 'bun', garment: 'skirt', tights: 0x242428, bag: 'shoulder', bagCol: 0x3d2c20 },
  { w: 1, top: 0xf0ede6, bottom: 0x364a6b, shoes: 0x2b2b2b, hair: 0x4a301e, hairStyle: 'short', sleeves: 'short' },
  { w: 1, top: 0x7c4a9c, bottom: 0x23252b, shoes: 0xe4e2dc, hair: 0x2a1d15, hairStyle: 'long', bag: 'shoulder', bagCol: 0xc97b36 },
  { w: 1, top: 0xc9563c, bottom: 0x2e333c, shoes: 0x252528, hair: 0x6a4a2a, hairStyle: 'short', coat: 'short', coatCol: 0x35495e, bag: 'backpack', bagCol: 0x1e2229 },
  { w: 1, top: 0x4984a8, bottom: 0x3d3832, shoes: 0xebebea, hair: 0x1b1512, hairStyle: 'long', sleeves: 'short', bag: 'shoulder', bagCol: 0x2e5b44 },
  { w: 1, top: 0xd47a8e, bottom: 0x262c38, shoes: 0x2c2c30, hair: 0x8f6234, hairStyle: 'bun', coat: 'short', coatCol: 0x5c4a42 },
  { w: 1, top: 0x2d5e7a, bottom: 0x22252a, shoes: 0xdedede, hair: 0x3b281c, hairStyle: 'short', bag: 'backpack', bagCol: 0x6b2f2f },
  { w: 1, top: 0x5b7a42, bottom: 0x303036, shoes: 0x242428, hair: 0xc4954a, hairStyle: 'long', bag: 'shoulder', bagCol: 0x42362d },
  { w: 1, top: 0xb83b4d, bottom: 0x2b3648, shoes: 0xf0eee8, hair: 0x201814, hairStyle: 'short', sleeves: 'short' },
];
const SKINS = [0xf2c8a2, 0xffdcb8, 0xe4b28a, 0xd49f74, 0xf5d0ae];
const HIP = 0.58, SHOULDER = 1.0, ADULT_SCALE = 1.25, SIT_DROP = 0.46 - 0.475 * ADULT_SCALE;

interface Actor { pos: Float32Array; nor: Float32Array; limb: Float32Array; n: number; at: number; scale: number }

function buildShoppers(low: boolean): THREE.Group {
  const actors: Actor[] = [];
  let total = 0;
  const cols: number[] = [];
  let seed = 88;
  const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < SHOPPER_COUNT; i++) {
    const sit = i >= SHOPPER_PATHS.length;
    const base = SHOPPER_OUTFITS[i % SHOPPER_OUTFITS.length];
    const g = buildFigure(sit ? { ...base, sit: true, bag: undefined } : base, SKINS[i % SKINS.length], rnd);
    const pos = g.getAttribute('position').array as Float32Array;
    const nor = g.getAttribute('normal').array as Float32Array;
    const col = g.getAttribute('color').array as Float32Array;
    const limb = g.getAttribute('aLimb').array as Float32Array;
    actors.push({ pos: pos.slice(), nor: nor.slice(), limb: limb.slice(), n: limb.length, at: total, scale: ADULT_SCALE * (0.94 + (i % 4) * 0.04) });
    total += limb.length;
    cols.push(...col);
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-8, 1.5, 42), 95);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  mesh.name = 'galeria-shoppers'; mesh.castShadow = !low; mesh.receiveShadow = true; mesh.frustumCulled = false;

  const skin = (a: Actor, x: number, y: number, z: number, h: number, swing: number, vis: boolean): void => {
    if (!vis) {
      const o0 = a.at * 3;
      for (let v = 0; v < a.n; v++) { pos[o0 + v * 3] = x; pos[o0 + v * 3 + 1] = -2; pos[o0 + v * 3 + 2] = z; }
      return;
    }
    const ch = Math.cos(h), sh = Math.sin(h);
    for (let v = 0; v < a.n; v++) {
      const l = a.limb[v], i = v * 3;
      let py = a.pos[i + 1], pz = a.pos[i + 2], ny = a.nor[i + 1], nz = a.nor[i + 2];
      if (l > 0.5 && swing !== 0) {
        const ang = l < 1.5 ? swing * 0.65 : l < 2.5 ? -swing * 0.65 : l < 3.5 ? -swing : swing;
        const pv = l < 2.5 ? SHOULDER : HIP, c = Math.cos(ang), s = Math.sin(ang), dy = py - pv;
        py = c * dy - s * pz + pv; pz = s * dy + c * pz;
        const qy = c * ny - s * nz; nz = s * ny + c * nz; ny = qy;
      }
      const px = a.pos[i] * a.scale, qy2 = py * a.scale, qz = pz * a.scale, nx = a.nor[i];
      const o = (a.at + v) * 3;
      pos[o] = x + px * ch + qz * sh;
      pos[o + 1] = y + qy2;
      pos[o + 2] = z - px * sh + qz * ch;
      nor[o] = nx * ch + nz * sh;
      nor[o + 1] = ny;
      nor[o + 2] = -nx * sh + nz * ch;
    }
  };

  let last = -1, fixedTime: number | null = null;
  const update = (t: number): void => {
    if (Math.abs(t - last) < 1 / 60) return;
    last = t;
    const poses = shoppersAt(t);
    for (let i = 0; i < poses.length; i++) {
      const q = poses[i];
      const swing = q.speed > 0 ? Math.sin(q.phase) * 0.55 : 0;
      skin(actors[i], q.u, q.y + (q.sit ? SIT_DROP : 0), q.w, q.heading, swing, q.visible);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  };
  update(12);
  mesh.onBeforeRender = () => update(fixedTime ?? windClock.frozen ?? performance.now() / 1000);
  const lod = goesAt(mesh, 'shoppers'); lod.name = 'galeria-shoppers';
  const g = new THREE.Group(); g.name = 'galeria-shoppers';
  g.position.set(GALERIA_ORIGIN.x, 0, GALERIA_ORIGIN.z); g.rotation.y = GALERIA_TH;
  g.add(lod); g.userData.tris = total / 3;
  g.userData.setTime = (t: number | null) => { fixedTime = t; last = -1; if (t !== null) update(t); };
  return g;
}

/** The five models plus Galeria's plaza furniture and shoppers as groups in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildGaleria(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'civic-centre';
  const low = settings.quality === 'low';
  let hasGaleria = false;
  for (const id of Object.keys(ORIGIN) as Id[]) {
    const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.[id];
    if (!glb) continue;
    const g = new THREE.Group(); g.name = NAME[id]; g.position.set(ORIGIN[id].x, 0, ORIGIN[id].z);
    const lod = model(glb, id, LOD_DIST[id]); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
    if (id === 'galeria') hasGaleria = true;
  }
  if (hasGaleria) {
    root.add(buildPlazaProps(low), buildShoppers(low));
  }
  return root;
}
