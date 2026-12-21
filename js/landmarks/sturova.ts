// Business district round Sturova / Moldavska / Nerudova (S0005 13): Business Centre Kosice, the Regional Court (Krajsky sud), Steel Arena and
// Business Centre Kosice III, modelled in Blender on their OpenStreetMap footprints (scripts/blender/sturova.py, assets bck / court / arena / bck3).
// Frame: the city frame of js/landmarks (x east, z south, metres from the Kosice site); every GLB has its origin at ORIGIN[id] and no rotation.
// The footprints (OSM outlines shrunk 0.6 m so the neighbours that touch them stay) are added to the landmark hulls of js/core/landmark-sites.ts at
// load: a plot extract drops the OSM buildings they cover (the generic kit houses) and keeps trees, cars and streets off them.
import * as THREE from 'three';
import type { LevelAssets } from '../types.js';
import { KOSICE_LANDMARKS } from '../core/landmark-sites.js';

type Id = 'bck' | 'court' | 'arena' | 'bck3';
export const ORIGIN: Record<Id, { x: number; z: number }> = { bck: { x: -530, z: 425 }, court: { x: -650, z: 440 }, arena: { x: -698, z: 655 }, bck3: { x: -583, z: 572 } };
const NAME: Record<Id, string> = { bck: 'business-centre-kosice', court: 'krajsky-sud', arena: 'steel-arena', bck3: 'business-centre-kosice-3' };
const HEIGHT: Record<Id, number> = { bck: 51, court: 32, arena: 32, bck3: 41 };
// OSM ways 1254828923 + 303996256 (BCK), 52011574 (court), 50178304 (arena), 698024848 (BCK III); data (c) OpenStreetMap contributors, ODbL
const RINGS: Record<Id, number[][]> = {
  bck: [[-546.4, 426.9, -558.6, 388.3, -527.5, 378.4, -515.1, 415.1, -525.5, 418.5, -526.0, 417.0, -528.9, 418.0, -531.9, 421.8, -534.8, 419.8, -537.8, 420.9, -536.9, 424.0], [-518.1, 417.3, -516.2, 423.3, -501.9, 418.7, -495.4, 448.8, -508.9, 447.7, -511.2, 446.3, -533.2, 453.2, -537.3, 461.5, -552.2, 466.2, -561.1, 437.6, -544.7, 432.3, -546.1, 428.1, -535.4, 424.8, -536.4, 421.6, -534.9, 421.1, -529.7, 422.8, -528.1, 419.0, -526.7, 418.5, -526.3, 420.0]],
  court: [[-633.0, 436.7, -629.2, 448.1, -623.0, 445.7, -623.3, 446.2, -623.7, 445.9, -621.4, 445.2, -621.7, 444.5, -619.7, 443.7, -619.5, 444.4, -617.5, 443.9, -617.7, 444.3, -618.0, 444.0, -611.3, 441.7, -615.4, 429.4, -621.2, 431.3, -639.3, 377.5, -637.7, 377.1, -638.9, 373.4, -640.0, 373.7, -647.5, 351.7, -633.0, 346.9, -620.0, 386.2, -623.6, 387.8, -622.5, 391.4, -616.1, 389.2, -612.6, 400.0, -613.3, 400.2, -593.2, 460.5, -627.0, 471.9, -628.3, 468.2, -646.4, 474.2, -641.5, 489.1, -657.8, 494.5, -659.6, 489.1, -658.1, 488.7, -660.1, 482.7, -696.0, 494.8, -697.4, 489.2, -700.4, 489.9, -699.3, 494.2, -702.2, 495.1, -704.1, 491.0, -706.1, 491.7, -704.2, 497.4, -707.9, 498.6, -709.7, 492.8, -720.9, 496.7, -726.4, 480.3, -715.7, 476.7, -714.9, 479.1, -716.5, 479.5, -715.4, 482.9, -643.8, 459.2, -649.3, 442.2]],
  arena: [[-657.4, 620.7, -679.4, 714.9, -738.3, 700.9, -740.2, 709.3, -742.7, 708.8, -739.9, 697.4, -736.3, 698.3, -711.4, 591.7, -664.9, 602.7, -668.3, 618.2],
    [-664.2, 602.3, -667.6, 617.8, -656.7, 620.3, -649.8, 621.8, -646.3, 606.5, -658.2, 603.7], [-707.7, 591.9, -685.7, 597.2, -664.2, 602.3, -663.7, 600.3, -685.1, 595.3, -707.3, 590.1]],   // S0023: its stair annex and entrance roof, separate OSM buildings that stood as houses
  bck3: [[-539.3, 586.0, -543.3, 586.7, -539.5, 610.0, -601.8, 620.6, -606.4, 593.0, -609.8, 593.6, -609.5, 595.4, -611.7, 595.8, -612.1, 594.0, -622.4, 595.7, -624.6, 582.8, -622.0, 582.4, -627.4, 550.8, -549.8, 523.6]],
};
/** S0023: the painted glass and the cladding mirror more of the sky than the common level, as in js/landmarks/duettcsob.ts, so that they do not read black. */
const ENV_SCALE: Record<string, number> = { bck_glass: 2.3, bck_lens: 2.4, bck3_glass: 3.2, bck3_atlas: 1.25, court_win: 2.6 };
const LOD_DIST: Record<Id, number[]> = { bck: [0, 230, 560], court: [0, 210, 500], arena: [0, 230, 520], bck3: [0, 210, 500] };

for (const id of Object.keys(RINGS) as Id[]) RINGS[id].forEach((r, i) => { KOSICE_LANDMARKS[`${NAME[id]}${i ? '-' + i : ''}`] = r; });

/** Circles (city frame) the procedural middle ring keeps clear. */
export const clearance = [{ x: -530, z: 425, r: 62 }, { x: -650, z: 440, r: 92 }, { x: -698, z: 655, r: 76 }, { x: -583, z: 572, r: 62 }];

/** For the far ring (ticket 05): footprints and heights in the city frame; it should drop its own OSM buildings that touch these rings. */
export function landmarkFootprints(): { id: string; ring: number[]; h: number }[] {
  return (Object.keys(RINGS) as Id[]).flatMap((id) => RINGS[id].map((ring) => ({ id: NAME[id], ring, h: HEIGHT[id] })));
}

/** The four models as groups in the city frame (`model` turns a GLB into a THREE.LOD, js/landmarks/kosice.ts). Missing GLBs are skipped. */
export function buildSturova(assets: LevelAssets | undefined, model: (src: THREE.Object3D, id: string, dist: number[]) => THREE.LOD): THREE.Group {
  const root = new THREE.Group(); root.name = 'sturova';
  for (const id of Object.keys(ORIGIN) as Id[]) {
    const glb = (assets as Record<string, THREE.Object3D | undefined> | undefined)?.[id];
    if (!glb) continue;
    const g = new THREE.Group(); g.name = NAME[id]; g.position.set(ORIGIN[id].x, 0, ORIGIN[id].z);
    const lod = model(glb, id, LOD_DIST[id]);
    lod.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; m.userData.envScale = ENV_SCALE[m.name] ?? 1; } }); g.add(lod); g.userData.tris = lod.userData.tris; root.add(g);
  }
  return root;
}
