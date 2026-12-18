// What a level's loaded assets add to the scene: the sky HDRI as image-based light, kit props next to the lobby.
// Everything here is replaced when the level changes.
import { crossPoint, pathLength } from './core/crossings.js';
import { nearRingSites, modelParkRings, pavedRings, buildingTrims, buildingRoofs, woodRings, squareSpec } from './core/landmark-sites.js';
import * as THREE from 'three';
import { CFG, PLOT_CARS, plotView } from './config.js';
import { scene, camera, renderer, setEnvironment, setLevelFar, setNearProcedural, setCarModel, setProcOffset, GROUND_Y } from './world.js';
import { buildNearRing } from './near-ring.js';
import { buildMiddleFar, setDem, setRiver } from './far-ring.js';
import type { DemMeta, Dem2Meta, RiverData } from './far-ring.js';
import { setFarCity } from './far-city.js';
import { setLand } from './far-land.js';
import { initFacades } from './baked-facades.js';
import { setTowerKit, setPlotTowerKits } from './entities.js';
import { landmarkHide, buildLandmarks, landmarkClear } from './landmarks/index.js';
import { cityById } from './levels.js';
import { towerCircles } from './core/placement.js';
import type { Plan } from './core/placement.js';
import { tramTracks } from './core/road-transit.js';
import { bakeWalkHeights } from './walk-height.js';
import { traffic } from './world.js';
import { People, lifeCount } from './fx.js';
import { Trams } from './trams.js';
traffic.obstacles = () => Trams.line?.bodies() ?? [];       // S0006 24: the cars wait for the trams (their bodies and the track they sweep next)
traffic.onRoadStep = (dt) => Trams.line?.sync(dt);       // S0007 04: on a road-plan plot the trams run on the road simulation
traffic.onRoadTick = (dt) => People.stepCrossers(dt);       // S0007 06: the walkers of the zebras step with the road simulation (same seed, same traffic at any frame rate)
Trams.onCount = (n) => traffic.setTramCount(n);
import { setPerchSources } from './birds.js';
import { buildConstructionSite } from './construction-site.js';
import { Corridor } from './corridor.js';
import { Christmas } from './christmas.js';
import type { SiteOutline } from './core/site-outline.js';
import type { RoadPlan } from './core/road-plan.js';
import type { LevelAssets, OsmExtract, Plot, Pt2, Site } from './types.js';

const group = new THREE.Group(); group.name = 'level'; scene.add(group);
export const level: { id: string | null; plotId: string | null; env: THREE.Texture | null } = { id: null, plotId: null, env: null };
let lmRoot: THREE.Object3D | null = null, kitRef: LevelAssets | null = null;
/** The assets of the level that is on screen (the flight corridor of js/corridor.ts takes its street lights and roof textures from them). */
export const levelKit = (): LevelAssets | null => kitRef;
let pmrem: THREE.PMREMGenerator | null = null, envRT: THREE.WebGLRenderTarget | null = null;

function fitWidth(obj: THREE.Object3D, width: number): void {
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  obj.scale.setScalar(width / Math.max(size.x, size.z, 1e-3));
}

// Frees what the old level group holds on the GPU. Cached props (cloned GLTF kit) are simply re-uploaded if used again.
function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
      m.dispose();
    }
  });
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

export function applyLevelAssets(id: string, assets: LevelAssets, plot: Plot | null = null, plotOsm: OsmExtract | null = null): void {
  disposeGroup(group); group.clear(); lmRoot = null; kitRef = assets; Corridor.reset();
  initFacades(assets);
  setTowerKit(assets.tower as THREE.Object3D | undefined);
  setPlotTowerKits(assets);
  level.id = id; level.plotId = plot ? plot.id : null; traffic.scale = (plot && PLOT_CARS[plot.id]) ? PLOT_CARS[plot.id] / lifeCount('cars', 5, 'high') : 1; level.env = assets.sky ?? null; People.setCity(id);       // (scale: the cars this plot carries, S0007 08)
  envRT?.dispose(); envRT = null;
  if (assets.sky) {
    pmrem ??= new THREE.PMREMGenerator(renderer);
    envRT = pmrem.fromEquirectangular(assets.sky);
  }
  setEnvironment(envRT ? envRT.texture : null);
  // a level with an OpenStreetMap near ring replaces the procedural city around the tower
  const osm = plotOsm || assets.osm;
  setNearProcedural(!osm);
  setCarModel(assets.cars as THREE.Object3D | undefined);       // S0006 17: the Slovak car fleet (moving traffic; the parked cars are built by the near ring)
  if (!osm) { traffic.cap = 999; People.heights = null; People.setSite(null); People.signals = null; traffic.setLights(null); traffic.setRoadPlan(null, 0); Trams.use(null); People.setParked(null); }
  if (osm) {
    const off = plot && plotOsm ? plotOffset(id, plot) : { x: 0, z: 0 };
    // the finished towers of the other plots that stand inside this extract keep their site free (js/core/placement.ts)
    const city = cityById(id), towers = plot && plotOsm && city?.district ? towerCircles(city.site, city.district.plots, plot.id, osm.half) : [], sites = nearRingSites(id, off);      // (S0008 07: the Galeria car park is the plan's)
    const near = buildNearRing(osm, assets, landmarkHide(id), towers, sites.landmarks, modelParkRings(id, off), { lots: sites.lots, paved: pavedRings(id, off), trims: buildingTrims(id, off), woods: woodRings(id, off), roofs: buildingRoofs(id, off), square: squareSpec(id, off) });
    setDem(assets.dem as ArrayBuffer | undefined, assets.demMeta as DemMeta | undefined, assets.dem2 as ArrayBuffer | undefined, assets.dem2Meta as Dem2Meta | undefined);
    setFarCity(assets.far as ArrayBuffer | undefined); setRiver(assets.river as RiverData | undefined); setLand(assets.land as ArrayBuffer | undefined);
    setLevelFar(30000);                           // the outer relief reaches 20 km
    group.add(near, buildMiddleFar(plotOsm ? { plot: off, inner: osm.half + 35, clear: landmarkClear(id) } : {}));
    const lm = buildLandmarks(id, assets); if (lm) { lm.position.set(-off.x, 0, -off.z); group.add(lm); lmRoot = lm; }
    setPerchSources(near.userData.roofs || null, lm || null);
    const site = buildConstructionSite(assets as Record<string, unknown>, near); if (site) group.add(site);
    People.setSite((site?.userData.outline as SiteOutline | undefined) ?? null);                // only builders inside the hoarding: walkers, cyclists and dog walkers keep out   // S0005 11: fence, cabins, machines round the tower
    traffic.setLights(near.userData.streetLights || null); const rp = near.userData.plan as Plan | undefined; traffic.setRoadPlan(rp?.roads ?? null, osm.half, rp ? { stops: rp.busStops, tracks: tramTracks(rp) } : undefined, (near.userData.tram as { activeRails?: number[][] } | null)?.activeRails ?? [], plotView(plot)); People.setRoutes(near.userData.walkRoutes); People.heights = bakeWalkHeights([...People.routes, ...People.zebras.map((z) => ({ p: [...crossPoint(z.c, 0), ...crossPoint(z.c, pathLength(z.c))] }))], [near, lm]); People.signals = near.userData.streetLights || null;
    Trams.use(near.userData.tram); Trams.line?.follow(rp?.roads ? () => traffic.roadTrams() : null); People.setParked(near.userData.parked);
    Christmas.use(near, plot ? plot.id : null);       // S0006 14: market, tree, rink and garlands when the Christmas theme is on
  } else Christmas.use(null, null);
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
}

// Where the landmarks of the loaded scene stand in world metres (origin = the plot's site), for the camera pass of the city intro.
// `ids` are the plot's landmarksInView; a landmark group matches when its name is the id or ends with it. Streets (no model) match nothing.
export function landmarkSpots(ids: string[]): Pt2[] {
  if (!lmRoot) return [];
  const out: Pt2[] = [];
  for (const c of lmRoot.children) if (ids.some((id) => c.name === id || c.name.endsWith('-' + id))) out.push({ x: lmRoot.position.x + c.position.x, z: lmRoot.position.z + c.position.z });
  return out;
}
