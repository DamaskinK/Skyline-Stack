// Christmas Kosice on screen (S0006 14): the market, the big tree and the rink by the cathedral, garlands over the streets, on balconies and lamp posts,
// and the Santa hat on Fero. The rules and the plan are pure (js/core/christmas.ts); this file loads the Blender models (scripts/blender/christmas-kit.py) and sets them as instances.
// One InstancedMesh per node and material, the `_lod` meshes beyond CHRISTMAS.garlands.lodDist metres and on Low. The theme builds once per level (when it is first on) and only toggles `visible` afterwards.
// Lit materials (`tree_lights`, `stall_glow`) glow at night like the other lit things (world.ts reads `xmasLights`); snow on roofs and stalls comes from the weather's surface patch (js/weather-look.ts).
import * as THREE from 'three';
import { settings } from './settings.js';
import { campaign } from './campaign.js';
import { loadGltf } from './assets.js';
import { CHRISTMAS } from './config.js';
import { spaceOf, areaOf, parseFlag, xmasActive, planMarket, planGarlands, pickBalconies, pickPosts, panelBalconies, spanPose, clearOf, stallRing, rinkRing, hutRing, treeRing, skaterAt } from './core/christmas.js';
import type { MarketPlan, GarlandPlan } from './core/christmas.js';
import type { Plan } from './core/placement.js';

/** Would the theme be on with this mode: the URL flag beats the setting; Auto follows the date (and stays off under browser automation, so the other checks do not depend on the calendar). */
export const xmasWouldBe = (mode: typeof settings.xmas): boolean => campaign === 'xmas' || xmasActive(mode, new Date(), parseFlag(typeof location !== 'undefined' ? location.search : ''), typeof navigator !== 'undefined' && !!navigator.webdriver);
// S0013 03: the theme is decided once, when a level starts to load (`Christmas.prepare`), and holds for that scene: every plot of the run, the story lines, Fero's hat.
// Changing the setting afterwards changes nothing on screen; the next level (or a restart of this one) reads it again.
let latched: boolean | null = null;
/** Is the theme on in the scene that is loaded (before any level: by the setting). */
export const xmasOn = (): boolean => latched ?? xmasWouldBe(settings.xmas);

/** The lit materials of the theme; world.ts sets their emissive strength from the night. */
export const xmasLights: { stall: THREE.MeshStandardMaterial[]; tree: THREE.MeshStandardMaterial[] } = { stall: [], tree: [] };

const URLS = ['assets/models/christmas-market.glb', 'assets/models/christmas-rink.glb', 'assets/models/christmas-garlands.glb'];
interface Part { geo: THREE.BufferGeometry; mat: THREE.Material; glow: boolean }
type Kit = Map<string, Part[]>;
let kit_: Kit | null = null, kitP: Promise<Kit> | null = null, stallMat: THREE.MeshStandardMaterial | null = null, treeMat: THREE.MeshStandardMaterial | null = null;

function loadKit(): Promise<Kit> {
  return kitP ??= Promise.all(URLS.map((u) => loadGltf(u))).then((gs) => {
    stallMat = new THREE.MeshStandardMaterial({ color: 0xffd59a, emissive: 0xffa850, emissiveIntensity: 0, roughness: 0.7 });
    treeMat = new THREE.MeshStandardMaterial({ color: 0xffc477, emissive: 0xffb45a, emissiveIntensity: 0, roughness: 0.6 });
    stallMat.userData.noSnow = true; treeMat.userData.noSnow = true;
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
        else { mat = own.get(src.name) ?? own.set(src.name, Object.assign(src.clone(), { userData: { ...src.userData, noSnow: true } })).get(src.name)!; }
        (kit.get(top.name) ?? kit.set(top.name, []).get(top.name)!).push({ geo: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mat, glow: mat === stallMat || mat === treeMat });
      });
    }
    return (kit_ = kit);
  }, (e) => { kitP = null; throw e; });
}

interface Item { m: THREE.Matrix4; lod: boolean }
const o3 = new THREE.Object3D();
const item = (x: number, y: number, z: number, rot: number, sx = 1, lodAt = false): Item => { o3.position.set(x, y, z); o3.rotation.set(0, rot, 0); o3.scale.set(sx, 1, 1); o3.updateMatrix(); return { m: o3.matrix.clone(), lod: lodAt }; };
/** One instanced mesh per primitive of node `name` (and of `name_lod` for the far items). */
function addSet(group: THREE.Group, kit: Kit, name: string, items: Item[], shadow = true): THREE.InstancedMesh[] {
  const out: THREE.InstancedMesh[] = [];
  for (const far of [false, true]) {
    const list = items.filter((i) => i.lod === far); if (!list.length) continue;
    const parts = (far ? kit.get(name + '_lod') : null) ?? kit.get(name); if (!parts) continue;
    for (const p of parts) {
      const im = new THREE.InstancedMesh(p.geo, p.mat, list.length);
      list.forEach((it, i) => im.setMatrixAt(i, it.m));
      im.castShadow = shadow && !p.glow; im.receiveShadow = !p.glow; im.name = `xmas:${name}${far ? '_lod' : ''}`; im.userData.xmas = true;
      group.add(im); out.push(im);
    }
  }
  return out;
}

interface Cur { near: THREE.Object3D; plan: Plan | null; plotId: string | null; group: THREE.Group | null; market: MarketPlan | null; garlands: GarlandPlan | null }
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
      // S0013 10: the skaters glide (js/core/christmas.ts skaterAt): their instances move with the page clock, before each draw; one LOD choice for the whole rink
      const rk = m.rink, n = m.skaters.length, lodR = far(rk.x, rk.z);
      for (let k = 0; k < 3; k++) {
        const idx = m.skaters.map((s, i) => (s.kind === k ? i : -1)).filter((i) => i >= 0), at = (i: number, t: number): Item => { const p = skaterAt(rk, i, n, t); return item(p.x, GROUND + 0.06, p.z, p.rot, 1, lodR); };
        const ims = addSet(group, kit, `skater_${k}`, idx.map((i) => at(i, 0)));
        let last = -1;
        const glide = (): void => { const t = performance.now() / 1000; if (t === last) return; last = t; for (const im of ims) { idx.forEach((i, j) => im.setMatrixAt(j, at(i, t).m)); im.instanceMatrix.needsUpdate = true; } };
        for (const im of ims) { im.frustumCulled = false; im.onBeforeRender = glide; }
      }
    }
    if (m.hut) addSet(group, kit, 'ticket_hut', [item(m.hut.x, GROUND, m.hut.z, m.hut.rot, 1, far(m.hut.x, m.hut.z))]);
  }
  // garlands across the streets and Hlavna pedestrian promenade: between house walls, wall-to-pole, or between kerb poles
  const roads = [
    ...plan.hlavnaWalks.map((p) => ({ p, w: 6 })),
    ...plan.osm.roads.filter((r) => r.k === 'main' || r.k === 'street' || (r.k === 'walk' && r.w >= 4)).map((r) => ({ p: r.p, w: r.w })),
  ];
  const rails = plan.tramBeds.map((b) => b.p);
  const avoid: [number, number][] = [...plan.lamps.map((l): [number, number] => [l[0], l[2]]), ...plan.poles.map((p): [number, number] => [p[0], p[1]])];
  const g = c.garlands = planGarlands(roads, walls, space, rails, q, avoid, plan.site.landmarks);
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

/** Builds the theme for the near ring: at once, the models are already loaded by `prepare` (a failed load leaves the level plain). */
function build(c: Cur): void {
  if (!latched || !kit_ || !c.plan) return;
  c.group = construct(c, kit_);
}

export const Christmas = {
  /** A level starts to load (js/game.ts): decide the theme for it and load everything it needs (market, rink, garlands, hat), so the scene is built without waiting. Never rejects: on a failed load the level is plain. */
  async prepare(): Promise<void> {
    latched = xmasWouldBe(settings.xmas);
    if (!latched) return;
    try { await Promise.all([loadKit(), loadHat()]); } catch { latched = false; }
  },
  /** True when the theme the loaded scene was built with is not the one the setting asks for now (the menu scene must not be reused). */
  stale: (): boolean => latched !== null && latched !== xmasWouldBe(settings.xmas),
  /** A new near ring is on screen (js/level-scene.ts): the theme is built into it now when it is on. */
  use(near: THREE.Object3D | null, plotId: string | null): void {
    const plan = (near?.userData.plan as Plan | undefined) ?? null;
    cur = near && plan ? { near, plan, plotId, group: null, market: null, garlands: null } : null;
    if (cur) build(cur);
  },
  /** The market of the scene on screen (null when the theme is off or the plot has none): js/fx.ts sends visitors to its stalls. */
  market: (): MarketPlan | null => (cur?.group ? cur.market : null),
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
