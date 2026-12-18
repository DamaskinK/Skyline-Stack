// The Dargov department store at the south end of Hlavna (S0008 04). Modelled in Blender on its OpenStreetMap footprint (way 48286789; scripts/blender/dargov.py; data (c) OpenStreetMap contributors, ODbL).
// One GLB with its origin at ORIGIN in the city frame, rotation 0, y = 0 is the ground. The footprints (`dargov`, `dargov-arcade`) are plain data in js/core/landmark-sites.ts,
// so the placement plan drops the OSM building under them and keeps trees, props, people and cars off them. A missing GLB is skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

export const ORIGIN = { x: 92.0, z: 440.0 };
const HEIGHT: Record<string, number> = { 'dargov': 20.4, 'dargov-arcade': 4.4 };
const LOD_DIST = [0, 300, 700];

/** OSM ways replaced by the model in the far city and the corridor. Kept: the neighbours 48286788, 48286894, 48286895 and the garages 1020821308. */
export const FAR_IDS = [48286789];

/** Circles (city frame) the procedural middle ring keeps clear (far trees and middle-ring clutter). */
export const clearance = [{ x: 92, z: 440, r: 60 }];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return Object.keys(HEIGHT).filter((k) => rings[k]).map((k) => ({ id: k, ring: rings[k], h: HEIGHT[k] }));
}

/** The model as a group in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildDargov(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'dargov-district';
  const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.dargov;
  if (!glb) return root;
  const g = new THREE.Group(); g.name = 'dargov'; g.position.set(ORIGIN.x, 0, ORIGIN.z);
  const lod = model(glb, 'dargov', LOD_DIST); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  return root;
}
