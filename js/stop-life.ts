// People at the bus and tram stops (S0005 09): 2-6 wait at every stop (standing, looking at a phone, leaning, sitting on the bench of the shelter),
// and when a bus or a tram stands with its doors open a few of them walk to the door and get on, a few get off and walk away, and new ones come
// along the pavement. The figures are the people of js/fx.ts (js/people/). Stops come from js/core/placement.ts (bus shelters) and js/trams.ts (platforms);
// the buses at a stop from `traffic.dwelling()`, the trams from `TramLine.stopped()`.
import * as THREE from 'three';
import { traffic } from './world.js';
import { makePerson, SIT_DROP } from './fx.js';
import { settings } from './settings.js';
import { Trams } from './trams.js';
import type { TramLine } from './trams.js';

export interface BusShelter { x: number; z: number; rot: number }
export interface TramPlatform { x: number; z: number; rot: number; tx: number; tz: number }
type Pose = 'stand' | 'phone' | 'lean' | 'sit';
interface Slot { x: number; z: number; rot: number; pose: Pose; who: Person | null }
type Mode = 'idle' | 'walk' | 'board' | 'leave' | 'arrive' | 'fade';
interface Person { y: number; g: THREE.Group; mode: Mode; pose: Pose; slot: Slot | null; tx: number; tz: number; after: Mode; delay: number; ph: number; fade: number; sw: number; spd: number }
interface Site {
  kind: 'bus' | 'tram'; id: number; y: number; x: number; z: number; rot: number; fx: number; fz: number; rx: number; rz: number;
  slots: Slot[]; people: Person[]; want: number; next: number; token: number; boardIn: number;
}

const WALK = 1.35;                                              // m/s
const BY_QUALITY: Record<string, number> = { low: 3, medium: 5, high: 6 };
const hash = (a: number, b: number): number => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export class StopLifeScene {
  readonly sites: Site[] = [];
  private seed = 1; private clock = 0; private all = new Set<Person>();
  constructor(private host: THREE.Object3D) {}
  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  /** How many people wait at the stop: 2-6 by a hash of the place, capped by the quality preset (Low: 3). */
  private count(x: number, z: number, hasBench: boolean): number { return Math.min(BY_QUALITY[settings.quality] ?? 6, 2 + Math.floor(hash(x, z) * (hasBench ? 5 : 4))); }

  addBus(sh: BusShelter, id: number): void {
    const fx = Math.sin(sh.rot), fz = Math.cos(sh.rot), rx = Math.cos(sh.rot), rz = -Math.sin(sh.rot);
    const at = (lx: number, lz: number): [number, number] => [sh.x + rx * lx + fx * lz, sh.z + rz * lx + fz * lz];
    const slots: Slot[] = [];
    for (const lx of [-0.9, 0.0, 0.8]) { const [x, z] = at(lx - 0.2 + 0.2, -0.36); slots.push({ x, z, rot: sh.rot, pose: 'sit', who: null }); }          // on the bench (seat y 0.49)
    const stand: [number, number, Pose][] = [[-1.0, 0.25, 'phone'], [0.2, 0.3, 'stand'], [1.1, 0.2, 'phone'], [-2.5, 0.3, 'stand'], [1.4, 0.45, 'lean'], [-1.9, 0.5, 'lean']];
    for (const [lx, lz, pose] of stand) { const [x, z] = at(lx, lz); slots.push({ x, z, rot: sh.rot + (hash(x, z) - 0.5) * 0.5, pose, who: null }); }
    this.sites.push({ kind: 'bus', id, y: 0.05, x: sh.x, z: sh.z, rot: sh.rot, fx, fz, rx, rz, slots, people: [], want: this.count(sh.x, sh.z, true), next: 0, token: -1, boardIn: 0 });
  }
  addTram(p: TramPlatform, id: number): void {
    const fx = Math.sin(p.rot), fz = Math.cos(p.rot), rx = Math.cos(p.rot), rz = -Math.sin(p.rot);
    const at = (lx: number, lz: number): [number, number] => [p.x + rx * lx + fx * lz, p.z + rz * lx + fz * lz];
    const slots: Slot[] = [];
    const stand: [number, number, Pose][] = [[-4.6, 0.3, 'phone'], [-2.0, 0.62, 'stand'], [0.5, 0.65, 'phone'], [2.3, 0.6, 'lean'], [4.6, 0.3, 'stand'], [-0.7, 0.62, 'stand']];
    for (const [lx, lz, pose] of stand) { const [x, z] = at(lx, lz); slots.push({ x, z, rot: p.rot + (hash(x, z) - 0.5) * 0.6, pose, who: null }); }
    this.sites.push({ kind: 'tram', id, y: 0.3, x: p.x, z: p.z, rot: p.rot, fx, fz, rx, rz, slots, people: [], want: this.count(p.x, p.z, false), next: 0, token: -1, boardIn: 0 });
  }

  /** Everybody waits where they belong: the first fill of a stop. */
  fill(): void { for (const s of this.sites) for (let i = 0; i < s.want; i++) this.addPerson(s, 'idle'); }
  private newPerson(s: Site, sit: boolean): Person {
    const g = makePerson(false, sit ? { sit: true } : null); this.host.add(g); g.rotation.order = 'YXZ';
    const p: Person = { y: s.y, g, mode: 'idle', pose: 'stand', slot: null, tx: 0, tz: 0, after: 'idle', delay: 0, ph: this.rnd() * 6, fade: 1, sw: this.rnd() * 6, spd: WALK * (0.85 + this.rnd() * 0.3) };
    g.userData.u.uAmp.value = 0; g.userData.u.uPhase.value = 0; this.all.add(p); s.people.push(p); return p;
  }
  /** A new person with a free slot: the bench first for about half of the people (a sitting figure has its own mesh), then standing places. */
  private addPerson(s: Site, mode: Mode): Person | null {
    const benches = s.slots.filter((q) => !q.who && q.pose === 'sit'), free = s.slots.filter((q) => !q.who && q.pose !== 'sit');
    const slot = mode === 'idle' && benches.length && (this.rnd() < 0.5 || !free.length) ? benches[0] : free.length ? free[Math.floor(this.rnd() * free.length)] : null;
    if (!slot) return null;
    const p = this.newPerson(s, slot.pose === 'sit'); slot.who = p; p.slot = slot; p.pose = slot.pose;
    if (mode === 'idle') this.place(p); else { p.mode = mode; p.tx = slot.x; p.tz = slot.z; }
    return p;
  }
  private drop(p: Person): void {
    this.all.delete(p); const g = p.g; g.removeFromParent(); g.userData.body.geometry.dispose(); g.userData.body.material.dispose();
    for (const s of this.sites) { const i = s.people.indexOf(p); if (i >= 0) s.people.splice(i, 1); if (p.slot && p.slot.who === p) p.slot.who = null; }
  }
  private place(p: Person): void {
    const q = p.slot as Slot; p.mode = 'idle'; p.g.position.set(q.x, p.y + (q.pose === 'sit' ? SIT_DROP : 0), q.z); p.g.rotation.set(0, q.rot, 0);
    p.g.userData.u.uAmp.value = 0; p.g.scale.setScalar(1.25);
  }

  clear(): void { for (const p of [...this.all]) this.drop(p); this.sites.length = 0; }

  /** `doors(site, now)`: the open doors of the vehicles standing at the stop (world x, z; `token` is the same for one stop of one vehicle; `t` seconds since it stopped). */
  update(dt: number, raining: boolean, doors: (s: Site, now: number) => { x: number; z: number; token: number; t: number }[]): void {
    this.clock += dt;
    for (const s of this.sites) {
      if (!this.host.parent) continue;
      const d = doors(s, this.clock);
      // a vehicle with open doors: the first time we see it, decide who gets on and who gets off
      for (const v of d) {
        if (v.token !== s.token && v.t >= 1.0) {
          s.token = v.token;
          const waiting = s.people.filter((p) => p.mode === 'idle' && p.slot), n = Math.min(Math.max(1, waiting.length - 1), 1 + Math.floor(this.rnd() * 3));       // one or two or three get on, somebody stays
          // the boarders: the ones nearest the door first
          waiting.sort((a, b) => Math.hypot(a.g.position.x - v.x, a.g.position.z - v.z) - Math.hypot(b.g.position.x - v.x, b.g.position.z - v.z));
          for (let i = 0; i < n; i++) { const p = waiting[i]; if (p.slot) { p.slot.who = null; p.slot = null; } p.mode = 'board'; p.tx = v.x; p.tz = v.z; p.delay = 0.3 + i * 0.7 + this.rnd() * 0.3; }
          const off = Math.floor(this.rnd() * 3.4);                                  // 0-3 get off
          for (let i = 0; i < off && this.all.size < 90; i++) {
            const p = this.newPerson(s, false); p.mode = 'leave'; p.delay = 0.4 + i * 0.8; p.g.visible = false; p.g.position.set(v.x, s.y, v.z); p.g.scale.setScalar(0.01);
            const side = this.rnd() < 0.5 ? -1 : 1, len = 7 + this.rnd() * 6;
            p.tx = s.x + s.rx * side * len + s.fx * (0.4 + this.rnd() * 0.5); p.tz = s.z + s.rz * side * len + s.fz * (0.4 + this.rnd() * 0.5);
            p.sw = v.x; p.ph = v.z;                                                  // (reused: the door point to start from)
          }
          s.next = this.clock + 4 + this.rnd() * 5;
        }
      }
      // new people come along the pavement while there is room
      const present = s.people.filter((p) => p.mode === 'idle' || p.mode === 'arrive' || p.mode === 'walk').length;
      if (present < s.want && this.clock >= s.next && !d.length) {
        const side = this.rnd() < 0.5 ? -1 : 1, len = 9 + this.rnd() * 5, p = this.addPerson(s, 'arrive');
        if (p) { p.g.position.set(s.x + s.rx * side * len + s.fx * 0.4, s.y, s.z + s.rz * side * len + s.fz * 0.4); p.g.scale.setScalar(0.01); p.fade = 0; }
        s.next = this.clock + 3 + this.rnd() * 5;
      }
      for (const p of [...s.people]) this.step(s, p, dt, raining);
    }
  }
  private step(s: Site, p: Person, dt: number, raining: boolean): void {
    const g = p.g, u = g.userData.u;
    if (p.delay > 0) { p.delay -= dt; if (p.mode === 'leave' && p.delay <= 0) { g.visible = true; g.position.set(p.sw, p.y, p.ph); p.fade = 0; } else return; }
    if (p.mode === 'idle') {
      p.ph += dt; const q = p.slot; if (!q) return;
      const lean = p.pose === 'phone' ? 0.22 : p.pose === 'lean' ? -0.1 : 0, sway = p.pose === 'sit' ? 0 : Math.sin(p.ph * 0.6 + p.sw) * 0.03;
      g.rotation.set(lean + (p.pose === 'phone' ? Math.sin(p.ph * 0.9) * 0.02 : 0), q.rot + (p.pose === 'phone' ? 0 : Math.sin(p.ph * 0.25 + p.sw) * 0.08), p.pose === 'lean' ? 0.08 : sway);
      g.position.y = p.y + (p.pose === 'sit' ? SIT_DROP : 0); u.uAmp.value = 0;
      const umb = raining && p.pose !== 'sit'; g.userData.umbrella.visible = umb; u.uRaise.value = umb ? 1 : 0;
      return;
    }
    // a person on the move: grow in at the start, walk, shrink away at the door or the end of the pavement
    if (p.fade < 1 && p.mode !== 'fade') { p.fade = Math.min(1, p.fade + dt * 3); g.scale.setScalar(1.25 * Math.max(0.01, p.fade)); }
    if (p.mode === 'fade') { p.fade -= dt * 3; g.scale.setScalar(1.25 * Math.max(0.01, p.fade)); if (p.fade <= 0) this.drop(p); return; }
    const dx = p.tx - g.position.x, dz = p.tz - g.position.z, dist = Math.hypot(dx, dz), step = p.spd * dt;
    p.ph += dt * 8; u.uPhase.value = p.ph; u.uAmp.value = g.userData.baseAmp * 0.6; g.userData.umbrella.visible = raining; u.uRaise.value = raining ? 1 : 0;
    if (dist <= step + 0.05) {
      g.position.x = p.tx; g.position.z = p.tz;
      if (p.mode === 'board' || p.mode === 'leave') { p.mode = 'fade'; p.fade = 1; return; }
      if (p.mode === 'arrive') { if (p.slot) this.place(p); }
      return;
    }
    const k = step / dist; g.position.x += dx * k; g.position.z += dz * k; g.position.y = p.y + Math.abs(Math.sin(p.ph)) * 0.05;
    g.rotation.set(0, Math.atan2(dx, dz), 0);
    if (p.mode === 'leave' && p.fade >= 1 && !p.slot) { /* walks on to the end of the pavement, then fades */ }
  }
}

// ── the stops of the scene in view ──
export const StopLife: {
  scene: StopLifeScene | null;
  use(host: THREE.Object3D | null, shelters: BusShelter[], tram: TramLine | null | undefined): void;
  update(dt: number, raining: boolean): void;
} = {
  scene: null,
  use(host, shelters, tram) {
    this.scene?.clear(); this.scene = null;
    if (!host) return;
    const sc = new StopLifeScene(host);
    shelters.forEach((sh, i) => sc.addBus(sh, i));
    tram?.platforms.forEach((p, i) => sc.addTram(p, i));
    sc.fill(); this.scene = sc;
  },
  update(dt, raining) {
    const sc = this.scene; if (!sc || dt <= 0) return;
    const line = Trams.line, buses = traffic.dwelling(), still = line?.stopped() ?? [];
    sc.update(dt, raining, (s, now) => {
      if (s.kind === 'bus') return buses.filter((b) => b.stop === s.id).map((b) => ({ x: b.x, z: b.z, token: Math.round((now - b.t) * 2), t: b.t }));
      // a tram section whose middle is within 6.5 m of the platform: the door on the platform side
      const out: { x: number; z: number; token: number; t: number }[] = [];
      for (const q of still) {
        if (Math.hypot(q.x - s.x, q.z - s.z) > 6.5) continue;
        const nx = -q.hz, nz = q.hx, side = (s.x - q.x) * nx + (s.z - q.z) * nz > 0 ? 1 : -1;
        out.push({ x: q.x + nx * side * 1.45, z: q.z + nz * side * 1.45, token: Math.round((now - q.t) * 2), t: q.t });
      }
      return out;
    });
  },
};
