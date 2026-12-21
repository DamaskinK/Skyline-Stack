// The festive snowfall of Christmas Kosice (S0017 03): big soft flakes round the camera in the menu, on the plots, in the flights and the finale.
// A look only, never weather: no friction, no wind on the tower. One Points object; each flake is a fixed seed and the vertex shader moves it and
// wraps it into a box round the camera, so nothing is written per frame. How hard it falls: `festiveSnow` (js/core/christmas.ts).
import * as THREE from 'three';
import { CHRISTMAS } from './config.js';
import { settings } from './settings.js';
import { scene } from './world.js';
import { festiveSnow } from './core/christmas.js';

const VERT = /* glsl */`
uniform vec3 uCam; uniform float uTime, uBox, uFall, uDrift, uSize, uScale, uAmt;
attribute vec4 aSeed;                      // xyz: place in the box (0..1), w: speed and sway phase (0..1)
varying float vA;
void main() {
  vec3 p = aSeed.xyz * uBox;
  float t = uTime * (0.7 + 0.6 * aSeed.w);
  p.y -= t * uFall;
  p.x += sin(t * 0.9 + aSeed.w * 40.0) * uDrift + t * 0.35;
  p.z += cos(t * 0.7 + aSeed.w * 31.0) * uDrift;
  vec3 h = vec3(uBox * 0.5);
  p = mod(p - uCam + h, uBox) + uCam - h;  // wrapped into the box round the camera
  vec3 e = (h - abs(p - uCam)) / h;        // 0 at the box face: fade there, so the wrap is never seen
  float edge = clamp(min(min(e.x, e.y), e.z) * 5.0, 0.0, 1.0);
  vA = aSeed.w < uAmt ? edge : 0.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = vA > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = vA > 0.0 ? clamp(uSize * uScale / max(0.5, -mv.z), 1.0, 20.0) : 0.0;
}`;
const FRAG = /* glsl */`
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0, f = clamp(1.0 - d * d, 0.0, 1.0);
  gl_FragColor = vec4(vec3(0.94, 0.96, 1.0), f * vA * 0.85);
  #include <colorspace_fragment>
}`;

let pts: THREE.Points | null = null, mat: THREE.ShaderMaterial | null = null;
function build(): void {
  const F = CHRISTMAS.snowfall, n = F.flakes[settings.quality] ?? F.flakes.high, seed = new Float32Array(n * 4);
  let a = 0x2f6b1d;   // a fixed sequence: the same flakes every time
  const r = (): number => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  for (let i = 0; i < n * 4; i++) seed[i] = r();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uBox: { value: F.box }, uFall: { value: F.fall }, uDrift: { value: F.drift }, uSize: { value: F.size }, uScale: { value: 360 }, uAmt: { value: 0 } },
  });
  pts = new THREE.Points(geo, mat); pts.name = 'xmas-snowfall'; pts.frustumCulled = false; pts.renderOrder = 19;
  const buf = new THREE.Vector2();
  pts.onBeforeRender = (rr) => { rr.getDrawingBufferSize(buf); (mat as THREE.ShaderMaterial).uniforms.uScale.value = buf.y / 2; };
  scene.add(pts);
}

/** Per frame: the snowfall round `cam` while Christmas Kosice is on (`xmas`), as hard as `festiveSnow` says for the weather `look`. */
export function updateXmasSnow(xmas: boolean, look: { rainAmt: number; snowAmt: number }, cam: THREE.Vector3, clock: number): void {
  const amt = festiveSnow(xmas, look);
  if (amt <= 0.01) { if (pts) pts.visible = false; return; }
  if (!pts) build();
  const u = (mat as THREE.ShaderMaterial).uniforms;
  (pts as THREE.Points).visible = true; u.uCam.value.copy(cam); u.uTime.value = clock; u.uAmt.value = amt;
}
