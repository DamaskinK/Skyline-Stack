// Kulturpark (S0006 10, rebuilt in S0006 44): the old barracks park of Kosice (OpenStreetMap way 52314204). Models (data (c) OpenStreetMap contributors, ODbL):
//  - kulturpark.glb (scripts/blender/kulturpark.py, built with `--drop delta,seats,fence-ne,canopy`): Charlie (SteelPark), the November hall, the Uniform pavilion, the basketball court,
//    wooden decks, gravel beds, the OSM benches, young trees and the fences;
//  - kulturpark-halls.glb (scripts/blender/kulturpark-halls.py): the Kulturpark hall, the STREETBALL mirror pavilion (the OSM Delta) and the LitPark library;
//  - kulturpark-square.glb (scripts/blender/kulturpark-square.py): the tie canopy (about 9 000 neckties on a grid of grey pillars, LOD0 38 k triangles) and the square furniture:
//    concrete pyramid seats, pallets, picnic tables and a skate rail, baked into one mesh per set.
// Six kids play on the court (js/core/court-play.ts, one mesh skinned on the CPU every frame, one draw call).
// Frame: the city frame of js/landmarks (x east, z south, metres from the Kosice site). The footprints (hulls) are plain data in js/core/landmark-sites.ts, so the plan drops the OSM
// buildings under them and keeps grass, cars and streets off them; the park outline (KULTURPARK_OUTLINE) keeps the plan's own trees, benches and furniture out, because the model carries them.
// A missing GLB is skipped.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LevelAssets } from '../types.js';
import { settings } from '../settings.js';
import { windClock } from '../vegetation.js';
import { buildFigure } from '../people/figure.js';
import { ballsAt, kidsAt, type Kid } from '../core/court-play.js';
import { KULTURPARK_CANOPY } from '../core/landmark-sites.js';

export const ORIGIN = { x: -100, z: 760 };
const HEIGHT: Record<string, number> = { 'kulturpark-charlie': 23, 'kulturpark-delta': 7.5, 'kulturpark-november': 7.5, 'kulturpark-uniform': 4.5, 'kulturpark-court': 3.3, 'kulturpark-hall': 8.6, 'kulturpark-litpark': 14.3 };
const LOD_DIST = [0, 120, 350];     // LOD0 within 120 m, LOD1 to 350 m, LOD2 beyond
const TH = 10.7 * Math.PI / 180;    // the park grid

type Model = (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD;
const glbOf = (assets: LevelAssets | undefined, key: string): THREE.Object3D | undefined => (assets as Record<string, THREE.Object3D | undefined> | undefined)?.[key];

/** Circles (city frame) the procedural middle ring keeps clear: the park with its barracks, halls and court. */
export const clearance = [{ x: -100, z: 760, r: 90 }, { x: -140, z: 874, r: 40 }];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return Object.keys(HEIGHT).filter((k) => rings[k]).map((k) => ({ id: k, ring: rings[k], h: HEIGHT[k] }));
}

function styleKulturpark(obj: THREE.Object3D): void {
  obj.traverse((o) => {          // the court lies 3 cm over the ground: like the plaza slab it wins the depth test over the lawn layers (a 0.03 m step is below the depth resolution at 20 m)
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || Array.isArray(m)) return;
    if (m.name === 'kulturpark_court') { m.polygonOffset = true; m.polygonOffsetFactor = -8; m.polygonOffsetUnits = -8; }
    if (m.name === 'kulturpark_roof' || m.name === 'kphalls_roof') { m.color.setRGB(2.4, 3.1, 4.9); m.metalness = 0.6; }     // satellite: dark slate blue-grey standing seam, not charcoal
  });
}

/** The main model as a group in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildKulturpark(assets: LevelAssets | undefined, model: Model): THREE.Group | null {
  const glb = glbOf(assets, 'kulturpark');
  if (!glb) return null;
  const g = new THREE.Group(); g.name = 'kulturpark'; g.position.set(ORIGIN.x, 0, ORIGIN.z);
  const lod = model(glb, 'kulturpark', LOD_DIST); g.add(lod); g.userData.tris = lod.userData.tris;
  styleKulturpark(lod);
  return g;
}

// ── placements, from the satellite (ref/kulturpark-satellite) registered on the OSM main building; see work/tasks/S0006-living-kosice-and-story/44-kulturpark-rebuild.md ──
interface At { x: number; z: number; rot: number }
const deg = (d: number): number => d * Math.PI / 180;
export const CANOPY: At = KULTURPARK_CANOPY;
const HALLS: { id: string; node: string; at: At; dist: number[] }[] = [
  { id: 'kulturpark-hall', node: 'kp_hall', at: { x: -78.0, z: 768.3, rot: deg(10.9) }, dist: [0, 130, 340] },
  { id: 'kulturpark-streets', node: 'kp_streets', at: { x: -131.2, z: 766.4, rot: deg(10.7) }, dist: [0, 110, 300] },
  { id: 'kulturpark-litpark', node: 'kp_litpark', at: { x: -139.9, z: 874.1, rot: deg(10.6) }, dist: [0, 110, 300] },
];
export const COURT = { x: -123.05, z: 744.125, rot: TH };

// pyramid seat groups on the paved squares (positions of the first model; the ones under the canopy or on the lawn of the plot are left out), props under the canopy in its local frame
const SEATS: [number, number][] = [[-195, 748], [-195, 758], [-193, 768], [-177, 766], [-167, 766], [-155, 742], [-153, 754], [-153, 768], [-139, 734], [-119, 758.5], [-109, 754], [-101, 760], [-95, 751], [-69, 754],
  [-60, 722], [-58, 744], [-64, 727], [-103, 718], [-92, 751], [-57, 715]];
const UNDER: { node: string; x: number; z: number; rot: number }[] = [
  { node: 'kp_rail', x: -7, z: 4.5, rot: 0.06 }, { node: 'kp_pallet_wide', x: 1.5, z: 2, rot: 0.2 }, { node: 'kp_pallet', x: 9, z: 6.5, rot: 0.6 }, { node: 'kp_pallet', x: -2, z: -5, rot: -0.3 },
  { node: 'kp_pallet', x: 12, z: -4, rot: 0.1 }, { node: 'kp_picnic', x: 10.5, z: 1, rot: 0.15 }, { node: 'kp_picnic', x: -11, z: -2, rot: 1.35 }, { node: 'kp_pallet_wide', x: -9, z: 8, rot: -0.12 },
];
const inCanopy = (x: number, z: number, m: number): boolean => { const c = Math.cos(CANOPY.rot), s = Math.sin(CANOPY.rot), dx = x - CANOPY.x, dz = z - CANOPY.z; return Math.abs(dx * c - dz * s) < 17 + m && Math.abs(dx * s + dz * c) < 14 + m; };

const meshOf = (lod: THREE.LOD): THREE.Mesh | null => { let m: THREE.Mesh | null = null; lod.levels[0]?.object.traverse((o) => { if (!m && (o as THREE.Mesh).isMesh) m = o as THREE.Mesh; }); return m; };

/** The square furniture baked into one mesh (one draw call): pyramid seats of three kinds along the paving, pallets, picnic tables and a skate rail under the canopy. */
function furniture(glb: THREE.Object3D, model: Model): THREE.Group | null {
  const geos: THREE.BufferGeometry[] = []; let mat: THREE.Material | null = null; const cache = new Map<string, THREE.Mesh | null>();
  const put = (node: string, x: number, z: number, rot: number): void => {
    if (!cache.has(node)) cache.set(node, meshOf(model(glb, node, [0])));
    const m = cache.get(node);
    if (!m) return;
    mat = mat ?? (Array.isArray(m.material) ? m.material[0] : m.material);
    const g = m.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x - ORIGIN.x, 0, z - ORIGIN.z)); geos.push(g);
  };
  SEATS.forEach(([x, z], i) => { if (inCanopy(x, z, 2)) return; put(['kp_pyramid_a', 'kp_pyramid_b', 'kp_pyramid_c', 'kp_pyramid_b', 'kp_pyramid_a', 'kp_pyramid_c'][i % 6], x, z, TH + (i * 2.399) % 6.28); });
  const c = Math.cos(CANOPY.rot), s = Math.sin(CANOPY.rot);
  for (const u of UNDER) put(u.node, CANOPY.x + u.x * c + u.z * s, CANOPY.z - u.x * s + u.z * c, CANOPY.rot + u.rot);
  if (!geos.length || !mat) return null;
  const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat); mesh.name = 'kulturpark-furniture'; mesh.castShadow = true; mesh.receiveShadow = true;
  const g = new THREE.Group(); g.name = 'kulturpark-furniture'; g.position.set(ORIGIN.x, 0, ORIGIN.z); g.add(mesh); g.userData.tris = geos.reduce((a, q) => a + (q.index ? q.index.count : q.attributes.position.count) / 3, 0);
  return g;
}

// ── the kids on the court ──
const KID_STYLE: { top: number; bottom: number; hair: number; skin: number; scale: number }[] = [
  { top: 0xe74c3c, bottom: 0x23252b, hair: 0x2b1d14, skin: 0xf0c29a, scale: 0.84 }, { top: 0x3498db, bottom: 0x2f3340, hair: 0xb9893a, skin: 0xffd9b8, scale: 0.8 },
  { top: 0xf1c40f, bottom: 0x1b2236, hair: 0x14100c, skin: 0xd9a273, scale: 0.86 }, { top: 0xffffff, bottom: 0x3b5b8c, hair: 0x6a4a2a, skin: 0xffd9b8, scale: 0.78 },
  { top: 0x2ecc71, bottom: 0x23252b, hair: 0x14100c, skin: 0xb07a4f, scale: 0.82 }, { top: 0xff7f50, bottom: 0x4b4b52, hair: 0x8a4a2a, skin: 0xf0c29a, scale: 0.8 },
];
interface Actor { pos: Float32Array; nor: Float32Array; limb: Float32Array; n: number; at: number; scale: number }
const HIP = 0.58, SHOULDER = 1.0;

function kidsMesh(): THREE.LOD {
  const actors: Actor[] = []; let total = 0; const cols: number[] = [];
  let seed = 7; const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  KID_STYLE.forEach((k) => {
    const g = buildFigure({ w: 1, top: k.top, bottom: k.bottom, shoes: 0xeeeeee, hair: k.hair, hairStyle: 'short', sleeves: 'short' }, k.skin, rnd);
    const pos = g.getAttribute('position').array as Float32Array, nor = g.getAttribute('normal').array as Float32Array, col = g.getAttribute('color').array as Float32Array, limb = g.getAttribute('aLimb').array as Float32Array;
    actors.push({ pos: pos.slice(), nor: nor.slice(), limb: limb.slice(), n: limb.length, at: total, scale: k.scale }); total += limb.length; cols.push(...col);
  });
  const ball = new THREE.SphereGeometry(0.12, 8, 6).toNonIndexed(), bp = ball.getAttribute('position').array as Float32Array, bn = ball.getAttribute('normal').array as Float32Array;
  const balls: Actor[] = [0, 1].map(() => { const a: Actor = { pos: bp.slice(), nor: bn.slice(), limb: new Float32Array(bp.length / 3), n: bp.length / 3, at: total, scale: 1 }; total += a.n; for (let i = 0; i < a.n; i++) cols.push(0.93, 0.45, 0.12); return a; });
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols), 3)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 16);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  mesh.name = 'kulturpark-kids'; mesh.castShadow = true; mesh.frustumCulled = false;
  const skin = (a: Actor, x: number, y: number, z: number, h: number, angL: number, angR: number, legL: number, legR: number): void => {          // one figure: limbs swing about the shoulder / hip, then turn by h
    const ch = Math.cos(h), sh = Math.sin(h);
    for (let v = 0; v < a.n; v++) {
      const l = a.limb[v], i = v * 3; let py = a.pos[i + 1], pz = a.pos[i + 2], ny = a.nor[i + 1], nz = a.nor[i + 2];
      if (l > 0.5) {
        const ang = l < 1.5 ? angL : l < 2.5 ? angR : l < 3.5 ? legL : legR, pv = l < 2.5 ? SHOULDER : HIP, c = Math.cos(ang), s = Math.sin(ang), dy = py - pv;
        py = c * dy - s * pz + pv; pz = s * dy + c * pz; const qy = c * ny - s * nz; nz = s * ny + c * nz; ny = qy;
      }
      const px = a.pos[i] * a.scale, qy2 = py * a.scale, qz = pz * a.scale, nx = a.nor[i];
      const o = (a.at + v) * 3;
      pos[o] = x + px * ch + qz * sh; pos[o + 1] = y + qy2; pos[o + 2] = z - px * sh + qz * ch;
      nor[o] = nx * ch + nz * sh; nor[o + 1] = ny; nor[o + 2] = -nx * sh + nz * ch;
    }
  };
  const limbs = (k: Kid, t: number): [number, number, number, number] => {
    const w = t * 9.5, s = Math.sin(w) * 0.85 * k.run;
    switch (k.arms) {
      case 'up': return [-2.5 + s * 0.1, -2.5, -s, s];                       // both arms up in front (a shot, a pass)
      case 'dribble': return [s * 0.8, -0.75 - 0.45 * Math.abs(Math.sin(t * Math.PI * 2.4)), -s, s];   // the right arm pumps with the ball
      case 'swing': return [s, -s, -s, s];
      default: return [0, 0, 0, 0];
    }
  };
  let last = -1;
  const update = (t: number): void => {
    if (Math.abs(t - last) < 1 / 90) return; last = t;
    const ks = kidsAt(t), bs = ballsAt(t);
    ks.forEach((k, i) => { const [aL, aR, lL, lR] = limbs(k, t); skin(actors[i], k.x, k.y, k.z, k.heading, aL, aR, lL, lR); });
    bs.forEach((b, i) => { const a = balls[i], o = a.at * 3; for (let v = 0; v < a.n; v++) { pos[o + v * 3] = a.pos[v * 3] + b.x; pos[o + v * 3 + 1] = a.pos[v * 3 + 1] + b.y; pos[o + v * 3 + 2] = a.pos[v * 3 + 2] + b.z; nor[o + v * 3] = a.nor[v * 3]; nor[o + v * 3 + 1] = a.nor[v * 3 + 1]; nor[o + v * 3 + 2] = a.nor[v * 3 + 2]; } });
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
  };
  update(0);
  mesh.onBeforeRender = () => update(windClock.frozen ?? performance.now() / 1000);               // before the first draw of each frame; idempotent for a given time
  const lod = new THREE.LOD(); lod.name = 'kulturpark-kids'; lod.addLevel(mesh, 0); lod.addLevel(new THREE.Object3D(), 170);       // far away nobody sees the game
  return lod;
}

/** The tie canopy seen from far or from above: the hanging ties are edge-on from a bird's-eye view, so beyond 55 m (40 m on Low) a thin multicoloured roof at the height of the cables
 *  shows its colour, its top face only (from below the real ties show). Deterministic canvas texture: neckties as strips, one gap in eight. */
function canopyRoof(low: boolean): THREE.Group {
  const N = 192, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d') as CanvasRenderingContext2D;
  let seed = 7; const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pal = ['#2f4a73', '#8a2f3a', '#cfd3d8', '#4f6d8f', '#1f2a3a', '#b8864a', '#6b7b8c', '#a9b4c2', '#7a3b4f', '#3e5c4a'];
  g.fillStyle = '#6f6d68'; g.fillRect(0, 0, N, N);      // S0026: the gaps are the shaded paving below. As holes (alpha test) they flashed: from afar a texel is the mean of ties and gaps, right at the cut
  for (let x = 0; x < N; x += 3) { const col = pal[Math.floor(rnd() * pal.length)]; for (let y = 0; y < N; y += 1 + Math.floor(rnd() * 3) * 12) { if (rnd() < 0.12) continue; g.fillStyle = col; g.fillRect(x, y, 2, 14 + Math.floor(rnd() * 26)); } }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(7, 6); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.FrontSide });
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(33, 27), mat); roof.rotation.x = -Math.PI / 2; roof.position.y = 8.5; roof.castShadow = false; roof.receiveShadow = false;
  const lod = new THREE.LOD(); lod.addLevel(new THREE.Object3D(), 0); lod.addLevel(roof, low ? 40 : 55);
  const grp = new THREE.Group(); grp.name = 'kulturpark-canopy-roof'; grp.position.set(CANOPY.x, 0, CANOPY.z); grp.rotation.y = CANOPY.rot; grp.add(lod); grp.userData.tris = 2;
  return grp;
}

/** Everything of the rebuilt Kulturpark except the main model: one group per piece in the city frame (the camera pass, audits and hull reader look at the children of the landmark root). */
export function buildKulturparkExtras(assets: LevelAssets | undefined, model: Model): THREE.Group[] {
  const out: THREE.Group[] = [], low = settings.quality === 'low';
  const place = (name: string, a: At, lod: THREE.LOD): THREE.Group => { const g = new THREE.Group(); g.name = name; g.position.set(a.x, 0, a.z); g.rotation.y = a.rot; g.add(lod); g.userData.tris = lod.userData.tris; out.push(g); return g; };
  const halls = glbOf(assets, 'kulturpark-halls'), square = glbOf(assets, 'kulturpark-square');
  if (halls) for (const h of HALLS) { const hg = place(h.id, h.at, model(halls, h.node, h.dist)); styleKulturpark(hg); }
  if (square) {
    place('kulturpark-canopy', CANOPY, model(square, 'kp_canopy', low ? [0, 45, 190] : [0, 120, 300]));        // LOD0 is 38 k triangles: Low drops to the 8.7 k LOD1 at 45 m
    out.push(canopyRoof(low));
    const f = furniture(square, model); if (f) out.push(f);
  }
  const kids = kidsMesh(); const g = new THREE.Group(); g.name = 'kulturpark-court-kids'; g.position.set(COURT.x, 0, COURT.z); g.rotation.y = COURT.rot; g.add(kids); out.push(g);
  return out;
}
