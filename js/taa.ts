/*
 * File:    js/taa.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Temporal anti-aliasing pass for the High quality preset.
 */
// Motion-clamped, depth-reprojected Temporal Anti-Aliasing (TAAPass) for High quality.
// Eliminates subpixel shimmering and edge crawl on thin wires, crane cables, window mullions, and road markings
// using 8-sample Halton(2, 3) subpixel jitter, 5-tap Catmull-Rom history lookup, YCoCg variance clipping, and gentle RCAS sharpening.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { screenSegment, type ClipPoint } from './core/cable-screen.js';
import { hazeU } from './haze.js';

export const TAA_JITTER_SAMPLES = 8;

/** Radical inverse in the given prime base (1-indexed: index >= 1). */
export function halton(index: number, base: number): number {
  let result = 0;
  let f = 1 / base;
  let i = index;
  while (i > 0) {
    result += f * (i % base);
    i = Math.floor(i / base);
    f /= base;
  }
  return result;
}

/** 8-sample Halton(2, 3) subpixel jitter sequence centered in [-0.5, +0.5] pixels. */
export const HALTON_2_3: ReadonlyArray<readonly [number, number]> = Array.from(
  { length: TAA_JITTER_SAMPLES },
  (_, k) => [halton(k + 1, 2) - 0.5, halton(k + 1, 3) - 0.5] as const,
);

/** Camera-cut thresholds: reset temporal history whenever a jump/cut occurs to prevent cross-cut smearing. */
export const TAA_CUT_DIST = 12;
export const TAA_CUT_DOT = 0.85;
export const TAA_CUT_FOV = 3;

/** View distance (m) from which the shimmer memory sets in, and where it is in full force. */
export const TAA_CALM_NEAR = 55;
export const TAA_CALM_FAR = 75;
/** S0030: colour of the crane cables on the finished picture (sRGB, 0..1). */
export const TAA_CABLE_COLOR = [0.06, 0.065, 0.075] as const;

/** S0030: the crane cables are not part of the temporally accumulated picture; the last pass draws them on top (at most this many segments). */
export const TAA_CABLES = 6;

/** S0030: things that move by themselves near the camera (the hook block, the carried block): at most this many. */
export const TAA_MOVERS = 2;

/** A rigid object and the box (its own coordinates) that holds what it draws. */
export interface TaaMover {
  readonly object: THREE.Object3D;
  readonly min: THREE.Vector3;
  readonly max: THREE.Vector3;
}

export interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Returns true if camera motion between frames is a cut/teleport that requires resetting TAA history. */
export function isCameraCut(
  prevPos: Vec3Like,
  currPos: Vec3Like,
  prevFwd: Vec3Like,
  currFwd: Vec3Like,
  prevFov: number,
  currFov: number,
): boolean {
  const dx = currPos.x - prevPos.x;
  const dy = currPos.y - prevPos.y;
  const dz = currPos.z - prevPos.z;
  if (dx * dx + dy * dy + dz * dz > TAA_CUT_DIST * TAA_CUT_DIST) return true;
  const dot = prevFwd.x * currFwd.x + prevFwd.y * currFwd.y + prevFwd.z * currFwd.z;
  if (dot < TAA_CUT_DOT) return true;
  if (Math.abs(currFov - prevFov) > TAA_CUT_FOV) return true;
  return false;
}

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const TAA_RESOLVE_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tCurrent;
uniform sampler2D tHistory;
uniform sampler2D tDepth;
uniform mat4 uCurrToPrev;
// S0030: the depth of a pixel inside the box of a mover is carried back by that object's own motion, not only the camera's (else the history smears the hook and the block)
uniform mat4 uToLocal[${TAA_MOVERS}];      // current clip -> the mover's own coordinates
uniform mat4 uMoverToPrev[${TAA_MOVERS}];  // current clip -> previous clip, for a point that moved with the mover
uniform vec3 uMoverMin[${TAA_MOVERS}];
uniform vec3 uMoverMax[${TAA_MOVERS}];
uniform int uMoverCount;
uniform vec2 uResolution;
uniform vec2 uInvResolution;
uniform float uFirst;
uniform vec2 uNearFar;
uniform vec2 uCalmDist;

varying vec2 vUv;

vec3 rgbToYCoCg(vec3 c) {
  float y  =  0.25 * c.r + 0.5 * c.g + 0.25 * c.b;
  float co =  0.5  * c.r             - 0.5  * c.b;
  float cg = -0.25 * c.r + 0.5 * c.g - 0.25 * c.b;
  return vec3(y, co, cg);
}

vec3 yCoCgToRgb(vec3 ycc) {
  float tmp = ycc.x - ycc.z;
  return clamp(vec3(tmp + ycc.y, ycc.x + ycc.z, tmp - ycc.y), 0.0, 1.0);
}

// 5-tap Catmull-Rom bicubic history lookup (preserves crisp edges without bilinear blur)
vec3 sampleCatmullRom(sampler2D tex, vec2 uv, vec2 texSize, vec2 invTexSize) {
  vec2 pos = uv * texSize;
  vec2 tc1 = floor(pos - 0.5) + 0.5;
  vec2 f = pos - tc1;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  vec2 w0 = f2 - 0.5 * (f3 + f);
  vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
  vec2 w3 = 0.5 * (f3 - f2);
  vec2 w2 = 1.0 - w0 - w1 - w3;

  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(w12, vec2(1e-5));

  vec2 tc0  = (tc1 - 1.0) * invTexSize;
  vec2 tc3  = (tc1 + 2.0) * invTexSize;
  vec2 tc12 = (tc1 + offset12) * invTexSize;

  vec2 uvMin = 0.5 * invTexSize;
  vec2 uvMax = 1.0 - uvMin;

  float wA = w12.x * w0.y;
  float wB = w0.x  * w12.y;
  float wC = w12.x * w12.y;
  float wD = w3.x  * w12.y;
  float wE = w12.x * w3.y;

  vec3 result = vec3(0.0);
  result += texture2D(tex, clamp(vec2(tc12.x, tc0.y),  uvMin, uvMax)).rgb * wA;
  result += texture2D(tex, clamp(vec2(tc0.x,  tc12.y), uvMin, uvMax)).rgb * wB;
  result += texture2D(tex, clamp(vec2(tc12.x, tc12.y), uvMin, uvMax)).rgb * wC;
  result += texture2D(tex, clamp(vec2(tc3.x,  tc12.y), uvMin, uvMax)).rgb * wD;
  result += texture2D(tex, clamp(vec2(tc12.x, tc3.y),  uvMin, uvMax)).rgb * wE;

  float weightSum = wA + wB + wC + wD + wE;
  return max(result / max(weightSum, 1e-5), vec3(0.0));
}

// Clips history q toward the 3x3 neighborhood center into [aabbMin, aabbMax] without corner hue shift
vec3 clipAABB(vec3 aabbMin, vec3 aabbMax, vec3 q) {
  vec3 center = 0.5 * (aabbMax + aabbMin);
  vec3 extent = 0.5 * (aabbMax - aabbMin) + 1e-4;
  vec3 v = q - center;
  vec3 units = abs(v / extent);
  float maxUnit = max(units.x, max(units.y, units.z));
  return maxUnit > 1.0 ? center + v / maxUnit : q;
}

void main() {
  vec4 currSample = texture2D(tCurrent, vUv);
  if (uFirst > 0.5) {
    gl_FragColor = vec4(currSample.rgb, 0.0);
    return;
  }

  // Closest depth in a 3x3 cross prevents background bleed on thin silhouettes (crane struts, wires)
  vec2 uvMin = 0.5 * uInvResolution;
  vec2 uvMax = 1.0 - uvMin;
  float d = texture2D(tDepth, vUv).r;
  d = min(d, texture2D(tDepth, clamp(vUv + vec2( uInvResolution.x, 0.0), uvMin, uvMax)).r);
  d = min(d, texture2D(tDepth, clamp(vUv + vec2(-uInvResolution.x, 0.0), uvMin, uvMax)).r);
  d = min(d, texture2D(tDepth, clamp(vUv + vec2(0.0,  uInvResolution.y), uvMin, uvMax)).r);
  d = min(d, texture2D(tDepth, clamp(vUv + vec2(0.0, -uInvResolution.y), uvMin, uvMax)).r);

  // Unjittered depth reprojection: current clip -> previous UV
  vec4 clip = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 prevClip = uCurrToPrev * clip;
  for (int i = 0; i < ${TAA_MOVERS}; i++) {
    if (i >= uMoverCount) break;
    vec4 l = uToLocal[i] * clip;
    vec3 q = l.xyz / l.w;
    if (all(greaterThanEqual(q, uMoverMin[i])) && all(lessThanEqual(q, uMoverMax[i]))) prevClip = uMoverToPrev[i] * clip;
  }
  vec2 prevUv = (prevClip.xy / max(prevClip.w, 1e-5)) * 0.5 + 0.5;

  bool valid = (prevClip.w > 1e-4)
    && (prevUv.x >= 0.0 && prevUv.x <= 1.0)
    && (prevUv.y >= 0.0 && prevUv.y <= 1.0);
  if (!valid) {
    gl_FragColor = vec4(currSample.rgb, 0.0);
    return;
  }

  // 3x3 YCoCg variance neighborhood of the current frame (tight gamma = 1.05 stops ghosting on moving objects)
  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  vec3 cMin = vec3( 1e5);
  vec3 cMax = vec3(-1e5);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec3 c;
      if (x == 0 && y == 0) {
        c = rgbToYCoCg(currSample.rgb);
      } else {
        vec2 suv = clamp(vUv + vec2(float(x), float(y)) * uInvResolution, uvMin, uvMax);
        c = rgbToYCoCg(texture2D(tCurrent, suv).rgb);
      }
      m1 += c;
      m2 += c * c;
      cMin = min(cMin, c);
      cMax = max(cMax, c);
    }
  }
  vec3 mu = m1 * (1.0 / 9.0);
  vec3 sigma = sqrt(max(m2 * (1.0 / 9.0) - mu * mu, vec3(0.0)));
  const float GAMMA = 1.05;
  vec3 boxMin = max(cMin, mu - GAMMA * sigma);
  vec3 boxMax = min(cMax, mu + GAMMA * sigma);

  // Catmull-Rom history lookup + tight YCoCg AABB clip
  vec3 historyRgb = sampleCatmullRom(tHistory, prevUv, uResolution, uInvResolution);
  vec3 historyYcc = rgbToYCoCg(historyRgb);
  // S0026: shimmer memory. A detail thinner than a pixel (a mullion, a kerb, paint, a wire far away) is hit by some of the 8 jittered frames and missed by the others:
  // every miss clipped it out of the history and every hit put it back, so a still picture shimmered. The history's alpha keeps how much this pixel alternates, with the
  // side of the last frame as its sign; the clip box opens by that much. It grows slowly and only when the frame lands on the other side of the history than the last one
  // (shimmer changes sides all the time, a car that passes mostly stays on one), fades fast, and goes at once when something new comes into the pixel (a clip far
  // beyond the open box), so moving things leave no trail. Near the camera (block, cables, parachutes, site machines) it is off: there a railing that swings alternates too.
  // It is off as well while the picture itself moves (a flight): the eye does not see shimmer there, and an open box would soften the picture.
  float mem = texelFetch(tHistory, ivec2(clamp(prevUv, uvMin, uvMax) * uResolution), 0).a;
  float side = rgbToYCoCg(currSample.rgb).x - historyYcc.x;
  float viewZ = uNearFar.x * uNearFar.y / max(uNearFar.y - d * (uNearFar.y - uNearFar.x), 1e-4);
  float speedPx = length((prevUv - vUv) * uResolution);
  // alpha below -1: something near the camera (a crane cable, the hanging block) is in this pixel or left it less than REST frames ago. The memory rests until the plain
  // clip has cleaned the history, else the background would keep a faint copy of every place the cable has been.
  const float REST = 40.0;
  bool nearNow = viewZ < uCalmDist.x;
  float rest = nearNow ? 1.0 : mem < -1.0 ? max(-1.0 - mem - 1.0 / REST, 0.0) : 0.0;
  float shimmer = rest > 0.0 || mem < -1.0 ? 0.0 : abs(mem) * smoothstep(uCalmDist.x, uCalmDist.y, viewZ) * (1.0 - smoothstep(0.25, 1.0, speedPx));
  vec3 slack = vec3(min(2.5 * shimmer, 0.3));
  vec3 clippedYcc = clipAABB(boxMin - slack, boxMax + slack, historyYcc);
  float clipDist = length(historyYcc - clippedYcc);
  vec3 clampedHistory = yCoCgToRgb(clippedYcc);

  // Base alpha = 0.14 (~7-frame accumulation), 0.04 where the pixel shimmers (the average then spans the whole jitter cycle); ramp up under fast camera motion
  // or disocclusion/dynamic movement
  float alpha = mix(mix(0.14, 0.04, smoothstep(0.004, 0.03, shimmer)), 0.45, smoothstep(0.5, 16.0, speedPx));
  alpha = max(alpha, smoothstep(0.05, 0.28, clipDist) * 0.55);

  float turn = mem > -1.0 && side * mem < 0.0 ? min(abs(side), 0.5) : 0.0;
  shimmer = turn > shimmer ? mix(shimmer, turn, 0.03) : shimmer * 0.94;
  shimmer *= 1.0 - smoothstep(0.1, 0.3, clipDist);
  float sgn = abs(side) > 0.01 ? sign(side) : (mem < 0.0 ? -1.0 : 1.0);
  gl_FragColor = vec4(mix(clampedHistory, currSample.rgb, alpha), rest > 0.0 ? -1.0 - rest : sgn * max(shimmer, 0.0005));
}`;

// Gentle RCAS-style contrast-adaptive unsharp pass applied only on output (never fed back into history)
const TAA_RCAS_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tDiffuse;
uniform vec2 uInvResolution;
// S0030: the crane cables. One pixel wide and moving, they cannot be accumulated over frames: the history has no motion of theirs (depth and camera only) and the
// clamp lets the background through, so a moving cable went pale and left a second one. They are drawn here, after the history, from their place in this frame.
uniform sampler2D tDepth;
uniform vec4 uCable[${TAA_CABLES}];       // x0, y0, x1, y1 in pixels
uniform vec2 uCableW[${TAA_CABLES}];      // 1 / distance of the two ends
uniform int uCableCount;
uniform vec4 uCableBox;                   // pixels round all of them: elsewhere nothing to do
uniform vec2 uNearFar;
uniform vec2 uFog;
uniform float uHzLook;                    // the haze of the air as every material has it (js/haze.ts), here as far as it matters within a crane's distances
uniform vec3 uHzAir;
uniform vec3 uCableColor;

varying vec2 vUv;

// how much of this pixel the cables cover: one pixel of ink across the line (as the accumulated and sharpened 1 px line had), the same standing or moving
float cableCover() {
  vec2 p = gl_FragCoord.xy;
  if (uCableCount == 0 || p.x < uCableBox.x || p.y < uCableBox.y || p.x > uCableBox.z || p.y > uCableBox.w) return 0.0;
  float d = texture2D(tDepth, vUv).r;
  float sceneZ = uNearFar.x * uNearFar.y / max(uNearFar.y - d * (uNearFar.y - uNearFar.x), 1e-4);
  float cover = 0.0;
  for (int i = 0; i < ${TAA_CABLES}; i++) {
    if (i >= uCableCount) break;
    vec2 a = uCable[i].xy, ab = uCable[i].zw - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    float c = clamp(1.5 * (1.0 - length(p - a - ab * t)) - 0.25, 0.0, 1.0);
    if (c <= 0.0) continue;
    float z = 1.0 / mix(uCableW[i].x, uCableW[i].y, t);
    if (z > sceneZ + 0.15) continue;      // behind something (the slings end on the roof of the block they carry)
    float haze = min(smoothstep(uFog.x, uFog.y, z), mix(1.0, 0.3, smoothstep(350.0, 560.0, uFog.y)));
    haze = mix(haze, uHzAir.z * (1.0 - exp(-pow(z / uHzAir.x, uHzAir.y))), uHzLook);
    cover = max(cover, c * (1.0 - haze));
  }
  return cover;
}

void main() {
  vec2 uvMin = 0.5 * uInvResolution;
  vec2 uvMax = 1.0 - uvMin;

  vec4 c4 = texture2D(tDiffuse, vUv);
  vec3 c = c4.rgb;
  vec3 n = texture2D(tDiffuse, clamp(vUv + vec2(0.0,  uInvResolution.y), uvMin, uvMax)).rgb;
  vec3 s = texture2D(tDiffuse, clamp(vUv + vec2(0.0, -uInvResolution.y), uvMin, uvMax)).rgb;
  vec3 e = texture2D(tDiffuse, clamp(vUv + vec2( uInvResolution.x, 0.0), uvMin, uvMax)).rgb;
  vec3 w = texture2D(tDiffuse, clamp(vUv + vec2(-uInvResolution.x, 0.0), uvMin, uvMax)).rgb;

  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));

  // Contrast-adaptive amplification: attenuates near 0/1 and strong silhouettes to prevent ringing halos
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
  vec3 weight = -0.12 * amp;
  vec3 sharp = (c + weight * (n + s + e + w)) / (1.0 + 4.0 * weight);
  sharp = clamp(sharp, max(vec3(0.0), mn - 0.04), min(vec3(1.0), mx + 0.04));

  gl_FragColor = vec4(mix(sharp, uCableColor, cableCover()), 1.0);
}`;

export class TAAPass extends Pass {
  private width: number;
  private height: number;
  private historyRead: THREE.WebGLRenderTarget;
  private historyWrite: THREE.WebGLRenderTarget;
  private resolveMaterial: THREE.ShaderMaterial;
  private sharpenMaterial: THREE.ShaderMaterial;
  private fsQuad: FullScreenQuad;

  private frameIndex = 0;
  private first = true;
  private hasPrev = false;

  private readonly currVP = new THREE.Matrix4();
  private readonly invCurrVP = new THREE.Matrix4();
  private readonly prevVP = new THREE.Matrix4();
  private readonly currToPrev = new THREE.Matrix4();
  private readonly prevCamPos = new THREE.Vector3();
  private readonly currCamPos = new THREE.Vector3();
  private readonly prevCamFwd = new THREE.Vector3();
  private readonly currCamFwd = new THREE.Vector3();
  private prevFov = 50;
  private movers: readonly TaaMover[] = [];
  private readonly moverWas = new WeakMap<THREE.Object3D, { frame: number; world: THREE.Matrix4 }>();
  private readonly inv = new THREE.Matrix4();
  private frame = 0;
  private cables: THREE.LineSegments | null = null;
  private fog: THREE.Fog | null = null;
  private readonly clip = new THREE.Vector4();

  constructor(width: number, height: number) {
    super();
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.historyRead = new THREE.WebGLRenderTarget(this.width, this.height, rtOpts);
    this.historyRead.texture.name = 'TAAPass.historyRead';
    this.historyWrite = new THREE.WebGLRenderTarget(this.width, this.height, rtOpts);
    this.historyWrite.texture.name = 'TAAPass.historyWrite';

    this.resolveMaterial = new THREE.ShaderMaterial({
      name: 'TAAResolveShader',
      uniforms: {
        tCurrent: { value: null },
        tHistory: { value: null },
        tDepth: { value: null },
        uCurrToPrev: { value: new THREE.Matrix4() },
        uToLocal: { value: Array.from({ length: TAA_MOVERS }, () => new THREE.Matrix4()) },
        uMoverToPrev: { value: Array.from({ length: TAA_MOVERS }, () => new THREE.Matrix4()) },
        uMoverMin: { value: Array.from({ length: TAA_MOVERS }, () => new THREE.Vector3()) },
        uMoverMax: { value: Array.from({ length: TAA_MOVERS }, () => new THREE.Vector3()) },
        uMoverCount: { value: 0 },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uInvResolution: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        uFirst: { value: 1 },
        uNearFar: { value: new THREE.Vector2(0.5, 6000) },
        uCalmDist: { value: new THREE.Vector2(TAA_CALM_NEAR, TAA_CALM_FAR) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TAA_RESOLVE_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    this.sharpenMaterial = new THREE.ShaderMaterial({
      name: 'TAARCASShader',
      uniforms: {
        tDiffuse: { value: null },
        uInvResolution: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        tDepth: { value: null },
        uCable: { value: Array.from({ length: TAA_CABLES }, () => new THREE.Vector4()) },
        uCableW: { value: Array.from({ length: TAA_CABLES }, () => new THREE.Vector2()) },
        uCableCount: { value: 0 },
        uCableBox: { value: new THREE.Vector4() },
        uNearFar: { value: new THREE.Vector2(0.5, 6000) },
        uFog: { value: new THREE.Vector2(1e5, 2e5) },
        uHzLook: hazeU.uHzLook,
        uHzAir: hazeU.uHzAir,
        uCableColor: { value: new THREE.Vector3(...TAA_CABLE_COLOR) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TAA_RCAS_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    this.fsQuad = new FullScreenQuad(this.resolveMaterial);
  }

  /** The objects with a motion of their own for the next frame. */
  setMovers(movers: readonly TaaMover[]): void {
    this.movers = movers;
  }

  /** Call inside beginFrame, after the current matrices and before prevVP is overwritten. */
  private placeMovers(): void {
    const u = this.resolveMaterial.uniforms;
    let n = 0;
    this.frame++;
    for (const m of this.movers) {
      if (n >= TAA_MOVERS) break;
      m.object.updateWorldMatrix(true, false);
      let was = this.moverWas.get(m.object);
      if (!was) this.moverWas.set(m.object, (was = { frame: -1, world: new THREE.Matrix4() }));
      // seen in the frame before: its place then; new in the picture: the camera's motion alone is as good
      if (was.frame === this.frame - 1 && !this.first) {
        u.uToLocal.value[n].multiplyMatrices(this.inv.copy(m.object.matrixWorld).invert(), this.invCurrVP);
        u.uMoverToPrev.value[n].multiplyMatrices(this.prevVP, was.world).multiply(u.uToLocal.value[n]);
        u.uMoverMin.value[n].copy(m.min);
        u.uMoverMax.value[n].copy(m.max);
        n++;
      }
      was.frame = this.frame;
      was.world.copy(m.object.matrixWorld);
    }
    u.uMoverCount.value = n;
  }

  /** The cables to draw over the accumulated picture in the next frame (the caller keeps them out of the scene picture), or null. */
  setCables(lines: THREE.LineSegments | null, fog: THREE.Fog | null): void {
    this.cables = lines;
    this.fog = fog;
  }

  private placeCables(): void {
    const u = this.sharpenMaterial.uniforms;
    let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (this.cables) {
      const at = this.cables.geometry.attributes.position as THREE.BufferAttribute;
      const point = (i: number): ClipPoint => this.clip.set(at.getX(i), at.getY(i), at.getZ(i), 1).applyMatrix4(this.currVP).toArray() as unknown as ClipPoint;
      for (let i = 0; i + 1 < at.count && n < TAA_CABLES; i += 2) {
        const s = screenSegment(point(i), point(i + 1), this.width, this.height, this.resolveMaterial.uniforms.uNearFar.value.x);
        if (!s) continue;
        u.uCable.value[n].set(s.x0, s.y0, s.x1, s.y1);
        u.uCableW.value[n].set(s.invW0, s.invW1);
        x0 = Math.min(x0, s.x0, s.x1); y0 = Math.min(y0, s.y0, s.y1); x1 = Math.max(x1, s.x0, s.x1); y1 = Math.max(y1, s.y0, s.y1);
        n++;
      }
    }
    u.uCableCount.value = n;
    u.uCableBox.value.set(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
    u.tDepth.value = this.resolveMaterial.uniforms.tDepth.value;
    u.uNearFar.value.copy(this.resolveMaterial.uniforms.uNearFar.value);
    if (this.fog) u.uFog.value.set(this.fog.near, this.fog.far); else u.uFog.value.set(1e5, 2e5);
  }

  /** Resets temporal history on the next frame (e.g. after resize or preset switch). */
  reset(): void {
    this.first = true;
    this.hasPrev = false;
  }

  /**
   * Call once right before applying jitter and running EffectComposer.render().
   * Captures the unjittered view-projection matrix, detects camera cuts, binds the frame's
   * scene depth texture, and returns the current frame's Halton(2, 3) subpixel offset in [-0.5, +0.5].
   */
  beginFrame(camera: THREE.PerspectiveCamera, depthTexture: THREE.DepthTexture | null): readonly [number, number] {
    camera.getWorldPosition(this.currCamPos);
    camera.getWorldDirection(this.currCamFwd);
    const fov = camera.fov;

    this.currVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.invCurrVP.copy(this.currVP).invert();

    const cut = !this.hasPrev || isCameraCut(
      this.prevCamPos,
      this.currCamPos,
      this.prevCamFwd,
      this.currCamFwd,
      this.prevFov,
      fov,
    );
    if (cut || !depthTexture) {
      this.first = true;
      this.currToPrev.identity();
    } else {
      this.currToPrev.multiplyMatrices(this.prevVP, this.invCurrVP);
    }

    this.resolveMaterial.uniforms.uCurrToPrev.value.copy(this.currToPrev);
    this.resolveMaterial.uniforms.tDepth.value = depthTexture;
    this.resolveMaterial.uniforms.uFirst.value = this.first ? 1 : 0;
    this.resolveMaterial.uniforms.uNearFar.value.set(camera.near, camera.far);
    this.placeMovers();

    // Store current unjittered state for next frame's reprojection
    this.prevVP.copy(this.currVP);
    this.prevCamPos.copy(this.currCamPos);
    this.prevCamFwd.copy(this.currCamFwd);
    this.prevFov = fov;
    this.hasPrev = true;

    const jitter = HALTON_2_3[this.frameIndex % TAA_JITTER_SAMPLES];
    this.frameIndex = (this.frameIndex + 1) % TAA_JITTER_SAMPLES;
    return jitter;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.historyRead.setSize(w, h);
    this.historyWrite.setSize(w, h);
    this.resolveMaterial.uniforms.uResolution.value.set(w, h);
    this.resolveMaterial.uniforms.uInvResolution.value.set(1 / w, 1 / h);
    this.sharpenMaterial.uniforms.uInvResolution.value.set(1 / w, 1 / h);
    this.first = true;
    this.hasPrev = false;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    // Pass 1: Temporal resolve into private historyWrite (depthBuffer: false -> zero feedback loop with scene depth)
    this.resolveMaterial.uniforms.tCurrent.value = readBuffer.texture;
    this.resolveMaterial.uniforms.tHistory.value = this.historyRead.texture;
    this.fsQuad.material = this.resolveMaterial;
    renderer.setRenderTarget(this.historyWrite);
    this.fsQuad.render(renderer);

    // Pass 2: Gentle RCAS sharpen from clean resolved historyWrite into composer writeBuffer / screen
    this.sharpenMaterial.uniforms.tDiffuse.value = this.historyWrite.texture;
    this.placeCables();
    this.fsQuad.material = this.sharpenMaterial;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);

    // Ping-pong history buffers
    const tmp = this.historyRead;
    this.historyRead = this.historyWrite;
    this.historyWrite = tmp;
    this.first = false;

    renderer.autoClear = oldAutoClear;
  }

  override dispose(): void {
    this.historyRead.dispose();
    this.historyWrite.dispose();
    this.resolveMaterial.dispose();
    this.sharpenMaterial.dispose();
    this.fsQuad.dispose();
  }
}
