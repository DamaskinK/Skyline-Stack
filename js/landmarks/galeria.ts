// OC Galeria and the civic centre on Trieda SNP (S0006 09 and 18): the mall with its plaza and parking house, its surface car park and pylon, Trade Center Kosice
// (the SIEMENS office), the police building next to it and the Magistrat (city hall) with its terrace and square. Modelled in Blender on their OpenStreetMap
// footprints (scripts/blender/galeria.py and civic.py; data (c) OpenStreetMap contributors, ODbL).
// Frame: the city frame of js/landmarks (x east, z south, metres from the Kosice site); every GLB has its origin at ORIGIN[id] and no rotation, y = 0 is the
// ground at that origin. The footprints (hulls and keep-clear polygons) are plain data in js/core/landmark-sites.ts, so the placement plan keeps trees, benches,
// cars, walkers and streets off them and drops the generic houses on the same footprints. Missing GLBs are skipped.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';

type Id = 'galeria' | 'galerialot' | 'tradecenter' | 'police' | 'magistrat';
export const ORIGIN: Record<Id, { x: number; z: number }> = {
  galeria: { x: -1430, z: 690 }, galerialot: { x: -1430, z: 690 },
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
  return (Object.keys(ORIGIN) as Id[]).filter((id) => rings[FOOT[id]]).map((id) => ({ id: NAME[id], ring: rings[FOOT[id]], h: HEIGHT[id] }));
}

/** The five models as groups in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). */
export function buildGaleria(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'civic-centre';
  for (const id of Object.keys(ORIGIN) as Id[]) {
    const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.[id];
    if (!glb) continue;
    const g = new THREE.Group(); g.name = NAME[id]; g.position.set(ORIGIN[id].x, 0, ORIGIN[id].z);
    const lod = model(glb, id, LOD_DIST[id]); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  }
  return root;
}
