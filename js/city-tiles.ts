/*
 * File:    js/city-tiles.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Streaming of the detailed city corridor between the plots.
 */
// S0016: the detailed city corridor of Kosice. The story zone (Terasa, the Business centre, Kulturpark, Juzna trieda, the Cathedral and the streets between them) is drawn
// with the plots' own road system: carriageways, junction fills, sidewalks, kerbs, zebras, stop lines, lane paint, track beds and rails, bike lanes, car parks, squares,
// lawns and water, and the real building footprints with the baked facades and roofs of the near ring. The data is planned offline, tile by tile, by the same code as a
// plot (scripts/corridor-bake.mjs -> assets/levels/kosice/corridor/); this module only turns it into meshes. Pure parts: js/core/city-tiles.ts.
// How it runs:
//   - The meshes are built once per session in the city frame (one group per chunk of 2 x 2 tiles, a few meshes per material) and kept for every plot scene:
//     the relief is laid on in the vertex shader from the elevation map (the same bilinear lookup and flattening as `terrainY` of js/far-ring.ts), so a plot
//     change only moves the root and sets a few uniforms.
//   - The near ring of the plot on screen owns its square: the corridor's ground layers discard their fragments inside it, the houses of the corridor that the
//     near ring draws (any corner inside the square) fold away, and the near ring's ground layers are cut at its square (`clipNear`).
//   - Where a chunk is shown, its far-city houses (folded away in their vertex shader) and the far terrain and river under it are hidden; where it is not, they stand.
//   - Building runs in the background at a few milliseconds a frame, nearest chunk first; a flight or the finale waits behind its loader (`ensure`) until every
//     chunk it can see is built and uploaded. Chunks show within the view distance of the camera (every built chunk in the finale); kerbs, paint and rails
//     only within the detail distance.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY_TILES } from './config.js';
import { farReach } from './core/far-sight.js';
import { settings } from './settings.js';
import { scene, glowMats } from './world.js';
import { cityById } from './levels.js';
import { GRID, chunkAt, chunkBox, chunkCount, chunkTiles, boxDist, chunksNear, clipTris, gridSlice } from './core/city-tiles.js';
import type { Tris } from './core/city-tiles.js';
import type { Box4 } from './core/geometry2d.js';
import { offsetLine, pointInRing, ringArea, ringBox, unpackRing } from './core/geometry2d.js';
import {
  Builder, fillPoly, ribbon, stripe, layerMat, tile, pitchedRoof, rectAxis, hash, LAYER, BIAS,
  OLD_PALETTE, ROOF_COLORS, MID_PALETTE, BK_PALETTE, BK_ROOF, RS_PALETTE, RS_CLAD, OF_PALETTE, OF_FIN, groundTex, squareTex, settsTex,
  FILL_GROW, COURT_TILE, courtMat,
} from './near-ring.js';
import { keepRailWidth, trackRailHeight } from './rail-width.js';
import { RAIL } from './core/rail-width.js';
import { PANEL_SCHEMES } from './house-kit.js';
import { FacadeBuilder, addFacadeWall, facadesReady } from './baked-facades.js';
import type { FacadeStyle } from './baked-facades.js';
import { roofWings } from './core/roof-wings.js';
import { membraneMaterial, tileMaterial } from './roof-props.js';
import { lawnMaterial, earthMaterial, lawnOnEarth } from './ground-life.js';
import { MOW } from './core/ground-plan.js';
import { surface } from './surfaces.js';
import { sidewalkTex, STOREY_H } from './textures.js';
import { BED_GRASS, BED_PAVED, BED_WALK } from './trams.js';
import { beginCorridorFarCity } from './far-ring.js';
import type { LevelAssets, Pt2 } from './types.js';
import { drawRange, setFinaleRanges } from './draw-ranges.js';
import { setFinaleBatches } from './low-batch.js';
import { CityFurniture } from './city-furniture.js';
import type { FurnitureFile } from './city-furniture.js';

const BASE = 'assets/levels/kosice/corridor/';
const UP = [0, 1, 0];
const BED_W = 3.2, GAUGE = 1.435;
const MARK = new THREE.Color(0xf2efe6), BAY_MARK = new THREE.Color(0xe6e3d8), KERB = new THREE.Color(0xa9a69e), KERB_TOP = new THREE.Color(0xb7b4ab), CURB = new THREE.Color(0xb9b4a8);
const BIKE = new THREE.Color(0xa8483c), STEEL = new THREE.Color(0x8a8d92);
// Low: flat colours of the street layers (the near ring's materials without their maps), the tints of lawn and water on the earth texture
const ROAD_C = new THREE.Color(0x2b2d31), PATH_C = new THREE.Color(0x8f8a80), SQUARE_C = new THREE.Color(0xbdb9b0), SETTS_C = new THREE.Color(0x8e8b85), COURT_C = new THREE.Color(0xbfbcb2), LAWN_C = new THREE.Color(0x6a8a45);
// how short the lawns of the tiles are kept, by their kind in the tile (0 park, 1 pitch, 2 wood; scripts/corridor-bake.mjs), as a colour until the mesh is cut: the mown strips of the near ring go on
const MOWN = [MOW.park, MOW.pitch, MOW.wood].map((v) => new THREE.Color(v, v, v));
const LAWN_TINT = new THREE.Color(0.66, 1.08, 0.62), WATER_TINT = new THREE.Color(0.42, 0.92, 1.47);
const SETTS = new THREE.Color(0x8a847a), OLD_STEEL = new THREE.Color(0x7d6652), WHITE = new THREE.Color(0xffffff), GARAGE = new THREE.Color(0xb3aea2), DARK_ROOF = new THREE.Color(0x5b5955);

// ── baked data (scripts/corridor-bake.mjs): coordinates in 1/q m from the tile's north-west corner ──
interface Bld { p: number[]; m: number; h?: number; lv?: number; a?: boolean | number; k?: string; st?: string }
interface TileData {
  v: number; q: number; i: number; j: number; box: Box4;
  car: number[][]; paths: number[][]; over: number[][]; beds: number[][]; bikes: number[][]; rails: number[][]; old: number[][];
  fills: number[][]; corners: number[][]; lots: number[][]; bays: number[][]; lotCorners: number[][]; bedFills: number[][]; grassFills: number[][]; patches: number[][]; water: number[][]; paved: number[][]; courts?: number[][]; cut?: number[][]; parks: number[][];
  kerbs: number[][]; curbs: number[][]; paint: number[]; bld: Bld[]; trees: number[]; lamps: number[];
}
interface Index { v: number; q: number; plots: { id: string; x: number; z: number }[]; plotHalf: number; tiles: { i: number; j: number; file: string }[] }

// ── the relief in the vertex shader, the plot square and the folded houses: uniforms shared by every corridor material ──
const U = {
  uCtDem: { value: null as THREE.Texture | null },
  uCtDemInfo: { value: new THREE.Vector4(512, 7000, 2 * 7000 / 512, 0) },
  uCtFlat: { value: new THREE.Vector3(0, 0, 213) },               // city x, z of the plot on screen, its elevation
  uCtHalf: { value: 0 },                                           // half size of the square its near ring owns (0: none)
  uCtBit: { value: 0 },                                            // its bit in the plot mask of a house (0: none)
  uCtMask: { value: null as THREE.Texture | null },                // per tile: 1 where a chunk is shown (the far terrain and river are hidden there)
  uCtGrid: { value: new THREE.Vector4(GRID.x0, GRID.z0, GRID.tile, GRID.nx) },
  uCtGridN: { value: GRID.nz },
  uCtShown: { value: new Array<number>(32).fill(0) },              // per chunk: 1 where it is shown (the far city's houses there fold away)
};
const DRAPE_VS = `
uniform sampler2D uCtDem; uniform vec4 uCtDemInfo; uniform vec3 uCtFlat; uniform float uCtBit;
varying vec2 vCtCity;
float ctDem(vec2 p) {
  float n = uCtDemInfo.x, c = uCtDemInfo.z;
  float u = clamp((p.x + uCtDemInfo.y) / c - 0.5, 0.0, n - 1.001), v = clamp((p.y + uCtDemInfo.y) / c - 0.5, 0.0, n - 1.001);
  ivec2 ij = ivec2(floor(u), floor(v)); float fx = u - floor(u), fz = v - floor(v);
  float a = texelFetch(uCtDem, ij, 0).r, b = texelFetch(uCtDem, ij + ivec2(1, 0), 0).r, e = texelFetch(uCtDem, ij + ivec2(0, 1), 0).r, f = texelFetch(uCtDem, ij + ivec2(1, 1), 0).r;
  return a + (b - a) * fx + (e - a) * fz + (a - b - e + f) * fx * fz;
}
`;
/** A corridor material: the relief from the elevation map laid on every vertex; `ground` layers leave the plot square to its near ring, houses (`plot` mask attribute)
 *  fold away when the near ring draws them; `skirt`: the skirts of the ground fold away where the chunk beside them shows (seen from above they lie on the border itself, and the
 *  depth bias, which grows with the slope, drew them over it as a thin dark line, S0041); `uv`: metres per uv unit of the material, so its pattern lines up with the near ring's (plot frame) in every scene. */
function drape<M extends THREE.Material>(m: M, o: { ground: boolean; uv?: number; key: string; fold?: boolean; skirt?: boolean }): M {
  const prev = m.onBeforeCompile, uv = { value: new THREE.Vector2() };
  m.userData.ctUv = { uv, scale: o.uv ?? 0 };
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, U, { uCtUv: uv });
    // fold: the far city's fold (foldFar) may already have declared uCtShown in a material this one was copied from (the baked facades)
    const fold = o.fold ? `\nattribute float aCtGrp;${sh.vertexShader.includes('uniform float uCtShown[32]') ? '' : ' uniform float uCtShown[32];'}` : '';
    let vs = sh.vertexShader.replace('#include <common>', `#include <common>\n${DRAPE_VS}${o.ground ? '' : 'attribute float aCtPlot;'}${fold}${o.skirt ? '\nuniform sampler2D uCtMask; uniform vec4 uCtGrid; uniform float uCtGridN;' : ''}\nuniform vec2 uCtUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCtCity = position.xz;
        ${o.fold ? 'bool ctGone = aCtGrp > 0.5 && uCtShown[int(aCtGrp - 0.5)] < 0.5;\n        if (!ctGone)' : ''} transformed.y += (ctDem(position.xz) - uCtFlat.z) * smoothstep(330.0, 1100.0, distance(position.xz, uCtFlat.xy));
        ${o.ground ? '' : 'if (uCtBit > 0.5 && mod(floor(aCtPlot / uCtBit), 2.0) > 0.5) transformed = vec3(uCtFlat.x, -9999.0, uCtFlat.y);'}
        ${o.skirt ? `if (normal.y < 0.5) {
          ivec2 t = ivec2(floor((position.xz + normal.xz - uCtGrid.xy) / uCtGrid.z));
          if (t.x >= 0 && t.y >= 0 && float(t.x) < uCtGrid.w && float(t.y) < uCtGridN && texelFetch(uCtMask, t, 0).r > 0.5) transformed = vec3(uCtFlat.x, -9999.0, uCtFlat.y);
        }` : ''}
        ${o.fold ? 'if (ctGone) transformed = vec3(uCtFlat.x, -9999.0, uCtFlat.y);' : ''}`);
    if (o.uv) vs = vs.replace('#include <uv_vertex>', THREE.ShaderChunk.uv_vertex.replace(/vec3\( (\w+_UV), 1 \)/g, 'vec3( $1 + uCtUv, 1 )'));
    sh.vertexShader = vs;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCtCity;\nuniform vec3 uCtFlat; uniform float uCtHalf;')
      .replace('void main() {', o.ground ? 'void main() {\n  if (abs(vCtCity.x - uCtFlat.x) < uCtHalf && abs(vCtCity.y - uCtFlat.y) < uCtHalf) discard;' : 'void main() {');
  };
  if (o.fold) (m as unknown as { defaultAttributeValues: Record<string, number[]> }).defaultAttributeValues = { ...((m as unknown as { defaultAttributeValues?: Record<string, number[]> }).defaultAttributeValues ?? {}), aCtGrp: [0] };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|ct-${o.key}${o.fold ? '-fold' : ''}`;
  return m;
}
/** S0040: the red cycle lanes lie in the mesh of the track beds (one draw call less for every chunk than a mesh of their own); under snow they are ploughed as the streets are (js/weather-look.ts,
 *  mode `road`: wet and dark, a few slush patches), and the beds beside them stay white. */
function ploughRed<M extends THREE.Material>(m: M): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
      if (uSnow > 0.001 && vColor.r > 2.0 * vColor.g) {
        vec2 ctQ = (uInvView * vec4(-vViewPosition, 1.0)).xz; float ctS = clamp(uSnow, 0.0, 1.0);
        wxCov = ctS * 0.5 * smoothstep(0.72, 0.95, wxN(ctQ * 0.09) * 0.55 + wxN(ctQ * 0.35) * 0.45);
        diffuseColor.rgb = mix(diffuse * vColor.rgb * (1.0 - 0.2 * uWet - 0.3 * ctS), vec3(0.68, 0.72, 0.79), wxCov);
      }`);
  };
  return m;
}
/** The far terrain and the river under a shown chunk are hidden (the chunk has its own ground and water); inside the plot square they stay. */
function hideUnder(m: THREE.Material): void {
  if (m.userData.ctHide) return;
  m.userData.ctHide = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCtW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCtW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCtW; uniform sampler2D uCtMask; uniform vec4 uCtGrid; uniform float uCtGridN; uniform vec3 uCtFlat; uniform float uCtHalf;')
      .replace('void main() {', `void main() {
        { vec2 c = vCtW + uCtFlat.xy; ivec2 t = ivec2(floor((c - uCtGrid.xy) / uCtGrid.z));
          if (t.x >= 0 && t.y >= 0 && float(t.x) < uCtGrid.w && float(t.y) < uCtGridN && texelFetch(uCtMask, t, 0).r > 0.5 && !(abs(c.x - uCtFlat.x) < uCtHalf && abs(c.y - uCtFlat.y) < uCtHalf)) discard; }`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|ct-hide`;
  m.needsUpdate = true;
}

// The far city's houses of a chunk fold away (to one point outside the view) while the chunk shows: the bucket meshes of the far city are merged back into its
// two meshes with the chunk of each house (+1; 0 = outside the zone, the default of meshes without the attribute) as a vertex attribute, so it stays 2 draw calls
function foldFar(m: THREE.Material): void {
  if (m.userData.ctFold) return;
  m.userData.ctFold = true;
  (m as unknown as { defaultAttributeValues: Record<string, number[]> }).defaultAttributeValues = { ...((m as unknown as { defaultAttributeValues?: Record<string, number[]> }).defaultAttributeValues ?? {}), aCtChunk: [0, 0] };
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCtChunk; uniform float uCtShown[32];')
      .replace('#include <project_vertex>', '#include <project_vertex>\nif (aCtChunk.x > 0.5 && uCtShown[int(aCtChunk.x - 0.5)] > 0.5) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);');
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|ct-fold`;
  m.needsUpdate = true;
}
function mergeFar(group: THREE.Object3D, proxies: Map<number, THREE.Mesh[]>): void {
  for (const kind of ['facades', 'plain']) {
    const parts: { m: THREE.Mesh; c: number }[] = [];
    const main = group.getObjectByName(`city-flight-${kind}`) as THREE.Mesh | undefined;
    if (main) parts.push({ m: main, c: 0 });
    for (const [bk, list] of proxies) for (const m of list) if (m.name.startsWith(`city-flight-corridor-${kind}-`)) parts.push({ m, c: bk + 1 });
    if (!parts.length) continue;
    const geos = parts.map(({ m, c }) => { const g = m.geometry; const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let k = 0; k < n; k++) a[2 * k] = c; g.setAttribute('aCtChunk', new THREE.BufferAttribute(a, 2)); return g; });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const host = parts[0].m;
    for (const { m } of parts) { m.geometry.dispose(); if (m !== host) m.removeFromParent(); }
    host.geometry = merged; host.name = `city-flight-${kind}`; host.visible = true; host.frustumCulled = false;
    foldFar(host.material as THREE.Material);
  }
}

// ── the long shadows of the finale (S0021) ──
// In play the shadow boxes reach at most 280 m and the corridor casts nothing. In the finale they reach over the whole city (js/csm.ts, `span`), so its houses, the far city
// and the far trees cast, and the far ground takes, shadows for that time. A shadow pass draws depth with a material of its own: it needs the same relief and folding.
const depthMat = (): THREE.MeshDepthMaterial => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
let houseDepth: THREE.Material | null = null, farDepth: THREE.Material | null = null;
const castDepth = (): { house: THREE.Material; far: THREE.Material } => {
  if (!houseDepth) houseDepth = drape(depthMat(), { ground: false, key: 'depth' });
  if (!farDepth) { farDepth = depthMat(); foldFar(farDepth); }
  return { house: houseDepth, far: farDepth };
};
const CASTS = new Set(['ct-facades', 'ct-tiles']);   // not the flat roofs: light through a flat-roofed house always leaves by a wall, and the walls cast
let longShadows = false, longFar: THREE.Object3D[] = [];
function setLongShadows(on: boolean): void {
  longShadows = on;
  const D = on ? castDepth() : null;
  for (const ch of chunks.values()) for (const m of ch.base) if (CASTS.has(m.name)) { m.castShadow = on; if (D) m.customDepthMaterial = D.house; }
  if (on) {
    longFar = [];
    farRoot?.traverse((o) => { if (/^(terrain|city-flight-|far-trees)/.test(o.name)) longFar.push(o); });
  }
  for (const o of longFar) {
    o.receiveShadow = on;
    if (/^terrain/.test(o.name)) continue;
    o.castShadow = on; if (D && /^city-flight-/.test(o.name)) o.customDepthMaterial = D.far;
  }
  if (!on) longFar = [];
}

// ── materials: the near ring's, with the drape ──
interface Mats {
  earth: THREE.Material; lawn: THREE.Material; court: THREE.Material; square: THREE.Material; setts: THREE.Material; water: THREE.Material; road: THREE.Material; lot: THREE.Material;
  path: THREE.Material; bed: THREE.Material; mark: THREE.Material; facade: THREE.Material | null; tiles: THREE.Material; flats: THREE.Material;
  groundLow: THREE.Material; streetsLow: THREE.Material; roofsLow: THREE.Material;
}
let mats: Mats | null = null;
function makeMats(kit: LevelAssets): Mats {
  const facade = facadeMaterial();
  return {
    earth: drape(earthMaterial(layerMat(tile(groundTex), 'urban', { color: 0xffffff, roughness: 1, ...surface('cobble', 6, 1.1) })), { ground: true, uv: 12, key: 'earth', skirt: true }),
    lawn: drape(lawnMaterial(BIAS.park), { ground: true, uv: 2.6, key: 'lawn' }),
    court: drape(courtMat(), { ground: true, uv: COURT_TILE, key: 'court' }),
    square: drape(layerMat(squareTex(), 'square', { color: 0xffffff, ...surface('plaster', 4, 0.35) }), { ground: true, uv: 4, key: 'square' }),
    setts: drape(layerMat(settsTex(), 'square', { color: 0xffffff, roughness: 0.95 }), { ground: true, uv: 4, key: 'setts' }),
    water: drape(layerMat(null, 'water', { color: 0x3b79a8, roughness: 0.15, metalness: 0.1 }), { ground: true, key: 'water' }),
    road: drape(layerMat(null, 'road', { color: 0x2b2d31, ...surface('asphalt', 3, 0.9) }), { ground: true, uv: 9, key: 'road' }),
    lot: drape(layerMat(null, 'lot', { color: 0x2b2d31, ...surface('asphalt', 3, 0.9) }), { ground: true, uv: 9, key: 'lot' }),
    path: drape(layerMat(tile(sidewalkTex), 'path', { color: 0x9b968c, ...surface('cobble', 1.5, 1.1) }), { ground: true, uv: 3, key: 'path' }),
    bed: drape(ploughRed(layerMat(null, 'bed', { vertexColors: true, roughness: 1 })), { ground: true, key: 'bed' }),
    mark: drape(keepRailWidth(layerMat(null, 'mark', { vertexColors: true, roughness: 0.85 })), { ground: true, key: 'mark' }),
    facade: facade && drape(facade, { ground: false, key: 'facade', fold: settings.quality === 'low' }),
    tiles: drape(tileMaterial(kit) ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0xb4573c }), { ground: false, key: 'tiles' }),
    flats: drape(membraneMaterial(kit) ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, color: 0xd8d6d0 }), { ground: false, key: 'flats' }),
    groundLow: drape(lawnOnEarth(earthMaterial(layerMat(tile(groundTex), 'urban', { color: 0xffffff, vertexColors: true, roughness: 1 })), LAWN_TINT, MOW.park), { ground: true, uv: 12, key: 'ground-low', fold: true, skirt: true }),
    streetsLow: drape(layerMat(null, 'road', { vertexColors: true, roughness: 0.95 }), { ground: true, key: 'streets-low', fold: true }),
    roofsLow: drape(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { ground: false, key: 'roofs-low', fold: true }),
  };
}
// the baked-facade material of js/baked-facades.ts, copied so the drape does not reach the near ring's and the far city's facades
function facadeMaterial(): THREE.MeshStandardMaterial | null {
  const probe = new FacadeBuilder();
  probe.quad(0, 0, 1, 0, 0, 1, 3, 0, 3.4, 'mid_ground', 1, 0, WHITE, WHITE, 0);
  const g = new THREE.Group(), m = probe.mesh(g); if (!m) return null;
  const src = m.material as THREE.MeshStandardMaterial, ud = src.userData; src.userData = {};
  const copy = src.clone(); src.userData = ud; copy.userData = {};
  copy.onBeforeCompile = src.onBeforeCompile;
  copy.customProgramCacheKey = src.customProgramCacheKey;
  m.geometry.dispose();
  glowMats.push(copy);
  return copy;
}

// ── state ──
interface Chunk { c: number; group: THREE.Group; base: THREE.Mesh[]; detail: THREE.Mesh[]; shown: boolean; detailOn: boolean; tris: number; ms: number }
interface FarProxies { merged: boolean }
let index: Index | null = null, indexP: Promise<Index | null> | null = null;
const tileData = new Map<string, Promise<TileData | null>>();
const chunks = new Map<number, Chunk>();
let building: { c: number; gen: Generator<void, Chunk | null> } | null = null, loading: number | null = null;
let root: THREE.Group | null = null, active = false, kitRef: LevelAssets | null = null, demRef: unknown = null;
let off: Pt2 = { x: 0, z: 0 }, far: FarProxies | null = null;
let farRoot: THREE.Object3D | null = null;
const farByGroup = new WeakMap<THREE.Object3D, FarProxies>();
let maskTex: THREE.DataTexture | null = null;
const warmQueue: THREE.Mesh[] = [], warmed: THREE.Mesh[] = [];
// S0015 05 (Low draw calls): once every chunk of a block of LOW_GROUP x LOW_GROUP chunks is built, their meshes are merged per material into one mesh each
// (`aCtGrp`: the chunk + 1 of a vertex; the vertices of a chunk that is not shown fold away in the shader). A flight sees a handful of these instead of 4 meshes a chunk.
const LOW_GROUP = 3;
interface Group { k: number; node: THREE.Group; meshes: THREE.Mesh[]; members: number[] }
// the vertices of each chunk in a group mesh ([first, count]): a mesh draws only the span from its first to its last shown chunk, so the vertices of the chunks
// round a plot that are not shown are mostly not even read (the ones inside the span fold away)
const spans = new WeakMap<THREE.Mesh, Map<number, [number, number]>>();
function setSpans(g: Group): void {
  for (const m of g.meshes) {
    const sp = spans.get(m); if (!sp) continue;
    let a = Infinity, b = -Infinity;
    for (const [c, [s0, n]] of sp) if (chunks.get(c)?.shown) { a = Math.min(a, s0); b = Math.max(b, s0 + n); }
    if (a < b) m.geometry.setDrawRange(a, b - a); else m.geometry.setDrawRange(0, 0);
  }
}
const groups = new Map<number, Group>();
const groupOf = (c: number): number => { const cx = Math.ceil(GRID.nx / GRID.per), gx = Math.ceil(cx / LOW_GROUP); return Math.floor(Math.floor(c / cx) / LOW_GROUP) * gx + Math.floor((c % cx) / LOW_GROUP); };
const groupShown = (g: Group): boolean => g.members.some((c) => chunks.get(c)?.shown);
/** Where a mesh of the corridor should be visible now (its chunk shown, its detail on, or any chunk of its group shown). */
function visibleNow(m: THREE.Mesh): boolean {
  const gk = m.userData.ctGroup as number | undefined;
  if (gk !== undefined) { const g = groups.get(gk); return !!g && groupShown(g); }
  const ch = chunks.get(Number(m.parent?.name.slice(10)));
  return !!ch && (ch.detail.includes(m) ? ch.detailOn : ch.shown);
}
function tryGroup(k: number): void {
  if (!root || groups.has(k) || settings.quality !== 'low') return;
  const members: number[] = [];
  for (let c = 0; c < chunkCount(); c++) if (groupOf(c) === k && chunkHasData(c)) { if (!chunks.has(c)) return; members.push(c); }
  if (members.length < 2) return;
  const node = new THREE.Group(); node.name = `city-group-${k}`;
  const byName = new Map<string, { mat: THREE.Material; parts: { m: THREE.Mesh; c: number }[] }>();
  for (const c of members) for (const m of (chunks.get(c) as Chunk).base) {
    const e = byName.get(m.name) ?? { mat: m.material as THREE.Material, parts: [] }; byName.set(m.name, e); e.parts.push({ m, c });
  }
  const meshes: THREE.Mesh[] = [];
  for (const [name, { mat, parts }] of byName) {
    const sp = new Map<number, [number, number]>(); let at = 0;
    const geos = parts.map(({ m, c }) => { const g = m.geometry, n = g.attributes.position.count, a = new Float32Array(n).fill(c + 1); g.setAttribute('aCtGrp', new THREE.BufferAttribute(a, 1)); sp.set(c, [at, n]); at += n; return g; });
    const merged = mergeGeometries(geos, false);
    if (!merged) { for (const g of geos) g.deleteAttribute('aCtGrp'); continue; }
    merged.computeBoundingSphere(); if (merged.boundingSphere) merged.boundingSphere.radius += 80;       // the relief is laid on in the shader
    const one = new THREE.Mesh(merged, mat); one.name = name; one.userData.ctGroup = k; one.receiveShadow = true; one.castShadow = false; one.matrixAutoUpdate = false; one.visible = false;
    node.add(one); meshes.push(one); spans.set(one, sp);
    for (const { m, c } of parts) { m.removeFromParent(); m.geometry.dispose(); const ch = chunks.get(c) as Chunk; ch.base = ch.base.filter((x) => x !== m); }
  }
  root.add(node);
  const grp = { k, node, meshes, members }; groups.set(k, grp); setSpans(grp);
  for (const m of meshes) warmQueue.push(m);
}
let deadline = 0, sliceS = 6.8, sliceO = 0, buildQuality = '';
const over = (): boolean => performance.now() > deadline;

function loadIndex(): Promise<Index | null> {
  return indexP ??= fetch(`${BASE}index.json`).then((r) => (r.ok ? r.json() as Promise<Index> : null)).catch(() => null).then((x) => (index = x));
}
// S0040: lamps, benches, signals, parked cars of the streets round the plot (js/city-furniture.ts), made once per kit when their file is there
let furniture: CityFurniture | null = null, furnitureKit: LevelAssets | null = null, furnitureP: Promise<FurnitureFile | null> | null = null;
async function furnish(): Promise<void> {
  if (settings.quality === 'low') return;
  const file = await (furnitureP ??= fetch(`${BASE}furniture.json`).then((r) => (r.ok ? r.json() as Promise<FurnitureFile> : null)).catch(() => null));
  if (!file || !root || !kitRef || !active || buildQuality === 'low' || (furniture && furnitureKit === kitRef)) return;
  furniture?.dispose(); furnitureKit = kitRef; furniture = new CityFurniture(file, kitRef); root.add(furniture.group); placeFurniture();
}
function placeFurniture(): void {
  const flat = U.uCtFlat.value;
  furniture?.attach(off, CITY_TILES.plotHalf, (x, z) => { const k = Math.min(1, Math.max(0, (Math.hypot(x - flat.x, z - flat.y) - 330) / 770)); return (elevationAt(x, z) - flat.z) * k * k * (3 - 2 * k); });      // as `drape` lifts the ground
}
function loadTile(i: number, j: number): Promise<TileData | null> {
  const k = `${i}_${j}`;
  let p = tileData.get(k);
  if (!p) { p = fetch(`${BASE}${k}.json`).then((r) => (r.ok ? r.json() as Promise<TileData> : null)).catch(() => null); tileData.set(k, p); }
  return p;
}
const hasTile = (i: number, j: number): boolean => !!index?.tiles.some((t) => t.i === i && t.j === j);
const chunkHasData = (c: number): boolean => chunkTiles(c).some(([i, j]) => hasTile(i, j));

// ── geometry helpers ──
const tris = (b: Builder): Tris => ({ pos: b.pos, nor: b.nor, uv: b.uv, col: b.col });
function geometryOf(t: Tris, extra?: Record<string, { a: Float32Array; n: number }>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
  if (t.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
  if (extra) for (const [k, v] of Object.entries(extra)) g.setAttribute(k, new THREE.BufferAttribute(v.a, v.n));
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 60;          // the relief is laid on in the shader: up to some 45 m off the built heights
  return g;
}
const sliced = (b: Builder): Tris => gridSlice(tris(b), sliceS, sliceO, sliceO);

/** The houses of the corridor: the near ring's style rules (storeys, palette, roof kind) with the baked facades of the atlas. */
function addBuilding(b: Bld, pts: number[], F: FacadeBuilder, T: Builder, R: Builder): void {
  const n = pts.length / 2; if (n < 3) return;
  let cx = 0, cz = 0; for (let i = 0; i < pts.length; i += 2) { cx += pts[i]; cz += pts[i + 1]; } cx /= n; cz /= n;
  const signed = ringArea(pts), area = Math.abs(signed), sign = signed >= 0 ? 1 : -1, hv = hash(cx, cz), bh = b.h ?? 0;
  if (area < 8 && b.k !== 'church') return;
  const tiny = b.k !== 'church' && (area < 15 || (area < 45 && bh < 5.5));
  const modern = !tiny ? b.st as FacadeStyle | undefined : undefined;
  const panel = !tiny && !modern && ((b.lv ?? 0) >= 5 || (!!b.a && bh >= 12));
  const old = tiny || (!modern && b.k !== 'theatre' && area < 2200 && !(bh > 20) && !panel);
  let storeys: number;
  if (tiny) storeys = 1;
  else if (modern) storeys = Math.min(20, Math.max(1, Math.round((bh >= 3 ? bh : modern === 'barracks' ? 10 + hv * 4 : modern === 'resi' ? 14 + hv * 7 : 14 + hv * 14) / STOREY_H)));
  else if (b.k === 'church') storeys = 6;
  else if (old) storeys = bh >= 3 ? Math.min(6, Math.max(2, Math.round(bh / STOREY_H))) : 2 + Math.floor(hv * 3);
  else storeys = Math.min(20, Math.max(2, Math.round((bh >= 3 ? bh : 9 + hv * 8) / STOREY_H)));
  const h = tiny ? 2.8 : storeys * STOREY_H, v = Math.floor(hv * 1000) % OLD_PALETTE.length, mi = Math.floor(hv * 977), sc = Math.floor(hv * 733) % PANEL_SCHEMES.length;
  const MP = modern === 'barracks' ? BK_PALETTE : modern === 'resi' ? RS_PALETTE : OF_PALETTE, MA = modern === 'barracks' ? BK_ROOF : modern === 'resi' ? RS_CLAD : OF_FIN;
  const shade = 0.93 + 0.13 * hash(cx * 3.1, cz * 1.7), warm = (hash(cz, cx * 2.3) - 0.5) * 0.06;
  const base = tiny ? GARAGE.getHex() : modern ? MP[mi % MP.length] : b.k === 'church' ? 0xdad3c3 : old ? OLD_PALETTE[v] : panel ? PANEL_SCHEMES[sc][0] : MID_PALETTE[mi % MID_PALETTE.length];
  const plaster = new THREE.Color(base); plaster.r *= shade * (1 + warm); plaster.g *= shade; plaster.b *= shade * (1 - warm);
  const roofCol = ROOF_COLORS[Math.floor(hv * 7919) % ROOF_COLORS.length];
  const accent = modern ? new THREE.Color(MA[Math.floor(hv * 7919) % MA.length]) : old ? roofCol : new THREE.Color(PANEL_SCHEMES[sc][1]);
  const style: FacadeStyle = tiny ? 'panel' : modern ?? (old ? 'old' : panel ? 'panel' : 'mid');
  const simple = !tiny && (old || modern === 'barracks') && area < 1500 && rectAxis(pts) !== null;
  const wings = !simple && !tiny && old && !modern && area < 2200 ? roofWings(pts) : null;
  const pitched = simple || !!wings;
  // walls: one atlas quad strip per edge, from 1 m under the ground (the relief is laid on per vertex) to the eaves
  let best = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; best = Math.max(best, Math.hypot(pts[2 * j] - pts[2 * i], pts[2 * j + 1] - pts[2 * i + 1])); }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = pts[2 * i], z0 = pts[2 * i + 1], x1 = pts[2 * j], z1 = pts[2 * j + 1], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
    if (l < 0.8) continue;
    const nx = dz / l * sign, nz = -dx / l * sign, tx = nz, tz = -nx, fwd = tx * dx + tz * dz > 0;
    addFacadeWall({
      b: F, ox: fwd ? x0 : x1, oz: fwd ? z0 : z1, tx, tz, nx, nz, len: l, y0: -1, h: h + 1, foundation: 1, storeys, style, pitched,
      loggia: hash(cz * 1.3, cx) > (modern === 'barracks' ? 0.3 : modern === 'office' ? 0.35 : 0.5), end: tiny || l < 2.3 || l < 0.4 * best, eh: hash(x0 + i, z0 - i) > 0.5 ? 1 : 0,
      q0: hv * 4 | 0, plaster, accent, seed: hv * 50 + i, lean: tiny,
    });
  }
  if (simple) pitchedRoof(T, pts, h, modern ? new THREE.Color(BK_ROOF[Math.floor(hv * 7919) % BK_ROOF.length]) : roofCol, 0, 0.5);
  else if (wings) {
    fillPoly(R, pts, h - 0.06, 8, UP, 0, WHITE);
    for (let k = 0; k < wings.length; k++) pitchedRoof(T, wings[k].r, h, roofCol.clone().multiplyScalar(0.94 + 0.12 * hash(cx + k * 7.1, cz - k * 3.3)), 0, 0.5, wings[k].inner);
  } else fillPoly(R, pts, h + (tiny ? 0.02 : 0), 8, UP, 0, tiny ? DARK_ROOF : WHITE);
}

// a kerb piece as js/street-detail.ts draws it (top and the two long sides; the pieces overlap 3 cm at both ends)
function kerbBar(b: Builder, x0: number, z0: number, x1: number, z1: number): void {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 1e-3) return;
  const ux = dx / l, uz = dz / l, nx = -uz * 0.09, nz = ux * 0.09, k = (): [number, number] => [0, 0];
  x0 -= ux * 0.03; z0 -= uz * 0.03; x1 += ux * 0.03; z1 += uz * 0.03;
  const P = (x: number, z: number, s: number, y: number): number[] => [x + nx * s, y, z + nz * s];
  const quad = (A: number[], B: number[], C: number[], D: number[], nn: number[], c: THREE.Color): void => { b.tri(A, B, C, nn, k, c); b.tri(A, C, D, nn, k, c); };
  quad(P(x0, z0, 1, 0.15), P(x0, z0, -1, 0.15), P(x1, z1, -1, 0.15), P(x1, z1, 1, 0.15), UP, KERB_TOP);
  quad(P(x0, z0, 1, 0.02), P(x1, z1, 1, 0.02), P(x1, z1, 1, 0.15), P(x0, z0, 1, 0.15), [-uz, 0, ux], KERB);
  quad(P(x0, z0, -1, 0.02), P(x0, z0, -1, 0.15), P(x1, z1, -1, 0.15), P(x1, z1, -1, 0.02), [uz, 0, -ux], KERB);
}
// a flat painted rectangle (js/street-detail.ts `paint`)
function paintQuad(b: Builder, cx: number, cz: number, tx: number, tz: number, hl: number, hw: number, y: number, c: THREE.Color): void {
  const nx = -tz * hw, nz = tx * hw, ax = tx * hl, az = tz * hl, k = (): [number, number] => [0, 0];
  const A = [cx - ax + nx, y, cz - az + nz], B = [cx - ax - nx, y, cz - az - nz], C = [cx + ax - nx, y, cz + az - nz], D = [cx + ax + nx, y, cz + az + nz];
  b.tri(A, B, C, UP, k, c); b.tri(A, C, D, UP, k, c);
}
// a flat vertex-coloured strip along a line (js/street-life.ts `strip`)
function strip(b: Builder, p: number[], w: number, y: number, c: THREE.Color): void {
  const s = new Builder(); ribbon(s, p, w, y, 1);
  for (let i = 0; i < s.pos.length; i += 3) { b.pos.push(s.pos[i], s.pos[i + 1], s.pos[i + 2]); b.nor.push(0, 1, 0); b.uv.push(0, 0); b.col.push(c.r, c.g, c.b); }
}

/** One chunk, built a little at a time (the caller sets `deadline`; every `yield` hands the frame back). */
function* buildChunk(c: number, list: TileData[]): Generator<void, Chunk | null> {
  const t0 = performance.now(), M = mats; if (!M || !root) return null;
  let spent = 0, mark = performance.now();
  const pause = function* (): Generator<void> { if (over()) { spent += performance.now() - mark; yield; mark = performance.now(); } };
  const box = chunkBox(c), low = settings.quality === 'low';
  const court = new Builder(), courtLawn = new Builder(), earth = new Builder(), lawn = new Builder(), square = new Builder(), setts = new Builder(), water = new Builder(), road = new Builder(), lot = new Builder(), path = new Builder();
  const bed = new Builder(), mk = new Builder(), T = new Builder(), R = new Builder(), F = new FacadeBuilder();
  const plotOfF: number[] = [], plotOfT: number[] = [], plotOfR: number[] = [];       // [vertex start, end, mask] per house
  // the ground: a lattice on the slicing grid over the chunk, with a skirt 3 m down round its edge (the far terrain beside a hidden chunk never shows a slit);
  // on Low the lawns and water are tints of it (one mesh, nothing to fight with in depth)
  const parkRings: { r: number[]; b: Box4 }[] = [], waterRings: { r: number[]; b: Box4 }[] = [];
  const ground = (): void => {
    const tintAt = (x: number, z: number): THREE.Color => {
      for (const w of waterRings) if (x > w.b[0] && x < w.b[2] && z > w.b[1] && z < w.b[3] && pointInRing(w.r, x, z)) return WATER_TINT;
      for (const w of parkRings) if (x > w.b[0] && x < w.b[2] && z > w.b[1] && z < w.b[3] && pointInRing(w.r, x, z)) return LAWN_TINT;
      return WHITE;
    };
    const tv = (A: number[], B: number[], C: number[], n: number[], uvf: (q: number[]) => [number, number]): void => {
      earth.tri(A, B, C, n, uvf);
      if (!low) return;
      const p = earth.pos, e = p.length;
      for (let k = e - 9; k < e; k += 3) { const c = n[1] > 0.5 ? tintAt(p[k], p[k + 2]) : WHITE; earth.col.push(c.r, c.g, c.b); }
    };
    const S = sliceS, i0 = Math.floor((box[0] - sliceO) / S), i1 = Math.ceil((box[2] - sliceO) / S), j0 = Math.floor((box[1] - sliceO) / S), j1 = Math.ceil((box[3] - sliceO) / S);
    const uvf = (q: number[]): [number, number] => [q[0] / 12, q[2] / 12];
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const x0 = Math.max(box[0], sliceO + i * S), x1 = Math.min(box[2], sliceO + (i + 1) * S), z0 = Math.max(box[1], sliceO + j * S), z1 = Math.min(box[3], sliceO + (j + 1) * S);
      if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) continue;
      const y = LAYER.urban, A = [x0, y, z0], B = [x1, y, z0], C = [x1, y, z1], D = [x0, y, z1];
      tv(A, C, B, UP, uvf); tv(A, D, C, UP, uvf);
    }
    const edge = (xa: number, za: number, xb: number, zb: number, nx: number, nz: number): void => {
      const l = Math.hypot(xb - xa, zb - za), k = Math.ceil(l / S);
      for (let s = 0; s < k; s++) {
        const s0 = s ? s / k : 0.02 / l, s1 = s < k - 1 ? (s + 1) / k : 1 - 0.02 / l;      // 2 cm short of the corners, so both ends of a piece have the same chunk beside them (`skirt` of `drape`)
        const ax = xa + (xb - xa) * s0, az = za + (zb - za) * s0, bx = xa + (xb - xa) * s1, bz = za + (zb - za) * s1;
        const A = [ax, LAYER.urban, az], B = [bx, LAYER.urban, bz], C = [bx, -3, bz], D = [ax, -3, az];
        tv(A, B, C, [nx, 0, nz], uvf); tv(A, C, D, [nx, 0, nz], uvf);
      }
    };
    edge(box[0], box[1], box[2], box[1], 0, -1); edge(box[2], box[1], box[2], box[3], 1, 0); edge(box[2], box[3], box[0], box[3], 0, 1); edge(box[0], box[3], box[0], box[1], -1, 0);
  };
  for (const t of list) {
    const q = t.q, X = t.box[0], Z = t.box[1];
    const P = (a: number[], from = 0): number[] => { const o: number[] = new Array(a.length - from); for (let k = from; k < a.length; k++) o[k - from] = (k - from) % 2 ? Z + a[k] / q : X + a[k] / q; return o; };
    for (const r of t.parks) { if (r.length < 7) continue; const p = P(r, 1); if (low) parkRings.push({ r: p, b: ringBox(p) }); else fillPoly(lawn, p, LAYER.park, 2.6, UP, 0.05, MOWN[r[0]]); }
    for (const r of t.water) { const p = P(r); if (low) waterRings.push({ r: p, b: ringBox(p) }); else fillPoly(water, p, LAYER.water, 8, UP, 0.05); }
    for (const r of t.courts ?? []) fillPoly(court, P(r), low ? LAYER.park : LAYER.court, COURT_TILE);
    if (low && t.courts?.length) for (const r of t.parks) { const p = P(r, 1), b = ringBox(p); if (r.length >= 7 && t.courts.some((c) => { const q = ringBox(P(c)); return b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]; })) fillPoly(courtLawn, p, LAYER.square, 4); }      // (on Low the lawns are tints of the ground, under the court)
    for (const r of t.paved) fillPoly(r[0] ? setts : square, P(r, 1), LAYER.square, 4);
    yield* pause();
    for (const r of t.car) ribbon(road, P(r, 2), r[0] / q, LAYER.road, 9);
    for (const r of t.fills) fillPoly(road, P(r), LAYER.road, 9, UP, FILL_GROW);
    for (const r of t.corners) fillPoly(road, P(r), LAYER.road, 9);
    for (const r of t.bays) fillPoly(road, P(r), LAYER.road, 9, UP, 0.04);
    for (const r of t.cut ?? []) fillPoly(path, P(r), LAYER.path, 3);
    for (const r of t.patches) { const p = unpackRing(r.slice(1), q, X, Z); if (r[0] === 0) fillPoly(path, p, LAYER.path, 3); else if (r[0] === 1) fillPoly(lot, p, LAYER.lot, 9); else if (r[0] === 3) fillPoly(road, p, LAYER.road, 9); else fillPoly(bed, p, LAYER.bed + 0.004, 3, UP, 0, BED_PAVED); }       // S0029: the slits between the surfaces, closed
    for (const r of t.lots) fillPoly(lot, P(r), LAYER.lot, 9, UP, 0.04);
    for (const r of t.lotCorners) fillPoly(lot, P(r), LAYER.lot, 9);
    yield* pause();
    for (const r of t.paths) ribbon(path, P(r, 1), r[0] / q, LAYER.path, 3);
    for (const r of t.beds) ribbon(bed, P(r, 1), BED_W, r[0] ? LAYER.bed + 0.004 : LAYER.bed, 3, r[0] ? BED_PAVED : BED_GRASS);
    for (const r of t.grassFills) fillPoly(bed, P(r), LAYER.bed, 3, UP, 0, BED_GRASS);
    for (const r of t.over) ribbon(bed, P(r, 1), r[0] / q, LAYER.bed + 0.007, 3, BED_WALK);
    for (const r of t.bedFills) fillPoly(bed, P(r), LAYER.bed + 0.004, 3, UP, 0, BED_PAVED);
    for (const r of t.bikes) {
      const p = P(r, 2), w = r[0] / q; strip(bed, p, w, LAYER.bike, BIKE);
      if (!low && r[1] === 0) strip(mk, offsetLine(p, 0.8), 0.1, LAYER.mark, MARK);
    }
    yield* pause();
    if (!low) {
      for (const r of t.kerbs) { const p = P(r); for (let k = 0; k + 3 < p.length; k += 2) kerbBar(mk, p[k], p[k + 1], p[k + 2], p[k + 3]); }
      for (const r of t.curbs) { const p = P(r); for (let k = 0; k + 3 < p.length; k += 2) stripe(mk, p[k], p[k + 1], p[k + 2], p[k + 3], 0.3, 0, 0.14, CURB); }
      const pa = t.paint;
      for (let k = 0; k + 5 < pa.length; k += 6) { const hw = pa[k + 5] / 100; paintQuad(mk, X + pa[k] / q, Z + pa[k + 1] / q, pa[k + 2] / 1000, pa[k + 3] / 1000, pa[k + 4] / 100, hw, LAYER.mark, hw < 0.06 ? BAY_MARK : MARK); }
      for (const r of t.rails) { const p = P(r); for (let k = 0; k + 3 < p.length; k += 2) stripe(mk, p[k], p[k + 1], p[k + 2], p[k + 3], RAIL.w, LAYER.bed, LAYER.bed + 0.09, STEEL, true); }
      for (const r of t.old) { const p = P(r); strip(mk, p, GAUGE + 0.5, LAYER.oldtrack, SETTS); for (const s of [-1, 1]) strip(mk, offsetLine(p, s * GAUGE / 2), 0.07, LAYER.oldtrack + 0.005, OLD_STEEL); }
      yield* pause();
    }
    let n = 0;
    for (const b of t.bld) {
      const f0 = F.vertices, t0b = T.pos.length / 3, r0 = R.pos.length / 3;
      addBuilding(b, P(b.p), F, T, R);
      if (b.m) { plotOfF.push(f0, F.vertices, b.m); plotOfT.push(t0b, T.pos.length / 3, b.m); plotOfR.push(r0, R.pos.length / 3, b.m); }
      if (++n % 8 === 0) yield* pause();
    }
  }
  // the meshes: ground layers sliced to the grid of the relief, one mesh per material
  const g = new THREE.Group(); g.name = `city-tile-${c}`; g.visible = true;
  const base: THREE.Mesh[] = [], detail: THREE.Mesh[] = [];
  let nt = 0;
  const add = (t: Tris, mat: THREE.Material, name: string, into: THREE.Mesh[], extra?: Record<string, { a: Float32Array; n: number }>): void => {
    if (!t.pos.length) return;
    const m = new THREE.Mesh(geometryOf(t, extra), mat); m.name = name; m.receiveShadow = true; m.castShadow = false; m.visible = false; m.matrixAutoUpdate = false;
    g.add(m); into.push(m); nt += t.pos.length / 9;
  };
  const maskOf = (count: number, ranges: number[]): { a: Float32Array; n: number } => { const a = new Float32Array(count); for (let k = 0; k < ranges.length; k += 3) a.fill(ranges[k + 2], ranges[k], ranges[k + 1]); return { a, n: 1 }; };
  ground(); yield* pause();
  if (low) {
    // Low: the ground with its tints, one mesh of streets (flat colours, the layer heights of the near ring), the walls and one mesh of roofs
    add(tris(earth), M.groundLow, 'ct-ground', base); yield* pause();
    const st: Tris = { pos: [], nor: [], uv: [], col: [] };
    const put = (b: Builder, c: THREE.Color | null): void => { if (b.empty) return; const t = sliced(b); for (let k = 0; k < t.pos.length; k++) st.pos.push(t.pos[k]); for (let k = 0; k < t.nor.length; k++) st.nor.push(t.nor[k]); for (let k = 0; k < t.uv.length; k++) st.uv.push(t.uv[k]); if (c) for (let k = 0; k < t.pos.length / 3; k++) st.col.push(c.r, c.g, c.b); else for (let k = 0; k < t.col.length; k++) st.col.push(t.col[k]); };
    put(court, COURT_C); put(courtLawn, LAWN_C); put(square, SQUARE_C); put(setts, SETTS_C); put(lot, ROAD_C); put(path, PATH_C); put(road, ROAD_C); put(bed, null);
    add(st, M.streetsLow, 'ct-streets', base); yield* pause();
    if (M.facade && !F.empty) {
      const fm = F.mesh(new THREE.Group(), true, 'ct-facades');
      if (fm) { fm.geometry.setAttribute('aCtPlot', new THREE.BufferAttribute(maskOf(fm.geometry.attributes.position.count, plotOfF).a, 1)); fm.geometry.computeBoundingSphere(); if (fm.geometry.boundingSphere) fm.geometry.boundingSphere.radius += 60; fm.material = M.facade; fm.visible = false; fm.matrixAutoUpdate = false; fm.receiveShadow = true; g.add(fm); base.push(fm); nt += fm.geometry.attributes.position.count / 3; }
    }
    const nT = T.pos.length / 3, roofs: Tris = { pos: [...T.pos, ...R.pos], nor: [...T.nor, ...R.nor], uv: [...T.uv, ...R.uv], col: [...T.col, ...R.col.map((v) => v * 0.78)] };
    add(roofs, M.roofsLow, 'ct-roofs', base, { aCtPlot: maskOf(roofs.pos.length / 3, [...plotOfT, ...plotOfR.map((v, k) => (k % 3 === 2 ? v : v + nT))]) });
    root.add(g);
    spent += performance.now() - mark;
    for (const m of base) warmQueue.push(m);
    return { c, group: g, base, detail, shown: false, detailOn: false, tris: nt, ms: Math.round(spent) || Math.round(performance.now() - t0) };
  }
  add(tris(earth), M.earth, 'ct-earth', base); yield* pause();
  if (!lawn.empty) { const t = sliced(lawn), a = Float32Array.from({ length: t.pos.length / 3 }, (_, k) => t.col[3 * k]); add({ ...t, col: [] }, M.lawn, 'ct-lawn', base, { aMow: { a, n: 1 } }); } yield* pause();
  add(sliced(court), M.court, 'ct-court', base); add(sliced(square), M.square, 'ct-square', base); add(sliced(setts), M.setts, 'ct-setts', base); add(sliced(water), M.water, 'ct-water', base); yield* pause();
  add(sliced(road), M.road, 'ct-road', base); yield* pause();
  add(sliced(lot), M.lot, 'ct-lot', base); add(sliced(path), M.path, 'ct-path', base); yield* pause();
  add(sliced(bed), M.bed, 'ct-bed', base); yield* pause();
  add(sliced(mk), M.mark, 'ct-mark', detail);
  { const last = detail[detail.length - 1]; if (last?.name === 'ct-mark') trackRailHeight(last); }
  yield* pause();
  if (M.facade && !F.empty) {
    const fm = F.mesh(new THREE.Group(), true, 'ct-facades');
    if (fm) {
      fm.geometry.setAttribute('aCtPlot', new THREE.BufferAttribute(maskOf(fm.geometry.attributes.position.count, plotOfF).a, 1));
      fm.geometry.computeBoundingSphere(); if (fm.geometry.boundingSphere) fm.geometry.boundingSphere.radius += 60;
      fm.material = M.facade; fm.visible = false; fm.matrixAutoUpdate = false; fm.receiveShadow = true; g.add(fm); base.push(fm); nt += fm.geometry.attributes.position.count / 3;
    }
  }
  add(tris(T), M.tiles, 'ct-tiles', base, { aCtPlot: maskOf(T.pos.length / 3, plotOfT) });
  add(tris(R), M.flats, 'ct-flats', base, { aCtPlot: maskOf(R.pos.length / 3, plotOfR) });
  root.add(g);
  spent += performance.now() - mark;
  for (const m of [...base, ...detail]) warmQueue.push(m);
  return { c, group: g, base, detail, shown: false, detailOn: false, tris: nt, ms: Math.round(spent) || Math.round(performance.now() - t0) };
}

// ── the elevation map as a float texture (the same values `terrainY` reads) ──
function demTexture(buf: ArrayBuffer, n: number, half: number): THREE.DataTexture {
  const src = new Uint16Array(buf), a = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) a[k] = src[k] / 10;
  const t = new THREE.DataTexture(a, n, n, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  U.uCtDemInfo.value.set(n, half, 2 * half / n, 0);
  return t;
}
function elevationAt(x: number, z: number): number {
  const t = U.uCtDem.value as THREE.DataTexture | null; if (!t) return 213;
  const a = t.image.data as unknown as Float32Array, n = U.uCtDemInfo.value.x, half = U.uCtDemInfo.value.y, c = 2 * half / n;
  const u = Math.min(n - 1.001, Math.max(0, (x + half) / c - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z + half) / c - 0.5)), i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const A = a[j * n + i], B = a[j * n + i + 1], E = a[(j + 1) * n + i], F = a[(j + 1) * n + i + 1];
  return A + (B - A) * fx + (E - A) * fz + (A - B - E + F) * fx * fz;
}

function setMask(): void {
  if (!maskTex) { maskTex = new THREE.DataTexture(new Uint8Array(GRID.nx * GRID.nz), GRID.nx, GRID.nz, THREE.RedFormat, THREE.UnsignedByteType); maskTex.minFilter = maskTex.magFilter = THREE.NearestFilter; U.uCtMask.value = maskTex; }
  const d = maskTex.image.data as unknown as Uint8Array; d.fill(0);
  const sh = U.uCtShown.value; sh.fill(0);
  for (const ch of chunks.values()) if (ch.shown && active) { sh[ch.c] = 1; for (const [i, j] of chunkTiles(ch.c)) d[j * GRID.nx + i] = 255; }
  maskTex.needsUpdate = true;
}

// new materials (the kit of the level changed): the built meshes take them by name
function restyle(base: THREE.Mesh[], detail: THREE.Mesh[]): void {
  if (!mats) return;
  const by: Record<string, THREE.Material | null> = { 'ct-ground': mats.groundLow, 'ct-streets': mats.streetsLow, 'ct-roofs': mats.roofsLow, 'ct-earth': mats.earth, 'ct-lawn': mats.lawn, 'ct-court': mats.court, 'ct-square': mats.square, 'ct-setts': mats.setts, 'ct-water': mats.water, 'ct-road': mats.road, 'ct-lot': mats.lot, 'ct-path': mats.path, 'ct-bed': mats.bed, 'ct-mark': mats.mark, 'ct-facades': mats.facade, 'ct-tiles': mats.tiles, 'ct-flats': mats.flats };
  for (const m of [...base, ...detail]) { const x = by[m.name]; if (x) m.material = x; }
}
function disposeChunk(ch: Chunk): void {
  ch.group.removeFromParent();
  for (const m of [...ch.base, ...ch.detail]) m.geometry.dispose();
}

let mode: 'play' | 'flight' | 'finale' = 'play';
const camCity = new THREE.Vector3();

export interface CityTilesInfo { active: boolean; built: number[]; shown: number[]; detail: number[]; pending: number; tris: number; ms: Record<number, number> }
export const CityTiles = {
  /** The scene of a plot is on screen (built or taken from the plot cache): the corridor follows it. Any other level hides it. */
  attach(o: { cityId: string | null; plotId: string | null; off: Pt2; kit: LevelAssets | null; far: THREE.Object3D | null }): void {
    const on = o.cityId === 'kosice' && !!o.plotId && !!o.kit && facadesReady() && new URLSearchParams(location.search).get('corridor') !== '0';
    active = on;
    if (!on) { if (root) root.visible = false; U.uCtHalf.value = 0; setMask(); return; }
    const kit = o.kit as LevelAssets;
    if (settings.quality !== buildQuality) this.dispose();
    buildQuality = settings.quality;
    if (kit.dem && kit.dem !== demRef) { const meta = kit.demMeta as { n: number; half: number }; U.uCtDem.value = demTexture(kit.dem as ArrayBuffer, meta.n, meta.half); demRef = kit.dem; }
    const c = U.uCtDemInfo.value.z; sliceS = c / (settings.quality === 'low' ? 2 : 4); sliceO = -U.uCtDemInfo.value.y + 0.5 * c;
    if (!root) { root = new THREE.Group(); root.name = 'city-tiles'; }
    if (!mats || kitRef !== kit) { mats = makeMats(kit); kitRef = kit; seed(); for (const ch of chunks.values()) restyle(ch.base, ch.detail); for (const g of groups.values()) restyle(g.meshes, []); }
    if (root.parent !== scene) scene.add(root);
    root.visible = true;
    off = { ...o.off };
    root.position.set(-off.x, 0, -off.z); root.updateMatrixWorld(true);
    U.uCtFlat.value.set(off.x, off.z, elevationAt(off.x, off.z));
    U.uCtHalf.value = CITY_TILES.plotHalf - CITY_TILES.seam;
    const idx = cityById('kosice')?.district?.plots.findIndex((p) => p.id === o.plotId) ?? -1;      // the bit of the plot in a house's mask (scripts/corridor-bake.mjs: the order of the district)
    U.uCtBit.value = idx >= 0 ? 2 ** idx : 0;
    for (const m of Object.values(mats)) { const u = (m as THREE.Material | null)?.userData.ctUv as { uv: { value: THREE.Vector2 }; scale: number } | undefined; if (u?.scale) u.uv.value.set(-off.x / u.scale, -off.z / u.scale); }
    // the far city of this scene in buckets per chunk (made once per scene), the far terrain and river with the hole for shown chunks
    if (longShadows) setLongShadows(false);
    far = null; farRoot = o.far;
    if (o.far) {
      let fp = farByGroup.get(o.far);
      if (!fp) {
        const r = beginCorridorFarCity((x, z) => chunkAt(x, z));
        if (r) mergeFar(r.group, r.result.proxies as Map<number, THREE.Mesh[]>);
        fp = { merged: !!r };
        farByGroup.set(o.far, fp);
      }
      far = fp;
      o.far.traverse((x) => { if (x.name === 'terrain' || x.name === 'terrain-mid' || x.name === 'hornad') hideUnder((x as THREE.Mesh).material as THREE.Material); });
    }
    for (const ch of chunks.values()) { ch.shown = false; ch.detailOn = false; for (const m of [...ch.base, ...ch.detail]) m.visible = false; }
    for (const g of groups.values()) for (const m of g.meshes) m.visible = false;
    setMask();
    if (furniture && furnitureKit === kit) placeFurniture();
    void loadIndex(); void furnish();
  },
  /** The near ring's ground layers (roads, sidewalks, kerbs, paint, beds, rails, lawn) end `CITY_TILES.seam` m inside its square, the rest at the square; the corridor draws on from there. */
  clipNear(near: THREE.Object3D, square: number): void {
    const hits: { m: THREE.Mesh; half: number }[] = [];
    near.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh) return;
      const g = m.geometry; if (!g?.attributes?.position) return;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox as THREE.Box3, half = (m.material as THREE.Material).polygonOffset || m.name === 'kerbs' ? square - CITY_TILES.seam : square;
      if (bb.max.y > 1.3 || (bb.min.x >= -half && bb.max.x <= half && bb.min.z >= -half && bb.max.z <= half)) return;
      const names = Object.keys(g.attributes);
      if (names.some((k) => k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color' && k !== 'aMow')) return;
      if (!m.matrix.equals(new THREE.Matrix4())) return;
      hits.push({ m, half });
    });
    for (const { m, half } of hits) {
      const B: Box4 = [-half, -half, half, half];
      const g0 = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, a = g0.attributes;
      const t: Tris = { pos: Array.from(a.position.array as Float32Array), nor: a.normal ? Array.from(a.normal.array as Float32Array) : new Array(a.position.count * 3).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), uv: a.uv ? Array.from(a.uv.array as Float32Array) : new Array(a.position.count * 2).fill(0), col: a.color && a.color.itemSize === 3 ? Array.from(a.color.array as Float32Array) : a.aMow ? Array.from(a.aMow.array as Float32Array).flatMap((v) => [v, 0, 0]) : [] };       // (the mown strips of the lawn ride in the colour's place)
      const out = clipTris(t, B), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
      if (a.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
      if (a.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
      if (a.aMow) g.setAttribute('aMow', new THREE.Float32BufferAttribute(out.col.filter((_, k) => k % 3 === 0), 1)); else if (out.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
      if (g0 !== m.geometry) g0.dispose();
      m.geometry.dispose(); m.geometry = g;
    }
    near.userData.clipped = hits.length;
  },
  /** Every frame: a few milliseconds of building in the background (not while a flight or the finale runs), and which chunks show. */
  update(cam: THREE.Vector3, m: 'play' | 'flight' | 'finale', sight = 0): void {
    if (!root || !active) return;
    mode = m; setFinaleRanges(m === 'finale'); setFinaleBatches(m === 'finale');
    if ((m === 'finale') !== longShadows && settings.quality !== 'low') setLongShadows(m === 'finale');
    for (const w of warmed.splice(0)) { w.frustumCulled = true; w.visible = visibleNow(w); }
    if (m === 'play') step(CITY_TILES.budget);
    camCity.set(cam.x + off.x, cam.y, cam.z + off.z);
    const R = farReach(drawRange('view'), drawRange('flightView'), sight), D = m === 'finale' ? drawRange('finaleDetail') : farReach(drawRange('detail'), drawRange('flightDetail'), sight);       // S0040: js/core/draw-range.ts
    let changed = false;
    for (const ch of chunks.values()) {
      const d = boxDist(chunkBox(ch.c), camCity.x, camCity.z), show = m === 'finale' || d < R, det = show && d < D;
      if (show !== ch.shown) { ch.shown = show; changed = true; for (const x of ch.base) x.visible = show; }
      if (det !== ch.detailOn) { ch.detailOn = det; for (const x of ch.detail) x.visible = det; }
    }
    if (changed) { setMask(); for (const g of groups.values()) { const on = groupShown(g); setSpans(g); for (const x of g.meshes) if (!warmed.includes(x)) x.visible = on; } }
    if (furniture) { const on = m !== 'finale'; if (furniture.group.visible !== on) { furniture.group.visible = on; changed = true; } if (on) furniture.update(camCity, (c) => !!chunks.get(c)?.shown, changed); }
    // upload: one mesh a frame drawn once wherever it is, so a chunk never uploads all its buffers in the frame it first shows
    if (m === 'play') for (let k = 0; k < 2 && warmQueue.length; k++) { const w = warmQueue.shift() as THREE.Mesh; if (!w.parent) continue; w.frustumCulled = false; w.visible = true; warmed.push(w); }
  },
  /** Builds (behind a loader, large slices) and uploads the chunks of `list`; resolves when all of them are ready. */
  async ensure(list: number[], onProgress?: (p: number) => void): Promise<void> {
    if (!active || !root) return;
    await loadIndex(); await furnish();
    const need = list.filter((c) => c >= 0 && c < chunkCount() && chunkHasData(c));
    const left = (): number[] => need.filter((c) => !chunks.has(c));
    const total = Math.max(1, left().length);
    for (let guard = 0; left().length && guard < 100000; guard++) {
      await advance(left()[0], CITY_TILES.loader);
      onProgress?.(1 - left().length / total);
      await new Promise((r) => requestAnimationFrame(r));
    }
    // upload what is still waiting, all at once (the loader is up)
    const w = warmQueue.splice(0).filter((m) => m.parent);
    for (const m of w) { m.frustumCulled = false; m.visible = true; }
    await new Promise((r) => requestAnimationFrame(r)); await new Promise((r) => requestAnimationFrame(r));
    for (const m of w) { m.frustumCulled = true; m.visible = visibleNow(m); }
  },
  /** The chunks a camera path (plot frame of the scene on screen) needs. */
  need(path: readonly { x: number; z: number }[], radius?: number): number[] {
    const R = radius ?? drawRange('flightView');   // a flight's list: its far sight
    return chunksNear(path.map((p) => ({ x: p.x + off.x, z: p.z + off.z })), R);
  },
  all(): number[] { return Array.from({ length: chunkCount() }, (_, c) => c); },
  /** True when every chunk of `list` that has data is built (always true off the corridor's city). */
  ready(list: number[]): boolean { return !active || (!!index && list.every((c) => !chunkHasData(c) || chunks.has(c))); },
  /** True when the ground at (x, z) of the scene on screen is drawn in detail (the near ring's square, or a shown chunk). */
  covered(x: number, z: number): boolean {
    const cx = x + off.x, cz = z + off.z;
    if (Math.abs(x) < CITY_TILES.plotHalf && Math.abs(z) < CITY_TILES.plotHalf) return true;
    const c = chunkAt(cx, cz); if (c < 0) return true;
    const ch = chunks.get(c); return !!ch && ch.shown;
  },
  /** Everything goes (quality change, city change). */
  dispose(): void {
    building = null; loading = null; furniture?.dispose(); furniture = null; furnitureKit = null;
    for (const ch of chunks.values()) disposeChunk(ch);
    for (const g of groups.values()) { g.node.removeFromParent(); for (const m of g.meshes) m.geometry.dispose(); }
    groups.clear();
    chunks.clear(); warmQueue.length = 0; warmed.length = 0;
    setMask();
  },
  /** The furniture on screen by kind (browser checks). */
  furniture(): { name: string; shown: number; all: number }[] { return furniture?.info() ?? []; },
  info(): CityTilesInfo {
    const list = [...chunks.values()];
    return { active, built: list.map((c) => c.c), shown: list.filter((c) => c.shown).map((c) => c.c), detail: list.filter((c) => c.detailOn).map((c) => c.c), pending: chunkCount() - list.length, tris: list.reduce((s, c) => s + (c.shown ? c.tris : 0), 0), ms: Object.fromEntries(list.map((c) => [c.c, c.ms])) };
  },
};

// tiny meshes far below the city, one per corridor material, so the shaders compile with the scene (js/menu-world.ts) and never in a flight
function seed(): void {
  if (!root || !mats) return;
  root.getObjectByName('ct-seed')?.removeFromParent();
  const g = new THREE.Group(); g.name = 'ct-seed';
  for (const [k, m] of Object.entries(mats)) {
    if (!m) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1e5, 0, 0.01, -1e5, 0, 0, -1e5, 0.01], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    geo.setAttribute('aCtPlot', new THREE.Float32BufferAttribute([0, 0, 0], 1));
    geo.setAttribute('aMow', new THREE.Float32BufferAttribute([0, 0, 0], 1));
    for (const a of ['aCell', 'aPer', 'aPlaster', 'aAccent']) geo.setAttribute(a, new THREE.Float32BufferAttribute(new Array(3 * (a === 'aCell' ? 4 : 3)).fill(0), a === 'aCell' ? 4 : 3));
    const me = new THREE.Mesh(geo, m as THREE.Material); me.name = `ct-seed-${k}`; g.add(me);
    if (k === 'facade' && settings.quality !== 'low') { me.castShadow = true; me.customDepthMaterial = castDepth().house; const f = me.clone(); f.name = 'ct-seed-far'; f.customDepthMaterial = castDepth().far; g.add(f); }
  }
  root.add(g);
}

// the chunks in the order they are built in the background: nearest to the plot first
function nextChunk(): number | null {
  if (!index) return null;
  let best: number | null = null, bd = Infinity;
  for (let c = 0; c < chunkCount(); c++) {
    if (chunks.has(c) || !chunkHasData(c)) continue;
    const d = boxDist(chunkBox(c), off.x, off.z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function step(budget: number): void {
  if (!index) return;
  if (!building && loading === null) { const c = nextChunk(); if (c !== null) void advance(c, budget); return; }
  if (building) run(budget);
}
// loads the tiles of chunk c (once), then builds it in slices of `budget` ms; resolves at the end of this slice
async function advance(c: number, budget: number): Promise<void> {
  if (chunks.has(c)) return;
  if (building && building.c !== c) { run(budget); return; }
  if (!building) {
    if (loading !== null) return;
    loading = c;
    const list = (await Promise.all(chunkTiles(c).filter(([i, j]) => hasTile(i, j)).map(([i, j]) => loadTile(i, j)))).filter((t): t is TileData => !!t);
    loading = null;
    if (!active || chunks.has(c) || building) return;
    building = { c, gen: buildChunk(c, list) };
  }
  run(budget);
}
function run(budget: number): void {
  if (!building) return;
  deadline = performance.now() + budget;
  const r = building.gen.next();
  if (r.done) { const ch = r.value; if (ch) { chunks.set(ch.c, ch); tryGroup(groupOf(ch.c)); } building = null; }
}

// for the browser checks (tests/browser/s16-corridor.mjs)
if (typeof window !== 'undefined') (window as unknown as { __cityTiles: typeof CityTiles }).__cityTiles = CityTiles;
