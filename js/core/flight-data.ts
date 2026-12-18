// Where the cinematic flights go (S0006 05): the real route between two plots and the points of interest of each plot, as plain data in the frame of the city
// (x east, z south, metres from the city site = the Cathedral square plot). Pure data, so the same flight is built every time and it can be tested.
// Story order (S0009 01): Terasa -> Business centre -> Kulturpark -> Juzna -> Cathedral. A route is the street the camera glides along (Laborecka and Sturova run west-east
// through the whole town, Zizkova, Tajovskeho, Timonova, Bocna and Alzbetina climb to the old town); waypoints were read off the OpenStreetMap extracts of the plots.
import type { Poi } from './flight-path.js';

export interface Waypoint { x: number; z: number; name?: string; spur?: boolean }   // spur: a detour into a plot, flown only when the route ends there or starts there
export const STORY_ORDER = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];

// One leg joins two plots that follow each other in the story order, listed from the first plot to the next one. `name` starts a named stretch (a shot of the flight).
const LEGS: Waypoint[][] = [
  [{ x: -1607, z: 880, name: 'Trieda SNP' }, { x: -1622, z: 818 }, { x: -1634, z: 767 }, { x: -1663, z: 643, name: 'Laborecka' }, { x: -1590, z: 622 }, { x: -1412, z: 583 }, { x: -1215, z: 556 }, { x: -985, z: 563, name: 'Sturova' }, { x: -850, z: 552 }, { x: -740, z: 541 }, { x: -650, z: 530 }, { x: -540, z: 522 }, { x: -440, z: 540, spur: true }],   // Terasa -> Business centre: north along Trieda SNP, east along Laborecka and Sturova to the business centre
  [{ x: -440, z: 540, spur: true }, { x: -300, z: 500 }, { x: -170, z: 515, name: 'Sturova' }, { x: -90, z: 585, spur: true }],                                                                                                   // Business centre -> Kulturpark: east along Sturova, south into the park
  [{ x: -100, z: 600, name: 'Zborovska', spur: true }, { x: -175, z: 520, name: 'Sturova' }, { x: 40, z: 515 }, { x: 225, z: 508 }, { x: 255, z: 545, spur: true }],                              // Kulturpark -> Juzna: back onto Sturova, east to Namestie osloboditelov and the start of Juzna trieda
  [{ x: 255, z: 545, spur: true }, { x: 225, z: 508, name: 'Sturova' }, { x: 40, z: 515 }, { x: -175, z: 520 }, { x: -300, z: 500 }, { x: -190, z: 480, name: 'Tajovskeho' }, { x: -210, z: 330 }, { x: -120, z: 312, name: 'Timonova' }, { x: -48, z: 300, name: 'Bocna' }, { x: -70, z: 170 }, { x: -20, z: 120, name: 'Alzbetina' }],   // Juzna -> Cathedral: west along Sturova, then Tajovskeho, Timonova, Bocna and Alzbetina to the old town
];
const leg = (from: number, to: number): Waypoint[] => {
  const out: Waypoint[] = [], up = to > from;
  for (let i = up ? from : from - 1; up ? i < to : i >= to; i += up ? 1 : -1) out.push(...(up ? LEGS[i] : [...LEGS[i]].reverse()));
  return out;
};
/** The waypoints of the street route from plot `from` to plot `to` of the story order (a stretch in the other direction runs the legs backwards), or [] when either is not a Kosice plot or both are the same. */
export function flightRoute(from: string | null, to: string): Waypoint[] {
  const a = from === null ? STORY_ORDER.length - 1 : STORY_ORDER.indexOf(from), b = STORY_ORDER.indexOf(to);   // a first entry comes over the old town: the cathedral side of the city
  if (a < 0 || b < 0 || a === b) return [];
  const route = leg(a, b).filter((w, i, all) => !w.spur || i === 0 || i === all.length - 1);   // passing a plot on the way: skip its spur
  return route.filter((w, i) => !i || w.x !== route[i - 1].x || w.z !== route[i - 1].z);
}

// The points of interest of each plot, in the order the camera shows them on arrival. h = height of the look-at point, dist = how far the camera passes (m), up = its height over the ground.
export const POIS: Record<string, Poi[]> = {
  terasa: [
    { id: 'galeria', x: -1423, z: 673, h: 14, dist: 150, up: 55 },
    { id: 'trade-center', x: -1564, z: 678, h: 20, dist: 105, up: 52 },   // the SIEMENS tower
    { id: 'magistrat', x: -1767, z: 759, h: 14, dist: 120, up: 52 },
  ],
  juzna: [
    { id: 'osloboditelov', x: 229, z: 464, h: 6, dist: 110, up: 48 },
    { id: 'aupark', x: 390, z: 365, h: 16, dist: 145, up: 55 },
  ],
  kulturpark: [
    { id: 'kulturpark-charlie', x: -158, z: 792, h: 12, dist: 95, up: 48 },   // the old barracks
    { id: 'kulturpark-court', x: -123, z: 744, h: 3, dist: 80, up: 46 },
  ],
  'hlavna-south': [
    { id: 'business-centre-kosice', x: -537, z: 403, h: 30, dist: 135, up: 62 },
    { id: 'krajsky-sud', x: -660, z: 423, h: 16, dist: 150, up: 58 },
    { id: 'steel-arena', x: -700, z: 653, h: 14, dist: 150, up: 52 },
  ],
  cathedral: [
    { id: 'st-elisabeth', x: 47, z: 81, h: 30, dist: 125, up: 58 },
    { id: 'fountain', x: 5, z: -20, h: 4, dist: 70, up: 40 },
    { id: 'state-theatre', x: -14, z: -82, h: 16, dist: 110, up: 50 },
  ],
};
