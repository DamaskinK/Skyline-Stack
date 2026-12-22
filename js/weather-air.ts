// What moves in the air of every weather but the blizzard (S0036): drizzle, rain and cloudbursts, driven sand, rings of the drops on the ground, on the tower's top and on
// the hanging block, the light round street lamps and cars in rain and mist with its reflection on wet ground, leaves and the lines of the wind. One instanced mesh, one draw
// call, moved on the GPU, in a box in front of whatever camera looks, so the free camera stands in the same rain. The sheets of rain, the fog banks, the cloud shadows and the
// wet ground are in js/air-shader.ts; the numbers are AIR in js/config.ts. A look only: nothing here reaches the physics.
import * as THREE from 'three';
import { AIR } from './config.js';
import { settings } from './settings.js';
import { scene, camera, atm } from './world.js';
import { airU } from './air-shader.js';
import { stormU, STORM_GLSL } from './storm-shader.js';
import { AIR_BOXES, airDrops, airShows, airWind, haloShow, leafShow, newAir, stepAir, streakShow } from './core/weather-air.js';
import { carSpots, lampSpots } from './night-lights.js';
import { gustAt } from './physics.js';
import type { WeatherLook } from './weather-look.js';
import type { Weather } from './types.js';

/** Where the player has to see clearly and where drops land high up: the tower's top and the hanging block's roof (null: none). */
export interface AirView { x: number; y: number; z: number; block: { x: number; y: number; z: number } | null }

const VERT = /* glsl */`
attribute vec4 aSeed;                     // three places (0..1) and a random number
attribute vec4 aKind;                     // kind (0 far, 1 middle, 2 lens, 3 ring on the ground, 4 ring high up, 5 leaf, 6 wind line, 7 light, 8 its reflection), rank in its layer (0..1), colour of the light, strength
attribute vec4 aPos;                      // light: place and radius
uniform vec3 uVel, uOff, uCamVel, uFwd; uniform vec4 uTop, uBlock, uShow; uniform vec2 uRes, uFog, uRun; uniform vec3 uRain;
uniform float uDrops, uShutter, uPx, uSplashBox, uGrain, uSpeed, uLine; uniform float uFine;
uniform vec4 uAir; uniform vec4 uAirWind; uniform vec4 uAirGust;
varying vec2 vUv; varying vec4 vCol; varying vec4 vShape;
${STORM_GLSL}
void hide(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
float farFade(float dist){ return 1.0 - smoothstep(uFog.x, uFog.y, dist) * 0.92; }
void main() {
  vUv = position.xy; vCol = vec4(0.0); vShape = vec4(0.0);
  float kind = aKind.x, t = uAirWind.w, gust = uAirGust.x;
  if (kind > 6.5) {                                                       // light in the wet air (added), and on the wet ground under it
    float k = uShow.z * aKind.w; if (k < 0.004 || aPos.w <= 0.0) { hide(); return; }
    vec3 hue = aKind.z < 0.5 ? vec3(1.0, 0.62, 0.28) : aKind.z < 1.5 ? vec3(0.86, 0.92, 1.0) : vec3(1.0, 0.1, 0.05);
    vec4 mv; float dist;
    if (kind > 7.5) {                                                     // a long smear towards the eye, as on wet asphalt
      vec2 to = cameraPosition.xz - aPos.xz; float l = length(to); to /= max(l, 0.1); float reach = min(l * 0.35, aPos.w * 2.6), wide = aPos.w * 0.26;
      vec3 w = aPos.xyz + vec3(to.x, 0.0, to.y) * (position.y * 0.5 + 0.42) * reach + vec3(-to.y, 0.0, to.x) * position.x * wide;
      mv = viewMatrix * vec4(w, 1.0); dist = length(mv.xyz); vShape = vec4(8.0, 0.0, 0.0, aSeed.w * 40.0); k *= uShow.w;
    } else {
      mv = viewMatrix * vec4(aPos.xyz, 1.0); dist = length(mv.xyz);
      mv.xyz *= max(0.2, 1.0 - 1.2 / max(dist, 1.0));                     // a little towards the camera, out of the post
      mv.xy += position.xy * aPos.w; vec3 d = (viewMatrix * vec4(uVel, 0.0)).xyz; vec2 dir = length(d.xy) > 0.3 ? normalize(d.xy) : vec2(0.0, -1.0);
      vShape = vec4(7.0, dir, aSeed.w * 40.0);
    }
    vCol = vec4(hue * k * (1.0 - smoothstep(uFog.y * 0.6, uFog.y * 1.05, dist)), 0.0);
    gl_Position = projectionMatrix * mv; return;
  }
  if (kind > 2.5 && kind < 4.5) {                                         // a ring where a drop lands, new place for every drop
    float rate = 2.2 + aSeed.w * 1.6, tt = t * rate + aSeed.z * 13.0, life = fract(tt), n = floor(tt);
    if (aKind.y > uFine * 1.05) { hide(); return; }                       // only drops of water splash, sand does not
    vec2 h = vec2(bzH(vec2(aSeed.x * 91.0 + n * 0.17, n * 0.31)), bzH(vec2(aSeed.y * 77.0 - n * 0.23, n * 0.47 + 3.0))); vec3 p; float s = 0.06 + 0.2 * life;
    if (kind < 3.5) {
      vec2 c = cameraPosition.xz + uFwd.xz / max(0.2, length(uFwd.xz)) * uSplashBox * 0.62, q = mod(h * uSplashBox - c + uSplashBox * 0.5, uSplashBox) + c - uSplashBox * 0.5;
      p = vec3(q.x, 0.13, q.y); s *= 1.3;
    } else {
      vec4 top = aSeed.w < 0.55 ? uTop : uBlock; if (top.w < 0.5) { hide(); return; }
      p = top.xyz + vec3((h.x - 0.5) * 3.7, 0.05, (h.y - 0.5) * 3.7);
    }
    vec4 mv = viewMatrix * vec4(p, 1.0); float dist = length(mv.xyz), px = s * uPx / max(0.1, -mv.z), grow = max(1.0, 1.6 / px);
    mv = viewMatrix * vec4(p + vec3(position.x, 0.0, position.y) * s * grow + vec3(0.0, 0.05 * life, 0.0), 1.0);
    float a = (1.0 - life) * uShow.w * (kind < 3.5 ? 0.52 : 0.34) / grow * farFade(dist);
    if (a < 0.01) { hide(); return; }
    vCol = vec4(uRain, a); vShape = vec4(3.0, 0.35 + 0.55 * life, max(0.12, 1.2 / px), 0.0); gl_Position = projectionMatrix * mv; return;
  }
  if (kind > 4.5 && kind < 5.5) {                                         // a leaf, tumbling
    float a = uShow.x, box = ${AIR_BOXES[1]}.0; if (a < 0.01) { hide(); return; }
    vec3 h = vec3(box * 0.5), c = cameraPosition + uFwd * box * 0.55, p = mod(aSeed.xyz * box + vec3(uRun.x, -t * (0.35 + 0.5 * aSeed.w), uRun.y) * 0.75 + vec3(sin(t * 1.3 + aSeed.w * 40.0), 0.7 * sin(t * 2.1 + aSeed.x * 40.0), cos(t * 1.1 + aSeed.y * 40.0)) * 1.1 - c + h, box) + c - h;
    vec3 e = (h - abs(p - c)) / h; a *= clamp(min(min(e.x, e.y), e.z) * 5.0, 0.0, 1.0) * smoothstep(3.0, 9.0, length(p - cameraPosition));
    float r1 = t * (2.0 + 3.0 * aSeed.x) + aSeed.w * 40.0, r2 = t * (1.4 + 2.6 * aSeed.y) + aSeed.z * 40.0, s = 0.11 + 0.07 * aSeed.z;
    vec3 ax = vec3(cos(r1), 0.4 * sin(r2), sin(r1)), ay = normalize(cross(ax, vec3(sin(r2), cos(r2), 0.3)));
    vec4 mv = viewMatrix * vec4(p + (ax * position.x * 0.62 + ay * position.y) * s, 1.0); a *= farFade(length(mv.xyz));
    vec3 col = aSeed.y < 0.4 ? vec3(0.36, 0.3, 0.07) : aSeed.y < 0.75 ? vec3(0.2, 0.24, 0.06) : vec3(0.4, 0.17, 0.05);
    vCol = vec4(col * (0.7 + 0.6 * abs(ay.y)) * uShow.y, a); vShape = vec4(5.0, 0.0, 0.0, 0.0); gl_Position = projectionMatrix * mv; return;
  }
  // everything that is drawn as a trace of its own way: drops, sand, the lines of the wind
  float line = step(5.5, kind), box = kind < 0.5 ? ${AIR_BOXES[0]}.0 : kind < 1.5 || line > 0.5 ? ${AIR_BOXES[1]}.0 : ${AIR_BOXES[2]}.0, k = (6.0 + floor(aSeed.w * 4.99)) / 8.0;   // eighths: see AIR_WRAP in js/core/weather-air.ts
  vec3 h = vec3(box * 0.5), c = cameraPosition + uFwd * box * 0.4, p, vel; float a, soft = 0.0, w0;
  if (line > 0.5) {
    p = mod(aSeed.xyz * box + vec3(uRun.x, 0.0, uRun.y) * 2.0 + vec3(0.0, sin(t * 0.7 + aSeed.w * 30.0) * 0.8, 0.0) - c + h, box) + c - h; vel = vec3(uAirWind.x, 0.0, uAirWind.y) * (1.0 + uSpeed * 0.075) / uShutter; a = uLine; w0 = 0.02;
  } else {
    if (aKind.y > uDrops) { hide(); return; }
    p = mod(aSeed.xyz * box + uOff * k - c + h, box) + c - h; vel = uVel * k;
    float s = aSeed.w * 6.28, wob = mix(0.35, 0.12, uAirGust.y) + uGrain * 0.9;                                       // drizzle floats, sand whirls
    p += vec3(sin(p.y * 0.31 + t * 1.1 + s), uGrain * sin(p.x * 0.23 + t * 1.9 + s), cos(p.y * 0.27 - t * 0.9 + s)) * wob;
    // it comes in gusts: lanes of thicker and thinner rain that walk with the wind
    float u = dot(p.xz, uAirWind.xy), v = dot(p.xz, vec2(-uAirWind.y, uAirWind.x)), lane = bzN(vec2((u - uAirWind.z) * 0.05 + p.y * 0.03, v * 0.05));
    a = mix(0.75, 1.0, gust) * mix(1.0, mix(0.4, 1.3, smoothstep(0.28, 0.72, lane)), max(uAir.x, uGrain));
    a *= clamp((uDrops * 1.05 - aKind.y) * 20.0, 0.0, 1.0);
    w0 = kind < 0.5 ? 0.027 : kind < 1.5 ? 0.017 : 0.008; a *= kind < 0.5 ? 0.85 : kind < 1.5 ? 0.95 : 0.3; if (kind > 1.5) soft = 1.0;
    a *= mix(uShow.w, 1.0, uGrain);
  }
  vec3 e = (h - abs(p - c)) / h; a *= clamp(min(min(e.x, e.y), e.z) * 5.0, 0.0, 1.0);                                  // faded at the faces of the box, so the wrap is never seen
  if (a < 0.004) { hide(); return; }
  float nd = length(p - cameraPosition); if (kind < 1.5 || line > 0.5) a *= smoothstep(1.5, 6.0, nd);
  vec4 va = viewMatrix * vec4(p, 1.0); if (va.z > -0.45) { hide(); return; }
  if (uTop.w > 0.5 && line < 0.5) {                                       // thinner in front of the tower's top and the hanging block
    vec3 tc = uTop.xyz + vec3(0.0, 3.2, 0.0) - cameraPosition; float cd = length(tc), al = dot(p - cameraPosition, tc / cd), off = length(p - cameraPosition - tc / cd * al);
    if (al < cd + 4.0) a *= mix(0.45, 1.0, smoothstep(0.55, 1.7, (off / max(al, 0.2)) / (6.0 / cd)));
  }
  a *= farFade(nd);
  vec3 rel = vel - uCamVel * (1.0 - line); float rl = length(rel); if (rl > 34.0) rel *= 34.0 / rl;
  vec4 vb = viewMatrix * vec4(p - rel * uShutter, 1.0); if (vb.z > -0.4) vb.xyz = mix(va.xyz, vb.xyz, clamp((va.z + 0.4) / (va.z - vb.z), 0.0, 1.0));
  vec4 ca = projectionMatrix * va, cb = projectionMatrix * vb;
  vec2 na = ca.xy / ca.w, nb = cb.xy / cb.w, d = (na - nb) * uRes * 0.5; float len = length(d); vec2 dir = len > 0.01 ? d / len : vec2(0.0, 1.0);
  len = min(len, uRes.y * mix(0.14, 0.3, soft));
  float px = w0 * uPx / -va.z, w = max(px, 0.7); a *= min(1.0, max(0.42, px / w));
  vec2 o = dir * position.x * (len * 0.5 + w) + vec2(-dir.y, dir.x) * position.y * w, mid = na - dir * len / uRes;
  gl_Position = vec4((mid + o * 2.0 / uRes) * ca.w, ca.z, ca.w);
  vUv = vec2(position.x * (len * 0.5 + w) / w, position.y); vShape = vec4(0.0, len * 0.5 / w, soft, 0.0);
  float upw = smoothstep(-0.12, 0.1, (p.y - cameraPosition.y) / max(nd, 0.1)) * (1.0 - uGrain);                     // against the bright sky a drop is darker than what is behind it, against the city brighter
  vCol = vec4(line > 0.5 ? vec3(0.9) * (0.35 + 0.65 * uShow.y) : mix(uRain, uRain * mix(1.25, 0.6, uShow.y), upw) * mix(1.0, aSeed.w < 0.6 ? 0.45 : 1.3, uGrain), min(1.0, a));   // sand: dark and light grains, or nothing would show against its own haze
}`;
const FRAG = /* glsl */`
varying vec2 vUv; varying vec4 vCol; varying vec4 vShape;
uniform vec4 uAirWind; uniform float uFine;
${STORM_GLSL}
void main() {
  if (vShape.x > 7.5) {                                                   // a lamp in the wet ground: long, broken by the ripples
    float y = 0.5 + 0.5 * vUv.y, f = (1.0 - vUv.x * vUv.x) * smoothstep(0.0, 0.18, y) * (1.0 - y) * (1.0 - y); f *= f * (0.45 + 1.1 * bzN(vec2(vUv.x * 2.0 + vShape.w, y * 13.0 - uAirWind.w * 1.3)));
    gl_FragColor = vec4(vCol.rgb * f * 2.1, 0.0);
  } else if (vShape.x > 6.5) {                                            // a lamp in mist or rain: a hot heart, a wide halo, drops falling through the light
    float r = length(vUv); if (r > 1.0) discard;
    vec2 q = vec2(dot(vUv, vShape.yz), dot(vUv, vec2(-vShape.z, vShape.y))); float e = 1.0 - r, rush = bzN(vec2(q.x * 2.2 - uAirWind.w * 7.0 + vShape.w, q.y * 21.0 + vShape.w));
    float f = 0.7 * exp(-r * r * 240.0) + 0.36 * exp(-r * r * 22.0) + 0.24 * e * e * mix(1.0, 0.4 + 1.2 * smoothstep(0.35, 0.85, rush), uFine);
    gl_FragColor = vec4(vCol.rgb * f, 0.0);
  } else if (vShape.x > 4.5) {                                            // a leaf: a pointed oval
    float d = abs(vUv.x) + vUv.y * vUv.y; if (d > 1.0) discard; float a = vCol.a * smoothstep(1.0, 0.8, d); gl_FragColor = vec4(vCol.rgb * a, a);
  } else if (vShape.x > 2.5) {                                            // a ring on the ground with the splash in its middle
    float r = length(vUv), a = vCol.a * ((1.0 - smoothstep(vShape.z * 0.6, vShape.z * 1.4, abs(r - vShape.y))) + 0.8 * (1.0 - smoothstep(0.0, 0.3, r)) * step(vShape.y, 0.6)); if (a < 0.01) discard;
    a = min(1.0, a); gl_FragColor = vec4(vCol.rgb * a, a);
  } else {
    float d = length(vec2(max(abs(vUv.x) - vShape.y, 0.0), vUv.y)), f = clamp(1.0 - d * d, 0.0, 1.0); f = mix(f, f * f, vShape.z);
    float along = vUv.x / (vShape.y + 1.0); f *= mix(1.0, 1.0 - along * along, min(1.0, vShape.y * 0.25));             // a trace thins out at both ends
    float a = f * vCol.a; gl_FragColor = vec4(vCol.rgb * a, a);
  }
  #include <colorspace_fragment>
}`;

const air = newAir();
let mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> | null = null, builtFor = '', kindA: THREE.InstancedBufferAttribute, posA: THREE.InstancedBufferAttribute;
let lampN = 0, carN = 0, carAt = 0, fixed = 0, drops = 0;

function build(): void {
  if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
  const q = settings.quality; builtFor = q;
  const N = AIR.drops[q] ?? AIR.drops.high, H = AIR.lights[q] ?? AIR.lights.high;
  // the lights, the rings, the leaves and the lines first, then the drops sorted by rank: a thin rain draws fewer instances
  lampN = H.lamps; carN = H.cars; carAt = lampN * 2; const ringAt = carAt + carN * 2, topAt = ringAt + N.ground, leafAt = topAt + N.top, lineAt = leafAt + N.leaf; fixed = lineAt + N.streak; drops = N.far + N.mid + N.lens;
  const n = fixed + drops, seed = new Float32Array(n * 4), kind = new Float32Array(n * 4), pos = new Float32Array(n * 4);
  let s = 0x51a7c3; const r = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };       // a fixed sequence: the same drops every time
  for (let i = 0; i < n * 4; i++) seed[i] = r();
  for (let i = 0; i < lampN + carN; i++) { const hue = i < lampN ? 0 : 1; kind.set([7, 0, hue, 1], 2 * i * 4); kind.set([i < lampN ? 8 : 7, 0, i < lampN ? 0 : 2, 1], (2 * i + 1) * 4); }
  for (let i = ringAt; i < topAt; i++) kind.set([3, (i - ringAt + 0.5) / N.ground, 0, 0], i * 4);
  for (let i = topAt; i < leafAt; i++) kind.set([4, (i - topAt + 0.5) / N.top, 0, 0], i * 4);
  for (let i = leafAt; i < lineAt; i++) kind.set([5, 0, 0, 0], i * 4);
  for (let i = lineAt; i < fixed; i++) kind.set([6, 0, 0, 0], i * 4);
  const order: [number, number][] = [];
  [N.far, N.mid, N.lens].forEach((c, k) => { for (let i = 0; i < c; i++) order.push([k, (i + 0.5) / c]); });
  order.sort((a, b) => a[1] - b[1]).forEach(([k, rank], i) => kind.set([k, rank, 0, 0], (fixed + i) * 4));
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  kindA = new THREE.InstancedBufferAttribute(kind, 4); posA = new THREE.InstancedBufferAttribute(pos, 4); kindA.setUsage(THREE.DynamicDrawUsage); posA.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aKind', kindA); geo.setAttribute('aPos', posA);
  const v3 = (): { value: THREE.Vector3 } => ({ value: new THREE.Vector3() }), v4 = (): { value: THREE.Vector4 } => ({ value: new THREE.Vector4() });
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,                           // colours times their alpha: drops cover, lights (alpha 0) add, in one draw
    uniforms: { ...stormU, ...airU, uVel: v3(), uOff: v3(), uCamVel: v3(), uFwd: v3(), uRain: v3(), uTop: v4(), uBlock: v4(), uShow: v4(), uRes: { value: new THREE.Vector2(1280, 720) }, uFog: { value: new THREE.Vector2() }, uRun: { value: new THREE.Vector2() },
      uDrops: { value: 0 }, uShutter: { value: 0.03 }, uPx: { value: 700 }, uSplashBox: { value: 32 }, uGrain: { value: 0 }, uSpeed: { value: 0 }, uLine: { value: 0 }, uFine: { value: 0 } },
  });
  mesh = new THREE.Mesh(geo, mat); mesh.name = 'weather-air'; mesh.frustumCulled = false; mesh.renderOrder = 19;
  const res = new THREE.Vector2();
  mesh.onBeforeRender = (rr, _s, cam) => { const rt = rr.getRenderTarget(); if (rt) res.set(rt.width, rt.height); else rr.getDrawingBufferSize(res); const u = mat.uniforms; u.uRes.value.copy(res); u.uPx.value = (cam as THREE.PerspectiveCamera).projectionMatrix.elements[5] * res.y / 2; };
  scene.add(mesh); placedFor = undefined;
}

let placedFor: THREE.Object3D | null | undefined, lookAgain = 0;
/** The street lamps of the plot, read once per plot. */
function placeLamps(): boolean {
  const near = scene.getObjectByName('near-ring') ?? null; if (near === placedFor) return false; placedFor = near;
  const lamps = lampSpots();
  for (let i = 0; i < lampN; i++) { const l = lamps[i]; posA.setXYZW(2 * i, l?.x ?? 0, l?.y ?? 0, l?.z ?? 0, l ? 5.2 : 0); posA.setXYZW(2 * i + 1, l?.x ?? 0, l ? l.foot + 0.12 : 0, l?.z ?? 0, l ? 5.5 : 0); }
  posA.clearUpdateRanges(); posA.needsUpdate = true; return true;
}
function placeCars(): void {
  const near = carSpots(carN);
  for (let i = 0; i < carN; i++) {
    const s = near[i], h = carAt + 2 * i, k = s?.to ?? 0, show = s?.show ?? 0, L = s?.bus ? 0.4 : 2.0;
    if (s) { posA.setXYZW(h, s.x + s.hx * L, 0.75, s.z + s.hz * L, 2.7); posA.setXYZW(h + 1, s.x - s.hx * L, 0.85, s.z - s.hz * L, 1.5); } else { posA.setW(h, 0); posA.setW(h + 1, 0); }
    kindA.setW(h, show * Math.max(0, k) * 0.9); kindA.setW(h + 1, show * Math.max(0, -k) * 0.8);
  }
  for (const a of [kindA, posA]) { a.clearUpdateRanges(); a.addUpdateRange(carAt * 4, carN * 8); a.needsUpdate = true; }
}

const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const lastCam = new THREE.Vector3(), fwd = new THREE.Vector3(), camVel = new THREE.Vector3(), tint = new THREE.Vector3();
/** The air now: for the sound (js/weather-sound.ts) and the browser checks. */
export const airNow: Readonly<typeof air> = air;
if (typeof window !== 'undefined') (window as unknown as { __air: unknown }).__air = air;
let clockT = 0, selfT = 0, scale = 1;

/** Per frame, after the camera is placed: the air of the weather `ph`. `runT`: the run's own clock (its gusts are the gusts in the picture); null while no run moves (menu, flights, pause, free camera): the air then blows on by itself. `active`: false in the menu, flights and the finale. */
export function updateAir(dt: number, ph: Weather & { mult?: number }, look: WeatherLook, wind: { speed?: number; x: number; z: number }, runT: number | null, instant: boolean, active: boolean, view: AirView | null): void {
  clockT = (clockT + dt) % 3600; selfT = runT ?? selfT + dt;
  const raw = gustAt(selfT), full = Math.max(0, ph.base + ph.gust * raw) * (ph.mult ?? 1), live = runT === null ? null : wind.speed ?? Math.hypot(wind.x, wind.z);
  if (live !== null && full > 0.5) scale += (Math.min(2, live / full) - scale) * (1 - Math.exp(-dt * 2));                        // the plot's and the difficulty's share of the wind, for the free camera
  stepAir(air, dt, active ? ph.kind : 'clear', active ? airWind(ph.base * (ph.mult ?? 1), ph.gust * (ph.mult ?? 1), raw, live, scale) : 0.4, raw, Math.atan2(wind.z, wind.x), instant, reduce?.matches ?? false);
  const L = air.look, night = atm.night, wet = look.wet, ringing = L.rain * Math.min(1, look.rainAmt * 4);
  airU.uAir.value.set(L.veil, L.bank, L.sand, L.shade * Math.max(0, 1 - night * 2.2));
  airU.uAirWind.value.set(air.dx, air.dz, air.travel % 20000, clockT);
  airU.uAirGust.value.set(air.gust, ringing, Math.max(L.veil * L.heavy * wet, L.sand) * (0.12 + 0.88 * air.gust * air.gust) * Math.min(1, air.speed / 16), L.bend * Math.min(1, air.speed / 12));
  airU.uAirShade.value.set(air.shade[0], air.shade[1], 0.021);
  if (!airShows(L, air.speed, night)) { if (mesh) mesh.visible = false; lastCam.copy(camera.position); return; }
  if (!mesh || builtFor !== settings.quality) build();
  const m = mesh as NonNullable<typeof mesh>, u = m.material.uniforms, share = airDrops(L), grain = L.sand / Math.max(0.001, L.sand + L.rain), low = settings.quality === 'low';
  m.visible = true; m.geometry.instanceCount = fixed + (share > 0.004 ? Math.ceil(drops * share) : 0);
  camera.getWorldDirection(fwd); camVel.subVectors(camera.position, lastCam).divideScalar(Math.max(dt, 1e-3)); lastCam.copy(camera.position); if (camVel.length() > 200) camVel.set(0, 0, 0);
  u.uFwd.value.copy(fwd); u.uCamVel.value.copy(camVel); u.uVel.value.set(...air.vel); u.uOff.value.set(...air.off); u.uRun.value.set(...air.run);
  u.uDrops.value = share; u.uGrain.value = grain; u.uSpeed.value = air.speed; u.uFine.value = L.rain;
  u.uShutter.value = (0.034 + 0.016 * L.heavy) * (1 - grain) + 0.02 * grain;
  u.uSplashBox.value = camera.position.y < 9 ? 32 : camera.position.y < 34 ? 64 : 96;
  const day = 1 - night; u.uShow.value.set(look.snow > 0.2 ? 0 : leafShow(L, air.speed), 0.16 + 0.84 * day, haloShow(L, night), (low ? 1.25 : 1) * (0.45 + 0.55 * L.heavy));
  // drops take their light from the sky and the haze: brighter than the city by day, a dull silver by night; sand is the colour of its haze
  tint.set(atm.bot.r, atm.bot.g, atm.bot.b).multiplyScalar(0.55).addScalar(0.1 + 0.42 * day).addScalar(0.14 * night);
  u.uRain.value.set(tint.x * (1 - grain) + atm.bot.r * 1.25 * grain, tint.y * (1 - grain) + atm.bot.g * 1.12 * grain, tint.z * (1 - grain) + atm.bot.b * 0.9 * grain);
  u.uFog.value.set((scene.fog as THREE.Fog).near * 0.8, (scene.fog as THREE.Fog).far * 0.9);
  if (view) { u.uTop.value.set(view.x, view.y, view.z, 1); if (view.block) u.uBlock.value.set(view.block.x, view.block.y, view.block.z, 1); else u.uBlock.value.w = 0; } else { u.uTop.value.w = 0; u.uBlock.value.w = 0; }
  u.uLine.value = streakShow(L, air.speed);
  if (haloShow(L, night) > 0.004) { if (lookAgain-- <= 0 || placedFor === undefined) { lookAgain = 45; if (placeLamps()) return; } placeCars(); }   // (a frame that uploads the lamps uploads them alone)
}
