// Heights of the flat ground layers of a near ring, in metres above the ground (plain numbers, so the simulation core and its tests can read them; js/near-ring.ts adds the plaza).
// Every layer a real step above the one below; a bike lane is at most `LEVEL_STEP` (js/core/geometry-audit.ts, 2 cm) above the carriageway it crosses (S0006 38).
export const LAYER_Y = { urban: 0.005, park: 0.015, square: 0.0175, water: 0.02, road: 0.03, lot: 0.034, bed: 0.038, path: 0.045, bike: 0.048, mark: 0.05, oldtrack: 0.052 };
