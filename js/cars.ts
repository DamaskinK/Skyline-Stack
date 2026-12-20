// The car fleet (S0006 17): the seven Slovak street bodies of assets/levels/kosice/cars.glb (scripts/blender/cars.py), drawn instanced per body and
// LOD for moving traffic (js/world.ts) and parked cars (js/near-ring.ts). One body in one LOD is two instanced meshes: `body` (the GLB parts `rest`:
// glass, trim, tyres in their own colours, and `paint`: white x AO, tinted per instance; one geometry, the tint masked to the paint by a vertex
// attribute, S0015 05) and `lights` (head and tail lamps, vertex colours, unlit).
// Frames: origin mid length and width on the ground, front +z. LOD0 near (about 3k triangles), LOD1 far (<= 300).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODIES, carLook, PARKED_SEED } from './core/car-mix.js';

/** Metres from the camera up to which a car is drawn in LOD0 (the far LOD is a 300 triangle shell: past this it reads the same). */
/** Browser checks: a viewer position that replaces the game camera for the LOD choice (debug snap renders from its own camera). */
export const lodViewer = new THREE.Vector3(); export let lodViewerOn = false;
export const setLodViewer = (p: THREE.Vector3 | null): void => { lodViewerOn = !!p; if (p) lodViewer.copy(p); };
export const LOD0_RANGE = { low: 0, medium: 55, high: 80 };
/** S0007 03: brightness of the tail lamps of a car that does not brake (1: braking, the lamps as modelled). */
export const TAIL_OFF = 0.3;

interface Cell { body: THREE.InstancedMesh; lights: THREE.InstancedMesh; rest: THREE.BufferGeometry; paint: THREE.BufferGeometry; n: number }

export class CarFleet {
  readonly group = new THREE.Group();
  private cells: Cell[] = [];            // index body * 2 + lod
  readonly tris: number[] = [0, 0];      // triangles of one car in LOD0 / LOD1 (all bodies together), for the checks
  private static tail = new THREE.Color();
  private static lightMat = tailTinted(new THREE.MeshBasicMaterial({ vertexColors: true }));
  /** The GLB material of the bodies (rest and paint share it), untouched: ParkedCars merges with it. */
  private srcMat: THREE.MeshStandardMaterial | null = null;

  /** `src`: the GLB scene; `capacity`: how many cars of one body and LOD at most. */
  constructor(src: THREE.Object3D, readonly capacity: number) {
    this.group.name = 'cars';
    src.updateMatrixWorld(true);
    const nodes = new Map<string, THREE.Mesh>();
    src.traverse((o) => { if ((o as THREE.Mesh).isMesh) nodes.set(o.name, o as THREE.Mesh); });
    const place = (mesh: THREE.Mesh): THREE.BufferGeometry => mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    let bodyMat: THREE.Material | null = null;
    const make = (g: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean, tint: boolean): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(g, mat, capacity);
      im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = shadow; im.receiveShadow = shadow;
      if (tint) im.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(im); return im;
    };
    BODIES.forEach((b, bi) => {
      for (const lod of [0, 1]) {
        const rest = nodes.get(`car_${b}_LOD${lod}`), paint = nodes.get(`car_${b}_paint_LOD${lod}`), lights = nodes.get(`car_${b}_lights_LOD${lod}`);
        if (!rest || !paint || !lights) throw new Error(`cars.glb: body ${b} LOD${lod} incomplete`);
        for (const m of [rest, paint]) this.tris[lod] += (m.geometry.index?.count ?? 0) / 3;
        if (rest.material !== paint.material) throw new Error(`cars.glb: body ${b} LOD${lod}: rest and paint must share the atlas material`);
        this.srcMat ??= rest.material as THREE.MeshStandardMaterial;
        bodyMat ??= paintMasked((rest.material as THREE.MeshStandardMaterial).clone());
        const restG = place(rest), paintG = place(paint), bodyG = mergeGeometries([masked(restG, 0), masked(paintG, 1)]);
        if (!bodyG) throw new Error(`cars.glb: body ${b} LOD${lod}: rest and paint do not merge`);
        const bodyIm = make(bodyG, bodyMat, true, true);
        const lightsIm = make(place(lights), CarFleet.lightMat, false, true);
        if (lod === 1) bodyIm.userData.smallShadow = true;
        lightsIm.userData.noAo = true;
        this.cells[bi * 2 + lod] = { body: bodyIm, lights: lightsIm, rest: restG, paint: paintG, n: 0 };
      }
    });
    this.tris[0] /= BODIES.length; this.tris[1] /= BODIES.length;
  }

  /** The parts of one body in one LOD (car frame) and their GLB material. */
  cell(body: number, lod: 0 | 1): { rest: THREE.BufferGeometry; paint: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } { const c = this.cells[body * 2 + lod]; return { rest: c.rest, paint: c.paint, material: this.srcMat as THREE.MeshStandardMaterial }; }
  /** Start of a frame: nothing is drawn until `put` places it. */
  begin(): void { for (const c of this.cells) c.n = 0; this.nearestLod1 = 1e9; }
  /** Squared distance of the nearest car drawn in LOD1 since `begin` (browser checks: none may be nearer than the LOD0 range). */
  nearestLod1 = 1e9;

  /** One car: body index (BODIES), LOD 0 or 1, its matrix, paint colour, brightness of its tail lamps (1: lit, the brake lights; TAIL_OFF: not braking). Cars beyond the capacity are dropped. */
  put(body: number, lod: 0 | 1, m: THREE.Matrix4, colour: THREE.Color, d2 = 0, tail = 1): void {
    if (lod === 1 && d2 < this.nearestLod1) this.nearestLod1 = d2;
    const c = this.cells[body * 2 + lod]; if (c.n >= this.capacity) return;
    c.body.setMatrixAt(c.n, m); c.lights.setMatrixAt(c.n, m); c.body.setColorAt(c.n, colour); c.lights.setColorAt(c.n, CarFleet.tail.setScalar(tail)); c.n++;
  }

  /** End of a frame: counts and uploads. */
  end(): void {
    for (const c of this.cells) {
      for (const im of [c.body, c.lights]) { im.count = c.n; im.visible = c.n > 0; im.instanceMatrix.needsUpdate = true; }
      if (c.body.instanceColor) c.body.instanceColor.needsUpdate = true;
      if (c.lights.instanceColor) c.lights.instanceColor.needsUpdate = true;
    }
  }

  /** Draw calls the fleet adds right now (meshes with cars in them; the shadow pass draws `body` again). */
  drawn(): number { let n = 0; for (const c of this.cells) if (c.n) n += 2; return n; }
  dispose(): void { this.group.removeFromParent(); for (const c of this.cells) { for (const im of [c.body, c.lights]) { im.geometry.dispose(); im.dispose(); } c.rest.dispose(); c.paint.dispose(); } }
}

/** S0007 03: the lamp material with the instance colour applied to the tail lamps only (the red vertex colours): the brake lights follow braking, head lamps
 *  and indicators keep their colour. No extra draw call. */
function tailTinted(m: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `
#if defined( USE_COLOR_ALPHA )
  vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
  vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  #ifdef USE_COLOR
    float tailLamp = step( 0.25, color.r ) * ( 1.0 - step( 0.15, color.g ) ) * ( 1.0 - step( 0.15, color.b ) );
    vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, tailLamp );
  #else
    vColor.xyz *= instanceColor.xyz;
  #endif
#endif`);
  };
  m.customProgramCacheKey = () => 'car-tail-lamps';
  return m;
}

/** A copy of a part with the paint mask (1: the paint, tinted by the instance colour; 0: the rest, own colours). */
function masked(g: THREE.BufferGeometry, paint: 0 | 1): THREE.BufferGeometry {
  const c = g.clone(); c.setAttribute('paintMask', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count).fill(paint), 1)); return c;
}
/** S0015 05: the body material with the instance colour applied to the paint only (paintMask), so rest and paint are one draw call. */
function paintMasked(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'attribute float paintMask;\nvoid main() {')
      .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.xyz *= instanceColor.xyz;', 'vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, paintMask );'));
  };
  m.customProgramCacheKey = () => 'car-paint-mask';
  return m;
}

/** LOD for a car at squared distance d2 from the camera. */
export const lodAt = (d2: number, range: number): 0 | 1 => (d2 < range * range ? 0 : 1);

/** Parked cars of the near ring: fixed places [x, y, z, heading], nearest first; `setCount` shows the first n, `refresh` picks the LOD by the camera. */
export class ParkedCars {
  static latest: ParkedCars | null = null;       // for the browser checks
  readonly fleet: CarFleet;
  private n: number; private shown: number;
  private looks: { body: number; colour: THREE.Color }[];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  private cam = new THREE.Vector3(); private lastCam = new THREE.Vector3(1e9, 0, 1e9); private lastShown = -1; private lastRange = -1;
  constructor(src: THREE.Object3D, readonly list: number[][], parent: THREE.Object3D, readonly rangeOf: () => number) {
    this.fleet = new CarFleet(src, Math.max(1, list.length)); parent.add(this.fleet.group);
    this.n = this.shown = list.length; ParkedCars.latest = this;
    this.looks = list.map((_, i) => { const l = carLook(PARKED_SEED, i); return { body: l.body, colour: new THREE.Color(l.colour) }; });
  }
  /** The parked cars as the camera sees them now (browser checks): world x, z, heading, body, LOD (-1: not shown). */
  spots(): { x: number; z: number; r: number; body: number; shown: boolean; lod: number }[] {
    const v = new THREE.Vector3(); return this.list.map(([x, y, z, r], i) => { this.fleet.group.localToWorld(v.set(x, y, z)); return { x: v.x, z: v.z, r, body: this.looks[i].body, shown: i < this.shown, lod: this.lods[i] ?? -1 }; });
  }
  get count(): number { return this.n; }
  setCount(k: number): void { this.shown = Math.max(0, Math.min(this.n, Math.round(k))); }
  /** Re-bins the cars when the camera moved more than 3 m, the count or the range changed. `world`: the camera position in the world. */
  refresh(world: THREE.Vector3, force = false): void {
    const range = this.rangeOf();
    if (!force && this.shown === this.lastShown && range === this.lastRange && world.distanceToSquared(this.lastCam) < 9) return;
    if (range <= 0 && (this.shown !== this.lastShown || range !== this.lastRange || force || !this.merged)) {       // S0007 07 review (Low draw calls): no LOD0, nothing changes with the camera
      this.lastShown = this.shown; this.lastRange = range; this.lastCam.copy(world);
      if (this.mergeAll()) { this.fleet.begin(); this.fleet.end(); this.lods = this.list.map(() => 1); return; }
    }
    if (range <= 0 && this.merged) return;
    this.dropMerged();
    this.lastShown = this.shown; this.lastRange = range; this.lastCam.copy(world);
    this.cam.copy(world); this.fleet.group.worldToLocal(this.cam);
    this.fleet.begin();
    for (let i = 0; i < this.shown; i++) {
      const [x, y, z, r] = this.list[i];
      this.q.setFromAxisAngle(this.up, r); this.m.compose(this.p.set(x, y, z), this.q, this.one);
      const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
      const d2 = dx * dx + dy * dy + dz * dz, lod = lodAt(d2, range); this.lods[i] = lod;
      this.fleet.put(this.looks[i].body, lod, this.m, this.looks[i].colour, d2, TAIL_OFF);       // S0007 05: a parked car does not brake
    }
    this.fleet.end();
  }
  private up = new THREE.Vector3(0, 1, 0); private lods: number[] = [];
  /** S0007 07 review: with no LOD0 (Low) the shown parked cars are one mesh in their far LOD, their paint as vertex colours: one draw call instead of up to
   *  14 (seven bodies, two meshes each). Their lamps are left out (a parked car's are off, a few pixels at that LOD). False when the parts do not merge. */
  private merged: THREE.Mesh | null = null;
  private mergeAll(): boolean {
    this.dropMerged();
    const parts: THREE.BufferGeometry[] = [], white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < this.shown; i++) {
      const [x, y, z, r] = this.list[i], c = this.fleet.cell(this.looks[i].body, 1);
      this.q.setFromAxisAngle(this.up, r); this.m.compose(this.p.set(x, y, z), this.q, this.one);
      for (const [part, col] of [[c.rest, white], [c.paint, this.looks[i].colour]] as [THREE.BufferGeometry, THREE.Color][]) {
        const g = part.clone().applyMatrix4(this.m), n = g.attributes.position.count, a = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) { a[3 * k] = col.r; a[3 * k + 1] = col.g; a[3 * k + 2] = col.b; }
        g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g);
      }
    }
    if (!parts.length) return true;
    const g = mergeGeometries(parts); for (const q of parts) q.dispose();
    if (!g) return false;
    const mat = this.fleet.cell(0, 1).material.clone(); mat.vertexColors = true;
    this.merged = new THREE.Mesh(g, mat); this.merged.name = 'parked-merged'; this.merged.castShadow = this.merged.receiveShadow = true;
    this.fleet.group.add(this.merged); return true;
  }
  private dropMerged(): void { if (!this.merged) return; this.merged.removeFromParent(); this.merged.geometry.dispose(); (this.merged.material as THREE.Material).dispose(); this.merged = null; }
}
