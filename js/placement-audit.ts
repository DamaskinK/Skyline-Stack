// Scene side of the placement audit (ticket S0004 00): reads the placed objects back from the built near ring (instance matrices of the
// trees, hedges, flower beds, street furniture, shopfronts, terraces) and runs the same core audit on them (js/core/placement.ts), then
// compares the counts with the plan the near ring was built from. Used by `check.mjs audit` through __debug.placementAudit().
import * as THREE from 'three';
import { auditPlan, countByCategory, footprint } from './core/placement.js';
import type { Finding, Kind, Placed, Plan } from './core/placement.js';
import { boxHit, ringRing } from './core/geometry2d.js';
import type { Box4 } from './core/geometry2d.js';
import { auditLayers, geometryAudit, layerClash, countGeo } from './core/geometry-audit.js';
import type { GeoFinding, Layer } from './core/geometry-audit.js';
import { S, SurfaceMap, measureEven, opened, paint } from './core/road-even.js';
import { layersOfPlan } from './core/road-layers.js';
import { LAYER_Y as LAYER } from './core/layers.js';
import { CITY_TILES } from './config.js';

const KIND_OF: Record<string, Kind> = {
  'furniture-bin': 'bin', 'furniture-bollard': 'bollard', 'furniture-rack': 'rack', 'furniture-planter': 'planter', 'furniture-kiosk': 'kiosk', 'furniture-stop': 'stop', 'furniture-sign': 'sign',
  'shop-frame': 'shop', 'terrace-set': 'terrace', 'busker-props': 'busker',
};
// The middle ring (js/far-ring.ts): its footprints against the square of the near ring, the circles round finished towers and landmarks,
// the river, and each other. Findings per category.
export function auditMiddle(mid: THREE.Object3D): Record<string, number> {
  const fp = mid.userData.footprints as { ring: number[]; box: Box4; kind: string }[] | undefined, rules = mid.userData.rules as { near: Box4; clear: number[][]; riverX(z: number): number; riverClear: number } | undefined;
  const out: Record<string, number> = {};
  if (!fp || !rules) return out;
  const bump = (k: string): void => { out[k] = (out[k] || 0) + 1; };
  fp.forEach((a, i) => {
    if (boxHit(a.box, rules.near)) bump('middle-near');
    for (let k = 0; k < a.ring.length; k += 2) if (Math.abs(a.ring[k] - rules.riverX(a.ring[k + 1])) < rules.riverClear) { bump('middle-river'); break; }
    for (const c of rules.clear) if (ringRing(a.ring, c) === 0) { bump('middle-cleared'); break; }
    for (let j = i + 1; j < fp.length; j++) if (boxHit(a.box, fp[j].box) && ringRing(a.ring, fp[j].ring) < 0.5) bump('middle-middle');
  });
  out.count = fp.length;
  return out;
}

export interface SceneAudit { counts: Record<string, number>; findings: Finding[]; byCategory: Record<string, number>; planFindings: Record<string, number>; mismatches: string[] }

export function auditScene(near: THREE.Object3D): SceneAudit {
  const plan = near.userData.plan as Plan | undefined;
  if (!plan) throw new Error('near ring has no plan');
  const placed: Placed[] = [], counts: Record<string, number> = {}, m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler();
  const add = (kind: Kind, x: number, z: number, rot: number, ring?: number[]): void => { placed.push({ kind, x, z, rot, ring: ring || footprint(kind, x, z, rot) }); counts[kind] = (counts[kind] || 0) + 1; };
  near.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh) return;
    const tag = (im.userData.placed as string | undefined) || KIND_OF[im.name];
    if (!tag) return;
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m); m.decompose(pos, q, sc); e.setFromQuaternion(q, 'YXZ');
      if (tag === 'bed') add('bed', pos.x, pos.z, e.y, boxOf(pos.x, pos.z, sc.x / 2, sc.z / 2, e.y));
      else add(tag as Kind, pos.x, pos.z, e.y);
    }
  });
  const findings = auditPlan({ ...plan, placed }), mismatches: string[] = [];
  const planned: Record<string, number> = { tree: plan.trees.length, hedge: plan.hedges.length, bed: plan.beds.length };
  for (const k of Object.keys(plan.items)) planned[k] = plan.items[k].length;
  planned.terrace = plan.terraces.length; planned.busker = plan.musicians.length; planned.shop = plan.shops.length;
  // shops, stalls and musicians are shown by the number of finished plots (up to the plan's number); everything else stands as planned
  const byProgress = new Set(['shop', 'terrace', 'busker']);
  for (const [k, n] of Object.entries(planned)) { const c = counts[k] || 0; if (byProgress.has(k) ? c > n : c !== n) mismatches.push(`${k}: scene ${c}, plan ${n}`); }
  return { counts, findings, byCategory: countByCategory(findings), planFindings: countByCategory(auditPlan(plan)), mismatches };
}
const boxOf = (x: number, z: number, hx: number, hz: number, rot: number): number[] => {
  const c = Math.cos(rot), s = Math.sin(rot), out: number[] = [];
  for (const [u, v] of [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]) out.push(x + u * c + v * s, z - u * s + v * c);
  return out;
};

// ── the geometry sweep on the built scene (S0006 03) ──
// Ground layers (flat meshes of the near ring) are rasterised on a 1 m grid; two layers of different materials that share a plane over some cells z-fight (core: layerClash),
// every instanced object's origin (its foot) is compared with the layer under it (floating or sunk by more than 5 cm), and the hand-built landmark models' ground faces
// (up-facing triangles near the ground) are compared with the layers of the near ring (a model's own paving in the plane of a street).
// ── even streets (S0029) ──
// The measurement of js/core/road-even.ts on the plan of the near ring (findings per kind), and the meshes that were really built against that plan: the triangles of the
// asphalt, footway and track bed layers are painted into the same grid; `built` is the area (m2) where another layer lies on top than the plan says, thinner than 40 cm left out.
export function auditStreets(near: THREE.Object3D): { kinds: Record<string, number>; built: number; at: number[] } {
  const plan = near.userData.plan as Plan, L = layersOfPlan(plan), kinds: Record<string, number> = {};
  for (const f of measureEven(L)) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
  const want = paint(L), got = new SurfaceMap(L.box, want.cell), order: [number, number][] = [[LAYER.lot, S.lot], [LAYER.path, S.path], [LAYER.road, S.road], [LAYER.bed, S.bed]];
  for (const [y, v] of order) near.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
    const g = m.geometry, p = g.attributes.position; if (!p) return; if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox as THREE.Box3; if (b.min.y < y - 1e-4 || b.min.y > y + 0.0045 || b.max.y > y + 0.0075) return;       // (the paving and the footways of a track bed lie up to 7 mm above its grass)
    const n = g.index ? g.index.count : p.count, at = (k: number): number => (g.index ? g.index.getX(k) : k);
    for (let k = 0; k < n; k += 3) got.ring([p.getX(at(k)), p.getZ(at(k)), p.getX(at(k + 1)), p.getZ(at(k + 1)), p.getX(at(k + 2)), p.getZ(at(k + 2))], v);
  });
  const kind = (v: number): number => (v === S.road || v === S.lot ? 1 : v === S.path ? 2 : v === S.bed || v === S.grass ? 3 : 0), H = plan.osm.half - CITY_TILES.seam - 1, bad = new Uint8Array(want.a.length);
  for (let i = 0; i < bad.length; i++) {
    const w = want.a[i], x = L.box[0] + (i % want.nx + 0.5) * want.cell, z = L.box[1] + (Math.floor(i / want.nx) + 0.5) * want.cell;
    if (w === S.solid || w === S.bike || Math.abs(x) > H || Math.abs(z) > H) continue;
    const a = kind(w), c = kind(got.a[i]); if (a !== c && !(a === 2 && c === 3)) bad[i] = 1;       // (a footway across a grass bed is drawn with the bed)
  }
  const wide = opened(bad, want.nx, want.nz, 0.2 / want.cell); let n = 0, first = -1; for (let i = 0; i < wide.length; i++) if (wide[i]) { n++; if (first < 0) first = i; }
  return { kinds, built: Math.round(n * want.cell * want.cell * 10) / 10, at: first < 0 ? [] : [L.box[0] + (first % want.nx) * want.cell, L.box[1] + Math.floor(first / want.nx) * want.cell] };
}

interface Flat { name: string; y: number; bias: number; cells: Set<number> | null; mesh: THREE.Mesh }
const CELL = 1, cellKey = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);
function rasterise(mesh: THREE.Mesh, into: Set<number>, ok: (nx: number, ny: number, nz: number) => boolean = () => true, yMax = Infinity): number {
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const tris = idx ? idx.count / 3 : pos.count / 3; let lowest = Infinity;
  mesh.updateWorldMatrix(true, false);
  for (let t = 0; t < tris; t++) {
    const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
    a.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
    n.copy(b).sub(a).cross(c.clone().sub(a)); const len = n.length(); if (len < 1e-9) continue; n.divideScalar(len);
    if (!ok(n.x, n.y, n.z) || Math.min(a.y, b.y, c.y) > yMax) continue;
    lowest = Math.min(lowest, a.y, b.y, c.y);
    const x0 = Math.floor(Math.min(a.x, b.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL), z0 = Math.floor(Math.min(a.z, b.z, c.z) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 90000) continue;
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const px = (i + 0.5) * CELL, pz = (j + 0.5) * CELL;
      const d1 = (px - b.x) * (a.z - b.z) - (a.x - b.x) * (pz - b.z), d2 = (px - c.x) * (b.z - c.z) - (b.x - c.x) * (pz - c.z), d3 = (px - a.x) * (c.z - a.z) - (c.x - a.x) * (pz - a.z);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) into.add(cellKey(i, j));
    }
  }
  return lowest;
}
export interface GroundAudit { findings: GeoFinding[]; layers: { name: string; y: number; bias: number; cells: number }[]; heights: Record<string, { n: number; min: number; max: number }> }
export function auditGround(scene: THREE.Object3D, near: THREE.Object3D): GroundAudit {
  const flats: Flat[] = [], findings: GeoFinding[] = [], bb = new THREE.Box3(), world = new THREE.Vector3();
  near.updateWorldMatrix(true, true);
  near.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
    bb.copy(g.boundingBox as THREE.Box3).applyMatrix4(m.matrixWorld);
    const size = bb.max.y - bb.min.y, area = (bb.max.x - bb.min.x) * (bb.max.z - bb.min.z), lawnLayer = m.userData.groundLayer as number | undefined;      // the lawn has relief: it counts as the flat layer it rides on (S0006 04)
    if (lawnLayer === undefined && (size > 0.002 || bb.min.y > 0.2 || bb.min.y < 0 || area < 4)) return;     // a flat ground layer: no relief, within 20 cm of the ground, bigger than a prop
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material & { color?: THREE.Color };
    flats.push({ name: `${mat.type}#${flats.length}@${mat.color ? mat.color.getHexString() : 'map'}`, y: lawnLayer ?? bb.min.y, bias: -(mat.polygonOffsetFactor || 0), cells: null, mesh: m });
  });
  const cellsOf = (f: Flat): Set<number> => { if (!f.cells) { f.cells = new Set(); rasterise(f.mesh, f.cells); } return f.cells; };
  // 1. layers of the near ring that share a plane
  for (let i = 0; i < flats.length; i++) for (let j = i + 1; j < flats.length; j++) {
    if (!layerClash(flats[i], flats[j])) continue;
    const A = cellsOf(flats[i]), B = cellsOf(flats[j]); let both = 0, at = 0;
    for (const k of A) if (B.has(k)) { both++; at = k; }
    if (both > 4) findings.push({ cat: 'z-fight', x: Math.floor(at / 8192) - 4096, z: (at % 8192) - 4096, with: `${flats[i].name} / ${flats[j].name}`, amount: both });
  }
  // 2. ground height under every instanced object: the highest layer over its cell (the urban plane under all of it)
  const ground = new Map<number, number>();
  for (const f of flats) if (f.y > 0.01) for (const k of cellsOf(f)) ground.set(k, Math.max(ground.get(k) ?? 0, f.y));
  const heights: GroundAudit['heights'] = {}, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  near.traverse((o) => {
    const im = o as THREE.InstancedMesh; if (!im.isInstancedMesh || !im.count) return;
    const mat0 = (Array.isArray(im.material) ? im.material[0] : im.material) as THREE.Material;
    const tag = (im.userData.placed as string | undefined) || KIND_OF[im.name] || im.name || `instanced/${mat0?.name || im.geometry.name || im.parent?.name || "?"}#${im.geometry.attributes.position.count}v${im.count}`;
    if (HEIGHT_SKIP.test(tag)) return;
    if ((im as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m4); m4.premultiply(im.matrixWorld); m4.decompose(p, q, sc);
      if (sc.y < 1e-3) continue;
      const base = p.y, gy = ground.get(cellKey(Math.floor(p.x / CELL), Math.floor(p.z / CELL))) ?? 0.005, d = base - gy, h = heights[tag] || (heights[tag] = { n: 0, min: Infinity, max: -Infinity });
      h.n++; h.min = Math.min(h.min, d); h.max = Math.max(h.max, d);
      if (Math.abs(d) > (HEIGHT_FREE[tag] ?? HEIGHT_TOL)) findings.push({ cat: d > 0 ? 'floating' : 'sunk', x: p.x, z: p.z, with: tag, amount: d });
    }
  });
  // 3. the landmark models: up-facing triangles within 12 cm of the ground against the layers of the near ring
  const lm = scene.getObjectByName('kosice-landmarks');
  if (lm) {
    lm.updateWorldMatrix(true, true);
    for (const grp of lm.children) {
      const lod = grp.children[0] instanceof THREE.LOD ? (grp.children[0] as THREE.LOD).levels[0]?.object : grp; if (!lod) continue;
      lod.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        const cells = new Set<number>(), low = rasterise(m, cells, (_x, y) => y > 0.99, 0.12);
        if (!cells.size || !isFinite(low)) return;
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material, bias = -(mat.polygonOffsetFactor || 0);
        for (const f of flats) {
          if (f.y < 0.01 || !layerClash({ y: low, bias }, f, 0.004)) continue;
          let both = 0, at = 0; for (const k of cellsOf(f)) if (cells.has(k)) { both++; at = k; }
          if (both > 4) findings.push({ cat: 'z-fight', x: Math.floor(at / 8192) - 4096, z: (at % 8192) - 4096, with: `${grp.name} (${m.name || mat.name}, y ${low.toFixed(3)}) / ${f.name}`, amount: both });
        }
      });
    }
  }
  void world;
  return { findings, layers: flats.map((f) => ({ name: f.name, y: f.y, bias: f.bias, cells: f.cells?.size ?? 0 })), heights };
}
const HEIGHT_TOL = 0.05;
const HEIGHT_FREE: Record<string, number> = { manholes: 0.08, drains: 0.08 };      // the slabs of js/street-detail.ts stand on 0 and are 0.03-0.08 tall, so their origin lies under a sidewalk or lane that crosses them
//      // per kind: how far the origin of an instance (its foot) may be from the layer under it; HEIGHT_TOL otherwise
const HEIGHT_SKIP = /:|^(roofprop|tram|tl-lens|signal-|flower-blooms|hedge|gl-)/;     // house kit modules (name `module:material`, on walls), on roofs, moving along rails, parts of a traffic light head, balls of a bed or a hedge (their centre is up the ball, the ball is embedded in the grass)
export { auditLayers, geometryAudit, countGeo };
export type { GeoFinding, Layer };
