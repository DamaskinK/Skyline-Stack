// Heights of the flat ground layers of a near ring, in metres above the ground (plain numbers, so the simulation core and its tests can read them; js/near-ring.ts adds the plaza).
// Every layer a real step above the one below; a bike lane is at most `LEVEL_STEP` (js/core/geometry-audit.ts, 2 cm) above the carriageway it crosses (S0006 38).
// S0029: footways lie over the car parks and UNDER the carriageways, so a pavement meets a street exactly at the street's edge.
export const LAYER_Y = { urban: 0.005, court: 0.0075, park: 0.01, water: 0.013, square: 0.016, lot: 0.02, path: 0.025, road: 0.03, bed: 0.038, bike: 0.048, mark: 0.05, oldtrack: 0.052 };
