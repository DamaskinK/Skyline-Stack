/*
 * File:    js/fx.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Particles, rain and snow, lightning, residents and pedestrians.
 */
// Particle effects, weather particles, lightning, and the residents who move into each new floor.
import * as THREE from 'three';
import { CFG, ROAD_TRAMS } from './config.js';
import { scene, mergeColored, traffic, roadTraffic, camera } from './world.js';
import type { ParkedCars } from './cars.js';
import { Trams } from './trams.js';
import { armPose, BAR, GRIP_X, gripOf, shoulderOf, UPPER, FORE, HIP as RIDER_HIP, LEAN } from './core/rider-pose.js';
import { walkerHold } from './core/signals.js';
import type { Light } from './core/street-detail.js';
import { bindZebras, clipWays, crossPoint, newWalkerPool, stepWalkerPool, walkerAt, zebraStates, zebraYield } from './core/crossings.js';
import type { CrossWalker, Crossing, WalkerPool, ZebraState } from './core/crossings.js';
import { puffTex, starTex, canvas2d, toTex } from './textures.js';
import { settings } from './settings.js';
import { drawTogether, installLowBatches, LiveBatch, SpriteBatch } from './low-batch.js';
import { WALK_REACH } from './core/path-clip.js';
import { inSite, type SiteOutline } from './core/site-outline.js';
import { footY, type WalkHeight } from './core/walk-height.js';
import { flipLaneLat, LANE_OFFSET, laneJitter, PLAZA_LANE_OFFSET, steerWalker } from './core/walker-steer.js';
import type { SteerNeighbor } from './core/walker-steer.js';
import { styleFor, skinFor, dressForCold } from './people/styles.js';
import { buildFigure, makeFigureMaterial } from './people/figure.js';
import type { Outfit } from './people/styles.js';
import type { buildStreetLife } from './street-life.js';
import type { Vec3 } from './types.js';
import { Christmas, xmasOn } from './christmas.js';
import { visitorAt, type MarketPlan } from './core/christmas.js';
import { CHRISTMAS } from './config.js';

type Life = ReturnType<typeof buildStreetLife>;         // seats, standing spots, bike routes, basins and market events of the near ring
interface Wind { x: number; z: number; speed: number }
interface Puff { s: THREE.Sprite; v: THREE.Vector3; life: number; t: number; size: number; grow: number; gravity: number }
interface EmitOpts { n?: number; color?: number; colors?: number[] | null; size?: number; grow?: number; life?: number; speed?: number; up?: number; spread?: number; gravity?: number; add?: boolean }
interface FxApi {
  pool: THREE.Sprite[]; live: Puff[]; rings: { m: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; t: number }[];
  sprite(tex: THREE.Texture): THREE.Sprite; emit(tex: THREE.Texture, pos: Vec3, o?: EmitOpts): void;
  dust(pos: Vec3, big?: number): void; sparks(pos: Vec3): void; confetti(pos: Vec3): void; ring(pos: THREE.Vector3, color: number): void; update(dt: number): void;
}

// ── sprite particles: dust, sparks, confetti; rings on perfect drops ──
export const FX: FxApi = {
  pool: [], live: [], rings: [],
  sprite(tex) {
    const s = this.pool.pop() || new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    if (s.material.map !== tex) { s.material.map = tex; s.material.needsUpdate = true; }
    s.visible = true; scene.add(s); return s;
  },
  emit(tex, pos, { n = 8, color = 0xffffff, colors = null, size = 1, grow = 1.5, life = 0.8, speed = 3, up = 1, spread = 2, gravity = 0, add = false } = {}) {
    if (settings.quality === 'low') n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const s = this.sprite(tex); s.material.color.setHex(colors ? colors[i % colors.length] : color); s.material.opacity = 1;
      s.material.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
      const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
      s.position.set(pos.x + Math.cos(a) * r, pos.y + Math.random() * 0.3, pos.z + Math.sin(a) * r);
      const v = new THREE.Vector3(Math.cos(a) * speed * (0.5 + Math.random()), up * (0.5 + Math.random()), Math.sin(a) * speed * (0.5 + Math.random()));
      s.scale.setScalar(size);
      this.live.push({ s, v, life: life * (0.8 + Math.random() * 0.4), t: 0, size, grow, gravity });
    }
  },
  dust(pos, big = 1) { this.emit(puffTex, pos, { n: Math.round(10 * big), color: 0xd8d0c0, size: 1.2 * big, grow: 2.2, life: 1.0, speed: 2.5 * big, up: 0.6, spread: CFG.W * 0.5 }); },
  sparks(pos) { this.emit(starTex, pos, { n: 18, color: 0xffd34d, size: 0.7, grow: 0.2, life: 0.9, speed: 6, up: 5, spread: 1.5, gravity: 9, add: true }); },
  confetti(pos) { this.emit(starTex, pos, { n: 40, colors: [0xff5a6e, 0xffd34d, 0x52d9ff, 0x5dff9b, 0xffffff], size: 0.5, grow: 0, life: 2.2, speed: 7, up: 10, spread: 2, gravity: 8 }); },
  ring(pos, color) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.copy(pos); scene.add(m); this.rings.push({ m, t: 0 });
  },
  update(dt) {
    this.live = this.live.filter((p) => {
      p.t += dt; const k = p.t / p.life;
      if (k >= 1) { p.s.visible = false; scene.remove(p.s); this.pool.push(p.s); return false; }
      p.v.y -= p.gravity * dt; p.v.multiplyScalar(1 - dt * 1.5);
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.setScalar(p.size * (1 + p.grow * k)); p.s.material.opacity = 1 - k * k;
      return true;
    });
    this.rings = this.rings.filter((r) => {
      r.t += dt; const k = r.t / 0.6;
      if (k >= 1) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); return false; }
      r.m.scale.setScalar(2 + k * 6); r.m.material.opacity = 1 - k; return true;
    });
  },
};
scene.add(new SpriteBatch(() => FX.live).group); installLowBatches(scene);

// ── rain, leaves and wind streaks follow the camera target (snow: js/blizzard.ts) ──
function linePool(n: number, color: number, op: number): [THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>, Float32Array] {
  const p = new Float32Array(n * 6);
  const m = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: op }));
  m.frustumCulled = false; m.visible = false; scene.add(m); return [m, p];   // hidden until updateWeather runs (it is skipped while the menu shows its still picture)
}
const RAIN_N = 1100, STREAK_N = 70;
const [rain, rainPos] = linePool(RAIN_N, 0xbfd6ff, 0.5);
const [streaks, streakPos] = linePool(STREAK_N, 0xffffff, 0.35);
for (let i = 0; i < RAIN_N; i++) { rainPos[i * 6] = (Math.random() - .5) * 50; rainPos[i * 6 + 1] = Math.random() * 40; rainPos[i * 6 + 2] = (Math.random() - .5) * 50; }
for (let i = 0; i < STREAK_N; i++) { streakPos[i * 6] = (Math.random() - .5) * 40; streakPos[i * 6 + 1] = Math.random() * 30; streakPos[i * 6 + 2] = (Math.random() - .5) * 30; }
// leaves blown by the wind (S0006 13): a small pool of brown-green points that drifts with the gusts
const LEAF_N = 60, leafPos = new Float32Array(LEAF_N * 3);
const leaves = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(leafPos, 3)), new THREE.PointsMaterial({ color: 0x9c8a3a, size: 0.32, transparent: true, depthWrite: false }));
leaves.frustumCulled = false; leaves.visible = false; scene.add(leaves);
for (let i = 0; i < LEAF_N; i++) { leafPos[i * 3] = (Math.random() - .5) * 44; leafPos[i * 3 + 1] = Math.random() * 24 - 8; leafPos[i * 3 + 2] = (Math.random() - .5) * 44; }
const wrap = (v: number, c: number, half: number) => (v < c - half ? v + half * 2 : v > c + half ? v - half * 2 : v);

let snowNow = false;
let crowdKeep = 1;
/** S0006 13: the share of the walkers who are out (1 = all); set by main.ts from the weather. */
export function setCrowdShare(k: number): void { crowdKeep = k; }
// S0006 13: `look` carries how hard the rain falls now (0..1, blended over a few seconds, see weather-look.ts): drizzle is a thin curtain, a storm the full pool.
export function updateWeather(dt: number, look: { rainAmt: number; snowAmt: number }, w: Wind, c: Vec3, active: boolean, clock: number) {
  const lo = settings.quality === 'low';
  rain.visible = look.rainAmt > 0.02 && active; snowNow = look.snowAmt > 0.02 && active;
  rain.geometry.setDrawRange(0, Math.ceil((lo ? RAIN_N / 2 : RAIN_N) * Math.min(1, look.rainAmt * 1.15)) * 2);
  rain.material.opacity = 0.18 + 0.4 * Math.min(1, look.rainAmt);
  if (rain.visible) {
    for (let i = 0; i < RAIN_N; i++) {
      const j = i * 6; rainPos[j + 1] -= 34 * dt; rainPos[j] += w.x * 0.7 * dt; rainPos[j + 2] += w.z * 0.7 * dt;
      rainPos[j] = wrap(rainPos[j], c.x, 25); rainPos[j + 1] = wrap(rainPos[j + 1], c.y, 20); rainPos[j + 2] = wrap(rainPos[j + 2], c.z, 25);
      rainPos[j + 3] = rainPos[j] - w.x * 0.05; rainPos[j + 4] = rainPos[j + 1] + 0.9; rainPos[j + 5] = rainPos[j + 2] - w.z * 0.05;
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }
  leaves.visible = active && w.speed > 3 && !snowNow;
  if (leaves.visible) {
    const lc = lo ? LEAF_N / 2 : LEAF_N; leaves.geometry.setDrawRange(0, lc);
    leaves.material.opacity = Math.min(0.9, (w.speed - 3) * 0.25);
    for (let i = 0; i < lc; i++) {
      const j = i * 3; leafPos[j] += (w.x * 1.1 + Math.sin(i * 1.7 + clock * 2.3) * 1.2) * dt; leafPos[j + 2] += (w.z * 1.1 + Math.cos(i * 2.1 + clock * 1.9) * 1.2) * dt;
      leafPos[j + 1] += Math.sin(i * 0.9 + clock * 3.1) * 0.9 * dt - 0.25 * dt;
      leafPos[j] = wrap(leafPos[j], c.x, 22); leafPos[j + 1] = wrap(leafPos[j + 1], c.y - 8, 12); leafPos[j + 2] = wrap(leafPos[j + 2], c.z, 22);
    }
    leaves.geometry.attributes.position.needsUpdate = true;
  }
  streaks.visible = active && w.speed > 3.5 && !snowNow;       // (the driven snow shows the wind itself: js/blizzard.ts)
  if (streaks.visible) {
    const sp = Math.max(1, w.speed), ux = w.x / sp, uz = w.z / sp, L = 1 + sp * 0.25;
    streaks.material.opacity = Math.min(0.5, (w.speed - 3.5) * 0.08);
    for (let i = 0; i < STREAK_N; i++) {
      const j = i * 6; streakPos[j] += w.x * 3 * dt; streakPos[j + 2] += w.z * 3 * dt;
      streakPos[j] = wrap(streakPos[j], c.x, 20); streakPos[j + 2] = wrap(streakPos[j + 2], c.z, 15);
      if (Math.abs(streakPos[j + 1] - c.y) > 15) streakPos[j + 1] = c.y + (Math.random() - 0.5) * 30;
      streakPos[j + 3] = streakPos[j] - ux * L; streakPos[j + 4] = streakPos[j + 1]; streakPos[j + 5] = streakPos[j + 2] - uz * L;
    }
    streaks.geometry.attributes.position.needsUpdate = true;
  }
}

// ── lightning ──
const boltPos = new Float32Array(3 * 2 * 14);
const bolt = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(boltPos, 3)), new THREE.LineBasicMaterial({ color: 0xeef3ff, fog: false }));
bolt.frustumCulled = false; bolt.visible = false; scene.add(bolt);
const boltLight = new THREE.PointLight(0xbfd4ff, 0, 120); scene.add(boltLight);
let boltT = 0;
export function strikeBolt(x: number, y: number, z: number) {
  const y0 = y + 70;
  let px = x + 12, pz = z - 6, py = y0;
  for (let i = 0; i < 14; i++) {
    const k = (i + 1) / 14;
    const nx = x + (12 - 12 * k) + (Math.random() - 0.5) * 4 * (1 - k), nz = z + (-6 + 6 * k) + (Math.random() - 0.5) * 3 * (1 - k), ny = y0 + (y + 0.2 - y0) * k;
    boltPos.set([px, py, pz, nx, ny, nz], i * 6); px = nx; py = ny; pz = nz;
  }
  bolt.geometry.attributes.position.needsUpdate = true; boltT = 0.25;
  boltLight.position.set(x, y + 6, z); boltLight.intensity = 400;
  FX.sparks({ x, y, z });
}
export function updateBolt(dt: number) {
  boltT -= dt; bolt.visible = boltT > 0 && Math.floor(boltT * 30) % 3 !== 0;
  boltLight.intensity *= Math.exp(-dt * 8);
}

// ── people ──
// Figures live in js/people/: clothing data per city (styles.js) and the low-poly figure with swinging limbs (figure.js).
let city = 'kosice', cold = false;
// What a person is for: sitting on a bench, a cyclist (no robes, they would tangle in the chain), or a construction worker (no coat/vest/hat/bag/scarf/bun under the hard hat and hi-vis vest).
interface PersonExtra { sit?: boolean; noRobe?: boolean; ride?: boolean; worker?: boolean }
function dress(extra: PersonExtra | null = null) {
  const st = styleFor(city), skins = skinFor(city);
  let o: Outfit = st.outfits[0];
  for (let tries = 0; tries < 6; tries++) {
    let sum = 0; for (const c of st.outfits) sum += c.w;
    let r = Math.random() * sum; o = st.outfits[0];
    for (const c of st.outfits) { r -= c.w; if (r <= 0) { o = c; break; } }
    if (!(extra?.noRobe && o.garment === 'robe')) break;            // riders do not wear robes
  }
  if (cold) o = dressForCold(o, Math.random);
  if (extra?.worker) {
    const { vest: _v, vestTrim: _vt, coat: _c, coatCol: _cc, bag: _b, bagCol: _bc, scarf: _sc, tie: _t, hat: _h, hatCol: _hc, headwear: _hw, headCol: _hc2, ...base } = o;
    void _v; void _vt; void _c; void _cc; void _b; void _bc; void _sc; void _t; void _h; void _hc; void _hw; void _hc2;
    o = { ...base, coat: 'none', hairStyle: base.hairStyle === 'bun' ? 'short' : base.hairStyle };
  }
  if (extra?.sit) o = { ...o, sit: true };
  if (extra?.ride) o = { ...o, ride: true };
  return { geo: buildFigure(o, skins[Math.floor(Math.random() * skins.length)]), scale: extra?.ride ? 1 : o.scale ?? 1 };   // a rider is always full size, the arms are posed for it
}
const UMBRELLA_COLS: [number, number][] = [[0xe74c3c, 0xffffff], [0x3498db, 0xffffff], [0xf1c40f, 0xe67e22], [0x2ecc71, 0xffffff], [0x9b59b6, 0xffd34d]];
const umbrellaTexs = UMBRELLA_COLS.map(([a, b]) => {
  const [c, x] = canvas2d(128, 8);
  for (let i = 0; i < 8; i++) { x.fillStyle = '#' + new THREE.Color(i % 2 ? b : a).getHexString(); x.fillRect(i * 16, 0, 16, 8); }
  return toTex(c);
});
const umbrellaGeo = new THREE.ConeGeometry(1.0, 0.45, 8, 1, true).translate(0, 1.95, 0);
const handleGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 4).translate(0.22, 1.5, 0);
const umbrellaMats = umbrellaTexs.map((t) => new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.7 }));
const handleMat = new THREE.MeshStandardMaterial({ color: 0x333333 });

// Low (S0033): everybody's bodies in one draw call, all umbrellas in a second; an umbrella's stripes and its handle are vertex colours there
const bodies = new LiveBatch(makeFigureMaterial(), { name: 'people', keys: { position: 3, normal: 3, color: 3, aLimb: 1 }, limbs: true });
const umbrellas = new LiveBatch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }), { name: 'umbrellas', keys: { position: 3, normal: 3, color: 3 } });
const striped = UMBRELLA_COLS.map(([a, b]) => paint(umbrellaGeo, (u) => (Math.min(7, Math.floor(u * 8)) % 2 ? b : a))), handlePainted = paint(handleGeo, () => 0x333333);
function paint(src: THREE.BufferGeometry, at: (u: number) => number): THREE.BufferGeometry {
  const g = src.toNonIndexed(), n = g.attributes.position.count, uv = g.attributes.uv, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i += 3) { c.setHex(at((uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3)); for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}

export function makePerson(withUmbrella: boolean, extra: PersonExtra | null = null) {
  const g = new THREE.Group();
  const { geo, scale } = dress(extra), mat = makeFigureMaterial();
  const body = new THREE.Mesh(geo, mat); body.castShadow = true; body.userData.noAo = true; body.userData.smallShadow = true; body.scale.setScalar(scale); g.add(body);
  const um = new THREE.Group();
  const k = Math.floor(Math.random() * umbrellaMats.length), handle = new THREE.Mesh(handleGeo, handleMat);
  const canopy = new THREE.Mesh(umbrellaGeo, umbrellaMats[k]); canopy.position.x = 0.22;
  um.add(canopy, handle); um.visible = withUmbrella; g.add(um);
  bodies.put(body, null, mat.userData.u); umbrellas.put(canopy, striped[k]); umbrellas.put(handle, handlePainted);
  mat.userData.u.uAmp.value = geo.userData.amp * 0.6; mat.userData.u.uRaise.value = withUmbrella ? 1 : 0;
  g.userData.extra = extra; g.userData.umbrella = um; g.userData.body = body; g.userData.u = mat.userData.u; g.userData.baseAmp = geo.userData.amp;
  g.scale.setScalar(1.25); scene.add(g); return g;
}
export function removePerson(p: THREE.Group) { scene.remove(p); p.userData.body.geometry.dispose(); p.userData.body.material.dispose(); }
// New outfits for the people already standing around (a new city or a change in the cold).
function redress(p: THREE.Group) {
  const old = p.userData.body, { geo, scale } = dress(p.userData.extra);
  old.geometry.dispose(); old.geometry = geo; old.scale.setScalar(scale);
  p.userData.baseAmp = geo.userData.amp;
}


// ── city life: people sitting and standing, dog walkers, cyclists (spots come from js/street-life.js through setRoutes) ──
const FADE_S = 0.5;       // s: a walker of the zebras fades in and out (S0013 06)
export const SEAT = 0.5, SIT_DROP = SEAT - 0.475 * 1.25;            // seat height of the benches, and how far a sitting figure sinks so its thighs rest on it
const rnd = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
type V3 = [number, number, number];
type ColGeo = [THREE.BufferGeometry, number];     // a geometry and its vertex colour
function bar(parts: ColGeo[], [x0, y0, z0]: V3, [x1, y1, z1]: V3, r: number, c: number) {
  const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), g = new THREE.CylinderGeometry(r, r, d.length(), 5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); parts.push([g, c]);
}
function mergeCol(parts: ColGeo[]) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const [g0, c] of parts) { const g = g0.index ? g0.toNonIndexed() : g0, k = new THREE.Color(c); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(k.r, k.g, k.b); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
}
// A bike is several meshes so that parts can turn (S0004 15): frame (static), two wheels (turn with the ground speed), crank arm (turns with the legs).
const BIKE_R = 0.3, BB: V3 = [0, 0.3, 0.02], CRANK = 0.17, HIP: V3 = RIDER_HIP, THIGH = 0.42, SHIN = 0.42;
const bikeGeos: Record<number, THREE.BufferGeometry> = {};
function bikeGeo(color: number) {                                    // frame, fork, bars, saddle (no wheels, no crank)
  if (bikeGeos[color]) return bikeGeos[color];
  const P: ColGeo[] = [], R = BIKE_R;
  bar(P, [0, R, -0.46], [0, 0.55, -0.12], 0.022, color); bar(P, [0, 0.55, -0.12], [0, 0.62, 0.34], 0.022, color); bar(P, [0, R, -0.46], [0, 0.62, 0.34], 0.018, color);
  bar(P, [0, 0.3, 0.02], [0, 0.55, -0.12], 0.022, color); bar(P, [0, R, 0.46], [0, BAR[1] - 0.02, BAR[2] + 0.01], 0.022, 0x3a3d44); bar(P, [-GRIP_X - 0.05, BAR[1], BAR[2]], [GRIP_X + 0.05, BAR[1], BAR[2]], 0.016, 0x3a3d44);
  for (const sx of [-1, 1]) bar(P, [sx * (GRIP_X - 0.05), BAR[1], BAR[2]], [sx * (GRIP_X + 0.06), BAR[1], BAR[2]], 0.022, 0x1c1d20);   // rubber grips
  bar(P, [0, 0.3, 0.02], [0, R, -0.46], 0.016, color);
  P.push([new THREE.BoxGeometry(0.1, 0.04, 0.22).translate(0, 0.7, -0.16), 0x2a2a2a]);
  return (bikeGeos[color] = mergeCol(P));
}
let wheelGeoCache: THREE.BufferGeometry | null = null;
function wheelGeo() {                                                // tyre, rim and four spokes, centred on the axle, turns about x
  if (wheelGeoCache) return wheelGeoCache;
  const P: ColGeo[] = [], R = BIKE_R;
  P.push([new THREE.TorusGeometry(R, 0.028, 4, 14).rotateY(Math.PI / 2), 0x23252b], [new THREE.TorusGeometry(R * 0.8, 0.006, 3, 10).rotateY(Math.PI / 2), 0xb8bcc2]);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; bar(P, [0, Math.sin(a) * R * 0.8, Math.cos(a) * R * 0.8], [0, -Math.sin(a) * R * 0.8, -Math.cos(a) * R * 0.8], 0.006, 0xb8bcc2); }
  return (wheelGeoCache = mergeCol(P));
}
let crankGeoCache: THREE.BufferGeometry | null = null;
function crankGeo() { if (crankGeoCache) return crankGeoCache; const P: ColGeo[] = []; bar(P, [0, 0, CRANK], [0, 0, -CRANK], 0.014, 0x8a8f96); return (crankGeoCache = mergeCol(P)); }
const legGeos: Record<string, THREE.BufferGeometry> = {};
function legGeo(kind: 'thigh' | 'shin', leg: number, shoe: number) {          // a bone along +z from the joint; the shin carries the shoe (local +y is forward when the shin points down)
  const key = `${kind}${leg}-${shoe}`; if (legGeos[key]) return legGeos[key];
  const P: ColGeo[] = [[new THREE.BoxGeometry(0.11, 0.11, kind === 'thigh' ? THIGH : SHIN).translate(0, 0, (kind === 'thigh' ? THIGH : SHIN) / 2), leg]];
  if (kind === 'shin') P.push([new THREE.BoxGeometry(0.12, 0.21, 0.07).translate(0, 0.07, SHIN + 0.01), shoe]);
  return (legGeos[key] = mergeCol(P));
}
const armGeos: Record<string, THREE.BufferGeometry> = {};
function armGeo(kind: 'upper' | 'fore', sleeve: number, skin: number, long: boolean) {      // a bone along +z from the joint; the forearm ends in the hand
  const key = `${kind}${sleeve}-${skin}-${long}`; if (armGeos[key]) return armGeos[key];
  const len = kind === 'upper' ? UPPER : FORE, P: ColGeo[] = [[new THREE.BoxGeometry(0.085, 0.085, len + 0.02).translate(0, 0, len / 2), kind === 'upper' || long ? sleeve : skin]];
  if (kind === 'fore') P.push([new THREE.BoxGeometry(0.075, 0.075, 0.075).translate(0, 0, len), skin]);
  return (armGeos[key] = mergeCol(P));
}
const ARM_Z = new THREE.Vector3(0, 0, 1), armQ = new THREE.Quaternion(), armV = new THREE.Vector3();
function aimBone(m: THREE.Mesh, a: V3, b: V3) { m.position.set(...a); armV.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); m.quaternion.copy(armQ.setFromUnitVectors(ARM_Z, armV)); }
// Both hands on the grips: shoulder -> elbow -> grip, the elbow out and down (S0006 43).
function poseArms(arms: THREE.Mesh[], scale: number) {
  for (let k = 0; k < 2; k++) {
    const side = k ? 1 : -1, s = shoulderOf(side, scale), { elbow, hand } = armPose(s, gripOf(side), [side * 0.5, -1, -0.2]);
    aimBone(arms[2 * k], s, elbow); aimBone(arms[2 * k + 1], elbow, hand);
  }
}
// Two-bone leg from the hip to the pedal, the knee bending forward; each bone mesh is placed by its start and the angle in the y-z plane.
function poseLeg(thigh: THREE.Mesh, shin: THREE.Mesh, x: number, ty: number, tz: number) {
  let dy = ty - HIP[1], dz = tz - HIP[2]; const d0 = Math.hypot(dy, dz) || 1e-3, d = Math.min(THIGH + SHIN - 0.01, d0);
  dy *= d / d0; dz *= d / d0;
  const along = d / 2, h = Math.sqrt(Math.max(0, THIGH * THIGH - along * along)), ux = dz / d, uy = dy / d;      // direction hip -> target as (z, y)
  const ky = HIP[1] + uy * along + ux * h, kz = HIP[2] + ux * along - uy * h;                                     // knee: perpendicular (-dy, dz) in (z, y) = forward
  thigh.position.set(x, HIP[1], HIP[2]); thigh.rotation.x = Math.atan2(-(ky - HIP[1]), kz - HIP[2]);
  shin.position.set(x, ky, kz); shin.rotation.x = Math.atan2(-(HIP[1] + dy - ky), HIP[2] + dz - kz);
}
const BIKE_COLORS = [0x2f6fb0, 0xc6483c, 0x3f8f4a, 0x222428, 0xe0a52a, 0x8a4aa8];
const bikeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
let dogGeo: THREE.BufferGeometry | null = null;
function dog() {
  if (!dogGeo) {
    const c = rnd([0xb07a45, 0x2a2622, 0xe8dcc4, 0x8a8f94]), P: ColGeo[] = [[new THREE.BoxGeometry(0.22, 0.2, 0.5).translate(0, 0.33, 0), c], [new THREE.BoxGeometry(0.17, 0.17, 0.2).translate(0, 0.42, 0.33), c], [new THREE.BoxGeometry(0.08, 0.06, 0.08).translate(0, 0.4, 0.45), 0x222222], [new THREE.BoxGeometry(0.04, 0.12, 0.04).translate(0.07, 0.54, 0.3), c], [new THREE.BoxGeometry(0.04, 0.12, 0.04).translate(-0.07, 0.54, 0.3), c], [new THREE.BoxGeometry(0.05, 0.05, 0.22).rotateX(-0.6).translate(0, 0.42, -0.3), c]];
    for (const x of [-0.07, 0.07]) for (const z of [-0.18, 0.18]) P.push([new THREE.BoxGeometry(0.06, 0.24, 0.06).translate(x, 0.12, z), c]);
    dogGeo = mergeCol(P);
  }
  const m = new THREE.Mesh(dogGeo, bikeMat); m.castShadow = true; m.userData.smallShadow = true; m.scale.setScalar(1.3); drawTogether(m); scene.add(m); return m;
}
interface Blocker { p: number[]; x0: number; x1: number; z0: number; z1: number }
interface Route { p: number[]; cum: number[]; len: number }
function inBasin(blockers: Blocker[], x: number, z: number) {                        // inside a fountain / pool basin or within 1.2 m of its rim
  for (const b of blockers) {
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    const p = b.p; let c = false;
    for (let i = 0, n = p.length / 2, j = n - 1; i < n; j = i++) {
      const xi = p[2 * i], zi = p[2 * i + 1], xj = p[2 * j], zj = p[2 * j + 1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
      const dx = xj - xi, dz = zj - zi, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / l2));
      if (Math.hypot(x - xi - dx * t, z - zi - dz * t) < 1.2) return true;
    }
    if (c) return true;
  }
  return false;
}
function polyRoute(p: number[]): Route {
  const cum = [0]; for (let i = 2; i < p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  return { p, cum, len: cum[cum.length - 1] };
}
function nearestS(r: Route, i: number) {                                // start a cyclist near the square, not out at the far end of the route
  let best = 0, bd = 1e9; for (let k = 0; k < r.p.length / 2; k++) { const d = Math.hypot(r.p[2 * k], r.p[2 * k + 1]); if (d < bd) { bd = d; best = k; } }
  return Math.max(0, Math.min(r.len, r.cum[best] + (((i * 0.37) % 1) - 0.5) * 70));
}
function along(r: Route, s: number): [number, number, number, number] {                                    // point and unit direction on a route at distance s
  let k = 1; while (k < r.cum.length - 1 && r.cum[k] < s) k++;
  const l = r.cum[k] - r.cum[k - 1] || 1, f = Math.max(0, Math.min(1, (s - r.cum[k - 1]) / l)), x0 = r.p[2 * k - 2], z0 = r.p[2 * k - 1], x1 = r.p[2 * k], z1 = r.p[2 * k + 1];
  return [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, (x1 - x0) / l, (z1 - z0) / l];
}

// Life density (S0002 06): the quality preset sets the most that can be out, the finished plots of the district (0-5) set how much of it is.
type LifeKind = 'walkers' | 'sit' | 'stand' | 'bikes' | 'dogs' | 'cars' | 'parked' | 'trams';
const MAX_LIFE: Record<string, Record<LifeKind, number>> = {     // walkers, seated, standing spots, cyclists, dog walkers, cars (moving), parked cars and trams at 5 finished plots
  low: { walkers: 14, sit: 3, stand: 3, bikes: 3, dogs: 1, cars: 24, parked: 24, trams: ROAD_TRAMS },
  medium: { walkers: 26, sit: 6, stand: 5, bikes: 5, dogs: 2, cars: 56, parked: 260, trams: ROAD_TRAMS },
  high: { walkers: 36, sit: 8, stand: 7, bikes: 7, dogs: 3, cars: 90, parked: 560, trams: ROAD_TRAMS },
};
const LIFE_SHARE = [0.3, 0.45, 0.62, 0.78, 0.9, 1];     // share of the maximum at 0..5 finished plots
// S0006 45: the centre plots (js/core/shopfronts.ts CENTRE_PLOTS) have denser crowds on foot; Južná trieda uses LIVELY (unchanged on Low so Low stays within 265 draw calls).
const CROWD: Record<string, number> = { low: 1.5, medium: 2.0, high: 2.35 };
const LIVELY: Record<string, number> = { low: 1, medium: 1.6, high: 1.9 };
const MAX_ZEBRA_CROSSERS = 9;
const crowdTier = (L?: Life | null): number => (L?.crowd ? 1 : L?.lively ? 2 : 0);
export function lifeCount(kind: LifeKind, plots: number, quality: string = settings.quality, crowd: boolean | number = false) {
  const q = (MAX_LIFE[quality] || MAX_LIFE.high)[kind];
  const tier = typeof crowd === 'number' ? crowd : crowd ? 1 : 0;
  const mult = tier === 1 ? (CROWD[quality] ?? 2) : tier === 2 ? (LIVELY[quality] ?? 1) : 1;
  const max = tier && (kind === 'walkers' || kind === 'sit' || kind === 'stand') ? Math.round(q * mult) : q, share = LIFE_SHARE[Math.max(0, Math.min(5, Math.round(plots)))];
  // S0007 06: the car parks and kerb bays are full from the start, and so are the streets (at a third of the cars the city looked dead): parked and
  // moving cars do not grow with the district. The moving count is the most the road network carries without queues over two minutes (core soak).
  // S0007 08: nor do the trams: a line runs at its headway (the timetable of js/core/road-transit.ts) from the first minute, on every preset
  if (kind === 'parked' || kind === 'cars' || kind === 'trams') return max;
  return Math.max(kind === 'dogs' ? (plots >= 2 ? 1 : 0) : 1, Math.round(max * share));
}

function place2(P: { folk: { p: THREE.Group }[] }, spot: { x: number; z: number; rot: number; tilt?: number }) {            // a person standing still at a spot (vendor, customer, musician, listener)
  const p = makePerson(false); p.userData.u.uAmp.value = 0; p.userData.u.uPhase.value = 0;
  p.position.set(spot.x, 0.05, spot.z); p.rotation.set(spot.tilt || 0, spot.rot, 0); P.folk.push({ p }); return p;
}
const _right = new THREE.Vector3(), _p = new THREE.Vector3(), _q = [0, 0, 0, 1];
const _steerBuf: SteerNeighbor[] = [];
const NEIGHBOR_R2 = 3.5 * 3.5;
const turnToward = (p: THREE.Group, w: Walker, dx: number, dz: number, fx: number, fz: number, dt: number): void => {
  const yaw = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(dx, dz) : Math.atan2(fx, fz);
  if (!w.yawInit) { p.rotation.y = yaw; w.yawInit = true; return; }
  const dy = Math.atan2(Math.sin(yaw - p.rotation.y), Math.cos(yaw - p.rotation.y));
  p.rotation.y += dy * Math.min(1, dt * 8);
};
const scanCars = (x: number, z: number, r: number, visit: (c: { fx: number; fz: number; mx: number; mz: number; hx: number; hz: number; v: number }) => void): void => { roadTraffic()?.scan(x, z, r, visit); };      // the cars as the walkers at a zebra see them (S0007 03: the road-plan cars too)
const U_TURN = 0.8;      // s: a cyclist at the end of a bike lane turns round on the spot (S0006 21)
type Spot = { x: number; z: number; rot: number; y?: number; mate?: boolean; sq?: boolean };
interface Flyer { p: THREE.Group; target: THREE.Object3D; s: number; right: THREE.Vector3; start: THREE.Vector3; delay: number; t: number; dur: number; oy: number; done: number }
interface Walker {
  p: THREE.Group; dog: THREE.Mesh | null; kind: 'street' | 'plaza' | 'cross'; a: number; r: number; sp: number; ph: number; rt: number; road: number; pos: number; off: number; v: number;
  s?: number; d?: number;                  // place and direction along the route, set when the walker first uses one
  lat?: number; vx?: number; vz?: number; yawInit?: boolean;   // smooth lateral steering state, last world velocity, and yaw initialization flag
  cw?: CrossWalker; who?: number;          // S0006 36: a walker of the zebras (js/core/crossings.ts, S0013 02: one person per crossing, a new one each time it comes on) and the person it shows
}
interface Cyclist { g: THREE.Group; rider: THREE.Group; r: Route & { d: number; loop?: boolean }; s: number; dir: 1 | -1; turn: number; v: number; ph: number; wf: THREE.Mesh; wr: THREE.Mesh; crank: THREE.Mesh; legs: THREE.Mesh[]; arms: THREE.Mesh[] }
interface Musician { x: number; z: number; t: number }
type WalkRoute = Route & { off: number };
type WalkList = { p: number[]; off: number }[] & { life?: Life | null; crossings?: Crossing[] };
type ParkedKit = ParkedCars;
export const People = {
  flyers: [] as Flyer[], walkers: [] as Walker[], parked: null as ParkedKit | null, side: 1, routes: [] as WalkRoute[], life: null as Life | null, folk: [] as { p: THREE.Group; idle?: { rate: number; ph: number; sip: boolean } }[],
  site: null as SiteOutline | null, siteStats: { frames: 0, frames_with: 0, worst: 0, now: 0 },     // S0006 02: the outline of the construction site (builders only inside) and the count of everybody else seen inside it
  visitors: [] as { p: THREE.Group; i: number }[], visitMarket: null as MarketPlan | null,     // S0013 10: people browsing the Christmas market (js/core/christmas.ts visitorAt)
  zebras: [] as ZebraState[], pool: null as WalkerPool | null, crossSeed: 20260524, cyclists: [] as Cyclist[], blockers: [] as Blocker[], signals: null as { lights: Light[]; time(): number } | null, waiting: 0, progress: 2, musicians: [] as Musician[], notes: 0,
  // OpenStreetMap levels: street walkers follow the real streets and footpaths (items { p: flat [x, z, ...], off: metres from the centre line }) instead of the procedural grid.
  heights: null as WalkHeight | null,       // S0006 33: kerb tops and model decks the feet of walkers and dogs stand on (js/walk-height.ts)
  setSite(o: SiteOutline | null) { this.site = o; this.siteStats = { frames: 0, frames_with: 0, worst: 0, now: 0 }; },
  /** Everybody on foot or on a bike (not the builders of js/site-life.ts, not the residents who arrive by umbrella and step into the new floor) inside the site outline right now. */
  siteScan(): number {
    const o = this.site; if (!o) return 0;
    let n = 0; const inn = (q: THREE.Vector3) => { if (inSite(o, q.x, q.z)) n++; };
    for (const w of this.walkers) { if (w.p.visible) inn(w.p.position); if (w.dog?.visible) inn(w.dog.position); }   // a hidden walker (a zebra crosser not spawned yet) waits at the origin
    for (const f of this.folk) inn(f.p.position);
    if (!xmasOn()) for (const c of this.cyclists) inn(c.g.position);
    return n;
  },
  setRoutes(list: WalkList) {
    this.life = list.life || null;          // seats, standing spots, bike routes and basins from the near ring (street-life.js)
    this.blockers = (this.life?.basins || []).map((p): Blocker => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return { p, x0: x0 - 1.3, x1: x1 + 1.3, z0: z0 - 1.3, z1: z1 + 1.3 }; });
    if (this.site) { const o = this.site, m = 0.3; this.blockers.push({ p: [o.x0 - m, o.z0 - m, o.x1 + m, o.z0 - m, o.x1 + m, o.z1 + m, o.x0 - m, o.z1 + m], x0: o.x0 - 1.6, x1: o.x1 + 1.6, z0: o.z0 - 1.6, z1: o.z1 + 1.6 }); }   // nobody walks into the site: the rim rule of the basins, 1.2 m round the hoarding
    // S0006 36: the zebras walkers cross on (outside the site), and the cars yield to them
    const site = this.site, free = (c: Crossing): boolean => !site || ![0, 0.25, 0.5, 0.75, 1].some((k) => { const q = crossPoint(c, k * (c.lead0 + 2 * c.half + c.lead1), 0, [0, 0]); return inSite(site, q[0], q[1]); });
    this.zebras = zebraStates((list.crossings ?? []).filter(free).map((c) => (site ? clipWays(c, (x, z) => !inSite(site, x, z)) : c)));       // (bound to the signals of the plot when the walkers first step: S0013 01; S0013 02: nobody comes or goes through the site)
    if (this.walkers.some((w) => w.cw)) this.newPool();
    roadTraffic()?.setYield(this.zebras.length ? (x, z, hx, hz, reach, probe, strict) => zebraYield(this.zebras, x, z, hx, hz, reach, probe, strict) : null);
    this.buildLife();
    this.routes = list.map(({ p, off }): WalkRoute => {
      const cum = [0]; for (let i = 2; i < p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
      return { p, off, cum, len: cum[cum.length - 1] };
    }).filter((r) => r.len > 25);
  },
  // Finished plots of the district (0-5): more people, cars, open shops, cafe terraces and a musician. Rebuilds the street life when it changed.
  setDistrictLife(plots: number) {
    const n = Math.max(0, Math.min(5, Math.round(plots)));
    if (n === this.progress) return;
    this.progress = n; this.applyTraffic();
    if (this.walkers.length) this.setWalkers(9); else this.buildLife();
  },
  applyTraffic() {
    traffic.setCount(lifeCount('cars', this.progress)); Trams.setCount(lifeCount('trams', this.progress));
    // parked cars of the near ring: the nearest first, as many as the preset and the finished plots allow
    this.parked?.setCount(lifeCount('parked', this.progress));
  },
  setParked(p: ParkedKit | null | undefined) { this.parked = p || null; this.applyTraffic(); },
  // The city whose clothes people wear (a level id from levels.js); people already walking get new outfits.
  setCity(id: string) { if (id === city) return; city = id; for (const w of this.walkers) redress(w.p); for (const f of this.folk) redress(f.p); for (const c of this.cyclists) { redress(c.rider); const gd = c.rider.userData.body.geometry.userData; c.arms.forEach((a, k) => { a.geometry = armGeo(k % 2 ? 'fore' : 'upper', gd.sleeveCol, gd.skinCol, gd.longSleeves); }); } },
  // People who sit on benches, stand and chat, and cyclists on the bike lanes; counts follow the quality preset.
  buildLife() {
    this.clearLife();
    const L = this.life; if (!L) return;
    const n = this.progress, pick = (a: Spot[], n: number) => a.filter((q) => Math.hypot(q.x, q.z) < 130).sort((u, v) => Math.hypot(u.x, u.z) - Math.hypot(v.x, v.z)).filter((_, i) => i % 2 === 0 || n > 6).slice(0, n);
    const place = (spot: Spot, sit: boolean) => {
      const p = makePerson(false, sit ? { sit: true } : null); p.userData.u.uAmp.value = 0; p.userData.u.uPhase.value = 0;
      p.position.set(spot.x, (spot.y ?? 0.05) + (sit ? SIT_DROP : 0), spot.z); p.rotation.y = spot.rot; this.folk.push({ p }); return p;
    };
    L.events?.setProgress(n);
    const tier = crowdTier(L);
    const nSit = lifeCount('sit', n, undefined, tier), sqSit = pick(L.sit.filter((q) => q.sq), nSit), otherSit = pick(L.sit.filter((q) => !q.sq), nSit), seated: Spot[] = [];
    for (let i = 0; seated.length < nSit && (i < sqSit.length || i < otherSit.length); i++) { if (i < sqSit.length) seated.push(sqSit[i]); if (seated.length < nSit && i < otherSit.length) seated.push(otherSit[i]); }      // S0008 05: the benches of the square get every other seat, though they are far from the tower
    for (const s of seated) place(s, true);
    for (const s of pick(L.stand, lifeCount('stand', n, undefined, tier))) {
      const a = place({ ...s, y: 0.05 }, false); if (s.mate) this.folk[this.folk.length - 1].idle = { rate: 1.1 + Math.random() * 0.5, ph: Math.random() * 6, sip: false };
      if (s.mate) { const q = place({ x: s.x + Math.sin(s.rot) * 0.9, z: s.z + Math.cos(s.rot) * 0.9, rot: s.rot + Math.PI, y: 0.05 }, false); q.rotation.y += (Math.random() - 0.5) * 0.5; this.folk[this.folk.length - 1].idle = { rate: 1.3 + Math.random() * 0.5, ph: Math.random() * 6, sip: false }; }
      void a;
    }
    const routes = L.bikeRoutes.map((r) => ({ ...polyRoute(r.p), d: r.d, loop: r.loop })).filter((r) => r.len > 20 && r.d < 150).sort((a, b) => a.d - b.d);
    const nb = xmasOn() ? 0 : lifeCount('bikes', n);
    for (let i = 0; routes.length && i < nb; i++) {
      const r = routes[i % routes.length], g = new THREE.Group(), bike = new THREE.Mesh(bikeGeo(rnd(BIKE_COLORS)), bikeMat); bike.castShadow = true; bike.userData.smallShadow = true; g.add(bike);
      const wf = new THREE.Mesh(wheelGeo(), bikeMat), wr = new THREE.Mesh(wheelGeo(), bikeMat), crank = new THREE.Mesh(crankGeo(), bikeMat);
      wf.position.set(0, BIKE_R, 0.46); wr.position.set(0, BIKE_R, -0.46); crank.position.set(...BB); g.add(wf, wr, crank);
      const rider = makePerson(false, { noRobe: true, ride: true }), pivot = new THREE.Group(); rider.scale.setScalar(1); rider.position.set(0, -0.58, 0); rider.userData.body.castShadow = true;
      rider.userData.u.uAmp.value = 0; pivot.position.set(...HIP); pivot.rotation.x = LEAN; pivot.add(rider); g.add(pivot);
      const gd = rider.userData.body.geometry.userData, legs: THREE.Mesh[] = [];
      for (let k = 0; k < 4; k++) legs.push(new THREE.Mesh(legGeo(k % 2 ? 'shin' : 'thigh', gd.legCol, gd.shoeCol), bikeMat));
      g.add(...legs);
      const arms: THREE.Mesh[] = [];
      for (let k = 0; k < 4; k++) arms.push(new THREE.Mesh(armGeo(k % 2 ? 'fore' : 'upper', gd.sleeveCol, gd.skinCol, gd.longSleeves), bikeMat));
      poseArms(arms, 1); g.add(...arms); for (const m of [bike, wf, wr, crank, ...legs, ...arms]) drawTogether(m);
      g.scale.setScalar(1.2); scene.add(g);
      this.cyclists.push({ g, rider, r, s: nearestS(r, i), dir: 1, turn: 0, v: 3 + (i % 3) * 0.6, ph: Math.random() * 6, wf, wr, crank, legs, arms });
    }
    this.buildEvents();
  },
  // Guests seated at the open cafe terraces, a musician with an audience
  buildEvents() {
    const E = this.life?.events; if (!E) return;
    E.terraces.slice(0, E.shown.terraces).forEach((t, i) => {
      const c = Math.cos(t.rot), sn = Math.sin(t.rot);                  // local x = (c, -sn), local z (toward the street) = (sn, c)
      const seats: [number, number][] = [[-0.8, 0.62], [0.8, -0.62], [-0.8, -0.62], [0.8, 0.62]];
      for (const [lx, lz] of seats.slice(0, 2 + (i % 3))) {              // two to four guests, facing their table
        const p = makePerson(false, { sit: true }); p.userData.u.uAmp.value = 0; p.userData.u.uPhase.value = 0;
        p.position.set(t.x + c * lx + sn * lz, 0.05 + SIT_DROP, t.z - sn * lx + c * lz); p.rotation.y = t.rot + (lz > 0 ? Math.PI : 0); this.folk.push({ p, idle: { rate: 0.55 + Math.random() * 0.35, ph: Math.random() * 6.28, sip: true } });         // a guest lifts the cup now and then
      }
    });
    this.musicians = E.musicians.slice(0, E.shown.musicians).map((m, i) => {
      const fx = Math.sin(m.rot), fz = Math.cos(m.rot), p = place2(this, { x: m.x - fx * 0.9, z: m.z - fz * 0.9, rot: m.rot, tilt: 0.06 });
      for (let k = 0; k < 3; k++) { const a = (k - 1) * 0.7, d = 3.2 + (k % 2) * 0.6; place2(this, { x: m.x - fx * 0.9 + Math.sin(m.rot + a) * d, z: m.z - fz * 0.9 + Math.cos(m.rot + a) * d, rot: m.rot + a + Math.PI + (Math.random() - 0.5) * 0.3 }); }
      return { x: m.x - fx * 0.9, z: m.z - fz * 0.9, t: i * 1.7 };
    });
  },
  clearLife() {
    for (const v of this.visitors) removePerson(v.p); this.visitors = []; this.visitMarket = null;
    for (const f of this.folk) removePerson(f.p); this.folk = []; this.musicians = [];
    for (const c of this.cyclists) { scene.remove(c.g); c.rider.userData.body.geometry.dispose(); c.rider.userData.body.material.dispose(); } this.cyclists = [];
  },
  // Residents glide in with umbrellas from the upper left or right, away from the drop zone, and step in through the side of the new floor.
  arrive(floorMesh: THREE.Object3D, count: number, camera: THREE.Camera | null) {
    if (!camera) return;   // no view yet (menu before the first frame): nobody to land
    _right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    for (let i = 0; i < count && this.flyers.length < 30; i++) {
      this.side *= -1;
      const s = this.side, p = makePerson(true), fp = floorMesh.position;
      const start = new THREE.Vector3().copy(fp).addScaledVector(_right, s * (15 + Math.random() * 5)).add(new THREE.Vector3(0, 7 + Math.random() * 5, (Math.random() - 0.5) * 4));
      p.position.copy(start);
      this.flyers.push({ p, target: floorMesh, s, right: _right.clone(), start, delay: i * 0.35, t: 0, dur: 2.6 + Math.random() * 0.6, oy: (Math.random() - 0.5) * 0.3, done: 0 });
    }
  },
  setWalkers(radius: number) {
    for (const w of this.walkers) { removePerson(w.p); if (w.dog) scene.remove(w.dog); }
    this.walkers = []; let dogs = 0;
    this.buildLife(); this.applyTraffic();
    const n = lifeCount('walkers', this.progress, undefined, crowdTier(this.life));
    const crossers = this.zebras.length ? Math.min(this.zebras.length * 3, MAX_ZEBRA_CROSSERS, Math.round(n * 0.4)) : 0;      // S0013 02: cap zebra crossers so extra promenade crowds stay on footpaths and plazas without traffic soak risk
    let ck = 0; this.pool = crossers ? newWalkerPool(this.zebras, crossers, this.crossSeed) : null;
    for (let i = 0; i < n; i++) {
      const p = makePerson(false);
      if (crossers && ck < crossers && i % 5 % 2 === 1) {
        p.visible = false; (p.userData.body.material as THREE.MeshStandardMaterial).alphaHash = true;       // (S0013 06: fades in and out, dithered: no sorting)
        this.walkers.push({ p, dog: null, kind: 'cross', a: 0, r: 0, sp: 0, ph: Math.random() * 6, rt: i, road: 0, pos: 0, off: 0, v: 1, cw: (this.pool as WalkerPool).walkers[ck], who: 0 }); ck++; continue;
      }
      const kind = i % 3 === 0 || (this.site && this.routes.length) ? 'street' : 'plaza';       // with a site the walkers of the square stay on the streets and footways: the square is the builders' ground
      const dogW = kind === 'street' && this.routes.length && dogs < lifeCount('dogs', this.progress) ? (dogs++, dog()) : null;
      this.walkers.push({ p, dog: dogW, kind, a: Math.random() * Math.PI * 2, r: radius + Math.random() * 4, sp: (0.15 + Math.random() * 0.2) * (i % 2 ? 1 : -1), ph: Math.random() * 6,
        rt: i, road: i % 4, pos: (Math.random() - 0.5) * 200, off: (i % 2 ? 1 : -1) * 6, v: (1.2 + Math.random()) * (i % 2 ? 1 : -1) });
    }
  },
  /** S0006 36: every walker of a zebra back to the seeded start (the soaks); `seed` also decides the next time they are built. */
  reseedCross(seed: number) {
    this.crossSeed = seed; this.newPool();
    for (const z of this.zebras) { z.on = 0; z.want = 0; }
  },
  /** S0006 36: the walkers of the zebras: wait at the kerb for the walk lamp (or for the cars to stand), cross, rest, come back; and what the cars see of them
   *  (on and want of every zebra). S0007 06: on a plot with road traffic this runs on every fixed step of the road simulation, after the lights. */
  // S0013 01: the walkers used to carry the arm of their zebra, bound in update() only when the signals changed: walkers made after that (every setWalkers of a game start,
  // after the intro flight) had none and crossed signalled zebras by the rule of an unsignalled one, at red. Now the zebra holds its arms (js/core/crossings.ts stepZebraWalkers),
  // the same arms whose walk lamps stand there.
  stepCrossers(dt: number) {
    if (this.pool) stepWalkerPool(this.pool, this.signals?.lights, this.signals?.time() ?? 0, dt, scanCars, this.onKerbLeft ?? undefined);
    else bindZebras(this.zebras, this.signals?.lights);
  },
  /** A new pool of zebra walkers (the same number) for the zebras of now, seeded by crossSeed: the people at the kerbs start again. */
  newPool() {
    const ws = this.walkers.filter((w) => w.cw); this.pool = ws.length && this.zebras.length ? newWalkerPool(this.zebras, ws.length, this.crossSeed) : null;
    ws.forEach((w, k) => { if (this.pool) w.cw = this.pool.walkers[k]; else delete w.cw; w.who = 0; });
  },
  isBlocked(x: number, z: number): boolean {
    return (this.blockers.length > 0 && inBasin(this.blockers, x, z)) || (this.site !== null && inSite(this.site, x, z));
  },
  collectNeighbors(self: Walker, x: number, z: number, out: SteerNeighbor[]) {
    out.length = 0;
    for (const o of this.walkers) {
      if (o === self || !o.p.visible || o.cw) continue;
      const ox = o.p.position.x, oz = o.p.position.z;
      if ((ox - x) * (ox - x) + (oz - z) * (oz - z) > NEIGHBOR_R2) continue;
      out.push({ x: ox, z: oz, vx: o.vx ?? 0, vz: o.vz ?? 0 });
    }
    for (const f of this.folk) {
      if (!f.p.visible) continue;
      const fx = f.p.position.x, fz = f.p.position.z;
      if ((fx - x) * (fx - x) + (fz - z) * (fz - z) > NEIGHBOR_R2) continue;
      out.push({ x: fx, z: fz, isStatic: true });
    }
  },
  /** A hook of the soaks (js/debug.ts): called in the step a zebra walker leaves the kerb. */
  onKerbLeft: null as ((w: CrossWalker) => void) | null,
  update(dt: number, wind: Wind, raining: boolean) {
    this.waiting = 0;
    bindZebras(this.zebras, this.signals?.lights);       // (the cars read `sig` of the zebras from the first frame)
    if (this.site && dt > 0) { const n = this.siteScan(), st = this.siteStats; st.frames++; st.now = n; if (n) st.frames_with++; if (n > st.worst) st.worst = n; }
    if (snowNow !== cold) { cold = snowNow; for (const w of this.walkers) redress(w.p); }
    this.flyers = this.flyers.filter((f) => {
      if (!f.target.parent) { removePerson(f.p); return false; }
      if (f.delay > 0) { f.delay -= dt; f.p.visible = false; return true; }
      f.p.visible = true;
      f.p.userData.u.uPhase.value = f.t * 6; const fp = f.target.position;
      const end = _p.copy(fp).addScaledVector(f.right, f.s * (CFG.W * 0.5 + 0.35)); end.y = fp.y - CFG.H * 0.45 + f.oy;
      if (f.done > 0) {
        f.done += dt; const k = Math.min(1, f.done / 0.4);
        f.p.position.copy(end).addScaledVector(f.right, -f.s * k * 0.8);
        f.p.scale.setScalar(1.25 * (1 - k)); f.p.userData.umbrella.scale.setScalar(1 - k);
        if (k >= 1) { removePerson(f.p); return false; }
        return true;
      }
      f.t += dt; const k = Math.min(1, f.t / f.dur);
      // drop height first, out at the side, then drift in sideways at floor level: never through the drop zone above the tower
      const kv = Math.min(1, k * 1.6), ev = 1 - (1 - kv) * (1 - kv) * (1 - kv), eh = k * k;
      f.p.position.set(f.start.x + (end.x - f.start.x) * eh, f.start.y + (end.y - f.start.y) * ev, f.start.z + (end.z - f.start.z) * eh);
      f.p.position.x += wind.x * 0.03 * (1 - k); f.p.position.z += wind.z * 0.03 * (1 - k);
      f.p.rotation.set(Math.cos(f.t * 2.3) * 0.08, 0, Math.sin(f.t * 3) * 0.12 + f.s * 0.25 * (1 - k));
      if (k >= 1) f.done = 0.0001;
      return true;
    });
    this.updateLife(dt, raining);
    if (!roadTraffic() && dt > 0) this.stepCrossers(dt);       // (on a plot with road traffic they step with it: traffic.onRoadTick)
    const blocked = (x: number, z: number): boolean => this.isBlocked(x, z);
    for (const w of this.walkers) {
      w.ph += dt * 8;
      let animK = 1;
      if (w.cw) {
        const cw = w.cw; w.p.visible = cw.state !== 'gone'; if (!w.p.visible) continue;
        const q = walkerAt(cw, _q), yaw = Math.atan2(q[2], q[3]);
        if (w.who !== cw.id) { if (w.who) redress(w.p); w.who = cw.id; w.p.rotation.y = yaw; }       // a new person comes on: new clothes, facing its way
        w.p.position.set(q[0], footY(this.heights, q[0], q[1], 0.06) + (cw.state === 'walk' && !cw.held ? Math.abs(Math.sin(w.ph)) * 0.06 : 0), q[1]);
        // S0013 06: a person comes on and goes off on the pavement a few metres from the kerb: it fades in over its first FADE_S s of walking and out over its last
        const fade = Math.max(0, Math.min(1, cw.s / (cw.speed * FADE_S), (cw.cum[cw.cum.length - 1] - cw.s) / (cw.speed * FADE_S)));
        (w.p.userData.body.material as THREE.MeshStandardMaterial).opacity = fade; w.p.userData.body.castShadow = fade > 0.5; w.p.userData.umbrella.scale.setScalar(fade);
        if (cw.state === 'walk') { const dy = Math.atan2(Math.sin(yaw - w.p.rotation.y), Math.cos(yaw - w.p.rotation.y)); w.p.rotation.y += dy * Math.min(1, dt * 10); }       // turns at a corner of its way in a few frames
        if (cw.state === 'wait') this.waiting++;
      } else if (w.kind === 'plaza') {
        // Right-hand radial lanes + smooth radial sidestepping/overtaking (never freezes dead-on).
        const baseLane = PLAZA_LANE_OFFSET, maxTotal = 1.15;
        w.lat ??= 0;
        let sign = Math.sign(w.sp || 1);
        const plazaPos = (ang: number, sg: number, lat: number): [number, number] => {
          const rr = Math.max(1, w.r - sg * (baseLane + lat));
          return [Math.cos(ang) * rr, Math.sin(ang) * rr];
        };
        let [prevX, prevZ] = plazaPos(w.a, sign, w.lat);
        if (blocked(prevX, prevZ)) {
          for (let k = 0; k < 80 && blocked(prevX, prevZ); k++) { w.a += sign * 0.03; [prevX, prevZ] = plazaPos(w.a, sign, w.lat); }
        }
        const bx0 = Math.cos(w.a) * w.r, bz0 = Math.sin(w.a) * w.r;
        const hx0 = -Math.sin(w.a) * sign, hz0 = Math.cos(w.a) * sign;
        const nomSpeed = Math.abs(w.sp) * w.r * 0.5;
        this.collectNeighbors(w, prevX, prevZ, _steerBuf);
        const sr = steerWalker({ x: prevX, z: prevZ, hx: hx0, hz: hz0, baseLane, lat: w.lat, maxLat: 0.85, maxTotal, speed: nomSpeed, dt, neighbors: _steerBuf, blocked, baseX: bx0, baseZ: bz0 });
        let na = w.a + w.sp * sr.speedK * dt * 0.5;
        let nextLat = sr.lat;
        let [px, pz] = plazaPos(na, sign, nextLat);
        if (blocked(px, pz) && !blocked(prevX, prevZ)) {
          const [cx1, cz1] = plazaPos(na, sign, w.lat);
          if (!blocked(cx1, cz1)) { nextLat = w.lat; px = cx1; pz = cz1; }
          else { w.sp = -w.sp; sign = -sign; na = w.a; nextLat = flipLaneLat(baseLane, w.lat, 0.85, maxTotal); [px, pz] = plazaPos(na, sign, nextLat); }
        }
        w.a = na; w.lat = nextLat;
        const stepDx = px - prevX, stepDz = pz - prevZ;
        if (dt > 1e-6) { w.vx = stepDx / dt; w.vz = stepDz / dt; } else { w.vx = hx0 * nomSpeed; w.vz = hz0 * nomSpeed; }
        w.p.position.set(px, Math.abs(Math.sin(w.ph)) * 0.06, pz);
        turnToward(w.p, w, stepDx, stepDz, -Math.sin(w.a) * sign, Math.cos(w.a) * sign, dt);
        animK = Math.max(0.55, sr.speedK);
      } else if (this.routes.length) {
        const r = this.routes[w.rt % this.routes.length];
        w.s ??= (w.rt * 0.37 % 1) * r.len; w.d ??= w.v > 0 ? 1 : -1; w.lat ??= 0;
        const baseLane = LANE_OFFSET + laneJitter(w.rt);
        const maxTotal = Math.min(WALK_REACH, Math.max(0.75, r.off + 0.38));
        const atLine = (sv: number, dv: number): [number, number, number, number] => { const [x, z, ux, uz] = along(r, sv); return [x, z, ux * dv, uz * dv]; };
        const atPos = (sv: number, dv: number, off: number): [number, number, number, number] => { const [x, z, ux, uz] = along(r, sv); const hx = ux * dv, hz = uz * dv; return [x - hz * off, z + hx * off, hx, hz]; };
        if (this.blockers.length || this.site) { for (let k = 0; k < 60; k++) { const q = atPos(w.s, w.d, baseLane + w.lat); if (!blocked(q[0], q[1])) break; w.s = Math.max(0, Math.min(r.len, w.s + w.d * 0.8)); } }   // started inside a basin: step out
        const s0 = w.s, d0 = w.d, lat0 = w.lat;
        const [bx0, bz0, hx0, hz0] = atLine(s0, d0);
        const prevX = bx0 - hz0 * (baseLane + lat0), prevZ = bz0 + hx0 * (baseLane + lat0);
        const nomSpeed = Math.abs(w.v) * 0.6;
        // Right-hand lane discipline + smooth lateral sidestepping/overtaking (never sets speedK = 0 for other walkers).
        this.collectNeighbors(w, prevX, prevZ, _steerBuf);
        const sr = steerWalker({ x: prevX, z: prevZ, hx: hx0, hz: hz0, baseLane, lat: lat0, maxLat: 0.85, maxTotal, speed: nomSpeed, dt, neighbors: _steerBuf, blocked, baseX: bx0, baseZ: bz0 });
        let ns = s0 + d0 * nomSpeed * sr.speedK * dt;
        let nd = d0, nlat = sr.lat;
        if (ns > r.len) { ns = r.len; nd = -1; nlat = flipLaneLat(baseLane, nlat, 0.85, maxTotal); }
        else if (ns < 0) { ns = 0; nd = 1; nlat = flipLaneLat(baseLane, nlat, 0.85, maxTotal); }
        let [px, pz, tx, tz] = atPos(ns, nd, baseLane + nlat);
        if (blocked(px, pz) && !blocked(prevX, prevZ)) {
          const [cx1, cz1, tx1, tz1] = atPos(ns, nd, baseLane + lat0);
          if (!blocked(cx1, cz1)) { nlat = lat0; px = cx1; pz = cz1; tx = tx1; tz = tz1; }
          else { ns = s0; nd = -d0; nlat = flipLaneLat(baseLane, lat0, 0.85, maxTotal); [px, pz, tx, tz] = atPos(ns, nd, baseLane + nlat); }
        }
        // S0006 01: at the zebra of a signalled arm a walker waits until the cars of that arm have red (and enough of it is left)
        let held = false;
        if (this.signals && ns !== s0 && walkerHold(this.signals.lights, this.signals.time(), prevX, prevZ, px, pz)) { ns = s0; nd = d0; nlat = lat0; px = prevX; pz = prevZ; tx = hx0; tz = hz0; held = true; this.waiting++; }
        w.s = ns; w.d = nd; w.lat = nlat;
        const stepDx = px - prevX, stepDz = pz - prevZ;
        if (held) { w.vx = 0; w.vz = 0; } else if (dt > 1e-6) { w.vx = stepDx / dt; w.vz = stepDz / dt; } else { w.vx = tx * nomSpeed; w.vz = tz * nomSpeed; }
        w.p.position.set(px, footY(this.heights, px, pz, 0.06) + (!held && sr.speedK > 0.15 ? Math.abs(Math.sin(w.ph)) * 0.06 : 0), pz);
        turnToward(w.p, w, held ? 0 : stepDx, held ? 0 : stepDz, tx, tz, dt);
        animK = held ? 0.2 : Math.max(0.55, sr.speedK);
        if (w.dog) {      // the dog follows its walker (S0006 21: it catches up with the new heading when the walker turns round at the end of a route, it does not jump)
          const dq = along(r, Math.max(0, Math.min(r.len, w.s - w.d * 1.1))), gx = dq[0], gz = dq[1];       // S0006 36: on the line of the route, 1.1 m behind (a walker turning round at the end must not leave its dog on the carriageway)
          if (!w.dog.userData.seen) { w.dog.position.set(gx, footY(this.heights, gx, gz), gz); w.dog.userData.seen = true; } else { const k = Math.min(1, dt * 7); w.dog.position.x += (gx - w.dog.position.x) * k; w.dog.position.z += (gz - w.dog.position.z) * k; }
          w.dog.position.y = footY(this.heights, w.dog.position.x, w.dog.position.z) + (!held && sr.speedK > 0.15 ? Math.abs(Math.sin(w.ph * 1.3)) * 0.04 : 0); w.dog.rotation.y = Math.atan2(tx, tz); w.dog.visible = true;
        }
      } else {
        w.pos += w.v * dt; if (w.pos > 120) w.pos -= 240; if (w.pos < -120) w.pos += 240;
        const s = w.road < 2 ? (w.road ? 1 : -1) : (w.road === 2 ? 1 : -1), base = 44 * s + w.off;
        if (w.road < 2) { w.p.position.set(w.pos, 0.05, base); w.p.rotation.y = w.v > 0 ? Math.PI / 2 : -Math.PI / 2; }
        else { w.p.position.set(base, 0.05, w.pos); w.p.rotation.y = w.v > 0 ? 0 : Math.PI; }
        w.p.position.y += Math.abs(Math.sin(w.ph)) * 0.06;
      }
      const u = w.p.userData.u; u.uPhase.value = w.ph; u.uAmp.value = w.p.userData.baseAmp * (w.cw && (w.cw.state !== 'walk' || w.cw.held) ? 0.12 : 0.6 * animK); u.uRaise.value = raining ? 1 : 0;
      w.p.userData.umbrella.visible = raining;
      if (!w.cw) { const show = crowdKeep >= 1 || ((w.rt * 7 + 3) % 10) / 10 < crowdKeep; w.p.visible = show; if (w.dog && !show) w.dog.visible = false; }   // S0006 13: fewer walkers in bad weather
    }
  },
  updateLife(dt: number, raining: boolean) {
    // S0013 10: visitors of the Christmas market walk from stall to stall and stand at each a little while (built when a market comes on screen)
    const mk = Christmas.market();
    if (mk !== this.visitMarket) {
      for (const v of this.visitors) removePerson(v.p); this.visitors = []; this.visitMarket = mk;
      const n = mk ? (CHRISTMAS.market.visitors.count[settings.quality] ?? 4) : 0;
      for (let i = 0; i < n && mk && visitorAt(mk, i, 0); i++) this.visitors.push({ p: makePerson(false), i });
    }
    if (mk && this.visitors.length) {
      const t = performance.now() / 1000;
      for (const v of this.visitors) {
        const q = visitorAt(mk, v.i, t); if (!q) continue;
        v.p.position.set(q.x, footY(this.heights, q.x, q.z, 0.06), q.z); v.p.rotation.y = q.rot;
        const u = v.p.userData.u; if (q.moving) u.uPhase.value += dt * 8;
        u.uAmp.value = v.p.userData.baseAmp * (q.moving ? 0.6 : 0.1); u.uRaise.value = raining ? 1 : 0; v.p.userData.umbrella.visible = raining;
      }
    }
    this.parked?.refresh(camera.position);       // parked cars: LOD by the distance (a no-op until the camera moved)
    for (const m of this.musicians) {                  // a few notes drift up from the musician now and then
      m.t -= dt; if (m.t <= 0) { m.t = 1.1 + Math.random() * 0.8; FX.emit(starTex, { x: m.x, y: 1.9, z: m.z }, { n: 1, colors: [0xffd34d, 0xffffff, 0x9ad4ff], size: 0.32, grow: 0.3, life: 1.6, speed: 0.3, up: 0.9, spread: 0.3, add: true }); }
    }
    for (const f of this.folk) {
      f.p.userData.umbrella.visible = raining && !f.p.userData.extra?.sit;
      if (f.idle) {        // seated guests lift a cup, standing pairs gesture a little (S0006 45)
        const u = f.p.userData.u; f.idle.ph += dt * f.idle.rate; u.uPhase.value = f.idle.ph;
        if (f.idle.sip) { u.uRaise.value = 2; u.uAmp.value = 0; } else { u.uRaise.value = 0; u.uAmp.value = 0.14; }
      }
    }
    if (xmasOn() && this.cyclists.length) {
      for (const c of this.cyclists) { scene.remove(c.g); c.rider.userData.body.geometry.dispose(); c.rider.userData.body.material.dispose(); }
      this.cyclists = [];
    }
    for (const c of this.cyclists) {
      // S0006 21: a closed route is ridden round; at the end of an open one the cyclist stops, turns on the spot (U_TURN s) and rides back: nobody shrinks away and appears at the start
      const L = c.r.len;
      if (c.turn > 0) c.turn = Math.max(0, c.turn - dt);
      else {
        const ds = c.v * dt * c.dir; c.s += ds; c.ph += Math.abs(ds) / BIKE_R * 0.5;     // crank turns at half the wheel's rate
        if (c.r.loop) c.s = ((c.s % L) + L) % L;
        else if (c.s > L || c.s < 0) { c.s = c.s < 0 ? 0 : L; c.dir = c.dir > 0 ? -1 : 1; c.turn = U_TURN; }
      }
      const [x, z, ux, uz] = along(c.r, c.s), tx = ux * c.dir, tz = uz * c.dir;
      let yaw = Math.atan2(tx, tz); if (c.turn > 0) yaw = Math.atan2(-tx, -tz) + Math.PI * (1 - c.turn / U_TURN);
      c.g.position.set(x, 0.06, z); c.g.rotation.y = yaw; c.g.scale.setScalar(1.2);
      c.wf.rotation.x = c.wr.rotation.x = c.ph * 2; c.crank.rotation.x = -c.ph;
      for (let k = 0; k < 2; k++) {                                                // pedals opposite each other; the shoe rides on the pedal
        const a = c.ph + k * Math.PI, side = k ? 0.1 : -0.1;
        poseLeg(c.legs[2 * k], c.legs[2 * k + 1], side, BB[1] + Math.sin(a) * CRANK + 0.05, BB[2] + Math.cos(a) * CRANK);
      }
    }
  },
  clear() { for (const f of this.flyers) removePerson(f.p); this.flyers = []; },
};
