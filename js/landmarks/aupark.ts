// Aupark Kosice + Aupark Tower and the Namestie osloboditelov monument (S0006 27). Modelled in Blender on their OpenStreetMap
// footprints (scripts/blender/aupark.py and osloboditelov.py; data (c) OpenStreetMap contributors, ODbL).
// Frame: the city frame of js/landmarks (x east, z south, metres from the Kosice site); each GLB has its origin at ORIGIN[id] and no rotation, y = 0 is the
// ground at that origin. The footprints (including `aupark-canopy` keep-clear hull) are plain data in js/core/landmark-sites.ts, so the placement plan
// drops the OSM buildings under them and keeps procedural buildings, trees, props and footways off them. Missing GLBs are skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

type Id = 'aupark' | 'osloboditelov';
export const ORIGIN: Record<Id, { x: number; z: number }> = {
  aupark: { x: 420.0, z: 352.0 },
  osloboditelov: { x: 228.91, z: 464.18 },
};
const HEIGHT: Record<string, number> = {
  aupark: 23.8,
  'aupark-tower': 47.5,
  'aupark-canopy': 20.6,
  osloboditelov: 10.9,
};
/** S0023: the painted glass and the dark panels mirror more of the sky than the common level, as in js/landmarks/duettcsob.ts, so that they do not read black. */
const ENV_SCALE: Record<string, number> = { aupark_glass: 3, aupark_tglass: 3, aupark_dglass: 2.6, aupark_dpanel: 1.6, aupark_atlas: 1.4 };
const LOD_DIST: Record<Id, number[]> = {
  aupark: [0, 300, 700],
  osloboditelov: [0, 120, 300],
};

/** OSM building/area way IDs replaced by the Aupark and Osloboditelov models in the far city. */
export const FAR_IDS = [123269482, 144890919, 48286996, 578219571];

/** Circles (city frame) the procedural middle ring keeps clear (far trees and middle-ring clutter). */
export const clearance = [
  { x: 332, z: 403, r: 36 },     // Aupark west wing + entrance canopy
  { x: 406, z: 360, r: 36 },     // Aupark centre mall
  { x: 495, z: 305, r: 42 },     // Aupark east wing + Aupark Tower
  { x: 229, z: 464, r: 18 },     // Namestie osloboditelov monument
];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return Object.keys(HEIGHT).filter((k) => rings[k]).map((k) => ({ id: k, ring: rings[k], h: HEIGHT[k] }));
}

// ── the shop windows at night (S0026) ──
// The ground-floor glazing of the mall has one emission colour in the baked atlas (role `shop` of aupark.py: nearly white, a texel every few metres), so at night the whole
// front was one flat white band. The shader puts lit shops in its place: units of three bays with their own warm or neutral light, some of them closed, window by window a
// little brighter or dimmer, light from the ceiling, goods as dark shapes in the lower part, a dim strip above the transom, and the mullions and the transom dark.
// The grid is the one the model is built on: mullions at whole bays along the wall in the building's own (u, w) frame, the transom at 3.4 m (`glazing` in aupark.py).
// Details finer than a pixel fade into their mean, so the front does not shimmer from the plots and the flights. By day the emission is 0 and nothing changes.
const U0 = { x: ORIGIN.aupark.x - 299.42, z: ORIGIN.aupark.z - 456.57 };       // from the GLB's origin to S0, the zero of the (u, w) frame
/** Strength of the shop light against the scenery glow: only the brightest windows reach the bloom, as in the other lit shops. */
const SHOP_GAIN = '1.2';
const SHOP_GLSL = `
{
  vec3 n = normalize(vAuNor);
  float y = vAuPos.y;
  vec2 c = vAuPos.xz + vec2(${U0.x.toFixed(2)}, ${U0.z.toFixed(2)});
  vec2 uw = vec2(dot(c, vec2(0.884931, -0.465722)), dot(c, vec2(-0.465722, -0.884931)));
  vec2 nw = vec2(dot(n.xz, vec2(0.884931, -0.465722)), dot(n.xz, vec2(-0.465722, -0.884931)));
  float s = dot(uw, vec2(nw.y, -nw.x)), px = max(max(fwidth(s), fwidth(y)), 0.001);
  float top = uw.x > 44.0 && uw.x < 236.0 ? 5.25 : 5.65;                          // the tenant boards hang right above it on the long fronts
  float gr = emissiveColor.g / max(emissiveColor.r, 0.01);
  float shop = step(abs(n.y), 0.3) * step(0.02, y) * step(y, top) * smoothstep(0.12, 0.35, emissiveColor.r) * smoothstep(0.55, 0.7, gr) * step(gr, 1.05);
  if (shop > 0.0) {
    float bay = uw.x > 236.0 && uw.y > 22.0 ? 2.7 : 2.9;                           // Aupark Tower has narrower bays
    float cell = floor(s / bay), x = s - cell * bay, face = floor(nw.x * 2.0 + 0.5) * 7.0 + floor(nw.y * 2.0 + 0.5) * 31.0;
    float unit = floor(cell / 3.0) + face;
    vec3 h = fract(sin(vec3(unit, unit + 0.37, cell + face) * vec3(12.9898, 78.233, 37.719)) * 43758.5453);
    vec3 tint = h.x < 0.45 ? vec3(1.0, 0.48, 0.15) : h.x < 0.8 ? vec3(1.0, 0.60, 0.26) : vec3(1.0, 0.80, 0.56);
    float light = (h.y < 0.15 ? 0.10 : mix(0.45, 1.05, fract(h.y * 7.0))) * mix(0.82, 1.12, h.z);
    float fine = 1.0 - smoothstep(0.12, 0.45, px);
    // goods: figures standing apart in some shops, a low shelf along the window in others
    float k = floor(x / 0.72), g = fract(sin(dot(vec2(k, cell + face), vec2(39.346, 11.135))) * 24634.6345), a = abs(fract(x / 0.72) - 0.5) * 0.72;
    float body = g > 0.35 && y < 1.35 + 0.4 * g && a < (y > 1.3 ? 0.09 : 0.17) ? 1.0 : 0.0, shelf = y < 0.8 && a < 0.33 ? 1.0 : 0.0;
    float goods = 1.0 - mix(0.16, 0.55 * (h.x + h.z > 1.0 ? shelf : body), fine) * step(y, 2.0);
    float lower = mix(0.6, 1.0, smoothstep(0.3, 3.2, y)) * goods;
    float glow = mix(lower, 0.34, smoothstep(3.4 - 0.5 * px, 3.4 + 0.5 * px, y));
    // frames: share of the pixel the bar covers, so a far one dims the pixel instead of flickering
    float mull = clamp((0.06 + 0.5 * px - min(x, bay - x)) / px, 0.0, 1.0) * min(1.0, 0.12 / px);
    float bar = clamp((0.07 + 0.5 * px - abs(y - 3.46)) / px, 0.0, 1.0) * min(1.0, 0.14 / px);
    glow *= 1.0 - 0.92 * max(mull, bar);
    totalEmissiveRadiance = mix(totalEmissiveRadiance, emissive * tint * (light * glow * ${SHOP_GAIN}), shop);
  }
}`;
function litShops(m: THREE.MeshStandardMaterial): void {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAuPos; varying vec3 vAuNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAuPos = position; vAuNor = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAuPos; varying vec3 vAuNor;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${SHOP_GLSL}`);
  };
  m.customProgramCacheKey = () => `${key()}|aupark-shops`;
}

/** The Aupark and Osloboditelov models as groups in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildAupark(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'aupark-district';
  for (const id of Object.keys(ORIGIN) as Id[]) {
    const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.[id];
    if (!glb) continue;
    const g = new THREE.Group(); g.name = id; g.position.set(ORIGIN[id].x, 0, ORIGIN[id].z);
    const lod = model(glb, id, LOD_DIST[id]);
    lod.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; m.userData.envScale = ENV_SCALE[m.name] ?? 1; if (m.name === 'aupark_atlas') litShops(m); } }); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  }
  return root;
}
