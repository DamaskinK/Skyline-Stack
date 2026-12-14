// People at the bus and tram stops (S0005 09 / S0006 37): 2-6 wait at every stop (standing, looking at a phone, leaning, sitting on the bench of the shelter),
// and when a bus or a tram stops cleanly at the platform with its doors open, passengers get off FIRST, then waiting people get on (8-15 s dwell),
// and arriving/leaving passengers follow real sidewalks & crossings (js/core/stop-life.ts) at the ground/platform height.
import * as THREE from 'three';
import { traffic } from './world.js';
import { makePerson, SIT_DROP, People } from './fx.js';
import { settings } from './settings.js';
import { Trams } from './trams.js';
import type { TramLine, TramPlatform } from './trams.js';
import type { Plan } from './core/placement.js';
import { buildStopPaths, DOOR_OPEN_AT, planStopVisit, type Pt } from './core/stop-life.js';
import { riding } from './passengers.js';
import { capOf } from './core/passengers.js';
import { footY as walkFootY } from './core/walk-height.js';

export interface BusShelter { x: number; z: number; rot: number }
export type { TramPlatform };
type Pose = 'stand' | 'phone' | 'lean' | 'sit';
interface Slot { x: number; z: number; rot: number; pose: Pose; who: Person | null }
type Mode = 'idle' | 'board' | 'leave' | 'arrive' | 'fade';
interface Person {
  y: number; g: THREE.Group; mode: Mode; pose: Pose; slot: Slot | null;
  pts: Pt[]; pi: number; delay: number; ph: number; fade: number; sw: number; spd: number; doorX: number; doorZ: number;
}
interface Site {
  kind: 'bus' | 'tram'; id: number; y: number; x: number; z: number; rot: number; fx: number; fz: number; rx: number; rz: number;
  w: number; len: number; slots: Slot[]; people: Person[]; want: number; next: number; token: number; paths: Pt[][];
}

const WALK = 1.35;                                              // m/s
const BY_QUALITY: Record<string, number> = { low: 3, medium: 5, high: 6 };
const hash = (a: number, b: number): number => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export class StopLifeScene {
  readonly sites: Site[] = [];
  private seed = 1; private clock = 0; private all = new Set<Person>();
  constructor(private host: THREE.Object3D, private plan: Plan | null = null) {}
  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  /** How many people wait at the stop: 2-6 by a hash of the place, capped by the quality preset (Low: 3). */
  private count(x: number, z: number, hasBench: boolean): number { return Math.min(BY_QUALITY[settings.quality] ?? 6, 2 + Math.floor(hash(x, z) * (hasBench ? 5 : 4))); }

  addBus(sh: BusShelter, id: number): void {
    const fx = Math.sin(sh.rot), fz = Math.cos(sh.rot), rx = Math.cos(sh.rot), rz = -Math.sin(sh.rot);
    const at = (lx: number, lz: number): [number, number] => [sh.x + rx * lx + fx * lz, sh.z + rz * lx + fz * lz];
    const slots: Slot[] = [];
    for (const lx of [-0.9, 0.0, 0.8]) { const [x, z] = at(lx, -0.36); slots.push({ x, z, rot: sh.rot, pose: 'sit', who: null }); }
    const stand: [number, number, Pose][] = [[-1.0, 0.25, 'phone'], [0.2, 0.3, 'stand'], [1.1, 0.2, 'phone'], [-2.5, 0.3, 'stand'], [1.4, 0.45, 'lean'], [-1.9, 0.5, 'lean']];
    for (const [lx, lz, pose] of stand) { const [x, z] = at(lx, lz); slots.push({ x, z, rot: sh.rot + (hash(x, z) - 0.5) * 0.5, pose, who: null }); }
    const paths = buildStopPaths(this.plan, { kind: 'bus', x: sh.x, z: sh.z, rot: sh.rot });
    this.sites.push({ kind: 'bus', id, y: 0.05, x: sh.x, z: sh.z, rot: sh.rot, fx, fz, rx, rz, w: 2.0, len: 6, slots, people: [], want: this.count(sh.x, sh.z, true), next: 0, token: -1, paths });
  }
  addTram(p: TramPlatform, id: number): void {
    const fx = Math.sin(p.rot), fz = Math.cos(p.rot), rx = Math.cos(p.rot), rz = -Math.sin(p.rot);
    const w = p.w ?? 2.2, len = p.len ?? 14, maxZ = Math.max(0.15, w / 2 - 0.38);
    const at = (lx: number, lz: number): [number, number] => [p.x + rx * lx + fx * Math.max(-maxZ, Math.min(maxZ, lz)), p.z + rz * lx + fz * Math.max(-maxZ, Math.min(maxZ, lz))];
    const slots: Slot[] = [];
    const stand: [number, number, Pose][] = [[-4.6, 0.1, 'phone'], [-2.0, 0.3, 'stand'], [0.5, 0.3, 'phone'], [2.3, 0.25, 'lean'], [4.6, 0.1, 'stand'], [-0.7, 0.28, 'stand']];
    for (const [lx, lz, pose] of stand) { const [x, z] = at(lx, lz); slots.push({ x, z, rot: p.rot + (hash(x, z) - 0.5) * 0.5, pose, who: null }); }
    const paths = buildStopPaths(this.plan, { kind: 'tram', x: p.x, z: p.z, rot: p.rot, w, len });
    this.sites.push({ kind: 'tram', id, y: 0.3, x: p.x, z: p.z, rot: p.rot, fx, fz, rx, rz, w, len, slots, people: [], want: this.count(p.x, p.z, false), next: 0, token: -1, paths });
  }

  /** Ground/platform height under a person at `(x, z)` at stop `s`. Smoothly ramps across tram platform ends onto sidewalks. */
  private footY(s: Site, x: number, z: number): number {
    const base = walkFootY(People.heights, x, z, 0.05);
    if (s.kind !== 'tram') return base;
    const dx = x - s.x, dz = z - s.z, along = Math.abs(dx * s.rx + dz * s.rz), across = Math.abs(dx * s.fx + dz * s.fz);
    if (across > s.w / 2 + 0.15) return base;
    const endStart = s.len / 2 - 1.1, endFull = s.len / 2 + 0.3;
    if (along <= endStart) return s.y;
    if (along >= endFull) return base;
    const u = (along - endStart) / (endFull - endStart);
    return s.y + (base - s.y) * u;
  }

  /** Everybody waits where they belong: the first fill of a stop. */
  fill(): void { for (const s of this.sites) for (let i = 0; i < s.want; i++) this.addPerson(s, 'idle'); }
  private newPerson(s: Site, sit: boolean): Person {
    const g = makePerson(false, sit ? { sit: true } : null); this.host.add(g); g.rotation.order = 'YXZ';
    const p: Person = { y: s.y, g, mode: 'idle', pose: 'stand', slot: null, pts: [], pi: 0, delay: 0, ph: this.rnd() * 6, fade: 1, sw: this.rnd() * 6, spd: WALK * (0.85 + this.rnd() * 0.3), doorX: s.x, doorZ: s.z };
    g.userData.u.uAmp.value = 0; g.userData.u.uPhase.value = 0; this.all.add(p); s.people.push(p); return p;
  }
  private addPerson(s: Site, mode: Mode): Person | null {
    const benches = s.slots.filter((q) => !q.who && q.pose === 'sit'), free = s.slots.filter((q) => !q.who && q.pose !== 'sit');
    const slot = mode === 'idle' && benches.length && (this.rnd() < 0.5 || !free.length) ? benches[0] : free.length ? free[Math.floor(this.rnd() * free.length)] : null;
    if (!slot) return null;
    const p = this.newPerson(s, slot.pose === 'sit'); slot.who = p; p.slot = slot; p.pose = slot.pose;
    if (mode === 'idle') this.place(s, p); else { p.mode = mode; }
    return p;
  }
  private drop(p: Person): void {
    this.all.delete(p); const g = p.g; g.removeFromParent(); g.userData.body.geometry.dispose(); g.userData.body.material.dispose();
    for (const s of this.sites) { const i = s.people.indexOf(p); if (i >= 0) s.people.splice(i, 1); if (p.slot && p.slot.who === p) p.slot.who = null; }
  }
  private place(s: Site, p: Person): void {
    const q = p.slot as Slot; p.mode = 'idle'; p.pts = []; p.pi = 0;
    const fy = this.footY(s, q.x, q.z);
    p.g.position.set(q.x, fy + (q.pose === 'sit' ? SIT_DROP : 0), q.z); p.g.rotation.set(0, q.rot, 0);
    p.g.userData.u.uAmp.value = 0; p.g.scale.setScalar(1.25);
  }

  clear(): void { for (const p of [...this.all]) this.drop(p); this.sites.length = 0; }

  /** Clamp target point onto the safe half of the platform/apron beside a door. */
  private doorApproach(s: Site, dx: number, dz: number): Pt {
    if (s.kind !== 'tram') return [dx, dz];
    const ux = dx - s.x, uz = dz - s.z, lx = Math.max(-s.len / 2 + 0.6, Math.min(s.len / 2 - 0.6, ux * s.rx + uz * s.rz));
    const maxOff = Math.max(0.1, s.w / 2 - 0.3);
    const lz = Math.max(-maxOff, Math.min(maxOff, ux * s.fx + uz * s.fz));
    return [s.x + s.rx * lx + s.fx * lz, s.z + s.rz * lx + s.fz * lz];
  }

  /** `doors(site)`: the open doors of vehicles cleanly stopped at the stop (doors open -> people get off first -> waiting people get on). */
  update(dt: number, raining: boolean, doors: (s: Site) => { x: number; z: number; token: number; t: number; key: string; cap: number }[]): void {
    this.clock += dt;
    for (const s of this.sites) {
      if (!this.host.parent) continue;
      const d = doors(s);
      for (const v of d) {
        if (v.token !== s.token && v.t >= DOOR_OPEN_AT) {
          s.token = v.token;
          const waiting = s.people.filter((p) => p.mode === 'idle' && p.slot);
          const standers = waiting.filter((p) => p.pose !== 'sit');
          const availBoard = standers.length > 0 ? standers : waiting;
          const offCount = Math.min(3, 1 + Math.floor(this.rnd() * 2.6), riding.count(v.key, v.cap));     // 1-3 get off FIRST (S0007 08: no more than ride in it)
          const boardCount = Math.min(standers.length > 0 ? Math.max(1, standers.length) : Math.max(1, waiting.length - 1), 1 + Math.floor(this.rnd() * 2.5));
          const planV = planStopVisit(offCount, availBoard.length ? boardCount : 0);
          riding.visit(v.key, offCount, Math.min(boardCount, availBoard.length), v.cap);       // (S0007 08: the passengers inside follow)
          const [apX, apZ] = this.doorApproach(s, v.x, v.z);

          for (let i = 0; i < offCount && this.all.size < 90; i++) {
            const p = this.newPerson(s, false); p.mode = 'leave'; p.delay = planV.leaveDelays[i];
            p.g.visible = false; p.doorX = v.x; p.doorZ = v.z; p.g.position.set(v.x, s.y, v.z); p.g.scale.setScalar(0.01);
            const fallbackLeave: Pt[] = [[apX, apZ], [s.x + s.rx * 6, s.z + s.rz * 6]];
            const path = s.paths.length ? s.paths[Math.floor(this.rnd() * s.paths.length)] : fallbackLeave;
            p.pts = [[apX, apZ], ...path]; p.pi = 0;
          }
          availBoard.sort((a, b) => Math.hypot(a.g.position.x - v.x, a.g.position.z - v.z) - Math.hypot(b.g.position.x - v.x, b.g.position.z - v.z));
          for (let i = 0; i < boardCount && i < availBoard.length; i++) {
            const p = availBoard[i]; if (p.slot) { p.slot.who = null; p.slot = null; }
            p.mode = 'board'; p.pts = [[apX, apZ], [v.x, v.z]]; p.pi = 0; p.delay = planV.boardDelays[i];
          }
          s.next = this.clock + 4 + this.rnd() * 5;
        }
      }
      const present = s.people.filter((p) => p.mode === 'idle' || p.mode === 'arrive').length;
      if (present < s.want && this.clock >= s.next && !d.length) {
        const p = this.addPerson(s, 'arrive');
        if (p && p.slot) {
          const fallbackArr: Pt[] = [[s.x + s.rx * 8, s.z + s.rz * 8], [s.x, s.z]];
          const path = s.paths.length ? s.paths[Math.floor(this.rnd() * s.paths.length)] : fallbackArr;
          const rev: Pt[] = path.slice().reverse();
          p.pts = [...rev, [p.slot.x, p.slot.z]]; p.pi = Math.min(1, p.pts.length - 1);
          const [sx, sz] = rev[0];
          p.g.position.set(sx, this.footY(s, sx, sz), sz); p.g.scale.setScalar(0.01); p.fade = 0;
        }
        s.next = this.clock + 3 + this.rnd() * 5;
      }
      for (const p of [...s.people]) this.step(s, p, dt, raining);
    }
  }

  private step(s: Site, p: Person, dt: number, raining: boolean): void {
    const g = p.g, u = g.userData.u;
    if (p.delay > 0) {
      p.delay -= dt;
      if (p.mode === 'leave' && p.delay <= 0) {
        g.visible = true; g.position.set(p.doorX, this.footY(s, p.doorX, p.doorZ), p.doorZ); p.fade = 0.7;
      } else {
        if (p.mode === 'board' && p.slot === null) {
          p.ph += dt; u.uAmp.value = 0;
          g.position.y = this.footY(s, g.position.x, g.position.z);
        }
        return;
      }
    }
    if (p.mode === 'idle') {
      p.ph += dt; const q = p.slot; if (!q) return;
      const lean = p.pose === 'phone' ? 0.22 : p.pose === 'lean' ? -0.1 : 0, sway = p.pose === 'sit' ? 0 : Math.sin(p.ph * 0.6 + p.sw) * 0.03;
      g.rotation.set(lean + (p.pose === 'phone' ? Math.sin(p.ph * 0.9) * 0.02 : 0), q.rot + (p.pose === 'phone' ? 0 : Math.sin(p.ph * 0.25 + p.sw) * 0.08), p.pose === 'lean' ? 0.08 : sway);
      g.position.y = this.footY(s, q.x, q.z) + (p.pose === 'sit' ? SIT_DROP : 0); u.uAmp.value = 0;
      const umb = raining && p.pose !== 'sit'; g.userData.umbrella.visible = umb; u.uRaise.value = umb ? 1 : 0;
      return;
    }
    if (p.fade < 1 && p.mode !== 'fade') { p.fade = Math.min(1, p.fade + dt * 3); g.scale.setScalar(1.25 * Math.max(0.01, p.fade)); }
    if (p.mode === 'fade') { p.fade -= dt * 3; g.scale.setScalar(1.25 * Math.max(0.01, p.fade)); if (p.fade <= 0) this.drop(p); return; }
    const target = p.pts[p.pi] ?? [s.x, s.z];
    const dx = target[0] - g.position.x, dz = target[1] - g.position.z, dist = Math.hypot(dx, dz), step = p.spd * dt;
    p.ph += dt * 8; u.uPhase.value = p.ph; u.uAmp.value = g.userData.baseAmp * 0.6; g.userData.umbrella.visible = raining; u.uRaise.value = raining ? 1 : 0;
    if (dist <= step + 0.06) {
      g.position.x = target[0]; g.position.z = target[1];
      if (p.pi + 1 < p.pts.length) { p.pi++; g.position.y = this.footY(s, g.position.x, g.position.z); return; }
      if (p.mode === 'board' || p.mode === 'leave') { p.mode = 'fade'; p.fade = 1; return; }
      if (p.mode === 'arrive' && p.slot) { this.place(s, p); return; }
      return;
    }
    const k = step / dist; g.position.x += dx * k; g.position.z += dz * k;
    g.position.y = this.footY(s, g.position.x, g.position.z) + Math.abs(Math.sin(p.ph)) * 0.05;
    g.rotation.set(0, Math.atan2(dx, dz), 0);
  }
}

// ── the stops of the scene in view ──
export const StopLife: {
  scene: StopLifeScene | null;
  use(host: THREE.Object3D | null, shelters: BusShelter[], tram: TramLine | null | undefined, plan?: Plan | null): void;
  update(dt: number, raining: boolean): void;
} = {
  scene: null,
  use(host, shelters, tram, plan = null) {
    this.scene?.clear(); this.scene = null;
    if (!host) return;
    const sc = new StopLifeScene(host, plan);
    shelters.forEach((sh, i) => sc.addBus(sh, i));
    tram?.platforms.forEach((p, i) => sc.addTram(p, i));
    sc.fill(); this.scene = sc;
  },
  update(dt, raining) {
    const sc = this.scene; if (!sc || dt <= 0) return;
    const line = Trams.line, buses = traffic.dwelling(), still = line?.stopped() ?? [];
    sc.update(dt, raining, (s) => {
      if (s.kind === 'bus') return buses.filter((b) => b.stop === s.id).map((b) => ({ x: b.x, z: b.z, token: (b.stop + 1) * 10000000 + Math.round(b.dur * 100000), t: b.t, key: b.key, cap: capOf(b.art ? 'bus18' : 'bus12') }));
      const out: { x: number; z: number; token: number; t: number; key: string; cap: number }[] = [];
      for (const q of still) {
        if (!q.atStop || Math.hypot(q.x - s.x, q.z - s.z) > 6.5) continue;
        // pick whichever front-section doorway on the platform side lies nearest the stop centre
        let bestDoor = q.doors[0] ?? [q.x - q.hz * 1.45, q.z + q.hx * 1.45], bestD = Infinity;
        for (const [dx, dz] of q.doors) { const d = Math.hypot(dx - s.x, dz - s.z); if (d < bestD) { bestD = d; bestDoor = [dx, dz]; } }
        out.push({ x: bestDoor[0], z: bestDoor[1], token: q.token, t: q.t, key: q.key, cap: capOf('tram') });
      }
      return out;
    });
  },
};
