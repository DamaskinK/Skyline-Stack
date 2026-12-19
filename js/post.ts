// Post-processing: ambient occlusion (High), bloom (Medium and High), tone mapping and a per-level colour grade.
// Anti-aliasing closes the chain: SMAA on Medium and High (thin paint, kerbs and far facades stop crawling), FXAA on Low (one cheap pass).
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
import { fadeStep } from './core/fade.js';
import { renderer, scene, camera, atm, maxPixelRatio, renderCsm } from './world.js';
import { settings, gfx } from './settings.js';
import type { AaId } from './core/gfx.js';
import type { Grade, QualityId } from './types.js';

// Thin lattice crane parts (half-res AO produces dark stipple blotches on diagonal struts against bright sky/snow)
const THIN_AO_HIDE = new Set(['crane_mast', 'crane_top', 'crane_beacons', 'crane_xmas']);

// Grade in display space, after tone mapping: lift / gain tint, contrast, saturation, vignette.
export type FullGrade = { lift: number[]; gain: number[]; contrast: number; saturation: number; vignette: number };
export const DEFAULT_GRADE: FullGrade = { lift: [0, 0, 0], gain: [1, 1, 1], contrast: 1.06, saturation: 1.08, vignette: 0.22 };
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) },
    contrast: { value: 1 }, saturation: { value: 1 }, vignette: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec3 lift; uniform vec3 gain; uniform float contrast; uniform float saturation; uniform float vignette;
    varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * gain + lift * (1.0 - c.rgb);
      col = (col - 0.5) * contrast + 0.5;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation);
      vec2 d = vUv - 0.5; col *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

let aa: ShaderPass | SMAAPass | null = null, taa: TAAPass | null = null, composer: EffectComposer | null = null, gtao: GTAOPass | null = null, bloom: UnrealBloomPass | null = null, grade: ShaderPass | null = null, mode = '';
const size = new THREE.Vector2();
const savedProjInv = new THREE.Matrix4();

function makeDepthTex(w: number, h: number): THREE.DepthTexture {
  const dt = new THREE.DepthTexture(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)), THREE.UnsignedIntType);
  dt.format = THREE.DepthFormat;
  dt.minFilter = THREE.NearestFilter;
  dt.magFilter = THREE.NearestFilter;
  return dt;
}

// The anti-aliasing mode closes the chain: FXAA and SMAA are a last full-screen pass; on High + msaa4 we run motion-clamped depth-reprojected
// TAA followed by SMAA (with independent depth textures on both non-MSAA composer ping-pong targets, since WebGL2 forbids DepthTexture on MSAA targets).
function addAa(mode: AaId): void {
  if (!composer) return;
  if (mode === 'fxaa') { const fxaa = new ShaderPass(FXAAShader); aa = fxaa; composer.addPass(fxaa); fxaaSize(); }
  else if (mode === 'smaa' || mode === 'msaa4') { aa = new SMAAPass(size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio()); composer.addPass(aa); }
}
function build(q: QualityId, aaMode: AaId): void {
  composer?.passes.forEach((p) => p.dispose?.()); composer?.dispose(); gtao?.dispose?.();
  composer?.renderTarget1?.dispose?.();
  composer = null; gtao = null; bloom = null; grade = null; taa = null; aa = null;
  renderer.getSize(size);
  const useTaa = q === 'high' && aaMode === 'msaa4';
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: !useTaa && aaMode === 'msaa4' ? 4 : 0 });
  composer = new EffectComposer(renderer, target);
  const pr = renderer.getPixelRatio();
  composer.setPixelRatio(pr); composer.setSize(size.x, size.y);
  if (useTaa) {
    // Independent DepthTexture per ping-pong RT (cloning shares .source and breaks resize; odd pass swaps alternate which RT RenderPass writes into)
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
    gtao.updateGtaoMaterial({ radius: 1.15, distanceExponent: 1.8, thickness: 1.5, scale: 1.2, samples: 16, distanceFallOff: 1.0 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2.0, normalPhi: 3.0, radius: 4, radiusExponent: 1.5, rings: 2, samples: 16 });
    gtao.blendIntensity = 0.85;
    // AO is soft by nature: compute it at half resolution (a quarter of the pixels)
    const gtaoSetSize = gtao.setSize.bind(gtao);
    gtao.setSize = (w, h) => gtaoSetSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    gtao.setSize(size.x * pr, size.y * pr);
    // GTAO's normal/depth pass draws sprites and depthWrite:false meshes as solid squares, and puts stipple blotches on thin crane trusses and moving pedestrians
    const hide = (o: THREE.Object3D & { isSprite?: boolean; material?: THREE.Material | THREE.Material[] }) =>
      o.isSprite || THIN_AO_HIDE.has(o.name) || !!o.userData?.noAo || (o.material && !Array.isArray(o.material) && o.material.transparent && o.material.depthWrite === false);
    const baseOverride = gtao.overrideVisibility.bind(gtao);
    gtao.overrideVisibility = function () {
      baseOverride();
      this.scene.traverse((o) => { if (hide(o)) o.visible = false; });
    };
    composer.addPass(gtao);
  }
  bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.42, 0.45, 0.88);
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
    taa = new TAAPass(size.x * pr, size.y * pr);
    composer.addPass(taa);
  }
  addAa(aaMode);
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
export function applyPostQuality() { const a = gfx().aa, key = `${settings.quality}/${a}`; if (mode !== key) { mode = key; build(settings.quality, a); slow = 0; fast = 0; lastT = 0; } else resizePost(); }
function fxaaSize(): void { if (aa && 'uniforms' in aa) { const pr = renderer.getPixelRatio(); aa.uniforms.resolution.value.set(1 / (size.x * pr), 1 / (size.y * pr)); } }
export function resizePost() {
  if (!composer) return;
  renderer.getSize(size);
  const pr = renderer.getPixelRatio();
  composer.setPixelRatio(pr);
  composer.setSize(size.x, size.y);
  if (aa instanceof SMAAPass) aa.setSize(Math.max(1, Math.floor(size.x * pr)), Math.max(1, Math.floor(size.y * pr)));
  fxaaSize();
}
// renderer.info counts the whole frame (all passes), not only the last full-screen pass
renderer.info.autoReset = false;
// Each frame: the level's grade, warmed by the sunset glow, and bloom that takes the lit windows up as night comes.
let gradeSrc: Grade | null = null;
function tuneFrame() {
  const now = performance.now(); gradeT = gradeT ? Math.min(0.1, (now - gradeT) / 1000) : 0; const gdt = gradeT; gradeT = now; stepGrade(gdt);
  if (atm.grade !== gradeSrc) { gradeSrc = atm.grade; setGrade(gradeSrc || DEFAULT_GRADE); }
  if (!grade) return;
  const g = currentGrade, d = atm.dusk, u = grade.uniforms;
  u.gain.value.set(g.gain[0] * (1 + 0.06 * d), g.gain[1], g.gain[2] * (1 - 0.05 * d));
  u.saturation.value = g.saturation * (1 + 0.08 * d);
  (bloom as UnrealBloomPass).strength = 0.42 + 0.28 * atm.night; (bloom as UnrealBloomPass).threshold = 0.88 - 0.12 * atm.night;
}
// Dynamic resolution: if frames keep missing 60 fps, step the render scale down (to 1.0 at the lowest); after a long
// stretch of comfortable frames step it back up, waiting longer each time it had to come down again.
let slow = 0, fast = 0, lastT = 0, holdUp = 4;
function tuneResolution() {
  const now = performance.now(), dt = now - lastT; lastT = now;
  if (settings.quality === 'low' && !settings.custom || dt > 250 || dt <= 0) { slow = 0; fast = 0; return; }   // tab hidden, loading hitch: ignore
  const pr = renderer.getPixelRatio(), cap = maxPixelRatio();
  if (dt > 21) { slow++; fast = 0; } else if (dt < 12.5) { fast += dt; slow = 0; } else { slow = Math.max(0, slow - 1); }
  let next = pr;
  if (slow >= 8 && pr > 1) { next = Math.max(1, pr - 0.25); holdUp = Math.min(30, holdUp * 2); }
  else if (fast > holdUp * 1000 && pr < cap) next = Math.min(cap, pr + 0.25);
  if (next !== pr) { slow = 0; fast = 0; renderer.setPixelRatio(next); resizePost(); }
}
export function renderFrame() {
  tuneResolution();
  renderer.info.reset();
  renderCsm();
  tuneFrame();
  if (!composer) { renderer.render(scene, camera); return; }
  if (!taa || !taa.enabled) { composer.render(); return; }
  camera.updateMatrixWorld();
  const rtW = Math.max(1, Math.floor(composer.readBuffer.width));
  const rtH = Math.max(1, Math.floor(composer.readBuffer.height));
  const [jx, jy] = taa.beginFrame(camera, composer.readBuffer.depthTexture);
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
  }
}
export const post = { get gtao() { return gtao; }, get taa() { return taa; }, get passes() { return composer ? composer.passes.map((p) => p.constructor.name) : []; } };
