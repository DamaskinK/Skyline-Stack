// Everything white in the air (S0022): the calm festive snow of Christmas Kosice and the blizzard of `snow` weather are one system. One instanced mesh, one
// draw call, moved on the GPU: three layers of flakes (fine far snow, the middle, blurred ones at the lens) drawn as streaks along their real path over the
// shutter time, snow blown off the tower's top and off roof edges, halos on street lamps and car lights, and their pools of light on the snow.
// The haze, the drifting snow on the ground and the plaster on the walls are in js/storm-shader.ts and js/weather-look.ts. A look only: nothing here reaches the physics.
import * as THREE from 'three';
import { SNOWFALL } from './config.js';
import { settings } from './settings.js';
import { scene, camera, atm, traffic, nearProc } from './world.js';
import { stormU, STORM_GLSL } from './storm-shader.js';
import { BOXES, newStorm, roofEdges, snowGoal, stepStorm } from './core/blizzard.js';
import { freeObstacles } from './core/freecam.js';
import { newtownFurniture } from './core/placement.js';
import { gustAt } from './physics.js';
import type { Plan } from './core/placement.js';
import type { WeatherKind } from './types.js';

/** What the blizzard needs to know of the run: where the player has to see clearly (the tower's top and the hanging block). */
export interface ClearView { x: number; y: number; z: number; tower: boolean }

const VERT = /* glsl */`
attribute vec4 aSeed;                     // three places (0..1) and a random number
attribute vec4 aKind;                     // kind (0 fine, 1 middle, 2 lens, 3 plume, 4 halo, 5 pool), rank in its layer (0..1), and two numbers of the kind
attribute vec4 aPos;                      // plume: middle of the edge and half its length (0: the tower's top); halo and pool: place and radius
uniform vec3 uVel, uOff, uCamVel, uFlake, uFwd; uniform vec4 uClear, uTop; uniform vec2 uRes; uniform vec2 uFog;
uniform float uFall, uShutter, uPx, uPlume, uHalo, uGain;
varying vec2 vUv; varying vec4 vCol; varying vec4 vShape;
${STORM_GLSL}
vec3 eddy(vec3 p, float t, float s){
  return vec3(sin(p.z * 0.23 + t * 1.3 + s) + 0.5 * sin(p.y * 0.61 - t * 2.3 + s * 2.0), 0.75 * sin(p.x * 0.19 + t * 1.1 + s * 1.7) + 0.35 * sin(p.z * 0.57 + t * 2.7), cos(p.x * 0.21 - t * 1.2 + p.y * 0.25 + s) + 0.5 * cos(p.y * 0.53 + t * 2.1));
}
void hide(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
void main() {
  vUv = position.xy; vCol = vec4(0.0); vShape = vec4(0.0);
  float kind = aKind.x, storm = uBz.x, gust = uBz.y, t = uBzWind.w;
  if (kind > 3.5) {                                                       // light in the snow: added to the picture
    if (uHalo * storm < 0.004 || aPos.w <= 0.0) { hide(); return; }
    vec3 hue = aKind.z < 0.5 ? vec3(1.0, 0.62, 0.28) : aKind.z < 1.5 ? vec3(0.86, 0.92, 1.0) : vec3(1.0, 0.1, 0.05);
    vec4 mv; float dist;
    if (kind > 4.5) {
      vec3 w = aPos.xyz + vec3(position.x, 0.0, position.y) * aPos.w; mv = viewMatrix * vec4(w, 1.0); dist = length(mv.xyz);
      vShape = vec4(5.0, 0.0, 0.0, 0.0);
    } else {
      mv = viewMatrix * vec4(aPos.xyz, 1.0); dist = length(mv.xyz);
      vec3 d = (viewMatrix * vec4(uBzWind.x, -0.16, uBzWind.y, 0.0)).xyz; vec2 dir = length(d.xy) > 0.05 ? normalize(d.xy) : vec2(1.0, 0.0);
      mv.xyz *= max(0.2, 1.0 - 1.2 / max(dist, 1.0));                     // a little towards the camera, out of the post
      mv.xy += position.xy * aPos.w * (0.85 + 0.3 * gust);
      vShape = vec4(4.0, dir, aSeed.w * 40.0);
    }
    float far = 1.0 - smoothstep(uFog.y * 0.55, uFog.y * 1.05, dist);
    vCol = vec4(hue * aKind.w * uHalo * storm * far, 0.0);
    gl_Position = projectionMatrix * mv; return;
  }
  vec3 p, vel; float size, a, soft = 1.0;
  if (kind > 2.5) {                                                       // blown off an edge: it leaps, thins out and is gone
    float life = fract(aSeed.w * 7.31 + uPlume * (0.7 + 0.6 * aSeed.x)), puff = step(0.45, aSeed.y);
    vec3 wd = vec3(uBzWind.x, 0.0, uBzWind.y), e; float on;
    if (aPos.w <= 0.0) { e = uTop.xyz + vec3(-wd.z, 0.0, wd.x) * (aSeed.z - 0.5) * 3.8 + wd * (aSeed.x * 3.4 - 1.4); on = uTop.w; }
    else { vec2 n = vec2(cos(aKind.z), sin(aKind.z)); e = aPos.xyz + vec3(-n.y, 0.0, n.x) * (aSeed.z * 2.0 - 1.0) * aPos.w; on = smoothstep(0.1, 0.65, dot(n, uBzWind.xy)); }
    float reach = (7.0 + 13.0 * aSeed.x) * (0.55 + 0.6 * gust);
    p = e + wd * life * reach + vec3(0.0, 0.15 + (0.5 + 1.5 * aSeed.z) * sqrt(life) - 3.4 * life * life * aSeed.x, 0.0) + eddy(e + wd * life * reach, t * 1.4, aSeed.w * 6.28) * life * 1.3;
    vel = uVel * 0.8;
    size = mix(0.055, 0.35 + 2.6 * life, puff);
    a = pow(sin(3.14159 * min(1.0, life * 1.04)), 0.8) * storm * smoothstep(0.12, 0.85, gust) * on * mix(0.85, 0.062, puff);
    soft = 1.0 - puff;
    if (aPos.w <= 0.0) a *= mix(0.7, 0.45, puff);                          // thin round the tower: the gap under the hanging block stays clear
  } else {
    float box = kind < 0.5 ? ${BOXES[0]}.0 : kind < 1.5 ? ${BOXES[1]}.0 : ${BOXES[2]}.0, k = (6.0 + floor(aSeed.w * 4.99)) / 8.0;   // eighths: see WRAP in js/core/blizzard.ts
    vec3 h = vec3(box * 0.5), c = cameraPosition + uFwd * box * 0.36;
    p = mod(aSeed.xyz * box + uOff * k - c + h, box) + c - h;             // carried by the wind and wrapped into a box in front of the camera
    vec3 e = (h - abs(p - c)) / h;                                        // 0 at the box face: fade there, so the wrap is never seen
    a = clamp(min(min(e.x, e.y), e.z) * 5.0, 0.0, 1.0);
    a *= clamp((uFall * 1.05 - aKind.y) * 20.0, 0.0, 1.0);
    float amp = mix(0.55, 0.8 + 0.7 * gust, storm) * (kind > 1.5 ? 0.25 : 1.0), s = aSeed.w * 6.28;
    vec3 e0 = eddy(p, t, s); vel = uVel * k;
    vel += (e0 - eddy(p - vel * 0.03, t - 0.03, s)) / 0.03 * amp; p += e0 * amp;
    float clump = bzN(vec2((dot(p.xz, uBzWind.xy) - uBzWind.z) * 0.045, (p.y + dot(p.xz, vec2(-uBzWind.y, uBzWind.x))) * 0.09));
    a *= mix(1.0, mix(0.35, 1.25, smoothstep(0.25, 0.75, clump)), storm);   // the snow comes in bursts, not as an even curtain
    size = (kind < 0.5 ? uFlake.x : kind < 1.5 ? uFlake.y : uFlake.z) * (0.65 + 0.7 * fract(aSeed.w * 13.7));
    if (kind > 1.5) { a *= mix(0.1, 0.2, storm); soft = 0.0; }
    else { float nd = length(p - cameraPosition); a *= smoothstep(mix(2.5, 1.0, storm), mix(9.0, 3.0, storm), nd); soft = mix(0.35, 1.0, storm); }      // no hard white disc right at the lens
  }
  if (a < 0.004) { hide(); return; }
  vec4 va = viewMatrix * vec4(p, 1.0); float dist = length(va.xyz);
  if (va.z > -0.45) { hide(); return; }
  // the cone from the eye to the tower's top and the hanging block: the snow in front of them is thinner
  vec3 tc = uClear.xyz - cameraPosition; float cd = length(tc), al = dot(p - cameraPosition, tc / cd), off = length(p - cameraPosition - tc / cd * al);
  float cone = uClear.w > 0.0 && al < cd + 4.0 ? smoothstep(0.55, 1.7, (off / max(al, 0.2)) / (uClear.w / cd)) : 1.0;
  a *= mix(1.0, mix(0.22, 1.0, cone), storm);
  a *= 1.0 - smoothstep(uFog.x, uFog.y, dist) * 0.9;
  vec3 rel = vel - uCamVel; float rl = length(rel); if (rl > 34.0) rel *= 34.0 / rl;
  vec4 vb = viewMatrix * vec4(p - rel * uShutter, 1.0); if (vb.z > -0.4) vb.xyz = mix(va.xyz, vb.xyz, clamp((va.z + 0.4) / (va.z - vb.z), 0.0, 1.0));
  vec4 ca = projectionMatrix * va, cb = projectionMatrix * vb;
  vec2 na = ca.xy / ca.w, nb = cb.xy / cb.w, d = (na - nb) * uRes * 0.5; float len = length(d); vec2 dir = len > 0.01 ? d / len : vec2(1.0, 0.0);
  len = min(len, uRes.y * 0.16);
  float px = size * uPx / -va.z, w = max(px * 0.5, 0.75); a *= min(1.0, max(0.3, px * 0.5 / w));
  a *= mix(1.0, w / (w + len * 0.5), 0.42);                               // the same light spread over a longer trace
  vec2 o = dir * position.x * (len * 0.5 + w) + vec2(-dir.y, dir.x) * position.y * w;
  vec2 mid = na - dir * len / uRes;
  gl_Position = vec4((mid + o * 2.0 / uRes) * ca.w, ca.z, ca.w);
  vUv = vec2(position.x * (len * 0.5 + w) / w, position.y); vShape = vec4(0.0, len * 0.5 / w, soft, 0.0);
  a = min(1.0, a * uGain);
  vCol = vec4(1.0, 1.0, 1.0, a);
}`;
const FRAG = /* glsl */`
uniform vec3 uSnowCol;
varying vec2 vUv; varying vec4 vCol; varying vec4 vShape;
${STORM_GLSL}
void main() {
  if (vShape.x > 4.5) {                                                   // a pool of light on the snow
    float r = length(vUv), f = max(0.0, 1.0 - r); gl_FragColor = vec4(vCol.rgb * f * f * 0.9, 0.0);
  } else if (vShape.x > 3.5) {                                            // a lamp in the driven snow: a hot heart, a wide halo, and flakes racing through the light
    float r = length(vUv); if (r > 1.0) discard;
    vec2 q = vec2(dot(vUv, vShape.yz), dot(vUv, vec2(-vShape.z, vShape.y)));
    float rush = bzN(vec2(q.x * 3.2 - uBzWind.z * 0.55 + vShape.w, q.y * 17.0 + vShape.w)), e = 1.0 - r;
    float f = 0.85 * exp(-r * r * 260.0) + 0.42 * exp(-r * r * 26.0) + 0.26 * e * e * (0.45 + 1.1 * smoothstep(0.35, 0.85, rush));
    gl_FragColor = vec4(vCol.rgb * f, 0.0);
  } else {
    float d = length(vec2(max(abs(vUv.x) - vShape.y, 0.0), vUv.y)), f = clamp(1.0 - d * d, 0.0, 1.0); f = mix(f * f, f, vShape.z);
    float along = vUv.x / (vShape.y + 1.0); f *= mix(1.0, 1.0 - along * along, min(1.0, vShape.y * 0.25));       // a streak thins out at both ends
    float a = f * vCol.a; gl_FragColor = vec4(uSnowCol * a, a);
  }
  #include <colorspace_fragment>
}`;

const storm = newStorm();
let gustT = 0;
let mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> | null = null, builtFor = '';
let fixed = 0, flakes = 0, roofsAt = 0, roofsN = 0, eachN = 0, lampAt = 0, lampN = 0, carAt = 0, carN = 0;
let kindA: THREE.InstancedBufferAttribute, posA: THREE.InstancedBufferAttribute;
const LAMP_Y = 5.6;

function build(): void {
  if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
  const q = settings.quality; builtFor = q;
  const N = SNOWFALL.flakes[q] ?? SNOWFALL.flakes.high, P = SNOWFALL.plume[q] ?? SNOWFALL.plume.high, H = SNOWFALL.halo[q] ?? SNOWFALL.halo.high;
  roofsN = P.roofs; eachN = P.each; lampN = H.lamps; carN = H.cars;
  // the lights first, then the plumes, then the flakes sorted by rank: a thinner snowfall draws fewer instances
  lampAt = 0; carAt = lampN * 2; const topAt = carAt + carN * 2; roofsAt = topAt + P.top; fixed = roofsAt + roofsN * eachN; flakes = N.fine + N.mid + N.lens;
  const n = fixed + flakes, seed = new Float32Array(n * 4), kind = new Float32Array(n * 4), pos = new Float32Array(n * 4);
  let s = 0x2f6b1d; const r = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };       // a fixed sequence: the same flakes every time
  for (let i = 0; i < n * 4; i++) seed[i] = r();
  for (let i = 0; i < lampN; i++) { kind.set([4, 0, 0, 1], (lampAt + 2 * i) * 4); kind.set([5, 0, 0, 1], (lampAt + 2 * i + 1) * 4); }
  for (let i = 0; i < carN; i++) { kind.set([4, 0, 1, 0], (carAt + 2 * i) * 4); kind.set([4, 0, 2, 0], (carAt + 2 * i + 1) * 4); }
  for (let i = topAt; i < fixed; i++) kind.set([3, 0, 0, 0], i * 4);
  for (let i = topAt; i < roofsAt; i++) pos[i * 4 + 3] = 0;
  const order: [number, number][] = [];
  ([N.fine, N.mid, N.lens]).forEach((c, k) => { for (let i = 0; i < c; i++) order.push([k, (i + 0.5) / c]); });
  order.sort((a, b) => a[1] - b[1]).forEach(([k, rank], i) => kind.set([k, rank, 0, 0], (fixed + i) * 4));
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  kindA = new THREE.InstancedBufferAttribute(kind, 4); posA = new THREE.InstancedBufferAttribute(pos, 4); kindA.setUsage(THREE.DynamicDrawUsage); posA.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aKind', kindA); geo.setAttribute('aPos', posA);
  const v3 = (): { value: THREE.Vector3 } => ({ value: new THREE.Vector3() });
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,                             // colours times their alpha: flakes cover, lights (alpha 0) add, in one draw
    uniforms: { ...stormU, uVel: v3(), uOff: v3(), uCamVel: v3(), uFlake: v3(), uFwd: v3(), uSnowCol: v3(), uClear: { value: new THREE.Vector4() }, uTop: { value: new THREE.Vector4() }, uRes: { value: new THREE.Vector2(1280, 720) }, uFog: { value: new THREE.Vector2() },
      uFall: { value: 0 }, uShutter: { value: 0.02 }, uPx: { value: 700 }, uPlume: { value: 0 }, uHalo: { value: 0 }, uGain: { value: 1 } },
  });
  mesh = new THREE.Mesh(geo, mat); mesh.name = 'snowfall'; mesh.frustumCulled = false; mesh.renderOrder = 19;
  const res = new THREE.Vector2();
  mesh.onBeforeRender = (rr, _s, cam) => { const rt = rr.getRenderTarget(); if (rt) res.set(rt.width, rt.height); else rr.getDrawingBufferSize(res); const u = mat.uniforms; u.uRes.value.copy(res); u.uPx.value = (cam as THREE.PerspectiveCamera).projectionMatrix.elements[5] * res.y / 2; };
  scene.add(mesh); placedFor = undefined;
}

// Where the plot's roof edges and street lamps are: read once per plot from the plan of its streets.
let placedFor: THREE.Object3D | null | undefined, lookAgain = 0;
function place(): void {
  const near = scene.getObjectByName('near-ring') ?? null; if (near === placedFor) return; placedFor = near;
  const plan = near?.userData.plan as (Plan & { osm?: { buildings: { h?: number; lv?: number }[] } }) | undefined, ox = near?.position.x ?? 0, oz = near?.position.z ?? 0;
  const edges = plan?.osm ? roofEdges(freeObstacles(plan.site.buildings, plan.osm.buildings, []).map((o) => ({ r: o.r, h: o.h })), roofsN) : [];
  for (let i = 0; i < roofsN; i++) for (let j = 0; j < eachN; j++) {
    const at = roofsAt + i * eachN + j, e = edges[i];
    kindA.setZ(at, e ? Math.atan2(e.nz, e.nx) : 0); posA.setXYZW(at, e ? e.x + ox : 0, e ? e.y : -900, e ? e.z + oz : 0, e ? e.half : 1);
  }
  const lamps: number[][] = plan ? plan.lamps.map(([x, y, z, rot]) => [x + ox, y, z + oz, rot]) : near ? [] : newtownFurniture().lamps.map(([x, z, rot]) => [x + nearProc.position.x, 0.06, z + nearProc.position.z, rot]);
  lamps.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]));
  for (let i = 0; i < lampN; i++) {
    const l = lamps[i], x = l ? l[0] - Math.cos(l[3]) * 1.3 : 0, z = l ? l[2] + Math.sin(l[3]) * 1.3 : 0;      // the arm of the street lamp model
    posA.setXYZW(lampAt + 2 * i, x, l ? l[1] + LAMP_Y : 0, z, l ? 6 : 0); posA.setXYZW(lampAt + 2 * i + 1, x, l ? l[1] + 0.1 : 0, z, l ? 7.5 : 0);
  }
  kindA.needsUpdate = posA.needsUpdate = true;
}
/** Head and tail lights of the nearest cars, moved with them every frame while they glow. */
function placeCars(): void {
  const c = camera.position, near = traffic.spots().map((s) => ({ ...s, d: Math.hypot(s.x - c.x, s.z - c.z) })).filter((s) => s.d < 190).sort((a, b) => a.d - b.d);
  for (let i = 0; i < carN; i++) {
    const s = near[i], h = carAt + 2 * i, k = s ? ((c.x - s.x) * s.hx + (c.z - s.z) * s.hz) / Math.max(s.d, 1) : 0;       // +1: it comes towards the camera
    const show = s ? Math.min(1, (190 - s.d) / 50) : 0, L = s?.bus ? 0.4 : 2.0;
    if (s) { posA.setXYZW(h, s.x + s.hx * L, 0.75, s.z + s.hz * L, 3.1); posA.setXYZW(h + 1, s.x - s.hx * L, 0.85, s.z - s.hz * L, 1.7); } else { posA.setW(h, 0); posA.setW(h + 1, 0); }
    kindA.setW(h, show * Math.max(0, k) * 0.9); kindA.setW(h + 1, show * Math.max(0, -k) * 0.8);
  }
  for (const a of [kindA, posA]) { a.clearUpdateRanges?.(); a.addUpdateRange?.(carAt * 4, carN * 8); a.needsUpdate = true; }
}

const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const lastCam = new THREE.Vector3(), fwd = new THREE.Vector3(), camVel = new THREE.Vector3();
const DAY = new THREE.Vector3(0.88, 0.94, 1.0), NIGHT = new THREE.Vector3(0.5, 0.55, 0.68);
/** The storm now: for the sound (js/audio.ts), the trees (js/vegetation.ts) and the browser checks. */
export const stormNow: Readonly<typeof storm> = storm;
if (typeof window !== 'undefined') (window as unknown as { __storm: unknown }).__storm = storm;

/** Per frame, after the camera is placed: all snow in the air for the weather `kind`. `runT`: the run's own clock (its gusts are the storm's gusts); null while no run is moving (menu, flights, pause, free camera): the storm then blows on by itself. */
export function updateSnowfall(dt: number, kind: WeatherKind, xmas: boolean, wind: { x: number; z: number }, runT: number | null, clock: number, instant: boolean, view: ClearView | null): void {
  gustT = runT ?? gustT + dt;
  stepStorm(storm, dt, snowGoal(kind, xmas), gustAt(gustT), Math.atan2(wind.z, wind.x), instant, reduce?.matches ?? false);
  stormU.uBz.value.set(storm.storm, storm.gust, storm.build, 0); stormU.uBzWind.value.set(storm.dx, storm.dz, storm.travel % 40000, clock);
  if (storm.fall <= 0.004) { if (mesh) mesh.visible = false; return; }
  if (!mesh || builtFor !== settings.quality) build();
  const m = mesh as NonNullable<typeof mesh>, u = m.material.uniforms, S = storm.storm, low = settings.quality === 'low';
  m.visible = true; m.geometry.instanceCount = fixed + Math.ceil(flakes * Math.min(1, storm.fall * 1.05));
  camera.getWorldDirection(fwd); camVel.subVectors(camera.position, lastCam).divideScalar(Math.max(dt, 1e-3)); lastCam.copy(camera.position); if (camVel.length() > 200) camVel.set(0, 0, 0);
  u.uFwd.value.copy(fwd); u.uCamVel.value.copy(camVel); u.uVel.value.set(...storm.vel); u.uOff.value.set(...storm.off);
  const mix = (a: number, b: number): number => a + (b - a) * S;
  u.uFall.value = storm.fall; u.uPlume.value = storm.plume; u.uShutter.value = mix(0.007, 0.034);
  u.uFlake.value.set(mix(0.24, 0.075), mix(0.21, 0.065), mix(0.06, 0.05)).multiplyScalar(low ? 1.25 : 1);
  u.uGain.value = mix(0.95, low ? 1.25 : 1.45);
  u.uFog.value.set((scene.fog as THREE.Fog).near * 0.7, (scene.fog as THREE.Fog).far * 0.85);
  u.uSnowCol.value.lerpVectors(DAY, NIGHT, Math.min(1, Math.max(0, (atm.night - 0.35) / 0.6)) * (0.45 + 0.55 * S));
  const night = Math.min(1, Math.max(0, (atm.night - 0.12) / 0.75)); u.uHalo.value = night;
  if (view) { stormU.uBzTop.value.set(view.x, view.y, view.z, 1); u.uClear.value.set(view.x, view.y + 3.2, view.z, 6.5); u.uTop.value.set(view.x, view.y + 0.1, view.z, view.tower ? 1 : 0); } else { stormU.uBzTop.value.w = 0; u.uClear.value.w = 0; u.uTop.value.w = 0; }
  if (S > 0.01) { if (lookAgain-- <= 0 || placedFor === undefined) { lookAgain = 45; place(); } if (night > 0.01) placeCars(); }
}
