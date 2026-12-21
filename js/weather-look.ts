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
import type { Weather, WeatherCycle, WeatherKind } from './types.js';

// ---- the surface patch: every standard or Lambert material gets snow and wet-ground terms in its fragment shader ----
const U = { uSnow: { value: 0 }, uWet: { value: 0 }, uInvView: { value: new THREE.Matrix4() } };
const FUNCS = `uniform float uSnow; uniform float uWet; uniform mat4 uInvView;
float wxH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wxN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wxH(i), wxH(i + vec2(1.0, 0.0)), f.x), mix(wxH(i + vec2(0.0, 1.0)), wxH(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {`;
type SnowMode = 'surface' | 'dust' | 'road';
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
    : mode === 'road'
      ? 'float wxSn = smoothstep(0.15, 0.36, wxD) * smoothstep(0.72, 0.95, wxN(wxW.xz * 0.09) * 0.55 + wxn * 0.45); wxCov = clamp(uSnow, 0.0, 1.0) * wxSn * 0.5;'
      : 'float wxSn = smoothstep(0.15, 0.36, wxD); wxCov = clamp(uSnow * 1.15, 0.0, 0.98) * wxSn;'}   // snow also lies on steep pitched tile roofs; normal foliage gets a lighter dusting; roads are ploughed: only a few slush patches
  wxPud = uWet * smoothstep(0.66 - 0.22 * uWet, 0.74 - 0.22 * uWet, wxn) * wxUp;
  diffuseColor.rgb *= 1.0 - 0.2 * uWet * wxUp - 0.25 * wxPud${mode === 'road' ? ' - 0.3 * clamp(uSnow, 0.0, 1.0) * wxUp' : ''};   // a ploughed road under snow is wet and dark
  vec3 wxSnowCol = vec3(0.68, 0.72, 0.79) * (0.95 + 0.05 * wxn);
  diffuseColor.rgb = mix(diffuseColor.rgb, wxSnowCol, wxCov);
}
#include <alphamap_fragment>`;
const COLOR: Record<SnowMode, string> = { surface: makeColor('surface'), dust: makeColor('dust'), road: makeColor('road') };
const makeRough = (road: boolean): string => `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.38, wxPud); roughnessFactor *= 1.0 - 0.25 * uWet * wxUp;${road ? '\nroughnessFactor = mix(roughnessFactor, 0.4, 0.75 * clamp(uSnow, 0.0, 1.0) * wxUp);   // wet asphalt shines' : ''}
roughnessFactor = mix(roughnessFactor, 0.88, wxCov);`;
const ROUGH = makeRough(false), ROUGH_ROAD = makeRough(true);
const patched = new WeakMap<object, (s: unknown, r: unknown) => void>();
function patch(shader: { fragmentShader: string; uniforms: Record<string, { value: unknown }> }, mode: SnowMode): void {
  const f = shader.fragmentShader;
  if (f.includes('uniform float uSnow') || !f.includes('#include <alphamap_fragment>') || !f.includes('varying vec3 vViewPosition') || !f.includes('void main() {')) return;
  Object.assign(shader.uniforms, U);
  shader.fragmentShader = f.replace('void main() {', FUNCS).replace('#include <alphamap_fragment>', COLOR[mode]).replace('#include <roughnessmap_fragment>', mode === 'road' ? ROUGH_ROAD : ROUGH);
}
// Every material's onBeforeCompile is wrapped, also the ones that set their own: the wrapper runs theirs first, then the patch.
Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
  configurable: true,
  get(this: THREE.Material): (s: never, r: never) => void {
    let w = patched.get(this);
    if (!w) {
      const own = (this as unknown as { _own?: (s: unknown, r: unknown) => void })._own;
      const mode = (m: THREE.Material): SnowMode => (m.userData?.snowRoad ? 'road' : m.userData?.snowDust ? 'dust' : 'surface');   // S0017 04: `snowRoad` roads are ploughed
      const fn = function (this: THREE.Material, s: never, r: never) { own?.call(this, s, r); if (!this.userData?.noSnow) patch(s, mode(this)); patchCsm(s, U.uInvView); };
      fn.toString = () => `${own ? own.toString() : ''}#${this.userData?.noSnow ? 'no-snow' : `weather-${mode(this)}`}#csm`;   // the default program cache key is this text: keep materials with different own code apart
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

/** Per frame: blend rain, snow, wet ground and snow cover toward the weather `ph` (a few seconds for precip; ~10-12 s for ground drying and snow melt). */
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
    look.snow = Math.max(snowFloor, toward(look.snow, snowyGoal, 0.12, 0.09, dt));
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
