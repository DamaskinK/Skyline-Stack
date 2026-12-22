// Tram lines of an OpenStreetMap near ring (railway=tram): a track bed in the street (paved next to a road, grass elsewhere), two steel
// rails standing 9 cm above the bed, an overhead wire on poles, platforms with a shelter at the tram stops, and trams
// (the Blender model assets/levels/kosice/tram.glb, two articulated sections) that run along the lines and stand a few seconds at every stop.
// Line logic (chaining the OSM ways, snapping stops, the timetable) is plain data in js/core/tram-route.js.
import * as THREE from 'three';
import { mergeColored, glowMats } from './world.js';
import { Builder, LAYER, ribbon, stripe, mesh, layerMat, material, fillPoly } from './near-ring.js';
import { settings } from './settings.js';
import { BED_W } from './core/placement.js';
import { buildTramBeds } from './core/tram-beds.js';
import { pointAt, pointAtExt, snapStops, makeSchedule, makeSignalSchedule } from './core/tram-route.js';
import { stopAhead, TRAM_CLEAR } from './core/signals.js';
import { PHASE } from './core/street-detail.js';
import { ROAD_TRAMS } from './config.js';
import type { Light } from './core/street-detail.js';
import type { Route, Schedule } from './core/tram-route.js';
import type { OsmExtract } from './types.js';
import type { Plan } from './core/placement.js';
import { aniso } from './aniso.js';
import { keepRailWidth, trackRailHeight } from './rail-width.js';
import { RAIL } from './core/rail-width.js';
import { Riders } from './passengers.js';

const GAUGE = 1.435, RAIL_Y0 = LAYER.bed, RAIL_Y1 = LAYER.bed + 0.09, WIRE_HI = 5.9, SAG = 0.32, SPAN = 36;
const OLD_STEEL = new THREE.Color(0x7d6652), STEEL = new THREE.Color(0x8a8d92), PLATFORM = new THREE.Color(0xb4b1a8), TACTILE = new THREE.Color(0xa8483c), SHELTER = new THREE.Color(0x6e8a99), POST = new THREE.Color(0x4a4d52), POLE = 0xc9a424;
const DPMK_BLUE = new THREE.Color(0x1f5fae), DPMK_WHITE = new THREE.Color(0xeeeeea);
// Vario LF2+ (scripts/blender/tram.py): distances from the nose. Each section hangs on the chord between its two pivots (bogie or joint).
const LEN = 26.6, PIVOTS: [number, number][] = [[3.0, 15.8], [15.8, 24.4]], PAN_D = 6.3, PAN_HEAD = 0.55, ROOF_Y = 3.47, PAN_TOP = 2.42, BODY_Y = 0.04;

function offsetLine(p: number[], off: number): number[] {
  const out: number[] = [], n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = p[2 * b] - p[2 * a], dz = p[2 * b + 1] - p[2 * a + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    out.push(p[2 * i] - dz * off, p[2 * i + 1] + dx * off);
  }
  return out;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// A flat strip along a polyline with real corners (mitred), a top and two walls: platforms and shelter roofs that follow a bend without gaps.
function slab(b: Builder, p: number[], w: number, y0: number, y1: number, color: THREE.Color): void {
  const n = p.length / 2; if (n < 2) return;
  const nx: number[] = [], nz: number[] = [], k: () => [number, number] = () => [0, 0];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), c = Math.min(n - 1, i + 1);
    let dx = p[2 * c] - p[2 * a], dz = p[2 * c + 1] - p[2 * a + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    nx.push(-dz); nz.push(dx);
  }
  const L = (i: number, y: number): number[] => [p[2 * i] + nx[i] * w / 2, y, p[2 * i + 1] + nz[i] * w / 2], R = (i: number, y: number): number[] => [p[2 * i] - nx[i] * w / 2, y, p[2 * i + 1] - nz[i] * w / 2];
  const quad = (A: number[], B: number[], C: number[], D: number[], nn: number[]): void => { b.tri(A, B, C, nn, k, color); b.tri(A, C, D, nn, k, color); };
  for (let i = 0; i + 1 < n; i++) {
    const sx = (nx[i] + nx[i + 1]) / 2, sz = (nz[i] + nz[i + 1]) / 2;
    quad(L(i, y1), R(i, y1), R(i + 1, y1), L(i + 1, y1), [0, 1, 0]);
    quad(L(i, y0), L(i + 1, y0), L(i + 1, y1), L(i, y1), [sx, 0, sz]);
    quad(R(i, y0), R(i, y1), R(i + 1, y1), R(i + 1, y0), [-sx, 0, -sz]);
  }
  const e = n - 1, tx0 = p[0] - p[2], tz0 = p[1] - p[3], tx1 = p[2 * e] - p[2 * e - 2], tz1 = p[2 * e + 1] - p[2 * e - 1];
  quad(L(0, y0), L(0, y1), R(0, y1), R(0, y0), [tx0, 0, tz0]); quad(R(e, y0), R(e, y1), L(e, y1), L(e, y0), [tx1, 0, tz1]);
}
// points of a route from s0 to s1, every `step` metres
const sample = (r: Route, s0: number, s1: number, step: number): number[] => { const out: number[] = []; const n = Math.max(2, Math.ceil((s1 - s0) / step) + 1); for (let i = 0; i < n; i++) { const q = pointAt(r, s0 + (s1 - s0) * i / (n - 1)); out.push(q[0], q[1]); } return out; };
/** Height of the wire at `s` metres along a route: lowest half way between two poles (poles stand at 12 + 36k, see js/core/placement.ts). */
export const wireY = (s: number): number => { const f = (((s - 12) % SPAN) + SPAN) % SPAN / SPAN; return WIRE_HI - SAG * 4 * f * (1 - f); };
// A 12 mm contact wire is far below a pixel at street distance: drawn as a ribbon that faces the camera and never gets thinner than MIN_PX, so it stays one unbroken line.
const WIRE_R = 0.006, MIN_PX = 1.5;
function wireMesh(routes: Route[]): THREE.Mesh {
  const pos: number[] = [], tng: number[] = [], side: number[] = [], idx: number[] = [];
  for (const r of routes) {
    const n = Math.max(2, Math.ceil(r.len / 1.5) + 1), base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const s = r.len * i / (n - 1), q = pointAt(r, s), y = wireY(s), y2 = wireY(s + 0.5);
      for (const sd of [-1, 1]) { pos.push(q[0], y, q[1]); tng.push(q[2] * 0.5, y2 - y, q[3] * 0.5); side.push(sd); }
      if (i + 1 < n) { const a = base + 2 * i; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('tng', new THREE.Float32BufferAttribute(tng, 3)); g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx);
  const res = { value: new THREE.Vector2(1280, 720) }, m = new THREE.MeshBasicMaterial({ color: 0x26272a, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRes = res;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tng;\nattribute float side;\nuniform vec2 uRes;')
      .replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vec4 c0 = projectionMatrix * mvPosition, c1 = projectionMatrix * modelViewMatrix * vec4(transformed + tng, 1.0);
  vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * uRes; d = length(d) > 1e-6 ? normalize(d) : vec2(1.0, 0.0);
  float px = max(${MIN_PX.toFixed(2)}, ${(2 * WIRE_R).toFixed(4)} * projectionMatrix[1][1] * 0.5 * uRes.y / max(0.01, -mvPosition.z));
  c0.xy += vec2(-d.y, d.x) * side * px / uRes * c0.w;
  gl_Position = c0;`);
  };
  m.customProgramCacheKey = () => 'tram-wire';
  const mesh = new THREE.Mesh(g, m), v = new THREE.Vector2();
  mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); if (rt) res.value.set(rt.width, rt.height); else res.value.copy(r.getDrawingBufferSize(v)); };
  mesh.frustumCulled = false; mesh.name = 'tram-wire';
  return mesh;
}

interface TramParts { sections: { geo: THREE.BufferGeometry; mat: THREE.Material }[][]; pan: { geo: THREE.BufferGeometry; mat: THREE.Material }[] }
const partsByLod = new Map<string, TramParts>();
// The model's own materials: the body atlas glows at night (interior, lamps, destination display); the glass is see-through so the interior shows.
function tramParts(model: THREE.Object3D): TramParts | null {
  const lod = settings.quality === 'low' ? '_lod1' : '', hit = partsByLod.get(lod);
  if (hit) return hit;
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2730, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.2 });
  let body: THREE.MeshStandardMaterial | null = null;
  const take = (name: string) => {
    const node = model.getObjectByName(name); if (!node) return null;
    node.updateWorldMatrix(true, true);
    const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
    node.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial, isGlass = src.name.includes('glass');
      if (!isGlass && !body) { body = src; body.emissive.setHex(0xffffff); body.emissiveIntensity = 0; glowMats.push(body); }
      const geo = m.geometry.clone().applyMatrix4(new THREE.Matrix4().copy(m.matrixWorld).premultiply(new THREE.Matrix4().copy(model.matrixWorld).invert()));
      out.push({ geo, mat: isGlass ? glass : (body as THREE.MeshStandardMaterial) });
    });
    return out;
  };
  const f = take('tram_front' + lod), r = take('tram_rear' + lod), p = take('tram_pantograph');
  if (!f || !r || !p) return null;
  const parts = { sections: [f, r], pan: p }; partsByLod.set(lod, parts);
  return parts;
}

/** The old tram tracks of Hlavna (S0006 40; S0007 09: the disused ways of OSM): set flush in the paving, a band of setts between and beside the rails and the two rails
 *  at the real gauge, worn flat and dull (fainter than a running line); never a bed, a tram, a pole, a wire or a platform. Ribbons, so bends join without gaps. */
export function buildOldTracks(plan: Plan, group: THREE.Group): void {
  if (!plan.oldTracks.length) return;
  const steel = new Builder(), setts = new Builder();
  for (const p of plan.oldTracks) {
    ribbon(setts, p, GAUGE + 0.5, LAYER.oldtrack, 3);
    for (const side of [-1, 1]) ribbon(steel, offsetLine(p, side * GAUGE / 2), 0.07, LAYER.oldtrack + 0.005, 3);       // (5 mm: the rail heads stay flush, and apart from the setts for the depth test)
  }
  mesh(setts, layerMat(null, 'oldtrack', { color: 0x8a847a, roughness: 1 }), group);
  mesh(steel, layerMat(null, 'oldtrack', { color: OLD_STEEL, roughness: 0.8, metalness: 0.2 }), group);
}

/** The poles of the overhead wire [x, z, direction of the arm], one instanced mesh. */
export function tramPoles(poles: number[][]): THREE.InstancedMesh {
  const geo = mergeColored([[new THREE.CylinderGeometry(0.07, 0.1, 6.3, 6).translate(0, 3.15, 0), POLE], [box(2.4, 0.09, 0.09, 1.2, 6.0, 0), POLE]]);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }), poles.length), m = new THREE.Matrix4();
  poles.forEach(([x, z, a], i) => { m.makeRotationY(a).setPosition(x, 0, z); im.setMatrixAt(i, m); });
  return im;
}

export interface TramHost { group: THREE.Group; plan: Plan; model?: THREE.Object3D | null }
interface TramRun { sections: THREE.Object3D[]; run: { r: Route; sch: Schedule }; sch: Schedule; phase: number; visible: boolean; at?: { s: number; moving: boolean }; still: number; dwellId: number; runId: number }
export interface TramPlatform { x: number; z: number; rot: number; tx: number; tz: number; w: number; len: number; line: number; s: number }
export interface TramLine {
  platforms: TramPlatform[]; lines: number; trams: number; stops: number;
  activeRails?: number[][];
  where(): { x: number; z: number; hx: number; hz: number; moving: boolean; id: number }[];       // id: the same while one tram runs one way (a new run is a new id)
  /** The centre of every section of every running tram (x, z) and the half width: what a car must keep clear of (js/world.ts). */
  bodies(): { x: number; z: number; r: number; zone: boolean }[];
  /** The boxes of every section of every running tram (world frame of the group), for the audits. */
  rects(): { x: number; z: number; ux: number; uz: number; a: number; b: number }[];
  /** Trams standing at a stop: the centre of each of their sections (x, z), the heading along the track, dwell time, and front door positions on the platform side. */
  stopped(): { x: number; z: number; hx: number; hz: number; t: number; dur: number; atStop: boolean; token: number; doors: [number, number][]; key: string }[]; setCount(n: number): void; update(dt: number): void; reset(): void;
  /** The signals of the street detail: the trams stop at the line on red (their timetables are played forward with the light cycle). */
  setSignals(lights: Light[] | null): void;
  /** S0007 04: on a road-plan plot the trams run on the road simulation (js/world.ts traffic.roadTrams): `feed` gives each tram slot's track (index of the line),
   *  nose metres along it and speed, or null; then the timetables rest and `sync` places the trams after each traffic step. Null: back to the timetables. */
  follow(feed: (() => (TramFeed | null)[]) | null): void;
  sync(dt: number): void;
}
export interface TramFeed { track: number; s: number; v: number }
export const BED_PAVED = new THREE.Color(0x5d5c58), BED_GRASS = new THREE.Color(0x6f9a58), BED_WALK = new THREE.Color(0x8f8a80);       // the paved bed, the grass bed, a footway across a grass bed
export function buildTramLine(osm: OsmExtract, { group, plan, model }: TramHost): TramLine | null {
  const lines = plan.tramLines;
  if (!lines.length) return null;
  // track bed in high-resolution synced runs (paved beside a road / crossing, grass elsewhere); aprons bridge converging beds of both kinds; rails and wire along the whole line
  const bedB = new Builder(), steel = new Builder(), furniture = new Builder();
  const beds = plan.surface?.beds ?? buildTramBeds(osm, plan);
  // S0006 03: where a paved and a grass bed meet the paving lies 4 mm higher, so the two never share a plane; the footways that cross a grass bed lie on both (S0029)
  for (const bed of beds.runs) ribbon(bedB, bed.p, BED_W, bed.paved ? LAYER.bed + 0.004 : LAYER.bed, 3, bed.paved ? BED_PAVED : BED_GRASS);
  for (const f of beds.pavedAprons) fillPoly(bedB, f, LAYER.bed + 0.004, 3, [0, 1, 0], 0, BED_PAVED);
  for (const f of beds.grassAprons) fillPoly(bedB, f, LAYER.bed, 3, [0, 1, 0], 0, BED_GRASS);
  for (const q of plan.surface?.patches ?? []) if (q.k === 'bed') fillPoly(bedB, q.p, LAYER.bed + 0.004, 3, [0, 1, 0], 0, BED_PAVED);
  for (const q of plan.surface?.over ?? []) ribbon(bedB, q.p, q.w, LAYER.bed + 0.007, 3, BED_WALK);
  for (const r of lines) {
    for (const side of [-1, 1]) {
      const q = offsetLine(r.p, side * GAUGE / 2);
      for (let i = 0; i + 3 < q.length; i += 2) stripe(steel, q[i], q[i + 1], q[i + 2], q[i + 3], RAIL.w, RAIL_Y0, RAIL_Y1, STEEL, true);
    }
  }
  const bedM = mesh(bedB, layerMat(null, 'bed', { vertexColors: true, roughness: 1 }), group); if (bedM) bedM.userData.groundLayer = LAYER.bed;       // (paving and footways lie 4 and 7 mm above the grass: still one flat layer for the audit)
  // S0028 01: the rails need their own depth bias (the bed's bias pulled it over them from some 25 m on) and a minimum width on screen (11 cm is under a pixel from 85 m)
  const rails = mesh(steel, keepRailWidth(layerMat(null, 'rail', { vertexColors: true, roughness: 0.45, metalness: 0.5 })), group);
  if (rails) { rails.name = 'tram-rails'; trackRailHeight(rails); }
  group.add(wireMesh(lines));

  // poles on alternate sides every 36 m (the plan keeps those whose spot is free; one instanced mesh), painted yellow like the DPMK poles
  const poles = plan.poles;
  if (poles.length) {
    const im = tramPoles(poles); im.castShadow = true; group.add(im);
  }

  // stops: a platform of paving with a red tactile strip on one side of the line and a small shelter (fitted inside platform width); trams align their front doors with the platform
  const platforms: TramLine['platforms'] = [];
  const stopsOf = (r: Route): number[] => {
    const li = lines.indexOf(r);
    const matched = li >= 0 ? plan.platforms.filter((p) => p.line === li).map((p) => Math.min(r.len - 2, p.s + 8.0)) : [];
    return matched.length ? matched : snapStops(r, osm.stops || [], 16, 60);
  };
  for (const pl of plan.platforms) {
    const r = lines[pl.line], s = pl.s, o = pl.off ?? 2.75, w = pl.w ?? 2.2, halfL = pl.r || 7;
    const sw = Math.min(1.3, w - 0.38), edgeDist = o - w / 2;
    const side = pl.side, [x, z, dx, dz] = pointAt(r, s), nx = -dz * side, nz = dx * side;
    platforms.push({ x: x + nx * o, z: z + nz * o, rot: Math.atan2(-nx, -nz), tx: dx, tz: dz, w, len: 2 * halfL, line: pl.line, s });
    const run = (a: number, b: number, off: number): number[] => offsetLine(sample(r, s + a, s + b, 1.75), side * off);
    slab(furniture, run(-halfL, halfL, o), w, 0, 0.28, PLATFORM);
    slab(furniture, run(-halfL, halfL, edgeDist + 0.24), 0.32, 0, 0.3, TACTILE);
    const so = o + w / 2 - sw / 2 - 0.06;
    slab(furniture, run(-3, 3, so), sw, 2.4, 2.5, SHELTER);
    for (const e of [-3, 3]) { const q = offsetLine(sample(r, s + e - 0.05, s + e + 0.05, 0.1), side * (so + sw / 2 - 0.07)); slab(furniture, q, 0.1, 0.28, 2.4, POST); }
    slab(furniture, run(-3, 3, so + sw / 2 - 0.04), 0.05, 0.9, 2.3, SHELTER);   // back glass
    // the DPMK stop sign (S0005 09): blue plate with a white band on a pole at the end of the platform, and a timetable post at the other end
    const postOff = Math.min(o + w / 2 - 0.22, o + 0.2);
    const post = (a: number, c: number, y0: number, y1: number, pw: number, color: THREE.Color): void => slab(furniture, offsetLine(sample(r, s + a, s + a + 0.06, 0.06), side * c), pw, y0, y1, color);
    post(6.2, postOff, 0.28, 3.1, 0.09, POST); post(6.2, postOff, 2.55, 3.15, 0.5, DPMK_BLUE); post(6.2, postOff, 2.75, 2.98, 0.4, DPMK_WHITE); post(6.2, postOff, 2.84, 2.9, 0.3, DPMK_BLUE);
    post(-6.2, postOff, 0.28, 2.2, 0.07, POST); post(-6.2, postOff, 1.4, 2.0, 0.42, DPMK_WHITE); post(-6.2, postOff, 1.88, 2.0, 0.43, DPMK_BLUE);
  }
  mesh(furniture, material(null, { vertexColors: true, roughness: 0.85 }), group, true);

  // trams: the lines nearest to the tower first; each tram runs one way along its line, stands at the stops and starts again at the start
  const dOf = (r: Route) => { let d = 1e9; for (let i = 0; i < r.p.length; i += 2) d = Math.min(d, Math.hypot(r.p[i], r.p[i + 1])); return d; };
  const END_FAR = 240, GAP = 4;       // how far from the tower a line has to end to run; seconds out of sight between two runs
  const edgeRun = (x: number, z: number) => Math.max(50, 370 - Math.hypot(x, z));       // straight extension past an end so every tram enters and leaves past FOG_FAR (320 m)
  const runBounds = (r: Route) => ({ from: -edgeRun(r.p[0], r.p[1]) + LEN, to: r.len + edgeRun(r.p[r.p.length - 2], r.p[r.p.length - 1]) });
  const span = LEN, kit = model ? tramParts(model) : null;
  // A line is open at both ends: a tram comes in from past the start along the straight extension of the line (outside fog), runs it with its stops and drives out past the end,
  // where nobody sees it, stands there a while and comes in again. Only a line whose ends are both outside the view runs (a line cut at the tower or a plot edge nearer than END_FAR would
  // show a tram appear from nowhere): its track is laid all the same. Nothing is ever put back to the start in view and nothing reverses.
  const endsFar = (r: Route): boolean => { const n = r.p.length; return Math.min(Math.hypot(r.p[0], r.p[1]), Math.hypot(r.p[n - 2], r.p[n - 1])) >= END_FAR; };
  const runs = kit ? lines.filter((r) => r.len > span + 40 && endsFar(r)).sort((a, b) => (Math.floor(dOf(a) / 8) - Math.floor(dOf(b) / 8)) || b.len - a.len).slice(0, 4)
    .map((r) => ({ r, sch: makeSchedule(r.len, stopsOf(r), { span, speed: 8.5, dwell: 10, pause: GAP, ...runBounds(r) }) })) : [];
  const trams: TramRun[] = [], MAX = ROAD_TRAMS, TIMED = 3;       // slots (the road simulation runs ROAD_TRAMS, S0007 08); the timetables without it run three
  const mk = (p: { geo: THREE.BufferGeometry; mat: THREE.Material }): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(p.geo, p.mat, MAX); im.castShadow = !(p.mat as THREE.Material).transparent; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.name = 'tram'; group.add(im); return im;
  };
  const secIms = kit ? kit.sections.map((list) => list.map(mk)) : [], panIms = kit ? kit.pan.map(mk) : [];
  if (runs.length) for (let i = 0; i < MAX; i++) {
    const run = runs[i % runs.length], slot = runs.length === 1 ? i / TIMED : i === 0 ? 0 : i === 1 ? 0.95 : 0.5;
    trams.push({ sections: PIVOTS.map(() => new THREE.Object3D()), run, sch: run.sch, phase: slot * run.sch.period, visible: false, still: 0, dwellId: 0, runId: i });
  }
  let clock = 0, want = 1;
  const TRAM_DWELL = 10;
  const TRAM_DOORS_Z: [number[], number[]] = [[5.7, -2.9], [0.5, -4.85]];       // centre z in front and rear section coordinates (scripts/blender/tram.py DOORS)
  const atStopMark = (t: TramRun): boolean => {
    const s = (t.at as { s: number } | undefined)?.s; if (s === undefined) return false;
    return stopsOf(t.run.r).some((st) => Math.abs(s - st) < 1.2);
  };
  const doorGlow = new THREE.InstancedMesh(box(0.03, 1.98, 1.24, 0, 0, 0), new THREE.MeshStandardMaterial({ color: 0x1e2832, roughness: 0.75, emissive: 0x2a2010, emissiveIntensity: 0.45 }), MAX * 4);
  const doorLeaf = new THREE.InstancedMesh(box(0.035, 1.98, 0.60, 0, 0, 0), new THREE.MeshStandardMaterial({ color: 0x2a96d6, roughness: 0.4 }), MAX * 8);
  const doorStep = new THREE.InstancedMesh(box(0.16, 0.05, 1.24, 0, 0, 0), new THREE.MeshStandardMaterial({ color: 0xe6c84a, roughness: 0.6 }), MAX * 4);
  for (const im of [doorGlow, doorLeaf, doorStep]) { im.name = 'tram-door'; im.frustumCulled = false; im.count = 0; group.add(im); }
  const riders = kit ? new Riders(MAX * 24, 'tram-passenger') : null; if (riders) group.add(riders.group);       // (S0007 08: the passengers)
  const panM = new THREE.Matrix4(), panS = new THREE.Matrix4(), dm = new THREE.Matrix4(), ds = new THREE.Matrix4();
  let feed: (() => (TramFeed | null)[]) | null = null;
  const place = (t: TramRun): void => {
    const at = feed && t.at ? t.at : t.sch.at(clock + t.phase); t.at = at;
    t.sections.forEach((m, k) => {
      const [d0, d1] = PIVOTS[k], f = pointAtExt(t.run.r, at.s - d0), b = pointAtExt(t.run.r, at.s - d1);
      m.position.set((f[0] + b[0]) / 2, BODY_Y, (f[1] + b[1]) / 2);
      m.rotation.y = Math.atan2(f[0] - b[0], f[1] - b[1]);
      m.updateMatrix();
    });
  };
  const panZ = (PIVOTS[0][0] + PIVOTS[0][1]) / 2 - PAN_D;
  const flush = (): void => {
    const vis = trams.filter((t) => t.visible); let n = 0, ng = 0, nl = 0;
    riders?.begin();
    for (const t of vis) {
      t.sections.forEach((m, k) => { for (const im of secIms[k]) im.setMatrixAt(n, m.matrix); riders?.put(`t${trams.indexOf(t)}`, 'tram', k === 0 ? 'tram_front' : 'tram_rear', m.matrix); });
      // the pantograph is raised until its head touches the wire, which sags between the poles
      const ws = (t.at as { s: number }).s - PAN_D - PAN_HEAD, lift = (wireY(ws) - WIRE_R - BODY_Y - ROOF_Y) / PAN_TOP;
      panM.copy(t.sections[0].matrix).multiply(panS.makeTranslation(0, ROOF_Y, panZ)).multiply(panS.makeScale(1, lift, 1));
      for (const im of panIms) im.setMatrixAt(n, panM);
      if (!t.at?.moving && t.still > 0.08 && atStopMark(t)) {
        const open = Math.max(0, Math.min(1, (t.still - 0.08) / 0.4, (TRAM_DWELL - t.still) / 0.45));
        if (open > 0.02) {
          t.sections.forEach((m, k) => {
            for (const dz of TRAM_DOORS_Z[k]) {
              dm.copy(m.matrix).multiply(ds.makeTranslation(-1.24, 1.38, dz)); doorGlow.setMatrixAt(ng, dm);
              dm.copy(m.matrix).multiply(ds.makeTranslation(-1.32, 0.29, dz)).multiply(ds.makeScale(1, 1, open)); doorStep.setMatrixAt(ng, dm);
              ng++;
              const slide = 0.31 + open * 0.52;
              dm.copy(m.matrix).multiply(ds.makeTranslation(-1.275, 1.38, dz + slide)); doorLeaf.setMatrixAt(nl++, dm);
              dm.copy(m.matrix).multiply(ds.makeTranslation(-1.275, 1.38, dz - slide)); doorLeaf.setMatrixAt(nl++, dm);
            }
          });
        }
      }
      n++;
    }
    for (const im of [...secIms.flat(), ...panIms]) { im.count = n; im.instanceMatrix.needsUpdate = true; }
    doorGlow.count = doorStep.count = ng; doorLeaf.count = nl; riders?.end();
    for (const im of [doorGlow, doorLeaf, doorStep]) im.instanceMatrix.needsUpdate = true;
  };
  const pivot = new THREE.Vector3();
  // a tram on the straight extension past an end of its line is on no track (and out of sight): cars and the audits do not know it
  const onTrack = (t: TramRun): boolean => { const s = (t.at as { s: number }).s; return s > 0 && s - span < t.run.r.len; };
  return {
    platforms, lines: lines.length, trams: trams.length, stops: lines.reduce((n, r) => n + stopsOf(r).length, 0),
    activeRails: runs.map((u) => u.r.p),
    // where each running tram is (front section, metres, heading) and whether it drives: for the checks
    where: () => trams.filter((t) => t.visible).map((t) => {
      const m = t.sections[0]; pivot.set(0, 0, 1).applyQuaternion(m.quaternion);
      return { x: m.position.x, z: m.position.z, hx: pivot.x, hz: pivot.z, moving: (t.at as { moving: boolean }).moving, id: t.runId };
    }),
    bodies: () => trams.filter((t) => t.visible && onTrack(t)).flatMap((t) => {
      const real = t.sections.flatMap((m, k) => {      // discs <= 1.0 m apart covering the full section rect including all four corners
        const half = k === 0 ? 8.4 : 5.5, n = Math.max(1, Math.ceil(half * 2)), sx = Math.sin(m.rotation.y), sz = Math.cos(m.rotation.y);
        return Array.from({ length: n + 1 }, (_, j) => { const u = -half + (2 * half) * j / n; return { x: m.position.x + sx * u, z: m.position.z + sz * u, r: 1.85, zone: false }; });
      });
      const at = t.at as { s: number; moving: boolean }, ahead: { x: number; z: number; r: number; zone: boolean }[] = [];
      if (at.moving || (t.still >= 7 && atStopMark(t))) {
        for (let d = 4; d <= 36; d += 2) { const q = pointAtExt(t.run.r, at.s + d); ahead.push({ x: q[0], z: q[1], r: 2.0, zone: true }); }       // the track it sweeps in the next 4 s: a car has room to brake clear of the curve
        for (let d = 6; d <= 36; d += 2) {       // on curves, the rigid nose and tail overhangs swing laterally off the rail centreline
          const sf = at.s + d, f = pointAtExt(t.run.r, sf - PIVOTS[0][0]), b = pointAtExt(t.run.r, sf - PIVOTS[0][1]), q1 = pointAtExt(t.run.r, sf - 1), q2 = pointAtExt(t.run.r, sf - PIVOTS[0][1] - 2);
          const dx = f[0] - b[0], dz = f[1] - b[1], l = Math.hypot(dx, dz) || 1, nx = f[0] + dx / l * 2.0, nz = f[1] + dz / l * 2.0, rx = b[0] - dx / l * 2.0, rz = b[1] - dz / l * 2.0;
          if (Math.hypot(nx - q1[0], nz - q1[1]) > 0.15) ahead.push({ x: nx, z: nz, r: 1.9, zone: true });
          if (Math.hypot(rx - q2[0], rz - q2[1]) > 0.15) ahead.push({ x: rx, z: rz, r: 1.9, zone: true });
        }
      }
      return [...real, ...ahead];
    }),
    rects: () => trams.filter((t) => t.visible && onTrack(t)).flatMap((t) => t.sections.map((m, k) => ({ x: m.position.x, z: m.position.z, ux: Math.sin(m.rotation.y), uz: Math.cos(m.rotation.y), a: k === 0 ? 9.4 : 6.5, b: 1.33 }))),
    setSignals(lights) {
      for (const t of trams) {
        if (!lights?.length) { t.sch = t.run.sch; continue; }
        const r = t.run.r, stops = stopsOf(r);
        // the lights run on the scene clock; this tram's table runs on clock + phase
        t.sch = makeSignalSchedule(r.len, stops, { span, speed: 8.5, dwell: 10, pause: GAP, ...runBounds(r), cycle: PHASE.period, stopFor: (s, tt) => { const q = pointAtExt(r, s); return stopAhead(lights, tt - t.phase, q[0], q[1], q[2], q[3], 45, TRAM_CLEAR); } });
      }
      if (!feed) { trams.forEach((t) => { if (t.visible) place(t); }); flush(); }
    },
    follow(f) {
      feed = f; for (const t of trams) { t.still = 0; t.at = undefined; }
      if (f) this.sync(0); else this.setCount(want);
    },
    sync(dt) {
      if (!feed) return;
      const list = feed();
      trams.forEach((t, i) => {
        const a = list[i], r = a ? lines[a.track] : undefined;
        if (!a || !r) { if (t.visible) t.runId += MAX; t.visible = false; t.still = 0; return; }
        if (t.visible && (t.run.r !== r || (t.at && a.s < t.at.s - 5))) t.runId += MAX;       // (a new run in the same slot)
        t.visible = true; t.run = { r, sch: t.run.sch }; t.at = { s: a.s, moving: a.v > 0.05 }; place(t);
        if (t.at.moving) t.still = 0; else { if (t.still === 0) t.dwellId++; t.still += dt; }
      });
      flush();
    },
    setCount(n) { want = n; if (feed) return; trams.forEach((t, i) => { t.visible = i < Math.min(n, TIMED); if (t.visible) place(t); }); flush(); },
    stopped() {
      const out: { x: number; z: number; hx: number; hz: number; t: number; dur: number; atStop: boolean; token: number; doors: [number, number][]; key: string }[] = [];
      trams.forEach((t, ti) => {
        if (!t.visible || t.at?.moving) return;
        const atStop = atStopMark(t), token = (ti + 1) * 100000 + t.dwellId;
        t.sections.forEach((m, k) => {
          const a = m.rotation.y, hx = Math.sin(a), hz = Math.cos(a), nx = -hz, nz = hx;
          const doors: [number, number][] = TRAM_DOORS_Z[k].map((dz) => [m.position.x + hx * dz + nx * 1.45, m.position.z + hz * dz + nz * 1.45]);
          out.push({ x: m.position.x, z: m.position.z, hx, hz, t: t.still, dur: TRAM_DWELL, atStop, token, doors, key: `t${ti}` });
        });
      });
      return out;
    },
    reset() { clock = 0; for (const t of trams) { t.still = 0; t.dwellId = 0; } if (feed) { this.sync(0); return; } trams.forEach((t) => { if (t.visible) place(t); }); flush(); },
    update(dt) { clock += dt; if (feed) return; trams.forEach((t) => { if (t.visible) { place(t); if (t.at?.moving) t.still = 0; else { if (t.still === 0) t.dwellId++; t.still += dt; } } }); flush(); },
  };
}

// The tram line of the scene in view; People.applyTraffic sets how many run, main.js advances the clock.
export const Trams: { line: TramLine | null; want: number; onCount: ((n: number) => void) | null; use(line: TramLine | null | undefined): void; setCount(n: number): void; update(dt: number): void; reset(): void } = {
  line: null, want: 1, onCount: null,
  use(line) { this.line = line || null; this.setCount(this.want); },
  setCount(n) { this.want = n; this.line?.setCount(n); this.onCount?.(n); },       // (onCount: the road simulation runs that many, js/level-scene.ts)
  update(dt) { this.line?.update(dt); },
  reset() { this.line?.reset(); },
};
