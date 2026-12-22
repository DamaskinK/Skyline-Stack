/*
 * File:    js/world.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Renderer, scene, camera, sun, sky, fog, shadows and the drawn road traffic.
 */
// The city around the tower: renderer, sky, ground, roads, traffic, props, background and moving sky life.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG, PHASES, CHRISTMAS, ROAD_TRAMS, SNOWFALL } from './config.js';
import { settings, gfx } from './settings.js';
import { NEWTOWN } from './levels.js';
import { addTrees, addHedges, addFlowerBeds, winterLights } from './vegetation.js';
import { xmasLights, updateSleigh } from './christmas.js';
import { newDrift, stepDrift, puffVelocity, edgeFade, wrapCoord } from './core/cloud-drift.js';
import { surface } from './surfaces.js';
import { updateBirds } from './birds.js';
import { BusFleet, BUS } from './buses.js';
import { CarFleet, LOD0_RANGE, TAIL_OFF, lodAt, lodViewer, lodViewerOn } from './cars.js';
import { BODIES, SIZE, TRAFFIC_SEED, carLook } from './core/car-mix.js';
import { NEWTOWN_GRID, newtownFurniture, newtownSite, newtownPlaced, hits, footprint, auditObjects } from './core/placement.js';
import { boxRing, ringRing } from './core/geometry2d.js';
import type { Rect } from './core/boxes.js';
import { RoadTraffic, STEP as ROAD_STEP, WARM_S } from './core/road-traffic.js';
import type { Body as RoadBody, CarSpec, Obstacle, Pt as RoadPt, View } from './core/road-traffic.js';
import { busPose } from './core/bus-pose.js';
import type { BusPose } from './core/bus-pose.js';
import { transitOf } from './core/road-transit.js';
import type { TransitInput } from './core/road-transit.js';
import type { RoadPlan } from './core/road-plan.js';
import { makeTrafficDebug, trafficDebugOn } from './traffic-debug.js';
import type { TrafficDebug } from './traffic-debug.js';
import { BUS_DOOR } from './core/stops.js';
import type { ArrowSignal } from './core/signal-heads.js';
import type { Light } from './core/street-detail.js';
import type { Placed, Kind } from './core/placement.js';
import { flightShadowDist, type Gfx } from './core/gfx.js';
import { CSM_MAP_SIZE, isCsmActive, csmCascades, snapShadowCamera, setCsmEnabled, aimCsm, renderCsmPasses, csmInfo } from './csm.js';
import { hazeU, aimHaze, HAZE_WARM_GLSL } from './haze.js';
import { hazeMurk } from './core/haze-amount.js';
import { FAR_SIGHT } from './core/far-sight.js';
import { airU, AIR_GLSL } from './air-shader.js';
import type { SkyLook } from './finale-look.js';
import type { District, Grade, GridXZ, Landmark, Plot, QualityId, Weather } from './types.js';
import { stormU, STORM_GLSL } from './storm-shader.js';
import { facade, roofTex, shopTex, billboardTex, pavingTex, grassTex, sidewalkTex, puffTex, storeyUV, canvas2d, toTex } from './textures.js';

// deterministic pseudo-random for scenery, so the city looks the same on every visit
let seed = 7;
export function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

export const canvas = document.getElementById('c') as HTMLCanvasElement;
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: false })   // anti-aliasing is the post chain's job (post.ts: FXAA, SMAA or 4x MSAA on its render target);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;   // S0014 02: the casino door is cut out of its model by clipping planes (js/landmarks/casinohotel.ts)
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
export const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PHASES[0].bot, 110, 320);
export const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 6000);   // near 0.5: 5x the depth precision of 0.1

export const hemi = new THREE.HemisphereLight(0xdfeeff, 0x4a5a3a, 1.0); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff3dc, 1.7);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.045; sun.shadow.radius = 2;
scene.add(sun, sun.target);

// Render scale from the graphics settings: values below 100 render under 1x; values above 100 allow true supersampling up to 2.0 even on 1x monitors.
// post.ts dynamically steps the ratio back toward 1.0 if frame times run slow.
export function maxPixelRatio(g: Gfx = gfx()): number { const want = g.scale / 100; return want < 1 ? want : Math.min(2, want); }
// Draw distance: the camera far plane. A loaded city reaches further (levelFar, the outer relief is 20 km); the setting caps it.
let levelFar = 6000;
export function setLevelFar(far: number): void { levelFar = far; applyQuality(); }
export function applyQuality(): void {
  const g = gfx();
  const csm = isCsmActive(settings.quality, g.shadowSize);
  renderer.setPixelRatio(maxPixelRatio(g));
  sun.castShadow = g.shadowSize > 0;
  sun.shadow.radius = g.shadowSize > 0 ? 2 : 1;
  const wantSize = csm ? CSM_MAP_SIZE : g.shadowSize;
  if (wantSize > 0 && sun.shadow.mapSize.x !== wantSize) { sun.shadow.mapSize.set(wantSize, wantSize); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  setCsmEnabled(csm);
  boxHalf = 0;   // re-sync sun shadow frustum & biases on next aimSun()
  const far = Math.min(levelFar, g.draw);
  if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
  sky.scale.setScalar(Math.min(1, far * 0.95 / SKY_R));   // the sky dome must stay inside the far plane
}
export function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
}

// ── sky dome: gradient, sun glow and drifting procedural clouds ──
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    top: { value: new THREE.Color(PHASES[0].top) }, bot: { value: new THREE.Color(PHASES[0].bot) },
    cloudCol: { value: new THREE.Color(0xffffff) }, sunCol: { value: new THREE.Color(0xfff3dc) },
    sunDir: { value: new THREE.Vector3(...PHASES[0].sunDir).normalize() },
    cover: { value: 0.35 }, drift: { value: new THREE.Vector2() }, night: { value: 0 }, murk: { value: 0 }, shut: { value: 0 }, ...stormU, ...airU,   // shut: how closed the cloud deck is (S0036)
    look: hazeU.uHzLook, hzWarmC: hazeU.uHzWarm, hzCoolC: hazeU.uHzCool, mid: { value: new THREE.Color(0xffffff) },   // S0021: the finale sky (js/finale-look.ts)
  },
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform vec3 top; uniform vec3 bot; uniform vec3 cloudCol; uniform vec3 sunCol; uniform vec3 sunDir;
    uniform float cover; uniform vec2 drift; uniform float night; uniform float murk; uniform float shut; uniform float look; uniform vec3 hzWarmC; uniform vec3 hzCoolC; uniform vec3 mid;
    ${HAZE_WARM_GLSL}   // drift: the sky offset, summed over time (js/core/cloud-drift.ts)
    varying vec3 vP;
    ${STORM_GLSL}
    ${AIR_GLSL}
    // S0036: a strike of lightning in the sky: how near this direction is to its crooked path and to a side branch, and the light in the clouds round it
    uniform vec4 uAirBolt;
    float boltLine(float x, float y, float seed){ return abs(x - (bzN(vec2(y * 26.0, seed)) - 0.5) * 0.1 - (bzN(vec2(y * 90.0, seed + 5.0)) - 0.5) * 0.03 - (bzN(vec2(y * 260.0, seed + 9.0)) - 0.5) * 0.008); }
    vec3 boltSky(vec3 d, float n){
      vec2 h = normalize(d.xz + vec2(1e-5)); float seed = floor(uAirBolt.w), near = fract(uAirBolt.w), x = h.x * uAirBolt.y - h.y * uAirBolt.x, ahead = smoothstep(0.0, 0.3, dot(h, uAirBolt.xy));
      float w = mix(0.0009, 0.0034, near), dist = boltLine(x, d.y, seed), top = 0.12 + 0.24 * near, on = smoothstep(-0.02, 0.0, d.y) * (1.0 - smoothstep(top * 0.7, top, d.y));
      float fork = top * (0.35 + 0.4 * bzH(vec2(seed, 3.0))), side = bzH(vec2(seed, 8.0)) < 0.5 ? -1.0 : 1.0, below = max(0.0, fork - d.y);
      float branch = boltLine(x - side * below * 0.6, d.y, seed + 31.0 * step(0.004, below)) + step(fork, d.y) + smoothstep(fork * 0.55, fork * 0.75, below);
      float core = (1.0 - smoothstep(w * 0.4, w, dist)) + 0.6 * (1.0 - smoothstep(w * 0.25, w * 0.6, branch)), glow = 0.3 * exp(-dist * mix(55.0, 24.0, near)) + 0.12 * exp(-dist * 7.0);
      float sheet = exp(-x * x * 5.0) * smoothstep(0.0, 0.16, d.y) * (0.25 + 0.95 * smoothstep(0.3, 0.75, n)) * (0.35 + 0.4 * near);
      return ahead * uAirBolt.z * (vec3(1.0, 1.02, 1.15) * core * on * 3.2 + vec3(0.62, 0.7, 1.0) * (glow * on + sheet));
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
    void main(){
      vec3 d = normalize(vP); float cloudN = 0.5;
      float h = clamp(d.y * 1.6 + 0.08, 0.0, 1.0);
      vec3 col = mix(bot, top, pow(h, 0.7));
      if (look > 0.001) {   // the finale: the haze colour of the land at the horizon (warm towards the sun, cool away from it), a pale band over it, deep blue above
        float w = hzWarm(dot(normalize(d.xz + vec2(1e-5)), normalize(sunDir.xz)));
        vec3 hz = mix(hzCoolC, hzWarmC, w), g = mix(hz, mix(mix(hzCoolC, top, 0.4), mid, w), smoothstep(0.0, 0.08, d.y));
        col = mix(col, mix(g, top, smoothstep(0.02, 0.26, d.y)), look);
      }
      float sd = max(dot(d, normalize(sunDir)), 0.0);
      col += sunCol * (pow(sd, 600.0) * 4.0 + pow(sd, 14.0) * 0.3) * (1.0 - night * 0.8) * (1.0 - uBz.x) * (1.0 - shut);   // no sun shines through a closed deck (S0036)
      if (night > 0.5) { float st = step(0.997, hash(floor(d.xz / (d.y + 0.2) * 300.0))); col += vec3(st) * (night - 0.5) * 1.6 * step(0.1, d.y); }
      if (d.y > 0.0) {
        vec2 uv = d.xz / (d.y + 0.12) * 0.9 + drift;
        float n = fbm(uv * 1.6);
        float c = smoothstep(1.0 - cover, 1.0 - cover + 0.3, n) * smoothstep(0.0, 0.2, d.y);
        vec3 cc = mix(cloudCol, cloudCol * 0.7, smoothstep(0.55, 1.0, n)) + sunCol * pow(sd, 8.0) * 0.35 * (1.0 - 0.94 * shut);
        if (shut > 0.003) {   // S0036: a closed deck has long, soft folds that move with the wind; never darker than the haze under it, so they are no blobs
          float f = bzN(uv * vec2(0.9, 1.3) + drift * 0.8) * 0.6 + bzN(uv * vec2(2.3, 3.4) + drift * 1.7 + 4.0) * 0.4;
          cc = mix(cc, mix(mix(cloudCol, bot, 0.35) * 0.68, mix(cloudCol, bot, 0.35) * 1.22, smoothstep(0.25, 0.72, f)), shut); c = mix(c, smoothstep(0.02, 0.2, d.y), shut);
        }
        col = mix(col, cc, c * 0.9);
        cloudN = n;
      }
      col = mix(col, bot, murk * (1.0 - look) * (1.0 - smoothstep(0.0, 0.12, d.y)));   // S0028 02: where the fog closes, the sky at the horizon is the haze the land fades into
      if (uAir.x + uAir.y + uAir.z > 0.003) col = mix(col, airTint(bot), airVeil(cameraPosition, d, 1000.0) * (1.0 - smoothstep(0.12, 0.5, d.y)));   // S0036: the sheets that cross the houses cross the sky behind them
      if (uAirBolt.z > 0.003) col += boltSky(d, cloudN);
      if (uBz.x > 0.001) {   // S0022: a blizzard has no sky: the haze goes up into a flat lid, and the driven snow crosses it as it crosses the houses
        vec3 lid = mix(bot, top * 0.9, 0.6 * smoothstep(0.0, 0.6, d.y)) * 0.97;
        col = mix(col, lid, uBz.x * (0.8 + 0.2 * uBz.y)); col = mix(col, bot * 1.13, bzCurtain(cameraPosition, d, 1000.0));
      }
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
  side: THREE.BackSide, depthWrite: false, fog: false,
});
const SKY_R = 5000, sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 32, 16), skyMat); sky.renderOrder = -1; scene.add(sky);

// Everything of the procedural city that the OpenStreetMap near ring replaces (see near-ring.js) lives in this group,
// so a level with a near ring hides it as one.
export const nearProc = new THREE.Group(); nearProc.name = 'procedural-near'; scene.add(nearProc);
// The procedural backdrop (grass plain, far blocks, pyramid hills) is replaced by the middle and far ring (far-ring.js) in the same way.
export const backdrop = new THREE.Group(); backdrop.name = 'procedural-backdrop'; scene.add(backdrop);
let realRings = false;
// The procedural city (Newtown) is built once around its plaza. To play another plot the whole city group is moved by minus the
// plot's site, so the tower (always at the world origin) stands on that plot. Cars follow; people get routes in the same frame (level-scene.js).
export function setProcOffset(x = 0, z = 0): void { nearProc.position.set(x, 0, z); backdrop.position.set(x, 0, z); carRoot.position.set(x, 0, z); busMesh.position.set(x, 0, z); busLights.position.set(x, 0, z); fleet?.group.position.set(x, 0, z); }
export function setNearProcedural(on: boolean): void { nearProc.visible = on; backdrop.visible = on; realRings = !on; traffic.mode = on ? 'grid' : 'osm'; traffic.setCount(traffic.want); }

// ── ground, plaza, roads, sidewalks ──
// No two ground surfaces share a plane: every layer has a real height step and strips are cut where they would cross.
// Grass at 0, roads 2 cm up, markings 3.5 cm, plaza and sidewalks are 6 cm slabs with a curb. Shared geometry, so the
// whole ground is a handful of draw calls.
const ROAD = 44, ROAD_W = 9, LEN = 640, SW = 3;
export const GROUND_Y = { road: 0.02, mark: 0.035, walk: 0.06 };
type GroundPart = [number, number, number, number, number, number, number, boolean?];
const ground = (mat: THREE.Material, parts: GroundPart[]): THREE.Mesh => {
  // parts: [x0, x1, z0, z1, top, uScale, vScale, swapUV] -> one merged mesh with world-space UVs
  const geos = parts.map(([x0, x1, z0, z1, top, us, vs, swap]) => {
    const g = top > 0.03 ? new THREE.BoxGeometry(x1 - x0, top, z1 - z0).translate((x0 + x1) / 2, top / 2, (z0 + z1) / 2)
      : new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, top, (z0 + z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / us, v = p.getZ(i) / vs; uv.setXY(i, swap ? v : u, swap ? u : v); }
    return g.index ? g.toNonIndexed() : g;
  });
  const m = new THREE.Mesh(mergeGeos(geos), mat); m.receiveShadow = true; nearProc.add(m); return m;
};
function mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const n = geos.reduce((s, g) => s + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as [string, number][]) {
    const arr = new Float32Array(n * size); let off = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, off); off += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
const flat = (w: number, d: number, mat: THREE.Material, x: number, z: number, y: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; backdrop.add(m); return m; };
flat(2400, 2400, new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }), 0, 0, 0);
const roadMat = new THREE.MeshStandardMaterial({ color: 0x3b3e46, roughness: 1, ...surface('asphalt', 4, 0.8) });
const tile = (t: THREE.Texture): THREE.Texture => { const c = t.clone(); c.repeat.set(1, 1); c.needsUpdate = true; return c; };
const swMat = new THREE.MeshStandardMaterial({ map: tile(sidewalkTex), roughness: 1 });
const pavingMat = new THREE.MeshStandardMaterial({ map: tile(pavingTex), roughness: 0.95, ...surface('cobble', 4, 0.7) });
// pieces of a line along one axis, cut out where the crossing roads are
const cuts = (pad: number): [number, number][] => [[-LEN / 2, -ROAD - pad], [-ROAD + pad, ROAD - pad], [ROAD + pad, LEN / 2]];
const IN = ROAD - ROAD_W / 2 - SW;   // inner edge of the inner sidewalks = edge of the plaza
const { road: yR, walk: yW } = GROUND_Y;
const roadParts: GroundPart[] = [], walkParts: GroundPart[] = [];
for (const s of [-1, 1]) {
  roadParts.push([-LEN / 2, LEN / 2, s * ROAD - ROAD_W / 2, s * ROAD + ROAD_W / 2, yR, 9, 9]);                  // along x, full
  for (const [a, b] of cuts(ROAD_W / 2)) roadParts.push([s * ROAD - ROAD_W / 2, s * ROAD + ROAD_W / 2, a, b, yR, 9, 9]);   // along z, cut
  for (const o of [-1, 1]) {
    const c = s * ROAD + o * (ROAD_W / 2 + SW / 2);
    for (const [a, b] of cuts(ROAD_W / 2)) walkParts.push([a, b, c - SW / 2, c + SW / 2, yW, SW, SW]);                       // along x, cut at roads
    for (const [a, b] of cuts(ROAD_W / 2 + SW)) walkParts.push([c - SW / 2, c + SW / 2, a, b, yW, SW, SW, true]);            // along z, cut at roads and walks
  }
}
ground(roadMat, roadParts);
ground(swMat, walkParts);
// paved pads under the district plots away from the plaza (a plot is a building site, not open grass)
// Newtown is the one fictional city: its sites are grid metres, its landmarks hand-placed in the same frame
type GridPlot = Plot & { site: GridXZ };
const PLOT_PADS = ((NEWTOWN.district as District).plots as GridPlot[]).filter((p) => Math.hypot(p.site.x, p.site.z) > 20);
ground(pavingMat, [[-IN, IN, -IN, IN, yW, 7.6, 7.6], ...PLOT_PADS.map((p): GroundPart => [p.site.x - 9, p.site.x + 9, p.site.z - 9, p.site.z + 9, yW, 7.6, 7.6])]);
const dashes: [number, number, number][] = [];
for (const s of [-1, 1]) for (let k = -LEN / 2; k < LEN / 2; k += 6) { dashes.push([k, s * ROAD, 0]); dashes.push([s * ROAD, k, Math.PI / 2]); }
// markings sit a real 1.5 cm above the road; the small depth bias only keeps distant ones crisp
function groundLayer<M extends THREE.Material>(mat: M, layer: number): M { const m = mat.clone(); m.polygonOffset = true; m.polygonOffsetFactor = -layer; m.polygonOffsetUnits = -layer; return m; }
const o3 = new THREE.Object3D();
function instanced<T>(geo: THREE.BufferGeometry, mat: THREE.Material, list: T[], place: (item: T, o: THREE.Object3D, i: number) => void, shadow = false, parent: THREE.Object3D = scene): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((it, i) => { o3.position.set(0, 0, 0); o3.rotation.set(0, 0, 0); o3.scale.set(1, 1, 1); place(it, o3, i); o3.updateMatrix(); im.setMatrixAt(i, o3.matrix); });
  im.castShadow = shadow; im.receiveShadow = true; parent.add(im); return im;
}
instanced(new THREE.PlaneGeometry(2.5, 0.3).rotateX(-Math.PI / 2), groundLayer(new THREE.MeshBasicMaterial({ color: 0xf4f0e0 }), 1), dashes, ([x, z, r], o) => { o.position.set(x, GROUND_Y.mark, z); o.rotation.y = r; }, false, nearProc);
// zebra crossings at the four corners of the plaza
const zebra: [number, number, number][] = [];
for (const s of [-1, 1]) for (const t of [-1, 1]) for (let k = -3; k <= 3; k++) { zebra.push([t * 20 + k * 1.2, s * ROAD, 0]); zebra.push([s * ROAD, t * 20 + k * 1.2, Math.PI / 2]); }
instanced(new THREE.PlaneGeometry(0.7, ROAD_W - 1).rotateX(-Math.PI / 2), groundLayer(new THREE.MeshBasicMaterial({ color: 0xf4f0e0 }), 2), zebra, ([x, z, r], o) => { o.position.set(x, GROUND_Y.mark + 0.004, z); o.rotation.y = r; }, false, nearProc);

// ── geometry helper: merge simple parts into one vertex-coloured mesh ──
export function mergeColored(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  let count = 0; const geos = parts.map(([g, c]): [THREE.BufferGeometry, THREE.Color] => { const n = g.index ? g.toNonIndexed() : g; count += n.attributes.position.count; return [n, new THREE.Color(c)]; });
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
  let off = 0;
  for (const [g, c] of geos) {
    pos.set(g.attributes.position.array, off * 3); nor.set(g.attributes.normal.array, off * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { col[(off + i) * 3] = c.r; col[(off + i) * 3 + 1] = c.g; col[(off + i) * 3 + 2] = c.b; }
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r: number, h: number, x: number, y: number, z: number, s = 8) => new THREE.CylinderGeometry(r, r, h, s).translate(x, y, z);

// ── background buildings with shops, rooftop details and billboards ──
const sceneryMats: THREE.MeshStandardMaterial[] = [];
const palette = [0xc7b39b, 0x8fa3b8, 0xd88c6a, 0xa7b08b, 0xe2d6bf, 0x7d8aa6, 0xb87d7d, 0xd2c27a, 0x9bb7a5];
const topMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 1 });
const shopMats = Array.from({ length: 8 }, (_, i) => { const t = shopTex(i); const m = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emis, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 }); sceneryMats.push(m); return m; });
const roofProps = mergeColored([[box(1.6, 1, 1.2, 0, 0.5, 0), 0x9aa0a8], [cyl(0.7, 1.6, 2.2, 1.2, 1.4), 0x8a5a3a], [cyl(0.05, 3.5, -1.6, 1.75, -1), 0xcccccc]]);
const roofPropMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
type PendingBlocks = Map<THREE.Material, THREE.BufferGeometry[]>;
const roofPropList: [number, number, number, number][] = [], billboards: [number, number, number, number, number][] = [];
const blockCtx: { parent: THREE.Object3D; props: [number, number, number, number][]; boards: [number, number, number, number, number][]; pending: PendingBlocks } = { parent: nearProc, props: roofPropList, boards: billboards, pending: new Map() };
// Blocks are merged per material (review of S0002): every box would otherwise draw one call per face group. `pending` collects the
// index ranges of each box per material; finishBlocks() turns them into one mesh per material.
const blockSides = new Map<string, THREE.MeshStandardMaterial>();             // `${hex}-${variant}` -> shared facade material
function blockSide(hex: number, variant: number): THREE.MeshStandardMaterial {
  const key = hex + '-' + variant;
  if (!blockSides.has(key)) {
    const fa = facade(hex, variant);
    const m = new THREE.MeshStandardMaterial({ map: fa.map, emissiveMap: fa.emis, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 });
    sceneryMats.push(m); blockSides.set(key, m);
  }
  return blockSides.get(key) as THREE.MeshStandardMaterial;
}
// Adds the faces of `geo` (a BoxGeometry, groups +x -x +y -y +z -z) to `pending`: sides on `side`, top and bottom on `topMat`.
function pendBox(pending: PendingBlocks, geo: THREE.BoxGeometry, side: THREE.Material): void {
  const idx = (geo.index as THREE.BufferAttribute).array, add = (mat: THREE.Material, groups: { start: number; count: number }[]) => {
    const a = pending.get(mat) || []; pending.set(mat, a);
    const ix: number[] = []; for (const g of groups) for (let i = g.start; i < g.start + g.count; i++) ix.push(idx[i]);
    const sub = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) sub.setAttribute(k, geo.attributes[k]);
    sub.setIndex(ix); a.push(sub);
  };
  add(side, [geo.groups[0], geo.groups[1], geo.groups[4], geo.groups[5]]); add(topMat, [geo.groups[2], geo.groups[3]]);
}
function flushBlocks(pending: PendingBlocks, parent: THREE.Object3D): void {
  for (const [mat, geos] of pending) {
    const m = new THREE.Mesh(mergeGeometries(geos) as THREE.BufferGeometry, mat); m.receiveShadow = true; m.name = 'city-blocks'; parent.add(m);
    for (const g of geos) g.dispose();
  }
  pending.clear();
}
function cityBlock(x: number, z: number, w: number, d: number, h: number, hex: number, variant: number, idx: number): void {
  const { props, boards, pending } = blockCtx;
  pendBox(pending, storeyUV(new THREE.BoxGeometry(w, h, d), w, h, d).translate(x, CFG.H * 1.6 + h / 2, z) as THREE.BoxGeometry, blockSide(hex, variant));
  const sm = shopMats[idx % shopMats.length];
  pendBox(pending, storeyUV(new THREE.BoxGeometry(w + 0.4, CFG.H * 1.6, d + 0.4), (w + 0.4) * 0.62, CFG.H, (d + 0.4) * 0.62).translate(x, CFG.H * 0.8, z) as THREE.BoxGeometry, sm);
  const roofY = CFG.H * 1.6 + h;
  props.push([x, roofY, z, rnd() * 6]);
  if (idx % 5 === 0) boards.push([x, roofY, z, w, idx]);
}
// Blocks keep away from the district plots (the tower and its camera need room) and from the landmarks.
const SITES: [number, number, number][] = [...(NEWTOWN.district as District).plots.map((p): [number, number, number] => [(p.site as GridXZ).x, (p.site as GridXZ).z, 36]), ...(NEWTOWN.landmarks as Landmark[]).map((l): [number, number, number] => [l.x, l.z, l.r + 10])];
// Everything the procedural city places, as footprints, for the placement audit (S0004 00; __debug.placementAudit). A house or tree is only
// placed where the site (ring roads, footways, plot sites) and everything placed before it leave room: the checks come after the random draws,
// so the stream of numbers is the same as without them.
export const procPlaced: Placed[] = [];
const NEWTOWN_SITE = newtownSite(((NEWTOWN.district as District).plots as GridPlot[]).map((p) => p.site));
const FURNITURE = newtownFurniture();
procPlaced.push(...newtownPlaced(FURNITURE));
// The audit of everything placed above, by category (the same rules as the Kosice near ring, js/core/placement.ts).
export function auditProcedural(): { counts: Record<string, number>; byCategory: Record<string, number> } {
  const counts: Record<string, number> = {}, byCategory: Record<string, number> = {};
  for (const o of procPlaced) counts[o.kind] = (counts[o.kind] || 0) + 1;
  for (const f of auditObjects(NEWTOWN_SITE, procPlaced)) byCategory[f.cat] = (byCategory[f.cat] || 0) + 1;
  return { counts, byCategory };
}
function placeProc(kind: Kind, x: number, z: number, rot = 0, ring?: number[]): boolean {
  const o: Placed = { kind, x, z, rot, ring: ring || footprint(kind, x, z, rot) };
  if (hits(NEWTOWN_SITE, o).length) return false;
  for (const q of procPlaced) if (Math.abs(q.x - x) < 80 && Math.abs(q.z - z) < 80 && ringRing(o.ring, q.ring) < 0.05 && q.kind !== 'hedge' && q.kind !== 'pole') return false;
  procPlaced.push(o); return true;
}
const clearOfSites = (x: number, z: number, half: number): boolean => SITES.every(([sx, sz, r]) => Math.hypot(x - sx, z - sz) > r + half);
const isRoad = (x: number, z: number, pad: number): boolean => Math.abs(Math.abs(x) - ROAD) < pad || Math.abs(Math.abs(z) - ROAD) < pad;
for (let i = 0, made = 0; i < 160 && made < 84; i++) {
  const a = rnd() * Math.PI * 2, r = 64 + rnd() * 190;
  const x = Math.cos(a) * r, z = Math.sin(a) * r, w = 7 + rnd() * 9, d = 7 + rnd() * 9;
  if (isRoad(x, z, ROAD_W / 2 + 4 + Math.max(w, d) / 2)) continue;
  // keep a clear sky behind the tower as seen from the default camera, so the tower never blends into a skyscraper
  const along = (x * -9 + z * -22) / 23.8, across = Math.abs(x * 22 - z * 9) / 23.8;
  if (along > 0 && across < 12 + Math.max(w, d) / 2) continue;
  const tall = r > 120 ? 20 + rnd() * 90 : 6 + rnd() * rnd() * 50;
  if (!clearOfSites(x, z, Math.max(w, d) / 2) || !placeProc('block', x, z, 0, boxRing(x, z, w / 2 + 0.2, d / 2 + 0.2, 0))) continue;   // after the random draws above, so the stream stays as it was
  cityBlock(x, z, w, d, tall, palette[made % palette.length], made % 3, made); made++;
}
function finishBlocks(props: typeof roofPropList, boards: typeof billboards, parent: THREE.Object3D): void {
  flushBlocks(blockCtx.pending, parent);
  instanced(roofProps, roofPropMat, props, ([x, y, z, r], o) => { o.position.set(x, y, z); o.rotation.y = r; }, false, parent);
  for (const [x, y, z, w, i] of boards) {
    const bb = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, w * 0.3), new THREE.MeshStandardMaterial({ map: billboardTex(i), emissive: 0xffffff, emissiveMap: billboardTex(i), emissiveIntensity: 0.1, side: THREE.DoubleSide }));
    sceneryMats.push(bb.material);
    bb.position.set(x, y + w * 0.3, z); bb.lookAt(0, y + w * 0.3, 0); parent.add(bb);
  }
}
finishBlocks(roofPropList, billboards, nearProc);
// Far blocks beyond the near ring (r 310-480 m): always there, with their own random stream so the scene above stays as it was.
// Ticket 13 replaces them.
{
  let st = 91; const fr = () => { st = (st * 16807) % 2147483647; return (st - 1) / 2147483646; };
  const farProps: typeof roofPropList = [], farBoards: typeof billboards = [];
  Object.assign(blockCtx, { parent: backdrop, props: farProps, boards: farBoards });
  for (let i = 0; i < 30; i++) {
    const a = fr() * Math.PI * 2, r = 310 + fr() * 170, x = Math.cos(a) * r, z = Math.sin(a) * r, w = 9 + fr() * 12, d = 9 + fr() * 12;
    const along = (x * -9 + z * -22) / 23.8, across = Math.abs(x * 22 - z * 9) / 23.8;
    if (along > 0 && across < 12 + Math.max(w, d) / 2) continue;
    const tallFar = 20 + fr() * 90;
    if (placeProc('block', x, z, 0, boxRing(x, z, w / 2 + 0.2, d / 2 + 0.2, 0))) cityBlock(x, z, w, d, tallFar, palette[i % palette.length], i % 3, i + 100);
  }
  finishBlocks(farProps, farBoards, backdrop);
}

// ── street furniture ──
const trees: [number, number, number, number][] = [], bushes: [number, number][] = [], lamps: [number, number, number][] = [], benches: [number, number, number][] = [], flowers: [number, number, number][] = [];
for (let i = 0; i < 120; i++) {
  const a = rnd() * Math.PI * 2, r = 30 + rnd() * 34;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (isRoad(x, z, ROAD_W / 2 + 4) || (Math.abs(x) < 39 && Math.abs(z) < 39)) continue;
  const sc = 0.8 + rnd() * 0.6, v = Math.floor(rnd() * 3);
  if (placeProc('tree', x, z)) trees.push([x, z, sc, v]);
}
// parkland round every plot away from the plaza: trees in a loose ring, kept off the roads (own random stream, the scene above stays as it was)
{
  let st = 313; const pr = () => { st = (st * 16807) % 2147483647; return (st - 1) / 2147483646; };
  for (const p of PLOT_PADS) for (let i = 0; i < 16; i++) {
    const a = pr() * Math.PI * 2, r = 28 + pr() * 26, x = p.site.x + Math.cos(a) * r, z = p.site.z + Math.sin(a) * r, sc = 0.8 + pr() * 0.6, v = Math.floor(pr() * 3);
    if (!isRoad(x, z, ROAD_W / 2 + 4) && clearOfSites(x, z, 2) && placeProc('tree', x, z)) trees.push([x, z, sc, v]);
  }
}
// the plaza edge, the footways of the ring roads and the plaza seats: laid out in js/core/placement.ts (audited there, no random numbers)
bushes.push(...FURNITURE.bushes); lamps.push(...FURNITURE.lamps); benches.push(...FURNITURE.benches);
for (const [x, z] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) for (let i = 0; i < 24; i++) flowers.push([x + (rnd() - 0.5) * 5, z + (rnd() - 0.5) * 5, Math.floor(rnd() * 4)]);

// Same vegetation as the OpenStreetMap near ring (js/vegetation.js): full trees with wind sway, hedge rows, flower beds.
addTrees(nearProc, trees, 0);
addHedges(nearProc, bushes.map(([x, z]) => [x, z, Math.abs(x) === NEWTOWN_GRID.hedge ? Math.PI / 2 : 0, 1.1]), 0);
addFlowerBeds(nearProc, [[-26, -26], [26, -26], [-26, 26], [26, 26]].map(([x, z], i) => [x, z, i * 0.8, 5.5, 3.2]), 0.06);
const benchGeo = mergeColored([[box(2.2, 0.15, 0.7, 0, 0.55, 0), 0x9c6b3e], [box(2.2, 0.6, 0.12, 0, 0.9, -0.3), 0x9c6b3e], [box(0.12, 0.55, 0.6, -0.95, 0.27, 0), 0x333333], [box(0.12, 0.55, 0.6, 0.95, 0.27, 0), 0x333333]]);
instanced(benchGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), benches, ([x, z, r], o) => { o.position.set(x, GROUND_Y.walk, z); o.rotation.y = r; }, true, nearProc);
const poleGeo = mergeColored([[cyl(0.1, 5.2, 0, 2.6, 0, 6), 0x2f3540], [box(0.12, 0.12, 1.4, 0, 5.1, 0.6), 0x2f3540]]);
instanced(poleGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }), lamps, ([x, z, r], o) => { o.position.set(x, GROUND_Y.walk, z); o.rotation.y = r; }, true, nearProc);
const lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xfff2c4, emissive: 0xffd27a, emissiveIntensity: 0 });
instanced(box(0.5, 0.25, 0.7, 0, 4.95, 1.25), lampHeadMat, lamps, ([x, z, r], o) => { o.position.set(x, GROUND_Y.walk, z); o.rotation.y = r; }, false, nearProc);
const poolMat = new THREE.MeshBasicMaterial({ map: puffTex, color: 0xffc66a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
instanced(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), poolMat, lamps, ([x, z, r], o) => { o.position.set(x + Math.sin(r) * 1.25, GROUND_Y.walk + 0.05, z + Math.cos(r) * 1.25); }, false, nearProc);
// traffic lights at the corners, cycling for show
const tlights: { bulbs: THREE.Mesh[]; phase: number }[] = [];
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  const g = new THREE.Group(); g.position.set(sx * (ROAD + ROAD_W / 2 + 0.8), 0, sz * (ROAD + ROAD_W / 2 + 0.8));
  const pole = new THREE.Mesh(cyl(0.1, 4, 0, 2, 0, 6), new THREE.MeshStandardMaterial({ color: 0x2f3540 }));
  const head = new THREE.Mesh(box(0.5, 1.4, 0.4, 0, 4.4, 0), new THREE.MeshStandardMaterial({ color: 0x1d1f24 }));
  const bulbs = [0xff3030, 0xffc020, 0x30ff60].map((c, i) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: c })); b.position.set(0, 4.85 - i * 0.45, 0.22); g.add(b); return b; });
  g.add(pole, head); g.lookAt(0, 0, 0); nearProc.add(g); tlights.push({ bulbs, phase: (sx + sz + 2) % 4 });
}

// ── hills on the horizon (no fog; tinted toward the sky colour so they read as distance) ──
const hillMat = new THREE.MeshLambertMaterial({ color: 0x6f9a7a, flatShading: true, fog: false, transparent: true });
const hills: [number, number, number, number][] = [];
for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + rnd() * 0.2; hills.push([Math.cos(a) * (520 + rnd() * 80), Math.sin(a) * (520 + rnd() * 80), 60 + rnd() * 90, 50 + rnd() * 80]); }
instanced(new THREE.ConeGeometry(1, 1, 7, 1).translate(0, 0.5, 0), hillMat, hills, ([x, z, w, h], o) => { o.position.set(x, -2, z); o.scale.set(w, h, w * 0.8); o.rotation.y = x; }, false, backdrop);

// ── 3D clouds at every height, so a tall tower climbs through them ──
const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.94 });   // smooth shading: sun side bright, underside shaded, so puffs have volume
const clouds: { p: THREE.Vector3; puffs: { x: number; y: number; z: number; s: number }[]; sp: number }[] = [], PUFFS = 6;
for (let i = 0; i < 40; i++) {
  const a = rnd() * Math.PI * 2, r = 40 + rnd() * 170, sc = 1 + rnd() * 1.5;
  const puffs = Array.from({ length: PUFFS }, (_, k) => ({ x: (k - 2.5) * 2.2 * sc, y: rnd() * 1.4 * sc, z: rnd() * 2 * sc, s: (1.6 + rnd() * 1.8) * sc }));
  clouds.push({ p: new THREE.Vector3(Math.cos(a) * r, 30 + rnd() * 260, Math.sin(a) * r), puffs, sp: 0.6 + rnd() * 0.8 });
}
const cloudMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), cloudMat, clouds.length * PUFFS); cloudMesh.frustumCulled = false; cloudMesh.name = 'clouds'; scene.add(cloudMesh);

// ── traffic ──
// the bus is its own model, 11 m long (S0004 18): scaling the car body along the road made 9 m yellow limousines
const busGeo = mergeColored([
  [box(2.5, 2.3, 10.6, 0, 1.55, 0), 0xffffff], [box(2.56, 0.85, 9.6, 0, 2.15, 0), 0x39424f], [box(2.4, 0.1, 10.2, 0, 2.75, 0), 0xe8e8e8],
  [box(2.0, 0.5, 0.06, 0, 2.15, 5.32), 0x39424f],
  ...[[-1, -3.6], [1, -3.6], [-1, 3.4], [1, 3.4]].map(([x, z]): [THREE.BufferGeometry, number] => [new THREE.CylinderGeometry(0.5, 0.5, 0.34, 12).rotateZ(Math.PI / 2).translate(x * 1.2, 0.5, z), 0x1a1a1a]),
]);
const busLightGeo = mergeColored([[box(0.4, 0.22, 0.08, -0.85, 0.95, 5.32), 0xfff6d0], [box(0.4, 0.22, 0.08, 0.85, 0.95, 5.32), 0xfff6d0], [box(0.4, 0.2, 0.08, -0.85, 1.0, -5.32), 0xff2a2a], [box(0.4, 0.2, 0.08, 0.85, 1.0, -5.32), 0xff2a2a]]);
const MAX_CARS = 120;      // S0006 01: 2.4 times the S0005 fleet (the preset and the finished plots say how many drive: js/fx.ts); S0007 08: 120, the busiest plots (config.ts PLOT_CARS)
// S0006 17: the cars are the Slovak fleet of cars.glb (js/cars.ts, setCarModel); this root carries the procedural offset like the bus meshes
const carRoot = new THREE.Group(); carRoot.name = 'car-root'; scene.add(carRoot);
let carFleet: CarFleet | null = null, carSrc: THREE.Object3D | null = null;
export function setCarModel(src: THREE.Object3D | null | undefined): void {
  if (!src || src === carSrc) return;
  carFleet?.dispose(); carSrc = src;
  try { carFleet = new CarFleet(src, MAX_CARS); carRoot.add(carFleet.group); }
  catch (e) { console.warn('cars.glb:', e); carFleet = null; }
}
export const carFleetInfo = () => carFleet ? { drawn: carFleet.drawn(), tris: carFleet.tris, capacity: carFleet.capacity, nearestLod1: Math.sqrt(carFleet.nearestLod1) } : null;
const lookCol = Array.from({ length: MAX_CARS }, (_, i) => new THREE.Color(carLook(TRAFFIC_SEED, i).colour));
const lookBody = Array.from({ length: MAX_CARS }, (_, i) => carLook(TRAFFIC_SEED, i).body);
const busMesh = new THREE.InstancedMesh(busGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }), MAX_CARS);
const busLights = new THREE.InstancedMesh(busLightGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), MAX_CARS);
busMesh.castShadow = true; busMesh.frustumCulled = busLights.frustumCulled = false; scene.add(busMesh, busLights);
const hideM = new THREE.Matrix4().makeScale(0, 0, 0);
// car i is a car (the fleet draws it, LOD by the distance to the camera) or a bus (the procedural bus here, or the Blender bus placed by placeBus)
const camLocal = new THREE.Vector3();
function putCar(i: number, bus: boolean, m: THREE.Matrix4, tail = 1): void {
  if (!bus) {
    busMesh.setMatrixAt(i, hideM); busLights.setMatrixAt(i, hideM);
    if (!carFleet) return;
    const e = m.elements, dx = e[12] - camLocal.x, dy = e[13] - camLocal.y, dz = e[14] - camLocal.z;
    carFleet.put(lookBody[i], lodAt(dx * dx + dy * dy + dz * dz, LOD0_RANGE[settings.quality]), m, lookCol[i], dx * dx + dy * dy + dz * dz, tail);
    return;
  }
  if (fleet) { busMesh.setMatrixAt(i, hideM); busLights.setMatrixAt(i, hideM); return; }    // the Blender bus is placed by placeBus
  busMesh.setMatrixAt(i, m); busLights.setMatrixAt(i, m);
}
const startCars = () => { camLocal.copy(lodViewerOn ? lodViewer : camera.position).sub(carRoot.position); carFleet?.begin(); };
const flushCars = () => { for (const m of [busMesh, busLights]) m.instanceMatrix.needsUpdate = true; fleet?.end(); carFleet?.end(); };

// S0005 08: the DPMK buses (js/buses.ts, scripts/blender/bus.py) replace the procedural bus once the level's buses.glb is there.
// A bus is placed from points on its path: the front axle at the car's position, the next axle a wheelbase behind; the articulated
// bus samples its rear axle too, so the rear section swings round the joint pivot in a turn and the bellows takes half the angle.
let fleet: BusFleet | null = null, fleetSrc: THREE.Object3D | null = null;
export function setBusModel(src: THREE.Object3D | null | undefined): void {
  if (!src || src === fleetSrc) return;
  fleet?.dispose(); fleetSrc = src;
  try { fleet = new BusFleet(src, busSlots, settings.quality === 'low' ? 1 : 0); fleet.group.position.copy(busMesh.position); scene.add(fleet.group); for (let i = 0; i < MAX_CARS; i++) busMesh.setMatrixAt(i, hideM); }
  catch (e) { console.warn('buses.glb:', e); fleet = null; }
}
type At = { x: number; z: number; tx: number; tz: number };
const busAt = {} as BusPose;
const busF = new THREE.Matrix4(), busR = new THREE.Matrix4(), busB = new THREE.Matrix4();
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const poseM = (m: THREE.Matrix4, x: number, z: number, h: number) => m.makeRotationY(h).setPosition(x, 0.04, z);
// sample(ds, out): the point ds metres behind the front axle on the bus's path, with the path direction there
function placeBus(i: number, c: Car, sample: (ds: number, out: At) => void, dist: number, doorOpen = 0): void {
  if (!fleet) return;
  const P = busPose(sample, c.art, busAt);       // the same pose as the bodies of the road simulation (js/core/bus-pose.ts)
  const h = Math.atan2(P.hx, P.hz), steer = Math.max(-0.6, Math.min(0.6, wrapA(Math.atan2(P.ftx, P.ftz) - h) * 1.6)), roll = dist / BUS.wheelR;
  if (!c.art) { poseM(busF, P.x, P.z, h); fleet.put(busSlot[i], busF, null, null, roll, steer, doorOpen, `b${i}`); busSeen[busSlot[i]] = { x: P.x, z: P.z, h, bend: 0, art: false }; return; }
  const px = P.x, pz = P.z, hr = Math.atan2(P.rx, P.rz);
  poseM(busF, px, pz, h); poseM(busR, px, pz, hr); poseM(busB, px, pz, h + wrapA(hr - h) / 2);
  fleet.put(busSlot[i], busF, busR, busB, roll, steer, doorOpen, `b${i}`); busSeen[busSlot[i]] = { x: px, z: pz, h, bend: wrapA(hr - h), art: true };
}
// where the buses stood in the last frame (browser checks: tests/browser/s5-08-buses.mjs); x, z in the frame of the traffic (plus the procedural offset)
const busSeen: { x: number; z: number; h: number; bend: number; art: boolean }[] = [];
export function busSpots() { const o = fleet?.group.position; return fleet ? busSeen.filter(Boolean).map((b) => ({ ...b, x: b.x + (o?.x ?? 0), z: b.z + (o?.z ?? 0) })) : []; }
type Car = { road: number; lane: number; pos: number; sp: number; bus: boolean; art: boolean; parked: boolean; s?: number; d?: number; rl?: number; px?: number; pz?: number };
const cars: Car[] = [];
const busSlot: number[] = []; let busSlots = 0;     // slot of car i in the bus fleet (buses only)
for (let i = 0; i < MAX_CARS; i++) {
  const road = i % 4, lane = i % 8 < 4 ? 1 : -1, bus = i % 9 === 0, parked = i % 11 === 5;
  // the first 40 draw from the shared sequence as before (the sky life after them keeps its numbers); the rest use a hash
  const r = i < 40 ? rnd : () => { const q = Math.sin(i * 91.7 + 3.1) * 43758.5; return q - Math.floor(q); };
  cars.push({ road, lane, pos: -LEN / 2 + r() * LEN, sp: parked ? 0 : (9 + r() * 7) * (bus ? 0.7 : 1), bus, art: i % 18 === 0, parked });
  busMesh.setColorAt(i, new THREE.Color(0xf5b400));
  if (bus) busSlot[i] = busSlots++;
}
// the traffic lights of the street in view (js/street-detail.ts): cars stop at the stop line of an arm that shows red or amber
type LightsHandle = { lights: Light[]; update(dt: number): void; time(): number; reset?(): void; setArrows?(list: ArrowSignal[]): void } | null;
let lightsNow: LightsHandle = null;
// S0007 03 / 04 / 06: on a plot of a real city the cars, buses and trams drive on the road-plan simulation (js/core/road-traffic.ts), stepped on its fixed step;
// this side places the models. Buses and trams run their lines on a timetable (js/core/road-transit.ts); the trams are drawn by js/trams.ts from the
// simulation (slots MAX_CARS and on). The signal heads run on the road simulation's clock.
const roadSpecs: CarSpec[] = [
  ...Array.from({ length: MAX_CARS }, (_, i): CarSpec => (i % 9 === 0 ? { len: i % 18 === 0 ? BUS.len18 : BUS.len12, wid: 2.55, kind: 'bus' } : { len: SIZE[BODIES[lookBody[i]]].len, wid: SIZE[BODIES[lookBody[i]]].wid })),
  ...Array.from({ length: ROAD_TRAMS }, (): CarSpec => ({ len: 26.6, wid: 2.65, kind: 'tram' })),
];
let roadTrams = 1;
let road: RoadTraffic | null = null, roadWarm = false, roadHalf = 0, roadDebug: TrafficDebug | null = null;
export const roadTraffic = (): RoadTraffic | null => road;
const roadPose = { x: 0, z: 0, hx: 0, hz: 1 };
const roadAt: RoadPt = { x: 0, z: 0, tx: 0, tz: 1 }, roadBodies: RoadBody[] = [];
/** A road-sim bus as the bus model wants it: the point ds metres behind its front axle on its path. */
const roadSample = (i: number, alpha: number) => (ds: number, out: At): void => { road?.along(i, BUS.front + ds, alpha, roadAt); out.x = roadAt.x; out.z = roadAt.z; out.tx = roadAt.tx; out.tz = roadAt.tz; };
const viewProj = new THREE.Matrix4(), viewFrustum = new THREE.Frustum(), sph = new THREE.Sphere();
const FOG_FAR = 320;      // metres: the fog of every weather has swallowed everything beyond this distance from the camera (js/config.ts, the widest is 320)
const hideCar = (i: number) => { for (const x of [busMesh, busLights]) x.setMatrixAt(i, hideM); };
/** A bus standing at stop `stop` (index of the plot's bus stops, plan.busStops) with the doors open: where its door is (right side, 3 m behind the front axle), its heading and the dwell clock. */
export interface BusAtStop { stop: number; x: number; z: number; hx: number; hz: number; t: number; dur: number; art: boolean; key: string }       // (key: the bus's passengers, js/passengers.ts)
/** Snapshot of the road-plan simulation for a cached plot (js/level-scene.ts). */
export interface TrafficSnapshot {
  road: RoadTraffic | null;
  roadWarm: boolean;
  roadHalf: number;
  roadDebug: TrafficDebug | null;
  roadTrams: number;
  lights: LightsHandle;
}
/** What the browser checks read of the traffic: vehicles that appeared in the camera view, vehicles driving now, vehicles standing now. */
export interface TrafficStats { popInView: number; active: number; waiting: number }
export const traffic: { cap: number; scale: number; count: number; want: number; mode: 'grid' | 'osm'; stats: TrafficStats; setLights(h: { lights: Light[]; update(dt: number): void; time(): number } | null): void; setCount(n: number): void; resetSim(seed?: number): void; setRoadPlan(roads: RoadPlan | null, half: number, transit?: TransitInput, rails?: number[][], view?: View): void; saveRoad(): TrafficSnapshot; detachRoad(): void; restoreRoad(s: TrafficSnapshot): void; disposeRoad(s: TrafficSnapshot): void; setTramCount(n: number): void; roadTrams(): ({ track: number; s: number; v: number } | null)[]; onRoadStep: ((dt: number) => void) | null; onRoadTick: ((dt: number) => void) | null; obstacles: (() => Obstacle[]) | null; dwelling(): BusAtStop[]; spots(): { x: number; z: number; hx: number; hz: number; v: number; bus: boolean; stuck: number; id: number; by: number; r: number; s: number; len: number; age: number; fwd: number; dwell: boolean; parked: boolean; st: string; hb: number }[]; boxes(): Map<number, Rect[]>; warmUp(): void; updateRoutes(dt: number): void; update(dt: number): void } = {
  cap: 999, scale: 1, count: 34, want: 34, mode: 'grid', stats: { popInView: 0, active: 0, waiting: 0 },
  setLights(h) { lightsNow = h; },
  /** S0006 46: traffic, lights and trams back to their state at plot load (seeded, clocks at 0), for the soaks. */
  resetSim(seed) { road?.reset(seed); lightsNow?.reset?.(); roadWarm = true; this.stats.popInView = 0; },
  /** S0007 03 / 04: the road plan of the plot (null: none): its cars, and the bus and tram lines of `transit`, run on the road-plan simulation; `rails`: the tram tracks
   *  the trams run on (waiting cars keep clear of them); `view`: the streets the cars prefer (config.ts plotView). Call after setLights (they obey those lights). */
  setRoadPlan(roads, half, transit, rails = [], view) {
    roadDebug?.dispose(); roadDebug = null;
    road = roads ? new RoadTraffic(roads, roadSpecs, { half, lights: lightsNow?.lights ?? [], seed: TRAFFIC_SEED, transit: transit ? transitOf(roads, transit) : undefined, rails, view }) : null; roadHalf = half; roadWarm = !!road;
    this.stats.popInView = 0; this.setCount(this.want); lightsNow?.setArrows?.(road?.arrows() ?? []);       // (S0007 08: the signal heads show the arrows the cars obey)
    if (road) { road.setTarget(this.count); road.setTramTarget(roadTrams); if (trafficDebugOn()) { roadDebug = makeTrafficDebug(road); carRoot.add(roadDebug.group); } }
  },
  saveRoad() {
    return { road, roadWarm, roadHalf, roadDebug, roadTrams, lights: lightsNow };
  },
  detachRoad() {
    if (roadDebug) carRoot.remove(roadDebug.group);
    road = null; roadWarm = false; roadHalf = 0; roadDebug = null; lightsNow = null;
  },
  restoreRoad(s) {
    if (roadDebug && roadDebug !== s.roadDebug) carRoot.remove(roadDebug.group);
    road = s.road; roadWarm = s.roadWarm; roadHalf = s.roadHalf; roadDebug = s.roadDebug; roadTrams = s.roadTrams; lightsNow = s.lights;
    if (roadDebug && roadDebug.group.parent !== carRoot) carRoot.add(roadDebug.group);
    this.stats.popInView = 0; this.setCount(this.want);
    if (road) road.setTramTarget(roadTrams);
  },
  disposeRoad(s) {
    if (s.roadDebug) { if (s.roadDebug.group.parent === carRoot) carRoot.remove(s.roadDebug.group); s.roadDebug.dispose(); }
  },
  /** S0007 04: how many trams run (js/trams.ts draws them from the road simulation). */
  setTramCount(n) { roadTrams = Math.min(ROAD_TRAMS, n); road?.setTramTarget(roadTrams); },
  /** S0007 04: the trams of the road simulation, drawn between its last two steps: their track (index into the plan's tram lines), nose metres along it, speed. */
  roadTrams() {
    const out: ({ track: number; s: number; v: number } | null)[] = []; if (!road) return out;
    for (const c of road.cars) if (c.kind === 'tram') out.push(c.active && c.line?.track !== undefined ? { track: c.line.track, s: road.noseAt(c.id, road.alpha) - (c.line.ext0 ?? 0), v: c.v } : null);
    return out;
  },
  onRoadStep: null,       // after the road simulation stepped (js/level-scene.ts: the trams are placed from it)
  onRoadTick: null,       // S0007 06: after every fixed step of the road simulation (js/fx.ts: the walkers of the zebras step with it, so the same seed gives the same traffic at any frame rate)
  setCount(n) { this.want = n; this.count = this.mode === 'osm' && !road ? 0 : Math.min(MAX_CARS, this.cap, Math.round(n * this.scale)); road?.setTarget(this.count); },       // (scale: the plot's share, config.ts PLOT_CARS, S0007 08)       // (the bus meshes keep all MAX_CARS instances: the lines drive buses in slots past the count, S0007 07 review)
  obstacles: null,       // the trams of the scene (set by js/level-scene.ts): cars wait for them
  // where every driving vehicle is (browser checks: signals, queues): world x, z, heading, speed
  spots() {
    const out: ReturnType<typeof traffic.spots> = [];
    if (road) for (const c of road.cars) { if (!c.active || c.kind === 'tram') continue; road.pose(c.id, 1, roadPose); out.push({ x: roadPose.x + carRoot.position.x, z: roadPose.z + carRoot.position.z, hx: roadPose.hx, hz: roadPose.hz, v: c.v, bus: c.kind === 'bus', stuck: c.stood, id: c.id, by: c.blocker, r: c.seg, s: c.s, len: road.net.segs[c.seg].len, age: c.age, fwd: c.len / 2, dwell: c.dwell >= 0, parked: c.why === 'parked', st: c.why, hb: c.blocker }); }
    return out;
  },
  // the boxes of every driving vehicle in the world frame (browser audits)
  boxes() {
    const out = new Map<number, Rect[]>(), ox = carRoot.position.x, oz = carRoot.position.z;
    if (road) for (const c of road.cars) if (c.active && c.kind !== 'tram' && Math.max(Math.abs(c.x), Math.abs(c.z)) < roadHalf) { roadBodies.length = 0; road.bodies(c.id, roadBodies); out.set(c.id, roadBodies.map((b) => ({ x: b.x + ox, z: b.z + oz, ux: b.ux, uz: b.uz, a: b.a, b: b.b }))); }       // (the run-on of the edge lanes lies outside the extract, in the fog; the trams: js/trams.ts rects)
    return out;
  },
  dwelling() {
    const out: BusAtStop[] = [], at: At = { x: 0, z: 0, tx: 0, tz: 1 }, ox = carRoot.position.x, oz = carRoot.position.z;
    // a road-sim bus standing at a halt of its line (dur: the dwell, plus a hundredth per second of the time it pulled in, so each stand has its own token)
    if (road) for (const c of road.cars) {
      if (!c.active || c.kind !== 'bus' || c.dwell < 0 || !c.line) continue;
      const h = c.line.halts[c.halt]; if (!h || h.stop < 0) continue;
      roadSample(c.id, 1)(BUS_DOOR, at);
      out.push({ stop: h.stop, x: at.x - at.tz * 1.3 + ox, z: at.z + at.tx * 1.3 + oz, hx: at.tx, hz: at.tz, t: c.dwell, dur: h.dur + (Math.round(road.time - c.dwell) % 50) / 100, art: cars[c.id]?.art ?? false, key: `b${c.id}` });
    }
    return out;
  },
  warmUp() {
    if (!road || !roadWarm) return; roadWarm = false;
    road.setObstacles(road.lines.some((l) => l.kind === 'tram') ? [] : (this.obstacles ? this.obstacles() : []));
    for (let k = 0; k < Math.round(WARM_S / ROAD_STEP); k++) { road.step(); lightsNow?.update(ROAD_STEP); this.onRoadTick?.(ROAD_STEP); }       // S0007 06: the first frame after a load or reset sees the traffic of a running plot
  },
  updateRoutes(dt) {
    if (!road) return;
    fleet?.begin(); startCars(); busSeen.length = 0;
    this.warmUp();       // (when the load did not: a reset of the debug runs)
    road.setObstacles(road.lines.some((l) => l.kind === 'tram') ? [] : (this.obstacles ? this.obstacles() : []));       // (trams on the road sim are its own vehicles)
    const tick = (): void => { lightsNow?.update(ROAD_STEP); this.onRoadTick?.(ROAD_STEP); };
    road.advance(dt, tick);
    const at: At = { x: 0, z: 0, tx: 0, tz: 1 };
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); viewFrustum.setFromProjectionMatrix(viewProj);
    const alpha = road.alpha; let active = 0, waiting = 0;
    for (let i = 0; i < MAX_CARS; i++) {       // (a road car above the count finishes its trip: it is drawn until it has left)
      const c = cars[i], rc = road.cars[i]; if (!rc.active) { hideCar(i); continue; }
      active++; if (rc.v < 0.1) waiting++;
      // audit: a vehicle born in this very step must be out of the camera's view (an independent test with THREE's frustum and the real positions, no margin; the road cars start 420 m out)
      if (rc.age <= Math.min(dt, 0.1) + ROAD_STEP + 1e-6) { sph.center.set(rc.x + carRoot.position.x, 1, rc.z + carRoot.position.z); sph.radius = rc.len / 2 + 0.5; if (viewFrustum.intersectsSphere(sph) && Math.hypot(sph.center.x - camera.position.x, sph.center.z - camera.position.z) < FOG_FAR + sph.radius) this.stats.popInView++; }
      if (!c.bus) { road.pose(i, alpha, roadPose); o3.position.set(roadPose.x, 0.04, roadPose.z); o3.rotation.set(0, Math.atan2(roadPose.hx, roadPose.hz), 0); o3.scale.set(1, 1, 1); o3.updateMatrix(); putCar(i, false, o3.matrix, rc.braking ? 1 : TAIL_OFF); continue; }
      // a bus of a line: placed from points on its path; the doors open while it stands at a halt
      const smp = roadSample(i, alpha), h = rc.line?.halts[rc.halt];
      smp(0, at); o3.position.set(at.x, 0.04, at.z); o3.rotation.set(0, Math.atan2(at.tx, at.tz), 0); o3.scale.set(1, 1, 1); o3.updateMatrix(); putCar(i, true, o3.matrix);
      const doorOpen = rc.dwell > 0 && rc.v < 0.6 && h ? Math.max(0, Math.min(1, rc.dwell / 0.4, (h.dur - rc.dwell) / 0.45)) : 0;
      if (fleet) placeBus(i, c, smp, rc.pa, doorOpen);
    }
    roadDebug?.update(alpha); this.onRoadStep?.(dt);
    this.stats.active = active; this.stats.waiting = waiting; flushCars();
  },
  update(dt) {
    if (this.mode === 'osm') { if (!road) lightsNow?.update(dt); return this.updateRoutes(dt); }       // (the lights step with the road simulation)
    fleet?.begin(); startCars();
    for (let i = 0; i < this.count; i++) {
      const c = cars[i];
      c.pos += c.sp * dt * c.lane; if (c.pos > LEN / 2) c.pos -= LEN; if (c.pos < -LEN / 2) c.pos += LEN;
      const side = c.road < 2 ? (c.road === 0 ? 1 : -1) : (c.road === 2 ? 1 : -1);
      const off = c.parked ? c.lane * 3.4 : c.lane * 2;
      if (c.road < 2) { o3.position.set(c.pos, 0, side * ROAD + off); o3.rotation.set(0, c.lane > 0 ? Math.PI / 2 : -Math.PI / 2, 0); }
      else { o3.position.set(side * ROAD - off, 0, c.pos); o3.rotation.set(0, c.lane > 0 ? 0 : Math.PI, 0); }
      o3.scale.set(1, 1, 1); o3.updateMatrix(); putCar(i, c.bus, o3.matrix);
      if (c.bus && fleet) {                                  // straight roads: the front axle 3 m ahead of the car's centre
        const hx = Math.sin(o3.rotation.y), hz = Math.cos(o3.rotation.y), X = o3.position.x + hx * 3, Z = o3.position.z + hz * 3;
        placeBus(i, c, (ds, out) => { out.x = X - hx * ds; out.z = Z - hz * ds; out.tx = hx; out.tz = hz; }, c.pos * c.lane);
      }
    }
    flushCars();
  },
};
traffic.setCount(34);

// ── sky life: a plane with a contrail, a hot-air balloon (birds: js/birds.ts) ──
for (let i = 0; i < 42; i++) rnd();   // the old wire birds drew 42 numbers here: keep the sequence, so the plane and the balloon stay where they were (birds: js/birds.ts)
const plane = new THREE.Mesh(mergeColored([[box(1.6, 1.6, 12, 0, 0, 0), 0xf2f2f2], [box(14, 0.25, 2.6, 0, 0, 0.5), 0xe0e0e0], [box(4.5, 0.2, 1.4, 0, 0.3, -5), 0xe0e0e0], [box(0.25, 2.4, 1.6, 0, 1.4, -5.2), 0xd63a3a]]), new THREE.MeshLambertMaterial({ vertexColors: true }));
const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
scene.add(plane, trail);
const flight = { t: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), dur: 40 };
function newFlight() {
  const a = rnd() * Math.PI * 2, y = 200 + rnd() * 80;
  flight.from.set(Math.cos(a) * 500, y, Math.sin(a) * 500); flight.to.set(-Math.cos(a + 0.4) * 500, y, -Math.sin(a + 0.4) * 500); flight.t = 0;
}
newFlight(); flight.t = 12;
const balloon = new THREE.Group();
{
  const [c, x] = canvas2d(256, 64); ['#e74c3c', '#f1c40f', '#3498db', '#ffffff'].forEach((col, i) => { for (let k = i; k < 16; k += 4) { x.fillStyle = col; x.fillRect(k * 16, 0, 16, 64); } });
  const env = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshStandardMaterial({ map: toTex(c), roughness: 0.7 })); env.scale.y = 1.2; env.position.y = 7;
  const basket = new THREE.Mesh(box(1.6, 1.2, 1.6, 0, 0.6, 0), new THREE.MeshStandardMaterial({ color: 0x8b5a2b }));
  const ropes = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.8, 1.2, -0.8, -2, 3.6, -2, 0.8, 1.2, -0.8, 2, 3.6, -2, -0.8, 1.2, 0.8, -2, 3.6, 2, 0.8, 1.2, 0.8, 2, 3.6, 2], 3)), new THREE.LineBasicMaterial({ color: 0x333333 }));
  balloon.add(env, basket, ropes); scene.add(balloon);
}

// ── atmosphere state, blended toward the current weather every frame ──
export const atm = {
  top: new THREE.Color(PHASES[0].top), bot: new THREE.Color(PHASES[0].bot), sunCol: new THREE.Color(PHASES[0].sunCol), cloud: new THREE.Color(0xffffff),
  sunDir: new THREE.Vector3(...PHASES[0].sunDir).normalize(), night: 0, sunI: 1.7, hemiI: 1, cover: 0.35, fogNear: 110, fogFar: 320,
  skySun: new THREE.Vector3(...PHASES[0].sunDir).normalize(), dusk: 0, grade: null as Grade | null,
};
const tc = new THREE.Color(), tv = new THREE.Vector3();
let clock = 0;
export const blockMats = new Map<string, THREE.MeshStandardMaterial[]>();
export const glowMats = sceneryMats;
/** S0010 02: how far the crane's fog distance is stretched (1 = like the scene, more = it fades sooner) and the far materials that ignore fog (fade by opacity). */
export const craneFog = { value: 1 };
/** S0010 03: how far the night has lit the far windows (0..1.4); baked-facades.ts turns the windows on one after the other as it rises. */
export const facGlow = { value: 0 };
export const farHazeMats: THREE.Material[] = [];

// Image-based light from the level's sky HDRI (set by level-scene.js). Three r160 has no scene-wide env intensity,
// so the standard materials are collected now and then and dimmed together as night falls.
const envMats = new Set<THREE.MeshStandardMaterial>(); let envScan = 0, envV = NaN;
export function setEnvironment(tex: THREE.Texture | null): void { scene.environment = tex; envScan = 0; }
function updateEnvIntensity(v: number): void {
  if (!scene.environment) return;
  let fresh = false;
  if (--envScan <= 0) {
    envScan = 60; envMats.clear(); fresh = true;
    scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) if ((x as THREE.MeshStandardMaterial).isMeshStandardMaterial) envMats.add(x as THREE.MeshStandardMaterial); });
  }
  if (!fresh && Math.abs(v - envV) < 0.0005) return;   // the night has not moved the light: the ~200 materials keep their value
  envV = v;
  for (const m of envMats) m.envMapIntensity = v * ((m.userData.envScale as number | undefined) ?? 1);
}

// Point the sun (and its shadow box) at the area around `focus`. The box is a square of half width `half` metres (the
// "shadow distance" setting; wider in a flight, see setFlightShadow), moved in whole shadow texels so the shadows do not swim
// while the camera follows the tower.
let flightShadow = false;
export function setFlightShadow(on: boolean): void { flightShadow = on; }
let farSight = 0;
/** S0028 03: 0..1, how far into a flight's far sight the camera is (the finale follows its own look). */
export function setFarSight(k: number): void { farSight = k; }
let boxHalf = 0;
let lookSpan = 0;   // S0021: in the finale the shadow boxes grow with the distance from the camera to what it looks at (m), so the whole city below has its long shadows
export function aimSun(focus: THREE.Vector3): void {
  const g = gfx();
  if (isCsmActive(settings.quality, g.shadowSize)) {
    const cfg = csmCascades(g, flightShadow, lookSpan);
    const half = cfg.half0;
    if (half !== boxHalf) {
      boxHalf = half; const c = sun.shadow.camera;
      Object.assign(c, { left: -half, right: half, top: half, bottom: -half, near: 1, far: cfg.far0 }); c.updateProjectionMatrix();
      sun.shadow.bias = cfg.bias0; sun.shadow.normalBias = cfg.normalBias0;
    }
    snapShadowCamera(sun, focus, atm.sunDir, half, cfg.dist0, CSM_MAP_SIZE);
    aimCsm(focus, atm.sunDir, cfg, flightShadow);
    return;
  }
  const half = Math.max(flightShadow ? flightShadowDist(g) : g.shadowDist, 0.8 * lookSpan);
  if (half !== boxHalf) {   // depth range: the light stands `dist` back along the sun direction; buildings stand up to ~150 m above the focus
    boxHalf = half; const dist = half + 100, c = sun.shadow.camera;
    Object.assign(c, { left: -half, right: half, top: half, bottom: -half, near: 1, far: dist + half + 40 }); c.updateProjectionMatrix();
    sun.shadow.bias = -0.0004 * 150 / c.far; sun.shadow.normalBias = 0.045;
  }
  snapShadowCamera(sun, focus, atm.sunDir, half, half + 100, g.shadowSize);
}
/** Renders Cascade 1 (mid) and Cascade 2 (far) shadow maps on High quality on their staggered cadence (`force`: both now); fast no-op when CSM is off. Called by post.ts right after renderer.info.reset(). */
export function renderCsm(cam: THREE.Camera = camera, force = false): void { renderCsmPasses(renderer, scene, cam, force); }
export { csmInfo };

// ── time of day ──
// Look of the light by "m", the hours of sun left before it sets (or since it rose): 0 = on the horizon. The hour
// of day comes from the level's arc (core/dayarc.js); sunrise 6:00, sunset 19:30 everywhere.
const SUNRISE = 6, SUNSET = 19.5;
type Key = { m: number; top: number; bot: number; cloud: number; sunCol: number; sun: number; hemi: number; night: number; dusk: number };
const drift = newDrift();   // eased wind and sky offset of the clouds (S0013 04)
if (typeof window !== 'undefined') (window as unknown as { __cloudDrift: unknown }).__cloudDrift = drift;   // for the cloud check (tests/browser/s13-04-clouds.mjs)
const KEYS: Key[] = [   // m, sky top, sky horizon, cloud, sun colour, sun, hemi, night (windows), dusk (warm glow)
  { m: 4.5, top: 0x2f86e0, bot: 0xc4e6ff, cloud: 0xffffff, sunCol: 0xfff3dc, sun: 1.7, hemi: 1.0, night: 0, dusk: 0 },
  { m: 2.2, top: 0x3f7fcc, bot: 0xf6dcb4, cloud: 0xfff0dc, sunCol: 0xffd9a0, sun: 1.55, hemi: 0.92, night: 0, dusk: 0.3 },
  { m: 0.7, top: 0x4b5f9a, bot: 0xf7a35e, cloud: 0xffb98a, sunCol: 0xff9d58, sun: 1.2, hemi: 0.78, night: 0.12, dusk: 0.85 },
  { m: 0, top: 0x4a4b86, bot: 0xe9795a, cloud: 0xd8838a, sunCol: 0xff7f4a, sun: 0.85, hemi: 0.66, night: 0.42, dusk: 1 },
  { m: -0.6, top: 0x24294f, bot: 0x8a5a7e, cloud: 0x5d5578, sunCol: 0x9fb2ff, sun: 0.35, hemi: 0.5, night: 0.85, dusk: 0.5 },
  { m: -1.3, top: 0x0b0f1c, bot: 0x2a3247, cloud: 0x2c3242, sunCol: 0x9fb2ff, sun: 0.25, hemi: 0.42, night: 1, dusk: 0 },
];
const tk = { top: new THREE.Color(), bot: new THREE.Color(), cloud: new THREE.Color(), sunCol: new THREE.Color(), a: new THREE.Color(), b: new THREE.Color() };
const base = { sun: 0, hemi: 0, night: 0, dusk: 0 };
const MOON = new THREE.Vector3(-0.4, 0.5, -0.7).normalize();
const sunTrue = new THREE.Vector3(), sunLight = new THREE.Vector3();
// The sun's place for an hour: it rises in the east (+x), crosses south, sets in the west; z stays behind the tower from the camera.
function timeOfDay(hour: number): number {
  const m = hour < (SUNRISE + SUNSET) / 2 ? hour - SUNRISE : SUNSET - hour;
  let i = 0; while (i < KEYS.length - 2 && m < KEYS[i + 1].m) i++;
  const a = KEYS[i], b = KEYS[i + 1], f = Math.min(1, Math.max(0, (m - a.m) / (b.m - a.m)));
  const w = f;
  tk.top.setHex(a.top).lerp(tk.a.setHex(b.top), w); tk.bot.setHex(a.bot).lerp(tk.b.setHex(b.bot), w);
  tk.cloud.setHex(a.cloud).lerp(tk.a.setHex(b.cloud), w); tk.sunCol.setHex(a.sunCol).lerp(tk.b.setHex(b.sunCol), w);
  for (const k of ['sun', 'hemi', 'night', 'dusk'] as const) base[k] = a[k] + (b[k] - a[k]) * w;
  const fr = Math.min(1, Math.max(0, (hour - SUNRISE) / (SUNSET - SUNRISE))), az = Math.PI * (1 - fr);
  const el = Math.sin(Math.PI * fr) * 0.85;
  sunTrue.set(Math.cos(az) * 0.9, el, -0.55).normalize();            // for the sky shader: reaches the horizon at sunset
  const day = Math.min(1, Math.max(0, (m + 0.4) / 0.9));             // 0 once the sun is down: moonlight takes over
  sunLight.set(sunTrue.x, Math.max(sunTrue.y, 0.24), sunTrue.z).normalize().lerp(MOON, 1 - day).normalize();   // never low: keeps the shadow frustum stable
  return m;
}
// Weather darkens and greys the time-of-day look; it does not replace it, so rain at dusk is a dark orange-grey dusk.
const WARM_SUN = new THREE.Color(1.0, 0.95, 0.86), WHITE = new THREE.Color(1, 1, 1);
const wx = { top: new THREE.Color(), bot: new THREE.Color(), cloud: new THREE.Color(), sunCol: new THREE.Color() };
const tgt = { top: new THREE.Color(), bot: new THREE.Color(), cloud: new THREE.Color(), sunCol: new THREE.Color(), sunI: 1, hemiI: 1, night: 0, dusk: 0 };
const DAY_NOW: { hour: number; grade: Grade | null } = { hour: 14.5, grade: null };
const WX_TAU = 3.2;
let farVis = 1;
// S0021: the finale look (js/finale-look.ts), blended in and out over the weather and the hour
let lookMix = 0, lookEnv = 1, lookExp = 1;
const lk = { sky: new THREE.Color(), ground: new THREE.Color(), mid: new THREE.Color(), sun: new THREE.Vector3(), buf: new THREE.Vector2() };
const HEMI_GROUND = new THREE.Color(0x4a5a3a), MOONLIT = new THREE.Color(0x8ea2d8);
const lerpLog = (cur: number, goal: number, k: number): number => {
  if (k >= 1) return goal;
  const a = Math.log(Math.max(1, cur)), b = Math.log(Math.max(1, goal));
  return Math.exp(a + (b - a) * k);
};

export function updateWorld(dt: number, ph: Weather, wind: { x: number; z: number }, focus: THREE.Vector3, flash: number, day: { hour: number; grade: Grade | null; look?: SkyLook } = DAY_NOW, instant = false): void {
  clock += dt;
  const cdt = Math.max(0, dt), L = day.look, tau = L ? WX_TAU * 0.4 : WX_TAU;   // the evening of the finale comes quickly: the camera leaves the roof after 3 s
  const k = instant ? 1 : 1 - Math.exp(-cdt / tau);
  const kSun = instant ? 1 : 1 - Math.exp(-cdt / (tau * 1.5));
  timeOfDay(day.hour);
  const o = Math.min(1, Math.max(0, (ph.cover - 0.6) / 0.3));   // how overcast the weather is
  const bright = 1 - 0.85 * base.night;                           // how much daylight is left to be grey
  const grey = (c: THREE.Color, w: THREE.Color, col: THREE.Color, lightK: number) => { c.copy(w).multiplyScalar(lightK); return c.lerp(col, 0.22); };
  wx.top.setHex(ph.top); wx.bot.setHex(ph.bot); wx.cloud.setHex(ph.cloud);
  tgt.top.copy(tk.top).lerp(grey(tc, wx.top, tk.top, bright), 0.85 * o);
  tgt.bot.copy(tk.bot).lerp(grey(tc, wx.bot, tk.bot, 0.35 + 0.65 * bright), 0.85 * o);
  tgt.cloud.copy(tk.cloud).lerp(grey(tc, wx.cloud, tk.cloud, 0.3 + 0.7 * bright), 0.9 * o);
  tgt.sunCol.copy(tk.sunCol); if (ph.sunCol !== undefined) tgt.sunCol.lerp(tc.setHex(ph.sunCol), 0.35 * o);
  tgt.sunI = base.sun * Math.min(1.2, Math.max(0.15, ph.sun / 1.7)) * (1 - 0.8 * o * (ph.kind === 'partly' ? 0.4 : 1)) * (1 - Math.min(1, Math.max(0, (ph.cover - 0.35) / 0.3)) * (1 - o) * (ph.kind === 'partly' ? 0 : 0.35));   // overcast, rain, storm and fog hide the sun; under a partly cloudy sky the sun stays and cloud shadows pass over the city (S0036, js/air-shader.ts; until then the light of the whole city went up and down every 14 s)
  tgt.hemiI = base.hemi * ph.hemi;
  tgt.night = Math.max(base.night, ph.night); tgt.dusk = base.dusk * (1 - 0.5 * o);
  if (ph.kind === 'fog') { const fl = 0.12 + 0.88 * bright; tgt.top.setHex(ph.top).multiplyScalar(fl); tgt.bot.setHex(ph.bot).multiplyScalar(fl); tgt.cloud.setHex(ph.cloud).multiplyScalar(fl); }   // fog is grey-white by day and a dim grey at night, lit by the lamps in it (S0036: it glowed like day at 22 h)
  if (ph.kind === 'sandstorm') { const fl = 0.3 + 0.7 * bright; tgt.top.lerp(tc.setHex(ph.top).multiplyScalar(fl), 0.8); tgt.bot.lerp(tc.setHex(ph.bot).multiplyScalar(0.8 * fl), 0.85); tgt.cloud.lerp(tc.setHex(ph.cloud).multiplyScalar(0.75 * fl), 0.85); }   // S0036: the sand has its own colour at every hour
  if (ph.kind === 'snow') {   // S0022: a blizzard shuts the sunset out: a cold, dim dusk with the lamps on, and a night the snow keeps a little brighter
    const fl = (1 - 0.78 * base.night) * (1 - 0.38 * base.dusk);
    tgt.top.lerp(tc.setHex(ph.top).multiplyScalar(fl), 0.82); tgt.bot.lerp(tc.setHex(ph.bot).multiplyScalar(fl), 0.82); tgt.cloud.lerp(tc.setHex(ph.cloud).multiplyScalar(fl), 0.82); tgt.sunCol.lerp(tc.setHex(ph.sunCol), 0.7);
    tgt.night = Math.min(1, tgt.night + 0.4 * base.dusk); tgt.hemiI *= 1 + 0.45 * base.night; tgt.dusk *= 0.4;
  }
  if (L) {
    tgt.top.setHex(L.top); tgt.bot.setHex(L.warm).lerp(tc.setHex(L.cool), 0.5); tgt.cloud.setHex(L.cloud); tgt.sunCol.setHex(L.sunCol);
    tgt.sunI = L.sun; tgt.hemiI = L.hemi; tgt.night = L.night; tgt.dusk = L.dusk;
    const b = L.sunAt[0] * Math.PI / 180, e = L.sunAt[1] * Math.PI / 180;
    lk.sun.set(Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e)); sunLight.copy(lk.sun); sunTrue.copy(lk.sun);
    const kc = lookMix < 0.001 ? 1 : k;
    hazeU.uHzWarm.value.lerp(tc.setHex(L.warm), kc); hazeU.uHzCool.value.lerp(tc.setHex(L.cool), kc); lk.mid.lerp(tc.setHex(L.mid), kc);
    lk.sky.lerp(tc.setHex(L.skyFill), kc); lk.ground.lerp(tc.setHex(L.groundFill), kc); hazeU.uHzAir.value.set(...L.air); lookEnv = L.env; lookExp = L.exposure;
  }
  lookMix += ((L ? 1 : 0) - lookMix) * k; if (!L && lookMix < 0.002) lookMix = 0;
  hazeU.uHzReach.value = 1 + (FAR_SIGHT.haze - 1) * Math.max(farSight, lookMix);
  hazeU.uHzLook.value = lookMix; lookSpan = L ? camera.position.distanceTo(focus) : 0;
  if (lookMix > 0) aimHaze(camera, renderer.getDrawingBufferSize(lk.buf).x, lk.buf.y, atm.skySun);
  atm.top.lerp(tgt.top, k); atm.bot.lerp(tgt.bot, k); atm.sunCol.lerp(tgt.sunCol, k); atm.cloud.lerp(tgt.cloud, k);
  if (instant) { atm.sunDir.copy(sunLight); atm.skySun.copy(sunTrue); }
  else { atm.sunDir.lerp(sunLight, kSun).normalize(); atm.skySun.lerp(sunTrue, kSun).normalize(); }
  atm.night += (tgt.night - atm.night) * k; atm.sunI += (tgt.sunI - atm.sunI) * k; atm.hemiI += (tgt.hemiI - atm.hemiI) * k; atm.cover += ((L ? L.cover : ph.cover) - atm.cover) * k;
  atm.dusk += (tgt.dusk - atm.dusk) * k; atm.grade = day.grade;
  const duskFog = 1 - 0.3 * tgt.dusk;   // low sun, hazier air
  const baseFogNear = ph.fog[0] * duskFog, baseFogFar = ph.fog[1] * duskFog;
  // Compute final target fog first (with realRings clear expansion and comfortable Snow visibility) and damp in log-space so there is never a fog cliff.
  const fogK = realRings ? Math.min(1, Math.max(0, (ph.fog[1] - 200) / 100)) : 0;
  let tgtFogNear = baseFogNear * (1 + 1.4 * fogK);
  let tgtFogFar = baseFogFar * (1 + 4.5 * fogK);
  if (ph.kind === 'snow') {
    tgtFogNear = Math.max(tgtFogNear, (realRings ? 95 : 80) * duskFog);
    tgtFogFar = Math.max(tgtFogFar, (realRings ? 420 : 280) * duskFog);
  }
  atm.fogNear = lerpLog(atm.fogNear, tgtFogNear, k);
  atm.fogFar = lerpLog(atm.fogFar, tgtFogFar, k);
  renderer.toneMappingExposure = (1.05 - 0.1 * atm.night + 0.05 * atm.dusk) * (1 - lookMix) + lookExp * lookMix;
  const u = skyMat.uniforms;
  u.top.value.copy(atm.top); u.bot.value.copy(atm.bot); u.cloudCol.value.copy(atm.cloud); u.sunCol.value.copy(atm.sunCol); u.sunDir.value.copy(atm.skySun);
  stepDrift(drift, wind, dt); u.drift.value.set(drift.ox, drift.oz); u.cover.value = atm.cover; u.night.value = atm.night; u.mid.value.copy(lk.mid);
  sky.position.copy(camera.position);
  const fog = scene.fog as THREE.Fog;   // set at the top of this file
  fog.color.copy(atm.bot);
  const bz = stormU.uBz.value, F = SNOWFALL.fog;   // S0022: in a blizzard the haze thickens with every gust and opens in the lulls
  const up = Math.min(1, Math.max(0, (camera.position.y - 80) / 240)), high = 1 + 3.2 * bz.x * up * up * (3 - 2 * up);   // from high over the city (flights, the finale) one still looks down through it
  fog.near = high * atm.fogNear * (1 + bz.x * (F.lull[0] + (F.gust[0] - F.lull[0]) * bz.y - 1)); fog.far = high * atm.fogFar * (1 + bz.x * (F.lull[1] + (F.gust[1] - F.lull[1]) * bz.y - 1));
  u.murk.value = hazeMurk(fog.far);
  const shut = Math.min(1, Math.max(0, (atm.cover - 0.7) / 0.13)); u.shut.value = shut * shut * (3 - 2 * shut) * (1 - bz.x) * (1 - lookMix);   // S0036: overcast, drizzle, rain, storm and fog close the deck (the blizzard has its own lid)
  // warmer, more contrasted sun and a bluer fill: shadows pick up the sky colour instead of just going grey
  sun.color.copy(atm.sunCol).multiply(WARM_SUN); sun.intensity = atm.sunI * 1.15; hemi.intensity = (atm.hemiI + flash * 2.5) * (scene.environment ? 0.5 : 0.9);
  hemi.color.copy(atm.top).lerp(WHITE, 0.65).lerp(lk.sky, lookMix); hemi.groundColor.copy(HEMI_GROUND).lerp(lk.ground, lookMix);
  updateEnvIntensity((1 - 0.85 * atm.night) * 0.35 * (1 - lookMix) + lookEnv * lookMix);
  aimSun(focus);
  cloudMat.color.copy(atm.cloud).lerp(WHITE, 0.8 * (1 - atm.night)); cloudMat.emissive.copy(atm.cloud).lerp(WHITE, 0.5 * (1 - atm.night)).multiplyScalar(0.5 - 0.28 * atm.night).lerp(tc.copy(atm.bot).lerp(MOONLIT, 0.12).multiplyScalar(1.12), Math.min(1, atm.night * 1.2));   // self-lit so dusk and rain do not turn the puffs into black blobs; at night a little brighter than the sky behind them (S0036: they were black)
  // hills ignore fog, so fade them into the horizon colour at night and in fog instead of letting them turn into black cut-outs
  hillMat.color.setHex(0x5f8f6e).lerp(atm.bot, Math.min(0.94, 0.5 + 0.42 * atm.night + 0.45 * Math.max(0, 1 - atm.fogFar / 220)));
  const tgtFarVis = Math.min(1, Math.max(0, (baseFogFar - 150) / 100));   // S0010 02: rain, snow, storm and fog swallow the horizon and the far towers
  farVis += (tgtFarVis - farVis) * k;
  hillMat.opacity = farVis; hillMat.visible = farVis > 0.02;
  for (const m of farHazeMats) { m.opacity = farVis; m.visible = farVis > 0.02; }
  const tgtCraneFog = ph.kind === 'fog' || ph.kind === 'sandstorm' ? 1.35
    : ph.kind === 'snow' ? 1.08
    : 1 + 0.2 * Math.min(1, Math.max(0, (260 - ph.fog[1]) / 140));
  craneFog.value += (tgtCraneFog - craneFog.value) * k;   // keep the crane crisp and readable in snow; slightly hazier only in thick fog
  hillMat.emissive.copy(atm.bot).multiplyScalar(0.3 + 0.65 * atm.night);   // self-lit toward the fog colour so they stay visible but soft in the dark
  const glow = Math.min(1.4, atm.night * 1.4); facGlow.value = glow;
  for (const arr of blockMats.values()) arr[0].emissiveIntensity = arr[0].userData.gold ? 0.25 + glow : glow;
  for (const m of sceneryMats) m.emissiveIntensity = ((m.userData.dayGlow as number | undefined) ?? 0) + glow;
  for (const m of winterLights) m.emissiveIntensity = glow * 1.6;
  for (const m of xmasLights.stall) m.emissiveIntensity = glow * CHRISTMAS.glow.stall;
  for (const m of xmasLights.tree) m.emissiveIntensity = glow * CHRISTMAS.glow.tree;
  lampHeadMat.emissiveIntensity = atm.night * 2.5; poolMat.opacity = atm.night * 0.55;

  for (const c of clouds) {    // S0013 04: the eased wind moves them, and they are shrunk to nothing before the wrap (edgeFade), so none pops to the other side
    const v = puffVelocity(drift, c.sp); c.p.x = wrapCoord(c.p.x + v.x * dt); c.p.z = wrapCoord(c.p.z + v.z * dt);
  }
  // Under a closed cloud deck (overcast, rain, storm: cover over about 0.8) the sky shader is the cloud; single puffs below it read as dark blobs, so they shrink away.
  const deckFade = 1 - Math.min(1, Math.max(0, (atm.cover - 0.7) / 0.1));   // S0036: gone at 0.8 (they stayed as small dark blobs under drizzle and rain, cover 0.85)
  cloudMesh.visible = deckFade > 0.001 && atm.cover > 0.1;   // every puff is shrunk to nothing: skip the 240 matrices and the draw
  if (cloudMesh.visible) clouds.forEach((c, i) => c.puffs.forEach((p, j) => {
    o3.position.set(c.p.x + p.x, c.p.y + p.y, c.p.z + p.z); o3.rotation.set(0, 0, 0); const cv = Math.min(1, Math.max(0, (atm.cover - 0.1) * 1.3 * clouds.length - i)) * edgeFade(c.p.x, c.p.z) * deckFade; o3.scale.set(p.s * cv, p.s * 0.72 * cv, p.s * cv); o3.updateMatrix();   // more cover, more clouds (S0006 13); (the call was inside this comment from S0006 13 on, so the puffs sat at a stale matrix: S0013 04)
    cloudMesh.setMatrixAt(i * PUFFS + j, o3.matrix);
  }));
  if (cloudMesh.visible) cloudMesh.instanceMatrix.needsUpdate = true;
  traffic.update(dt);
  const tl = Math.floor(clock / 3);
  for (const t of tlights) t.bulbs.forEach((b, i) => { b.visible = ((tl + t.phase) % 3) === i; });
  updateBirds(dt, clock, scene, camera, atm.night);
  flight.t += dt; if (flight.t > flight.dur) newFlight();
  const fk = flight.t / flight.dur;
  plane.position.lerpVectors(flight.from, flight.to, fk); plane.lookAt(flight.to);
  const tl2 = Math.min(fk, 0.35) * flight.from.distanceTo(flight.to);
  trail.position.copy(plane.position); trail.lookAt(flight.to); trail.scale.set(1, 1, tl2);
  balloon.position.set(Math.cos(clock * 0.012) * 140, 70 + Math.sin(clock * 0.05) * 12 + 170 * bz.x, Math.sin(clock * 0.012) * 140);
  updateSleigh(dt, clock, atm.night, camera.position, scene, balloon);
}
