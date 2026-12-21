// The New Year fireworks of the Christmas finale (S0006 14, rebuilt in S0017 02). The show is planned once along the finale camera path
// (js/core/fireworks.ts); every particle (rocket head, its trail, the flash and the sparks) is one point with a fixed start, velocity and time, and
// the vertex shader moves it for the time uniform: one Points object, one draw call, nothing rewritten per frame. Exists only for the finale.
import * as THREE from 'three';
import { CHRISTMAS } from './config.js';
import { planShow, burstSize, sparkVelocity, sparkAt, litAt, framedAt, KINDS, type CameraPath, type Show } from './core/fireworks.js';
import { Sfx } from './audio.js';

const VERT = /* glsl */`
uniform float uTime, uScale, uSize, uRise, uFlash;
uniform vec4 uKind[4];        // per kind: life, drag, gravity, crackle (1)
attribute vec3 aVel;          // spark: start velocity; rocket: (0, ground y, 0)
attribute vec4 aT;            // t0, kind, role (0 spark, 1 rocket or trail, 2 flash), lag (trail) or seed (spark)
attribute vec3 aCol;
varying vec3 vCol; varying float vA;
void main() {
  float age = uTime - aT.x, role = aT.z, a = 0.0, sz = 1.0; int k = int(aT.y + 0.5);
  vec4 K = uKind[k]; vec3 p = position; vCol = aCol;
  if (role < 0.5) {
    if (age >= 0.0 && age <= K.x) {
      float run = (1.0 - exp(-K.y * age)) / K.y, u = age / K.x;
      p += aVel * run; p.y -= K.z * age * age * 0.5;
      a = pow(1.0 - u, k == 2 ? 0.7 : 1.3) * min(1.0, age / 0.08);
      if (K.w > 0.5 && u > 0.42) {                                          // crackle: the sparks burst into white flickers
        a *= 1.9 * step(0.55, fract(sin(floor(uTime * 24.0) * 1.7 + aT.w * 91.7) * 43758.5)); vCol = vec3(1.0, 0.95, 0.8); sz = 0.75;
      } else if (u > 0.55) a *= 0.6 + 0.4 * sin(age * 26.0 + aT.w * 7.0);  // sparkle as they fade
      if (k == 2) vCol = mix(aCol, vec3(1.0, 0.45, 0.12), u);              // willow: gold sinking to ember
    }
  } else if (role < 1.5) {
    float u = 1.0 + (age - aT.w) / uRise;                                   // the trail point follows the head aT.w seconds later
    if (u > 0.0 && u < 1.0) {
      float e = 1.0 - (1.0 - u) * (1.0 - u);
      p = vec3(position.x + sin(u * 9.0 + aT.x) * 1.5 * (1.0 - u), mix(aVel.y, position.y, e), position.z);
      a = aT.w > 0.0 ? (1.0 - aT.w * 7.0) * 0.55 : 1.0; sz = aT.w > 0.0 ? 0.55 : 0.9;
    }
  } else if (age >= 0.0 && age < uFlash) { a = 1.0 - age / uFlash; sz = 10.0; }
  vA = max(a, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = vA > 0.001 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = vA > 0.001 ? uSize * sz * uScale / max(1.0, -mv.z) : 0.0;
}`;
const FRAG = /* glsl */`
uniform float uOpacity, uGain;
varying vec3 vCol; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0, f = clamp(1.0 - d, 0.0, 1.0);
  f = f * f * (0.6 + 0.4 * f);
  gl_FragColor = vec4(mix(vCol, vec3(1.0), f * f * f * 0.3) * uGain, f * vA * uOpacity);   // a white-hot core, the colour round it
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Fireworks {
  readonly points: THREE.Points;
  readonly show: Show;
  private geo = new THREE.BufferGeometry(); private mat: THREE.ShaderMaterial; private heard = 0;
  /** The show along the finale `path` (camera poses in the scene frame); `ground` gives the ground height there; `quality` the particle budget. */
  constructor(private scene: THREE.Scene, path: CameraPath, ground: (x: number, z: number) => number, quality: string) {
    const F = CHRISTMAS.fireworks, show = this.show = planShow(path, ground, quality), k = burstSize(show), n = show.bursts.length * k;
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), tt = new Float32Array(n * 4), col = new Float32Array(n * 3);
    let j = 0;
    const put = (at: number[], v: number[], t0: number, kind: number, role: number, w: number, c: number[]): void => {
      pos.set(at, j * 3); vel.set(v, j * 3); tt.set([t0, kind, role, w], j * 4); col.set(c, j * 3); j++;
    };
    for (const b of show.bursts) {
      const ki = KINDS.indexOf(b.kind), warm = [1, 0.85, 0.55];
      for (let i = 0; i <= show.trail; i++) put(b.at, [0, b.ground, 0], b.t0, ki, 1, i * 0.035, warm);   // head (lag 0) and trail
      put(b.at, [0, 0, 0], b.t0, ki, 2, 0, [1, 0.9, 0.75]);                                             // the flash as it opens
      for (let i = 0; i < show.sparks; i++) put(b.at, sparkVelocity(b, i, show.sparks), b.t0, ki, 0, (i * 0.618) % 1, i % 2 ? b.col2 : b.col);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
    this.geo.setAttribute('aT', new THREE.BufferAttribute(tt, 4));
    this.geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    const kinds = KINDS.map((id) => { const K = F.kinds[id]; return new THREE.Vector4(K.life, K.drag, K.gravity, id === 'crackle' ? 1 : 0); });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 360 }, uSize: { value: F.size * (quality === 'low' ? F.lowLook.size : 1) }, uRise: { value: F.rise }, uFlash: { value: F.flash }, uKind: { value: kinds }, uOpacity: { value: 1 }, uGain: { value: F.gain * (quality === 'low' ? F.lowLook.gain : 1) } },
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.name = 'fireworks'; this.points.frustumCulled = false; this.points.renderOrder = 20;
    const buf = new THREE.Vector2();
    this.points.onBeforeRender = (r) => { r.getDrawingBufferSize(buf); this.mat.uniforms.uScale.value = buf.y / 2; };
    // for checks: burst times, sparks alive and the middle of the lit sparks at a time
    this.points.userData.times = show.bursts.map((b) => b.t0);
    this.points.userData.lit = (t: number): number => litAt(show, t);
    this.points.userData.framed = (t: number): number => framedAt(show, path, t);   // shells open in the camera's frame
    this.points.userData.middle = (t: number): number[] | null => {
      let x = 0, y = 0, z = 0, m = 0;
      for (const b of show.bursts) for (let i = 0; i < show.sparks; i += 8) { const s = sparkAt(b, sparkVelocity(b, i, show.sparks), t); if (s && s.a > 0.3) { x += s.p[0]; y += s.p[1]; z += s.p[2]; m++; } }
      return m ? [x / m, y / m, z / m] : null;
    };
    scene.add(this.points);
    this.update(0);
  }
  /** The show at `t` seconds into the finale; `cam` (the camera position) times the sound of each shell. */
  update(t: number, dur = Infinity, cam?: THREE.Vector3): void {
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uOpacity.value = Math.min(1, t / 1.5, Math.max(0, (dur - t) / 1.2));   // fades in over 1.5 s and out over the last 1.2 s
    const bs = this.show.bursts;
    if (t < (bs[this.heard - 1]?.t0 ?? -1)) this.heard = 0;                                 // the time jumped back (checks)
    while (this.heard < bs.length && bs[this.heard].t0 <= t) {
      const b = bs[this.heard++];
      if (cam && t - b.t0 < 0.3) Sfx.firework(Math.hypot(b.at[0] - cam.x, b.at[1] - cam.y, b.at[2] - cam.z), b.kind === 'crackle');
    }
  }
  /** Burst times, for checks. */
  get times(): number[] { return this.show.bursts.map((b) => b.t0); }
  dispose(): void { this.scene.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}
