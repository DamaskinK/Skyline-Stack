// Life on the construction site (S0005 11): the workers of the plot, the excavator that digs, the mixer drum that turns.
// The site itself is built in js/construction-site.ts; it lists where people stand and walk (`site.userData.spots`, metres, origin = tower).
// The workers are the figures of js/fx.ts with the kit's hard hat and hi-vis vest merged into the mesh (one draw call each). Every worker follows a
// timeline that depends only on the clock of the site (same clock, same picture); the routes are tested against the boxes of everything on the site and a
// worker whose route would touch a prop, the crane mast, the tower or the fence is not put there.
import * as THREE from 'three';
import { makePerson, FX, SIT_DROP } from './fx.js';
import { starTex } from './textures.js';
import { CFG } from './config.js';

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

interface Worker { kind: string; g: THREE.Group; tl: Timeline | null; shift: number; load: THREE.Object3D | null; ph: number; sit?: boolean; y0: number; spot?: Pt; tx?: number }

const loadGeo = { bricks: new THREE.BoxGeometry(0.42, 0.2, 0.34), rebar: new THREE.CylinderGeometry(0.03, 0.03, 2.1, 5), bags: new THREE.BoxGeometry(0.46, 0.16, 0.3) };
const loadMat = { bricks: new THREE.MeshStandardMaterial({ color: 0xa4513a, roughness: 0.9 }), rebar: new THREE.MeshStandardMaterial({ color: 0x5a3b2a, roughness: 0.7, metalness: 0.4 }), bags: new THREE.MeshStandardMaterial({ color: 0xcfc9bb, roughness: 0.95 }) };

/** The figure's mesh with the hard hat and the vest of the kit merged in (limb 0: they do not swing). */
function dress(g: THREE.Group, gear: { hardhat: THREE.Object3D | null; vest: THREE.Object3D | null }, hat: number): void {
  const body = g.userData.body as THREE.Mesh, geo = body.geometry as THREE.BufferGeometry;
  const parts: { p: ArrayLike<number>; n: ArrayLike<number>; c: ArrayLike<number> | null; tint: THREE.Color | null; count: number }[] = [];
  const take = (src: THREE.BufferGeometry, tint: THREE.Color | null): void => {
    const ng = src.index ? src.toNonIndexed() : src, col = ng.attributes.color;
    const c = col ? Array.from({ length: ng.attributes.position.count * 3 }, (_, i) => (col as THREE.BufferAttribute).getComponent(Math.floor(i / 3), i % 3)) : null;
    parts.push({ p: ng.attributes.position.array, n: ng.attributes.normal.array, c, tint, count: ng.attributes.position.count });
  };
  const bake = (o: THREE.Object3D | null, tint: THREE.Color | null): void => {
    o?.traverse((m) => { const me = m as THREE.Mesh; if (!me.isMesh) return; const gg = me.geometry.clone(); me.updateMatrixWorld(true); if (me !== o) gg.applyMatrix4(me.matrixWorld); take(gg, tint); });
  };
  take(geo, null); bake(gear.vest, null); bake(gear.hardhat, new THREE.Color(hat));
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
  private obst: number[][] = []; private lastWeld = 0;
  constructor(private site: THREE.Group) {}

  /** Boxes [x0, z0, x1, z1] of everything standing on the site (the fence ring and the tower are tested apart). */
  private collect(): void {
    this.site.updateMatrixWorld(true);
    for (const o of this.site.children) {
      if ((o as THREE.InstancedMesh).isInstancedMesh || (o as unknown as THREE.Sprite).isSprite || o.userData.worker) continue;
      const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) continue;
      this.obst.push([b.min.x, b.min.z, b.max.x, b.max.z]);
    }
    this.obst.push([-15.6, -4.6, -12.4, -1.4]);                             // the crane mast at (-14, -3) and its base
  }
  clear(tl: Timeline, r = 0.38): string | null {
    for (const [x, z] of tl.samples()) {
      if (Math.abs(x) > 14.2 || Math.abs(z) > 14.2) return `fence at ${x.toFixed(1)}, ${z.toFixed(1)}`;
      if (Math.hypot(x, z) < CFG.W * 0.75 + r + 0.6) return `tower at ${x.toFixed(1)}, ${z.toFixed(1)}`;
      for (const b of this.obst) if (x > b[0] - r && x < b[2] + r && z > b[1] - r && z < b[3] + r) return `prop at ${x.toFixed(1)}, ${z.toFixed(1)}`;
    }
    return null;
  }

  private person(sit: boolean): THREE.Group {
    const gear = this.site.userData.gear as { hardhat: THREE.Object3D | null; vest: THREE.Object3D | null };
    let g = makePerson(false, { noRobe: true, ...(sit ? { sit: true } : {}) });
    for (let i = 0; i < 8 && (g.userData.body as THREE.Mesh).scale.x < 0.95; i++) { g.removeFromParent(); (g.userData.body as THREE.Mesh).geometry.dispose(); g = makePerson(false, { noRobe: true, ...(sit ? { sit: true } : {}) }); }   // no children on a site
    dress(g, gear, HAT[Math.floor(Math.random() * HAT.length)]);
    g.userData.worker = true; g.rotation.order = 'YXZ'; this.site.add(g);
    const u = g.userData.u; u.uAmp.value = 0; u.uPhase.value = 0; u.uRaise.value = 0;
    return g;
  }
  private add(kind: string, tl: Timeline | null, o: { sit?: boolean; shift?: number; spot?: Pt; load?: keyof typeof loadGeo } = {}): Worker | null {
    if (tl) { const why = this.clear(tl); if (why) { this.skipped.push(`${kind}: ${why}`); return null; } }
    const g = this.person(!!o.sit), w: Worker = { kind, g, tl, shift: o.shift ?? 0, load: null, ph: Math.random() * 6, sit: o.sit, y0: 0, spot: o.spot };
    if (o.load) {
      const m = new THREE.Mesh(loadGeo[o.load], loadMat[o.load]); m.castShadow = true; m.visible = false;
      if (o.load === 'rebar') { m.rotation.x = Math.PI / 2; m.position.set(0.14, 1.0, 0.05); }
      else m.position.set(0, 0.74, 0.3);
      g.add(m); w.load = m;
    }
    this.workers.push(w); return w;
  }

  build(): void {
    this.collect();
    const sp = this.site.userData.spots as { guide: number[][]; weld: number[][]; carry: number[][]; rest: number[][]; cabinDoor: number[]; stairTop: number[]; gate: number[] };
    const W = sp.carry[0][1];
    // guides the crane: at the first guide spot, the arm up and swinging while a block hangs
    const gd = sp.guide[0]; this.addStatic('guide', [gd[0], gd[2]]);
    // welds at the end of the rebar cages: bent forward, sparks at the torch (the spot of the kit lies inside the rebar pile)
    this.addStatic('weld', [-6.2, -5.0]);
    // two carriers between the pallets of the lorry and the tower base, in two lanes (bricks, rebar); the routes bend round the barrow and the cones
    const lanes: [keyof typeof loadGeo, Pt[], number][] = [['bricks', [[8.3, 6.3], [8.0, 4.5], [4.7, 2.6]], 0], ['rebar', [[10.2, 6.3], [9.4, 4.4], [4.9, 1.0]], 5.1]];
    for (const [kind, p, shift] of lanes) {
      const tl = new Timeline(p[0], W).look(Math.atan2(p[1][0] - p[0][0], p[1][1] - p[0][1])).wait(1.8, 'pick').carry(true).go(p[1][0], p[1][1]).go(p[2][0], p[2][1]).wait(1.6, 'drop').carry(false).go(p[1][0], p[1][1]).go(p[0][0], p[0][1]);
      this.add('carry', tl, { shift, load: kind });
    }
    // on a break: sitting on the cabin stair
    const rs = sp.rest[0]; const sitter = this.addStatic('rest', [rs[0], rs[2]], true); if (sitter) sitter.y0 = rs[1];
    // between the cabin and the foot of its stair, along the front of the stair
    const walker = new Timeline([-10.4, 12.3], W).look(Math.PI).wait(3.0, 'cabin').go(-13.7, 12.3).look(Math.PI).wait(3.4, 'stair').go(-10.4, 12.3);
    this.add('cabin', walker, { shift: 0 });
    void sp.stairTop; void sp.gate;
  }

  /** A worker who stays where he is: skipped when the spot touches a prop (the sitter is on the stair, which is a prop). */
  private addStatic(kind: string, at: Pt, sit = false): Worker | null {
    const hit = !sit && this.obst.some((b) => at[0] > b[0] - 0.4 && at[0] < b[2] + 0.4 && at[1] > b[1] - 0.4 && at[1] < b[3] + 0.4);
    if (hit || Math.hypot(at[0], at[1]) < CFG.W * 0.75 + 1) { this.skipped.push(`${kind}: spot ${at.join(', ')}`); return null; }
    return this.add(kind, null, { sit, spot: at });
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
  }

  private work(w: Worker, t: number, dt: number, hanging: boolean, hook: Pt | null): void {
    const g = w.g, u = g.userData.u;
    w.ph += dt;
    if (w.kind === 'guide') {
      const [x, z] = w.spot as Pt, face = hook ? Math.atan2(hook[0] - x, hook[1] - z) : Math.atan2(-x, -z);
      g.position.set(x, 0.05, z); g.rotation.set(0, face + Math.sin(t * 0.4) * 0.05, 0);
      u.uAmp.value = 0; u.uRaise.value = hanging ? 1 : 0;
      if (hanging) { g.rotation.z = Math.sin(t * 3.0) * 0.1; g.rotation.x = Math.sin(t * 1.5) * 0.03; }
      return;
    }
    if (w.kind === 'weld') {
      const [x, z] = w.spot as Pt;
      g.position.set(x, 0.05, z); g.rotation.set(0.5 + Math.sin(t * 7) * 0.02, -Math.PI / 2, 0);
      u.uAmp.value = 0; u.uRaise.value = 0;
      // the flash and the sparks: short bursts, then a pause; the torch point lies 0.7 m ahead of the worker, low
      const burst = (t % 3.2) < 2.2;
      if (burst && t - this.lastWeld > 0.09) {
        this.lastWeld = t;
        const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y), p = { x: x + fx * 0.75, y: 0.5, z: z + fz * 0.75 };
        FX.emit(starTex, p, { n: 1, color: 0xd8ecff, size: 0.55 + Math.random() * 0.25, grow: 0.0, life: 0.1, speed: 0, up: 0, spread: 0.02, add: true });
        FX.emit(starTex, p, { n: 2, colors: [0xffd34d, 0xff9a2e], size: 0.14, grow: 0, life: 0.5, speed: 1.2, up: 1.6, spread: 0.05, gravity: 8, add: true });
      }
      return;
    }
    if (w.sit) {
      const [x, z] = w.spot as Pt;
      g.position.set(x, w.y0 + SIT_DROP - 0.0, z); g.rotation.set(0.0, 0.0, 0.0); u.uAmp.value = 0; u.uRaise.value = 0;
      return;
    }
    const tl = w.tl as Timeline, p = tl.at(t + w.shift);
    g.position.set(p.x, p.y + (p.walk ? Math.abs(Math.sin(t * 8 + w.shift)) * 0.04 : 0), p.z); g.rotation.set(p.walk && p.load ? 0.05 : 0, p.face, 0);
    u.uPhase.value = (t + w.shift) * 8; u.uAmp.value = p.walk ? (g.userData.baseAmp as number) * (p.load ? 0.25 : 0.6) : 0; u.uRaise.value = 0;
    if (w.load) w.load.visible = p.load;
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
