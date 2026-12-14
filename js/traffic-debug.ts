// S0007 03: debug overlay of the road-plan traffic (js/core/road-traffic.ts), on with the URL flag `?traffic=debug`: the lanes (blue), the moves through the
// junctions (cyan), the stop lines in their signal colour, and a marker over every car in the colour of what holds it (see STATE_COLOUR).
import * as THREE from 'three';
import type { RoadTraffic, Why } from './core/road-traffic.js';

export const trafficDebugOn = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('traffic') === 'debug';
/** Free road green, a car in front white, a curve yellow, red light red, giving way orange, no room beyond the junction magenta, walkers blue, a tram or bus purple, a bus or tram at its halt cyan, a parked car grey. */
export const STATE_COLOUR: Record<Why, number> = { free: 0x22cc44, follow: 0xffffff, curve: 0xffdd22, red: 0xff2222, yield: 0xff8800, room: 0xff22ff, zebra: 0x2288ff, obstacle: 0x8844ff, stop: 0x22ffff, parked: 0x777777 };
const PHASE_COLOUR = [0x22ee44, 0xffbb00, 0xff2222];

export interface TrafficDebug { group: THREE.Group; update(alpha: number): void; dispose(): void }
export function makeTrafficDebug(sim: RoadTraffic): TrafficDebug {
  const group = new THREE.Group(); group.name = 'traffic-debug';
  const lanes: number[] = [], moves: number[] = [];
  for (const s of sim.net.segs) {
    if (!s.live) continue;
    const out = s.move ? moves : lanes;
    for (let i = 0; i + 3 < s.p.length; i += 2) out.push(s.p[i], 0.35, s.p[i + 1], s.p[i + 2], 0.35, s.p[i + 3]);
  }
  const seg = (pos: number[], colour: number): THREE.LineSegments => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.8 })); l.renderOrder = 999; l.frustumCulled = false; return l;
  };
  group.add(seg(lanes, 0x3366ff), seg(moves, 0x22dddd));
  // stop lines: a bar across the lane end, coloured by its phase
  const lines = sim.stopLines(), bar = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 0.3, 0.5), new THREE.MeshBasicMaterial({ depthTest: false }), Math.max(1, lines.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  lines.forEach((l, i) => { q.setFromAxisAngle(up, Math.atan2(l.tx, l.tz)); m.compose(p.set(l.x, 0.5, l.z), q, one); bar.setMatrixAt(i, m); bar.setColorAt(i, col.set(0xffffff)); });
  bar.count = lines.length; bar.renderOrder = 1000; bar.frustumCulled = false;
  // car markers: a cone over every car, coloured by its state
  const cars = new THREE.InstancedMesh(new THREE.ConeGeometry(0.6, 1.4, 6).rotateX(Math.PI), new THREE.MeshBasicMaterial({ depthTest: false }), sim.cars.length);
  cars.renderOrder = 1001; cars.frustumCulled = false; cars.setColorAt(0, col.set(0xffffff));
  group.add(bar, cars);
  const at = { x: 0, z: 0, hx: 0, hz: 1 }, hide = new THREE.Matrix4().makeScale(0, 0, 0);
  return {
    group,
    update(alpha) {
      lines.forEach((l, i) => bar.setColorAt(i, col.set(PHASE_COLOUR[Math.max(0, sim.phase(l.seg))])));
      if (bar.instanceColor) bar.instanceColor.needsUpdate = true;
      sim.cars.forEach((c, i) => {
        if (!c.active) { cars.setMatrixAt(i, hide); return; }
        sim.pose(i, alpha, at); m.makeTranslation(at.x, 3.2, at.z); cars.setMatrixAt(i, m); cars.setColorAt(i, col.set(STATE_COLOUR[c.why]));
      });
      cars.instanceMatrix.needsUpdate = true; if (cars.instanceColor) cars.instanceColor.needsUpdate = true;
    },
    dispose() { group.removeFromParent(); group.traverse((o) => { const x = o as THREE.Mesh; x.geometry?.dispose(); (x.material as THREE.Material | undefined)?.dispose(); }); },
  };
}
