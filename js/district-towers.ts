// Finished towers of a district (S0002 ticket 04). Every counted plot keeps its tower at the plot's own position in the
// city frame, rebuilt from the floors the player stacked (foundation, block kinds, landings, crown). S0017 04: always the real
// tower, also far away, because the flights and the finale pass them; the instanced far box is only left for `allReal: false`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG, ENDLESS_COLORS } from './config.js';
import { scene } from './world.js';
import { BUILDING_TYPES } from './building-types.js';
import { makeBlockMesh, makeFoundation, makeCrown } from './entities.js';
import { plotOffset } from './level-scene.js';
import { terrainY } from './far-ring.js';
import { HAZE_FOG_GLSL } from './baked-facades.js';
import type { TowerBox } from './core/menu-crane.js';
import { cityById } from './levels.js';
import { plotOf } from './core/district.js';
import { People } from './fx.js';
import { drawTogether } from './low-batch.js';
import { glowMats, farHazeMats } from './world.js';
import type { BuildingTypeId, Plot, PlotStates, TowerShape } from './types.js';
import { floorLook } from './core/tower-shape.js';

export const REAL_M = 800;                 // the loaded rings: towers closer than this are built floor by floor
const NEAR_FLAT_M = 300;                   // the near ring is flat; beyond it the ground follows the far-ring terrain
const FAR_COLOR: Record<string, number> = { panel: 0xd9d4c4, hotel: 0xc9a27a, office: 0x8fb4c8, glass: 0x7fa6c0, deco: 0xd8c9a0 };
const farGlow = new THREE.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffc468, emissiveIntensity: 0.5, roughness: 0.6, fog: true, transparent: true });   // capped haze fog keeps distant towers blended with the valley yet visible at 1-2 km
farGlow.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', HAZE_FOG_GLSL); };
farGlow.customProgramCacheKey = () => 'far-tower-haze';
glowMats.push(farGlow); farHazeMats.push(farGlow);                    // lit top: world.js brightens it as night falls (it stays a little warm by day)
const HAZE = new THREE.Color(0x9fb4c4);
const group = new THREE.Group(); group.name = 'district-towers'; scene.add(group);

function dispose(g: THREE.Object3D): void {
  g.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) { const im = o as THREE.InstancedMesh; im.geometry.dispose(); (im.material as THREE.Material).dispose(); im.dispose(); }
    else if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();                        // a real tower owns its merged geometry; its materials are shared
  });
}
/** Shows or hides all district towers (real and far boxes) without touching the scene graph: the flights of S0006 22 show none. */
export function setDistrictTowersVisible(on: boolean): void { group.visible = on; }
export function clearDistrictTowers(): void { dispose(group); for (const c of [...group.children]) { scene.remove(c); group.remove(c); } }

/** Bounds of the tower the player built on plot `plotId`, when it stands in the scene (S0021: the menu crane keeps clear of it); measured once per tower. */
export function standingBox(plotId: string | null): TowerBox | null {
  const g = plotId ? group.getObjectByName(`district-tower-${plotId}`) : null;
  if (!g) return null;
  if (!g.userData.box) { const b = new THREE.Box3().setFromObject(g); g.userData.box = { x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, y1: b.max.y } satisfies TowerBox; }
  return g.userData.box as TowerBox;
}

// Merges every mesh below `src` into one mesh per material (the tower is static): a 30-floor tower is a handful of draw calls instead of
// hundreds. Multi-material meshes (the foundation box) are split by their groups. Positions are baked relative to `src`.
function mergeByMaterial(src: THREE.Object3D): THREE.Group {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(), buckets = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; geos: THREE.BufferGeometry[] }>(), out = new THREE.Group();
  src.traverse((o) => {
    const mh = o as THREE.Mesh;
    if (!mh.isMesh || !o.visible) return;
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), geo = mh.geometry;
    type Range = { start: number; count: number };
    const parts: [THREE.Material, Range][] = Array.isArray(mh.material) ? geo.groups.map((g) => [(mh.material as THREE.Material[])[g.materialIndex as number], g]) : [[mh.material, { start: 0, count: geo.index ? geo.index.count : Infinity }]];
    for (const [mat, g] of parts) {
      const sub = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'color']) if (geo.attributes[k]) sub.setAttribute(k, geo.attributes[k]);
      if (geo.index) sub.setIndex(Array.from(geo.index.array.slice(g.start, g.start + g.count)));
      if (!sub.attributes.uv) sub.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(sub.attributes.position.count * 2), 2));
      const flat = sub.index ? sub.toNonIndexed() : sub;                         // one layout for all (boxes are indexed, icospheres are not)
      flat.applyMatrix4(rel);
      const key = mat.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '');
      if (!buckets.has(key)) buckets.set(key, { mat, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
      (buckets.get(key) as { geos: THREE.BufferGeometry[] }).geos.push(flat);
    }
  });
  for (const { mat, cast, recv, geos } of buckets.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos) as THREE.BufferGeometry, mat); m.castShadow = cast; m.receiveShadow = recv; out.add(m);
  }
  return out;
}

// A tower built from the real models. With `shape` (S0017 01) it is the tower the player built: each floor's block kind, its landing offset
// and the crown only when the target was reached; an old save without one shows `floors` plain floors of the plot's kit with a crown.
function realTower(plot: Plot, floors: number, x: number, y: number, z: number, cityName: string, shape?: TowerShape): THREE.Group {
  const g = new THREE.Group();
  const bt = BUILDING_TYPES[plot.buildingType] || BUILDING_TYPES.panel;
  g.add(makeFoundation(0, 0, plot.buildingType, cityName, plot.id));
  let top: THREE.Object3D | null = null;
  const n = shape ? shape.k.length : floors;
  for (let i = 0; i < n; i++) {
    const look = floorLook(shape ? shape.k[i] : 'normal', i, bt.facade);
    const m = makeBlockMesh(look.color, look.golden, i % 3, look.style, undefined, look.themed ? plot.id : null);
    m.position.set(shape ? shape.x[i] : 0, CFG.FOUND_H + CFG.H * (i + 0.5), shape ? shape.z[i] : 0); g.add(m); top = m;
  }
  if (top && (!shape || shape.crown)) { const crown = makeCrown(plot.buildingType, plot.id); crown.position.y = CFG.H / 2; top.add(crown); }
  const merged = mergeByMaterial(g); merged.position.set(x, y, z);
  for (const m of merged.children) drawTogether(m as THREE.Mesh);       // S0033: a tower with special floors has up to 11 materials; on Low all towers are drawn together
  return merged;
}

// Far finished towers (beyond REAL_M): the real height as a readable silhouette. The shaft widens with distance so it still reads
// at 1-2 km, a lit crown (two floors, glowing at night) and a thin mast with a beacon on top.
interface FarTower { x: number; y: number; z: number; floors: number; type: BuildingTypeId }
function addFarTowers(far: FarTower[]): void {
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const farMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x58606a, fog: true, transparent: true });
  farMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', HAZE_FOG_GLSL); };
  farMat.customProgramCacheKey = () => 'far-tower-haze';
  farHazeMats.push(farMat);
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), farMat, far.length);
  const crown = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), farGlow, far.length);
  const mast = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), farGlow, far.length);
  far.forEach((f, i) => {
    const h = CFG.FOUND_H + CFG.H * f.floors, w = CFG.W * 1.15 + Math.hypot(f.x, f.z) * 0.009, ch = CFG.H * 3.5;
    m4.compose(V(f.x, f.y + (h - ch) / 2, f.z), q, V(w, h - ch, w)); body.setMatrixAt(i, m4);
    body.setColorAt(i, col.set(FAR_COLOR[f.type] || 0xd8c9a0).lerp(HAZE, 0.3));
    m4.compose(V(f.x, f.y + h - ch / 2, f.z), q, V(w * 1.08, ch, w * 1.08)); crown.setMatrixAt(i, m4);
    const mh = Math.max(8, w * 2.2); m4.compose(V(f.x, f.y + h + mh / 2, f.z), q, V(w * 0.12, mh, w * 0.12)); mast.setMatrixAt(i, m4);
  });
  for (const im of [body, crown, mast]) { im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; im.castShadow = false; }
  if (body.instanceColor) body.instanceColor.needsUpdate = true;
  body.name = 'far-towers'; crown.name = 'far-towers-lit'; mast.name = 'far-towers-mast';
  group.add(body, crown, mast);
}

// Show the counted towers of `cityId` seen from `plotId` (the origin of the loaded scene). The plot being played is left out
// unless `withCurrent` (the menu after a result shows it standing on its own site). `plots` = progress map plotId -> { counted, bestHeight }.
// `allReal` (default since S0017 04): every tower is built from the real models whatever its distance, because the flights, the menu and
// the finale pass each one close; `allReal: false` makes towers beyond REAL_M far silhouettes. Returns the number of real and instanced towers { real, far }.
export function showDistrictTowers(cityId: string, plotId: string | null, plots: PlotStates, { withCurrent = false, allReal = true } = {}): { real: number; far: number } {
  clearDistrictTowers();
  const city = cityById(cityId), list = city && city.district ? city.district.plots : [];
  const cur = list.find((p) => p.id === plotId), c0 = cur ? plotOffset(cityId, cur) : { x: 0, z: 0 };
  const far: FarTower[] = [];
  let real = 0;
  for (const p of list) {
    const st = plotOf(plots, p.id);
    if (!st.counted || st.bestHeight <= 0 || (p.id === plotId && !withCurrent)) continue;
    const o = plotOffset(cityId, p), x = o.x - c0.x, z = o.z - c0.z, d = Math.hypot(x, z);
    const y = d < NEAR_FLAT_M ? 0 : terrainY(o.x, o.z) - (d > REAL_M && !allReal ? 0.5 : 0);   // terrainY works in the city frame; sink far silhouettes 0.5 m like far-city.ts so slopes never leave a gap
    if (d <= REAL_M || allReal) { const t = realTower(p, st.bestHeight, x, y, z, (city as { city: string }).city, st.tower); t.name = `district-tower-${p.id}`; group.add(t); real++; }
    else far.push({ x, y, z, floors: st.bestHeight, type: p.buildingType });
  }
  if (far.length) addFarTowers(far);
  // the district comes alive with its finished plots (ticket 06): people, traffic, shops, terraces, musicians
  People.setDistrictLife(list.filter((p) => plotOf(plots, p.id).counted).length);
  return { real, far: far.length };
}
