// Life on the construction site (S0005 11, S0006 02): the workers of the plot, the excavator that digs, the mixer drum that turns.
// The site itself is built in js/construction-site.ts; it lists the props that stood their ground (`site.userData.props`, with boxes), the outline and the gate (metres, origin = tower).
// Every worker has a job loop planned from those props: carry bricks, carry rebar, pour concrete at the mixer, weld at the rebar cage, guide the crane, sweep the
// driveway, take a break at the cabin (walk there, wait, walk back) and a sitter on the cabin stair.
// The workers are the figures of js/fx.ts with the kit's hard hat and hi-vis vest merged into the mesh (one draw call each). Every worker follows a
// timeline that depends only on the clock of the site (same clock, same picture); the routes are tested against the boxes of everything on the site and a
// worker whose route would touch a prop, the crane mast, the tower or the fence is not put there.
import * as THREE from 'three';
import { makePerson, FX, SIT_DROP } from './fx.js';
import { starTex } from './textures.js';
import { CFG } from './config.js';
import { GROUND_Y } from './world.js';
import { settings } from './settings.js';
import type { SiteOutline } from './core/site-outline.js';

type Pt = [number, number];
interface Link { bar: THREE.Object3D; rod: THREE.Object3D; a: { o: THREE.Object3D; q: THREE.Vector3 }; b: { o: THREE.Object3D; q: THREE.Vector3 } }
interface Seg { t0: number; t1: number; a: Pt; b: Pt; ya: number; yb: number; walk: boolean; load: boolean; face: number; tag: string }
interface Pose { x: number; z: number; y: number; face: number; walk: boolean; load: boolean; tag: string }

const SCALE = 1.25;                                              // people are drawn 1.25 times their kit size (js/fx.ts)
const WALK = 1.25;                                               // m/s
const HAT = [0xffffff, 0xf2c200, 0xffffff, 0xe8e8e8, 0xff8a1f];  // white, yellow, orange hard hats

/** A looping timeline of walking and waiting; `at(t)` is a pure function of the time. */
class Timeline {
  segs: Seg[] = []; total = 0; private cur: Pt; private y = 0; private load = false; private face = 0;
  constructor(start: Pt, y = 0) { this.cur = [start[0], start[1]]; this.y = y; }
  carry(on: boolean): this { this.load = on; return this; }
  /** Walks slowly to a point, sweeping. */
  sweep(to: Pt, speed = 0.45): this { const n = this.segs.length; this.go(to[0], to[1], this.y, speed); this.segs[n].tag = 'sweep'; return this; }
  look(a: number): this { this.face = a; return this; }
  wait(sec: number, tag = 'wait'): this { this.segs.push({ t0: this.total, t1: this.total + sec, a: this.cur, b: this.cur, ya: this.y, yb: this.y, walk: false, load: this.load, face: this.face, tag }); this.total += sec; return this; }
  go(x: number, z: number, y = this.y, speed = WALK): this {
    const d = Math.hypot(x - this.cur[0], z - this.cur[1]), sec = Math.max(0.01, d / speed);
    this.face = Math.atan2(x - this.cur[0], z - this.cur[1]);
    this.segs.push({ t0: this.total, t1: this.total + sec, a: this.cur, b: [x, z], ya: this.y, yb: y, walk: true, load: this.load, face: this.face, tag: 'walk' });
    this.total += sec; this.cur = [x, z]; this.y = y; return this;
  }
  at(t: number): Pose {
    t = ((t % this.total) + this.total) % this.total;
    let s = this.segs[this.segs.length - 1]; for (const q of this.segs) if (t < q.t1) { s = q; break; }
    const k = Math.min(1, (t - s.t0) / Math.max(1e-6, s.t1 - s.t0));
    return { x: s.a[0] + (s.b[0] - s.a[0]) * k, z: s.a[1] + (s.b[1] - s.a[1]) * k, y: s.ya + (s.yb - s.ya) * k, face: s.face, walk: s.walk, load: s.load, tag: s.tag };
  }
  /** The points of the walk, a step of 0.25 m. */
  samples(): Pt[] { const out: Pt[] = []; for (const s of this.segs) { const n = Math.max(1, Math.ceil(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 0.25)); for (let i = 0; i <= n; i++) out.push([s.a[0] + (s.b[0] - s.a[0]) * i / n, s.a[1] + (s.b[1] - s.a[1]) * i / n]); } return out; }
}

interface Worker { broom?: THREE.Object3D; face?: number; kind: string; g: THREE.Group; tl: Timeline | null; shift: number; load: THREE.Object3D | null; ph: number; sit?: boolean; y0: number; spot?: Pt; tx?: number; ox?: number; oz?: number }

const broomGeo = ((): THREE.BufferGeometry => { const st = new THREE.CylinderGeometry(0.018, 0.018, 1.3, 5).translate(0, 0.65, 0), hd = new THREE.BoxGeometry(0.4, 0.06, 0.12).translate(0, 0.03, 0); return mergeGeo(st, hd); })();
function mergeGeo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const A = a.toNonIndexed(), B = b.toNonIndexed(), pos = new Float32Array(A.attributes.position.count * 3 + B.attributes.position.count * 3), nor = new Float32Array(pos.length);
  pos.set(A.attributes.position.array, 0); pos.set(B.attributes.position.array, A.attributes.position.count * 3); nor.set(A.attributes.normal.array, 0); nor.set(B.attributes.normal.array, A.attributes.position.count * 3);
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return o;
}
const loadGeo = { bricks: new THREE.BoxGeometry(0.42, 0.2, 0.34), rebar: new THREE.CylinderGeometry(0.03, 0.03, 2.1, 5), bags: new THREE.BoxGeometry(0.46, 0.16, 0.3) };
const broomMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.9 });
const loadMat = { bricks: new THREE.MeshStandardMaterial({ color: 0xa4513a, roughness: 0.9 }), rebar: new THREE.MeshStandardMaterial({ color: 0x5a3b2a, roughness: 0.7, metalness: 0.4 }), bags: new THREE.MeshStandardMaterial({ color: 0xcfc9bb, roughness: 0.95 }) };

/** The figure's mesh with the hard hat and the vest of the kit merged in (limb 0: they do not swing). */
export function dressWorker(g: THREE.Group, gear: { hardhat: THREE.Object3D | null; vest: THREE.Object3D | null }, hat: number): void {
  const body = g.userData.body as THREE.Mesh, geo = body.geometry as THREE.BufferGeometry;
  const parts: { p: ArrayLike<number>; n: ArrayLike<number>; c: ArrayLike<number> | null; tint: THREE.Color | null; count: number }[] = [];
  const take = (src: THREE.BufferGeometry, tint: THREE.Color | null): void => {
    const ng = src.index ? src.toNonIndexed() : src, col = ng.attributes.color;
    const c = col ? Array.from({ length: ng.attributes.position.count * 3 }, (_, i) => (col as THREE.BufferAttribute).getComponent(Math.floor(i / 3), i % 3)) : null;
    parts.push({ p: ng.attributes.position.array, n: ng.attributes.normal.array, c, tint, count: ng.attributes.position.count });
  };
  const bake = (o: THREE.Object3D | null, tint: THREE.Color | null, kind: 'vest' | 'hat' | null = null): void => {
    o?.traverse((m) => {
      const me = m as THREE.Mesh; if (!me.isMesh) return;
      const gg = me.geometry.clone(); me.updateMatrixWorld(true); if (me !== o) gg.applyMatrix4(me.matrixWorld);
      const ng = gg.index ? gg.toNonIndexed() : gg, pos = ng.attributes.position as THREE.BufferAttribute, col = ng.attributes.color as THREE.BufferAttribute | undefined;
      if (kind === 'vest') {
        // Expand vest cleanly outside torso (±0.15, ±0.085) and coat (±0.165, ±0.100, top 1.02) so neither vest nor reflective bands ever z-fight.
        const sx = 1.11, sz = 1.20;
        for (let i = 0; i < pos.count; i++) {
          let x = pos.getX(i) * sx, y = pos.getY(i), z = pos.getZ(i) * sz;
          if (y >= 0.995) y += 0.025;
          pos.setXYZ(i, x, y, z);
        }
        if (col) {
          // Push reflective silver band triangles (low chroma, neutral grey/silver) an extra 8 mm outward so stripes sit proud of the vest fabric.
          for (let i = 0; i + 2 < pos.count; i += 3) {
            const r = col.getX(i), g0 = col.getY(i), b = col.getZ(i);
            const chroma = Math.max(r, g0, b) - Math.min(r, g0, b);
            if (chroma < 0.12 && r > 0.35) {
              for (let k = 0; k < 3; k++) {
                const vx = pos.getX(i + k), vz = pos.getZ(i + k);
                const ax = Math.abs(vx), az = Math.abs(vz);
                pos.setX(i + k, vx + Math.sign(vx) * (ax >= az * 1.1 ? 0.008 : 0.004));
                pos.setZ(i + k, vz + Math.sign(vz) * (az >= ax * 0.5 ? 0.008 : 0.004));
              }
            }
          }
        }
        pos.needsUpdate = true;
      } else if (kind === 'hat') {
        // Tiny uniform clearance around head/hair cap (origin y = 1.19) to prevent hair/helmet coplanarity at distance.
        for (let i = 0; i < pos.count; i++) {
          pos.setXYZ(i, pos.getX(i) * 1.02, 1.19 + (pos.getY(i) - 1.19) * 1.02, pos.getZ(i) * 1.02);
        }
        pos.needsUpdate = true;
      }
      take(ng, tint);
    });
  };
  take(geo, null); bake(gear.vest, null, 'vest'); bake(gear.hardhat, new THREE.Color(hat), 'hat');
  let count = 0; for (const q of parts) count += q.count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), cl = new Float32Array(count * 3), limb = new Float32Array(count);
  const bodyLimb = geo.attributes.aLimb.array; let off = 0;
  parts.forEach((q, qi) => {
    pos.set(q.p as ArrayLike<number>, off * 3); nor.set(q.n as ArrayLike<number>, off * 3);
    for (let i = 0; i < q.count; i++) {
      const o3 = (off + i) * 3;
      if (q.c) { cl[o3] = q.c[i * 3] * (q.tint ? q.tint.r : 1); cl[o3 + 1] = q.c[i * 3 + 1] * (q.tint ? q.tint.g : 1); cl[o3 + 2] = q.c[i * 3 + 2] * (q.tint ? q.tint.b : 1); }
      else { cl[o3] = q.tint ? q.tint.r : 1; cl[o3 + 1] = q.tint ? q.tint.g : 1; cl[o3 + 2] = q.tint ? q.tint.b : 1; }
      limb[off + i] = qi === 0 ? bodyLimb[i] : 0;
    }
    off += q.count;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(cl, 3)); out.setAttribute('aLimb', new THREE.BufferAttribute(limb, 1));
  out.userData = { ...geo.userData }; out.computeBoundingSphere(); geo.dispose(); body.geometry = out;
}

export class SiteLifeScene {
  clock = 0; workers: Worker[] = []; skipped: string[] = [];
  private obst: number[][] = []; private lastWeld = 0; private o: SiteOutline;
  constructor(readonly site: THREE.Group) { this.o = site.userData.outline as SiteOutline; }

  /** Boxes [x0, z0, x1, z1] of everything standing on the site (the fence ring and the tower are tested apart). */
  private collect(): void {
    this.site.updateMatrixWorld(true);
    for (const o of this.site.children) {
      if ((o as THREE.InstancedMesh).isInstancedMesh || (o as unknown as THREE.Sprite).isSprite || o.userData.worker || o.userData.merged) continue;   // merged: the Low mesh of the static props (their own objects are still here)
      const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) continue;
      this.obst.push([b.min.x, b.min.z, b.max.x, b.max.z]);
    }
    this.obst.push([-15.6, -4.6, -12.4, -1.4]);                             // the crane mast at (-14, -3) and its base
    for (const b of (this.site.userData.props?.bench || []) as { box: number[] }[]) this.obst.push(b.box);   // the benches of the level scene
  }
  /** Every builder on the site, with what he does right now (browser checks). */
  jobs(): { kind: string; tag: string; x: number; z: number }[] { return this.workers.map((w) => ({ kind: w.kind, tag: w.tl ? w.tl.at(this.clock + w.shift).tag : 'still', x: w.g.position.x, z: w.g.position.z })); }
  clear(tl: Timeline, r = 0.38): string | null {
    for (const [x, z] of tl.samples()) {
      if (x < this.o.x0 + 0.7 || x > this.o.x1 - 0.7 || z < this.o.z0 + 0.7 || z > this.o.z1 - 0.7) return `fence at ${x.toFixed(1)}, ${z.toFixed(1)}`;
      if (Math.hypot(x, z) < CFG.W * 0.75 + r + 0.6) return `tower at ${x.toFixed(1)}, ${z.toFixed(1)}`;
      for (const b of this.obst) if (x > b[0] - r && x < b[2] + r && z > b[1] - r && z < b[3] + r) return `prop at ${x.toFixed(1)}, ${z.toFixed(1)}`;
    }
    return null;
  }

  private person(sit: boolean): THREE.Group {
    const gear = this.site.userData.gear as { hardhat: THREE.Object3D | null; vest: THREE.Object3D | null };
    let g = makePerson(false, { noRobe: true, worker: true, ...(sit ? { sit: true } : {}) });
    for (let i = 0; i < 8 && (g.userData.body as THREE.Mesh).scale.x < 0.95; i++) { g.removeFromParent(); (g.userData.body as THREE.Mesh).geometry.dispose(); g = makePerson(false, { noRobe: true, worker: true, ...(sit ? { sit: true } : {}) }); }   // no children on a site
    dressWorker(g, gear, HAT[Math.floor(Math.random() * HAT.length)]);
    g.userData.worker = true; g.rotation.order = 'YXZ'; this.site.add(g);
    const u = g.userData.u; u.uAmp.value = 0; u.uPhase.value = 0; u.uRaise.value = 0;
    return g;
  }
  private add(kind: string, tl: Timeline | null, o: { sit?: boolean; shift?: number; spot?: Pt; load?: keyof typeof loadGeo; broom?: boolean } = {}): Worker | null {
    if (tl) { const why = this.clear(tl); if (why) { this.skipped.push(`${kind}: ${why}`); return null; } }
    const g = this.person(!!o.sit), w: Worker = { kind, g, tl, shift: o.shift ?? 0, load: null, ph: Math.random() * 6, sit: o.sit, y0: 0, spot: o.spot };
    if (o.load) {
      const m = new THREE.Mesh(loadGeo[o.load], loadMat[o.load]); m.castShadow = true; m.visible = false;
      if (o.load === 'rebar') { m.rotation.x = Math.PI / 2; m.position.set(0.14, 1.0, 0.05); }
      else m.position.set(0, 0.74, 0.3);
      g.add(m); w.load = m;
    }
    if (o.broom) { const m = new THREE.Mesh(broomGeo, broomMat); m.castShadow = true; m.position.set(0.32, 0.0, 0.42); m.rotation.x = 0.45; g.add(m); w.broom = m; }
    this.workers.push(w); return w;
  }

  /** The point `d` metres from the tower toward (x, z), and the unit vector there. */
  private toward(x: number, z: number): { ux: number; uz: number } { const l = Math.hypot(x, z) || 1; return { ux: x / l, uz: z / l }; }
  /** True when a builder (radius r) may stand at (x, z): inside the hoarding, off the tower and its hook ring, off every prop. */
  private free(x: number, z: number, r = 0.42): boolean {
    const o = this.o;
    if (x < o.x0 + 0.7 + r - 0.38 || x > o.x1 - 0.7 - r + 0.38 || z < o.z0 + 0.7 + r - 0.38 || z > o.z1 - 0.7 - r + 0.38) return false;
    if (Math.hypot(x, z) < CFG.W * 0.75 + r + 0.6) return false;
    for (const b of this.obst) if (x > b[0] - r && x < b[2] + r && z > b[1] - r && z < b[3] + r) return false;
    return true;
  }
  private seg(a: Pt, b: Pt, r = 0.42): boolean { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25)); for (let i = 0; i <= n; i++) if (!this.free(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, r)) return false; return true; }
  /** A walkable route round the props from a to b (A* on a 0.75 m grid, then pulled straight where the line of sight is free); the points after a, or null. Deterministic. */
  private route(a: Pt, b: Pt): Pt[] | null {
    if (!this.free(a[0], a[1]) || !this.free(b[0], b[1])) return null;
    if (this.seg(a, b)) return [b];
    const o = this.o, cell = 0.75, nx = Math.ceil((o.x1 - o.x0) / cell) + 1, nz = Math.ceil((o.z1 - o.z0) / cell) + 1;
    const pos = (i: number): Pt => [o.x0 + (i % nx) * cell, o.z0 + Math.floor(i / nx) * cell], idx = (p: Pt): number => Math.max(0, Math.min(nx - 1, Math.round((p[0] - o.x0) / cell))) + Math.max(0, Math.min(nz - 1, Math.round((p[1] - o.z0) / cell))) * nx;
    const near = (p: Pt): number => { const i0 = idx(p); let best = -1, bd = Infinity; for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const ix = i0 % nx + dx, iz = Math.floor(i0 / nx) + dz; if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue; const q = pos(ix + iz * nx), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd && this.seg(p, q)) { bd = d; best = ix + iz * nx; } } return best; };
    const s = near(a), e = near(b); if (s < 0 || e < 0) return null;
    const g = new Map<number, number>([[s, 0]]), from = new Map<number, number>(), open: [number, number][] = [[0, s]], done = new Set<number>();
    const h = (i: number): number => { const p = pos(i); return Math.hypot(p[0] - b[0], p[1] - b[1]); };
    while (open.length) {
      open.sort((u, v) => u[0] - v[0] || u[1] - v[1]); const [, cur] = open.shift() as [number, number];
      if (cur === e) break; if (done.has(cur)) continue; done.add(cur);
      const cp = pos(cur);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const ix = cur % nx + dx, iz = Math.floor(cur / nx) + dz; if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
        const nb = ix + iz * nx, np = pos(nb); if (done.has(nb) || !this.seg(cp, np)) continue;
        const ng = (g.get(cur) as number) + Math.hypot(dx, dz) * cell;
        if (ng < (g.get(nb) ?? Infinity)) { g.set(nb, ng); from.set(nb, cur); open.push([ng + h(nb), nb]); }
      }
    }
    if (!from.has(e) && s !== e) return null;
    const nodes: Pt[] = []; for (let c = e; c !== s; c = from.get(c) as number) nodes.unshift(pos(c));
    const path: Pt[] = [a, ...nodes, b], out: Pt[] = []; let i = 0;
    while (i < path.length - 1) { let j = path.length - 1; while (j > i + 1 && !this.seg(path[i], path[j])) j--; out.push(path[j]); i = j; }
    return out;
  }
  /** A spot next to a prop box (d metres off it) that a builder may stand on, nearest to the point `toward`; null when the prop is walled in. */
  private besideProp(box: number[], d: number, toward: Pt): Pt | null {
    const cx = (box[0] + box[2]) / 2, cz = (box[1] + box[3]) / 2, hx = (box[2] - box[0]) / 2 + d, hz = (box[3] - box[1]) / 2 + d;
    let best: Pt | null = null, bd = Infinity;
    for (let k = 0; k < 24; k++) {
      const an = k * Math.PI / 12, c = Math.cos(an), sn = Math.sin(an), t = 1 / Math.max(Math.abs(c) / hx, Math.abs(sn) / hz), p: Pt = [cx + c * t, cz + sn * t];
      if (!this.free(p[0], p[1])) continue;
      const dd = Math.hypot(p[0] - toward[0], p[1] - toward[1]); if (dd < bd) { bd = dd; best = p; }
    }
    return best;
  }
  /** A job between a prop and the foot of the tower: pick at the prop, carry along a free route, drop, come back. `slot` moves the foot round the tower so two lanes do not share one. */
  private shuttle(kind: string, prop: { box: number[] } | undefined, load: keyof typeof loadGeo | undefined, shift: number, pick: string, pickSec: number, slot = 0): Worker | null {
    if (!prop) { this.skipped.push(`${kind}: no prop`); return null; }
    const b = prop.box, cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, { ux, uz } = this.toward(cx, cz);
    for (const k of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) {
      const an = k + slot, c = Math.cos(an), sn = Math.sin(an), to: Pt = [(ux * c - uz * sn) * 4.9, (ux * sn + uz * c) * 4.9];
      const from = this.besideProp(b, 0.9, to); if (!from) continue;
      const there = this.route(from, to); if (!there) continue;
      const back = this.route(to, from); if (!back) continue;
      const tl = new Timeline(from, this.W).look(Math.atan2(there[0][0] - from[0], there[0][1] - from[1])).wait(pickSec, pick).carry(true);
      for (const q of there) tl.go(q[0], q[1]);
      tl.wait(1.6, 'drop').carry(false); for (const q of back) tl.go(q[0], q[1]);
      return this.add(kind, tl, { shift, ...(load ? { load } : {}) });
    }
    this.skipped.push(`${kind}: no free route (${load ?? pick} at ${b.map((v) => v.toFixed(1)).join(",")})`); return null;
  }
  private at(p: { x: number; z: number; ry: number }, dx: number, dz: number): Pt { const c = Math.cos(p.ry), s = Math.sin(p.ry); return [p.x + dx * c + dz * s, p.z - dx * s + dz * c]; }
  private W = 0;

  build(): void {
    this.collect();
    const ud = this.site.userData, props = (ud.props || {}) as Record<string, { x: number; z: number; ry: number; box: number[] }[]>, low = settings.quality === 'low';
    this.W = GROUND_Y.walk;
    const first = (n: string) => props[n]?.[0], W = this.W;
    // carriers: bricks from the pallets (or the lorry's), rebar from the pile, in two lanes
    this.shuttle('carry', first('pallet_bricks') ?? first('lorry') ?? first('pallet_blocks') ?? first('pallet_stack'), 'bricks', 0, 'pick', 1.8);
    this.shuttle('carry', first('rebar') ?? first('pallet_bags') ?? first('skip'), 'rebar', 5.1, 'pick', 1.8, 0.8);
    // the mixer: pours a bucket of concrete at the chute and takes it to the tower foot
    if (!low) this.shuttle('mix', first('mixer'), 'bags', 2.3, 'pour', 3.4, -0.8);
    // welds at the rebar cage: bent forward with sparks, then to the other end of the cage and on
    const cage = first('rebar_cage');
    if (cage) {
      const b = cage.box, cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, hx = (b[2] - b[0]) / 2 + 0.8, hz = (b[3] - b[1]) / 2 + 0.8, { ux, uz } = this.toward(cx, cz);
      // spots round the cage, the one facing the tower first; the second spot is 1.6 m along the cage from the first
      const cand: [number, number][] = [[ux * hx, uz * hz], [-ux * hx, -uz * hz], [hx, 0], [-hx, 0], [0, hz], [0, -hz]];
      let done = false;
      for (const [dx, dz] of cand) for (const sgn of [1, -1]) {
        if (done) break;
        const A: Pt = [cx + dx, cz + dz], along: Pt = Math.abs(dx) > Math.abs(dz) ? [0, sgn * 1.6] : [sgn * 1.6, 0], B: Pt = [A[0] + along[0], A[1] + along[1]], face = Math.atan2(cx - A[0], cz - A[1]);
        const tl = new Timeline(A, W).look(face).wait(7, 'weld').go(B[0], B[1]).look(face).wait(6, 'weld').go(A[0], A[1]).look(face);
        if (!this.clear(tl, 0.38)) { this.add('weld', tl); done = true; }
      }
      if (!done) this.skipped.push('weld: no free spot at the cage');
    } else this.skipped.push('weld: no cage');
    // guides the crane: at one foot of the tower, the arm up and swinging while a block hangs, then to the other foot
    const sp: Pt[] = [[3.4, 3.2], [-3.4, 3.2]];
    { const tl = new Timeline(sp[0], W).look(Math.atan2(-sp[0][0], -sp[0][1])).wait(9, 'guide').go(0, 5.2).go(sp[1][0], sp[1][1]).look(Math.atan2(-sp[1][0], -sp[1][1])).wait(9, 'guide').go(0, 5.2).go(sp[0][0], sp[0][1]); this.add('guide', tl); }
    // sweeps the driveway inside the gate
    const gate = ud.gate as [number, number], at = ud.gateAt as [number, number];
    if (!low && at) {
      for (const d of [3.2, 4.2, 2.4]) {
        const cx = at[0] - gate[0] * d, cz = at[1] - gate[1] * d, px = -gate[1], pz = gate[0], a: Pt = [cx + px * 1.8, cz + pz * 1.8], c: Pt = [cx - px * 1.8, cz - pz * 1.8];
        const t2 = new Timeline(a, W); t2.sweep(c, 0.45).sweep(a, 0.45).sweep(c, 0.45).sweep(a, 0.45).wait(3, 'rest');
        if (!this.clear(t2)) { this.add('sweep', t2, { broom: true }); break; }
      }
    }
    // the cabin: a builder who takes his break there (door, wait, back to the tower foot), a second walks along its stair, a third sits on it
    const cab = first('cabin_a');
    if (cab) {
      const door = this.at(cab, 0.66, 3.0), stairFoot = this.at(cab, -3.1, 3.1), stairTop = this.at(cab, -3.4, 1.6), { ux, uz } = this.toward(door[0], door[1]);
      const d0 = this.free(door[0], door[1]) ? door : this.besideProp(cab.box, 1.2, [0, 0]);
      const front: Pt | null = d0 ? [d0[0], d0[1]] : null;
      if (front) for (const k of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) {                 // the tower foot nearest the cabin that has a route
        const c = Math.cos(k), sn = Math.sin(k), toFoot: Pt = [(ux * c - uz * sn) * 4.9, (ux * sn + uz * c) * 4.9];
        const there = this.route(toFoot, front), back = this.route(front, toFoot); if (!there || !back) continue;
        const tl = new Timeline(toFoot, W).look(Math.atan2(-toFoot[0], -toFoot[1])).wait(5, 'work');
        for (const q of there) tl.go(q[0], q[1]);
        tl.look(cab.ry + Math.PI).wait(7, 'break'); for (const q of back) tl.go(q[0], q[1]);
        this.add('break', tl, { shift: 3 }); break;
      }
      const walker = new Timeline(this.at(cab, 0.2, 3.1), W).look(cab.ry + Math.PI).wait(3.0, 'cabin').go(stairFoot[0], stairFoot[1]).look(cab.ry + Math.PI).wait(3.4, 'stair').go(...this.at(cab, 0.2, 3.1));
      this.add('cabin', walker, { shift: 0 });
      const sitter = this.addStatic('rest', stairTop, true, cab.ry + Math.PI / 2); if (sitter) sitter.y0 = W + 0.37;
    }
  }

  /** A worker who stays where he is: skipped when the spot touches a prop (the sitter is on the stair, which is a prop). */
  private addStatic(kind: string, at: Pt, sit = false, face = 0): Worker | null {
    const hit = !sit && this.obst.some((b) => at[0] > b[0] - 0.4 && at[0] < b[2] + 0.4 && at[1] > b[1] - 0.4 && at[1] < b[3] + 0.4);
    if (hit || Math.hypot(at[0], at[1]) < CFG.W * 0.75 + 1) { this.skipped.push(`${kind}: spot ${at.join(', ')}`); return null; }
    const w = this.add(kind, null, { sit, spot: at }); if (w) w.face = face; return w;
  }

  /** Re-aims the cylinders of the excavator between their pins (the barrel looks at the rod's pin and the rod at the barrel's). */
  aim(links: Link[]): void { SiteLife.aimCylinders(this.site, links); }

  update(dt: number, hanging: boolean, hook: Pt | null): void {
    if (dt <= 0 || !this.site.parent) return;
    this.clock += dt; const t = this.clock;
    // mixer drum
    const drum = this.site.userData.drum as THREE.Object3D | undefined; if (drum) drum.rotation.z += dt * 1.1;
    // excavator: a slow digging loop, swing + boom + stick + bucket; the cylinders follow
    const ex = this.site.userData.excavator as { upper: THREE.Object3D; boom: THREE.Object3D; stick: THREE.Object3D; bucket: THREE.Object3D; links: Link[] } | undefined;
    if (ex) {
      const s = t * (Math.PI * 2 / 16);                                                // 16 s per loop: reach, dig, lift, swing, dump, swing back
      ex.upper.rotation.y = Math.sin(s) * 0.6; ex.boom.rotation.x = -0.47 + 0.2 * Math.sin(s * 2 - 0.5); ex.stick.rotation.x = 0.12 + 0.45 * Math.sin(s * 2 + 0.6); ex.bucket.rotation.x = 0.45 + 0.55 * Math.sin(s * 2 + 1.7);
      ex.upper.updateMatrixWorld(true);
      SiteLife.aimCylinders(this.site, ex.links);
    }
    for (const w of this.workers) this.work(w, t, dt, hanging, hook);
    this.separateWorkers(dt);
  }

  /** Pairwise personal-space separation between site workers so they steer around each other instead of overlapping. */
  private separateWorkers(dt: number): void {
    const MIN_DIST = 0.92;
    const ws = this.workers;
    const n = ws.length;
    if (n < 2) return;
    const baseX = ws.map((w) => w.g.position.x), baseZ = ws.map((w) => w.g.position.z);
    const goalX = ws.map((_, i) => baseX[i] + (ws[i].ox ?? 0) * Math.max(0, 1 - dt * 3));
    const goalZ = ws.map((_, i) => baseZ[i] + (ws[i].oz ?? 0) * Math.max(0, 1 - dt * 3));
    // Re-evaluate directly around timeline positions plus smoothed previous offsets so separation stays stable and never drifts.
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const ai = ws[i], aj = ws[j];
          if (ai.sit && aj.sit) continue;
          let dx = goalX[j] - goalX[i], dz = goalZ[j] - goalZ[i];
          let d = Math.hypot(dx, dz);
          if (d >= MIN_DIST) continue;
          if (d < 1e-4) {
            const ang = (i * 2.39996 + j * 1.1) % (Math.PI * 2);
            dx = Math.cos(ang); dz = Math.sin(ang); d = 1;
          } else { dx /= d; dz /= d; }
          const push = MIN_DIST - Math.hypot(goalX[j] - goalX[i], goalZ[j] - goalZ[i]);
          if (ai.sit) {
            const nx = goalX[j] + dx * push, nz = goalZ[j] + dz * push;
            if (this.free(nx, nz, 0.34)) { goalX[j] = nx; goalZ[j] = nz; }
          } else if (aj.sit) {
            const nx = goalX[i] - dx * push, nz = goalZ[i] - dz * push;
            if (this.free(nx, nz, 0.34)) { goalX[i] = nx; goalZ[i] = nz; }
          } else {
            const half = push * 0.5;
            const nxi = goalX[i] - dx * half, nzi = goalZ[i] - dz * half;
            const nxj = goalX[j] + dx * half, nzj = goalZ[j] + dz * half;
            const fi = this.free(nxi, nzi, 0.34), fj = this.free(nxj, nzj, 0.34);
            if (fi && fj) { goalX[i] = nxi; goalZ[i] = nzi; goalX[j] = nxj; goalZ[j] = nzj; }
            else if (fi && this.free(goalX[i] - dx * push, goalZ[i] - dz * push, 0.34)) { goalX[i] -= dx * push; goalZ[i] -= dz * push; }
            else if (fj && this.free(goalX[j] + dx * push, goalZ[j] + dz * push, 0.34)) { goalX[j] += dx * push; goalZ[j] += dz * push; }
            else {
              // Blocked radially by a prop or tower ring: sidestep along a perpendicular direction that clears both workers.
              const px = -dz, pz = dx;
              for (const s of [1, -1]) {
                if (this.free(goalX[i] + px * s * half, goalZ[i] + pz * s * half, 0.34) && this.free(goalX[j] - px * s * half, goalZ[j] - pz * s * half, 0.34)) {
                  goalX[i] += px * s * half; goalZ[i] += pz * s * half; goalX[j] -= px * s * half; goalZ[j] -= pz * s * half;
                  break;
                }
                if (this.free(goalX[i] + px * s * push, goalZ[i] + pz * s * push, 0.34)) {
                  goalX[i] += px * s * push; goalZ[i] += pz * s * push; break;
                }
                if (this.free(goalX[j] - px * s * push, goalZ[j] - pz * s * push, 0.34)) {
                  goalX[j] -= px * s * push; goalZ[j] -= pz * s * push; break;
                }
              }
            }
          }
        }
      }
    }
    const maxOff = 1.1;
    for (let i = 0; i < n; i++) {
      const w = ws[i];
      if (w.sit) continue;
      let ox = goalX[i] - baseX[i], oz = goalZ[i] - baseZ[i];
      const ol = Math.hypot(ox, oz);
      if (ol > maxOff) { ox = ox / ol * maxOff; oz = oz / ol * maxOff; }
      w.ox = ox; w.oz = oz;
      if (this.free(baseX[i] + ox, baseZ[i] + oz, 0.32)) {
        w.g.position.x = baseX[i] + ox;
        w.g.position.z = baseZ[i] + oz;
      }
    }
  }

  private work(w: Worker, t: number, dt: number, hanging: boolean, hook: Pt | null): void {
    const g = w.g, u = g.userData.u;
    w.ph += dt;
    if (w.sit) {
      const [x, z] = w.spot as Pt;
      g.position.set(x, w.y0 + SIT_DROP, z); g.rotation.set(0.0, w.face ?? 0, 0.0); u.uAmp.value = 0; u.uRaise.value = 0;
      return;
    }
    const tl = w.tl as Timeline, p = tl.at(t + w.shift);
    g.position.set(p.x, p.y + (p.walk ? Math.abs(Math.sin(t * 8 + w.shift)) * 0.04 : 0), p.z);
    g.rotation.set(p.walk && p.load ? 0.05 : 0, p.face, 0);
    u.uPhase.value = (t + w.shift) * 8; u.uAmp.value = p.walk ? (g.userData.baseAmp as number) * (p.load ? 0.25 : p.tag === 'sweep' ? 0.3 : 0.6) : 0; u.uRaise.value = 0;
    if (w.load) w.load.visible = p.load;
    if (p.tag === 'guide') {                                                  // the arm up and swinging while a block hangs; the face to the hook, else to the tower
      const face = hook ? Math.atan2(hook[0] - p.x, hook[1] - p.z) : Math.atan2(-p.x, -p.z);
      g.rotation.y = face + Math.sin(t * 0.4) * 0.05; u.uRaise.value = hanging ? 1 : 0;
      if (hanging) { g.rotation.z = Math.sin(t * 3.0) * 0.1; g.rotation.x = Math.sin(t * 1.5) * 0.03; }
    } else if (p.tag === 'weld') {                                            // bent forward, the flash and the sparks in short bursts at the torch, 0.75 m ahead of the worker
      g.rotation.x = 0.5 + Math.sin(t * 7) * 0.02;
      const burst = ((t + w.shift) % 3.2) < 2.2;
      if (burst && t - this.lastWeld > 0.09) {
        this.lastWeld = t;
        const fx = Math.sin(p.face), fz = Math.cos(p.face), q = { x: p.x + fx * 0.75, y: 0.5, z: p.z + fz * 0.75 };
        FX.emit(starTex, q, { n: 1, color: 0xd8ecff, size: 0.55 + Math.random() * 0.25, grow: 0.0, life: 0.1, speed: 0, up: 0, spread: 0.02, add: true });
        FX.emit(starTex, q, { n: 2, colors: [0xffd34d, 0xff9a2e], size: 0.14, grow: 0, life: 0.5, speed: 1.2, up: 1.6, spread: 0.05, gravity: 8, add: true });
      }
    } else if (p.tag === 'sweep') { g.rotation.z = Math.sin(t * 2.2) * 0.07; g.rotation.x = 0.12; }
    else if (p.tag === 'pour') { g.rotation.x = 0.18; }
    if (w.broom) w.broom.rotation.z = p.tag === 'sweep' ? Math.sin(t * 4.4) * 0.35 : 0;
  }
}

export const SiteLife: {
  scene: SiteLifeScene | null;
  use(site: THREE.Group): void;
  update(dt: number, hanging: boolean, hook: Pt | null): void;
  aimCylinders(site: THREE.Group, links: Link[]): void;
} = {
  scene: null,
  use(site) {
    const sc = new SiteLifeScene(site); site.userData.life = sc;
    // the workers need the site in its scene to measure the boxes of the props; build after the caller added the site to its group
    queueMicrotask(() => { if (site.parent && this.scene === sc) { sc.build(); } });
    this.scene = sc;
  },
  update(dt, hanging, hook) { this.scene?.update(dt, hanging, hook); },
  aimCylinders(site, links) {
    for (const l of links) {
      const a = l.a.o.localToWorld(l.a.q.clone()), b = l.b.o.localToWorld(l.b.q.clone());
      l.bar.position.copy(site.worldToLocal(a.clone())); l.rod.position.copy(site.worldToLocal(b.clone()));
      l.bar.updateMatrixWorld(true); l.bar.lookAt(b); l.rod.lookAt(a);
    }
  },
};
