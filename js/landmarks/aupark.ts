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

/** The Aupark and Osloboditelov models as groups in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildAupark(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'aupark-district';
  for (const id of Object.keys(ORIGIN) as Id[]) {
    const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.[id];
    if (!glb) continue;
    const g = new THREE.Group(); g.name = id; g.position.set(ORIGIN[id].x, 0, ORIGIN[id].z);
    const lod = model(glb, id, LOD_DIST[id]);
    lod.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; m.userData.envScale = ENV_SCALE[m.name] ?? 1; } }); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  }
  return root;
}
