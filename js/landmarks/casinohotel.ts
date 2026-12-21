// The casino building and the hotel tower on Hlavna street, opposite Aupark (S0008 03). Modelled in Blender on their OpenStreetMap footprints
// (scripts/blender/casino-hotel.py; data (c) OpenStreetMap contributors, ODbL). One GLB with its origin at ORIGIN in the city frame, rotation 0, y = 0 is the ground.
// The footprints (`casino-hotel`, `casino-hotel-tower`, `casino-canopy`) are plain data in js/core/landmark-sites.ts, so the placement plan drops the OSM buildings under them
// and keeps trees, props, people and cars off them. A missing GLB is skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

export const ORIGIN = { x: 209.4, z: 374.0 };
const HEIGHT: Record<string, number> = { 'casino-hotel': 11.3, 'casino-hotel-tower': 46, 'casino-canopy': 3.4 };
const LOD_DIST = [0, 220, 600];

/** The casino door on Hlavna (S0014 02), city frame, from scripts/blender/casino-hotel.py (`portal(w, 31.0, ...)`): the middle of the door on the shop wall
 * (the shop floor stands 1.2 m back from the glass facade above), the wall's outward normal, and the size of the opening inside the portal frame. */
export const DOOR = { x: 181.544, z: 381.086, nx: -0.89539, nz: 0.44528, half: 2.15, y0: 0.09, y1: 2.6, front: 0.42 };
/** Clipping planes (world frame) that cut the doorway out of the model while the camera walks in (js/casino-entry.ts moves them). They clip only their
 * intersection; at rest one plane faces everything, so nothing is cut. Set on the materials when the model is built, so moving them never recompiles a shader. */
export const DOOR_CLIP: THREE.Plane[] = Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6));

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
  const lod = model(glb, 'casinohotel', LOD_DIST); g.add(lod);
  lod.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.clippingPlanes = DOOR_CLIP; m.clipIntersection = true; if (m.name === 'casinohotel_sheet') m.userData.envScale = 2.4; } }); g.userData.tris = lod.userData.tris; root.add(g);
  return root;
}
