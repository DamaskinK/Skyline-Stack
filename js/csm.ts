/*
 * File:    js/csm.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Three cascaded shadow maps for the High quality preset.
 */
// 3-Cascade Cascaded Shadow Maps (CSM) for High quality:
//   Cascade 0 (near):  the real `sun` DirectionalLight (26 m box @ 2048 -> 2.5 cm/texel; 44 m in flight/FreeCam)
//   Cascade 1 (mid):   shadow-only helper DirectionalLight `csmMid` (90 m box @ 2048 -> 8.8 cm/texel; ~130 m in flight)
//   Cascade 2 (far):   shadow-only helper DirectionalLight `csmFar` (250 m box @ 2048 -> 24.4 cm/texel; 280 m in flight)
// Neither helper light is added to `scene`, so there is zero double lighting. On Medium/Low or shadowSize < 2048, CSM is completely bypassed.
import * as THREE from 'three';
import type { Gfx } from './core/gfx.js';
import type { QualityId } from './types.js';

export const CSM_MAP_SIZE = 2048;

export interface CsmConfig {
  half0: number; dist0: number; far0: number; bias0: number; normalBias0: number;
  half1: number; dist1: number; far1: number; bias1: number; normalBias1: number;
  half2: number; dist2: number; far2: number; bias2: number; normalBias2: number;
}

/** True when 3-cascade CSM should run (High preset with shadows >= 2048; bypassed on Medium, Low, or Custom shadows off / 1024). */
export function isCsmActive(quality: QualityId, shadowSize: number): boolean {
  return quality === 'high' && shadowSize >= 2048;
}

/** Pure cascade frustum and bias math for all 3 cascades. `span` (S0021, the finale): metres from the camera to what it looks at; the boxes grow with it, in steps of 12 % so
 *  the shadow texels stand still between two steps while the camera climbs. */
export function csmCascades(g: Gfx, flight: boolean, span = 0): CsmConfig {
  const s = span > 0 ? 1.12 ** Math.ceil(Math.log(Math.max(1, span)) / Math.log(1.12)) : 0;
  const half0 = Math.max(flight ? 44 : 26, 0.1 * s);
  const half1 = Math.max(flight ? Math.max(130, Math.round(g.shadowDist * 1.55)) : Math.max(90, g.shadowDist), 0.35 * s);
  const half2 = Math.max(flight ? 280 : 250, span > 0 ? Math.max(700, 1.05 * s) : 0);

  const dist0 = Math.max(150, half0 + 110);
  const far0 = dist0 + half0 + 60;
  const dist1 = Math.max(190, half1 + 110);
  const far1 = dist1 + half1 + 80;
  const dist2 = Math.max(340, half2 + 110);
  const far2 = dist2 + half2 + 120;

  const t0 = (2 * half0) / CSM_MAP_SIZE;
  const t1 = (2 * half1) / CSM_MAP_SIZE;
  const t2 = (2 * half2) / CSM_MAP_SIZE;

  return {
    half0, dist0, far0,
    bias0: (-1.6 * t0) / (far0 - 1),
    normalBias0: Math.max(0.03, t0 * 1.35),
    half1, dist1, far1,
    bias1: (-1.8 * t1) / (far1 - 1),
    normalBias1: Math.max(0.08, t1 * 1.35),
    half2, dist2, far2,
    bias2: (-2.0 * t2) / (far2 - 1),
    normalBias2: Math.max(0.22, t2 * 1.25),
  };
}

// Texel-snapped directional light aiming: snaps along the shadow camera's X, Y and depth axes to whole texels so
// tiny focus movements never swim shadow edges (0.00% shadow flicker across all 3 cascades).
const _sunAt = new THREE.Vector3();
const _sunX = new THREE.Vector3();
const _sunY = new THREE.Vector3();
const _UP = new THREE.Vector3(0, 1, 0);

export function snapShadowCamera(
  light: THREE.DirectionalLight,
  focus: THREE.Vector3,
  sunDir: THREE.Vector3,
  half: number,
  dist: number,
  mapSize: number,
): void {
  _sunAt.copy(focus);
  if (mapSize > 0) {
    const texel = (2 * half) / mapSize;
    _sunX.crossVectors(_UP, sunDir).normalize();
    _sunY.crossVectors(sunDir, _sunX);
    const px = _sunAt.dot(_sunX);
    const py = _sunAt.dot(_sunY);
    const pz = _sunAt.dot(sunDir);
    _sunAt
      .addScaledVector(_sunX, Math.round(px / texel) * texel - px)
      .addScaledVector(_sunY, Math.round(py / texel) * texel - py)
      .addScaledVector(sunDir, Math.round(pz / texel) * texel - pz);
  }
  light.position.copy(_sunAt).addScaledVector(sunDir, dist);
  light.target.position.copy(_sunAt);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
}

// 1x1 white (depth = 1.0 = unshadowed) dummy texture so uCsmMap1/uCsmMap2 are never unbound samplers.
const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
dummyTex.magFilter = THREE.NearestFilter;
dummyTex.minFilter = THREE.NearestFilter;
dummyTex.needsUpdate = true;

export const csmUniforms = {
  uCsmOn: { value: 0 },
  uCsmMap1: { value: dummyTex as THREE.Texture },
  uCsmMap2: { value: dummyTex as THREE.Texture },
  uCsmMat1: { value: new THREE.Matrix4() },
  uCsmMat2: { value: new THREE.Matrix4() },
  uCsmMapSize: { value: new THREE.Vector2(CSM_MAP_SIZE, CSM_MAP_SIZE) },
  uCsmBias: { value: new THREE.Vector2(-0.00043, -0.00067) },
  uCsmNormalBias: { value: new THREE.Vector2(0.12, 0.30) },
};

// Shadow-only helper lights (NEVER added to scene -> zero extra lighting)
function makeCascadeLight(name: string): THREE.DirectionalLight {
  const l = new THREE.DirectionalLight(0xffffff, 0);
  l.name = name;
  l.castShadow = true;
  l.shadow.mapSize.set(CSM_MAP_SIZE, CSM_MAP_SIZE);
  l.shadow.radius = 2;
  return l;
}
const csmMid = makeCascadeLight('csm-mid');
const csmFar = makeCascadeLight('csm-far');

let csmEnabled = false;
let midHalf = 0;
let farHalf = 0;
let lastCfg: CsmConfig | null = null;
let lastMidCalls = 0;
let lastFarCalls = 0;
let focusNearSite = true;
let flightMode = false;
let coarse = false;   // S0021: the finale looks from afar and the helper boxes are hundreds of metres wide: the pieces of the building site are smaller than their texels

// Staggered cadence: Cascade 0 (the sun) renders every frame; Cascade 1 every 2nd frame, Cascade 2 every 4th, on frames that never
// coincide. A cascade renders at once when forced (enable, plot change, debug snap, flight toggle, new extents), when the focus has moved
// past its step since that cascade last rendered, or when the sun has turned. A cascade's light is aimed and its uCsmMat copied only when it
// renders, so the shadow matrix and the shadow texture never drift apart.
export const CSM_STEP = { mid: 1.5, far: 3.0, sun: 0.004 };
export function cascadeDue(cascade: 1 | 2, frame: number, force: boolean, moved: number, turned: number): boolean {
  if (force || turned > CSM_STEP.sun) return true;
  return cascade === 1 ? frame % 2 === 0 || moved > CSM_STEP.mid : frame % 4 === 1 || moved > CSM_STEP.far;
}
let csmFrame = 0;
let forceMid = true;
let forceFar = true;
const wantFocus = new THREE.Vector3();
const wantSun = new THREE.Vector3(0, 1, 0);
const midFocus = new THREE.Vector3();
const midSun = new THREE.Vector3(0, 1, 0);
const farFocus = new THREE.Vector3();
const farSun = new THREE.Vector3(0, 1, 0);
let midNow = false;
let farNow = false;
const renders = { mid: 0, far: 0, scene: 0 };   // counters for csmInfo (the browser checks read the cadence)

/** The next frame renders both helper cascades (plot change, scene swap). */
export function invalidateCsm(): void { forceMid = true; forceFar = true; }
// A plot build or swap adds or removes groups near the top of the scene; a cheap hash of the ids two levels deep notices it.
// Sprites, points and lines (smoke puffs, sparks, rain) come and go every frame and cast no shadow, so they are left out.
let sceneSig = 0;
const castsNothing = (o: THREE.Object3D): boolean => !!((o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine);
function sceneSignature(scene: THREE.Object3D): number {
  let h = 0;
  for (const c of scene.children) {
    if (castsNothing(c)) continue;
    h = (Math.imul(h, 31) + c.id) | 0;
    for (const d of c.children) if (!castsNothing(d)) h = (Math.imul(h, 31) + d.id) | 0;
  }
  return h;
}

export function setCsmEnabled(on: boolean): void {
  if (on && !csmEnabled) invalidateCsm();
  csmEnabled = on;
  if (!on) {
    csmUniforms.uCsmOn.value = 0;
    csmUniforms.uCsmMap1.value = dummyTex;
    csmUniforms.uCsmMap2.value = dummyTex;
    if (csmMid.shadow.map) { csmMid.shadow.map.dispose(); csmMid.shadow.map = null; }
    if (csmFar.shadow.map) { csmFar.shadow.map.dispose(); csmFar.shadow.map = null; }
    midHalf = 0;
    farHalf = 0;
    lastMidCalls = 0;
    lastFarCalls = 0;
  }
}

export function aimCsm(focus: THREE.Vector3, sunDir: THREE.Vector3, cfg: CsmConfig, flight = false): void {
  lastCfg = cfg;
  focusNearSite = Math.hypot(focus.x, focus.z) < 12;
  if (flight !== flightMode) invalidateCsm();   // the caster filter depends on the flight
  flightMode = flight; coarse = cfg.half1 > 300;
  if (cfg.half1 !== midHalf) {
    midHalf = cfg.half1;
    const c = csmMid.shadow.camera;
    Object.assign(c, { left: -midHalf, right: midHalf, top: midHalf, bottom: -midHalf, near: 1, far: cfg.far1 });
    c.updateProjectionMatrix();
    csmMid.shadow.bias = cfg.bias1;
    forceMid = true;
  }
  if (cfg.half2 !== farHalf) {
    farHalf = cfg.half2;
    const c = csmFar.shadow.camera;
    Object.assign(c, { left: -farHalf, right: farHalf, top: farHalf, bottom: -farHalf, near: 1, far: cfg.far2 });
    c.updateProjectionMatrix();
    csmFar.shadow.bias = cfg.bias2;
    forceFar = true;
  }
  wantFocus.copy(focus);
  wantSun.copy(sunDir);
  csmUniforms.uCsmBias.value.set(cfg.bias1, cfg.bias2);
  csmUniforms.uCsmNormalBias.value.set(cfg.normalBias1, cfg.normalBias2);
}

// Per-cascade shadow caster filtering (zero heap allocations per frame):
//   Cascade 0 (26 m @ 2.5 cm/texel): EVERYTHING casts shadows (pedestrians, dogs, bikes, cones, street furniture, cars, buildings, landmarks, tower, crane).
//   Cascade 1 (90 m @ 8.8 cm/texel): skips `userData.smallShadow` (pedestrians/dogs/bikes), tiny street furniture (< 1 m), and tiny site props (inside Cascade 0).
//   Cascade 2 (250 m @ 24.4 cm/texel): macro city silhouettes only (buildings, landmarks, trees, tower, crane, buses, trams).
const SMALL_FURNITURE = new Set([
  'furniture-bin', 'furniture-bollard', 'furniture-rack', 'furniture-planter',
  'furniture-sign', 'parked-bikes', 'traffic-lights', 'bench', 'kerbs',
]);
const SITE_TINY_PARENTS = new Set([
  'cone', 'exc_cyl', 'exc_rod', 'gate_post', 'barrier', 'pallet_bricks',
  'pallet_blocks', 'pallet_stack', 'site_board', 'rebar_cage', 'toilet',
]);
const MACRO_SKIP_NAMES = new Set([
  ...SMALL_FURNITURE,
  'furniture-kiosk', 'furniture-stop',
  'square-bench-drum', 'square-bench-ring', 'square-bench-kerb',
  'terrace-set', 'terrace-parasol',
  'roofprop-lift', 'roofprop-vents', 'roofprop-stair', 'roofprop-chimney',
  'kulturpark-furniture', 'kulturpark-kids', 'galeria-plaza-props', 'galeria-shoppers',
  'crane_trolley', 'crane_hook', 'crane_collar', 'crane_base',
]);

const _skip1: THREE.Object3D[] = [];
const _skip2Only: THREE.Object3D[] = [];

const isLod1Car = (o: THREE.Object3D): boolean => {
  const g = (o as THREE.Mesh).geometry;
  const idx = g?.index ? g.index.count : g?.attributes?.position?.count ?? 0;
  return idx > 0 && idx <= 1200;
};

function collectSkips(obj: THREE.Object3D, inSite: boolean): void {
  if (!obj.visible) return;
  const site = inSite || obj.name === 'construction-site';
  if (obj.castShadow && ((obj as THREE.Mesh).isMesh || (obj as THREE.InstancedMesh).isInstancedMesh)) {
    const small = !!obj.userData?.smallShadow;
    const pname = obj.parent?.name ?? '';
    if (
      small
      || MACRO_SKIP_NAMES.has(obj.name)
      || (site && (coarse || focusNearSite || SITE_TINY_PARENTS.has(pname)))
      || (pname === 'cars' && !flightMode && isLod1Car(obj))
    ) {
      _skip1.push(obj);
    } else if (site || pname === 'cars') {
      _skip2Only.push(obj);
    }
  }
  const ch = obj.children;
  for (let i = 0; i < ch.length; i++) collectSkips(ch[i], site);
}

// Empty host scene so WebGLRenderer initializes `currentRenderState` & clipping state before `shadowMap.render(...)`
// without rendering the main scene twice or adding any extra lights or clear calls.
const csmHost = new THREE.Scene();
csmHost.matrixWorldAutoUpdate = false;
let pendingScene: THREE.Scene | null = null;
csmHost.onAfterRender = (r, _s, cam) => {
  const sc = pendingScene;
  if (!sc) return;
  pendingScene = null;
  _skip1.length = 0;
  _skip2Only.length = 0;
  collectSkips(sc, false);
  try {
    for (let i = 0; i < _skip1.length; i++) _skip1[i].castShadow = false;
    if (midNow) {
      const c0 = r.info.render.calls;
      r.shadowMap.render([csmMid], sc, cam);
      lastMidCalls = r.info.render.calls - c0;
    }
    if (farNow) {
      for (let i = 0; i < _skip2Only.length; i++) _skip2Only[i].castShadow = false;
      const c1 = r.info.render.calls;
      r.shadowMap.render([csmFar], sc, cam);
      lastFarCalls = r.info.render.calls - c1;
    }
  } finally {
    for (let i = 0; i < _skip1.length; i++) _skip1[i].castShadow = true;
    for (let i = 0; i < _skip2Only.length; i++) _skip2Only[i].castShadow = true;
    _skip1.length = 0;
    _skip2Only.length = 0;
  }
};

/** Renders Cascade 1 (mid) and Cascade 2 (far) shadow maps on their staggered cadence (`force`: both now, e.g. a debug snap). Fast no-op when CSM is inactive. */
export function renderCsmPasses(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, force = false): void {
  if (!csmEnabled || !renderer.shadowMap.enabled || !lastCfg) return;
  const f = csmFrame++;
  const sig = sceneSignature(scene);
  if (sig !== sceneSig) { sceneSig = sig; invalidateCsm(); renders.scene++; }
  midNow = cascadeDue(1, f, force || forceMid || !csmMid.shadow.map, wantFocus.distanceTo(midFocus), wantSun.angleTo(midSun));
  farNow = cascadeDue(2, f, force || forceFar || !csmFar.shadow.map, wantFocus.distanceTo(farFocus), wantSun.angleTo(farSun));
  if (midNow) renders.mid++;
  if (farNow) renders.far++;
  if (!midNow && !farNow) return;
  if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
  if (midNow) { snapShadowCamera(csmMid, wantFocus, wantSun, lastCfg.half1, lastCfg.dist1, CSM_MAP_SIZE); midFocus.copy(wantFocus); midSun.copy(wantSun); forceMid = false; }
  if (farNow) { snapShadowCamera(csmFar, wantFocus, wantSun, lastCfg.half2, lastCfg.dist2, CSM_MAP_SIZE); farFocus.copy(wantFocus); farSun.copy(wantSun); forceFar = false; }

  const prevAutoClear = renderer.autoClear;
  renderer.autoClear = false;
  pendingScene = scene;
  try {
    renderer.render(csmHost, camera);
  } finally {
    pendingScene = null;
    renderer.autoClear = prevAutoClear;
  }

  if (midNow && csmMid.shadow.map) { csmUniforms.uCsmMap1.value = csmMid.shadow.map.texture; csmUniforms.uCsmMat1.value.copy(csmMid.shadow.matrix); }
  if (farNow && csmFar.shadow.map) { csmUniforms.uCsmMap2.value = csmFar.shadow.map.texture; csmUniforms.uCsmMat2.value.copy(csmFar.shadow.matrix); }
  if (csmMid.shadow.map && csmFar.shadow.map) csmUniforms.uCsmOn.value = 1;
  midNow = false; farNow = false;
}

export function csmInfo() {
  return {
    enabled: csmEnabled,
    active: csmUniforms.uCsmOn.value > 0.5,
    mapSize: CSM_MAP_SIZE,
    midCalls: lastMidCalls,
    farCalls: lastFarCalls,
    frame: csmFrame,
    renders: { ...renders },
    halves: lastCfg ? [lastCfg.half0, lastCfg.half1, lastCfg.half2] : null,
  };
}

// ── Fragment shader patch: replaces directional light 0 shadow lookup with 3-cascade smooth-blended CSM ──
const CSM_FUNCS = `#ifdef USE_SHADOWMAP
uniform float uCsmOn;
uniform sampler2D uCsmMap1;
uniform sampler2D uCsmMap2;
uniform mat4 uCsmMat1;
uniform mat4 uCsmMat2;
uniform vec2 uCsmMapSize;
uniform vec2 uCsmBias;
uniform vec2 uCsmNormalBias;

float csmGetShadow( sampler2D shadowMap0, vec2 shadowMapSize0, float shadowBias0, float shadowRadius0, vec4 shadowCoord0, vec3 viewPos, vec3 viewNrm ) {
  if ( uCsmOn < 0.5 ) {
    return getShadow( shadowMap0, shadowMapSize0, shadowBias0, shadowRadius0, shadowCoord0 );
  }
  vec3 sc0 = shadowCoord0.xyz / shadowCoord0.w;
  float m0 = max( abs( sc0.x - 0.5 ), abs( sc0.y - 0.5 ) );
  bool in0z = sc0.z >= 0.0 && sc0.z <= 1.0;

  if ( m0 < 0.42 && in0z ) {
    return getShadow( shadowMap0, shadowMapSize0, shadowBias0, shadowRadius0, shadowCoord0 );
  }

  vec3 wPos = ( uInvView * vec4( viewPos, 1.0 ) ).xyz;
  float nLen = length( viewNrm );
  vec3 wNrm = nLen > 1e-5 ? normalize( ( uInvView * vec4( viewNrm, 0.0 ) ).xyz ) : vec3( 0.0, 1.0, 0.0 );

  vec4 sc1 = uCsmMat1 * vec4( wPos + wNrm * uCsmNormalBias.x, 1.0 );
  vec3 sc1p = sc1.xyz / sc1.w;
  float m1 = max( abs( sc1p.x - 0.5 ), abs( sc1p.y - 0.5 ) );
  bool in1z = sc1p.z >= 0.0 && sc1p.z <= 1.0;

  if ( m0 < 0.48 && in0z ) {
    float s0 = getShadow( shadowMap0, shadowMapSize0, shadowBias0, shadowRadius0, shadowCoord0 );
    float s1 = ( m1 < 0.50 && in1z ) ? getShadow( uCsmMap1, uCsmMapSize, uCsmBias.x, shadowRadius0, sc1 ) : 1.0;
    return mix( s0, s1, smoothstep( 0.42, 0.48, m0 ) );
  }

  if ( m1 < 0.42 && in1z ) {
    return getShadow( uCsmMap1, uCsmMapSize, uCsmBias.x, shadowRadius0, sc1 );
  }

  vec4 sc2 = uCsmMat2 * vec4( wPos + wNrm * uCsmNormalBias.y, 1.0 );
  vec3 sc2p = sc2.xyz / sc2.w;
  float m2 = max( abs( sc2p.x - 0.5 ), abs( sc2p.y - 0.5 ) );
  float s2 = 1.0;
  if ( m2 < 0.50 && sc2p.z >= 0.0 && sc2p.z <= 1.0 ) {
    s2 = mix( getShadow( uCsmMap2, uCsmMapSize, uCsmBias.y, shadowRadius0, sc2 ), 1.0, smoothstep( 0.45, 0.50, m2 ) );
  }

  if ( m1 < 0.48 && in1z ) {
    float s1 = getShadow( uCsmMap1, uCsmMapSize, uCsmBias.x, shadowRadius0, sc1 );
    return mix( s1, s2, smoothstep( 0.42, 0.48, m1 ) );
  }

  return s2;
}
#endif
void main() {`;

const DIR_SHADOW_CALL = 'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )';
const LIGHTS_BEGIN_CSM = THREE.ShaderChunk.lights_fragment_begin.replace(
  DIR_SHADOW_CALL,
  '( UNROLLED_LOOP_INDEX == 0 ? csmGetShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ], geometryPosition, nonPerturbedNormal ) : ' + DIR_SHADOW_CALL + ' )',
);

export function patchCsm(
  shader: { fragmentShader: string; uniforms: Record<string, { value: unknown }> },
  uInvView: { value: THREE.Matrix4 },
): void {
  const f = shader.fragmentShader;
  if (
    f.includes('uniform float uCsmOn')
    || !f.includes('#include <lights_fragment_begin>')
    || !f.includes('#include <shadowmap_pars_fragment>')
    || !f.includes('void main() {')
  ) return;

  Object.assign(shader.uniforms, csmUniforms);
  const needInvView = !f.includes('uniform mat4 uInvView');
  if (needInvView) shader.uniforms.uInvView = uInvView;

  shader.fragmentShader = f
    .replace('void main() {', (needInvView ? 'uniform mat4 uInvView;\n' : '') + CSM_FUNCS)
    .replace('#include <lights_fragment_begin>', LIGHTS_BEGIN_CSM);
}
