/*
 * File:    js/weather-look.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Shader patch for snow and wet ground on all materials.
 */
// What the weather does to the look of the world (S0006 13): snow on every upward face, wet ground with puddles, how hard it
// falls. Imported first by main.ts: the patch below must be in place before any material compiles. No game rules here.
import * as THREE from 'three';
import { WEATHER } from './config.js';
import { patchCsm } from './csm.js';
import { patchStorm, STORM_GLSL, stormU } from './storm-shader.js';
import { patchHaze } from './haze.js';
import type { Weather, WeatherCycle, WeatherKind } from './types.js';

// ---- the surface patch: every standard or Lambert material gets snow and wet-ground terms in its fragment shader ----
const U = { uSnow: { value: 0 }, uWet: { value: 0 }, uInvView: { value: new THREE.Matrix4() } };
const FUNCS = `uniform float uSnow; uniform float uWet; uniform mat4 uInvView;
float wxH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wxN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wxH(i), wxH(i + vec2(1.0, 0.0)), f.x), mix(wxH(i + vec2(0.0, 1.0)), wxH(i + vec2(1.0, 1.0)), f.x), f.y); }
${STORM_GLSL}
void main() {`;
type SnowMode = 'surface' | 'dust' | 'road' | 'steel';   // steel: the crane, clean but for the snow a blizzard leaves on its upper sides (S0022)
// S0022, only while it storms: snakes of snow driven over streets and roofs, slush growing over the ploughed roads, and snow plastered on the walls that face
// the wind (the drawn wind swings about +x, so the plaster keeps to the -x side and does not wander with every gust).
const BLOWN = (road: boolean): string => `if (uBz.x > 0.001) {
    vec2 bzQ = vec2(dot(wxW.xz, uBzWind.xy), dot(wxW.xz, vec2(-uBzWind.y, uBzWind.x)));
    float bzT = uBzWind.z, bzD = length(vViewPosition);
    float bzWarp = bzN(vec2(bzQ.x * 0.07 - bzT * 0.05, bzQ.y * 0.13));
    float bzS = bzN(vec2(bzQ.x * 0.13 - bzT * 0.085, bzQ.y * 0.85 + bzWarp * 4.0)) * 0.7 + bzN(vec2(bzQ.x * 0.4 - bzT * 0.27, bzQ.y * 2.3 + bzWarp * 9.0)) * 0.3;
    float bzG = smoothstep(0.25, 0.7, bzN(vec2(bzQ.x * 0.03 - bzT * 0.021, bzQ.y * 0.05)));
    float bzB = smoothstep(0.34, 0.8, bzS) * (0.3 + 0.7 * bzG) * uBz.x * (0.25 + 0.75 * uBz.y) * wxUp * (1.0 - smoothstep(110.0, 260.0, bzD));
    ${road
      ? 'wxCov = max(wxCov, uBz.z * wxUp * (0.3 + 0.3 * smoothstep(0.35, 1.0, wxn + 0.25 * uBz.z))); wxCov = max(wxCov, bzB * 0.8);'
      : `wxSnowCol *= 1.0 - 0.2 * uBz.x * wxUp * (1.0 - bzB) * (1.0 - smoothstep(110.0, 260.0, bzD));
    if (uBzTop.w > 0.5 && wxW.y > 3.0 && wxW.y < uBzTop.y + 0.6 && max(abs(wxW.x - uBzTop.x), abs(wxW.z - uBzTop.z)) < 4.5) wxSnowCol *= 1.0 - 0.3 * uBz.x * wxUp;   // the wind has scoured the landing place: it stays apart from the white ground and the white roof of the block above it
    vec3 bzWn = mat3(uInvView) * wxNrm; float bzF = smoothstep(0.3, 0.9, -bzWn.x) * (1.0 - wxUp);
    float bzPl = bzN(vec2(wxW.z * 1.1, wxW.y * 0.8)) * 0.6 + bzN(vec2(wxW.z * 4.3, wxW.y * 3.1)) * 0.4;
    wxCov = max(wxCov, uBz.x * uBz.z * bzF * 0.45 * smoothstep(0.62 - 0.25 * uBz.z, 0.85, bzPl));`}
  }`;
const makeColor = (mode: SnowMode): string => `float wxPud = 0.0, wxUp = 0.0, wxCov = 0.0;
if (uSnow + uWet > 0.001) {
#ifdef FLAT_SHADED
  vec3 wxCr = cross(dFdx(vViewPosition), dFdy(vViewPosition));
  vec3 wxNrm = length(wxCr) > 1e-6 ? normalize(wxCr) : vec3(0.0, 1.0, 0.0);
#else
  vec3 wxNrm = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
#endif
  float wxD = dot(wxNrm, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  wxUp = smoothstep(0.6, 0.85, wxD);
  vec3 wxW = (uInvView * vec4(-vViewPosition, 1.0)).xyz;
  float wxn = wxN(wxW.xz * 0.35) * 0.65 + wxN(wxW.xz * 1.3) * 0.35;
  ${mode === 'dust'
    ? 'float wxSn = smoothstep(0.34, 0.80, wxD) * (0.68 + 0.32 * wxn); wxCov = clamp(uSnow * 0.96, 0.0, 0.92) * wxSn;'
    : mode === 'steel' ? 'wxCov = 0.9 * uBz.x * smoothstep(0.1, 0.8, uBz.z) * smoothstep(0.55, 0.8, wxD); wxUp = 0.0;'
    : mode === 'road'
      ? 'float wxSn = smoothstep(0.15, 0.36, wxD) * smoothstep(0.72, 0.95, wxN(wxW.xz * 0.09) * 0.55 + wxn * 0.45); wxCov = clamp(uSnow, 0.0, 1.0) * wxSn * 0.5;'
      : 'float wxSn = smoothstep(0.15, 0.36, wxD); wxCov = clamp(uSnow * 1.15, 0.0, 0.98) * wxSn;'}   // snow also lies on steep pitched tile roofs; normal foliage gets a lighter dusting; roads are ploughed: only a few slush patches
  wxPud = uWet * smoothstep(0.66 - 0.22 * uWet, 0.74 - 0.22 * uWet, wxn) * wxUp;
  diffuseColor.rgb *= 1.0 - 0.2 * uWet * wxUp - 0.25 * wxPud${mode === 'road' ? ' - 0.3 * clamp(uSnow, 0.0, 1.0) * wxUp' : ''};   // a ploughed road under snow is wet and dark
  vec3 wxSnowCol = vec3(0.68, 0.72, 0.79) * (0.95 + 0.05 * wxn);
${mode === 'dust' || mode === 'steel' ? '' : BLOWN(mode === 'road')}
  diffuseColor.rgb = mix(diffuseColor.rgb, wxSnowCol, wxCov);
}
#include <alphamap_fragment>`;
const COLOR: Record<SnowMode, string> = { surface: makeColor('surface'), dust: makeColor('dust'), road: makeColor('road'), steel: makeColor('steel') };
const makeRough = (road: boolean): string => `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.38, wxPud); roughnessFactor *= 1.0 - 0.25 * uWet * wxUp;${road ? '\nroughnessFactor = mix(roughnessFactor, 0.4, 0.75 * clamp(uSnow, 0.0, 1.0) * wxUp);   // wet asphalt shines' : ''}
roughnessFactor = mix(roughnessFactor, 0.88, wxCov);`;
// S0023: snow also hides the dim night glow of a floodlit roof or ledge (the emission of the landmarks shone through the blanket: a bare turquoise or brown roof); windows, lamps and signs are brighter and stay lit.
const EMIT = `#include <emissivemap_fragment>
totalEmissiveRadiance *= 1.0 - 0.9 * wxCov * (1.0 - smoothstep(0.12, 0.35, max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b))));`;
const ROUGH = makeRough(false), ROUGH_ROAD = makeRough(true);
const patched = new WeakMap<object, (s: unknown, r: unknown) => void>();
function patch(shader: { fragmentShader: string; uniforms: Record<string, { value: unknown }> }, mode: SnowMode): void {
  const f = shader.fragmentShader;
  if (f.includes('uniform float uSnow') || !f.includes('#include <alphamap_fragment>') || !f.includes('varying vec3 vViewPosition') || !f.includes('void main() {')) return;
  Object.assign(shader.uniforms, U, stormU);
  shader.fragmentShader = f.replace('void main() {', FUNCS).replace('#include <alphamap_fragment>', COLOR[mode]).replace('#include <roughnessmap_fragment>', mode === 'road' ? ROUGH_ROAD : ROUGH).replace('#include <emissivemap_fragment>', EMIT);
}
// Every material's onBeforeCompile is wrapped, also the ones that set their own: the wrapper runs theirs first, then the patch.
Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
  configurable: true,
  get(this: THREE.Material): (s: never, r: never) => void {
    let w = patched.get(this);
    if (!w) {
      const own = (this as unknown as { _own?: (s: unknown, r: unknown) => void })._own;
      const mode = (m: THREE.Material): SnowMode => (m.userData?.snowRoad ? 'road' : m.userData?.snowDust ? 'dust' : m.userData?.snowSteel ? 'steel' : 'surface');   // S0017 04: `snowRoad` roads are ploughed
      const fn = function (this: THREE.Material, s: never, r: never) { own?.call(this, s, r); if (!this.userData?.noSnow || this.userData.snowSteel) patch(s, mode(this)); patchStorm(s, U.uInvView); patchCsm(s, U.uInvView); patchHaze(s); };
      fn.toString = () => `${own ? own.toString() : ''}#${this.userData?.noSnow && !this.userData.snowSteel ? 'no-snow' : `weather-${mode(this)}`}#storm#csm#haze`;   // the default program cache key is this text: keep materials with different own code apart
      w = fn as (s: unknown, r: unknown) => void; patched.set(this, w);
    }
    return w as (s: never, r: never) => void;
  },
  set(this: THREE.Material, fn: (s: never, r: never) => void) { (this as unknown as { _own?: unknown })._own = fn; patched.delete(this); },
});

// ---- the blended look ----
export interface WeatherLook { rainAmt: number; snowAmt: number; wet: number; snow: number; lightning: boolean; kind: WeatherKind | null }
export const look: WeatherLook = { rainAmt: 0, snowAmt: 0, wet: 0, snow: 0, lightning: false, kind: null };
const toward = (v: number, goal: number, up: number, down: number, dt: number): number => (goal > v ? Math.min(goal, v + up * dt) : Math.max(goal, v - down * dt));

// S0013 09: the snow cover the ground keeps whatever the weather (the Christmas theme); it is there at once, not blended in
let snowFloor = 0;
export function setSnowFloor(v: number): void { snowFloor = v; }

let forced: WeatherKind | null = null;
/** Debug: show this weather instead of the run's (null = the run's own). Used by the picker and the check scripts. */
let snapNext = false;
let snapWorldNext = false;
export function forceWeather(kind: WeatherKind | null, snap = true): void { forced = kind; snapNext = snap; snapWorldNext = snap; }   // a forced weather shows at once (no blend) unless snap is false (the picker), so a check script can take its shot
/** Consumes a pending instant-weather snap request for world atmosphere (e.g. from forceWeather(kind, true)). */
export function consumeWorldSnap(): boolean { const s = snapWorldNext; snapWorldNext = false; return s; }
export const forcedWeather = (): WeatherKind | null => forced;
/** The weather the game shows now: the debug pick or the run's. */
export const shownWeather = (ph: WeatherCycle): WeatherCycle => (forced ? { ...WEATHER[forced], idx: ph.idx, mult: ph.mult } : ph);

/** Syncs the shared inverse-view uniform to an arbitrary camera (used by debug.ts offscreen snaps so weather & CSM reconstruct world space for that camera). */
export function syncInvView(camera: THREE.Camera): void { U.uInvView.value.copy(camera.matrixWorld); }

/** Per frame: blend rain, snow, wet ground and snow cover toward the weather `ph` (a few seconds for precip; ~10-12 s for ground drying and snow melt; the snow cover grows quickly to a dusting, then slowly to a closed blanket, S0022). */
export function updateLook(dt: number, ph: Weather, camera: THREE.Camera, instant = false): WeatherLook {
  if (snapNext) { instant = true; snapNext = false; }
  const p = ph.precip ?? 0;
  const rainGoal = ph.rain ? p : 0;
  const snowGoal = ph.snow ? p : 0;
  const wetGoal = Math.max(ph.wet ?? 0, 0);
  const snowyGoal = Math.max(ph.snowy ?? 0, snowFloor);
  if (instant) {
    look.rainAmt = rainGoal;
    look.snowAmt = snowGoal;
    look.wet = wetGoal;
    look.snow = snowyGoal;
  } else {
    look.rainAmt = toward(look.rainAmt, rainGoal, 0.45, 0.45, dt);
    look.snowAmt = toward(look.snowAmt, snowGoal, 0.45, 0.45, dt);
    look.wet = toward(look.wet, wetGoal, 0.16, 0.10, dt);
    look.snow = Math.max(snowFloor, toward(look.snow, snowyGoal, look.snow < 0.45 ? 0.12 : 0.03, 0.09, dt));
  }
  look.lightning = !!ph.lightning; look.kind = ph.kind;
  U.uSnow.value = look.snow; U.uWet.value = look.wet; U.uInvView.value.copy(camera.matrixWorld);
  return look;
}

// A visual lightning flash now and then in a thunderstorm; returns the flash strength to add this frame (0 or 1).
let nextFlash = 3;
export function stormFlash(dt: number, on: boolean): number {
  if (!on) { nextFlash = 3; return 0; }
  nextFlash -= dt;
  if (nextFlash > 0) return 0;
  nextFlash = 3.5 + Math.random() * 6;
  return 1;
}

// ---- debug picker: ?wxpick on the address adds a small select box ----
export function installWeatherPicker(): void {
  (window as unknown as { __weather: unknown }).__weather = { set: forceWeather, fade: (k: WeatherKind | null) => forceWeather(k, false), get: forcedWeather, look, kinds: Object.keys(WEATHER) };
  if (!/[?&]wxpick/.test(location.search)) return;
  const sel = document.createElement('select');
  sel.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:50;font:12px monospace';
  sel.innerHTML = '<option value="">weather: run</option>' + Object.values(WEATHER).map((w) => `<option value="${w.kind}">${w.name}</option>`).join('');
  sel.addEventListener('change', () => forceWeather((sel.value || null) as WeatherKind | null, false));
  document.body.appendChild(sel);
}
