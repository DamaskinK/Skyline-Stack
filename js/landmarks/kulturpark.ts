// Kulturpark (S0006 10): the old barracks park of Kosice (OpenStreetMap way 52314204) as one Blender model, scripts/blender/kulturpark.py: Charlie (the white barracks),
// the Delta and November halls, the Uniform pavilion, the basketball court, wooden decks, gravel beds, the OSM benches, concrete seat blocks, young trees and the fences
// (data (c) OpenStreetMap contributors, ODbL). Frame: the city frame of js/landmarks (x east, z south, metres from the Kosice site); the GLB has its origin at ORIGIN and no rotation.
// The footprints (hulls of the four buildings and the court) are plain data in js/core/landmark-sites.ts, so the plan drops the OSM buildings under them and keeps grass, cars and
// streets off them; the park outline (KULTURPARK_OUTLINE) keeps the plan's own trees, benches and furniture out, because the model carries them. A missing GLB is skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

export const ORIGIN = { x: -100, z: 760 };
const HEIGHT: Record<string, number> = { 'kulturpark-charlie': 23, 'kulturpark-delta': 7.5, 'kulturpark-november': 7.5, 'kulturpark-uniform': 4.5, 'kulturpark-court': 3.3 };
const LOD_DIST = [0, 120, 350];     // LOD0 within 120 m, LOD1 to 350 m, LOD2 beyond

/** Circles (city frame) the procedural middle ring keeps clear: the park with its barracks, halls and court. */
export const clearance = [{ x: -100, z: 760, r: 90 }];

/** For the far ring: footprints and heights in the city frame; it drops its own OSM buildings that touch these rings. */
export function landmarkFootprints(rings: Record<string, number[]>): { id: string; ring: number[]; h: number }[] {
  return Object.keys(HEIGHT).filter((k) => rings[k]).map((k) => ({ id: k, ring: rings[k], h: HEIGHT[k] }));
}

/** The model as a group in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildKulturpark(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group | null {
  const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.kulturpark;
  if (!glb) return null;
  const g = new THREE.Group(); g.name = 'kulturpark'; g.position.set(ORIGIN.x, 0, ORIGIN.z);
  const lod = model(glb, 'kulturpark', LOD_DIST); g.add(lod); g.userData.tris = lod.userData.tris;
  return g;
}
