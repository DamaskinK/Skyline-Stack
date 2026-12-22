/*
 * File:    js/level-scene.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Builds the scene of a level or plot from its loaded assets.
 */
// What a level's loaded assets add to the scene: the sky HDRI as image-based light, kit props next to the lobby.
// Everything here is replaced when the level changes.
import { crossPoint, pathLength } from './core/crossings.js';
import { nearRingSites, modelParkRings, pavedRings, buildingTrims, buildingRoofs, woodRings, squareSpec } from './core/landmark-sites.js';
import * as THREE from 'three';
import { CFG, PLOT_CARS, plotView } from './config.js';
import { scene, camera, renderer, setEnvironment, setLevelFar, setNearProcedural, setCarModel, setProcOffset, GROUND_Y } from './world.js';
import { buildNearRing } from './near-ring.js';
import { buildMiddleFar, setDem, setRiver, terrainY, saveMiddleFarState, restoreMiddleFarState, plainMaterial } from './far-ring.js';
import type { DemMeta, Dem2Meta, RiverData, MiddleFarSnapshot } from './far-ring.js';
import { setFarCity } from './far-city.js';
import { setLand } from './far-land.js';
import { initFacades, facadesReady } from './baked-facades.js';
import { setTowerKit, setPlotTowerKits } from './entities.js';
import { landmarkHide, buildLandmarks, landmarkClear } from './landmarks/index.js';
import { cityById } from './levels.js';
import { towerCircles } from './core/placement.js';
import type { Plan } from './core/placement.js';
import { tramTracks } from './core/road-transit.js';
import { bakeWalkHeights } from './walk-height.js';
import type { WalkHeight } from './core/walk-height.js';
import { traffic } from './world.js';
import type { TrafficSnapshot } from './world.js';
import { People, lifeCount } from './fx.js';
import { Trams } from './trams.js';
import { StopLife } from './stop-life.js';
import type { StopLifeScene } from './stop-life.js';
import { SiteLife } from './site-life.js';
import type { SiteLifeScene } from './site-life.js';
traffic.obstacles = () => Trams.line?.bodies() ?? [];       // S0006 24: the cars wait for the trams (their bodies and the track they sweep next)
traffic.onRoadStep = (dt) => Trams.line?.sync(dt);       // S0007 04: on a road-plan plot the trams run on the road simulation
traffic.onRoadTick = (dt) => People.stepCrossers(dt);       // S0007 06: the walkers of the zebras step with the road simulation (same seed, same traffic at any frame rate)
Trams.onCount = (n) => traffic.setTramCount(n);
import { setPerchSources } from './birds.js';
import { buildConstructionSite } from './construction-site.js';
import { CityTiles } from './city-tiles.js';
import { Christmas, xmasOn, xmasLights } from './christmas.js';
import type { XmasState } from './christmas.js';
import { settings } from './settings.js';
import type { SiteOutline } from './core/site-outline.js';
import type { Light } from './core/street-detail.js';
import type { LevelAssets, OsmExtract, Plot, Pt2, Site } from './types.js';

interface CachedPlot {
  buildTag: string;
  cityId: string;
  plotId: string;
  group: THREE.Group;
  lmRoot: THREE.Object3D | null;
  kitRef: LevelAssets;
  near: THREE.Object3D;
  siteOutline: SiteOutline | null;
  walkHeights: WalkHeight;
  plan: Plan | undefined;
  parked: unknown;
  streetLights: { lights: Light[]; update(dt: number): void; time(): number } | null;
  walkRoutes: unknown;
  stopLife: StopLifeScene | null;
  siteLife: SiteLifeScene | null;
  traffic: TrafficSnapshot;
  farState: MiddleFarSnapshot;
  xmas: XmasState;
  env: THREE.Texture | null;
  trafficScale: number;
}

const SITE_FLAG = typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('site') ?? '') : '';
const buildTag = (): string => `${settings.quality}|${xmasOn() ? 1 : 0}|${SITE_FLAG}`;

let group = new THREE.Group(); group.name = 'level'; scene.add(group);
export const level: { id: string | null; plotId: string | null; env: THREE.Texture | null } = { id: null, plotId: null, env: null };
let lmRoot: THREE.Object3D | null = null, kitRef: LevelAssets | null = null;
/** The assets of the level that is on screen (the flight corridor of js/corridor.ts takes its street lights and roof textures from them). */
export const levelKit = (): LevelAssets | null => kitRef;
let pmrem: THREE.PMREMGenerator | null = null, envRT: THREE.WebGLRenderTarget | null = null, envSrc: THREE.Texture | null = null;

// Tracks the last uploaded city-wide shared assets so swapping between plots of the same city skips redundant DEM/river/farCity/land/facade re-parsing.
let lastCityId: string | null = null;
let lastHouseFacade: unknown = null;
let lastDem: unknown = null, lastDemMeta: unknown = null, lastDem2: unknown = null, lastDem2Meta: unknown = null;
let lastFar: unknown = null, lastRiver: unknown = null, lastLand: unknown = null;

const plotCache = new Map<string, CachedPlot>();
let cachedCityId: string | null = null, activeCached: CachedPlot | null = null;
const assetGeosCache = new WeakMap<LevelAssets, Set<THREE.BufferGeometry>>();
const TEX_SLOTS = ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'aoMap', 'bumpMap'] as const;
const COLOUR_SLOTS = new Set<string>(['map', 'emissiveMap']);
// S0015 05: on Low (phones) the model textures are uploaded smaller: colour maps (base colour, lit windows) at most 1024 px, the data
// maps (occlusion-roughness-metalness, normals) at most 512 px. That is a quarter of the video memory or less for every 2K atlas.
export const LOW_TEX_CAP = { colour: 1024, data: 512 };
// One record per decoded model image: the bitmap (kept open while only smaller copies exist, so a later switch to a higher preset
// can still draw the full image), the full-size canvas and the smaller canvases by cap. `origin` finds the record from any of its canvases.
type Promoted = { bmp: ImageBitmap | null; w: number; h: number; full: HTMLCanvasElement | null; small: Map<number, HTMLCanvasElement> };
const promotedBitmaps = new WeakMap<ImageBitmap, Promoted>();
const origin = new WeakMap<HTMLCanvasElement, Promoted>();

// Chrome ANGLE/Metal hits a slow CPU pixel-conversion path when uploading an ImageBitmap to SRGB8_ALPHA8/RGBA8 textures
// (~38-48 ms per 2048x2048 atlas vs <0.1 ms from an HTMLCanvasElement). Promote opaque, not-yet-uploaded bitmaps once so
// first-frame upload and uncached plot swaps stay snappy with bit-identical pixels. On Low the canvas is the capped copy (LOW_TEX_CAP);
// a texture that was promoted before swaps to the copy of the current preset (and uploads again) when the preset changes.
function promoteOpaqueBitmaps(root: THREE.Object3D): void {
  if (typeof ImageBitmap === 'undefined' || typeof document === 'undefined') return;
  const props = (renderer as unknown as { properties?: { get(o: unknown): { __webglTexture?: unknown } } }).properties;
  const low = settings.quality === 'low';
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const raw = (o as THREE.Mesh).material;
    if (!raw) return;
    if (Array.isArray(raw)) for (const m of raw) mats.add(m);
    else mats.add(raw);
  });
  const skipBitmaps = new Set<ImageBitmap>();
  for (const m of mats) {
    const std = m as THREE.MeshStandardMaterial;
    if (std.alphaMap?.image instanceof ImageBitmap) skipBitmaps.add(std.alphaMap.image);
    if (std.transparent || std.alphaTest > 0) {
      for (const slot of TEX_SLOTS) {
        const img = std[slot]?.image;
        if (img instanceof ImageBitmap) skipBitmaps.add(img);
      }
    }
  }
  // every texture source with the largest cap of the slots it fills (a source used as a colour map keeps the colour cap)
  const sources = new Map<THREE.Source, { tex: THREE.Texture[]; cap: number }>();
  for (const m of mats) {
    const std = m as THREE.MeshStandardMaterial;
    for (const slot of TEX_SLOTS) {
      const tex = std[slot];
      if (!tex || !tex.source) continue;
      const cap = COLOUR_SLOTS.has(slot) ? LOW_TEX_CAP.colour : LOW_TEX_CAP.data;
      const e = sources.get(tex.source);
      if (e) { if (!e.tex.includes(tex)) e.tex.push(tex); e.cap = Math.max(e.cap, cap); } else sources.set(tex.source, { tex: [tex], cap });
    }
  }
  const draw = (src: CanvasImageSource, w: number, h: number): HTMLCanvasElement | null => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    return canvas;
  };
  const toClose = new Set<ImageBitmap>();
  const stillLive = new Set<ImageBitmap>();
  for (const [source, { tex, cap }] of sources) {
    const data = source.data;
    let rec: Promoted | undefined;
    if (data instanceof ImageBitmap) {
      if (skipBitmaps.has(data) || tex.some((t) => props?.get(t)?.__webglTexture) || (data.width < 512 && data.height < 512) || !data.width || !data.height) { stillLive.add(data); continue; }
      rec = promotedBitmaps.get(data);
      if (!rec) { rec = { bmp: data, w: data.width, h: data.height, full: null, small: new Map() }; promotedBitmaps.set(data, rec); }
    } else if (data instanceof HTMLCanvasElement) rec = origin.get(data);
    if (!rec) continue;
    const k = low ? Math.min(1, cap / Math.max(rec.w, rec.h)) : 1;
    let canvas: HTMLCanvasElement | null | undefined;
    if (k >= 1) {
      if (!rec.full) {
        const src = rec.bmp; if (!src) continue;
        rec.full = draw(src, rec.w, rec.h); if (!rec.full) { stillLive.add(src); continue; }
        origin.set(rec.full, rec);
      }
      canvas = rec.full;
      if (rec.bmp) { toClose.add(rec.bmp); rec.bmp = null; }   // the full canvas can make every smaller copy from now on
    } else {
      canvas = rec.small.get(cap);
      if (!canvas) {
        const src = rec.full ?? rec.bmp; if (!src) continue;
        canvas = draw(src, Math.max(1, Math.round(rec.w * k)), Math.max(1, Math.round(rec.h * k)));
        if (!canvas) { if (rec.bmp) stillLive.add(rec.bmp); continue; }
        rec.small.set(cap, canvas); origin.set(canvas, rec);
      }
      if (rec.bmp) stillLive.add(rec.bmp);
    }
    if (source.data !== canvas) {
      const uploaded = tex.some((t) => props?.get(t)?.__webglTexture);
      source.data = canvas;
      if (uploaded) for (const t of tex) t.needsUpdate = true;
    }
  }
  for (const bmp of toClose) {
    if (!stillLive.has(bmp)) {
      try { bmp.close(); } catch { /* ignore */ }
    }
  }
}

function collectAssetGeos(assets: LevelAssets): Set<THREE.BufferGeometry> {
  let set = assetGeosCache.get(assets);
  if (set) return set;
  set = new Set<THREE.BufferGeometry>();
  for (const v of Object.values(assets)) {
    if (v && (v as THREE.Object3D).isObject3D) {
      (v as THREE.Object3D).traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (g) set!.add(g);
      });
    }
  }
  assetGeosCache.set(assets, set);
  return set;
}

function fitWidth(obj: THREE.Object3D, width: number): void {
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  obj.scale.setScalar(width / Math.max(size.x, size.z, 1e-3));
}

// Frees what an uncached level group holds on the GPU without destroying shared textures, singleton materials, or cached GLTF geometries.
function disposeGroup(g: THREE.Object3D, keepGeos: Set<THREE.BufferGeometry> | null = null): void {
  const pm = plainMaterial();
  const isSharedMat = (m: THREE.Material): boolean =>
    m === pm || m.customProgramCacheKey?.() === 'baked-facade' || xmasLights.stall.includes(m as THREE.MeshStandardMaterial) || xmasLights.tree.includes(m as THREE.MeshStandardMaterial);
  const disposedMats = new Set<THREE.Material>();
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry && !(keepGeos && keepGeos.has(mesh.geometry))) mesh.geometry.dispose();
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      if (disposedMats.has(m) || isSharedMat(m)) continue;
      disposedMats.add(m);
      m.dispose();
    }
  });
}

function saveActiveSnapshot(): void {
  if (!activeCached) return;
  activeCached.traffic = traffic.saveRoad();
  activeCached.farState = saveMiddleFarState();
  activeCached.xmas = Christmas.save();
  activeCached.stopLife = StopLife.scene;
  activeCached.siteLife = SiteLife.scene;
}

function detachActive(): void {
  saveActiveSnapshot();
  scene.remove(group);
  traffic.detachRoad();
  StopLife.scene = null;
  SiteLife.scene = null;
  Christmas.restore(null);
}

/** True when this city plot is already built in memory for the active quality/Christmas mode. */
export function hasCachedPlot(cityId: string, plotId: string): boolean {
  const e = plotCache.get(`${cityId}|${plotId}`);
  return !!e && e.buildTag === buildTag();
}

/** Disposes every cached plot (called on quality preset change, Christmas toggle, or city switch). */
export function invalidatePlotCache(): void {
  const active = activeCached;
  if (active) {
    saveActiveSnapshot();
    traffic.detachRoad();
    StopLife.scene = null;
    SiteLife.scene = null;
    Christmas.restore(null);
    activeCached = null;
  }
  for (const e of plotCache.values()) {
    e.group.userData.keepTrees = false;
    e.stopLife?.clear();
    traffic.disposeRoad(e.traffic);
    if (e.group.parent) e.group.parent.remove(e.group);
    disposeGroup(e.group, collectAssetGeos(e.kitRef));
  }
  plotCache.clear();
  cachedCityId = null;
  group = new THREE.Group(); group.name = 'level'; scene.add(group);
  lmRoot = null;
}

function activateCached(entry: CachedPlot): void {
  if (activeCached === entry && group === entry.group && entry.group.parent === scene) return;
  if (activeCached) {
    detachActive();
  } else {
    disposeGroup(group, kitRef ? collectAssetGeos(kitRef) : null);
    scene.remove(group);
  }
  group = entry.group;
  activeCached = entry;
  if (group.parent !== scene) scene.add(group);
  lmRoot = entry.lmRoot;
  kitRef = entry.kitRef;
  level.id = entry.cityId;
  level.plotId = entry.plotId;
  level.env = entry.env;
  traffic.scale = entry.trafficScale;
  People.setCity(entry.cityId);
  setEnvironment(envRT ? envRT.texture : null);
  setNearProcedural(false);
  setCarModel(entry.kitRef.cars as THREE.Object3D | undefined);
  setLevelFar(30000);
  setProcOffset(0, 0);
  restoreMiddleFarState(entry.farState);
  setPerchSources(entry.near.userData.roofs || null, entry.lmRoot || null);
  People.setSite(entry.siteOutline);
  traffic.restoreRoad(entry.traffic);
  People.setRoutes(entry.walkRoutes as Parameters<typeof People.setRoutes>[0]);
  People.heights = entry.walkHeights;
  People.signals = entry.streetLights;
  Trams.use(entry.near.userData.tram);
  Trams.line?.follow(entry.plan?.roads ? () => traffic.roadTrams() : null);
  People.setParked(entry.parked as Parameters<typeof People.setParked>[0]);
  StopLife.scene = entry.stopLife;
  SiteLife.scene = entry.siteLife;
  Christmas.restore(entry.xmas);
  const pd = cityById(entry.cityId)?.district?.plots.find((p) => p.id === entry.plotId);
  CityTiles.attach({ cityId: entry.cityId, plotId: entry.plotId, off: pd ? plotOffset(entry.cityId, pd) : { x: 0, z: 0 }, kit: entry.kitRef, far: entry.group.getObjectByName('middle-far-ring') ?? null });      // S0016: the city corridor follows the scene
}

// Where a plot lies in the frame of its city (origin = the city's site, x east, z south), metres. Newtown sites are already {x, z}.
export function plotOffset(cityId: string, plot: Pick<Plot, 'site'>): Pt2 {
  const c: Site | undefined = cityById(cityId)?.site; if (!c || !plot?.site) return { x: 0, z: 0 };
  if ('x' in plot.site) { const o = 'x' in c ? c : { x: 0, z: 0 }; return { x: plot.site.x - (o.x || 0), z: plot.site.z - (o.z || 0) }; }
  if (!('lat' in c)) return { x: 0, z: 0 };
  return { x: (plot.site.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(plot.site.lat - c.lat) * 111320 };
}

// With `plot` ({ id, site }) and `plotOsm` (its extract) the scene is built around that plot: the near ring from the extract (origin = plot site),
// the middle/far ring and the landmarks of the city shifted by the plot's offset so they keep their real bearing and distance.
// Street routes of the procedural grid (roads along x = +-44 and z = +-44) in the frame of a shifted city, so people walk on its pavements.
function procRoutes(ox: number, oz: number): { p: number[]; off: number }[] {
  const L = 300, R = 44, off = 6, out: { p: number[]; off: number }[] = [];
  for (const s of [-1, 1]) { out.push({ p: [ox - L, oz + s * R, ox + L, oz + s * R], off }); out.push({ p: [ox + s * R, oz - L, ox + s * R, oz + L], off }); }
  return out;
}

function sameKit(a: LevelAssets, b: LevelAssets): boolean {
  if (a === b) return true;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}

export function applyLevelAssets(id: string, assets: LevelAssets, plot: Plot | null = null, plotOsm: OsmExtract | null = null): void {
  const osm = plotOsm || assets.osm;
  const tag = buildTag();
  // Fast path: reuse an already-built OSM plot for this city, quality, and Christmas mode without rebuilding or re-uploading anything.
  if (plot && plotOsm && osm) {
    const cacheKey = `${id}|${plot.id}`;
    const hit = plotCache.get(cacheKey);
    if (hit && hit.buildTag === tag && sameKit(hit.kitRef, assets)) {
      activateCached(hit);
      return;
    }
    if (cachedCityId !== null && (cachedCityId !== id || (hit && (hit.buildTag !== tag || !sameKit(hit.kitRef, assets))))) {
      invalidatePlotCache();
    }
  } else if (cachedCityId !== null && cachedCityId !== id) {
    invalidatePlotCache();
  }
  if (activeCached) {
    detachActive();
    activeCached = null;
    group = new THREE.Group(); group.name = 'level'; scene.add(group);
  } else {
    disposeGroup(group, kitRef ? collectAssetGeos(kitRef) : null);
    group.clear();
  }
  lmRoot = null; kitRef = assets;
  if (id !== lastCityId) {
    lastCityId = id;
    lastHouseFacade = null;
    lastDem = lastDemMeta = lastDem2 = lastDem2Meta = lastFar = lastRiver = lastLand = null;
  }
  if (assets.housefacade !== lastHouseFacade || !facadesReady()) {
    initFacades(assets);
    lastHouseFacade = assets.housefacade ?? null;
  }
  setTowerKit(assets.tower as THREE.Object3D | undefined);
  setPlotTowerKits(assets);
  const trafficScale = (plot && PLOT_CARS[plot.id]) ? PLOT_CARS[plot.id] / lifeCount('cars', 5, 'high') : 1;
  level.id = id; level.plotId = plot ? plot.id : null; traffic.scale = trafficScale; level.env = assets.sky ?? null; People.setCity(id);       // (scale: the cars this plot carries, S0007 08)
  if (assets.sky !== envSrc || !envRT) {
    envRT?.dispose(); envRT = null; envSrc = assets.sky ?? null;
    if (assets.sky) {
      pmrem ??= new THREE.PMREMGenerator(renderer);
      envRT = pmrem.fromEquirectangular(assets.sky);
    }
  }
  setEnvironment(envRT ? envRT.texture : null);
  // a level with an OpenStreetMap near ring replaces the procedural city around the tower
  setNearProcedural(!osm);
  setCarModel(assets.cars as THREE.Object3D | undefined);       // S0006 17: the Slovak car fleet (moving traffic; the parked cars are built by the near ring)
  if (!osm) { traffic.cap = 999; People.heights = null; People.setSite(null); People.signals = null; traffic.setLights(null); traffic.setRoadPlan(null, 0); Trams.use(null); People.setParked(null); }
  let builtEntry: CachedPlot | null = null;
  if (osm) {
    const off = plot && plotOsm ? plotOffset(id, plot) : { x: 0, z: 0 };
    // the finished towers of the other plots that stand inside this extract keep their site free (js/core/placement.ts)
    const city = cityById(id), towers = plot && plotOsm && city?.district ? towerCircles(city.site, city.district.plots, plot.id, osm.half) : [], sites = nearRingSites(id, off);      // (S0008 07: the Galeria car park is the plan's)
    const near = buildNearRing(osm, assets, landmarkHide(id), towers, sites.landmarks, modelParkRings(id, off), { lots: sites.lots, ground: sites.ground, paved: pavedRings(id, off), trims: buildingTrims(id, off), woods: woodRings(id, off), roofs: buildingRoofs(id, off), square: squareSpec(id, off), view: { yaw: plot?.camYaw, scale: plot?.camScale } });
    if (id === 'kosice' && plot && plotOsm) CityTiles.clipNear(near, osm.half);      // S0016: the city corridor draws the streets on beyond the plot's square
    if (assets.dem !== lastDem || assets.demMeta !== lastDemMeta || assets.dem2 !== lastDem2 || assets.dem2Meta !== lastDem2Meta) {
      setDem(assets.dem as ArrayBuffer | undefined, assets.demMeta as DemMeta | undefined, assets.dem2 as ArrayBuffer | undefined, assets.dem2Meta as Dem2Meta | undefined);
      lastDem = assets.dem ?? null; lastDemMeta = assets.demMeta ?? null; lastDem2 = assets.dem2 ?? null; lastDem2Meta = assets.dem2Meta ?? null;
    }
    if (assets.far !== lastFar) { setFarCity(assets.far as ArrayBuffer | undefined); lastFar = assets.far ?? null; }
    if (assets.river !== lastRiver) { setRiver(assets.river as RiverData | undefined); lastRiver = assets.river ?? null; }
    if (assets.land !== lastLand) { setLand(assets.land as ArrayBuffer | undefined); lastLand = assets.land ?? null; }
    setLevelFar(30000);                           // the outer relief reaches 20 km
    const farGroup = buildMiddleFar(plotOsm ? { plot: off, inner: osm.half + 35, clear: landmarkClear(id) } : {});
    group.add(near, farGroup);
    CityTiles.attach({ cityId: id, plotId: plot && plotOsm ? plot.id : null, off, kit: assets, far: farGroup });      // S0016: the city corridor round the plot and along the flights
    const lm = buildLandmarks(id, assets);
    if (lm) {
      // Ground every landmark group (including nested wrapper groups like `sturova`) onto the real DEM elevation in the city frame.
      // Inside the active plot's flat near-ring (< 330 m), terrainY returns exact 0.
      const groundGroup = (node: THREE.Object3D, ox = 0, oz = 0): void => {
        for (const c of node.children) {
          const cx = ox + c.position.x, cz = oz + c.position.z;
          const hasLodOrMesh = c.children.some((k) => k instanceof THREE.LOD || (k as THREE.Mesh).isMesh);
          if (!hasLodOrMesh && c.children.length > 0) groundGroup(c, cx, cz);
          else c.position.y = terrainY(cx, cz);
        }
      };
      groundGroup(lm);
      lm.position.set(-off.x, 0, -off.z); group.add(lm); lmRoot = lm;
    }
    setPerchSources(near.userData.roofs || null, lm || null);
    const site = buildConstructionSite(assets as Record<string, unknown>, near, plot?.camYaw ?? 0); if (site) group.add(site);
    const siteOutline = (site?.userData.outline as SiteOutline | undefined) ?? null;
    People.setSite(siteOutline);                // only builders inside the hoarding: walkers, cyclists and dog walkers keep out   // S0005 11: fence, cabins, machines round the tower
    const streetLights = (near.userData.streetLights as { lights: Light[]; update(dt: number): void; time(): number } | null) || null;
    traffic.setLights(streetLights); const rp = near.userData.plan as Plan | undefined; traffic.setRoadPlan(rp?.roads ?? null, osm.half, rp ? { stops: rp.busStops, tracks: tramTracks(rp) } : undefined, (near.userData.tram as { activeRails?: number[][] } | null)?.activeRails ?? [], plotView(plot)); People.setRoutes(near.userData.walkRoutes);
    const walkHeights = bakeWalkHeights([...People.routes, ...People.zebras.map((z) => ({ p: [...crossPoint(z.c, 0), ...crossPoint(z.c, pathLength(z.c))] }))], [near, lm]);
    People.heights = walkHeights; People.signals = streetLights;
    Trams.use(near.userData.tram); Trams.line?.follow(rp?.roads ? () => traffic.roadTrams() : null); People.setParked(near.userData.parked);
    Christmas.use(near, plot ? plot.id : null);       // S0006 14: market, tree, rink and garlands when the Christmas theme is on
    if (plot && plotOsm) {
      group.userData.keepTrees = true;
      builtEntry = {
        buildTag: tag, cityId: id, plotId: plot.id, group, lmRoot, kitRef: assets, near,
        siteOutline, walkHeights, plan: rp, parked: near.userData.parked, streetLights,
        walkRoutes: near.userData.walkRoutes, stopLife: StopLife.scene, siteLife: SiteLife.scene,
        traffic: traffic.saveRoad(), farState: saveMiddleFarState(), xmas: Christmas.save(),
        env: assets.sky ?? null, trafficScale,
      };
    }
  } else { Christmas.use(null, null); CityTiles.attach({ cityId: null, plotId: null, off: { x: 0, z: 0 }, kit: null, far: null }); }
  // Newtown: the procedural city is the scene; the whole city moves so the plot's site sits at the world origin
  if (!osm) {
    const off = plot ? plotOffset(id, plot) : { x: 0, z: 0 };
    setProcOffset(-off.x, -off.z);
    const lm = buildLandmarks(id, assets); if (lm) { lm.position.set(-off.x, 0, -off.z); group.add(lm); lmRoot = lm; }
    People.setRoutes(procRoutes(-off.x, -off.z));
    setPerchSources(null, lm || null);
  } else setProcOffset(0, 0);
  if (assets.bench) {
    for (const s of [-1, 1]) {
      const b = assets.bench.clone(true);
      fitWidth(b, 2.2);
      b.position.set(s * (CFG.W * 0.85 + 2.2), GROUND_Y.walk, CFG.D * 0.65 + 2.6);
      b.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      group.add(b);
    }
  }
  promoteOpaqueBitmaps(scene);
  if (builtEntry) {
    cachedCityId = id;
    plotCache.set(`${id}|${builtEntry.plotId}`, builtEntry);
    activeCached = builtEntry;
  }
}

// Where the landmarks of the loaded scene stand in world metres (origin = the plot's site), for the camera pass of the city intro.
// `ids` are the plot's landmarksInView; a landmark group matches when its name is the id or ends with it. Streets (no model) match nothing.
export function landmarkSpots(ids: string[]): Pt2[] {
  if (!lmRoot) return [];
  const out: Pt2[] = [];
  for (const c of lmRoot.children) if (ids.some((id) => c.name === id || c.name.endsWith('-' + id))) out.push({ x: lmRoot.position.x + c.position.x, z: lmRoot.position.z + c.position.z });
  return out;
}
