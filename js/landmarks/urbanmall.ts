// The Urban shopping centre on Hlavna (S0008 09). Modelled in Blender on its OpenStreetMap footprint (way 25720725; scripts/blender/urban-mall.py; data (c) OpenStreetMap contributors, ODbL).
// One GLB with its origin at ORIGIN in the city frame, rotation 0, y = 0 is the ground. It lies outside every plot, so only the far city and the corridor show it.
// The footprint (`urban-mall`) is plain data in js/core/landmark-sites.ts. A missing GLB is skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

export const ORIGIN = { x: -96.0, z: -498.0 };
const HEIGHT: Record<string, number> = { 'urban-mall': 20.5 };
const LOD_DIST = [0, 250, 600];

/** OSM ways replaced by the model. Kept: 48358532, 960171212 (east), 48358562, 1254646052 (south) and the pedestrian way 960856440. */
export const FAR_IDS = [25720725];

/** Circles (city frame) the procedural middle ring keeps clear (far trees and middle-ring clutter). */
export const clearance = [{ x: -96, z: -498, r: 48 }];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return Object.keys(HEIGHT).filter((k) => rings[k]).map((k) => ({ id: k, ring: rings[k], h: HEIGHT[k] }));
}

/** The model as a group in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildUrbanMall(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'urbanmall-district';
  const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.['urban-mall'];
  if (!glb) return root;
  const g = new THREE.Group(); g.name = 'urban-mall'; g.position.set(ORIGIN.x, 0, ORIGIN.z);
  const lod = model(glb, 'urban-mall', LOD_DIST); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  return root;
}
