/*
 * File:    js/config.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: All balance numbers and technical constants of the game.
 */
// All balance numbers live here. Difficulty presets scale a few of them at runtime.
import type { DrawKind, WeatherProfile, BlockKind, BlockType, Difficulty, DifficultyId, Weather, WeatherKind, WeatherCycle, AirLook, SoundLayer } from './types.js';

// Default camera offsets from the tower top, by camera mode (shared by the camera and the far-ring view clearing)
export const CAM_OFFSETS: [number, number, number][] = [[-22, 8, -19], [24, 5, 10], [0, 21, 10]];
/** A gameplay camera offset turned about the tower by the plot's `camYaw` (degrees, clockwise seen from above: the bearing the cameras look along grows by it). */
export const camOffset = (mode: number, yawDeg = 0, scale = 1): [number, number, number] => {
  const [x, y, z] = CAM_OFFSETS[mode], a = yawDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [(x * c - z * s) * scale, y * scale, (x * s + z * c) * scale];
};

/** Does the game camera of floor 0 (mode 0, 16:9) of a plot with this `camYaw` and `camScale` frame the street at (x, z)? As js/main.ts places it: the streets the player sees most, whatever the live camera does (S0007 08). */
export const gameFrame = (yawDeg = 0, scale = 1): ((x: number, z: number) => boolean) => {
  const [ox, oy, oz] = camOffset(0, yawDeg, scale), y = CFG.FOUND_H + 4.5 + oy, look = CFG.FOUND_H + 9, l = Math.hypot(ox, y - look, oz), h = Math.hypot(ox, oz), tan = Math.tan(27 * Math.PI / 180);
  const f = [-ox / l, (look - y) / l, -oz / l], r = [oz / h, -ox / h], u = [-r[1] * f[1], r[1] * f[0] - r[0] * f[2], r[0] * f[1]];       // forward, right (x, z), up (its sign does not matter)
  return (x, z) => {
    const dx = x - ox, dy = 1 - y, dz = z - oz, w = dx * f[0] + dy * f[1] + dz * f[2];
    return w > 0.1 && Math.hypot(dx, dy, dz) < 320 && Math.abs(dx * r[0] + dz * r[1]) < w * tan * 16 / 9 && Math.abs(dx * u[0] + dy * u[1] + dz * u[2]) < w * tan;
  };
};

export const CFG = {
  W: 4, D: 4, H: 2.8, FOUND_H: 2.4, G: 30, DT: 1 / 120,
  METERS_PER_FLOOR: 3.2,
  dropGap: 3.5, ropeLen: 17,
  perfect: 0.08, good: 0.25, risky: 0.5,          // fractions of block width
  lives: 3, collapseDelay: 0.3, collapseEndsGame: false,
  inherit: 0.35,                                   // how much hook velocity the released block keeps
  slideK: 0.0045, slideCap: 0.6,
  windDrift: 0.6,
  // S0006 54: the hook leans downwind by windLean * tanh(speed / windLeanKnee) / block mass (m, soft cap, so a storm never throws it off the tower);
  // the HUD shows game wind x windShow as m/s (Clear on Easy ~2 m/s, a Normal storm ~25 m/s).
  windLean: 1.6, windLeanKnee: 4, windShow: 3.5,
  swayImpulse: 0.05, swayZeta: 0.035, windSway: 0.006, pDelta: 0.25,
  perfectDamp: 0.85, goldenEvery: 5, goldenCalm: 5, collapseCalm: 2.5,
  anchorTime: 3, anchorEvery: 25,
  steadyEvery: 5, steadyMax: 1, steadyTime: 8, steadyEase: 1, steadyAmpScale: 0.35, steadyLeanScale: 0.25,
  focusScale: 0.4, focusDrain: 0.33, focusGain: 0.2, focusRegen: 0.07, focusRegenDelay: 1,
  quakeEvery: 40, quakeTime: 3, quakeAcc: 0.6,
  lightningEvery: 8, lightningWarn: 2, lightningKick: 0.9,
  features: { special: true, anchor: true, steady: true, quake: true, focus: true, golden: true, lightning: true },
};

// Multipliers on top of CFG. "meters" feed the bars on the difficulty screen (0..1).
export const DIFFICULTY: Record<DifficultyId, Difficulty> = {
  easy: {
    label: 'Easy', lives: 5, perfect: 0.13, good: 0.30, swingAmp: 0.66, swingSpeed: 0.64, wind: 0.38, sway: 0.38, slide: 0.45, score: 0.75,
    desc: 'Slow crane, light wind, wide perfect window and 5 lives.',
    meters: { crane: 0.22, wind: 0.22, precision: 0.25, lives: 1 },
  },
  normal: {
    label: 'Normal', lives: 3, perfect: 0.08, good: 0.25, swingAmp: 1, swingSpeed: 1, wind: 1, sway: 1, slide: 1, score: 1,
    desc: 'The intended balance. Weather can turn after floor 10.',
    meters: { crane: 0.6, wind: 0.6, precision: 0.6, lives: 0.6 },
  },
  hard: {
    label: 'Hard', lives: 3, perfect: 0.058, good: 0.19, swingAmp: 1.25, swingSpeed: 1.22, wind: 1.50, sway: 1.08, slide: 1.42, score: 1.6,
    desc: 'Fast crane, strong gusts, tight perfects. Score ×1.6.',
    meters: { crane: 1, wind: 1, precision: 0.95, lives: 0.6 },
  },
};

// sky top / horizon, cloud cover in the sky shader, light strength, how lit the windows are (0 day … 1 night)
export const PHASES: Weather[] = [
  { kind: 'clear', name: 'Clear', mu: 0.9, base: 1, gust: 1, top: 0x2f86e0, bot: 0xc4e6ff, cover: 0.35, cloud: 0xffffff, sun: 1.7, sunCol: 0xfff3dc, hemi: 1.0, night: 0, fog: [110, 320],
    sunDir: [0.35, 0.45, -0.82], text: 'Calm air. Learn the swing.' },
  { kind: 'rain', name: 'Rain', mu: 0.5, base: 3, gust: 3, top: 0x3b4960, bot: 0x7b899b, cover: 0.85, cloud: 0x727c8b, sun: 0.6, sunCol: 0xdfe6ff, hemi: 0.74, night: 0.35, fog: [60, 200], rain: true, precip: 0.8, wet: 0.8,
    sunDir: [0.35, 0.45, -0.82], text: 'Wet roofs: blocks slide the way they move.' },
  { kind: 'snow', name: 'Snow', mu: 0.3, base: 5, gust: 4, top: 0x7587a0, bot: 0xb9c6d6, cover: 0.93, cloud: 0xb9c2cc, sun: 0.6, sunCol: 0xe6eeff, hemi: 0.88, night: 0.3, fog: [45, 170], snow: true, precip: 0.8, snowy: 1,
    sunDir: [0.35, 0.35, -0.82], text: 'Ice: even more sliding, stronger wind.' },
  { kind: 'storm', name: 'Storm', mu: 0.5, base: 7.5, gust: 7, top: 0x0b0f1c, bot: 0x2a3247, cover: 0.95, cloud: 0x2c3242, sun: 0.25, sunCol: 0x9fb2ff, hemi: 0.45, night: 1, fog: [45, 180], rain: true, lightning: true, precip: 1, wet: 1,
    sunDir: [-0.4, 0.5, -0.7], text: 'Thunderstorm. Lightning, heavy rain and gusts.' },
  { kind: 'fog', name: 'Fog', mu: 0.7, base: 4, gust: 3, top: 0x8a96a3, bot: 0xc3cad1, cover: 0.9, cloud: 0xdde1e6, sun: 0.7, sunCol: 0xe8eef2, hemi: 0.85, night: 0.4, fog: [16, 120], wet: 0.2,
    sunDir: [0.5, 0.3, -0.8], text: 'Thick fog from the river. The street lamps stay lit.' },
];
export const PHASE_LEN = 15;   // global cycle only (Endless without a level)

// Weather kinds that only levels use (the global cycle above keeps the five classic ones). Visuals fall back to the
// nearest classic look until the city tickets add their own: heat haze looks like clear, sandstorm like a warm fog,
// typhoon like the storm. `gustEvent`: the level event 'sandstormGust' may fire in it. `lightning`: 'lightning' may.
const EXTRA_WEATHER: Weather[] = [
  { kind: 'partly', name: 'Partly cloudy', mu: 0.9, base: 1.5, gust: 1.3, top: 0x3a88da, bot: 0xc4dff5, cover: 0.68, cloud: 0xf4f6f9, sun: 1.3, sunCol: 0xfff0d6, hemi: 1.0, night: 0, fog: [100, 300],
    sunDir: [0.35, 0.45, -0.82], text: 'Sun and clouds. A light breeze.' },
  { kind: 'overcast', name: 'Overcast', mu: 0.85, base: 2, gust: 2, top: 0x6e7c8e, bot: 0xb4bec8, cover: 0.9, cloud: 0xaab2bd, sun: 0.8, sunCol: 0xeaf0ff, hemi: 0.95, night: 0.12, fog: [80, 250],
    sunDir: [0.35, 0.45, -0.82], text: 'Grey sky, flat light. The wind picks up.' },
  { kind: 'drizzle', name: 'Drizzle', mu: 0.65, base: 2.5, gust: 2.5, top: 0x6f7c8d, bot: 0xb3bcc6, cover: 0.85, cloud: 0xa6aeb9, sun: 0.65, sunCol: 0xdfe6ff, hemi: 0.85, night: 0.25, fog: [55, 215], rain: true, precip: 0.3, wet: 0.5,
    sunDir: [0.35, 0.45, -0.82], text: 'Fine rain: roofs get slick.' },
  { kind: 'heatHaze', name: 'Heat haze', mu: 0.9, base: 1.5, gust: 1, top: 0x3d8fe0, bot: 0xf3e2b8, cover: 0.15, cloud: 0xfff4d8, sun: 2.0, sunCol: 0xffe7b0, hemi: 1.0, night: 0, fog: [90, 280],
    sunDir: [0.35, 0.6, -0.8], text: 'Hot, bright air. Light wind, glare off the glass.' },
  { kind: 'sandstorm', name: 'Sandstorm', mu: 0.6, base: 6, gust: 6, top: 0x9a6b3c, bot: 0xd8a468, cover: 0.8, cloud: 0xc99a62, sun: 0.7, sunCol: 0xffc27a, hemi: 0.8, night: 0.2, fog: [12, 70], gustEvent: true,
    sunDir: [0.35, 0.35, -0.82], text: 'Sand in the air. Low visibility, gusts push the tower.' },
  { kind: 'typhoon', name: 'Typhoon', mu: 0.45, base: 9, gust: 8, top: 0x0b0f1c, bot: 0x2a3247, cover: 1, cloud: 0x2c3242, sun: 0.2, sunCol: 0x9fb2ff, hemi: 0.4, night: 1, fog: [35, 150], rain: true, lightning: true, precip: 1, wet: 1,
    sunDir: [-0.4, 0.5, -0.7], text: 'Heavy rain and violent gusts. Hold on.' },
];
// Every weather kind by id, as a level's weather segments name it.
export const WEATHER = Object.fromEntries([...PHASES, ...EXTRA_WEATHER].map((w) => [w.kind, w])) as Record<WeatherKind, Weather>;
/** Share of the walkers who stay out in a weather kind (S0006 13): fewer people in a storm; missing = all. Crossing walkers always stay (cars wait for them). */
export const CROWD_SHARE: Partial<Record<WeatherKind, number>> = { rain: 0.7, snow: 0.8, storm: 0.35, typhoon: 0.3, fog: 0.85 };
/** How far the music low-pass closes in a weather kind, 0..1 (S0006 13, Music.setStorm); missing = open. */
export const MUSIC_STORM: Partial<Record<WeatherKind, number>> = { rain: 0.3, snow: 0.35, storm: 1, typhoon: 1 };
export const SEGMENT_LEN = 15;
// Severity of each kind for the weather draw (S0006 13): the draw only stays or moves to the same or a higher number (plus a small chance to clear up).
export const SEVERITY: Record<DrawKind, number> = { clear: 0, partly: 1, overcast: 2, fog: 3, drizzle: 3, snow: 3, rain: 4, storm: 5 };
export const WEATHER_DRAW = { clearFloors: 10, minLen: 3, maxLen: 5, clearUp: 0.12, horizon: 300, warnFloors: 1 };   // floors 0-9 always clear; a new draw every 3-5 floors; 12 % to clear up when it is bad; 300 floors drawn ahead
// Weights in percent per plot (the five Kosice plots rise from Terasa to the Cathedral) and for Endless; `growth` adds weight per floor to fog, drizzle, snow, rain and storm.
export const WEATHER_PROFILES: Record<string, WeatherProfile> = {
  terasa:         { growth: 0, weights: { clear: 30, partly: 26, overcast: 18, fog: 7, drizzle: 8, snow: 4, rain: 5, storm: 2 } },
  juzna:          { growth: 0, weights: { clear: 24, partly: 24, overcast: 18, fog: 8, drizzle: 9, snow: 5, rain: 8, storm: 4 } },
  kulturpark:     { growth: 0, weights: { clear: 20, partly: 22, overcast: 19, fog: 9, drizzle: 10, snow: 6, rain: 10, storm: 4 } },
  'hlavna-south': { growth: 0, weights: { clear: 16, partly: 18, overcast: 18, fog: 10, drizzle: 11, snow: 7, rain: 13, storm: 7 } },
  cathedral:      { growth: 0, weights: { clear: 10, partly: 12, overcast: 18, fog: 10, drizzle: 12, snow: 8, rain: 15, storm: 15 } },
  endless:        { growth: 0.04, weights: { clear: 22, partly: 22, overcast: 19, fog: 8, drizzle: 9, snow: 5, rain: 10, storm: 5 } },
};   // floors a level's last weather segment lasts when Endless loops the segments

export const BTYPES: Record<BlockKind, BlockType> = {
  normal: { m: 1, color: 0x4f7cff, label: 'Normal', hint: '' },
  heavy: { m: 2, color: 0x3a404c, label: 'Heavy', hint: 'Wind barely moves it, but an offset shifts the balance twice as much.' },
  light: { m: 0.5, color: 0xf2f4ff, label: 'Light', hint: 'Wind pushes it around. Aim upwind.' },
  bouncy: { m: 1, color: 0xff5fa2, label: 'Bouncy', bouncy: true, hint: 'Hops once on landing and keeps half its speed.' },
  golden: { m: 1, color: 0xffc531, label: 'Golden', golden: true, hint: 'Double points and calms the tower for 5 s.' },
};

export const ENDLESS_COLORS = [0x4f7cff, 0x4f7cff, 0xf0eadb, 0x4f7cff, 0x4f7cff, 0xe86f4f];

export function phaseAt(n: number): WeatherCycle {
  const i = Math.floor(n / PHASE_LEN) % PHASES.length;
  return { ...PHASES[i], idx: i, mult: 1 + 0.2 * Math.floor(n / (PHASE_LEN * PHASES.length)) };
}

export function specialFor(floorNo: number): BlockKind {
  if (!CFG.features.special) return 'normal';
  if (floorNo >= 20 && floorNo % 10 === 0) return 'heavy';
  if (floorNo >= 25 && floorNo % 13 === 0) return 'bouncy';
  if (floorNo >= 15 && floorNo % 7 === 0) return 'light';
  return 'normal';
}

// Living ground (S0006 04): lawn relief, tall-grass clumps, wildflowers, shrubs, entrance beds, worn dirt and leaf litter on the lawns of the near ring.
// Everything is instanced and placed from a seeded plan (js/core/ground-plan.ts); the distances are metres from the camera (the vertex shader shrinks
// an instance to nothing at its limit, so far lawns cost no fragments and no CPU). Low keeps the textures and most of the relief, drops most clumps.
export interface GroundCfg {
  cell: number;            // m: raster of the lawn field (clearance from paths, roads, houses, objects, the lawn edge)
  edge: number;            // m: longest edge of a lawn triangle (the lawn is split to this so the relief has vertices to move)
  relief: number;          // m: height of the highest mound (0 = flat lawn); mounds fade out over reliefStart..reliefFull metres of clearance
  reliefStart: number; reliefFull: number;
  clump: number;           // tall-grass clumps per 100 m2 of free lawn (before the edge boost and the mowing factor), maxClump = cap per plot
  maxClump: number; clumpFar: number;
  flower: number;          // wildflower clusters per 100 m2, maxFlower = cap of single flowers per plot
  maxFlower: number; flowerFar: number;
  shrub: number;           // shrub lumps per 10 m of wall / fence, maxShrub = cap
  maxShrub: number; shrubFar: number;
  beds: number;            // flower beds by entrances, per plot
  maxLeaf: number; leafFar: number;      // leaf-litter decals under trees
  maxDirt: number; dirtFar: number;      // worn earth where footpaths meet lawns
}
export const GROUND: Record<'low' | 'medium' | 'high', GroundCfg> = {
  high: { cell: 0.75, edge: 3.5, relief: 0.45, reliefStart: 1.5, reliefFull: 5.5, clump: 16, maxClump: 11000, clumpFar: 85, flower: 6, maxFlower: 6000, flowerFar: 55, shrub: 3.2, maxShrub: 260, shrubFar: 140, beds: 14, maxLeaf: 220, leafFar: 90, maxDirt: 90, dirtFar: 110 },
  medium: { cell: 1, edge: 5, relief: 0.38, reliefStart: 1.5, reliefFull: 5.5, clump: 9, maxClump: 5000, clumpFar: 65, flower: 3.2, maxFlower: 3000, flowerFar: 42, shrub: 2.4, maxShrub: 150, shrubFar: 110, beds: 10, maxLeaf: 140, leafFar: 70, maxDirt: 60, dirtFar: 90 },
  low: { cell: 1.5, edge: 8, relief: 0.3, reliefStart: 1.5, reliefFull: 5.5, clump: 2.8, maxClump: 900, clumpFar: 40, flower: 1, maxFlower: 500, flowerFar: 28, shrub: 1.2, maxShrub: 50, shrubFar: 70, beds: 5, maxLeaf: 40, leafFar: 45, maxDirt: 24, dirtFar: 60 },
};

// Paved ground (S0006 21): the bare ground of a near ring (`urban`) is cobble, not earth, within `reach` metres of a footway, a cycleway or the slab under the tower
// (a square or a pedestrian zone is paved edge to edge, the footways drawn through it are only its lines), fading to earth over `soft` more metres. `size` = cells of the
// mask across the ring. Beyond it the yards and wasteland keep the earth tint and the worn patches.
export const PAVED = { reach: 14, soft: 6, size: 256 };

// Cinematic flights between plots (S0006 05, js/core/flight-path.ts). Metres, seconds, radians.
export const FLIGHT = {
  cruiseAgl: 56, climbAgl: 46, revealUp: 44, revealDist: 95,   // heights over the ground: low cinematic cruise along streets so traffic, trams, stops and walkers fill the frame
  vmax: 150, easeIn: 2.0, easeOut: 3.2,   // speed along the path (m/s): the cruise speed is found so the flight lasts `targetDur`, never above vmax; quintic ease at both ends
  targetDur: 12, minDur: 10, maxDur: 13, maxRoute: 600,                       // seconds: the flight is planned to last targetDur and stays between these; a longer street is cut (the flight starts over it)
  pathSigma: 65, pathPin: 130,                                                // the path is smoothed along its length with this width (m); the first and last metres are pinned back to the exact start and end
  orbitR: 140, pullBack: 135, pullUp: 38, departBack: 40, departUp: 14, departPitch: 0.3,                                             // the camera of a flight leaves from this far behind and this far above the gameplay camera: outside the finished tower, not in its crown
  lookAhead: 120, cruisePitch: -0.25, lookDist: 100,           // the camera looks this far ahead on the path, tilted down by this angle; the look-at point is put this far from the camera
  maxPois: 3, routePts: 4, liftDist: 25, revealStart: 0.16, revealIn: 1.4, lookHold: 0.42, siteSlot: 1.35, residOk: 0.25,   // points of interest shown on arrival, street waypoints flown, metres of the lift-off; the arrival starts at this share of the flight
  limiterAt: 0.85, startBlend: 1.4, startTurnTime: 3.6, trackLead: 1.0, trackGain: 1.35, endFade: 3.0,                // seconds the first look direction is kept before the path takes over; width of the smoothing of yaw and pitch
  clear: 10, groundMin: 12, endExempt: 50,                     // closest the camera may come to a building / over the ground; the last metres before the end pose are exempt
  maxYawRate: 0.5, maxPitchRate: 0.18, maxYawAcc: 0.3, maxPitchAcc: 0.14, maxYawJerk: 0.6, maxPitchJerk: 0.3,   // limits checked by tests/core/flight-path.test.ts (rad/s, rad/s^2, rad/s^3) for plot flights and menu shots
  maxAccel: 250, maxJerk: 1500,                                                // limits of the camera's own movement along the path (m/s^2, m/s^3), checked by the test
};

/** Free camera (S0006 30): the fly-around view. Metres and seconds; the height over the ground, the loaded city radius and the speeds. */
export const FREECAM = {
  minH: 2.5, maxH: 420, radius: 2600, margin: 1.2,   // lowest height over the ground, highest, farthest from the plot centre, gap kept to a wall
  speed: 28, fast: 3.2, wheel: 6, accel: 9,           // m/s, Shift factor, metres per wheel notch, how quickly the speed follows the keys (1/s)
  lookMouse: 0.0024, lookTouch: 0.0042, moveTouch: 0.16, pinch: 0.35,   // radians per pixel (mouse, one finger), metres per pixel (two-finger drag), metres per pixel of pinch
  maxPitch: 1.5, easeOut: 0.7,                        // pitch limit (rad), seconds of the return to the game camera
  landmarkH: 90, unknownH: 14,                        // height assumed for a landmark hull and for a building without a height in the data
};

// Tutorial with the foreman (S0006 07): runs on the first play of Terasa. `patience` = drops in a step that needs luck before the "Continue" button appears.
export const TUTORIAL = {
  cityId: 'kosice', plotId: 'terasa',
  patience: { perfect: 3, combo: 4 }, comboNeeded: 2,
  ringMin: 46, ringPad: 8, blockRing: 1.9,                  // pixels: smallest pulse ring, padding round a HUD element; the world ring is this many block widths wide
  fade: 0.25,                                               // seconds the foreman needs to cross-fade between clips
  ease: { swingAmp: 0.58, swingSpeed: 0.56, wind: 0.22, sway: 0.28, slide: 0.40 },
};

// Winter trees (S0006 53): in snow the green trees swap for bare, snowy and festive ones (assets/models/winter-trees.glb).
export const WINTER_TREES = {
  on: 0.2, off: 0.1,                  // snow cover (0..1) above which the swap shows / below which the green trees return (hysteresis)
  // S0027: plain snowy firs most, bare trees second, decorated few (js/core/winter-trees.ts)
  bareShare: 0.3,                     // share of the undecorated trees that are bare; the others are snowy firs
  inView: 3, gap: 24,                 // decorated trees in the play view, and the metres kept between two decorated ones
  near: 120, reach: 320,              // metres from the camera: a decorated tree of the play view stands this near; none is scattered in the frame up to this far
  farShare: 0.035,                    // share of the trees out of the play view that are decorated, for the flights
  firWidth: 0.8, firHeight: 0.92, firLift: 0.6,   // the firs are drawn slimmer than modelled (never wider than the tree they replace) and on a longer trunk, so the low branches clear people and cars
  lodDist: 150,                       // metres from the plot origin beyond which the simpler `_lod` mesh is used (all of them on Low)
  tints: [0xffffff, 0xf6f9ff, 0xeef3fa, 0xfaf7ef] as number[],   // whiter than the green tints: the snow on the trees stays white
};

// The falling snow (S0022, js/blizzard.ts): one system for the calm festive snow of Christmas Kosice and the blizzard of `snow` weather. A look only:
// no number here touches the wind, the friction or the tower.
export const SNOWFALL = {
  /** Share of the flakes (0..1) that fall by weather in Christmas Kosice; `snow` weather is always 1, in every mode. Rain and storms melt it. */
  festive: { clear: 0.16, partly: 0.2, overcast: 0.28, fog: 0.2, drizzle: 0.08, rain: 0, storm: 0, typhoon: 0, heatHaze: 0, sandstorm: 0, snow: 1 } as Record<WeatherKind, number>,
  fade: { fall: 4, storm: 5, build: 55, thaw: 30, turn: 2.5, gust: 0.35 },   // s: the full range of the flakes, of the storm, of the drifts building up and melting; how slowly the drawn wind turns and swells
  gust: { from: -0.5, to: 0.72 },                                        // the raw gust curve of the physics (-1..1, js/physics.ts gustAt) between a lull (0) and a full gust (1)
  wind: { calm: 0.5, lull: 8, gust: 27 }, fallSpeed: { calm: 1.25, storm: 3 },   // m/s as drawn: the calm fall, the storm in a lull and in a gust
  flakes: {                                                              // per layer: fine far snow, the middle, blurred flakes at the lens
    high: { fine: 11000, mid: 6500, lens: 300 }, medium: { fine: 7000, mid: 4500, lens: 180 }, low: { fine: 2600, mid: 2000, lens: 60 },
  } as Record<string, { fine: number; mid: number; lens: number }>,
  plume: { high: { top: 260, roofs: 60, each: 26 }, medium: { top: 180, roofs: 40, each: 22 }, low: { top: 80, roofs: 16, each: 14 } } as Record<string, { top: number; roofs: number; each: number }>,   // snow blown off the tower's top and off roof edges
  halo: { high: { lamps: 40, cars: 30 }, medium: { lamps: 40, cars: 24 }, low: { lamps: 24, cars: 12 } } as Record<string, { lamps: number; cars: number }>,
  fog: { lull: [0.8, 0.82], gust: [0.55, 0.5] },                          // times the weather's fog (near, far): the far city sinks in a gust and comes back
  reduced: 0.4,                                                          // "reduce motion": times the wind as drawn, the gust held steady
};

// The air of every other weather (S0036, js/weather-air.ts, js/air-shader.ts): what moves in it and what the ground and the light do. Shares 0..1, a look only.
//   rain: drops in the air; heavy: 0 hanging drizzle .. 1 a cloudburst; veil: sheets of rain over the city; bank: fog banks that drift; sand: driven sand; shade: cloud shadows on
//   the city; halo: light round lamps and cars at night; leaf, streak: leaves and wind lines; bend: how far the trees bend in a gust; heat: the air shimmers
export const AIR = {
  look: {
    clear:     { rain: 0,    heavy: 0,    veil: 0,    bank: 0,    sand: 0, shade: 0.28, halo: 0,    leaf: 0.5, streak: 1,    bend: 0.1,  heat: 0 },
    partly:    { rain: 0,    heavy: 0,    veil: 0,    bank: 0,    sand: 0, shade: 0.88, halo: 0,    leaf: 0.7, streak: 1,    bend: 0.16, heat: 0 },
    overcast:  { rain: 0,    heavy: 0,    veil: 0,    bank: 0.05, sand: 0, shade: 0.3,  halo: 0,    leaf: 1,   streak: 1,    bend: 0.3,  heat: 0 },
    drizzle:   { rain: 0.6,  heavy: 0.12, veil: 0.3,  bank: 0.3,  sand: 0, shade: 0,    halo: 0.55, leaf: 0.3, streak: 0.3,  bend: 0.25, heat: 0 },
    rain:      { rain: 0.8,  heavy: 0.62, veil: 0.7,  bank: 0,    sand: 0, shade: 0,    halo: 0.6,  leaf: 0.3, streak: 0.15, bend: 0.4,  heat: 0 },
    storm:     { rain: 1,    heavy: 0.88, veil: 0.9,  bank: 0,    sand: 0, shade: 0,    halo: 0.7,  leaf: 0.6, streak: 0,    bend: 0.85, heat: 0 },
    typhoon:   { rain: 1,    heavy: 1,    veil: 1,    bank: 0,    sand: 0, shade: 0,    halo: 0.7,  leaf: 0.8, streak: 0,    bend: 1.15, heat: 0 },
    fog:       { rain: 0,    heavy: 0,    veil: 0,    bank: 1,    sand: 0, shade: 0,    halo: 1,    leaf: 0,   streak: 0.35, bend: 0.15, heat: 0 },
    snow:      { rain: 0,    heavy: 0,    veil: 0,    bank: 0,    sand: 0, shade: 0,    halo: 0,    leaf: 0,   streak: 0,    bend: 0,    heat: 0 },   // js/blizzard.ts draws all of it
    heatHaze:  { rain: 0,    heavy: 0,    veil: 0,    bank: 0,    sand: 0, shade: 0,    halo: 0,    leaf: 0.2, streak: 0.6,  bend: 0.08, heat: 1 },
    sandstorm: { rain: 0,    heavy: 0,    veil: 0,    bank: 0,    sand: 1, shade: 0,    halo: 0.6,  leaf: 0.3, streak: 0,    bend: 0.8,  heat: 0 },
  } as Record<WeatherKind, AirLook>,
  fade: { all: 4, bend: 2.5, turn: 2, gust: 0.35 },                       // s: the full range of every share; how slowly the drawn wind turns and swells
  wind: { rain: 0.62, sand: 1.05, max: 28 },                              // the share of the wind (in the m/s of the wind panel, CFG.windShow) that carries drops and sand, the most as drawn
  fall: { drizzle: 4.5, heavy: 21, sand: 1.2 },                           // m/s
  drops: {                                                                // per layer: far, middle, at the lens; rings on the ground, rings on the tower's top and the hanging block, leaves, wind lines
    high:   { far: 5600, mid: 3400, lens: 420, ground: 900, top: 90, leaf: 46, streak: 60 },
    medium: { far: 3400, mid: 2200, lens: 260, ground: 520, top: 60, leaf: 36, streak: 50 },
    low:    { far: 1100, mid: 800,  lens: 90,  ground: 150, top: 26, leaf: 22, streak: 32 },
  } as Record<string, { far: number; mid: number; lens: number; ground: number; top: number; leaf: number; streak: number }>,
  lights: { high: { lamps: 40, cars: 26 }, medium: { lamps: 34, cars: 20 }, low: { lamps: 20, cars: 10 } } as Record<string, { lamps: number; cars: number }>,
  reduced: 0.4,                                                           // "reduce motion": times the wind as drawn, the gust held steady
  // Lightning (js/lightning.ts): s between strikes, metres away, how the sound is stretched to stay with its flash (s at most), the brightness near and far
  bolt: { first: 2.6, every: [4.5, 11] as [number, number], dist: [350, 3400] as [number, number], delayMax: 5.5, flash: [0.62, 0.12] as [number, number], life: 0.62 },
};

// The sound of every weather (S0036, js/weather-sound.ts, rules in js/core/weather-sound.ts). Loudness is RMS in thousandths at the sound-effects bus: [calm, full gust]. The
// calm music of a run is about 10 there and 3.7 as the ear weighs it (dBA), so every weather but the storms stays under that; the blizzard of js/audio.ts, the loudest, is about 30.
export const SOUND = {
  mix: {
    clear:     { city: [4.4, 4.4], birds: [2.2, 2], air: [0.5, 1.6] },
    partly:    { city: [1.1, 1.1], birds: [0.9, 0.7], air: [2, 4.2] },
    overcast:  { low: [4.5, 9.5], wind: [1.4, 3.5], city: [1.6, 1.6] },
    drizzle:   { fine: [2.8, 3.2], low: [0.6, 1.6], city: [0.6, 0.6] },
    rain:      { rain: [1.8, 2.3], drops: [2.4, 2.8], low: [0.8, 2] },
    storm:     { rain: [3.8, 6.5], drops: [2.1, 3.2], low: [7, 15], whistle: [0.2, 3.2], wind: [1.2, 3.5] },
    typhoon:   { low: [10, 22], whistle: [2, 11], rain: [2, 3.2], hiss: [2.6, 7] },
    fog:       { city: [2.4, 2.4], drip: [2.2, 2.2], horn: [2.8, 2.8], low: [0.6, 1.1] },
    snow:      { hush: [2.4, 1.6], wind: [0.6, 1] },                      // the soft voice of the lulls; its gusts are the howl of the blizzard
    heatHaze:  { cicada: [2.8, 2.8], city: [0.7, 0.7], air: [0.4, 1] },
    sandstorm: { hiss: [2.5, 6.5], grains: [2, 7.5], low: [1.5, 4.5], whistle: [0.1, 1.4] },
  } as Record<WeatherKind, Partial<Record<SoundLayer, [number, number]>>>,
  menuCity: 3, festiveHush: 1.5,                                          // the town in the menu; the hush of the festive snow of Christmas Kosice in any other weather
  cityCut: { clear: 9000, partly: 6000, overcast: 1800, drizzle: 1500, rain: 1200, storm: 900, fog: 480, snow: 700, heatHaze: 3000 } as Partial<Record<WeatherKind, number>>,     // Hz: how much of the town the air lets through
  /** Filter of a layer: Hz in calm air, Hz more per m/s of wind, type, Q. */
  filter: {
    city: [9000, 0, 'lowpass', 0.5], birds: [1100, 0, 'highpass', 0.5], air: [380, 16, 'bandpass', 0.8], wind: [500, 63, 'lowpass', 0.6], low: [120, 7, 'lowpass', 0.7], whistle: [430, 34, 'bandpass', 13],
    fine: [2200, 0, 'highpass', 0.5], rain: [90, 0, 'highpass', 0.6], drops: [8000, 0, 'lowpass', 0.5], hiss: [5200, 45, 'bandpass', 0.8], grains: [3500, 0, 'highpass', 0.5], hush: [1250, 0, 'bandpass', 0.45], drip: [2600, 0, 'lowpass', 0.5], horn: [800, 0, 'lowpass', 0.5], cicada: [3000, 0, 'highpass', 0.5],
  } as Record<SoundLayer, [number, number, BiquadFilterType, number]>,
  /** Brings every layer, after its filter, to loudness 1 (measured by tests/browser/s36-sound.mjs --norm): then the table above is what is heard. `...Rec`: the recording, which is far quieter than the computed stand-in. */
  norm: { cityRec: 24.8, birds: 10.1, air: 25.6, windRec: 162, wind: 11.2, low: 12.1, whistle: 105, fine: 15.1, rainRec: 993, rain: 12.2, drops: 9.97, hiss: 18.1, grains: 11.1, hush: 20.9, drip: 16.3, horn: 10.4, cicada: 10.5 } as Record<string, number>,
  fade: { kind: 4, gate: 0.6 },                                           // s: one weather into the next; pausing and going on
  thunder: [0.95, 0.42] as [number, number],                                // gain of the recording overhead and at the edge of town
};

// Christmas Kosice (S0006 14): market, tree, rink, garlands, Santa hat, fireworks. Rules in js/core/christmas.ts, scene in js/christmas.ts.
// Auto is on from 1 December to 6 January (local date); the URL flag ?xmas=1 / 0 / auto beats the setting (tests use it: under automation Auto stays off).
export const CHRISTMAS = {
  from: { month: 12, day: 1 }, to: { month: 1, day: 6 },
  market: {
    hx: 1.5, hz: 1.25, gap: 0.8, spacing: 1.3,   // stall half sizes (m), clear space round a stall, gap between two stalls
    wayGap: 0.7, stallMin: 6.5, stallReach: 30, step: 1, max: { high: 16, medium: 12, low: 8 } as Record<string, number>,   // clear space to walk routes and the like; stalls stand this near the tree (m); search grid; stalls per preset
    treeClear: 3.4, treeOpen: 8.2, treeReach: 34,                // free radius the big tree needs, the widest open space looked for, how far from the cathedral the tree may stand
    rink: { hx: 10, hz: 6, gap: 1.2, wayGap: 0.5, reach: 140, skaters: 7 },   // ice half sizes (m), clear space round it and to walk routes, how far from the cathedral, skaters on the ice
    // S0013 10: the skaters glide on ovals of their own: metres kept off the boards, smallest oval (share of the ice), speed range (m/s), share going the other way round,
    // share of slow skaters (they run at `slowK` of the speed and stop now and then, every `pauseEvery` seconds)
    skate: { edge: 1.3, loopMin: 0.35, speed: [1.8, 3.4] as [number, number], reverse: 0.3, slow: 0.3, slowK: 0.5, pauseEvery: 9 },
    // S0013 10: people browsing the market: how many per preset, walking speed range (m/s), seconds at a stall, the path round the tree this far out of its clear radius, stand this far before a stall front
    visitors: { count: { high: 8, medium: 5, low: 3 } as Record<string, number>, speed: [0.9, 1.3] as [number, number], stand: [3, 8] as [number, number], hub: 0.6, front: 0.8 },
    hut: { hx: 1.1, hz: 0.9, gap: 0.8 },
  },
  garlands: {
    every: 20, minSpan: 7, maxSpan: 20, height: 6, reach: 150,   // metres between spans along a street, shortest and longest span, hook height, how far from the tower site
    pole: 4.2, poleGap: 0.4, hang: 0.9,                           // pole distance from the carriageway edge, clear space round a pole, sag of a span (model)
    starEvery: 2, balconyShare: 0.3, posts: 12,                   // a star on every second span, share of the balconies, most lamp posts dressed
    max: { high: 40, medium: 28, low: 14 } as Record<string, number>,
    balconies: { high: 60, medium: 36, low: 16 } as Record<string, number>,
    lodDist: 150,                                                 // beyond this many metres (and on Low) the `_lod` meshes are used
  },
  snow: 0.85,                                                     // S0013 09: snow cover (0..1) the ground, lawns and roofs keep while the theme is on, whatever the weather
  glow: { stall: 1.2, tree: 2.2 },                                // night glow: times the street glow, like the winter trees
  sleigh: {                                                       // S0012 04: Santa's sleigh replaces the hot-air balloon (clockwise orbit, radius clears tower/crane/buildings)
    radius: 118, y: 74, bob: 5, speed: 0.085, gallop: 8.5, startAngle: 0.95, bank: 0.08,
    emissive: 3.0, bellNear: 108, bellReset: 138, bellCooldown: 15, bellVol: 0.65,
    lod1: 110, lod2: 195,
  },
  // S0017 02: the New Year show of the Christmas finale. Bursts are planned along the camera path (in view of the camera when they open) from `from` to
  // the end: one every `every` s on average (salvos of up to `salvo`), then the crescendo of the last `crescendo.sec` s at `crescendo.every`. Sparks per
  // burst and trail points per rocket by preset (Low has fewer). A burst opens `distMin..distMax` m ahead of the camera, `pitch` rad above its look
  // line (in the upper half of the frame), at least `minAbove` m over the ground: farther out along the same ray when it would be lower, up to `distCap`;
  // when that is still above the frame it comes down to the frame's edge, but never lower than `lowest` m. Each kind: spark speed (m/s), life (s), drag (1/s), gravity (m/s^2), share of the show.
  fireworks: {
    hour: 20.4, seed: 20261231, from: 2.5, every: 0.62, salvo: 3, crescendo: { sec: 12, every: 0.13 },   // S0017 04: 3-6 shells in the frame through the flyover, 10+ in the crescendo
    sparks: { high: 120, medium: 96, low: 46 } as Record<string, number>, trail: { high: 8, medium: 6, low: 3 } as Record<string, number>,
    size: 12, gain: 1.8, rise: 1.4, flash: 0.2, lowLook: { size: 1.7, gain: 1.4 },   // Low: fewer sparks and no bloom, so each is bigger and brighter
    fov: 50, aspect: 16 / 9, aim: 1.0, spread: 0.72, right: 0.3,   // shells are placed in the frame the finale camera has `aim` s after they open, within `spread` of its half width, left of the middle and up to `right` of that on the right (the credits scroll there)
    lowShare: 0.4, low: { above: [50, 95] as [number, number], dist: [200, 380] as [number, number] }, high: { above: [140, 320] as [number, number], dist: [480, 1000] as [number, number] },
    lowest: 45, maxAbove: 420,
    // S0032 02: from `from` s to the crescendo, sampled every `step` s, at least `min` shells are in the frame; one more is born `lead` s before a thin moment, `dist` m away, the best of `tries` places (one that puts `most` or more in view counts against it)
    fill: { from: 6, step: 0.25, min: 3, most: 6, lead: 0.3, tries: 40, dist: [300, 900] as [number, number] },
    kinds: {
      peony: { speed: 145, life: 3.0, drag: 1.5, gravity: 10, share: 0.34 },
      ring: { speed: 155, life: 2.7, drag: 1.5, gravity: 8, share: 0.2 },
      willow: { speed: 110, life: 4.8, drag: 2.2, gravity: 6, share: 0.24 },
      crackle: { speed: 100, life: 2.6, drag: 1.9, gravity: 11, share: 0.22 },
    },
  },
};

// The foreman dialogue (S0006 52, js/dialogue-ui.ts; shared with the story, ticket 08): typing speed, pauses (ms), the voice of Fero, and his look.
export const DIALOGUE = {
  cps: 48, pauseComma: 110, pauseEnd: 260, pauseSoft: 150,   // characters per second; extra wait after a comma, a full stop, a colon
  restClip: 'idle', blipEvery: 2,                                              // every 2nd letter gets a voice blip
  enterDur: 1.0, exitDur: 1.05, exitFastDur: 0.48,                             // seconds: entrance walk-in, normal exit, quick exit on skip
  voice: { base: 150, spread: 0.18, dur: 0.055, vol: 0.09 },   // Hz, pitch spread per letter (fraction), seconds, volume
  figure: { height: 1.85, fov: 24, fill: 1.08, turn: 0.28 },   // camera field of view, frame height over body height, how far he turns toward the text (rad); his standing slot is in css/style.css (#tutSpot)
};

// Story with the foreman (S0006 08): lines are in js/strings.ts (S.story), the rules in js/core/story.ts.
export const STORY = {
  cityId: 'kosice',
  perfectNote: 8,                       // perfect landings in a run that earn the extra "steady hands" sentence at the end line
  finaleSec: 80,                        // length of the finale camera path (seconds); the credits scroll for `creditsSec`
  creditsSec: 84,
  sunsetHour: 19.3,                     // the finale light (sunset is 19:30)
  lineSec: 9,                           // seconds each finale line from the foreman stays on screen
  roofBack: 10, roofUp: 4,              // metres: the first shot stands this far from the roof crew, and this much above the roof
  towerBack: 150, towerUp: 95,          // metres: the camera passes each tower this far away and this high
  overviewBack: 1.1, overviewUp: 0.55,  // overview shot: times the spread of the towers, behind the cathedral and above ground
  minAbove: 60,                         // metres: the finale camera stays this far above the ground below it
  longLeg: 700, skyLift: 26,            // metres: at Christmas the look-at rises `skyLift` in the middle of a leg between towers that are farther apart than `longLeg`
  crew: 3,                              // site figures on the roof next to the foreman
};

// City detail along the flight routes (S0006 31, js/corridor.ts, pure parts in js/core/corridor.ts). The corridor follows the camera path of a flight from its start until it
// enters the near ring: `half` metres each side, cut into chunks of `chunk` metres along the path. A chunk shows its detail while the camera is within `show[quality]` metres of it
// (it stays on until `hyst` further out); beyond that, and after the flight, the far city of js/far-city.ts shows the same buildings. Built before the flight, behind the loader.
// `outerScale` extends permanent near-ring-quality detail around every plot (radius = osm.half * outerScale, skipped on Low so Low adds 0 draw calls).
export const CORRIDOR = {
  half: 280, chunk: 100, step: 20, maxLen: 2400,       // metres: either side of the path, length of a chunk, spacing of the path points kept, longest corridor built
  show: { high: 780, medium: 560, low: 360 } as Record<string, number>, hyst: 80,
  outerScale: { high: 2.1, medium: 1.75, low: 0 } as Record<string, number>,
  // road classes of js/far-land.ts LINE kinds (motorway, primary, secondary, tertiary, street, tram): carriageway width, sidewalk width each side, centre dashes (m painted, m bare, see dashOn and dashOff)
  roadW: [15, 11, 9, 7.5, 6, 3.2], walkW: [0, 2.4, 2.2, 2, 1.8, 0], dashOn: 3, dashOff: 6,
  kerbW: 0.22, kerbH: 0.14, markW: 0.14, junction: 1.1,   // kerb stripe, painted line width, how far (x the other road's half width) a kerb or marking stays off another road
  cell: 10, lawnCell: 2, lawnRun: 20, lawnBelow: 0.3,   // ground grids (m): earth everywhere, lawn on top in finer cells and runs of at most lawnRun metres; shared lattice between outer ring and flight corridor
  lampEvery: 34, treeEvery: 15,                         // metres between street lights and between street trees along a street (a tertiary street or wider carries them)
  maxTris: { high: 900000, medium: 600000, low: 260000 } as Record<string, number>,
};

// S0016: the detailed city corridor (js/city-tiles.ts, pure parts in js/core/city-tiles.ts). Metres. `view`: a chunk is needed by a camera path when it lies this close to it;
// `detail`: kerbs, paint and rails of a chunk show while the camera is this close; `release`: after a flight the detail of chunks farther than this from the plot goes;
// `plotHalf`: the square round the plot on screen that its near ring owns; `seam`: its ground hands over to the tiles this far inside that square (S0029: at the very edge the near ring's plan does not know what lies beyond, so its corners, kerbs and pavements ended differently); `budget`: milliseconds of corridor building per frame in the background (`loader`: behind a loader).
export const CITY_TILES = {
  view: { high: 900, medium: 800, low: 650 } as Record<string, number>,
  detail: { high: 700, medium: 500, low: 0 } as Record<string, number>,
  flightView: { high: 1250, medium: 1050, low: 650 } as Record<string, number>,     // S0028 03: the same two in a flight between plots (js/core/far-sight.ts)
  flightDetail: { high: 950, medium: 700, low: 0 } as Record<string, number>,
  release: 900, plotHalf: 250, seam: 12, budget: 4, loader: 24,
};

// ── the road simulation (S0007: js/core/road-traffic.ts, js/core/road-transit.ts; S0007 07 review: its balance numbers live here) ──
export const WARM_S = 60;            // s: at plot load the simulation runs this long before the first frame (S0007 06: queues at the lights, buses and trams on their lines)
export const CRUISE = { bus: 8.5, tram: 8 };       // m/s: buses and trams keep this speed (cars draw theirs)
export const LOT_W = 6;                    // weight of the way into a car park with a free bay (a turn is 1, straight on 3)
export const LOT_DWELL = [20, 70];         // s: a car stands in its bay this long (evenly between)
export const LOT_FILL = 0.6;               // share of the bays with a car at the start
export const TRANSIT = {
  busHeadway: 90,        // s between two buses of a line (a balance number: the timetable keeps it, the soak checks half of it)
  tramHeadway: 90,       // s between two trams of a line (S0007 08: was 120; at 75, with five trams, they bunched behind the signals and buses overlapped at Kulturpark)
  busDwell: 12,          // s a bus stands at a stop
  tramDwell: 10,         // s a tram stands at a platform
  hold: 0.6,             // a vehicle leaves a halt no sooner than this share of the headway after the one before it
  holdMax: 20,           // s it may stand longer than its dwell for that
  space: 0.6,            // a bus enters the plot after the bus of its line ahead has left it, the two at least this share of the headway apart at both plot edges
};
/** S0007 08: cars and buses on the road simulation of each plot on High, the most its streets carry cleanly (core soak, seeds 1-3, every stand under 120 s);
 *  js/fx.ts MAX_LIFE `cars` is the count of a plot without an entry here (90), and Medium and Low scale by the same ratio. */
export const PLOT_CARS: Record<string, number> = { terasa: 120, kulturpark: 120, cathedral: 120, juzna: 120, 'hlavna-south': 120 };
/** S0007 08: on these plots the cars prefer the streets the plot's game camera looks at (js/core/road-traffic.ts pullOf): a way to the best of them is taken up to 1 + this many times as often.
 *  Not Juzna trieda: at 4 and at 6 the lanes L58 and L62 fill up, and on 1 or 2 of 12 browser soaks a car waits with its tail at a zebra in use. */
export const PLOT_PULL: Record<string, number> = { 'hlavna-south': 10 };
/** The streets the traffic of a plot prefers; undefined: none. From the plot's own camera (camYaw, camScale), so the traffic does not depend on where the player looks. */
export const plotView = (p: { id: string; camYaw?: number; camScale?: number } | null | undefined): { pull: number; frames: (x: number, z: number) => boolean } | undefined =>
  (p && PLOT_PULL[p.id] ? { pull: PLOT_PULL[p.id], frames: gameFrame(p.camYaw, p.camScale) } : undefined);
export const ROAD_TRAMS = 4;          // trams on the road simulation of a plot (slots after the cars, js/world.ts); S0007 08: four, what two tracks need at that headway
