// S0040: the street furniture of the city tiles. Beyond the square of a plot the streets had no lamps, benches, bins, bollards, bikes, shelters, traffic lights, bushes nor parked cars at
// all, so a plaza that lies half outside the square (Galeria from Terasa) broke off in the middle, and the free camera flew over bare streets. The things stand where the plan of each tile puts
// them (scripts/corridor-bake.mjs -> corridor/furniture.json, one file for the city), in the shapes of the near ring, each kind one instanced mesh for the whole city: a dozen draw calls
// however many are in view. Which of them are drawn is worked out on the CPU when the camera has moved STEP metres: inside the range of the kind (js/core/draw-range.ts), on a tile that
// shows, not on the plot of the near ring (which has its own); over the last seventh of the range a thing shrinks away. Not on Low (its tiles are merged and cost as little as they can).
import * as THREE from 'three';
import { fadeOut } from './core/draw-range.js';
import type { RangeKind } from './core/draw-range.js';
import { drawRange } from './draw-ranges.js';
import { chunkAt } from './core/city-tiles.js';
import { HEAD_Y } from './core/signal-heads.js';
import type { HeadKind } from './core/signal-heads.js';
import { carLook, PARKED_SEED } from './core/car-mix.js';
import { CarFleet, TAIL_OFF } from './cars.js';
import { LAYER, instanceKit, mergeParts } from './near-ring.js';
import { SHAPES, furnitureMat } from './street-life.js';
import { BIKE, BIKE_TINTS, bikesAt, signalParts } from './street-detail.js';
import { addHedges } from './vegetation.js';
import { tramPoles } from './trams.js';
import type { LevelAssets } from './types.js';

export interface FurnitureFile { v: number; q: number; heads: number[]; items: Record<string, number[]> }
const HEADS: HeadKind[] = ['car', 'mast', 'ped', 'tram'], STEP = 20;
const TALL = new Set(['streetlight', 'kiosk', 'stop', 'sign', 'pole']);
const hash = (x: number, z: number): number => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };

/** One instanced mesh with every place it could have; `all`: their matrices in the frame of the plot (the lift of the relief laid on), `n` places. */
interface Pool { im: THREE.InstancedMesh; range: RangeKind; src: Float32Array; col: Float32Array | null; at: Float32Array; chunk: Int16Array; lift: Float32Array; own: Uint8Array; n: number }

export class CityFurniture {
  readonly group = new THREE.Group();
  private pools: Pool[] = [];
  private last = new THREE.Vector3(1e9, 0, 0); private ranges = '';
  private off = { x: 0, z: 0 }; private half = 0;

  constructor(file: FurnitureFile, kit: LevelAssets) {
    this.group.name = 'ct-furniture';
    const at = (k: string): number[][] => { const a = file.items[k] ?? [], o: number[][] = []; for (let i = 0; i < a.length; i += 3) o.push([a[i] / file.q, 0, a[i + 1] / file.q, a[i + 2] / 1000]); return o; };
    const g = new THREE.Group(), K = kit as unknown as Record<string, THREE.Object3D | undefined>;
    const take = (range: RangeKind, make: () => void): void => {
      make();
      for (const o of [...g.children]) { g.remove(o); const im = o as THREE.InstancedMesh; if (im.isInstancedMesh && im.count) this.add(im, range); }
    };
    const o = new THREE.Object3D(), c = new THREE.Color();
    const batch = (geo: THREE.BufferGeometry, mat: THREE.Material, list: number[][], y: number, tint?: (i: number) => number): void => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, , z, r], i) => { o.position.set(x, y, z); o.rotation.set(0, r, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (tint) im.setColorAt(i, c.setHex(tint(i))); });
      g.add(im);
    };
    for (const k of Object.keys(SHAPES)) take(TALL.has(k) ? 'tall' : 'small', () => batch(mergeParts(SHAPES[k]()), furnitureMat, at(k), 0.03));
    take('small', () => batch(mergeParts(BIKE()), furnitureMat, bikesAt(at('rack')).map(([x, z, r]) => [x, 0, z, r]), 0.05, (i) => BIKE_TINTS[i % BIKE_TINTS.length]));
    take('small', () => { instanceKit(K.bench, at('bench').map(([x, , z, r]) => [x, 0.03, z, r]), 0, g, { lengthFit: 2.0, shadow: false }); });
    take('small', () => { instanceKit(K.bush, at('bush').map(([x, , z]) => [x, LAYER.park, z, hash(x, z) * 6]), 1.1, g, { shadow: false }); });
    take('small', () => addHedges(g, at('hedge').map(([x, , z, r]) => [x, z, r, 0.85 + 0.3 * hash(x, z)]), LAYER.park));
    take('tall', () => { instanceKit(K.streetlight, at('streetlight').map(([x, , z, r]) => [x, 0.03, z, r]), 6, g, { shadow: false }); });
    take('tall', () => { const p = at('pole'); if (p.length) g.add(tramPoles(p.map(([x, , z, r]) => [x, z, r]))); });
    // the traffic lights: poles and heads, their lamps dark (no car obeys them out there)
    const heads = []; for (let i = 0; i < file.heads.length; i += 6) { const [k, x, z, r, px, pz] = file.heads.slice(i, i + 6); heads.push({ kind: HEADS[k], y: HEAD_Y[HEADS[k]], x: x / file.q, z: z / file.q, rot: r / 1000, px: px / file.q, pz: pz / file.q, light: px, arm: pz }); }
    const { boxes, poles } = signalParts(heads, new Set(heads.filter((h) => h.kind === 'mast').map((h) => `${h.light}:${h.arm}`)));
    const parts = (geo: THREE.BufferGeometry, list: typeof boxes): void => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), list.length);
      list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(0, q.rot, 0); o.scale.set(q.sx, q.sy, q.sz); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setHex(q.c)); }); o.scale.setScalar(1);
      g.add(im);
    };
    take('tall', () => parts(new THREE.CylinderGeometry(0.5, 0.6, 1, 6).translate(0, 0.5, 0), poles)); take('tall', () => parts(new THREE.BoxGeometry(1, 1, 1), boxes));
    // the parked cars in their far level, without their lamps: one mesh per body
    if (K.cars) take('small', () => {
      const cars = at('car'), fleet = new CarFleet(K.cars as THREE.Object3D, Math.max(1, cars.length)), m = new THREE.Matrix4(), paint = new THREE.Color(); fleet.begin();
      cars.forEach(([x, , z, r], i) => { const l = carLook(PARKED_SEED, i); fleet.put(l.body, 1, m.makeRotationY(r).setPosition(x, 0.045, z), paint.setHex(l.colour), 0, TAIL_OFF); }); fleet.end();
      for (const im of [...fleet.group.children] as THREE.InstancedMesh[]) if (im.count && !im.userData.noAo) g.add(im); else { im.geometry.dispose(); im.dispose(); }
    });
  }

  private add(im: THREE.InstancedMesh, range: RangeKind): void {
    const n = im.count, src = (im.instanceMatrix.array as Float32Array).slice(0, n * 16), at = new Float32Array(n * 2), chunk = new Int16Array(n);
    for (let i = 0; i < n; i++) { at[2 * i] = src[16 * i + 12]; at[2 * i + 1] = src[16 * i + 14]; chunk[i] = chunkAt(at[2 * i], at[2 * i + 1]); }
    im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.visible = false; im.userData = {}; im.name = im.name || 'ct-furniture'; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(im);
    this.pools.push({ im, range, src, col: im.instanceColor ? (im.instanceColor.array as Float32Array).slice(0, n * 3) : null, at, chunk, lift: new Float32Array(n), own: new Uint8Array(n), n });
  }

  /** The plot on screen: its square (`half`, city frame offset `off`) keeps its own furniture; `lift`: the height of the relief at a place of the city. */
  attach(off: { x: number; z: number }, half: number, lift: (x: number, z: number) => number): void {
    this.off = { ...off }; this.half = half; this.last.x = 1e9;
    for (const p of this.pools) for (let i = 0; i < p.n; i++) {
      const x = p.at[2 * i], z = p.at[2 * i + 1];
      p.own[i] = Math.abs(x - off.x) < half && Math.abs(z - off.z) < half ? 1 : 0; p.lift[i] = p.own[i] ? 0 : lift(x, z);
    }
  }

  /** Every frame: `cam` in the city frame; `shown`: the chunks on screen; `force` when they changed. */
  update(cam: THREE.Vector3, shown: (chunk: number) => boolean, force: boolean): void {
    const key = `${drawRange('tall')}:${drawRange('small')}`;
    if (!force && key === this.ranges && cam.distanceToSquared(this.last) < STEP * STEP) return;
    this.last.copy(cam); this.ranges = key;
    const on = new Map<number, boolean>(), vis = (c: number): boolean => { let v = on.get(c); if (v === undefined) on.set(c, v = shown(c)); return v; };
    for (const p of this.pools) {
      const R = drawRange(p.range), dst = p.im.instanceMatrix.array as Float32Array, tint = p.col ? (p.im.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array : null; let k = 0;
      if (R > 0) for (let i = 0; i < p.n; i++) {
        if (p.own[i]) continue;
        const dx = p.at[2 * i] - cam.x, dz = p.at[2 * i + 1] - cam.z, d2 = dx * dx + cam.y * cam.y + dz * dz; if (d2 >= R * R || !vis(p.chunk[i])) continue;
        const f = fadeOut(Math.sqrt(d2), R), a = 16 * i, b = 16 * k;
        for (let j = 0; j < 12; j++) dst[b + j] = p.src[a + j] * f;
        dst[b + 12] = p.src[a + 12]; dst[b + 13] = p.src[a + 13] * f + p.lift[i]; dst[b + 14] = p.src[a + 14]; dst[b + 15] = 1;
        if (tint && p.col) { tint[3 * k] = p.col[3 * i]; tint[3 * k + 1] = p.col[3 * i + 1]; tint[3 * k + 2] = p.col[3 * i + 2]; }
        k++;
      }
      p.im.count = k; p.im.visible = k > 0; p.im.instanceMatrix.needsUpdate = true; if (p.im.instanceColor) p.im.instanceColor.needsUpdate = true;
    }
  }
  /** How many of each kind are drawn, and could be (browser checks). */
  info(): { name: string; shown: number; all: number }[] { return this.pools.map((p) => ({ name: p.im.name, shown: p.im.count, all: p.n })); }
  dispose(): void { this.group.removeFromParent(); for (const p of this.pools) p.im.dispose(); this.pools = []; }
}
