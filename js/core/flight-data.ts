// Where the cinematic flights go (S0006 05): the real route between two plots and the points of interest of each plot, as plain data in the frame of the city
// (x east, z south, metres from the city site = the Cathedral square plot). Pure data, so the same flight is built every time and it can be tested.
// Story order (S0009 01): Terasa -> Business centre -> Kulturpark -> Juzna -> Cathedral. Each plot also has its own dedicated local scenic approach used on first entry
// or map/menu start so every flight showcases that plot's actual buildings, streets, transit stops, traffic and pedestrians (never starting from the Cathedral unless flying to it).
import type { Poi } from './flight-path.js';

export interface Waypoint { x: number; z: number; name?: string; spur?: boolean }   // spur: a detour into a plot, flown only when the route ends there or starts there
export const STORY_ORDER = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];

// Dedicated local scenic approach for each plot when entering from the menu / district map (from === null): sweeps past that plot's real landmarks, avenues, stops and people.
export const LOCAL_APPROACH: Record<string, Waypoint[]> = {
  terasa: [
    { x: -1350, z: 775, name: 'Toryska' },
    { x: -1510, z: 815, name: 'Trieda SNP' },
    { x: -1615, z: 905, name: 'Trieda SNP' },
    { x: -1745, z: 1020 },
  ],
  'hlavna-south': [
    { x: -740, z: 835, name: 'Nerudova' },
    { x: -685, z: 745, name: 'Sturova' },
    { x: -520, z: 695, name: 'Sturova' },
    { x: -365, z: 685 },
  ],
  kulturpark: [
    { x: 185, z: 525, name: 'Sturova' },
    { x: 65, z: 545, name: 'Sturova' },
    { x: 105, z: 630, name: 'Zizkova' },
    { x: 135, z: 695 },
  ],
  juzna: [
    { x: 25, z: 515, name: 'Sturova' },
    { x: 165, z: 510, name: 'Namestie osloboditelov' },
    { x: 255, z: 590, name: 'Juzna trieda' },
    { x: 278, z: 680 },
  ],
  cathedral: [
    { x: -65, z: -255, name: 'Hlavna' },
    { x: -105, z: -180, name: 'Hlavna' },
    { x: -120, z: -105 },
  ],
};

// One leg joins two plots that follow each other in the story order, listed from the first plot to the next one. `name` starts a named stretch (a shot of the flight).
const LEGS: Waypoint[][] = [
  // Terasa -> Business centre: north along Trieda SNP, east along Laborecka and Sturova, sweeping past Steel Arena and Sturova into the business centre
  [
    { x: -1607, z: 880, name: 'Trieda SNP' }, { x: -1622, z: 818 }, { x: -1634, z: 767 }, { x: -1663, z: 643, name: 'Laborecka' },
    { x: -1590, z: 622 }, { x: -1412, z: 583 }, { x: -1215, z: 556 }, { x: -985, z: 563, name: 'Sturova' },
    { x: -850, z: 552, name: 'Sturova' }, { x: -740, z: 560, name: 'Sturova' }, { x: -625, z: 640, name: 'Zizkova' },
    { x: -495, z: 670, spur: true }, { x: -380, z: 685, spur: true },
  ],
  // Business centre -> Kulturpark: east along Sturova past the tramway, curving south into Kulturpark
  [
    { x: -440, z: 540, spur: true }, { x: -300, z: 515, name: 'Sturova' }, { x: -170, z: 520, name: 'Sturova' },
    { x: -55, z: 560, name: 'Zizkova', spur: true }, { x: 65, z: 635, spur: true }, { x: 120, z: 685, spur: true },
  ],
  // Kulturpark -> Juzna: north out of the park to Sturova, east past Dargov, Casino Hotel & bus corridor, south onto Juzna trieda
  [
    { x: -30, z: 665, name: 'Mlynarska', spur: true }, { x: 35, z: 520, name: 'Sturova' },
    { x: 165, z: 512, name: 'Namestie osloboditelov' }, { x: 255, z: 590, name: 'Juzna trieda', spur: true },
    { x: 278, z: 680, spur: true },
  ],
  // Juzna -> Cathedral: west along Sturova, north via Tajovskeho, Timonova and Masiarska to Hlavna and the cathedral approach
  [
    { x: 255, z: 545, spur: true }, { x: 225, z: 508, name: 'Sturova' }, { x: 40, z: 515 },
    { x: -175, z: 520 }, { x: -210, z: 440, name: 'Tajovskeho' }, { x: -180, z: 300, name: 'Timonova' },
    { x: -155, z: 140, name: 'Masiarska' }, { x: -150, z: -20, name: 'Hlavna' }, { x: -120, z: -105, spur: true },
  ],
];

const leg = (from: number, to: number): Waypoint[] => {
  const out: Waypoint[] = [], up = to > from;
  for (let i = up ? from : from - 1; up ? i < to : i >= to; i += up ? 1 : -1) out.push(...(up ? LEGS[i] : [...LEGS[i]].reverse()));
  return out;
};

/** The waypoints of the street route from plot `from` to plot `to` of the story order (or `to`'s own local scenic approach when `from === null`), or [] when unknown or same plot. */
export function flightRoute(from: string | null, to: string): Waypoint[] {
  const b = STORY_ORDER.indexOf(to);
  if (b < 0) return [];
  if (from === null) return (LOCAL_APPROACH[to] ?? []).map((w) => ({ ...w }));
  const a = STORY_ORDER.indexOf(from);
  if (a < 0 || a === b) return [];
  const raw = leg(a, b);
  // Keep spurs at the very start or end of the assembled trip (so intermediate plots' spurs are skipped when passing by).
  let firstNonSpur = raw.findIndex((w) => !w.spur);
  let lastNonSpur = raw.length - 1;
  while (lastNonSpur >= 0 && raw[lastNonSpur].spur) lastNonSpur--;
  if (firstNonSpur < 0) firstNonSpur = 0;
  const route = raw.filter((w, i) => !w.spur || i < firstNonSpur || i > lastNonSpur);
  return route.filter((w, i) => !i || w.x !== route[i - 1].x || w.z !== route[i - 1].z);
}

// The points of interest of each plot, in the order the camera shows them on arrival. h = height of the look-at point, dist = how far the camera passes (m), up = its height over the ground.
export const POIS: Record<string, Poi[]> = {
  terasa: [
    { id: 'galeria', x: -1418, z: 663, h: 14, dist: 120, up: 46 },         // OC Galeria mall & plaza
    { id: 'trieda-snp', x: -1625, z: 795, h: 6, dist: 95, up: 42 },        // Trieda SNP boulevard, tramway, stops & people
    { id: 'trade-center', x: -1564, z: 678, h: 18, dist: 105, up: 46 },    // Trade Center Kosice (SIEMENS)
  ],
  'hlavna-south': [
    { id: 'steel-arena', x: -698, z: 655, h: 14, dist: 120, up: 46 },      // Steel Arena
    { id: 'sturova-ave', x: -560, z: 515, h: 6, dist: 95, up: 44 },        // Sturova Avenue traffic, trams & Krajsky sud stops
    { id: 'business-centre-kosice', x: -530, z: 425, h: 24, dist: 125, up: 54 }, // Business Centre Kosice
  ],
  kulturpark: [
    { id: 'sturova-zizkova', x: -135, z: 520, h: 6, dist: 95, up: 44 },    // Sturova / Zizkova transit approach
    { id: 'kulturpark-charlie', x: -140, z: 780, h: 12, dist: 95, up: 44 }, // Kulturpark pavilions & barracks
    { id: 'kulturpark-court', x: -95, z: 744, h: 5, dist: 85, up: 42 },    // Kulturpark courtyard, tie canopy, court & people
  ],
  juzna: [
    { id: 'dargov-casino', x: 168, z: 405, h: 14, dist: 110, up: 46 },     // Dargov & Casino Hotel + one-way bus corridor & stops
    { id: 'aupark', x: 345, z: 395, h: 15, dist: 120, up: 48 },            // Aupark canopy, plaza & tower
    { id: 'osloboditelov', x: 230, z: 463, h: 8, dist: 100, up: 44 },      // Liberators' Monument & square
  ],
  cathedral: [
    { id: 'state-theatre', x: -15, z: -80, h: 12, dist: 95, up: 44 },      // State Theatre
    { id: 'fountain', x: 4, z: -21, h: 4, dist: 80, up: 38 },              // Singing Fountain & Hlavna promenade
    { id: 'st-elisabeth', x: 56, z: 82, h: 26, dist: 120, up: 52 },        // Cathedral of St. Elisabeth
  ],
};
