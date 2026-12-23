// The living ground of a near ring (S0006 04): the lawn mesh (CC0 grass texture, noise colour variation, mowed strips, gentle relief) and everything
// that grows or lies on it: tall-grass clumps, wildflowers, shrubs, worn earth, leaf litter. What goes where is decided by the seeded plan of
// js/core/ground-plan.ts; this file only draws it. Everything is instanced: one draw call per kind, and the vertex shader shrinks an instance to
// nothing at its distance limit from the camera (js/config.ts GROUND), so far lawns cost neither fragments nor CPU.
import * as THREE from 'three';
import { GROUND } from './config.js';
import type { GroundPlan, Lawn } from './core/ground-plan.js';
import { hash } from './core/placement.js';
import { windUniform, tickWind } from './vegetation.js';
import { aniso } from './aniso.js';
import { canvas2d, toTex } from './textures.js';
import { settings } from './settings.js';
import { rangeUniform } from './draw-ranges.js';

const TILE = 2.6;                 // metres one tile of the grass texture covers
const loader = new THREE.TextureLoader();
function grassMaps(): { map: THREE.Texture; normalMap: THREE.Texture } {
  const make = (file: string, srgb: boolean): THREE.Texture => {
    const t = loader.load(`assets/textures/${file}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso(); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
  };
  return { map: make('grass_004_col', true), normalMap: make('grass_004_nor_gl', false) };      // ambientCG "Grass 004", CC0, see CREDITS.md
}

// ── the lawn ──
const GLSL_NOISE = `
float lh21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lvn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lh21(i), lh21(i + vec2(1.0, 0.0)), f.x), mix(lh21(i + vec2(0.0, 1.0)), lh21(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
// the colour of a lawn at the world point w: `c` the grass texture there, `lum` the brightness of a second look at it at a wide scale, `mow` how short it is kept (0..1)
const GLSL_LAWN = `
vec3 lawnColour(vec3 c, float lum, vec2 w, float mow) {
  float n1 = lvn(w * 0.045), n2 = lvn(w * 0.17 + 7.1), n3 = lvn(w * 0.9 + 3.3);
  vec3 lush = vec3(0.70, 0.95, 0.66), dry = vec3(1.08, 1.04, 0.80);
  c *= mix(lush, dry, smoothstep(0.28, 0.72, n1)) * (0.82 + 0.36 * n2) * (0.92 + 0.16 * n3) * (0.8 + 0.4 * smoothstep(0.2, 0.62, lum)) * 1.32;
  float ph = dot(w + vec2(lvn(w * 0.03) * 9.0), vec2(0.906, 0.423)) * 3.14159 / 2.2, aa = fwidth(ph);
  float band = smoothstep(-0.3 - aa, 0.3 + aa, sin(ph)) * 2.0 - 1.0;
  c *= 1.0 + mow * 0.15 * band * (1.0 - smoothstep(0.7, 1.8, aa));
  return mix(c, c * vec3(1.06, 0.98, 0.8), (1.0 - mow) * smoothstep(0.45, 0.8, n1) * 0.5);
}
`;
/** Lawn material: the grass texture and its normal map, patches of lusher and drier colour from world-space noise, a second look at the texture at a wide scale
 *  (no visible tiling), mowed strips where the park is kept short. `bias` is the polygon offset of the park layer. */
export function lawnMaterial(bias: number): THREE.MeshStandardMaterial {
  const { map, normalMap } = grassMaps();
  const m = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.7, 0.7), color: 0xffffff, roughness: 1 });
  m.polygonOffset = true; m.polygonOffsetFactor = -bias; m.polygonOffsetUnits = -bias;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aMow;\nvarying float vMow;\nvarying vec2 vLw;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vMow = aMow; vLw = (modelMatrix * vec4(position, 1.0)).xz;`);
    sh.fragmentShader = 'varying float vMow;\nvarying vec2 vLw;\n' + GLSL_NOISE + GLSL_LAWN + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        diffuseColor.rgb = lawnColour(diffuseColor.rgb, dot(texture2D(map, vMapUv * 0.23 + vec2(0.37, 0.11)).rgb, vec3(0.3, 0.5, 0.2)), vLw, vMow);
      }`);
  };
  return m;
}

/** The bare ground under everything (the `urban` layer: yards, wasteland, the tan plain around the barracks): large patches of lighter dry earth and darker damp earth
 *  and fine grain from world-space noise, so a wide flat plane no longer reads as one colour. Where the paved mask says so (S0006 21: squares and pedestrian zones, `pavedField`)
 *  the ground is cobble in the colour and scale of the footways, without any earth tint. Mutates and returns the material. */
export function earthMaterial<M extends THREE.MeshStandardMaterial>(m: M, paved?: { mask: Uint8Array; size: number; half: number; cobble: THREE.Texture; tint: THREE.Color }): M {
  let maskTex: THREE.DataTexture | null = null;
  if (paved) { maskTex = new THREE.DataTexture(paved.mask as Uint8Array<ArrayBuffer>, paved.size, paved.size, THREE.RedFormat, THREE.UnsignedByteType); maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter; maskTex.wrapS = maskTex.wrapT = THREE.ClampToEdgeWrapping; maskTex.needsUpdate = true; }
  m.onBeforeCompile = (sh) => {
    if (paved && maskTex) { sh.uniforms.uPaved = { value: maskTex }; sh.uniforms.uCobble = { value: paved.cobble }; sh.uniforms.uPavedTint = { value: paved.tint }; sh.uniforms.uPavedHalf = { value: paved.half }; }
    sh.vertexShader = 'varying vec2 vEw;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vEw = (modelMatrix * vec4(position, 1.0)).xz;`);
    sh.fragmentShader = (paved ? 'uniform sampler2D uPaved; uniform sampler2D uCobble; uniform vec3 uPavedTint; uniform float uPavedHalf;\n' : '') + 'varying vec2 vEw;\n' + GLSL_NOISE + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        float a = lvn(vEw * 0.021 + 3.7), b = lvn(vEw * 0.09 + 11.3), g = lvn(vEw * 0.7);
        vec3 damp = vec3(0.80, 0.78, 0.74), dry = vec3(1.1, 1.06, 0.95), lush = vec3(0.88, 1.0, 0.8);
        vec3 tint = mix(damp, dry, smoothstep(0.3, 0.7, a));
        tint = mix(tint, lush, smoothstep(0.62, 0.8, b) * 0.55);
        vec3 earth = diffuseColor.rgb * tint * (0.92 + 0.16 * g);
        ${paved ? `float pv = texture2D(uPaved, vEw / (2.0 * uPavedHalf) + 0.5).r;
        diffuseColor.rgb = mix(earth, texture2D(uCobble, vEw / 3.0).rgb * uPavedTint, pv);` : 'diffuseColor.rgb = earth;'}
      }`);
  };
  return m;
}

/** On Low the lawns of the city tiles are a tint in the vertex colours of the bare ground (js/city-tiles.ts): where the tint is `tint`, the ground of `m` (an `earthMaterial`) takes the
 *  colour of the near ring's lawn at that place, so a lawn that runs over the border of the near ring keeps its tone. Mutates and returns the material. */
export function lawnOnEarth<M extends THREE.MeshStandardMaterial>(m: M, tint: THREE.Color, mow: number): M {
  const prev = m.onBeforeCompile, grass = { value: grassMaps().map }, full = (tint.g - Math.max(tint.r, tint.b)).toFixed(3);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uGrass = grass;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D uGrass;\n${GLSL_LAWN}void main() {`).replace('#include <color_fragment>', `#include <color_fragment>
      {
        float lawn = clamp((vColor.g - max(vColor.r, vColor.b)) / ${full}, 0.0, 1.0); vec2 gu = vEw / ${TILE.toFixed(1)};
        vec3 grass = lawnColour(texture2D(uGrass, gu).rgb, dot(texture2D(uGrass, gu * 0.23 + vec2(0.37, 0.11)).rgb, vec3(0.3, 0.5, 0.2)), vEw, ${mow.toFixed(2)});
        diffuseColor.rgb = mix(diffuseColor.rgb, grass, lawn);
      }`);
  };
  return m;
}

/** The lawn of every park as one mesh. Each polygon is triangulated, then every edge longer than `edge` is cut at its middle (the rule only looks at the
 *  edge, so two triangles sharing one always cut it the same way and the mesh stays closed), and the vertices ride up the relief of the lawn field. */
export function lawnGeometry(ground: GroundPlan, y0: number, edge: number, grow = 0.05, skip?: (x: number, z: number) => boolean): THREE.BufferGeometry {   // skip: ground that is paved over (S0006 44), no lawn under the paving
  const lawn: Lawn = ground.lawn, pos: number[] = [], nor: number[] = [], uv: number[] = [], mow: number[] = [], L2 = edge * edge, FL2 = (edge * 2.2) ** 2, n3: [number, number, number] = [0, 1, 0];
  let curMow = 0;
  const vert = (x: number, z: number): void => {
    const h = lawn.height(x, z); pos.push(x, y0 + h, z); uv.push(x / TILE, z / TILE); mow.push(curMow);
    if (h > 0) { lawn.normal(x, z, n3); nor.push(n3[0], n3[1], n3[2]); } else nor.push(0, 1, 0);
  };
  const d2 = (ax: number, az: number, bx: number, bz: number): number => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
  const flatRelief = lawn.empty || lawn.cfg.relief <= 0;
  // Two-pass crack-free refinement: Pass 1 subdivides uniformly down to flatEdge = edge * 2.2 (guaranteed finite & closed);
  // Pass 2 splits each Pass-1 edge once (non-recursively, symmetric per edge) only if it can touch mound relief.
  const refineEdge = (px: number, pz: number, qx: number, qz: number): boolean => {
    if (flatRelief || d2(px, pz, qx, qz) <= L2) return false;
    const mx = (px + qx) * 0.5, mz = (pz + qz) * 0.5;
    return lawn.height(px, pz) > 0 || lawn.height(qx, qz) > 0 || lawn.height(mx, mz) > 0
      || lawn.height((px + mx) * 0.5, (pz + mz) * 0.5) > 0 || lawn.height((qx + mx) * 0.5, (qz + mz) * 0.5) > 0;
  };
  const face = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void => {
    if ((bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0) { vert(ax, az); vert(cx, cz); vert(bx, bz); } else { vert(ax, az); vert(bx, bz); vert(cx, cz); }       // face up
  };
  const refine = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void => {
    const e0 = refineEdge(ax, az, bx, bz), e1 = refineEdge(bx, bz, cx, cz), e2 = refineEdge(cx, cz, ax, az), k = +e0 + +e1 + +e2;
    if (k === 0) { face(ax, az, bx, bz, cx, cz); return; }
    if (k === 3) {
      const abx = (ax + bx) * 0.5, abz = (az + bz) * 0.5, bcx = (bx + cx) * 0.5, bcz = (bz + cz) * 0.5, cax = (cx + ax) * 0.5, caz = (cz + az) * 0.5;
      face(ax, az, abx, abz, cax, caz); face(abx, abz, bx, bz, bcx, bcz); face(cax, caz, bcx, bcz, cx, cz); face(abx, abz, bcx, bcz, cax, caz); return;
    }
    if (k === 1) {
      if (e0) { const m0 = (ax + bx) * 0.5, m1 = (az + bz) * 0.5; face(ax, az, m0, m1, cx, cz); face(m0, m1, bx, bz, cx, cz); }
      else if (e1) { const m0 = (bx + cx) * 0.5, m1 = (bz + cz) * 0.5; face(bx, bz, m0, m1, ax, az); face(m0, m1, cx, cz, ax, az); }
      else { const m0 = (cx + ax) * 0.5, m1 = (cz + az) * 0.5; face(cx, cz, m0, m1, bx, bz); face(m0, m1, ax, az, bx, bz); }
      return;
    }
    const rtwo = (p0: number, p1: number, q0: number, q1: number, r0: number, r1: number): void => {
      const m1x = (p0 + q0) * 0.5, m1z = (p1 + q1) * 0.5, m2x = (q0 + r0) * 0.5, m2z = (q1 + r1) * 0.5;
      face(m1x, m1z, q0, q1, m2x, m2z); face(p0, p1, m1x, m1z, m2x, m2z); face(p0, p1, m2x, m2z, r0, r1);
    };
    if (!e2) rtwo(ax, az, bx, bz, cx, cz);
    else if (!e0) rtwo(bx, bz, cx, cz, ax, az);
    else rtwo(cx, cz, ax, az, bx, bz);
  };
  const emit = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, depth: number): void => {
    let force = false;
    if (skip) {
      const sa = skip(ax, az), sb = skip(bx, bz), sc = skip(cx, cz), sm = skip((ax + bx + cx) / 3, (az + bz + cz) / 3);
      if (sa && sb && sc && sm) return;
      force = (sa || sb || sc || sm) && depth < 4;
    }
    const e0 = force || d2(ax, az, bx, bz) > FL2, e1 = force || d2(bx, bz, cx, cz) > FL2, e2 = force || d2(cx, cz, ax, az) > FL2, k = +e0 + +e1 + +e2;
    if (k === 0) { refine(ax, az, bx, bz, cx, cz); return; }
    const mx = (px: number, qx: number): number => (px + qx) / 2, dd = depth + 1;
    if (k === 3) {
      const abx = mx(ax, bx), abz = mx(az, bz), bcx = mx(bx, cx), bcz = mx(bz, cz), cax = mx(cx, ax), caz = mx(cz, az);
      emit(ax, az, abx, abz, cax, caz, dd); emit(abx, abz, bx, bz, bcx, bcz, dd); emit(cax, caz, bcx, bcz, cx, cz, dd); emit(abx, abz, bcx, bcz, cax, caz, dd); return;
    }
    if (k === 1) {      // one cut edge: two triangles
      if (e0) { const m = [mx(ax, bx), mx(az, bz)]; emit(ax, az, m[0], m[1], cx, cz, dd); emit(m[0], m[1], bx, bz, cx, cz, dd); }
      else if (e1) { const m = [mx(bx, cx), mx(bz, cz)]; emit(bx, bz, m[0], m[1], ax, az, dd); emit(m[0], m[1], cx, cz, ax, az, dd); }
      else { const m = [mx(cx, ax), mx(cz, az)]; emit(cx, cz, m[0], m[1], bx, bz, dd); emit(m[0], m[1], ax, az, bx, bz, dd); }
      return;
    }
    // two cut edges: turn the triangle so that they are a-b and b-c (the corner is b), cut the corner off and split the quad that is left
    if (!e2) { two(ax, az, bx, bz, cx, cz, dd); return; }
    if (!e0) { two(bx, bz, cx, cz, ax, az, dd); return; }
    two(cx, cz, ax, az, bx, bz, dd);
  };
  const two = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dd: number): void => {
    const m1x = (ax + bx) / 2, m1z = (az + bz) / 2, m2x = (bx + cx) / 2, m2z = (bz + cz) / 2;
    emit(m1x, m1z, bx, bz, m2x, m2z, dd); emit(ax, az, m1x, m1z, m2x, m2z, dd); emit(ax, az, m2x, m2z, cx, cz, dd);
  };
  for (const park of ground.parks) {
    const p = park.p, pts: THREE.Vector2[] = []; for (let i = 0; i < p.length; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1]));
    if (pts.length < 3) continue;
    curMow = park.mow;
    // grow: every triangle is pushed outwards by a few cm so cracks between neighbours never show the layer below (as fillPoly)
    const tris = THREE.ShapeUtils.triangulateShape(pts, []), gp = (a: THREE.Vector2, c: { x: number; y: number }): [number, number] => { const dx = a.x - c.x, dz = a.y - c.y, d = Math.hypot(dx, dz) || 1; return [a.x + dx / d * grow, a.y + dz / d * grow]; };
    for (const [i, j, k] of tris) {
      const c = { x: (pts[i].x + pts[j].x + pts[k].x) / 3, y: (pts[i].y + pts[j].y + pts[k].y) / 3 }, a = gp(pts[i], c), b = gp(pts[j], c), d = gp(pts[k], c);
      emit(a[0], a[1], b[0], b[1], d[0], d[1], 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aMow', new THREE.Float32BufferAttribute(mow, 1));
  return g;
}

// ── blades, flowers, shrubs: instanced, shrunk by distance ──
type Fade = { far: number; sway: number };
/** Instanced vegetation material: vertex colours, an instance tint (`tintFrom` = lowest vertex height that takes the instance colour), wind sway growing with
 *  height and a distance limit that differs a little per instance (so the lawn thins out instead of ending on a line). */
function growMaterial(o: Fade & { tintFrom?: number; side?: THREE.Side; flat?: boolean }): THREE.MeshStandardMaterial {
  const far = rangeUniform(o.far), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: o.side ?? THREE.FrontSide, flatShading: !!o.flat });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windUniform; sh.uniforms.uFar = far;
    sh.vertexShader = 'uniform float uWind;\nuniform float uFar;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
          float lim = uFar * (0.55 + 0.45 * fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453));
          transformed *= clamp((lim - distance(ip, cameraPosition)) / (lim * 0.25), 0.0, 1.0);
          float sw = transformed.y, ph = uWind * 1.7 + ip.x * 0.9 + ip.z * 0.7;
          transformed.x += (sin(ph) + 0.35 * sin(ph * 2.7)) * ${o.sway.toFixed(3)} * sw;
          transformed.z += sin(ph * 1.3 + 1.0) * ${(o.sway * 0.7).toFixed(3)} * sw;
        #endif`)
      .replace('vColor.xyz *= instanceColor.xyz;', o.tintFrom === undefined ? 'vColor.xyz *= instanceColor.xyz;' : `vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, step(${o.tintFrom.toFixed(3)}, position.y));`);
  };
  return m;
}
const colored = (g: THREE.BufferGeometry, fn: (x: number, y: number, z: number, i: number) => [number, number, number]): THREE.BufferGeometry => {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = fn(p.getX(i), p.getY(i), p.getZ(i), i); c[3 * i] = k[0]; c[3 * i + 1] = k[1]; c[3 * i + 2] = k[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
};
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const g0 of parts) { const g = g0.index ? g0.toNonIndexed() : g0; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); col.push(...g.attributes.color.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
/** A tuft: 16 tapered single-triangle blades fanned out in a full ring (16 tris, down from 51), dark at the root, light at the tip. */
function clumpGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [];
  const BLADES = 16;
  for (let b = 0; b < BLADES; b++) {
    const a = b / BLADES * Math.PI * 2 + hash(b, 3) * 0.6, lean = 0.1 + hash(b, 9) * 0.2, h = 0.3 + hash(b, 5) * 0.26, w = 0.055 + hash(b, 7) * 0.032, off = 0.04 + hash(b, 1) * 0.1;
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
    const P = (u: number, y: number, bend: number): [number, number, number] => [dx * (off + bend) + sx * u, y, dz * (off + bend) + sz * u];
    const v: [number, number, number][] = [P(-w, 0, 0), P(w, 0, 0), P(0, h, lean * 1.4)];
    const cols: number[][] = [[0.16, 0.3, 0.09], [0.16, 0.3, 0.09], [0.55, 0.74, 0.3]];
    for (let q = 0; q < 3; q++) { pos.push(...v[q]); col.push(...cols[q]); nor.push(0, 1, 0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/** A wildflower: a thin stem and a flattened head, the head takes the instance colour. */
function flowerGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.012, 0.016, 0.3, 3, 1, true).translate(0, 0.15, 0);
  colored(stem, () => [0.32, 0.55, 0.2]);
  const head = new THREE.IcosahedronGeometry(0.075, 0).scale(1, 0.55, 1).translate(0, 0.32, 0);
  colored(head, (_x, y) => { const k = 0.8 + 0.5 * (y - 0.28) / 0.08; return [k, k, k]; });
  return merged([stem, head]);
}
/** A shrub: three rounded lumps, darker at the bottom. */
function shrubGeometry(v: number): THREE.BufferGeometry {
  const lumps: [number, number, number, number][] = [[0, 0.42, 0, 0.5], [0.42, 0.34, 0.1, 0.36], [-0.3, 0.32, -0.22, 0.38]];
  const parts = lumps.map(([x, y, z, r], i) => colored(new THREE.IcosahedronGeometry(r * (1 + 0.1 * Math.sin(i * 2.4 + v)), 1).scale(1, 0.85, 1).translate(x, y, z), (_x, vy) => {
    const k = 0.62 + 0.55 * Math.min(1, Math.max(0, (vy - (y - r * 0.85)) / (r * 1.7))); return [0.2 * k, 0.45 * k, 0.17 * k];
  }));
  return merged(parts);
}

const FLOWER_COLORS = [0xf3f0e6, 0xf2c230, 0xd85fa8, 0x8f6fd8, 0xe8453c, 0xf5f0a0].map((c) => new THREE.Color(c));

// ── decals: worn earth and leaf litter ──
const noise2 = (x: number, y: number): number => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), h = (i: number, j: number): number => hash(i * 1.3, j * 2.7); return h(ix, iy) * (1 - u) * (1 - v) + h(ix + 1, iy) * u * (1 - v) + h(ix, iy + 1) * (1 - u) * v + h(ix + 1, iy + 1) * u * v; };
function dirtTexture(): THREE.Texture {
  const S = 128, [c, x] = canvas2d(S, S), im = x.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = (i / S - 0.5) * 2, v = (j / S - 0.5) * 2, d = Math.hypot(u, v), n = noise2(i / 9, j / 9), f = noise2(i / 3, j / 3), a = 1 - Math.max(0, Math.min(1, (d + (n - 0.5) * 0.7 - 0.35) / 0.4));
    const t = 0.7 + 0.5 * f, k = (j * S + i) * 4, dry = n > 0.55 ? 1.12 : 1;
    im.data[k] = 122 * t * dry; im.data[k + 1] = 94 * t * dry; im.data[k + 2] = 62 * t * dry; im.data[k + 3] = a > 0.45 ? 255 * Math.min(1, a * 1.4) : 0;
  }
  x.putImageData(im, 0, 0); return toTex(c);
}
function leafTexture(): THREE.Texture {
  const S = 256, [c, x] = canvas2d(S, S);
  const COLS = ['#9a6a2e', '#a88a3a', '#7d5428', '#b09a4a', '#6e5a30', '#8c5a34', '#6f7a34'];
  for (let i = 0; i < 900; i++) {
    const a = hash(i, 1) * 6.283, r = Math.sqrt(hash(i, 2)) * 0.97 * S / 2, px = S / 2 + Math.cos(a) * r, py = S / 2 + Math.sin(a) * r, fade = 1 - (r / (S / 2)) ** 3;
    if (hash(i, 3) > fade) continue;
    x.save(); x.translate(px, py); x.rotate(hash(i, 4) * 6.283); x.fillStyle = COLS[Math.floor(hash(i, 5) * COLS.length)];
    x.beginPath(); x.ellipse(0, 0, 2.6 + hash(i, 6) * 2.2, 1.3 + hash(i, 7) * 1.0, 0, 0, 6.283); x.fill(); x.restore();
  }
  return toTex(c);
}
function decalMaterial(map: THREE.Texture, bias: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1, alphaTest: 0.4 });
  m.polygonOffset = true; m.polygonOffsetFactor = -bias; m.polygonOffsetUnits = -bias; return m;
}

export interface LivingGround { meshes: THREE.Object3D[]; counts: Record<string, number> }
/** Adds the growing things and the decals of the plan to `group`; `y0` is the flat layer of the park, `decalBias` the polygon offset of the decals (above the lawn, under paths and roads). */
export function addLivingGround(group: THREE.Object3D, ground: GroundPlan, y0: number, decalBias: number): LivingGround {
  const cfg = GROUND[settings.quality], lawn = ground.lawn, meshes: THREE.Object3D[] = [], counts: Record<string, number> = {}, o = new THREE.Object3D(), c = new THREE.Color();
  const wind = (im: THREE.InstancedMesh): void => { im.onBeforeRender = tickWind; };
  const splitQuads = settings.quality !== 'low';
  const emitInst = (meshName: string, geo: THREE.BufferGeometry, mat: THREE.Material, items: number[][], place: (r: number[], o: THREE.Object3D) => void, tint?: (r: number[], c: THREE.Color) => void, swayPad = 0): void => {
    const im = new THREE.InstancedMesh(geo, mat, items.length); im.name = meshName; im.userData.gl = true;
    items.forEach((r, i) => { o.position.set(r[0], y0 + lawn.height(r[0], r[1]), r[1]); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); place(r, o); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (tint) { tint(r, c); im.setColorAt(i, c); } });
    im.computeBoundingSphere(); if (im.boundingSphere && swayPad > 0) im.boundingSphere.radius += swayPad;
    im.frustumCulled = true; im.castShadow = false; im.receiveShadow = true; wind(im); group.add(im); meshes.push(im);
  };
  const make = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, list: number[][], place: (r: number[], o: THREE.Object3D) => void, tint?: (r: number[], c: THREE.Color) => void, quadSplit = false, swayPad = 0): void => {
    if (!list.length) return;
    counts[name] = (counts[name] ?? 0) + list.length;
    if (splitQuads && quadSplit) {
      const buckets: number[][][] = [[], [], [], []];
      for (const r of list) buckets[(r[0] >= 0 ? 1 : 0) + (r[1] >= 0 ? 2 : 0)].push(r);
      for (let q = 0; q < 4; q++) if (buckets[q].length) emitInst(`${name}-q${q}`, geo, mat, buckets[q], place, tint, swayPad);
      return;
    }
    emitInst(name, geo, mat, list, place, tint, swayPad);
  };
  make('gl-clump', clumpGeometry(), growMaterial({ far: cfg.clumpFar, sway: 0.06, side: THREE.DoubleSide }), ground.clumps,
    (r, ob) => { ob.rotation.y = r[3]; ob.scale.set(r[2] * 0.7, r[2] * 0.7 * (0.85 + 0.4 * r[4]), r[2] * 0.7); },
    (r, col) => { col.setRGB(0.82 + 0.3 * r[4], 0.9 + 0.2 * r[4], 0.75 + 0.2 * (1 - r[4])); }, true, 0.25);
  make('gl-flower', flowerGeometry(), growMaterial({ far: cfg.flowerFar, sway: 0.08, tintFrom: 0.29, side: THREE.DoubleSide }), ground.flowers,
    (r, ob) => { ob.rotation.y = r[3]; ob.scale.setScalar(r[2]); }, (r, col) => { col.copy(FLOWER_COLORS[r[4] % FLOWER_COLORS.length]); }, ground.flowers.length > 500, 0.25);
  make('gl-shrub', shrubGeometry(0), growMaterial({ far: cfg.shrubFar, sway: 0.01, flat: true }), ground.shrubs, (r, ob) => { ob.rotation.y = r[3]; ob.scale.set(r[2], r[2] * (0.9 + 0.3 * hash(r[0], r[1])), r[2]); },
    (r, col) => { col.setRGB(0.85 + 0.25 * hash(r[1], r[0]), 0.92 + 0.15 * hash(r[0], r[1]), 0.8 + 0.2 * hash(r[0] + 1, r[1])); });
  const flatQuad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const decal = (name: string, tex: THREE.Texture, list: number[][], lift: number): void => {
    make(name, flatQuad, decalMaterial(tex, decalBias), list, (r, ob) => { ob.position.y += lift; ob.rotation.y = r[3]; ob.scale.set(r[2], 1, r[2]); }, (r, col) => { col.setScalar(0.8 + 0.3 * r[4]); });
  };
  decal('gl-dirt', dirtTexture(), ground.dirt, 0.01);
  decal('gl-leaves', leafTexture(), ground.leaves, 0.012);
  return { meshes, counts };
}
