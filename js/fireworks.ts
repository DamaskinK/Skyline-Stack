// Fireworks over the city in the finale of the Christmas version (S0006 14). One Points object with a fixed number of particles (bursts x sparks), additive and
// unlit, rewritten each frame from the pure function of time in js/core/fireworks.ts. It exists only for the finale and is removed (and freed) with it.
import * as THREE from 'three';
import { CHRISTMAS } from './config.js';
import { planBursts, fillBurst, burstSize, burstLive } from './core/fireworks.js';
import type { Burst } from './core/fireworks.js';

function sprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.7)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Fireworks {
  readonly points: THREE.Points;
  private bursts: Burst[];
  private pos: Float32Array; private col: Float32Array;
  private geo = new THREE.BufferGeometry(); private mat: THREE.PointsMaterial;
  constructor(private scene: THREE.Scene, cx: number, cz: number, groundY: number) {
    this.bursts = planBursts(cx, cz, groundY);
    const n = this.bursts.length * burstSize();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.PointsMaterial({ size: CHRISTMAS.fireworks.size, map: sprite(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, fog: false });
    this.points = new THREE.Points(this.geo, this.mat); this.points.name = 'fireworks'; this.points.frustumCulled = false; this.points.renderOrder = 20; this.points.userData.times = this.bursts.map((b) => b.t0);
    scene.add(this.points);
    this.update(0);
  }
  /** Sets every spark for time `t` seconds into the finale. */
  update(t: number, dur = Infinity): void {
    this.mat.opacity = Math.min(1, t / 1.5, Math.max(0, (dur - t) / 2));   // the show fades in over 1.5 s and out over the last 2 s of the flight (S0010 03)
    const k = burstSize();
    this.bursts.forEach((b, i) => { if (burstLive(b, t)) fillBurst(b, t, this.pos, this.col, i * k); else { this.pos.fill(0, i * k * 3, (i + 1) * k * 3); this.col.fill(0, i * k * 3, (i + 1) * k * 3); } });
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
  /** Burst times, for checks. */
  get times(): number[] { return this.bursts.map((b) => b.t0); }
  dispose(): void { this.scene.remove(this.points); this.geo.dispose(); this.mat.map?.dispose(); this.mat.dispose(); }
}
