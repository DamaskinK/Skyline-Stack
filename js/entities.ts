/*
 * File:    js/entities.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Meshes of the floor blocks, foundations, roofs and the tower crane.
 */
// Meshes the game creates and moves: floor blocks, the lobby, roofs and the tower crane.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG } from './config.js';
import type { TaaMover } from './taa.js';
import { scene, camera, atm, blockMats, glowMats, craneFog } from './world.js';
import { loadGltf } from './assets.js';
import { xmasOn } from './christmas.js';
import { BUILDING_TYPES } from './building-types.js';
import type { BuildingType, Vec3 } from './types.js';
import { setCraneHint } from './birds.js';
import { facade, roofTex, specialRoofTex, lobbyTexture, latticeTex, canvas2d, toTex } from './textures.js';
import { roomGlass } from './house-kit.js';
import { settings } from './settings.js';
import { drawTogether } from './low-batch.js';
import { PLOT_KIT_IDS, floorNodeName, kitMaterialKind, isSpecialKind, specialFloorNode, specialPartLook, SPECIAL_TRIM, SPECIAL_BODY, SPECIAL_BODY_RECOLOUR, recolourVertex } from './core/tower-kits.js';
import type { KitMaterialKind, SpecialKind, SpecialLook } from './core/tower-kits.js';

// Blender models of tower blocks: default panel kit (tower.glb) plus one themed kit per Kosice plot (S0006 28/29).
// Without a kit (another city, or before the level assets load) the textured boxes below stand in.
interface Part { geo: THREE.BufferGeometry; kind: KitMaterialKind; mat?: THREE.Material }
type TowerKit = Map<string, Part[]>;
const parsedKits = new WeakMap<THREE.Object3D, TowerKit>();
let towerKit: TowerKit | null = null;
const plotKits = new Map<string, TowerKit>();
let towerBody: THREE.MeshStandardMaterial | null = null, towerGlass: THREE.MeshStandardMaterial | null = null;
let towerWarmGlass: THREE.MeshStandardMaterial | null = null, towerGold: THREE.MeshStandardMaterial | null = null;

function ensureMaterials(): void {
  towerBody ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  towerGlass ??= roomGlass();
  towerWarmGlass ??= (() => {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffcf7a,
      emissive: 0xffa630,
      emissiveIntensity: 0.28,
      roughness: 0.15,
      metalness: 0.2,
    });
    m.userData.dayGlow = 0.28;
    m.userData.envScale = 2.2;
    glowMats.push(m);
    return m;
  })();
  towerGold ??= (() => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xfff4d0,
      metalness: 0.62,
      roughness: 0.22,
      emissive: 0xb8760e,
      emissiveIntensity: 0.22,
    });
    m.userData.envScale = 3.2;
    return m;
  })();
}

function parseTowerKit(root: THREE.Object3D): TowerKit {
  const cached = parsedKits.get(root);
  if (cached) return cached;
  ensureMaterials();
  const kit: TowerKit = new Map();
  root.updateMatrixWorld(true);
  for (const node of root.children) {
    const list: Part[] = [];
    node.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const kind = kitMaterialKind(srcMat?.name ?? '');
      let mat: THREE.Material | undefined;
      if (kind === 'brick' && srcMat) {
        const std = srcMat as THREE.MeshStandardMaterial;
        if (!std.vertexColors || std.roughness !== 0.92) {
          std.vertexColors = true;
          std.roughness = 0.92;
          std.needsUpdate = true;
        }
        mat = std;
      }
      list.push({ geo: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), kind, mat });
    });
    kit.set(node.name, list);
  }
  parsedKits.set(root, kit);
  return kit;
}

export function setTowerKit(root: THREE.Object3D | null | undefined): void {
  towerKit = root ? parseTowerKit(root) : null;
}

export function setPlotTowerKits(assets: Record<string, unknown> | null | undefined): void {
  plotKits.clear();
  if (!assets) return;
  for (const [plotId, assetId] of Object.entries(PLOT_KIT_IDS)) {
    const root = assets[assetId] as THREE.Object3D | undefined;
    if (root) plotKits.set(plotId, parseTowerKit(root));
  }
}

function materialForPart(p: Part): THREE.Material {
  if (p.kind === 'brick' && p.mat) return p.mat;
  if (p.kind === 'warmglass') return towerWarmGlass as THREE.Material;
  if (p.kind === 'glass') return towerGlass as THREE.Material;
  if (p.kind === 'gold') return towerGold as THREE.Material;
  return towerBody as THREE.Material;
}

// S0019 02: the materials of heavy, light and bouncy floors (js/core/tower-kits.ts): the gold floor's trim in the kind's trim (the gold trim's
// shading kept as luminance), room glass or pale glass for its panes, the body darker (heavy) or paler (light)
const specialMats = new Map<SpecialLook, THREE.Material>();
const AU_LUMA = 0.636;                                     // linear luminance of the gold trim's main vertex colour (0xffc94f)
function specialMaterial(look: SpecialLook, p: Part): THREE.Material {
  if (look === 'brick') return materialForPart(p);
  const hit = specialMats.get(look); if (hit) return hit;
  let m: THREE.MeshStandardMaterial;
  if (look === 'glass') return towerGlass as THREE.Material;
  if (look === 'pale-glass') {
    m = roomGlass();
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.72, 0.80), 0.55);\n#include <emissivemap_fragment>'); };
    m.customProgramCacheKey = () => 'kit-glass-pale';
    m.roughness = 0.12; m.metalness = 0.25; m.userData.envScale = 2.4;
  } else if (look.startsWith('trim-')) {
    const t = SPECIAL_TRIM[look.slice(5) as SpecialKind];
    m = new THREE.MeshStandardMaterial({ vertexColors: true, color: t.color, metalness: t.metalness, roughness: t.roughness, emissive: t.color, emissiveIntensity: t.glow });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb = diffuse * clamp(dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${AU_LUMA}, 0.0, 1.3);`); };
    m.customProgramCacheKey = () => `kit-${look}`;
    m.userData.envScale = t.metalness > 0.4 ? 2.4 : 1.4;
  } else {
    const b = look === 'body-heavy' ? SPECIAL_BODY.heavy : look === 'body-light' ? SPECIAL_BODY.light : SPECIAL_BODY.bouncy;
    if (b.k === 1 && b.pale === 0) return towerBody as THREE.Material;
    m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: look === 'body-heavy' ? 0.78 : 0.8 });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb * ${b.k.toFixed(3)}, vec3(0.86), ${b.pale.toFixed(3)});`); };
    m.customProgramCacheKey = () => `kit-${look}`;
  }
  specialMats.set(look, m); return m;
}

// the body of a special floor of a plot whose gold floor changed the wall colour gets the normal wall back (js/core/tower-kits.ts), cloned once
const recoloured = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function specialBodyGeo(geo: THREE.BufferGeometry, plotId: string | null | undefined): THREE.BufferGeometry {
  const pairs = plotId ? SPECIAL_BODY_RECOLOUR[plotId] : undefined, col = geo.getAttribute('color');
  if (!pairs || !col) return geo;
  const hit = recoloured.get(geo); if (hit) return hit;
  const out = geo.clone(), c = out.getAttribute('color');
  for (let i = 0; i < c.count; i++) { const v = recolourVertex(c.getX(i), c.getY(i), c.getZ(i), pairs); if (v) c.setXYZ(i, v[0], v[1], v[2]); }
  recoloured.set(geo, out); return out;
}

function towerParts(g: THREE.Object3D, kit: TowerKit | null | undefined, name: string, special?: SpecialKind, plotId?: string | null): boolean {
  const parts = kit?.get(name); if (!parts || !parts.length) return false;
  for (const p of parts) {
    const isGlass = p.kind === 'glass' || p.kind === 'warmglass';
    const geo = special && p.kind === 'detail' ? specialBodyGeo(p.geo, plotId) : p.geo;
    const m = new THREE.Mesh(geo, special ? specialMaterial(specialPartLook(special, p.kind), p) : materialForPart(p));
    m.castShadow = !isGlass; m.receiveShadow = true; g.add(m); drawTogether(m);
  }
  return true;
}

function kitFor(plotId?: string | null): TowerKit | null {
  return plotId ? (plotKits.get(plotId) ?? null) : null;
}
const signMats = new Map<string, THREE.MeshStandardMaterial>();
function signMaterial(text: string): THREE.MeshStandardMaterial {
  const hit = signMats.get(text); if (hit) return hit;
  const [c, x] = canvas2d(512, 48), [ce, xe] = canvas2d(512, 48);
  x.fillStyle = '#2f6f5e'; x.fillRect(0, 0, 512, 48); xe.fillStyle = '#000'; xe.fillRect(0, 0, 512, 48);
  for (const [g, col] of [[x, '#f4f1e8'], [xe, '#ffe9b0']] as [CanvasRenderingContext2D, string][]) {
    g.fillStyle = col; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 26, 480);
  }
  const m = new THREE.MeshStandardMaterial({ map: toTex(c), emissiveMap: toTex(ce), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
  glowMats.push(m); signMats.set(text, m); return m;
}

const boxGeo = new THREE.BoxGeometry(CFG.W * 0.985, CFG.H * 0.985, CFG.D * 0.985);
const warnGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(CFG.W * 1.04, CFG.H * 1.02, CFG.D * 1.04));
const warnMat = new THREE.LineBasicMaterial({ color: 0xff3344 });
const topMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 1 });
const specialRoofMats = new Map<string, THREE.MeshStandardMaterial>();
function specialRoofMat(kind: 'light' | 'heavy' | 'bouncy'): THREE.MeshStandardMaterial {
  const hit = specialRoofMats.get(kind); if (hit) return hit;
  const t = specialRoofTex(kind);
  const m = new THREE.MeshStandardMaterial({
    map: t.map, bumpMap: t.bump, bumpScale: kind === 'heavy' ? 0.04 : 0.025,
    roughness: kind === 'bouncy' ? 0.42 : kind === 'light' ? 0.5 : 0.58,
    metalness: kind === 'heavy' ? 0.34 : kind === 'light' ? 0.08 : 0.04,
  });
  specialRoofMats.set(kind, m);
  return m;
}

// materials are shared per colour and facade variant
function blockMaterial(hex: number, variant: number, gold: boolean, style: string) {
  const key = `${hex}-${variant}-${gold}-${style}`;
  const hit = blockMats.get(key); if (hit) return hit;
  const fa = facade(hex, variant, { gold, style });
  const isHeavy = style === 'heavy', isBouncy = style === 'bouncy', isLight = style === 'light';
  const side = new THREE.MeshStandardMaterial({
    map: fa.map, emissiveMap: fa.emis, emissive: 0xffffff, emissiveIntensity: 0,
    bumpMap: fa.bump, bumpScale: isHeavy ? 0.045 : isBouncy ? 0.035 : isLight ? 0.015 : 0,
    roughness: gold ? 0.3 : isBouncy ? 0.36 : isLight ? 0.45 : isHeavy ? 0.56 : 0.75,
    metalness: gold ? 0.6 : isHeavy ? 0.34 : isLight ? 0.08 : isBouncy ? 0.04 : 0,
  });
  side.userData.gold = gold;
  const top = (isHeavy || isLight || isBouncy) ? specialRoofMat(style as 'light' | 'heavy' | 'bouncy') : topMat;
  const arr = [side, side, top, top, side, side];
  blockMats.set(key, arr); return arr;
}
// Relief of a prefab panel floor, shared by every floor: window sills and lintels, a loggia slab with its railing under the
// windows and a slab-edge ledge, on all four faces. Positions follow the panel facade texture (4 windows per face, see textures.js).
let panelReliefGeo: THREE.BufferGeometry | null = null;
const reliefMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
function panelRelief() {
  if (panelReliefGeo) return panelReliefGeo;
  const parts: THREE.BufferGeometry[] = [], H = CFG.H;
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, ry: number, hex: number) => {   // x/y/z in the face's frame: z = out of the wall (face at z = half depth)
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).rotateY(ry), c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); parts.push(g);
  };
  const fy = (f: number) => -H / 2 + f * H;                          // height fraction from the floor's underside
  for (let face = 0; face < 4; face++) {
    const ry = face * Math.PI / 2, half = (face % 2 ? CFG.D : CFG.W) * 0.985 / 2, wide = half * 2;
    for (let i = 0; i < 4; i++) {
      const x = (-0.375 + i * 0.25) * wide;
      add(0.7, 0.07, 0.15, x, fy(0.406) - 0.02, half + 0.07, ry, 0xf2eee4);        // sill
      add(0.64, 0.08, 0.1, x, fy(0.875) + 0.03, half + 0.045, ry, 0xf2eee4);       // lintel
    }
    add(wide * 0.94, 0.07, 0.34, 0, fy(0.18), half + 0.15, ry, 0xcfc9bb);          // loggia slab
    add(wide * 0.94, 0.3, 0.05, 0, fy(0.18) + 0.18, half + 0.31, ry, 0xe6e1d4);    // railing
    add(wide, 0.06, 0.07, 0, fy(1) - 0.04, half + 0.035, ry, 0xb8b3a6);            // slab edge
  }
  const merged = mergeGeometries(parts);   // never null: every part has the same attributes
  panelReliefGeo = merged; return merged;
}
export function makeBlockMesh(hex: number, golden: boolean | undefined, variant = 0, style = '', lod = settings.quality === 'low' ? 1 : 0, plotId: string | null = null) {
  const g = new THREE.Group();
  const plotKit = kitFor(plotId);
  const special = !golden && isSpecialKind(style) ? style : undefined;
  if (plotKit && towerParts(g, plotKit, special ? specialFloorNode(special, lod) : floorNodeName(variant, !!golden, lod), special, plotId)) {
    const warn = new THREE.LineSegments(warnGeo, warnMat); warn.visible = false; g.add(warn);
    g.userData.warn = warn; scene.add(g); return g;
  }
  if (style === 'panel' && !golden && towerParts(g, towerKit, floorNodeName(variant, false, lod))) {
    const warn = new THREE.LineSegments(warnGeo, warnMat); warn.visible = false; g.add(warn);
    g.userData.warn = warn; scene.add(g); return g;
  }
  const body = new THREE.Mesh(boxGeo, blockMaterial(hex, variant, !!golden, style)); body.castShadow = true; body.receiveShadow = true; g.add(body);
  if (style === 'panel' && !golden) { const rel = new THREE.Mesh(panelRelief(), reliefMat); rel.castShadow = true; rel.receiveShadow = true; g.add(rel); }
  const warn = new THREE.LineSegments(warnGeo, warnMat); warn.visible = false; g.add(warn);
  g.userData.warn = warn;
  scene.add(g); return g;
}
const lobbyMats = new Map<string, THREE.MeshStandardMaterial>();
function lobbyMaterial(style: string, sign: string) {
  const key = `${style}-${sign}`;
  const hit = lobbyMats.get(key); if (hit) return hit;
  const t = lobbyTexture(style, sign);
  const m = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emis, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 });
  glowMats.push(m); lobbyMats.set(key, m); return m;
}
const stepMat = new THREE.MeshStandardMaterial({ color: 0x9a968c }), planterMat = new THREE.MeshStandardMaterial({ color: 0x7b6a58 }), bushMat = new THREE.MeshStandardMaterial({ color: 0x3f8f3a, flatShading: true });
const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2f6f5e, roughness: 0.6 }), canopyTrim = new THREE.MeshStandardMaterial({ color: 0xeee9dc });
// bx, bz: position; typeId: building type; city: city name for the sign when the type has none
export function makeFoundation(bx: number, bz: number, typeId: string = 'panel', city = '', plotId: string | null = null) {
  const bt = (BUILDING_TYPES as Record<string, BuildingType>)[typeId] || BUILDING_TYPES.panel;
  const g = new THREE.Group();
  const kit = kitFor(plotId) ?? (bt.facade === 'panel' ? towerKit : null);
  if (kit && towerParts(g, kit, 'tw_lobby')) {
    const sign = kit.get('tw_sign')?.[0];
    if (sign) { const m = new THREE.Mesh(sign.geo, signMaterial(bt.sign || (city || 'CITY').toUpperCase())); m.receiveShadow = true; g.add(m); }
    g.position.set(bx, 0, bz); scene.add(g); return g;
  }
  const side = lobbyMaterial(bt.facade, bt.sign || (city || 'CITY').toUpperCase());
  const m = new THREE.Mesh(new THREE.BoxGeometry(CFG.W * 1.3, CFG.FOUND_H, CFG.D * 1.3), [side, side, topMat, topMat, side, side]);
  m.castShadow = true; m.receiveShadow = true; m.position.y = CFG.FOUND_H / 2; g.add(m);
  const step = new THREE.Mesh(new THREE.BoxGeometry(CFG.W * 1.7, 0.25, CFG.D * 1.7), stepMat); step.position.y = 0.12; step.receiveShadow = true; g.add(step);
  // entrance canopy over the door
  const front = CFG.D * 0.65;
  const can = new THREE.Mesh(new THREE.BoxGeometry(CFG.W * 0.5, 0.12, 0.9), canopyMat); can.position.set(0, 1.45, front + 0.4); can.castShadow = true;
  const rim = new THREE.Mesh(new THREE.BoxGeometry(CFG.W * 0.5 + 0.1, 0.1, 0.08), canopyTrim); rim.position.set(0, 1.38, front + 0.85);
  g.add(can, rim);
  for (const s of [-1, 1]) {   // planters by the door
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.8), planterMat); p.position.set(s * 1.6, 0.55, CFG.D * 0.65 + 0.7);
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), bushMat); b.position.set(s * 1.6, 1.15, CFG.D * 0.65 + 0.7);
    g.add(p, b);
  }
  g.position.set(bx, 0, bz); scene.add(g); return g;
}

// The top of a finished tower, one per building type. Built around y = 0 at the roof, x/z centred; not added to the scene.
const mat = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
const crownMats = { concrete: mat(0xb9b5ab), dark: mat(0x3b3f52), slate: mat(0x4a4f5e), terracotta: mat(0xa3472e), glass: mat(0x7fc4e0, { roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.8 }), steel: mat(0xd0d4da, { metalness: 0.7, roughness: 0.3 }), stone: mat(0xcdb98e), gold: mat(0xe7c75a, { metalness: 0.6, roughness: 0.3 }), neon: new THREE.MeshBasicMaterial({ color: 0xff5fd2 }) };
const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.castShadow = true; return o; };
const CROWNS: Record<string, (g: THREE.Group) => void> = {
  // flat roof with a parapet and a small lift house
  panel(g) {
    if (towerParts(g, towerKit, 'tw_crown')) return;
    const W = CFG.W, D = CFG.D, p = 0.14, h = 0.45, c = crownMats.concrete;
    g.add(box(W * 1.04, 0.12, D * 1.04, crownMats.dark, 0, 0, 0));
    g.add(box(W * 1.04, h, p, c, 0, 0.12, D * 0.51), box(W * 1.04, h, p, c, 0, 0.12, -D * 0.51), box(p, h, D * 1.04, c, W * 0.51, 0.12, 0), box(p, h, D * 1.04, c, -W * 0.51, 0.12, 0));
    g.add(box(1.4, 1.0, 1.2, c, -0.8, 0.12, -0.6), box(1.5, 0.12, 1.3, crownMats.dark, -0.8, 1.12, -0.6));
    g.add(box(0.5, 0.35, 0.5, crownMats.slate, 1.0, 0.12, 0.7));
  },
  // mansard roof with dormers
  hotel(g) {
    g.add(box(CFG.W * 1.04, 0.15, CFG.D * 1.04, crownMats.stone, 0, 0, 0));
    const m = new THREE.Mesh(new THREE.CylinderGeometry(CFG.W * 0.42, CFG.W * 0.74, 1.3, 4, 1), crownMats.slate);
    m.rotation.y = Math.PI / 4; m.position.y = 0.15 + 0.65; m.castShadow = true; g.add(m);
    for (const [x, z, r] of [[-0.9, 1.35, 0], [0.9, 1.35, 0], [-0.9, -1.35, Math.PI], [0.9, -1.35, Math.PI], [1.35, 0, Math.PI / 2], [-1.35, 0, -Math.PI / 2]]) {
      const d = new THREE.Group();
      d.add(box(0.6, 0.5, 0.45, crownMats.stone, 0, 0, 0), box(0.4, 0.3, 0.05, crownMats.glass, 0, 0.1, 0.23));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.35, 4), crownMats.terracotta); roof.rotation.y = Math.PI / 4; roof.position.y = 0.67; d.add(roof);
      d.position.set(x * 0.9, 0.35, z * 0.78); d.rotation.y = r; g.add(d);
    }
    g.add(box(0.35, 0.8, 0.35, crownMats.terracotta, 0.6, 1.2, -0.4));
  },
  // glass crown
  office(g) {
    g.add(box(CFG.W * 1.04, 0.2, CFG.D * 1.04, crownMats.concrete, 0, 0, 0));
    g.add(box(CFG.W * 0.8, 1.3, CFG.D * 0.8, crownMats.glass, 0, 0.2, 0));
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.add(box(0.12, 1.3, 0.12, crownMats.steel, x * CFG.W * 0.4, 0.2, z * CFG.D * 0.4));
    g.add(box(CFG.W * 0.86, 0.12, CFG.D * 0.86, crownMats.steel, 0, 1.5, 0));
  },
  // spire
  glass(g) {
    g.add(box(CFG.W * 1.0, 0.2, CFG.D * 1.0, crownMats.steel, 0, 0, 0));
    const s = new THREE.Mesh(new THREE.ConeGeometry(CFG.W * 0.38, 4.6, 4), crownMats.glass); s.rotation.y = Math.PI / 4; s.position.y = 0.2 + 2.3; s.castShadow = true; g.add(s);
  },
  // stepped crown
  deco(g) {
    const S = [[1.04, 0.35], [0.82, 0.7], [0.6, 0.8], [0.38, 0.9]]; let y = 0;
    for (const [k, h] of S) { g.add(box(CFG.W * k, h, CFG.D * k, y === 0 ? crownMats.stone : crownMats.stone, 0, y, 0)); g.add(box(CFG.W * k + 0.08, 0.08, CFG.D * k + 0.08, crownMats.gold, 0, y + h, 0)); y += h + 0.08; }
    g.add(box(0.12, 1.2, 0.12, crownMats.gold, 0, y, 0));
  },
  // lit sign frame
  neon(g) {
    g.add(box(CFG.W * 1.04, 0.2, CFG.D * 1.04, crownMats.dark, 0, 0, 0));
    const W = CFG.W * 0.96, t = 0.1;
    g.add(box(W, t, t, crownMats.neon, 0, 0.2, 0), box(W, t, t, crownMats.neon, 0, 1.6, 0), box(t, 1.5, t, crownMats.neon, -W / 2, 0.2, 0), box(t, 1.5, t, crownMats.neon, W / 2, 0.2, 0));
    g.add(box(W * 0.6, 0.12, 0.12, crownMats.neon, 0, 0.9, 0));
  },
};
export function makeCrown(typeId: string = 'panel', plotId: string | null = null) {
  const bt = (BUILDING_TYPES as Record<string, BuildingType>)[typeId] || BUILDING_TYPES.panel;
  const g = new THREE.Group();
  const plotKit = kitFor(plotId);
  if (plotKit && towerParts(g, plotKit, 'tw_crown')) return g;
  (CROWNS[bt.crown] || CROWNS.panel)(g); return g;
}
// A crown standing in the scene (menu demo tower).
export function makeRoof(pos: THREE.Vector3, typeId: string = 'panel', plotId: string | null = null) {
  const g = makeCrown(typeId, plotId); g.position.copy(pos); scene.add(g); return g;
}

// ── tower crane: Blender GLB rig (assets/models/crane.glb, S0011 03) with procedural fallback before load ──
const latMat = (t: THREE.Texture) => stretchFog(new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }));
// the crane stretches its fog distance (craneFog, world.ts) and stays clean of blotchy snow patches on thin lattice steel
const stretchFog = <M extends THREE.Material>(m: M): M => {
  m.userData.noSnow = true; m.userData.snowSteel = true;   // (S0022: only a blizzard lays snow on its upper sides)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCraneFog = craneFog;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform float uCraneFog;\nvoid main() {').replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_FOG\n vFogDepth *= uCraneFog;\n#endif');
  };
  m.customProgramCacheKey = () => 'crane-fog';
  return m;
};
const craneFallback = new THREE.Group(); scene.add(craneFallback);
const mastTex = latticeTex(), jibTex = latticeTex();
const fbMast = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 1.4).translate(0, 0.5, 0), latMat(mastTex)); craneFallback.add(fbMast);
const JIB_L = 30;
const fbJib = new THREE.Mesh(new THREE.BoxGeometry(JIB_L, 1.2, 1.2), latMat(jibTex)); jibTex.repeat.set(JIB_L / 1.2, 1); craneFallback.add(fbJib);
const cjibTex = latticeTex(); cjibTex.repeat.set(10, 1);
const fbCjib = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 1), latMat(cjibTex)); craneFallback.add(fbCjib);
const fbWeight = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 1.8), stretchFog(new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 1 }))); craneFallback.add(fbWeight);
const fbCab = new THREE.Mesh(new THREE.BoxGeometry(2, 1.8, 1.8), stretchFog(new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.5 }))); craneFallback.add(fbCab);
const fbApex = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5, 4), latMat(latticeTex())); craneFallback.add(fbApex);
const fbBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 })); craneFallback.add(fbBeacon);
const fbTrolley = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 1.6), stretchFog(new THREE.MeshStandardMaterial({ color: 0x333333 }))); craneFallback.add(fbTrolley);
const fbHookBlock = new THREE.Group();
const fbHb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.5), new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.4, userData: { noSnow: true } }));
const fbHk = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 6, 12, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.7, roughness: 0.3, userData: { noSnow: true } }));
fbHk.position.y = -0.7; fbHk.rotation.z = Math.PI * 0.8; fbHookBlock.add(fbHb, fbHk); scene.add(fbHookBlock);
for (const m of [fbMast, fbJib, fbCjib, fbWeight, fbCab, fbHb]) m.castShadow = true;

const CRANE_PIECES = ['crane_base', 'crane_mast', 'crane_collar', 'crane_top', 'crane_beacons', 'crane_trolley', 'crane_hook', 'crane_xmas'] as const;
type CranePiece = (typeof CRANE_PIECES)[number];
const CRANE_MAX_MAST = 420, CRANE_MAST_TOP = -4.4, CRANE_MAST_SEC = 3.0;
interface CraneRig {
  group: THREE.Group;
  geos: Record<CranePiece, THREE.BufferGeometry[]>;
  base: THREE.Mesh; mast: THREE.InstancedMesh; collar: THREE.Mesh; top: THREE.Mesh;
  beacons: THREE.Mesh; trolley: THREE.Mesh; hook: THREE.Mesh; xmas: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  lod: number;
}
let craneRig: CraneRig | null = null;
let craneLoadP: Promise<void> | null = null;

function buildCraneRig(root: THREE.Object3D): CraneRig | null {
  let atlasSrc: THREE.MeshStandardMaterial | null = null;
  let beaconSrc: THREE.MeshStandardMaterial | null = null;
  const geos = {} as Record<CranePiece, THREE.BufferGeometry[]>;
  for (const name of CRANE_PIECES) {
    const lods: THREE.BufferGeometry[] = [];
    for (let l = 0; l < 3; l++) {
      const node = root.getObjectByName(`${name}_LOD${l}`) as THREE.Mesh | undefined;
      if (!node || !node.isMesh) return null;
      lods.push(node.geometry);
      const mat = (Array.isArray(node.material) ? node.material[0] : node.material) as THREE.MeshStandardMaterial;
      if (mat?.name === 'crane_beacon') beaconSrc ??= mat;
      else if (mat) atlasSrc ??= mat;
    }
    geos[name] = lods;
  }
  if (!atlasSrc || !beaconSrc) return null;
  const atlasMat = stretchFog(atlasSrc.clone());
  atlasMat.userData.noSnow = true;
  atlasMat.emissive.set(0xffffff); atlasMat.emissiveIntensity = 0;
  glowMats.push(atlasMat);
  const beaconMat = stretchFog(beaconSrc.clone());
  beaconMat.userData.noSnow = true;
  beaconMat.emissiveIntensity = 0;

  const group = new THREE.Group(); group.name = 'tower-crane';
  const mk = (piece: CranePiece, mat: THREE.Material, shadow = true): THREE.Mesh => {
    const m = new THREE.Mesh(geos[piece][0], mat);
    m.name = piece; m.castShadow = shadow; m.receiveShadow = false; group.add(m); return m;
  };
  const base = mk('crane_base', atlasMat);
  const mast = new THREE.InstancedMesh(geos.crane_mast[0], atlasMat, CRANE_MAX_MAST);
  mast.name = 'crane_mast'; mast.castShadow = true; mast.receiveShadow = false; mast.frustumCulled = false; mast.count = 0; group.add(mast);
  const collar = mk('crane_collar', atlasMat);
  const top = mk('crane_top', atlasMat);
  const beacons = mk('crane_beacons', beaconMat, false);
  const trolley = mk('crane_trolley', atlasMat);
  const hook = mk('crane_hook', atlasMat);
  hook.rotation.order = 'YXZ';
  const xmas = mk('crane_xmas', atlasMat);
  xmas.visible = false;
  scene.add(group);
  // Remove procedural fallback once GLB crane is live so it costs zero draw calls
  scene.remove(craneFallback); scene.remove(fbHookBlock);
  return { group, geos, base, mast, collar, top, beacons, trolley, hook, xmas, beaconMat, lod: 0 };
}

/** Loads assets/models/crane.glb once and installs the 3-LOD tower crane rig. Safe to call repeatedly. */
export function preloadCrane(): Promise<void> {
  if (craneRig) return Promise.resolve();
  return (craneLoadP ??= loadGltf('assets/models/crane.glb').then((g) => {
    if (!craneRig) craneRig = buildCraneRig(g.scene);
  }, () => { craneLoadP = null; }));
}
void preloadCrane();

const cablePos = new Float32Array(3 * 2 * 6);
const cables = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(cablePos, 3)), new THREE.LineBasicMaterial({ color: 0x1a1a1a }));
cables.frustumCulled = false; scene.add(cables);
/** The hoist ropes and slings: on High js/post.ts hides them from the scene picture and the anti-aliasing draws them on top (S0030). */
export const craneCables: THREE.LineSegments = cables;
// S0030: what swings by itself in the picture (the hook block, the carried block), with the box it draws in, for the anti-aliasing of High
const hookMover = { object: new THREE.Object3D(), min: new THREE.Vector3(), max: new THREE.Vector3() };
const blockMover = { object: new THREE.Object3D(), min: new THREE.Vector3(-CFG.W / 2 - 0.4, -CFG.H / 2 - 0.3, -CFG.D / 2 - 0.4), max: new THREE.Vector3(CFG.W / 2 + 0.4, CFG.H / 2 + 0.6, CFG.D / 2 + 0.4) };
let carried: THREE.Object3D | null = null;
/** The mesh of the block of this turn (hanging or falling), or null. */
export function setCarriedMesh(mesh: THREE.Object3D | null): void { carried = mesh; }
export function craneMovers(): TaaMover[] {
  const out: TaaMover[] = [], hook = craneRig?.hook;
  if (hook) {
    if (!hook.geometry.boundingBox) hook.geometry.computeBoundingBox();
    const box = hook.geometry.boundingBox as THREE.Box3;
    hookMover.object = hook; hookMover.min.copy(box.min).subScalar(0.1); hookMover.max.copy(box.max).addScalar(0.1);
    out.push(hookMover);
  }
  if (carried) { blockMover.object = carried; out.push(blockMover); }
  return out;
}
const marker = new THREE.Mesh(new THREE.PlaneGeometry(CFG.W, CFG.D), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
marker.rotation.x = -Math.PI / 2; scene.add(marker);
const _v = new THREE.Vector3(), _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vThroat = new THREE.Vector3();
const _m4 = new THREE.Matrix4();

// cx, cz: tower base; jibY: jib height; hook: {x,z}; hy: hook height; block: hanging block {x,y,z} or null; mesh: its mesh
export function updateCrane(cx: number, cz: number, jibY: number, hx: number, hy: number, hz: number, block: Vec3 | null, mesh: THREE.Object3D | null, clock: number) {
  const mx = cx - 14, mz = cz - 3;
  setCraneHint(hx, hy, hz, mx, jibY, cz, cx, cz);   // pigeons near the hook or the jib take off (js/birds.ts)

  if (craneRig) {
    const rig = craneRig;
    const yaw = -Math.atan2(cz - mz, cx - mx);
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    // Distance + quality LOD selection across LOD0 / LOD1 / LOD2
    const q = settings.quality;
    rig.mast.castShadow = q !== 'low';
    const dist = Math.hypot(camera.position.x - mx, camera.position.y - jibY, camera.position.z - mz);
    const wantLod = q === 'low' ? 2 : q === 'medium' ? (dist > 80 ? 2 : 1) : (dist > 110 ? 2 : dist > 48 ? 1 : 0);
    if (wantLod !== rig.lod) {
      rig.lod = wantLod;
      rig.base.geometry = rig.geos.crane_base[wantLod];
      rig.mast.geometry = rig.geos.crane_mast[wantLod];
      rig.collar.geometry = rig.geos.crane_collar[wantLod];
      rig.top.geometry = rig.geos.crane_top[wantLod];
      rig.beacons.geometry = rig.geos.crane_beacons[wantLod];
      rig.trolley.geometry = rig.geos.crane_trolley[wantLod];
      rig.hook.geometry = rig.geos.crane_hook[wantLod];
      rig.xmas.geometry = rig.geos.crane_xmas[wantLod];
    }

    rig.base.position.set(mx, 0, mz);
    // Instanced mast sections stacked downward from jibY + CRANE_MAST_TOP
    const mastTop = jibY + CRANE_MAST_TOP;
    let mCount = 0;
    for (let k = 0; k < CRANE_MAX_MAST && mastTop - CRANE_MAST_SEC * k > 0; k++) {
      _m4.makeTranslation(mx, mastTop - CRANE_MAST_SEC * (k + 1), mz);
      rig.mast.setMatrixAt(k, _m4);
      mCount++;
    }
    rig.mast.count = mCount;
    rig.mast.instanceMatrix.needsUpdate = true;

    rig.collar.position.set(mx, jibY, mz);
    rig.top.position.set(mx, jibY, mz); rig.top.rotation.y = yaw;
    rig.beacons.position.set(mx, jibY, mz); rig.beacons.rotation.y = yaw;
    rig.beaconMat.emissiveIntensity = atm.night > 0.01 ? atm.night * (0.6 + 3.4 * (0.5 + 0.5 * Math.sin(clock * 4))) : 0;
    const xmas = xmasOn();
    rig.xmas.visible = xmas;
    if (xmas) { rig.xmas.position.set(mx, jibY, mz); rig.xmas.rotation.y = yaw; }

    // Trolley sits along the jib directly above (cx, cz)
    const tx = cx, tz = cz;
    rig.trolley.position.set(tx, jibY, tz); rig.trolley.rotation.y = yaw;

    // Hook block follows game hook position, yaw-aligned with trolley so hoist ropes never twist
    rig.hook.position.set(hx, hy, hz);
    rig.hook.rotation.set(0, yaw, Math.atan2(hx - cx, jibY - hy) * 0.8);
    rig.hook.updateMatrixWorld();

    // Two hoist ropes: trolley sheaves local (±0.30, -0.75, 0) -> hook sheaves local (±0.20, +0.40, 0)
    const ty = jibY - 0.75;
    _vA.set(-0.20, 0.40, 0).applyMatrix4(rig.hook.matrixWorld);
    _vB.set(0.20, 0.40, 0).applyMatrix4(rig.hook.matrixWorld);
    cablePos.set([
      tx - 0.30 * cy, ty, tz + 0.30 * sy, _vA.x, _vA.y, _vA.z,
      tx + 0.30 * cy, ty, tz - 0.30 * sy, _vB.x, _vB.y, _vB.z,
    ], 0);
    if (block && mesh) {
      _vThroat.set(0, -0.70, 0).applyMatrix4(rig.hook.matrixWorld);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz], i) => {
        _v.set(sx * CFG.W * 0.45, CFG.H / 2, sz * CFG.D * 0.45).applyEuler(mesh.rotation).multiplyScalar(mesh.scale.x);
        cablePos.set([_vThroat.x, _vThroat.y, _vThroat.z, block.x + _v.x, block.y + _v.y, block.z + _v.z], 12 + i * 6);
      });
    } else for (let i = 12; i < 36; i++) cablePos[i] = cablePos[i % 3 + 3];
    (cables.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    return;
  }

  craneFallback.position.set(mx, 0, mz);
  fbMast.scale.y = jibY; mastTex.repeat.set(1, jibY / 1.4);
  fbJib.position.set(16, jibY + 0.6, 3); fbCjib.position.set(-5, jibY + 0.5, 3);
  fbWeight.position.set(-8.5, jibY - 0.3, 3); fbCab.position.set(1.4, jibY - 0.9, 3); fbApex.position.set(0, jibY + 3.6, 0);
  fbBeacon.position.set(0, jibY + 6.2, 0); fbBeacon.visible = Math.sin(clock * 4) > 0;
  fbTrolley.position.set(14, jibY - 0.1, 3);
  fbHookBlock.position.set(hx, hy, hz);
  fbHookBlock.rotation.z = Math.atan2(hx - cx, jibY - hy) * 0.8;
  const ty = jibY - 0.3;
  cablePos.set([cx - 0.3, ty, cz, hx - 0.2, hy + 0.4, hz, cx + 0.3, ty, cz, hx + 0.2, hy + 0.4, hz], 0);
  if (block && mesh) {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz], i) => {
      _v.set(sx * CFG.W * 0.45, CFG.H / 2, sz * CFG.D * 0.45).applyEuler(mesh.rotation).multiplyScalar(mesh.scale.x);
      cablePos.set([hx, hy - 0.7, hz, block.x + _v.x, block.y + _v.y, block.z + _v.z], 12 + i * 6);
    });
  } else for (let i = 12; i < 36; i++) cablePos[i] = cablePos[i % 3 + 3];
  (cables.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
}
export function updateMarker(visible: boolean, x: number, y: number, z: number, opacity: number) {
  marker.visible = visible;
  if (visible) { marker.position.set(x, y, z); (marker.material as THREE.MeshBasicMaterial).opacity = opacity; }
}
