// The casino building and the hotel tower on Hlavna street, opposite Aupark (S0008 03). Modelled in Blender on their OpenStreetMap footprints
// (scripts/blender/casino-hotel.py; data (c) OpenStreetMap contributors, ODbL). One GLB with its origin at ORIGIN in the city frame, rotation 0, y = 0 is the ground.
// The footprints (`casino-hotel`, `casino-hotel-tower`, `casino-canopy`) are plain data in js/core/landmark-sites.ts, so the placement plan drops the OSM buildings under them
// and keeps trees, props, people and cars off them. A missing GLB is skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

export const ORIGIN = { x: 209.4, z: 374.0 };
const HEIGHT: Record<string, number> = { 'casino-hotel': 11.3, 'casino-hotel-tower': 46, 'casino-canopy': 3.4 };
const LOD_DIST = [0, 220, 600];

/** OSM ways replaced by the model in the far city and the corridor: the low part, the tower part and the entrance canopy. Kept: 48286993 (car park) and 556758956 (black glass building). */
export const FAR_IDS = [27037739, 578219579, 722982064];

/** Circles (city frame) the procedural middle ring keeps clear (far trees and middle-ring clutter). */
export const clearance = [{ x: 209, z: 374, r: 42 }];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return Object.keys(HEIGHT).filter((k) => rings[k]).map((k) => ({ id: k, ring: rings[k], h: HEIGHT[k] }));
}

/** The model as a group in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildCasinoHotel(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'casinohotel-district';
  const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.casinohotel;
  if (!glb) return root;
  const g = new THREE.Group(); g.name = 'casinohotel'; g.position.set(ORIGIN.x, 0, ORIGIN.z);
  const lod = model(glb, 'casinohotel', LOD_DIST); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  return root;
}
