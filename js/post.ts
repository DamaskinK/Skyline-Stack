/*
 * File:    js/post.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Post-processing chain per quality preset: GTAO, bloom, tone mapping, colour grade, anti-aliasing.
 */
// Post-processing: ambient occlusion (High), bloom (Medium and High), tone mapping and a per-level colour grade.
// Anti-aliasing closes the chain: SMAA on Medium and High (thin paint, kerbs and far facades stop crawling), FXAA on Low (one cheap pass);
// High with TAA ends on TAA alone (S0015 05: side by side at 1920x1080, still and moving, TAA + SMAA showed the same edges for three more full-res passes).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { TAAPass } from './taa.js';
import { craneCables, craneMovers } from './entities.js';
import { patchGtaoShader } from './core/gtao-shader.js';
import { hazeU } from './haze.js';
import { fadeStep } from './core/fade.js';
import { stormU } from './storm-shader.js';
import { airNow } from './weather-air.js';
import { renderer, scene, camera, atm, renderCsm } from './world.js';
import { settings, gfx } from './settings.js';
import type { AaId } from './core/gfx.js';
import type { Grade, QualityId } from './types.js';

// Thin lattice crane parts (half-res AO produces dark stipple blotches on diagonal struts against bright sky/snow)
const THIN_AO_HIDE = new Set(['crane_mast', 'crane_top', 'crane_beacons', 'crane_xmas']);
const GTAO_MAX_PX = 1440 * 810;   // largest AO buffer (S0015 05)

// Grade in display space, after tone mapping: lift / gain tint, contrast, saturation, vignette.
export type FullGrade = { lift: number[]; gain: number[]; contrast: number; saturation: number; vignette: number };
export const DEFAULT_GRADE: FullGrade = { lift: [0, 0, 0], gain: [1, 1, 1], contrast: 1.06, saturation: 1.08, vignette: 0.22 };
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) },
    contrast: { value: 1 }, saturation: { value: 1 }, vignette: { value: 0 }, heat: { value: new THREE.Vector3() },   // heat: how much the air shimmers, where the horizon is on the screen, clock (S0036)
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec3 lift; uniform vec3 gain; uniform float contrast; uniform float saturation; uniform float vignette; uniform vec3 heat;
    varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      if (heat.x > 0.003) { float b = (vUv.y - heat.y) * 6.0; uv += vec2(sin(vUv.y * 210.0 - heat.z * 6.0 + sin(vUv.x * 17.0 + heat.z)) * 0.0005, sin(vUv.y * 90.0 - heat.z * 4.0 + vUv.x * 11.0) * 0.0005) * heat.x * exp(-b * b); }   // hot air over the far streets
      vec4 c = texture2D(tDiffuse, uv);
      vec3 col = c.rgb * gain + lift * (1.0 - c.rgb);
      col = (col - 0.5) * contrast + 0.5;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation);
      vec2 d = vUv - 0.5; col *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

let aa: ShaderPass | SMAAPass | null = null, taa: TAAPass | null = null, composer: EffectComposer | null = null, gtao: GTAOPass | null = null, bloom: UnrealBloomPass | null = null, grade: ShaderPass | null = null, mode = '', lastPr = 0;
const size = new THREE.Vector2();
const aoFog = { uAoFog: { value: new THREE.Vector3() } };   // fog near, far, storm 0..1
const savedProjInv = new THREE.Matrix4();

function makeDepthTex(w: number, h: number): THREE.DepthTexture {
  const dt = new THREE.DepthTexture(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)), THREE.UnsignedIntType);
  dt.format = THREE.DepthFormat;
  dt.minFilter = THREE.NearestFilter;
  dt.magFilter = THREE.NearestFilter;
  return dt;
}

// The anti-aliasing mode closes the chain: FXAA and SMAA are a last full-screen pass; on High + msaa4 motion-clamped depth-reprojected TAA
// is the last pass (with independent depth textures on both non-MSAA composer ping-pong targets, since WebGL2 forbids DepthTexture on MSAA targets).
function addAa(mode: AaId): void {
  if (!composer) return;
  if (mode === 'fxaa') { const fxaa = new ShaderPass(FXAAShader); aa = fxaa; composer.addPass(fxaa); fxaaSize(); }
  else if (mode === 'smaa' || mode === 'msaa4') { aa = new SMAAPass(size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio()); composer.addPass(aa); }
}
function build(q: QualityId, aaMode: AaId): void {
  if (composer) {
    composer.passes.forEach((p) => p.dispose?.());
    gtao?.gtaoMaterial?.dispose();
    gtao?.blendMaterial?.dispose();
    composer.renderTarget1?.depthTexture?.dispose();
    composer.renderTarget2?.depthTexture?.dispose();
    composer.dispose();
  }
  composer = null; gtao = null; bloom = null; grade = null; taa = null; aa = null;
  renderer.getSize(size);
  const useTaa = q === 'high' && aaMode === 'msaa4';
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: !useTaa && aaMode === 'msaa4' ? 4 : 0 });
  composer = new EffectComposer(renderer, target);
  const pr = renderer.getPixelRatio();
  lastPr = pr;
  composer.setPixelRatio(pr);
  if (q === 'high') {
    // Independent DepthTexture per ping-pong RT (cloning shares .source and breaks resize; odd pass swaps alternate which RT RenderPass writes into).
    // Shared by both depth-only GTAO (zero extra scene/shadow passes) and TAA depth reprojection.
    composer.renderTarget1.depthTexture = makeDepthTex(composer.renderTarget1.width, composer.renderTarget1.height);
    composer.renderTarget2.depthTexture = makeDepthTex(composer.renderTarget2.width, composer.renderTarget2.height);
  }
  composer.addPass(new RenderPass(scene, camera));
  if (q === 'low') {                       // no AO, bloom or grade on a phone: tone mapping, then the anti-aliasing
    composer.addPass(new OutputPass());
    addAa(aaMode);
    return;
  }
  if (q === 'high') {
    gtao = new GTAOPass(scene, camera, size.x, size.y);
    // Reuse RenderPass's full-res hardware depth texture (reconstructing view-space normals in GTAO/PD shaders) -> zero extra scene or shadow-map render passes
    gtao.setGBuffer(composer.renderTarget1.depthTexture ?? undefined, undefined);
    // S0019 01: positions on depth texel centres, so flat surfaces do not shade themselves, and a fade with view distance (js/core/gtao-shader.ts)
    gtao.gtaoMaterial.fragmentShader = patchGtaoShader(gtao.gtaoMaterial.fragmentShader);
    // S0022, S0028 02: the AO fades with the fog the materials got, so it needs the fog of the frame and the finale haze
    Object.assign(gtao.gtaoMaterial.uniforms, aoFog, { uHzLook: hazeU.uHzLook, uHzReach: hazeU.uHzReach, uHzAir: hazeU.uHzAir });
    gtao.gtaoMaterial.needsUpdate = true;
    gtao.pdMaterial.needsUpdate = true;
    (gtao as GTAOPass & { normalRenderTarget?: THREE.WebGLRenderTarget }).normalRenderTarget?.setSize(1, 1);
    gtao.updateGtaoMaterial({ radius: 1.15, distanceExponent: 1.8, thickness: 1.5, scale: 1.2, samples: 12, distanceFallOff: 1.0 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2.0, normalPhi: 3.0, radius: 4, radiusExponent: 1.5, rings: 2, samples: 12 });
    gtao.blendIntensity = 0.85;
    // AO is soft by nature: compute it at half resolution (a quarter of the pixels), and on screens past 1080p at no more than
    // GTAO_MAX_PX (a 1080p window at High's 1.5x scale), so a 1440p or Retina canvas does not pay for AO detail the denoiser blurs away
    const gtaoRef = gtao;
    gtao.setSize = (w, h) => {
      const k = Math.min(1, Math.sqrt(GTAO_MAX_PX / Math.max(1, (w >> 1) * (h >> 1))));
      const hw = Math.max(1, Math.round((w >> 1) * k)), hh = Math.max(1, Math.round((h >> 1) * k));
      gtaoRef.width = hw; gtaoRef.height = hh;
      gtaoRef.gtaoRenderTarget.setSize(hw, hh);
      gtaoRef.pdRenderTarget.setSize(hw, hh);
      gtaoRef.gtaoMaterial.uniforms.resolution.value.set(hw, hh);
      gtaoRef.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      gtaoRef.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
      gtaoRef.pdMaterial.uniforms.resolution.value.set(hw, hh);
      gtaoRef.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
    };
    gtao.setSize(size.x * pr, size.y * pr);
    // Sync tDepth to whichever ping-pong target RenderPass wrote into on this frame
    const baseGtaoRender = gtao.render.bind(gtao);
    gtao.render = (ren, writeBuf, readBuf, dt, mask) => {
      if (readBuf.depthTexture) {
        gtaoRef.gtaoMaterial.uniforms.tDepth.value = readBuf.depthTexture;
        gtaoRef.pdMaterial.uniforms.tDepth.value = readBuf.depthTexture;
        gtaoRef.depthRenderMaterial.uniforms.tDepth.value = readBuf.depthTexture;
      }
      baseGtaoRender(ren, writeBuf, readBuf, dt, mask);
    };
    // Safety net: if renderOverride ever runs, never re-render shadow maps a second time
    const baseRenderOverride = gtao.renderOverride.bind(gtao);
    gtao.renderOverride = (ren, mat, rt, clearCol, clearAlpha) => {
      const prevShadow = ren.shadowMap.enabled;
      ren.shadowMap.enabled = false;
      try { baseRenderOverride(ren, mat, rt, clearCol, clearAlpha); }
      finally { ren.shadowMap.enabled = prevShadow; }
    };
    // Keep thin/transparent hide logic if GBuffer rendering is ever re-enabled
    const hide = (o: THREE.Object3D & { isSprite?: boolean; material?: THREE.Material | THREE.Material[] }) =>
      o.isSprite || THIN_AO_HIDE.has(o.name) || !!o.userData?.noAo || (o.material && !Array.isArray(o.material) && o.material.transparent && o.material.depthWrite === false);
    const baseOverride = gtao.overrideVisibility.bind(gtao);
    gtao.overrideVisibility = function () {
      baseOverride();
      this.scene.traverse((o) => { if (hide(o)) o.visible = false; });
    };
    composer.addPass(gtao);
  }
  bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, Math.floor(size.x * pr)), Math.max(1, Math.floor(size.y * pr))), 0.42, 0.45, 0.88);
  composer.addPass(bloom);
  const outputPass = new OutputPass();
  outputPass.material.depthTest = false;
  outputPass.material.depthWrite = false;
  composer.addPass(outputPass);
  grade = new ShaderPass(GradeShader);
  grade.material.depthTest = false;
  grade.material.depthWrite = false;
  composer.addPass(grade);
  if (useTaa) {
    // S0026: the TAA follows the moving camera with the depth of the scene, which hangs on the buffer these two passes draw into. three clears a target (depth too)
    // before it renders into it, so the TAA read an empty depth, took every pixel for infinitely far, and its history missed the picture whenever the camera travelled.
    // Both passes cover the whole target: nothing needs clearing.
    for (const p of [outputPass, grade]) {
      const draw = p.render.bind(p) as (...a: unknown[]) => void;
      p.render = ((ren: THREE.WebGLRenderer, ...a: unknown[]) => { const auto = ren.autoClear; ren.autoClear = false; try { draw(ren, ...a); } finally { ren.autoClear = auto; } }) as typeof p.render;
    }
    taa = new TAAPass(size.x * pr, size.y * pr);
    composer.addPass(taa);
  } else addAa(aaMode);
  applyGrade();
}

let currentGrade: FullGrade = DEFAULT_GRADE, targetGrade: FullGrade = DEFAULT_GRADE, gradeInstant = true, gradeT = 0;
/** The level's grade; the picture moves to it over GRADE_FADE seconds (S0010 03), the first one and a rebuild show it at once. */
const GRADE_FADE = 2;
export function setGrade(g: Grade): void { targetGrade = { ...DEFAULT_GRADE, ...g }; if (!grade || gradeInstant) { currentGrade = targetGrade; gradeInstant = false; applyGrade(); } }
function stepGrade(dt: number): void {
  const a = currentGrade, b = targetGrade; if (a === b) return;
  const f = (x: number, y: number) => fadeStep(x, y, GRADE_FADE, dt, 1);
  const v = (x: number[], y: number[]) => x.map((q, i) => f(q, y[i]));
  const next = { lift: v(a.lift, b.lift), gain: v(a.gain, b.gain), contrast: f(a.contrast, b.contrast), saturation: f(a.saturation, b.saturation), vignette: f(a.vignette, b.vignette) };
  const same = next.contrast === b.contrast && next.saturation === b.saturation && next.vignette === b.vignette && next.lift.every((q, i) => q === b.lift[i]) && next.gain.every((q, i) => q === b.gain[i]);
  currentGrade = same ? b : next; applyGrade();
}
function applyGrade(): void {
  if (!grade) return;
  const u = grade.uniforms;
  u.lift.value.set(...currentGrade.lift); u.gain.value.set(...currentGrade.gain);
  u.contrast.value = currentGrade.contrast; u.saturation.value = currentGrade.saturation; u.vignette.value = currentGrade.vignette;
}

// Rebuilds the chain when the preset or the anti-aliasing mode changed; a change of render scale only resizes it.
export function applyPostQuality() { const a = gfx().aa, key = `${settings.quality}/${a}`; if (mode !== key) { mode = key; build(settings.quality, a); } else resizePost(); }
function fxaaSize(): void { if (aa && 'uniforms' in aa) { const pr = renderer.getPixelRatio(); aa.uniforms.resolution.value.set(1 / (size.x * pr), 1 / (size.y * pr)); } }
export function resizePost() {
  if (!composer) return;
  renderer.getSize(size);
  const pr = renderer.getPixelRatio();
  if (pr !== lastPr) { lastPr = pr; composer.setPixelRatio(pr); }
  composer.setSize(size.x, size.y);
  if (aa instanceof SMAAPass) aa.setSize(Math.max(1, Math.floor(size.x * pr)), Math.max(1, Math.floor(size.y * pr)));
  fxaaSize();
}
// renderer.info counts the whole frame (all passes), not only the last full-screen pass
renderer.info.autoReset = false;
// Each frame: the level's grade, warmed by the sunset glow, and bloom that takes the lit windows up as night comes.
let gradeSrc: Grade | null = null;
const heatV = new THREE.Vector3(), calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
function tuneFrame() {
  const now = performance.now(); gradeT = gradeT ? Math.min(0.1, (now - gradeT) / 1000) : 0; const gdt = gradeT; gradeT = now; stepGrade(gdt);
  if (atm.grade !== gradeSrc) { gradeSrc = atm.grade; setGrade(gradeSrc || DEFAULT_GRADE); }
  const fog = scene.fog as THREE.Fog, st = stormU.uBz.value.x; aoFog.uAoFog.value.set(fog.near, fog.far, st);
  if (!grade) return;
  const g = currentGrade, d = atm.dusk, u = grade.uniforms;
  u.gain.value.set(g.gain[0] * (1 + 0.06 * d), g.gain[1], g.gain[2] * (1 - 0.05 * d));
  u.saturation.value = g.saturation * (1 + 0.08 * d);
  const heat = airNow.look.heat;
  if (heat > 0.003) { heatV.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize().multiplyScalar(500).add(camera.position).project(camera); u.heat.value.set(calm?.matches ? 0 : heat, heatV.y * 0.5 + 0.5, (now / 1000) % 1000); u.gain.value.x *= 1 + 0.05 * heat; u.gain.value.z *= 1 - 0.07 * heat; } else u.heat.value.x = 0;
  if (st > 0) { u.gain.value.x *= 1 - 0.1 * st; u.gain.value.y *= 1 - 0.025 * st; u.gain.value.z *= 1 + 0.07 * st; u.saturation.value *= 1 - 0.2 * st; }   // S0022: cold, flat storm light
  (bloom as UnrealBloomPass).strength = 0.42 + (0.28 + 0.12 * st) * atm.night; (bloom as UnrealBloomPass).threshold = 0.88 - 0.12 * atm.night;
}
export function renderFrame() {
  renderer.info.reset();
  renderCsm();
  tuneFrame();
  if (!composer) { renderer.render(scene, camera); return; }
  if (!taa || !taa.enabled) { composer.render(); return; }
  camera.updateMatrixWorld();
  const rtW = Math.max(1, Math.floor(composer.readBuffer.width));
  const rtH = Math.max(1, Math.floor(composer.readBuffer.height));
  const depth = composer.readBuffer.depthTexture;
  taa.setMovers(craneMovers());
  const [jx, jy] = taa.beginFrame(camera, depth);
  // S0030: the crane cables stay out of the accumulated picture; the last pass draws them (js/taa.ts)
  const overlay = !!depth && craneCables.visible;
  taa.setCables(overlay ? craneCables : null, scene.fog as THREE.Fog | null);
  if (overlay) craneCables.visible = false;
  const pe = camera.projectionMatrix.elements;
  const origP8 = pe[8], origP9 = pe[9];
  savedProjInv.copy(camera.projectionMatrixInverse);
  pe[8] = origP8 + (2 * jx) / rtW;
  pe[9] = origP9 + (2 * jy) / rtH;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  try {
    composer.render();
  } finally {
    pe[8] = origP8;
    pe[9] = origP9;
    camera.projectionMatrixInverse.copy(savedProjInv);
    if (overlay) craneCables.visible = true;
  }
}
export const post = { get gtao() { return gtao; }, get taa() { return taa; }, get composer() { return composer; }, get passes() { return composer ? composer.passes.map((p) => p.constructor.name) : []; } };
