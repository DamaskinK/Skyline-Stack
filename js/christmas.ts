// Christmas Kosice on screen (S0006 14): the market, the big tree and the rink by the cathedral, garlands over the streets, on balconies and lamp posts,
// and the Santa hat on Fero. The rules and the plan are pure (js/core/christmas.ts); this file loads the Blender models (scripts/blender/christmas-kit.py) and sets them as instances.
// One InstancedMesh per node and material, the `_lod` meshes beyond CHRISTMAS.garlands.lodDist metres and on Low. The theme builds once per level (when it is first on) and only toggles `visible` afterwards.
// Lit materials (`tree_lights`, `stall_glow`) glow at night like the other lit things (world.ts reads `xmasLights`); snow on roofs and stalls comes from the weather's surface patch (js/weather-look.ts).
import * as THREE from 'three';
import { settings, onSettings } from './settings.js';
import { loadGltf } from './assets.js';
import { CHRISTMAS } from './config.js';
import { spaceOf, areaOf, parseFlag, xmasActive, planMarket, planGarlands, pickBalconies, pickPosts, panelBalconies, spanPose, clearOf, stallRing, rinkRing, hutRing, treeRing } from './core/christmas.js';
import type { MarketPlan, GarlandPlan } from './core/christmas.js';
import type { Plan } from './core/placement.js';

/** Is the theme on right now: the URL flag beats the setting; Auto follows the date (and stays off under browser automation, so the other checks do not depend on the calendar). */
export const xmasOn = (): boolean => xmasActive(settings.xmas, new Date(), parseFlag(typeof location !== 'undefined' ? location.search : ''), typeof navigator !== 'undefined' && !!navigator.webdriver);

/** The lit materials of the theme; world.ts sets their emissive strength from the night. */
export const xmasLights: { stall: THREE.MeshStandardMaterial[]; tree: THREE.MeshStandardMaterial[] } = { stall: [], tree: [] };

const URLS = ['assets/models/christmas-market.glb', 'assets/models/christmas-rink.glb', 'assets/models/christmas-garlands.glb'];
interface Part { geo: THREE.BufferGeometry; mat: THREE.Material; glow: boolean }
type Kit = Map<string, Part[]>;
let kitP: Promise<Kit> | null = null, stallMat: THREE.MeshStandardMaterial | null = null, treeMat: THREE.MeshStandardMaterial | null = null;

function loadKit(): Promise<Kit> {
  return kitP ??= Promise.all(URLS.map((u) => loadGltf(u))).then((gs) => {
    stallMat = new THREE.MeshStandardMaterial({ color: 0xffd59a, emissive: 0xffa850, emissiveIntensity: 0, roughness: 0.7 });
    treeMat = new THREE.MeshStandardMaterial({ color: 0xffc477, emissive: 0xffb45a, emissiveIntensity: 0, roughness: 0.6 });
    xmasLights.stall.push(stallMat); xmasLights.tree.push(treeMat);
    const kit: Kit = new Map(), own = new Map<string, THREE.Material>();
    for (const g of gs) {
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
        let top: THREE.Object3D = mesh; while (top.parent && top.parent !== g.scene) top = top.parent;
        const src = mesh.material as THREE.MeshStandardMaterial;
        let mat: THREE.Material;
        if (src.name === 'tree_lights') mat = treeMat!;
        else if (src.name === 'stall_glow') mat = stallMat!;
        else { mat = own.get(src.name) ?? own.set(src.name, src.clone()).get(src.name)!; }
        (kit.get(top.name) ?? kit.set(top.name, []).get(top.name)!).push({ geo: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mat, glow: mat === stallMat || mat === treeMat });
      });
    }
    return kit;
  }, (e) => { kitP = null; throw e; });
}

interface Item { m: THREE.Matrix4; lod: boolean }
const o3 = new THREE.Object3D();
const item = (x: number, y: number, z: number, rot: number, sx = 1, lodAt = false): Item => { o3.position.set(x, y, z); o3.rotation.set(0, rot, 0); o3.scale.set(sx, 1, 1); o3.updateMatrix(); return { m: o3.matrix.clone(), lod: lodAt }; };
/** One instanced mesh per primitive of node `name` (and of `name_lod` for the far items). */
function addSet(group: THREE.Group, kit: Kit, name: string, items: Item[], shadow = true): void {
  for (const far of [false, true]) {
    const list = items.filter((i) => i.lod === far); if (!list.length) continue;
    const parts = (far ? kit.get(name + '_lod') : null) ?? kit.get(name); if (!parts) continue;
    for (const p of parts) {
      const im = new THREE.InstancedMesh(p.geo, p.mat, list.length);
      list.forEach((it, i) => im.setMatrixAt(i, it.m));
      im.castShadow = shadow && !p.glow; im.receiveShadow = !p.glow; im.name = `xmas:${name}${far ? '_lod' : ''}`; im.userData.xmas = true;
      group.add(im);
    }
  }
}

interface Cur { near: THREE.Object3D; plan: Plan | null; plotId: string | null; group: THREE.Group | null; building: boolean; market: MarketPlan | null; garlands: GarlandPlan | null }
let cur: Cur | null = null;
const GROUND = 0.06;      // paving height of the ground plan (js/core/layers.ts, walk layer)

function construct(c: Cur, kit: Kit): THREE.Group {
  const plan = c.plan!, q = settings.quality, low = q === 'low', far = (x: number, z: number): boolean => low || Math.hypot(x, z) > CHRISTMAS.garlands.lodDist;
  const group = new THREE.Group(); group.name = 'christmas';
  const { space, walls } = spaceOf(plan);
  // market, tree and rink: by the cathedral (the largest landmark of the plot), cathedral plot only
  if (c.plotId === 'cathedral' && plan.site.landmarks.length) {
    const anchor = plan.site.landmarks.reduce((a, b) => (Math.abs(areaOf(b.r)) > Math.abs(areaOf(a.r)) && Math.hypot(b.r[0], b.r[1]) < 160 ? b : a));
    const m = c.market = planMarket(space, anchor.r, q);
    for (let k = 0; k < 3; k++) addSet(group, kit, `stall_${k}`, m.stalls.filter((s) => s.kind === k).map((s) => item(s.x, GROUND, s.z, s.rot, 1, far(s.x, s.z))));
    if (m.tree) addSet(group, kit, 'xmas_tree', [item(m.tree.x, GROUND, m.tree.z, 0, 1, far(m.tree.x, m.tree.z))]);
    if (m.rink) {
      addSet(group, kit, 'rink_boards', [item(m.rink.x, GROUND, m.rink.z, m.rink.rot, 1, far(m.rink.x, m.rink.z))]);
      addSet(group, kit, 'rink_ice', [item(m.rink.x, GROUND, m.rink.z, m.rink.rot, 1, far(m.rink.x, m.rink.z))], false);
      for (let k = 0; k < 3; k++) addSet(group, kit, `skater_${k}`, m.skaters.filter((s) => s.kind === k).map((s) => item(s.x, GROUND + 0.06, s.z, s.rot, 1, far(s.x, s.z))));
    }
    if (m.hut) addSet(group, kit, 'ticket_hut', [item(m.hut.x, GROUND, m.hut.z, m.hut.rot, 1, far(m.hut.x, m.hut.z))]);
  }
  // garlands across the streets: between house walls, else between poles at the kerbs
  const roads = plan.osm.roads.filter((r) => r.k === 'main' || r.k === 'street').map((r) => ({ p: r.p, w: r.w }));
  const rails = plan.tramBeds.map((b) => b.p);
  const g = c.garlands = planGarlands(roads, walls, space, rails, q);
  const H = CHRISTMAS.garlands.height;
  addSet(group, kit, 'garland_span', g.spans.map((s) => { const p = spanPose(s); return item(s.x0, H, s.z0, p.rot, p.scale, far(s.x0, s.z0)); }), false);
  addSet(group, kit, 'garland_star', g.spans.filter((_, i) => i % CHRISTMAS.garlands.starEvery === 0).map((s) => item((s.x0 + s.x1) / 2, H - CHRISTMAS.garlands.hang, (s.z0 + s.z1) / 2, 0, 1, far(s.x0, s.z0))), false);
  addSet(group, kit, 'garland_pole', g.poles.map((p) => item(p.x, GROUND, p.z, p.rot, 1, far(p.x, p.z))), true);
  // balconies of the panel blocks, in the bays the house kit gives them (near modules and baked far facades alike), and the lamp posts
  const bal: { x: number; y: number; z: number; rot: number; sx: number }[] = [];
  for (const h of (c.near.userData.panels ?? []) as { p: number[]; sign: number; storeys: number; seed: number }[]) bal.push(...panelBalconies(h.p, h.sign, h.storeys, h.seed));
  addSet(group, kit, 'garland_balcony', pickBalconies(bal.filter((b) => Math.hypot(b.x, b.z) <= CHRISTMAS.garlands.reach), q).map((b) => item(b.x, b.y, b.z, b.rot, b.sx, far(b.x, b.z))), false);
  addSet(group, kit, 'garland_post', pickPosts(plan.lamps).map((l) => item(l[0], l[1], l[2], 0, 1, far(l[0], l[2]))), false);
  c.near.add(group); return group;
}

function sync(): void {
  if (!cur) return;
  const on = xmasOn();
  if (on && !cur.group && !cur.building && cur.plan) {
    const mine = cur; mine.building = true;
    loadKit().then((kit) => { if (cur !== mine) return; mine.group = construct(mine, kit); mine.group.visible = xmasOn(); mine.building = false; }).catch(() => { mine.building = false; });
  }
  if (cur.group) cur.group.visible = on;
}
onSettings((k) => { if (k === 'xmas') sync(); });

export const Christmas = {
  /** A new near ring is on screen (js/level-scene.ts): the theme builds for it when it is on, and when it gets switched on later. */
  use(near: THREE.Object3D | null, plotId: string | null): void {
    const plan = (near?.userData.plan as Plan | undefined) ?? null;
    cur = near && plan ? { near, plan, plotId, group: null, building: false, market: null, garlands: null } : null;
    sync();
  },
  sync,
  /** For checks: every stall, the tree, the rink and the hut against the plan (houses, landmarks, objects, routes, lanes, tracks, the build site) and each other; `bad` counts the ones that are not clear. */
  audit(): { bad: number; things: number; notes: string[] } {
    const m = cur?.market, plan = cur?.plan; if (!m || !plan) return { bad: 0, things: 0, notes: [] };
    const { space } = spaceOf(plan), rings: [string, number[]][] = [...m.stalls.map((q, i): [string, number[]] => [`stall ${i}`, stallRing(q)])];
    if (m.tree) rings.push(['tree', treeRing(m.tree)]); if (m.rink) rings.push(['rink', rinkRing(m.rink)]); if (m.hut) rings.push(['hut', hutRing(m.hut)]);
    const notes: string[] = [];
    rings.forEach(([n, r], i) => { if (!clearOf(space, r, 0.05, 0, 0.05)) notes.push(n); });
    return { bad: notes.length, things: rings.length, notes };
  },
  /** For tests and checks: what was planned and built. */
  info(): { on: boolean; built: boolean; market: MarketPlan | null; garlands: GarlandPlan | null; meshes: number; draws: number } {
    let meshes = 0; cur?.group?.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) meshes++; });
    return { on: xmasOn(), built: !!cur?.group, market: cur?.market ?? null, garlands: cur?.garlands ?? null, meshes, draws: meshes };
  },
};

// ---- the Santa hat on Fero ----
let hatP: Promise<THREE.Object3D | null> | null = null;
const loadHat = (): Promise<THREE.Object3D | null> => (hatP ??= loadGltf('assets/models/christmas-hat.glb').then((g) => g.scene.getObjectByName('santa_hat') ?? null, () => { hatP = null; return null; }));
/** Puts the hat on (or takes it off) a foreman figure (assets/models/foreman.glb): a child of the bone `head`, in the rest frame of that bone, so it follows the head in every clip. */
export function dressFero(fig: THREE.Object3D | null | undefined): void {
  if (!fig) return;
  const on = xmasOn(), old = fig.getObjectByName('santa_hat_xmas');
  if (old) { old.visible = on; return; }
  if (!on) return;
  void loadHat().then((src) => {
    const head = fig.getObjectByName('head');
    if (!src || !head || fig.getObjectByName('santa_hat_xmas')) return;
    const hat = src.clone(true); hat.name = 'santa_hat_xmas'; hat.visible = xmasOn();
    hat.traverse((o) => { o.castShadow = false; o.frustumCulled = false; });
    head.add(hat);
  });
}
