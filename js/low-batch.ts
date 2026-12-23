/*
 * File:    js/low-batch.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-22
 * Purpose: Many small moving meshes of one material drawn as one mesh: on Low, and in the finale.
 */
// S0033 (Low draw calls): a phone pays for every draw call, and the people, the parts of the bicycles, the umbrellas, the floors of the tower and the dust were one call each.
// A `LiveBatch` keeps the vertices of all its meshes in one buffer (each vertex carries the number of its mesh) and reads their matrices, and for people the swing of
// the limbs, from a small float texture written once a frame. The meshes themselves stay in the scene with their place, parents and `visible`, so nothing else in the
// game knows about it: they only leave the camera's layer. A mesh outside the view, hidden or not in the scene costs nothing: the index holds the shown ones only.
// `SpriteBatch` does the same for the particles of js/fx.ts. On Medium and High (and with settings of the player's own) every mesh draws itself, but for one time:
// S0041: the finale shows the whole district and its people at once, and there the batches of `finale` (people, bicycles) work on every quality. They look as their meshes do: a batch
// takes no shadow when its meshes take none, and casts for those of its meshes that cast (they stand first in the index, the shadow pass draws only them, js/csm.ts skips it like them).
import * as THREE from 'three';
import { settings } from './settings.js';

const TEXELS = 4;                      // per mesh: three rows of the matrix, then the live values (phase, swing, raised arm, opacity)
type Live = { uPhase: { value: number }; uAmp: { value: number }; uRaise: { value: number } };
interface Item { /** weak: the batch never keeps a mesh alive, so nobody has to sign it off */ ref: WeakRef<THREE.Mesh>; geo: THREE.BufferGeometry | null; from: THREE.BufferGeometry | null; slot: number; at: number; size: number; live: Live | null }
interface Options { name: string; /** the attributes every mesh has, with their sizes */ keys: Record<string, number>; /** people: the limbs swing, the opacity is dithered */ limbs?: boolean; /** S0041: also in the finale, on every quality */ finale?: boolean; /** `src` is a material of the game: what the game changes on it while it runs (glow, colour, light from the sky) is copied every frame */ follow?: boolean }

const READ = /* glsl */`
attribute float aLbSlot; uniform highp sampler2D uLbTex; mat4 lbM;
void lbRead(out vec4 live) {
  int s = int(aLbSlot + 0.5); vec4 a = texelFetch(uLbTex, ivec2(0, s), 0), b = texelFetch(uLbTex, ivec2(1, s), 0), c = texelFetch(uLbTex, ivec2(2, s), 0);
  live = texelFetch(uLbTex, ivec2(3, s), 0);
  lbM = mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
`;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const AXIS: ((a: Attr, v: number) => number)[] = [(a, v) => a.getX(v), (a, v) => a.getY(v), (a, v) => a.getZ(v), (a, v) => a.getW(v)];
const batches: { update(on: boolean, cam: THREE.Camera): void }[] = [];
const SHADOW_M = 30;                   // m: the shadow of a person in the low sun of the finale is shorter; a caster this near to the picture is drawn into the shadow map
let finale = false;
/** The finale starts or ends (js/city-tiles.ts). */
export function setFinaleBatches(on: boolean): void { finale = on; }
let sceneOf: THREE.Scene | null = null;
const _sphere = new THREE.Sphere(), _frustum = new THREE.Frustum(), _vp = new THREE.Matrix4();

export class LiveBatch {
  readonly mesh: THREE.Mesh;
  private items = new Set<Item>();
  private keys: [string, number][];
  private data: Float32Array[] = [];
  private slotOf = new Float32Array(0);
  private used = 0;                    // vertices handed out so far
  private freeSlots: number[] = [];
  private slots = 0;
  private tex: THREE.DataTexture;
  private uTex: { value: THREE.DataTexture };
  private shownKey = '';
  private on = false;
  private listed = false;
  private casters = 0;                 // indices of the meshes that cast, at the start of the index (only where the batch casts for them)

  /** `src`: the material the meshes share, or one that looks like theirs. */
  constructor(private src: THREE.MeshStandardMaterial, private o: Options) {
    this.keys = Object.entries(o.keys);
    this.tex = this.makeTex(64); this.uTex = { value: this.tex };
    const mat = src.clone() as THREE.MeshStandardMaterial, limbs = !!o.limbs, own = src.onBeforeCompile, key = src.customProgramCacheKey.bind(src);
    if (limbs) mat.alphaHash = true;
    mat.onBeforeCompile = (sh, r) => {
      own?.call(src, sh, r);
      sh.uniforms.uLbTex = this.uTex;
      let vs = sh.vertexShader.replace('uniform float uPhase, uAmp, uRaise;', 'float uPhase, uAmp, uRaise;');
      vs = vs.replace('void main() {', `${READ}${limbs ? 'varying float vLbFade;' : ''}\nvoid main() {\n  vec4 lbLive; lbRead(lbLive);${limbs ? ' uPhase = lbLive.x; uAmp = lbLive.y; uRaise = lbLive.z; vLbFade = lbLive.w;' : ''}`)
        .replace('#include <defaultnormal_vertex>', 'objectNormal = normalize(mat3(lbM) * (objectNormal / vec3(dot(lbM[0].xyz, lbM[0].xyz), dot(lbM[1].xyz, lbM[1].xyz), dot(lbM[2].xyz, lbM[2].xyz))));\n#include <defaultnormal_vertex>')
        .replace('#include <project_vertex>', 'transformed = (lbM * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
      sh.vertexShader = vs;
      if (limbs) sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vLbFade;\nvoid main() {').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vLbFade;');
    };
    mat.customProgramCacheKey = () => `${key()}|live-batch${limbs ? '-limbs' : ''}`;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.name = `low-batch-${o.name}`; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.userData.noAo = true; this.mesh.visible = false;
    if (!o.finale) return;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => {
      sh.uniforms.uLbTex = this.uTex;
      sh.vertexShader = sh.vertexShader.replace('void main() {', `${READ}\nvoid main() {\n  vec4 lbLive; lbRead(lbLive);`).replace('#include <project_vertex>', 'transformed = (lbM * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
    };
    depth.customProgramCacheKey = () => 'live-batch-depth';
    this.mesh.customDepthMaterial = depth; this.mesh.userData.smallShadow = true;
    let all = Infinity;
    this.mesh.onBeforeShadow = () => { const g = this.mesh.geometry; all = g.drawRange.count; g.setDrawRange(0, this.casters); };
    this.mesh.onAfterShadow = () => { this.mesh.geometry.setDrawRange(0, all); };
  }

  /** From now on the batch draws `mesh` on Low, whenever it is in the scene and shown. `geo`: drawn instead of the mesh's own geometry; `live`: the limbs of a person. */
  put(mesh: THREE.Mesh, geo: THREE.BufferGeometry | null = null, live: Live | null = null): void {
    if (!this.listed) { this.listed = true; batches.push(this); sceneOf?.add(this.mesh); }
    this.items.add({ ref: new WeakRef(mesh), geo, from: null, slot: -1, at: 0, size: 0, live });
    if (this.on) mesh.layers.mask = 0;
  }

  update(low: boolean): void {
    const casts = !low && finale && !!this.o.finale, on = low || casts;
    if (on !== this.on) {
      this.on = on; for (const it of this.items) { const m = it.ref.deref(); if (m) m.layers.mask = on ? 0 : 1; }
      if (!on) { this.mesh.visible = false; for (const it of this.items) this.release(it); }
    }
    const shown: Item[] = [], meshes: THREE.Mesh[] = [];
    for (const it of this.items) {
      const m = it.ref.deref();
      if (!m) { this.release(it); this.items.delete(it); continue; }
      if (!on) continue;
      const state = inScene(m);
      if (!state) { this.release(it); continue; }
      if (state < 2) continue;
      const g = it.geo ?? m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      _sphere.copy(g.boundingSphere as THREE.Sphere).applyMatrix4(m.matrixWorld); if (casts && m.castShadow) _sphere.radius += SHADOW_M;
      if (!_frustum.intersectsSphere(_sphere)) continue;
      if (it.from !== g) this.load(it, g);
      shown.push(it); meshes.push(m);
    }
    if (casts) {
      const at = shown.map((_, i) => i).sort((a, b) => Number(meshes[b].castShadow) - Number(meshes[a].castShadow)), s = at.map((i) => shown[i]), m = at.map((i) => meshes[i]);
      shown.splice(0, shown.length, ...s); meshes.splice(0, meshes.length, ...m);
    }
    if (!this.items.size) { this.listed = false; batches.splice(batches.indexOf(this), 1); this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.tex.dispose(); this.used = 0; this.slotOf = new Float32Array(0); this.slots = 0; this.freeSlots.length = 0; return; }   // its meshes are gone (a plot that was left)
    if (!on) return;
    this.mesh.visible = shown.length > 0; if (!shown.length) return;
    this.mesh.receiveShadow = casts ? meshes[0].receiveShadow : true;
    this.casters = 0; if (casts) for (let i = 0; i < shown.length && meshes[i].castShadow; i++) this.casters += sizeOf(shown[i]);
    this.mesh.castShadow = this.casters > 0;
    let key = ''; for (const it of shown) key += `${it.slot}:${it.at},`;
    if (key !== this.shownKey) { this.shownKey = key; this.writeIndex(shown); }
    const d = this.tex.image.data as unknown as Float32Array;
    for (let i = 0; i < shown.length; i++) {
      const it = shown[i], m = meshes[i], e = m.matrixWorld.elements, k = it.slot * TEXELS * 4, u = it.live;
      d[k] = e[0]; d[k + 1] = e[4]; d[k + 2] = e[8]; d[k + 3] = e[12]; d[k + 4] = e[1]; d[k + 5] = e[5]; d[k + 6] = e[9]; d[k + 7] = e[13]; d[k + 8] = e[2]; d[k + 9] = e[6]; d[k + 10] = e[10]; d[k + 11] = e[14];
      if (u) { const mat = m.material as THREE.Material; d[k + 12] = u.uPhase.value; d[k + 13] = u.uAmp.value; d[k + 14] = u.uRaise.value; d[k + 15] = mat.alphaHash ? mat.opacity : 1; }
    }
    this.tex.needsUpdate = true;
    const a = this.mesh.material as THREE.MeshStandardMaterial, s = this.src;
    if (this.o.follow) { a.envMapIntensity = s.envMapIntensity; a.color.copy(s.color); a.emissive.copy(s.emissive); a.emissiveIntensity = s.emissiveIntensity; a.roughness = s.roughness; a.metalness = s.metalness; }
  }

  private makeTex(rows: number): THREE.DataTexture {
    const t = new THREE.DataTexture(new Float32Array(TEXELS * rows * 4), TEXELS, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
  }
  private release(it: Item): void { if (it.slot >= 0) this.freeSlots.push(it.slot); it.slot = -1; it.from = null; }
  /** Copies the vertices of a mesh into the buffer (a new mesh, or new clothes). Vertices of meshes that are gone are swept out when the buffer is full. */
  private load(it: Item, g: THREE.BufferGeometry): void {
    const n = g.attributes.position.count;
    if (it.slot < 0) {
      it.slot = this.freeSlots.pop() ?? this.slots++;
      if (it.slot >= this.tex.image.height) { const old = this.tex; this.tex = this.makeTex(old.image.height * 2); (this.tex.image.data as unknown as Float32Array).set(old.image.data as unknown as Float32Array); this.uTex.value = this.tex; old.dispose(); }
      it.size = 0;
    }
    it.from = g;
    if (n > it.size) {
      if (this.used + n > this.slotOf.length) { it.size = 0; this.sweep(n); }
      it.at = this.used; it.size = n; this.used += n;
    }
    this.copy(it);
  }
  private copy(it: Item): void {
    const g = it.from as THREE.BufferGeometry, n = g.attributes.position.count, at = it.at;
    this.keys.forEach(([k, s], i) => {
      const a = g.attributes[k] as THREE.BufferAttribute | undefined, d = this.data[i];
      if (a && a.array instanceof Float32Array && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && a.itemSize === s) d.set(a.array.subarray(0, n * s), at * s);
      else for (let v = 0; v < n; v++) for (let c = 0; c < s; c++) d[(at + v) * s + c] = a && c < a.itemSize ? AXIS[c](a, v) : k === 'color' ? 1 : 0;
      this.touch(this.mesh.geometry.attributes[k] as THREE.BufferAttribute, at * s, n * s);
    });
    this.slotOf.fill(it.slot, at, at + n); this.touch(this.mesh.geometry.attributes.aLbSlot as THREE.BufferAttribute, at, n);
    this.shownKey = '';
  }
  private touch(a: THREE.BufferAttribute, start: number, count: number): void { a.addUpdateRange(start, count); a.needsUpdate = true; }
  /** A bigger buffer with the meshes of now, packed. */
  private sweep(extra: number): void {
    const keep = [...this.items].filter((it) => it.slot >= 0 && it.size > 0); let need = extra; for (const it of keep) need += it.size;
    const cap = Math.max(4096, Math.ceil(need * 1.5)), g = new THREE.BufferGeometry();
    this.data = this.keys.map(([, s]) => new Float32Array(cap * s)); this.slotOf = new Float32Array(cap);
    this.keys.forEach(([k, s], i) => g.setAttribute(k, new THREE.BufferAttribute(this.data[i], s).setUsage(THREE.DynamicDrawUsage))); g.setAttribute('aLbSlot', new THREE.BufferAttribute(this.slotOf, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    this.mesh.geometry.dispose(); this.mesh.geometry = g; this.used = 0;
    for (const it of keep) { it.size = (it.from as THREE.BufferGeometry).attributes.position.count; it.at = this.used; this.used += it.size; this.copy(it); }
  }
  private writeIndex(shown: Item[]): void {
    let n = 0; for (const it of shown) n += sizeOf(it);
    const g = this.mesh.geometry;
    if (!g.index || g.index.count < n) g.setIndex(new THREE.BufferAttribute(new Uint32Array(Math.ceil(n * 1.5)), 1).setUsage(THREE.DynamicDrawUsage));
    const ix = g.index as THREE.BufferAttribute, a = ix.array as Uint32Array; let w = 0;
    for (const it of shown) {
      const s = it.from as THREE.BufferGeometry;
      if (s.index) for (let k = 0; k < s.index.count; k++) a[w++] = it.at + s.index.getX(k); else for (let k = 0; k < s.attributes.position.count; k++) a[w++] = it.at + k;
    }
    this.touch(ix, 0, w); g.setDrawRange(0, w);
  }
}

const sizeOf = (it: Item): number => { const g = it.from as THREE.BufferGeometry; return g.index ? g.index.count : g.attributes.position.count; };

const byMaterial = new WeakMap<THREE.Material, Map<string, LiveBatch>>();
/** Meshes that share a material (and the attributes of their geometry) are drawn together on Low, and with `inFinale` in the finale. */
export function drawTogether(mesh: THREE.Mesh, inFinale = false): void {
  const m = mesh.material as THREE.MeshStandardMaterial; if (Array.isArray(m) || !m.isMeshStandardMaterial) return;
  const keys: Record<string, number> = {}; for (const [k, a] of Object.entries(mesh.geometry.attributes)) keys[k] = a.itemSize;
  const sig = JSON.stringify(Object.entries(keys).sort()), of = byMaterial.get(m) ?? new Map<string, LiveBatch>(); byMaterial.set(m, of);
  let b = of.get(sig); if (!b) { b = new LiveBatch(m, { name: m.name || 'parts', keys, follow: true, finale: inFinale }); of.set(sig, b); }
  b.put(mesh);
}

/** 0: not in the scene; 1: in it but hidden; 2: shown. */
function inScene(m: THREE.Object3D): 0 | 1 | 2 {
  let vis = true, p: THREE.Object3D = m;
  for (;;) { if (!p.visible) vis = false; if (!p.parent) break; p = p.parent; }
  return (p as THREE.Scene).isScene ? (vis ? 2 : 1) : 0;
}

// ── particles ──
interface Particle { s: THREE.Sprite }
/** The particles of js/fx.ts: one call per picture and blending instead of one per particle, drawn back to front with three's own sprite shader. */
export class SpriteBatch {
  readonly group = new THREE.Group();
  private kinds = new Map<string, { mesh: THREE.Mesh; pos: THREE.InstancedBufferAttribute; col: THREE.InstancedBufferAttribute }>();
  private on = false;
  constructor(private live: () => Particle[]) { this.group.name = 'low-batch-sprites'; batches.push(this); }
  private kind(m: THREE.SpriteMaterial, n: number): { mesh: THREE.Mesh; pos: THREE.InstancedBufferAttribute; col: THREE.InstancedBufferAttribute } {
    const key = `${m.map?.uuid}|${m.blending}`, hit = this.kinds.get(key);
    if (hit && hit.pos.count >= n) return hit;
    const g = new THREE.InstancedBufferGeometry(), cap = Math.max(64, n * 2), q = new THREE.PlaneGeometry(1, 1);
    g.setIndex(q.index); g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const pos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage), col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', pos); g.setAttribute('aTint', col);
    if (hit) { hit.mesh.geometry.dispose(); hit.mesh.geometry = g; hit.pos = pos; hit.col = col; return hit; }
    const mat = new THREE.SpriteMaterial({ map: m.map, transparent: true, depthWrite: false, blending: m.blending });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec4 aAt; attribute vec4 aTint; varying vec4 vTint;\nvoid main() {\n  vTint = aTint;')
        .replace(/vec4 mvPosition = [^;]+;/, 'vec4 mvPosition = viewMatrix * vec4(aAt.xyz, 1.0);').replace(/scale\.x = [^;]+;/, 'scale.x = aAt.w;').replace(/scale\.y = [^;]+;/, 'scale.y = aAt.w;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec4 vTint;\nvoid main() {').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vTint;');
    };
    mat.customProgramCacheKey = () => 'live-sprites';
    const mesh = new THREE.Mesh(g, mat as unknown as THREE.Material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false; mesh.name = 'low-batch-sprite';
    (mesh as unknown as { center: THREE.Vector2 }).center = new THREE.Vector2(0.5, 0.5);       // what the renderer asks a sprite for
    this.group.add(mesh); const k = { mesh, pos, col }; this.kinds.set(key, k); return k;
  }
  update(on: boolean, cam: THREE.Camera): void {
    const live = this.live();
    if (on || this.on) for (const p of live) p.s.layers.mask = on ? 0 : 1;
    this.on = on;
    for (const k of this.kinds.values()) k.mesh.visible = false;
    if (!on || !live.length) return;
    const e = cam.matrixWorldInverse.elements, depth = (s: THREE.Sprite): number => e[2] * s.position.x + e[6] * s.position.y + e[10] * s.position.z, by = new Map<string, THREE.Sprite[]>();
    for (const { s } of live) { const key = `${s.material.map?.uuid}|${s.material.blending}`, l = by.get(key); if (l) l.push(s); else by.set(key, [s]); }
    for (const list of by.values()) {
      list.sort((a, b) => depth(a) - depth(b));
      const k = this.kind(list[0].material, list.length), P = k.pos.array as Float32Array, C = k.col.array as Float32Array;
      list.forEach((s, i) => { const c = s.material.color; P.set([s.position.x, s.position.y, s.position.z, s.scale.x], i * 4); C.set([c.r, c.g, c.b, s.material.opacity], i * 4); });
      k.pos.needsUpdate = k.col.needsUpdate = true; (k.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = list.length; k.mesh.visible = true;
      k.mesh.matrixWorld.setPosition(list[list.length >> 1].position);       // where three sorts it among the other see-through things
    }
  }
}

/** Fills the batches at the start of every render of the scene, with the camera of that render. */
export function installLowBatches(scene: THREE.Scene): void {
  sceneOf = scene; for (const b of batches) if (b instanceof LiveBatch) scene.add(b.mesh);
  scene.onBeforeRender = (_r, _s, cam) => {
    const on = settings.quality === 'low' && !settings.custom;
    _frustum.setFromProjectionMatrix(_vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (const b of [...batches]) b.update(on, cam);
  };
}
