// DUETT I, DUETT II and the white CSOB Leasing building on Namestie osloboditelov, across the street from Aupark (S0020). Modelled in Blender on their
// OpenStreetMap footprints (ways 796273681, 698024849 and 50000824, the towers on the garage way 580124594,
// whose roof is the ground round them; scripts/blender/duett-csob.py; data (c) OpenStreetMap
// contributors, ODbL). One GLB with its origin at ORIGIN in the city frame, rotation 0, y = 0 is the ground. The footprints (`duett-1`, `duett-2`, `csob-leasing`)
// are plain data in js/core/landmark-sites.ts, so the placement plan drops the OSM buildings under them and keeps trees, props, people and cars off them.
// A missing GLB is skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

export const ORIGIN = { x: 495.0, z: 430.0 };
const HEIGHT: Record<string, number> = { 'duett-1': 36.5, 'duett-2': 36.5, 'csob-leasing': 16.5 };
const LOD_DIST = [0, 260, 650];
/** The street faces look north, away from the sun: the sky lights them more than the common level, so that the glass mirrors a bright sky and the frame reads slate, not black. */
const ENV_SCALE: Record<string, number> = { duettcsob_sheet: 4.2, duettcsob_atlas: 3, duettcsob_cglass: 3, duettcsob_tile: 1.6 };

/** OSM ways replaced by the model in the far city and the corridor: both towers, the garage under their plaza and the CSOB building. Kept: Herna/KLAS 50000748. */
export const FAR_IDS = [796273681, 698024849, 580124594, 50000824];

/** Circles (city frame) the procedural middle ring keeps clear (far trees and middle-ring clutter). */
export const clearance = [{ x: 543, z: 401, r: 45 }, { x: 416, z: 464, r: 40 }];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return Object.keys(HEIGHT).filter((k) => rings[k]).map((k) => ({ id: k, ring: rings[k], h: HEIGHT[k] }));
}

/** The model as a group in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildDuettCsob(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'duettcsob-district';
  const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.duettcsob;
  if (!glb) return root;
  const g = new THREE.Group(); g.name = 'duettcsob'; g.position.set(ORIGIN.x, 0, ORIGIN.z);
  const lod = model(glb, 'duettcsob', LOD_DIST);
  lod.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; m.userData.envScale = ENV_SCALE[m.name] ?? 1; } }); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  return root;
}
