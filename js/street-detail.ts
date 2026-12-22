// Draws the street detail of a near ring (S0004 03): granite kerbs, zebra crossings, stop lines, dashed centre lines, manholes, gully drains,
// traffic lights (which the cars obey, see world.ts), parked bikes at the racks and street name plates in Slovak. The positions are the plan
// of js/core/street-detail.ts; nothing is decided here. Paint sits on the `mark` layer (6.5 cm, polygon offset), kerbs stand 15 cm tall.
import * as THREE from 'three';
import { Builder, LAYER, layerMat, mesh, mergeParts } from './near-ring.js';
import { canvas2d } from './textures.js';
import { arrowHeads, planHeads, litLamp } from './core/signal-heads.js';
import type { ArrowSignal, Head } from './core/signal-heads.js';
import { arrowLit } from './core/signals.js';
import { settings } from './settings.js';
import type { Detail, Light } from './core/street-detail.js';
import { platformRing } from './core/placement.js';
import type { Plan } from './core/placement.js';
import { pointInRing, pointLine } from './core/geometry2d.js';
import { stripesOf } from './core/crossing-lines.js';
import { aniso } from './aniso.js';
import { xmasOn } from './christmas.js';
import { rangeUniform } from './draw-ranges.js';

const MARK = new THREE.Color(0xf2efe6), BUS_MARK = new THREE.Color(0xe4b838), KERB = new THREE.Color(0xa9a69e), KERB_TOP = new THREE.Color(0xb7b4ab);
const UP = [0, 1, 0];
const uv0 = (): [number, number] => [0, 0];
const furnitureMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
const BANK = new THREE.Color(0xc9d0d8), BANK_TOP = new THREE.Color(0xe8edf2);   // Christmas Kosice: banks of ploughed snow along the kerbs (S0017 04)
const bankMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true, userData: { noSnow: true } });

// A straight bar (kerb piece): top, the two long sides and closed ends; it reaches 3 cm over both ends so the pieces of a bend overlap instead of leaving a wedge.
function bar(b: Builder, x0: number, z0: number, x1: number, z1: number, w: number, y0: number, y1: number, top: THREE.Color, side: THREE.Color): void {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 1e-3) return;
  const ux = dx / l, uz = dz / l, nx = -uz * w / 2, nz = ux * w / 2;
  x0 -= ux * 0.03; z0 -= uz * 0.03; x1 += ux * 0.03; z1 += uz * 0.03;
  const P = (x: number, z: number, s: number, y: number): number[] => [x + nx * s, y, z + nz * s];
  const quad = (A: number[], B: number[], C: number[], D: number[], n: number[], c: THREE.Color): void => { b.tri(A, B, C, n, uv0, c); b.tri(A, C, D, n, uv0, c); };
  quad(P(x0, z0, 1, y1), P(x0, z0, -1, y1), P(x1, z1, -1, y1), P(x1, z1, 1, y1), UP, top);
  quad(P(x0, z0, 1, y0), P(x1, z1, 1, y0), P(x1, z1, 1, y1), P(x0, z0, 1, y1), [-uz, 0, ux], side);
  quad(P(x0, z0, -1, y0), P(x0, z0, -1, y1), P(x1, z1, -1, y1), P(x1, z1, -1, y0), [uz, 0, -ux], side);
  quad(P(x0, z0, -1, y0), P(x0, z0, 1, y0), P(x0, z0, 1, y1), P(x0, z0, -1, y1), [-ux, 0, -uz], side);
  quad(P(x1, z1, -1, y0), P(x1, z1, -1, y1), P(x1, z1, 1, y1), P(x1, z1, 1, y0), [ux, 0, uz], side);
}
// A flat painted rectangle: centre, direction (unit), half length along it, half width across.
function paint(b: Builder, cx: number, cz: number, tx: number, tz: number, hl: number, hw: number, y: number, color: THREE.Color = MARK): void {
  const nx = -tz * hw, nz = tx * hw, ax = tx * hl, az = tz * hl;
  const A = [cx - ax + nx, y, cz - az + nz], B = [cx - ax - nx, y, cz - az - nz], C = [cx + ax - nx, y, cz + az - nz], D = [cx + ax + nx, y, cz + az + nz];
  b.tri(A, B, C, UP, uv0, color); b.tri(A, C, D, UP, uv0, color);
}
function paintSeg(b: Builder, x0: number, z0: number, x1: number, z1: number, hw: number, y: number, color: THREE.Color): void {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 1e-3) return;
  paint(b, (x0 + x1) / 2, (z0 + z1) / 2, dx / l, dz / l, l / 2 + hw * 0.5, hw, y, color);
}
const cyl = (r0: number, r1: number, h: number, y: number, seg = 8): THREE.BufferGeometry => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0);
const box = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
// a thin rod between two points (bike frame)
function rod(a: number[], b: number[], r: number): THREE.BufferGeometry {
  const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new THREE.CylinderGeometry(r, r, v.length(), 5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
// A parked bike, length along z, wheels 0.33 m, frame white (tinted per instance).
export const BIKE = (): [THREE.BufferGeometry, number][] => {
  const W = 0x1b1b1d, F = 0xffffff, rear = [0, 0.34, -0.55], front = [0, 0.34, 0.55], bb = [0, 0.3, -0.12], seat = [0, 0.78, -0.3], head = [0, 0.72, 0.38];
  return [
    [new THREE.TorusGeometry(0.33, 0.022, 5, 14).rotateY(Math.PI / 2).translate(0, 0.34, -0.55), W], [new THREE.TorusGeometry(0.33, 0.022, 5, 14).rotateY(Math.PI / 2).translate(0, 0.34, 0.55), W],
    [rod(rear, bb, 0.02), F], [rod(bb, seat, 0.02), F], [rod(seat, head, 0.02), F], [rod(bb, head, 0.022), F], [rod(rear, seat, 0.018), F], [rod(head, front, 0.02), F],
    [box(0.08, 0.04, 0.2, 0, 0.8, -0.3), W], [box(0.5, 0.03, 0.03, 0, 0.8, 0.4), W],
  ];
};

// Street name plates (white on blue, as on Slovak street signs): one atlas, one draw call.
const ROW = 64, ATLAS_W = 256;
function plateAtlas(names: string[]): { tex: THREE.CanvasTexture; rows: Map<string, number>; h: number } {
  const n = Math.max(1, names.length), h = 1 << Math.ceil(Math.log2(n * ROW)), [c, x] = canvas2d(ATLAS_W, Math.min(h, 4096));
  const rows = new Map<string, number>();
  names.slice(0, Math.floor(4096 / ROW)).forEach((name, i) => {
    rows.set(name, i); const y = i * ROW;
    x.fillStyle = '#1d5aa8'; x.fillRect(0, y, ATLAS_W, ROW); x.strokeStyle = '#f4f1e8'; x.lineWidth = 3; x.strokeRect(4, y + 4, ATLAS_W - 8, ROW - 8);
    x.fillStyle = '#f4f1e8'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let size = 30; x.font = `bold ${size}px sans-serif`; while (x.measureText(name).width > ATLAS_W - 26 && size > 12) { size -= 2; x.font = `bold ${size}px sans-serif`; }
    x.fillText(name, ATLAS_W / 2, y + ROW / 2 + 1);
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso();
  return { tex, rows, h: c.height };
}

export interface LightsHandle { lights: Light[]; heads: Head[]; arrows: { head: Head; arrow: ArrowSignal }[]; setArrows(list: ArrowSignal[]): void; update(dt: number): void; time(): number; reset(): void }
export interface DetailHandle { lights: LightsHandle | null; counts: Record<string, number> }

export const BIKE_TINTS = [0xc6483c, 0x2f6fb0, 0x3f8f4a, 0xe0a52a, 0x8a8f96, 0x1f2a36];
/** The parked bikes of the racks [x, y, z, rot]: [x, z, rot] each. */
export function bikesAt(racks: number[][]): number[][] {
  const bikes: number[][] = [];
  for (const [x, , z, rot] of racks) {
    const cx = Math.cos(rot), sx = -Math.sin(rot);
    [-0.275, 0.275].forEach((u, k) => { if (((Math.abs(Math.floor(x * 3 + z * 5 + k * 7)) % 5) as number) < 3) bikes.push([x + cx * u, z + sx * u, rot]); });
  }
  return bikes;
}
interface Part { x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number; c: number }
interface LampAt { m: THREE.Matrix4; head: number; k: number }
const fwd = (h: { x: number; z: number; rot: number }, f: number, side = 0): [number, number] => [h.x + Math.sin(h.rot) * f + Math.cos(h.rot) * side, h.z + Math.cos(h.rot) * f - Math.sin(h.rot) * side];
const mk = new THREE.Object3D();
const lampM = (h: { x: number; z: number; rot: number }, y: number, f: number, sx: number, sy: number): THREE.Matrix4 => { const [x, z] = fwd(h, f); mk.position.set(x, y, z); mk.rotation.set(0, h.rot, 0); mk.scale.set(sx, sy, 1); mk.updateMatrix(); return mk.matrix.clone(); };
/** The bodies (boxes), poles (cylinders), round lamps and bar lamps of the heads; `mastOf`: the `light:arm` whose pole carries a mast (also used by js/city-furniture.ts). */
export function signalParts(heads: Pick<Head, 'kind' | 'light' | 'arm' | 'x' | 'y' | 'z' | 'rot' | 'px' | 'pz'>[], mastOf: Set<string>): { boxes: Part[]; poles: Part[]; lamps: LampAt[]; bars: LampAt[] } {
  const boxes: Part[] = [], poles: Part[] = [], lamps: LampAt[] = [], bars: LampAt[] = [];
  const body = (h: { x: number; z: number; rot: number }, y: number, w: number, hh: number, dd: number, f: number, c: number): void => { const [x, z] = fwd(h, f); boxes.push({ x, y, z, rot: h.rot, sx: w, sy: hh, sz: dd, c }); };
  heads.forEach((h, hi) => {
    const y = h.y;
    if (h.kind === 'car') {
      poles.push({ x: h.px, y: 0.05, z: h.pz, rot: 0, sx: 0.16, sy: mastOf.has(`${h.light}:${h.arm}`) ? 5.9 : 3.9, sz: 0.16, c: 0x3b4047 });
      body(h, y, 0.5, 1.22, 0.05, 0.14, 0xe9e1c0); body(h, y, 0.34, 1.05, 0.26, 0.22, 0x1d1f23);
      [0.33, 0, -0.33].forEach((dy, k) => lamps.push({ m: lampM(h, y + dy, 0.375, 0.13, 0.13), head: hi, k }));
    } else if (h.kind === 'mast') {
      const dx = h.x - h.px, dz = h.z - h.pz, len = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
      boxes.push({ x: (h.x + h.px) / 2, y: 5.78, z: (h.z + h.pz) / 2, rot: ang, sx: 0.09, sy: 0.09, sz: len, c: 0x3b4047 });
      boxes.push({ x: h.x, y: 5.62, z: h.z, rot: h.rot, sx: 0.07, sy: 0.3, sz: 0.07, c: 0x3b4047 });
      body(h, y, 0.5, 1.22, 0.05, -0.1, 0xe9e1c0); body(h, y, 0.34, 1.05, 0.26, 0, 0x1d1f23);
      [0.33, 0, -0.33].forEach((dy, k) => lamps.push({ m: lampM(h, y + dy, 0.15, 0.13, 0.13), head: hi, k }));
    } else if (h.kind === 'ped') {
      poles.push({ x: h.px, y: 0.05, z: h.pz, rot: 0, sx: 0.1, sy: 2.7, sz: 0.1, c: 0x3b4047 });
      body(h, y, 0.36, 0.62, 0.04, 0.12, 0xe9e1c0); body(h, y, 0.26, 0.52, 0.2, 0.2, 0x1d1f23);
      [0.12, -0.12].forEach((dy, k) => lamps.push({ m: lampM(h, y + dy, 0.32, 0.085, 0.085), head: hi, k }));
    } else {
      poles.push({ x: h.px, y: 0.05, z: h.pz, rot: 0, sx: 0.12, sy: 2.9, sz: 0.12, c: 0x3b4047 });
      body(h, y, 0.42, 0.74, 0.04, 0.12, 0xe9e1c0); body(h, y, 0.32, 0.64, 0.2, 0.2, 0x1d1f23);
      bars.push({ m: lampM(h, y + 0.15, 0.32, 0.22, 0.05), head: hi, k: 0 }); bars.push({ m: lampM(h, y - 0.15, 0.32, 0.05, 0.22), head: hi, k: 1 });
    }
  });
  return { boxes, poles, lamps, bars };
}

export function buildStreetDetail(plan: Plan, group: THREE.Group): DetailHandle {
  const d: Detail = plan.detail, counts: Record<string, number> = {};
  // kerbs (never render a kerb piece whose body cuts across a zebra's painted stripes)
  const zBoxes = d.zebras.map((z) => ({ x: z.x, z: z.z, tx: Math.sin(z.rot), tz: Math.cos(z.rot), hw: z.w / 2 + 0.12, hd: 1.65 }));
  const onZebra = (x: number, z: number): boolean => zBoxes.some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.tx + dz * b.tz) < b.hd && Math.abs(-dx * b.tz + dz * b.tx) < b.hw; });
  const kerb = new Builder(), banks = xmasOn() ? new Builder() : null;
  for (const [x0, z0, x1, z1] of d.kerbs) {
    if (zBoxes.length && (onZebra((x0 + x1) / 2, (z0 + z1) / 2) || onZebra(x0 + (x1 - x0) * 0.25, z0 + (z1 - z0) * 0.25) || onZebra(x0 + (x1 - x0) * 0.75, z0 + (z1 - z0) * 0.75))) continue;
    bar(kerb, x0, z0, x1, z1, 0.18, 0.02, 0.15, KERB_TOP, KERB);
    if (banks) bar(banks, x0, z0, x1, z1, 1.1, 0.02, 0.34, BANK_TOP, BANK);   // S0017 04: the snow the plough pushed onto the kerb
  }
  const km = mesh(kerb, furnitureMat, group, true); if (km) { km.name = 'kerbs'; km.userData.smallShadow = true; }   // 13 cm: casts only into the near cascade
  if (banks) { const bm = mesh(banks, bankMat, group, true); if (bm) { bm.name = 'snow-banks'; bm.userData.smallShadow = true; } }
  // paint
  const mark = new Builder();
  for (const z of d.zebras) {
    const tx = Math.sin(z.rot), tz = Math.cos(z.rot), nx = -tz, nz = tx;
    for (const o of stripesOf(z.w)) { paint(mark, z.x + nx * o, z.z + nz * o, tx, tz, 1.5, 0.25, LAYER.mark); }
  }
  // Continue zebra stripes cleanly across flush-adjacent paved tram tracks where OSM marks rail crossings in line with the road zebra (e.g. Aupark <-> Casino bus road).
  const osmCrossings = plan.osm.crossings ?? [];
  if (d.zebras.length && osmCrossings.length && plan.tramLines.length) {
    const pavedBeds = plan.tramBeds.filter((b) => b.paved);
    const platRings = plan.platforms.map((q) => platformRing(plan.tramLines[q.line], q.s, q.side, q.off ?? 2.75, q.w ?? 2.2, q.r || 7));
    const carRoads = plan.osm.roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane');
    const kerbPts = d.kerbs.map(([x0, z0, x1, z1]) => [(x0 + x1) / 2, (z0 + z1) / 2] as [number, number]);
    const nearPaved = (x: number, z: number): boolean => pavedBeds.some((b) => pointLine(x, z, b.p) < 2.2);
    const onPlat = (x: number, z: number): boolean => platRings.some((r) => pointInRing(r, x, z));
    const extPainted: [number, number][] = [];
    for (const z of d.zebras) {
      const tx = Math.sin(z.rot), tz = Math.cos(z.rot), nx = -tz, nz = tx, n = stripesOf(z.w).length;
      const oStart = ((n - 1) / 2) * 1.0 + 1.0;
      for (const sg of [-1, 1] as const) {
        const hits = osmCrossings.map((c) => {
          const dx = c.p[0] - z.x, dz = c.p[1] - z.z;
          return { p: c.p, along: dx * tx + dz * tz, across: (dx * nx + dz * nz) * sg };
        }).filter((h) => Math.abs(h.along) < 3 && h.across > z.w / 2 + 0.5 && h.across < z.w / 2 + 7.5 && plan.tramLines.some((r) => pointLine(h.p[0], h.p[1], r.p) < 1.2))
          .sort((a, b) => a.across - b.across);
        if (!hits.length || hits[0].across - z.w / 2 > 3 || !nearPaved(hits[0].p[0], hits[0].p[1])) continue;
        // Skip if a raised kerb sits between the carriageway edge and the first tram track (a curbed median, not a flush transit mall).
        const gapMidX = z.x + nx * sg * (z.w / 2 + 0.5), gapMidZ = z.z + nz * sg * (z.w / 2 + 0.5);
        if (kerbPts.some(([kx, kz]) => Math.hypot(kx - gapMidX, kz - gapMidZ) < 1.0)) continue;
        let far = hits[0].across;
        for (let i = 1; i < hits.length; i++) if (hits[i].across - far < 4.2) far = hits[i].across;
        for (let o = oStart; o <= far + 1.25; o += 1.0) {
          const sx = z.x + nx * sg * o, sz = z.z + nz * sg * o;
          if (onPlat(sx, sz) || onPlat(sx + tx * 1.45, sz + tz * 1.45) || onPlat(sx - tx * 1.45, sz - tz * 1.45)) continue;
          if (carRoads.some((r) => pointLine(z.x, z.z, r.p) > r.w / 2 + 0.5 && pointLine(sx, sz, r.p) < r.w / 2 - 0.1)) continue;
          if (d.zebras.some((q) => q !== z && Math.hypot(q.x - sx, q.z - sz) < q.w / 2 + 1.2)) continue;
          if (extPainted.some(([px, pz]) => Math.hypot(px - sx, pz - sz) < 0.85)) continue;
          paint(mark, sx, sz, tx, tz, 1.5, 0.25, LAYER.mark);
          extPainted.push([sx, sz]);
        }
      }
    }
  }
  for (const s of d.stopLines) { const tx = Math.sin(s.rot), tz = Math.cos(s.rot); paint(mark, s.x + tz * s.w / 2, s.z - tx * s.w / 2, -tz, tx, s.w / 2, 0.2, LAYER.mark); }
  for (const [x0, z0, x1, z1] of d.dashes) { const l = Math.hypot(x1 - x0, z1 - z0) || 1; paint(mark, (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / l, (z1 - z0) / l, l / 2, 0.07, LAYER.mark); }
  // Slovak yellow zigzag bus-stop bay markings (V 11a) alongside bus stops on bus-lane / bus-only streets (merged into street-paint, 0 extra draw calls).
  if (plan.busStops.length) {
    const busRoads = plan.osm.roads.filter((r) => (r.k === 'main' || r.k === 'street') && r.p.length >= 4 && !!(r.tg?.['bus:lanes'] || r.tg?.['bus:lanes:forward'] || r.tg?.['bus:lanes:backward'] || r.tg?.busway));
    for (const bs of plan.busStops) {
      let best: { r: (typeof busRoads)[number]; d: number; s: number; side: number; cum: number[] } | null = null;
      for (const r of busRoads) {
        const cum = [0];
        for (let i = 0; i + 3 < r.p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]));
        for (let i = 0; i + 3 < r.p.length; i += 2) {
          const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, l2 = dx * dx + dz * dz; if (l2 < 1e-6) continue;
          const u = Math.max(0, Math.min(1, ((bs.x - ax) * dx + (bs.z - az) * dz) / l2)), qx = ax + dx * u, qz = az + dz * u, dd = Math.hypot(bs.x - qx, bs.z - qz);
          if (!best || dd < best.d) {
            const l = Math.sqrt(l2), nx = -dz / l, nz = dx / l, side = (bs.x - qx) * nx + (bs.z - qz) * nz >= 0 ? 1 : -1;
            best = { r, d: dd, s: cum[i / 2] + u * l, side, cum };
          }
        }
      }
      if (!best || best.d > best.r.w / 2 + 4.5) continue;
      const { r, s: s0, side, cum } = best, total = cum[cum.length - 1], dir = r.ow === -1 ? -1 : 1;
      let a = Math.max(0.8, s0 - (dir > 0 ? 12.0 : 5.5)), b = Math.min(total - 0.8, s0 + (dir > 0 ? 5.5 : 12.0));
      const projOnR = (px: number, pz: number): { d: number; s: number } => {
        let md = 1e9, ms = 0;
        for (let i = 0; i + 3 < r.p.length; i += 2) {
          const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, l2 = dx * dx + dz * dz; if (l2 < 1e-6) continue;
          const u = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)), dd = Math.hypot(px - ax - dx * u, pz - az - dz * u);
          if (dd < md) { md = dd; ms = cum[i / 2] + u * Math.sqrt(l2); }
        }
        return { d: md, s: ms };
      };
      for (const z of d.zebras) { const q = projOnR(z.x, z.z); if (q.d < r.w / 2 + 1.5) { if (q.s > s0) b = Math.min(b, q.s - 2.4); else a = Math.max(a, q.s + 2.4); } }
      for (const sl of d.stopLines) { const q = projOnR(sl.x, sl.z); if (q.d < r.w / 2 + 1.5) { if (q.s > s0) b = Math.min(b, q.s - 2.0); else a = Math.max(a, q.s + 2.0); } }
      if (b - a < 8.0) continue;
      const ptAt = (s: number, off: number): [number, number] => {
        let k = 1; while (k < cum.length - 1 && cum[k] < s) k++;
        const ax = r.p[2 * k - 2], az = r.p[2 * k - 1], bx = r.p[2 * k], bz = r.p[2 * k + 1], segL = cum[k] - cum[k - 1] || 1;
        const f = Math.max(0, Math.min(1, (s - cum[k - 1]) / segL)), nx = -(bz - az) / segL, nz = (bx - ax) / segL;
        return [ax + (bx - ax) * f + nx * off, az + (bz - az) * f + nz * off];
      };
      const o1 = side * (r.w / 2 - 0.34), o0 = side * Math.max(0.35, r.w / 2 - 2.3), hw = 0.065;
      const nZig = Math.max(4, Math.round((b - a) / 2.2) * 2), step = (b - a) / nZig;
      for (let i = 0; i < nZig; i++) {
        const sA = a + i * step, sB = a + (i + 1) * step;
        const [x1a, z1a] = ptAt(sA, o1), [x1b, z1b] = ptAt(sB, o1);
        const [x0a, z0a] = ptAt(sA, o0), [x0b, z0b] = ptAt(sB, o0);
        paintSeg(mark, x1a, z1a, x1b, z1b, hw, LAYER.mark, BUS_MARK);
        paintSeg(mark, x0a, z0a, x0b, z0b, hw, LAYER.mark, BUS_MARK);
        const [za, zb] = i % 2 === 0 ? [[x1a, z1a], [x0b, z0b]] : [[x0a, z0a], [x1b, z1b]];
        paintSeg(mark, za[0], za[1], zb[0], zb[1], hw, LAYER.mark, BUS_MARK);
      }
      const [e0a, e0b] = [ptAt(a, o0), ptAt(a, o1)], [e1a, e1b] = [ptAt(b, o0), ptAt(b, o1)];
      paintSeg(mark, e0a[0], e0a[1], e0b[0], e0b[1], hw, LAYER.mark, BUS_MARK);
      paintSeg(mark, e1a[0], e1a[1], e1b[0], e1b[1], hw, LAYER.mark, BUS_MARK);
    }
  }
  const pm = mesh(mark, layerMat(null, 'mark', { vertexColors: true, roughness: 0.85 }), group); if (pm) pm.name = 'street-paint';
  // manholes and gully drains: instanced slabs a few cm above the carriageway
  const o = new THREE.Object3D();
  const inst = (name: string, parts: [THREE.BufferGeometry, number][], list: number[][], shadow = false): THREE.InstancedMesh | null => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(mergeParts(parts), furnitureMat, list.length);
    list.forEach(([x, z, rot], i) => { o.position.set(x, 0, z); o.rotation.set(0, rot, 0); o.scale.setScalar(1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.receiveShadow = true; im.castShadow = shadow; im.name = name; group.add(im); return im;
  };
  inst('manholes', [[cyl(0.4, 0.4, 0.05, 0.055, 12), 0x3a3b3e], [cyl(0.3, 0.3, 0.052, 0.056, 12), 0x55575b]], d.manholes);
  inst('drains', [[box(0.7, 0.05, 0.4, 0, 0.055, 0), 0x2d2e31], ...[-0.24, -0.08, 0.08, 0.24].map((x): [THREE.BufferGeometry, number] => [box(0.05, 0.052, 0.3, x, 0.056, 0), 0x6a6c70])], d.drains);
  counts.kerbs = d.kerbs.length; counts.zebras = d.zebras.length; counts.dashes = d.dashes.length; counts.manholes = d.manholes.length; counts.drains = d.drains.length;

  // traffic lights (S0006 35): one InstancedMesh each for bodies (boxes), poles (cylinders), round lamps and bar lamps, so every head of the plot costs four draw calls in all.
  // The lamps are unlit (they read in rain and at dusk) and take their colour per instance: lit or dark, from litLamp() of js/core/signal-heads.ts.
  let handle: LightsHandle | null = null;
  const heads = planHeads(d.lights, { mast: settings.quality !== 'low' }), mastOf = new Set(heads.filter((h) => h.kind === 'mast').map((h) => `${h.light}:${h.arm}`));
  if (heads.length) {
    const { boxes, poles, lamps, bars } = signalParts(heads, mastOf);
    const stdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
    const solid = (name: string, geo: THREE.BufferGeometry, list: Part[], shadow: boolean, spare = 0): ((more: Part[]) => void) => {
      const im = new THREE.InstancedMesh(geo, stdMat, Math.max(1, list.length + spare)); const col = new THREE.Color();
      const put = (q: Part, i: number): void => { o.position.set(q.x, q.y + 0.0, q.z); o.rotation.set(0, q.rot, 0); o.scale.set(q.sx, q.sy, q.sz); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, col.setHex(q.c)); };
      list.forEach(put); im.count = list.length; im.castShadow = shadow; im.receiveShadow = true; im.name = name; group.add(im);
      return (more) => { more.forEach((q, i) => put(q, list.length + i)); im.count = list.length + more.length; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); };       // (the parts added later replace those added before)
    };
    solid('traffic-lights', new THREE.CylinderGeometry(0.5, 0.6, 1, 6).translate(0, 0.5, 0), poles, true); const addBoxes = solid('signal-heads', new THREE.BoxGeometry(1, 1, 1), boxes, false, 2 * heads.filter((h) => h.kind === 'car' || h.kind === 'mast').length);
    // LOD: a lamp shrinks away over the last seventh of its range (a pixel or two there, js/core/draw-range.ts) and only the bodies stay, decided in the vertex shader from the camera that draws, no CPU work
    const reach = rangeUniform('lamps'), lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    lampMat.onBeforeCompile = (sh) => { sh.uniforms.uReach = reach; sh.vertexShader = 'uniform float uReach;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed *= clamp((uReach - distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz, cameraPosition)) / (uReach / 7.0), 0.0, 1.0);'); };
    lampMat.customProgramCacheKey = () => 'signal-lamps';
    const lampMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10), lampMat, Math.max(1, lamps.length)), barMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), lampMat, Math.max(1, bars.length));
    lampMesh.name = 'signal-lamps'; barMesh.name = 'signal-bars'; lampMesh.count = lamps.length; barMesh.count = bars.length;
    for (const im of [lampMesh, barMesh]) im.frustumCulled = false;
    group.add(lampMesh, barMesh);
    const ON = [[0xff3b30, 0xffb020, 0x3cff7a], [0xff3b30, 0x3cff7a]].map((l) => l.map((c) => new THREE.Color(c))), OFF = [[0x2a0d0c, 0x2a1d08, 0x0c2214], [0x2a0d0c, 0x0c2214]].map((l) => l.map((c) => new THREE.Color(c)));
    const BAR_ON = new THREE.Color(0xf6f2dc), BAR_OFF = new THREE.Color(0x232323);
    const mine = heads.map(() => ({ lamps: [] as { q: (typeof lamps)[number]; i: number }[], bars: [] as { q: (typeof bars)[number]; i: number }[] }));
    lamps.forEach((q, i) => mine[q.head].lamps.push({ q, i })); bars.forEach((q, i) => mine[q.head].bars.push({ q, i }));
    const last: number[] = heads.map(() => -1);
    lamps.forEach((q, i) => lampMesh.setMatrixAt(i, q.m)); bars.forEach((q, i) => barMesh.setMatrixAt(i, q.m));
    const paintLights = (t: number): void => {
      let ci = false;
      heads.forEach((h, hi) => {
        const l = d.lights[h.light], a = l.arms[h.arm], lit = litLamp(h.kind, l, a, t); if (last[hi] === lit) return; last[hi] = lit; ci = true;
        const set = h.kind === 'ped' ? 1 : 0;
        for (const e of mine[hi].lamps) lampMesh.setColorAt(e.i, (e.q.k === lit ? ON : OFF)[set][e.q.k]);
        for (const e of mine[hi].bars) barMesh.setColorAt(e.i, e.q.k === lit ? BAR_ON : BAR_OFF);
      });
      if (ci) { if (lampMesh.instanceColor) lampMesh.instanceColor.needsUpdate = true; if (barMesh.instanceColor) barMesh.instanceColor.needsUpdate = true; }
    };
    lampMesh.setColorAt(0, OFF[0][0]); barMesh.setColorAt(0, BAR_OFF);
    // green turn arrows (S0007 08): a small housing to the right of the green lamp with an arrow lamp in it; which arms have one, and when it is lit, comes from the traffic (setArrows)
    let arrowMesh: THREE.InstancedMesh | null = null, arrows: LightsHandle['arrows'] = [], lit: (boolean | null)[] = [];
    const ARROW = new THREE.ShapeGeometry(new THREE.Shape([[-1, 0.26], [0.1, 0.26], [0.1, 0.8], [1, 0], [0.1, -0.8], [0.1, -0.26], [-1, -0.26]].reverse().map(([x, y]) => new THREE.Vector2(x, y))));
    const paintArrows = (t: number): void => arrows.forEach(({ arrow }, i) => {
      const on = arrowLit(arrow.at, arrow.len, t); if (lit[i] === on || !arrowMesh) return; lit[i] = on;
      arrowMesh.setColorAt(i, (on ? ON : OFF)[0][2]); if (arrowMesh.instanceColor) arrowMesh.instanceColor.needsUpdate = true;
    });
    const setArrows = (list: ArrowSignal[]): void => {
      if (arrowMesh) { group.remove(arrowMesh); arrowMesh.dispose(); arrowMesh = null; }
      arrows = arrowHeads(d.lights, heads, list); lit = arrows.map(() => null);
      const more: Part[] = [];
      if (arrows.length) { arrowMesh = new THREE.InstancedMesh(ARROW, lampMat, arrows.length); arrowMesh.name = 'signal-arrows'; arrowMesh.frustumCulled = false; group.add(arrowMesh); }
      arrows.forEach(({ head: h }, i) => {
        const f = h.kind === 'car' ? 0.22 : 0, y = h.y - 0.33, [x, z] = fwd(h, 0, 0.36), side = { x, z, rot: h.rot };
        const [px, pz] = fwd(side, f - 0.09), [bx, bz] = fwd(side, f);
        more.push({ x: px, y, z: pz, rot: h.rot, sx: 0.46, sy: 0.5, sz: 0.04, c: 0xe9e1c0 }, { x: bx, y, z: bz, rot: h.rot, sx: 0.34, sy: 0.36, sz: 0.26, c: 0x1d1f23 });
        arrowMesh?.setMatrixAt(i, lampM(side, y, f + 0.155, 0.13, 0.13));
      });
      addBoxes(more); paintArrows(clock);
    };
    let clock = 0; paintLights(0);
    handle = {
      lights: d.lights, heads, get arrows() { return arrows; }, setArrows, time: () => clock, reset() { clock = 0; paintLights(0); paintArrows(0); },
      update(dt: number) { clock += dt; paintLights(clock); paintArrows(clock); },
    };
    counts.heads = heads.length; counts.lamps = lamps.length + bars.length;
  }
  counts.lights = d.lights.length;

  // parked bikes at the racks: between the hoops, one or two per rack
  const bikes = bikesAt(plan.items.rack);
  if (bikes.length) {
    const im = new THREE.InstancedMesh(mergeParts(BIKE()), furnitureMat, bikes.length), tints = BIKE_TINTS, c = new THREE.Color();
    bikes.forEach(([x, z, rot], i) => { o.position.set(x, 0.05, z); o.rotation.set(0, rot, 0); o.scale.setScalar(1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setHex(tints[i % tints.length])); });
    im.castShadow = true; im.receiveShadow = true; im.name = 'parked-bikes'; group.add(im);
  }
  counts.bikes = bikes.length;

  // street name plates on the sign posts: the name of the nearest named street
  const named = plan.osm.roads.filter((r) => r.n && (r.k === 'street' || r.k === 'main' || r.k === 'lane'));
  const nameAt = (x: number, z: number): string | null => {
    let best: string | null = null, bd = 12;
    for (const r of named) for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), dd = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (dd < bd) { bd = dd; best = r.n as string; }
    }
    return best;
  };
  const plates = plan.items.sign.map(([x, , z, rot]) => ({ x, z, rot, name: nameAt(x, z) })).filter((p): p is { x: number; z: number; rot: number; name: string } => !!p.name);
  if (plates.length) {
    const atlas = plateAtlas([...new Set(plates.map((p) => p.name))]), b = new Builder();
    for (const p of plates) {
      const row = atlas.rows.get(p.name); if (row === undefined) continue;
      const v0 = 1 - (row * ROW) / atlas.h, v1 = 1 - ((row + 1) * ROW) / atlas.h, cs = Math.cos(p.rot), sn = Math.sin(p.rot);
      const at = (u: number, y: number, zl: number): number[] => [p.x + u * cs + zl * sn, 0.05 + y, p.z - u * sn + zl * cs];
      for (const [zl, nz, flip] of [[0.045, 1, 1], [-0.045, -1, -1]] as [number, number, number][]) {
        const n = [nz * sn, 0, nz * cs], pts = [[-0.45 * flip, 2.36, 0], [0.45 * flip, 2.36, 1], [0.45 * flip, 2.64, 2], [-0.45 * flip, 2.64, 3]];
        const V = pts.map(([u, y]) => at(u, y, zl)), uvs = [[0, v1], [1, v1], [1, v0], [0, v0]] as [number, number][];
        const uvf = (q: number[]): [number, number] => uvs[Math.max(0, V.indexOf(q))];
        b.tri(V[0], V[1], V[2], n, uvf); b.tri(V[0], V[2], V[3], n, uvf);
      }
    }
    const m = new THREE.Mesh(b.geometry(), new THREE.MeshStandardMaterial({ map: atlas.tex, roughness: 0.6, metalness: 0.1 })); m.name = 'street-names'; m.receiveShadow = true; group.add(m);
  }
  counts.plates = plates.length;
  return { lights: handle, counts };
}
