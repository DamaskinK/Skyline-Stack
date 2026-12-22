// Stylised vegetation: full trees (several canopy lumps, light tops, per-tree tint, slight wind sway), hedge lumps, flower beds.
// All instanced; the sway runs in the vertex shader from one shared clock, so it costs no CPU and no extra draw calls.
import * as THREE from 'three';
import { settings } from './settings.js';
import { WINTER_TREES } from './config.js';
import { loadGltf } from './assets.js';
import { winterPick, winterUsesLod, winterShown } from './core/winter-trees.js';
import type { PlotView } from './core/winter-trees.js';
import { xmasOn } from './christmas.js';
import { stormU } from './storm-shader.js';
import { airU, AIR_BEND, AIR_BEND_DECL } from './air-shader.js';

const windTime = { value: 0 };
export function swayMaterial<M extends THREE.Material>(mat: M, amp = 0.02): M {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windTime; Object.assign(sh.uniforms, stormU, airU);
    sh.vertexShader = AIR_BEND_DECL + 'uniform float uWind; uniform vec4 uBz; uniform vec4 uBzWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float sw = max(transformed.y - 1.6, 0.0);
        float ph = uWind * 1.35 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.53;
        transformed.x += (sin(ph) + 0.4 * sin(ph * 2.3)) * ${amp.toFixed(3)} * sw;
        transformed.z += sin(ph * 1.1 + 1.7) * ${(amp * 0.6).toFixed(3)} * sw;
        if (uBz.x > 0.001) {   // S0022: in a blizzard the crowns bend with the gusts and shiver
          vec3 bzD = vec3(uBzWind.x, 0.0, uBzWind.y); float bzQ = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
          float bend = uBz.x * (0.025 + 0.075 * uBz.y + (0.012 + 0.02 * uBz.y) * (sin(ph * 4.1) + 0.6 * sin(ph * 7.3 + 1.0))) * sw;
          transformed.xz += vec2(dot(instanceMatrix[0].xyz, bzD), dot(instanceMatrix[2].xyz, bzD)) / sqrt(bzQ) * bend; transformed.y -= bend * bend * 0.2;
        }${AIR_BEND}
      #endif`);
  };
  return mat;
}
export const windClock: { frozen: number | null } = { frozen: null };   // the flicker check freezes the sway so two renders of one pose differ only by the camera move
export const windUniform = windTime;
const tick = () => { windTime.value = windClock.frozen ?? performance.now() / 1000; };

export const tickWind = tick;
type Part = [THREE.BufferGeometry, number, boolean];   // geometry, colour, tint (top lighter)
function merge(parts: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const [g0, c, shade] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, base = new THREE.Color(c), p = g.attributes.position;
    g.computeBoundingBox(); const bb = g.boundingBox as THREE.Box3, hgt = Math.max(1e-3, bb.max.y - bb.min.y);
    pos.push(...p.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < p.count; i++) {
      const k = shade ? 0.78 + 0.4 * (p.getY(i) - bb.min.y) / hgt : 1;
      col.push(Math.min(1, base.r * k), Math.min(1, base.g * k), Math.min(1, base.b * k));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const LUMPS: [number, number, number, number][] = [[0, 3.3, 0, 1.7], [1.05, 3.85, 0.45, 1.25], [-0.95, 3.7, -0.5, 1.3], [0.15, 4.75, -0.15, 1.1], [-0.35, 3.0, 1.0, 1.15], [0.7, 3.05, -1.0, 1.1]];
const GREENS = [0x29582a, 0x3a7032, 0x82823e];
const TINTS = [
  [0xffffff, 0xdce8d0, 0xc4d8c0, 0xe4eed4],                         // dark forest green
  [0xffffff, 0xe8f2c8, 0xd0e2b8, 0xf2e49a, 0xc8dcb8],               // mid olive green
  [0x78a858, 0x9ab868, 0xdcc85c, 0xffe06e, 0xc87d44],               // mixed olive, autumn yellow, russet brown
];
export function treeGeometry(v: number): THREE.BufferGeometry {
  const det = settings.quality === 'low' ? 0 : 1, rot = v * 2.1;
  const parts: Part[] = [[new THREE.CylinderGeometry(0.22, 0.38, 2.6, 6).translate(0, 1.3, 0), 0x7a5230, false]];
  LUMPS.forEach(([x, y, z, r], i) => {
    const c = Math.cos(rot), s = Math.sin(rot), k = 1 + 0.16 * Math.sin(i * 2.7 + v * 1.3);
    parts.push([new THREE.IcosahedronGeometry(r * k, det).scale(1, 0.88, 1).translate(x * c - z * s, y + (v - 1) * 0.14, x * s + z * c), GREENS[v], true]);
  });
  return merge(parts);
}
// Cheap trees of the far ring (S0005 15): `mid` = trunk and two crowns (about 50 triangles), `blob` = one crown (20 triangles, no trunk) for the crowd beyond 2 km.
export function farTreeGeometry(blob: boolean): THREE.BufferGeometry {
  if (blob) return merge([[new THREE.IcosahedronGeometry(2.6, 0).scale(1, 1.15, 1).translate(0, 4.6, 0), 0x33692e, true]]);
  return merge([[new THREE.CylinderGeometry(0.22, 0.36, 2.6, 5).translate(0, 1.3, 0), 0x7a5230, false],
    [new THREE.IcosahedronGeometry(2.1, 0).scale(1, 1.1, 1).translate(0, 4.0, 0), 0x2f5e2c, true], [new THREE.IcosahedronGeometry(1.5, 0).translate(0.7, 5.6, 0.3), 0x457834, true]]);
}
// Trees are [x, z, scale, variant]; returns the instanced meshes added to `group`.
export type TreeSpec = [number, number, number, number];
export function addTrees(group: THREE.Object3D, trees: TreeSpec[], baseY: number, view: PlotView = {}): void {   // view: the plot's floor-0 camera, for the decorated trees of Christmas (S0027)
  const entry: TreeSet = { greens: [], winter: [], mats: [], built: false, spots: [], view };
  const mat = swayMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  mat.userData.snowDust = true;
  const o = new THREE.Object3D(), c = new THREE.Color();
  for (let t = 0; t < 3; t++) {
    const list = trees.filter((q) => q[3] === t); if (!list.length) continue;
    const im = new THREE.InstancedMesh(treeGeometry(t), mat, list.length), pal = TINTS[t];
    list.forEach(([x, z, s], i) => {
      entry.spots.push([x, z, null as unknown as THREE.Matrix4]);
      const h = Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1;
      o.position.set(x, baseY, z); o.scale.set(s * (0.86 + h * 0.32), s * (0.82 + ((h * 7) % 1) * 0.44), s * (0.86 + h * 0.32)); o.rotation.y = x; o.updateMatrix(); im.setMatrixAt(i, o.matrix); entry.spots[entry.spots.length - 1][2] = o.matrix.clone();
      im.setColorAt(i, c.setHex(pal[Math.floor(h * 997) % pal.length]));
    });
    im.castShadow = true; im.receiveShadow = true; im.onBeforeRender = tick; im.userData.tree = true; im.userData.placed = 'tree'; group.add(im); entry.greens.push(im);
  }
  if (entry.greens.length) {
    sets.push(entry); entry.group = group;
    if (xmasOn() && parts) { buildWinter(entry, group); for (const g of entry.greens) g.visible = !winterOn; }   // Christmas mode: winter meshes are ready before the first frame
  }
}
// Hedge lumps [x, z, rotation, scale]: dark-green rounded blobs in rows.
export function addHedges(group: THREE.Object3D, list: [number, number, number, number][], baseY: number): void {
  if (!list.length) return;
  const g = merge([[new THREE.IcosahedronGeometry(0.62, 1).scale(1.35, 0.95, 1), 0x2f7a3a, true]]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  mat.userData.snowDust = true;
  const im = new THREE.InstancedMesh(g, mat, list.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach(([x, z, r, s], i) => {
    o.position.set(x, baseY + 0.45 * s, z); o.rotation.y = r; o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    im.setColorAt(i, c.setHex([0xffffff, 0xe8f6d0, 0xd6ecc6][i % 3]));
  });
  im.castShadow = true; im.receiveShadow = true; im.userData.placed = 'hedge'; group.add(im);
}
// Flower beds [x, z, rotation, length, width]: a soil bed with a scatter of coloured blooms, one instanced mesh each for soil and blooms.
export function addFlowerBeds(group: THREE.Object3D, beds: [number, number, number, number, number][], baseY: number, planned = true): void {   // planned: the beds of the placement plan (audited); the ground plan's own beds by entrances are not (S0006 04)
  if (!beds.length) return;
  const soil = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.22, 1).translate(0, 0.11, 0), new THREE.MeshStandardMaterial({ color: 0x5a3f2a, roughness: 1 }), beds.length);
  const PER = 26, bloom = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }), beds.length * PER);
  const o = new THREE.Object3D(), c = new THREE.Color(), COLS = [0xe8453c, 0xf2c230, 0xf5f0e6, 0xd85fa8, 0x8f6fd8, 0xf08a30];
  const rnd = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v); };
  beds.forEach(([x, z, r, l, w], i) => {
    o.position.set(x, baseY, z); o.rotation.set(0, r, 0); o.scale.set(l, 1, w); o.updateMatrix(); soil.setMatrixAt(i, o.matrix);
    const cs = Math.cos(r), sn = Math.sin(r), main = COLS[i % COLS.length], alt = COLS[(i * 3 + 2) % COLS.length];
    for (let k = 0; k < PER; k++) {
      const u = (rnd(i, k) - 0.5) * (l - 0.3), v = (rnd(k, i + 5) - 0.5) * (w - 0.3);
      o.position.set(x + u * cs + v * sn, baseY + 0.3 + rnd(i + 9, k) * 0.1, z - u * sn + v * cs); o.rotation.set(0, 0, 0); o.scale.setScalar(0.8 + rnd(k, i) * 0.7); o.updateMatrix();
      bloom.setMatrixAt(i * PER + k, o.matrix); bloom.setColorAt(i * PER + k, c.setHex(rnd(k * 3, i) > 0.35 ? main : alt));
    }
  });
  if (planned) soil.userData.placed = 'bed'; else { soil.name = 'gl-bed'; soil.userData.gl = bloom.userData.gl = true; } bloom.name = 'flower-blooms'; soil.receiveShadow = true; bloom.castShadow = false; bloom.receiveShadow = true; group.add(soil, bloom);
}

// ---- Winter trees (S0006 53): in Christmas mode the green trees swap for bare, snowy and festive ones at the same places ----
// Outside Christmas mode the green trees stay in place and receive the natural snow dusting from weather-look.ts.
// The instanced winter meshes of a set are built once, when the swap first shows, and the green and winter
// meshes only toggle `visible` afterwards. Lights of the festive spruces glow like the other lit materials (world.ts sets `winterLights`).
interface TreeSet { greens: THREE.InstancedMesh[]; winter: THREE.InstancedMesh[]; mats: THREE.Material[]; built: boolean; spots: [number, number, THREE.Matrix4][]; view: PlotView; group?: THREE.Object3D }
const sets: TreeSet[] = [];
export const winterLights: THREE.MeshStandardMaterial[] = [];
let winterOn = false, pruneAt = 0;
interface WinterPart { geo: THREE.BufferGeometry; lights: boolean }
let parts: Map<string, WinterPart[]> | null = null, loading = false;
let barkMat: THREE.MeshStandardMaterial | null = null, lightMat: THREE.MeshStandardMaterial | null = null;

let winterP: Promise<void> | null = null;
/** S0013 03: in Christmas mode the winter trees are loaded while a level loads (js/game.ts), never in the middle of play; a failed load can be tried again. */
export function preloadWinter(): Promise<void> {
  if (!xmasOn()) return Promise.resolve();
  loadWinter();
  return winterP ?? Promise.resolve();
}
// S0027: the firs are now the most common winter tree, so they are drawn slimmer than modelled and on a longer trunk (WINTER_TREES.fir*)
function slimFir(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.clone(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.5) p.setY(i, p.getY(i) + WINTER_TREES.firLift);
  return g.scale(WINTER_TREES.firWidth, WINTER_TREES.firHeight, WINTER_TREES.firWidth);
}
function loadWinter(): void {
  if (loading) return; loading = true;
  winterP = loadGltf('assets/models/winter-trees.glb').then((g) => {
    const m = new Map<string, WinterPart[]>();
    g.scene.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      let top: THREE.Object3D = mesh; while (top.parent && top.parent !== g.scene) top = top.parent;
      const mat = mesh.material as THREE.MeshStandardMaterial, lights = mat.name === 'tree_lights';
      (m.get(top.name) ?? m.set(top.name, []).get(top.name)!).push({ geo: top.name.startsWith('bare') ? mesh.geometry : slimFir(mesh.geometry), lights });
      if (lights && !lightMat) { lightMat = swayMaterial(new THREE.MeshStandardMaterial({ color: 0xffc477, emissive: 0xffb45a, emissiveIntensity: 0, roughness: 0.6 })); lightMat.userData.noSnow = true; winterLights.push(lightMat); }
    });
    barkMat = swayMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    barkMat.userData.noSnow = true;   // S0012 03: winter-trees.glb already carries its own snow caps and festive spruce colour
    parts = m;
  }, () => { loading = false; winterP = null; });   // a failed load: try again at the next level
}
function buildWinter(set: TreeSet, group: THREE.Object3D): void {
  if (!parts || !barkMat) return;
  set.built = true;
  const low = settings.quality === 'low', buckets = new Map<string, number[]>(), c = new THREE.Color();
  const names = winterPick(set.spots, set.view);
  set.spots.forEach(([x, z], i) => { const k = names[i] + (winterUsesLod(x, z, low) ? '_lod' : ''); (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(i); });
  for (const [name, idx] of buckets) for (const part of parts.get(name) ?? []) {
    const im = new THREE.InstancedMesh(part.geo, part.lights ? lightMat! : barkMat, idx.length);
    idx.forEach((si, j) => {
      const [x, z, m] = set.spots[si], h = Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1;
      im.setMatrixAt(j, m); im.setColorAt(j, c.setHex(part.lights ? 0xffffff : WINTER_TREES.tints[Math.floor(h * 997) % WINTER_TREES.tints.length]));
    });
    im.castShadow = !part.lights; im.receiveShadow = !part.lights; im.onBeforeRender = tick; im.userData.tree = true; im.visible = winterOn; group.add(im); set.winter.push(im);
  }
}
/** Per frame: in Christmas mode show the winter trees while the snow cover is up (`snow` = weather-look's blended cover); otherwise keep the green ones (dusted by weather-look.ts). */
export function updateWinterTrees(snow: number): void {
  const on = winterShown(snow, winterOn, xmasOn());
  if (!on && !winterOn) return;
  if (pruneAt-- <= 0) { pruneAt = 120; for (let i = sets.length - 1; i >= 0; i--) { let o: THREE.Object3D | null = sets[i].greens[0]; while (o?.parent) o = o.parent; if (!(o as THREE.Scene | null)?.isScene && !o?.userData?.keepTrees) sets.splice(i, 1); } }
  if (on && !parts) return;   // still loading: the green trees stay a moment longer
  winterOn = on;
  for (const s of sets) {
    if (on && !s.built && s.greens[0].parent) buildWinter(s, s.greens[0].parent);
    for (const g of s.greens) g.visible = !on;
    for (const w of s.winter) w.visible = on;
  }
}
