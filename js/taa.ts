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

varying vec2 vUv;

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

  gl_FragColor = vec4(sharp, 1.0);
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
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TAA_RCAS_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    this.fsQuad = new FullScreenQuad(this.resolveMaterial);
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
