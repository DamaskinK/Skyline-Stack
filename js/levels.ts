/*
 * File:    js/levels.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Data of the cities, districts and plots.
 */
// Level definitions: one data entry per city, ordered by city size. Pure data, no Three.js or DOM.
// Only Kosice is built (ADR 0005: Prague and Tokyo are out of the level list).
// Fields marked "placeholder" hold a stand-in until the ticket that owns them lands.

import type { Level } from './types.js';
import { campaign } from './campaign.js';
import { xmasDistrict } from './core/xmas-campaign.js';

export const LEVELS: Level[] = [
  {
    id: 'kosice', city: 'Kosice', country: 'Slovakia', order: 1, target: 20, built: true,
    buildingType: 'panel',
    site: { lat: 48.72100, lon: 21.25755 },
    weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 10, kind: 'rain' }],
    events: [],                                   // only listed events ever happen: 'lightning', 'quake', 'sandstormGust'
    dayArc: { start: 16.5, end: 20.5 },           // hours: late afternoon to just after sunset (sunset is 19.5 everywhere)
    grade: { gain: [1.04, 1.0, 0.95], lift: [0, 0.005, 0.02], contrast: 1.08, saturation: 1.1, vignette: 0.24 },   // warm, a little blue in the shadows
    palette: null,                                // placeholder
    track: null,                                  // placeholder
    landmarks: ['st-elisabeth', 'state-theatre', 'hlavna'],
    rings: { near: null, middle: null, far: null }, // placeholders
    // District mode (S0002): five plots from the outskirts panel estate to the cathedral. Sites are OpenStreetMap
    // open spaces (parking lots, a park), picked 2026-11-22 from Overpass queries. goal = residents that open the next city.
    district: {
      // S0009 02: every plot starts from the framing of the Terasa tutorial (same height, distance and pitch: camScale 1); only camYaw turns it to the landmark.
      // S0009 01: play order Terasa, Business centre, Kulturpark, Juzna trieda, Cathedral square; targets 12, 14, 16, 20, 22; rules rise to the last plots
      goal: 740,   // S0006 27: Juzna now has two landmarks in view (view bonus), so three plots reach 730; 740 keeps "no three plots, four can"
      plots: [
        { id: 'terasa', name: 'Terasa', site: { lat: 48.71309, lon: 21.23482 }, buildingType: 'panel', target: 12, require: {},
          windScale: 0.6, weather: [{ fromFloor: 0, kind: 'clear' }], landmarksInView: ['magistrat', 'trade-center', 'police', 'galeria'], camYaw: -95 },     // S0006 25: the lawn at the north end of the long panel block, at the junction of Trieda SNP and Toryska, across Toryska from the Magistrat (the Magistrat lies 157 m north-west); camera 0 looks north-north-east at the police, Trade Center (SIEMENS) and Galeria (camYaw turns the cameras: -95 puts camera 0 on bearing 35 degrees); old picks 48.71489 / 21.23433 (S0006 18), 48.7191 / 21.23475
        { id: 'hlavna-south', name: 'Business centre', site: { lat: 48.71611, lon: 21.25159 }, buildingType: 'office', target: 14, require: { maxLivesLost: 3 },
          windScale: 0.95, weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 12, kind: 'rain' }], landmarksInView: ['business-centre-kosice', 'business-centre-kosice-3', 'krajsky-sud', 'steel-arena'], camYaw: 195 },   // S0006 42: camYaw 195 puts camera 0 on bearing 326 degrees, Business Centre Kosice (172 m north-north-west) behind the tower; S0005 13: public surface car park (OSM way 37083604, zone T3) on Zizkova street, 55 m south of the Krajsky sud tram stop; Business Centre Kosice 85 m north, BCK III next door, the court 140 m north-west, Steel Arena 190 m south-west (id hlavna-south kept: saved progress and tests use it)
        { id: 'kulturpark', name: 'Kulturpark', site: { lat: 48.714199, lon: 21.257264 }, buildingType: 'hotel', target: 16, require: { maxLivesLost: 2 },
          windScale: 0.9, weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 9, kind: 'rain' }], landmarksInView: ['st-elisabeth'], camYaw: 120 },   // S0006 48: moved 5 m west and 33 m north to the free lawn east of the hall/square (64 m from canopy, 900 m2, clean audit); camYaw 120 and camScale 1.45 put camera 0 ESE looking WNW so the canopy sits clear right of the crane at floor 0..20. S0006 44: moved to the lawn east of the barracks block; S0006 33: 650 m2; cathedral 600 m north
        { id: 'juzna', name: 'Juzna trieda', site: { lat: 48.71619, lon: 21.26157 }, buildingType: 'panel', target: 20, require: { maxLivesLost: 2, minPerfectShare: 0.2 },
          windScale: 0.7, weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 8, kind: 'rain' }], landmarksInView: ['osloboditelov', 'aupark'], camYaw: -125 },   // S0006 27: moved to the free lot at the start of Juzna trieda by Namestie osloboditelov (900 m2); camYaw -125 and camScale 1.25 look north past the tower with the monument on the left and Aupark + tower on the right
        { id: 'cathedral', name: 'Cathedral square', site: { lat: 48.720964, lon: 21.257632 }, buildingType: 'deco', target: 22, require: { minPerfectShare: 0.3 },
          windScale: 1.0, weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 12, kind: 'rain' }], landmarksInView: ['st-elisabeth', 'state-theatre', 'hlavna'] },   // S0006 33: moved 6 m east and 4 m south of the city origin 48.72100 / 21.25755 so the site is 700 m2 (it was 242)
      ],
    },
  },
];

// S0012 01: in the Christmas campaign the five plots of Kosice have the Christmas targets and star rules (decided at page load, see js/campaign.ts).
if (campaign === 'xmas') { const k = LEVELS[0]; if (k.district) k.district = xmasDistrict(k.district); }

export const levelById = (id: string): Level | null => LEVELS.find((l) => l.id === id) || null;
export const nextLevel = (id: string): Level | null => { const l = levelById(id); return l ? l.order == null ? null : LEVELS.find((x) => x.order === l.order! + 1) || null : null; };

// Newtown: the original fictional city of the first version, a seventh city outside the world map, open from the start.
// Not part of LEVELS (order, nextLevel and the world map stay six real cities). Plot sites are {x, z} metres on its
// procedural grid (origin = plaza, x east, z south; roads run along x = +-44 and z = +-44). The last plot is the plaza,
// where Endless also runs. `landmarks` are our own invented designs (js/landmarks/newtown.js); the same sites keep the
// procedural blocks away from them.
export const NEWTOWN: Level = {
  id: 'newtown', city: 'Newtown', country: 'Fiction', fictional: true, openFromStart: true, built: true,
  buildingType: 'panel', target: 20, site: { x: 0, z: 0 },
  weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 10, kind: 'rain' }], events: [],
  dayArc: { start: 16.5, end: 20.5 },
  grade: { gain: [1.0, 1.0, 1.0], contrast: 1.05, saturation: 1.05 },
  landmarks: [
    { id: 'clock-tower', name: 'Meridian Clock Tower', x: -72, z: -62, r: 16 },
    { id: 'lantern-bridge', name: 'Lantern Bridge', x: 44, z: -112, r: 20 },
  ],
  district: {
    goal: 800,
    plots: [
      { id: 'edge', name: 'Edge estate', site: { x: -190, z: 150 }, buildingType: 'panel', target: 12, require: {}, windScale: 0.8, weather: [{ fromFloor: 0, kind: 'clear' }], landmarksInView: [] },
      { id: 'park-row', name: 'Park row', site: { x: 150, z: 125 }, buildingType: 'panel', target: 15, require: {}, windScale: 0.9, weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 8, kind: 'rain' }], landmarksInView: [] },
      { id: 'outer-ring', name: 'Outer ring', site: { x: -115, z: -85 }, buildingType: 'hotel', target: 18, require: { maxLivesLost: 2 }, windScale: 1.0, weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 9, kind: 'rain' }], landmarksInView: ['clock-tower'] },
      { id: 'inner-ring', name: 'Inner ring', site: { x: 85, z: -80 }, buildingType: 'office', target: 22, require: { maxLivesLost: 2 }, windScale: 1.1, weather: [{ fromFloor: 0, kind: 'rain' }, { fromFloor: 12, kind: 'clear' }], landmarksInView: ['lantern-bridge', 'clock-tower'] },
      { id: 'plaza', name: 'Plaza', site: { x: 0, z: 0 }, buildingType: 'glass', target: 26, require: { minPerfectShare: 0.4 }, windScale: 1.25, weather: [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 10, kind: 'rain' }, { fromFloor: 18, kind: 'rain' }], landmarksInView: ['clock-tower', 'lantern-bridge'] },
    ],
  },
};

// Every city that has a district: the six real ones and Newtown.
export const DISTRICT_CITIES: Level[] = [...LEVELS.filter((l) => l.district), NEWTOWN];
export const cityById = (id: string): Level | null => DISTRICT_CITIES.find((c) => c.id === id) || levelById(id);
