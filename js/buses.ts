// Kosice city buses (S0005 08): the DPMK articulated 18 m bus and the solo 12 m bus of assets/levels/kosice/buses.glb (scripts/blender/bus.py),
// drawn as instanced meshes for the bus slots of the traffic in js/world.ts. The articulated bus is three instances (front section, bellows,
// rear section) placed by the traffic, so it bends at the joint; the wheels are their own instances and roll (front wheels also steer).
// Frames (game, forward +z): bus12 has its origin on the rear axle, the bus18 parts on the joint pivot. The GLB nodes carry the right-hand wheel
// positions in `extras.wheels` ([x, y, z, kind]: 1 single, 2 twin); the left wheels mirror x.
import * as THREE from 'three';
import { BUS_AXLES } from './core/bus-pose.js';
import { Riders } from './passengers.js';
import { setBusSeats } from './core/passengers.js';
import type { BusSeats } from './core/passengers.js';

export const BUS = { ...BUS_AXLES, wheelR: 0.5 };      // the axles and lengths: js/core/bus-pose.ts (the road simulation poses the bus with them)
// distance behind the front axle of the rear end (for car following)
export const busTail = (art: boolean) => (art ? BUS.len18 : BUS.len12) - BUS.front;

type Part = 'bus12' | 'bus18_front' | 'bus18_bellows' | 'bus18_rear';
const PARTS: Part[] = ['bus12', 'bus18_front', 'bus18_bellows', 'bus18_rear'];
type Wheel = [number, number, number, number];

const m4 = new THREE.Matrix4(), w4 = new THREE.Matrix4(), r4 = new THREE.Matrix4(), s4 = new THREE.Matrix4(), flip = new THREE.Matrix4().makeRotationY(Math.PI);
const hide = new THREE.Matrix4().makeScale(0, 0, 0);

const BUS_DOORS = {
  bus12: [7.5, 2.6, -1.5],
  bus18_front: [9.15, 5.0],
  bus18_rear: [-1.7, -6.5],
} as const;

export class BusFleet {
  readonly group = new THREE.Group();
  private body = {} as Record<Part, THREE.InstancedMesh>;
  private glass: Partial<Record<Part, THREE.InstancedMesh>> = {};      // S0007 08: see-through glazing (LOD0 only; LOD1 has opaque glass in the body)
  private wheel: THREE.InstancedMesh[] = [];          // [single, twin]
  private doorGlow: THREE.InstancedMesh;
  private doorLeaf: THREE.InstancedMesh;
  private doorStep: THREE.InstancedMesh;
  private wheels = {} as Record<Part, Wheel[]>;
  private used = [0, 0];
  private usedDoors = [0, 0];
  readonly tris: number;
  /** S0007 08: the passengers, on the seats of the model, drawn only behind its see-through glass (LOD0; on Low the glass is opaque). Their counts run all
   *  the same (js/passengers.ts `riding`). */
  readonly riders: Riders | null = null;

  /** `src`: the GLB scene; `slots`: how many buses at most; `lod`: 0 near detail, 1 the light version (Low quality). */
  constructor(src: THREE.Object3D, readonly slots: number, lod = 0) {
    this.group.name = 'buses';
    const find = (name: string): THREE.Mesh | null => {
      let hit: THREE.Mesh | null = null;
      src.traverse((o) => { if (!hit && (o.name === `${name}_LOD${lod}` || o.name === `${name}_LOD0`) && (o as THREE.Mesh).isMesh) hit = o as THREE.Mesh; });
      return hit;
    };
    let tris = 0;
    const make = (mesh: THREE.Mesh, n: number) => {
      const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, n);
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = n;
      for (let i = 0; i < n; i++) im.setMatrixAt(i, hide);
      this.group.add(im); return im;
    };
    for (const p of PARTS) {
      const mesh = find(p); if (!mesh) throw new Error(`buses.glb has no ${p}`);
      this.body[p] = make(mesh, slots); this.body[p].name = p;
      const ex = (mesh.userData.wheels ?? mesh.parent?.userData.wheels) as string | Wheel[] | undefined;
      this.wheels[p] = typeof ex === 'string' ? JSON.parse(ex) : ex ?? [];
      tris += (mesh.geometry.index?.count ?? 0) / 3;
      let g: THREE.Mesh | null = null;
      if (lod === 0) src.traverse((o) => { if (!g && o.name === `${p}_glass_LOD0` && (o as THREE.Mesh).isMesh) g = o as THREE.Mesh; });
      if (g) { const im = make(g, slots); im.name = `${p}-glass`; im.castShadow = false; im.receiveShadow = false; this.glass[p] = im; tris += ((g as THREE.Mesh).geometry.index?.count ?? 0) / 3; }
    }
    ['bus_wheel', 'bus_wheel2'].forEach((n, k) => {
      const mesh = find(n); if (!mesh) throw new Error(`buses.glb has no ${n}`);
      this.wheel[k] = make(mesh, slots * (k === 0 ? 2 : 4)); this.wheel[k].castShadow = false;
    });
    const dg = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 1.92, 1.24), new THREE.MeshStandardMaterial({ color: 0x1e2832, roughness: 0.75, emissive: 0x2a2010, emissiveIntensity: 0.45 }), slots * 4);
    const dl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 1.92, 0.58), new THREE.MeshStandardMaterial({ color: 0x1d84d2, roughness: 0.45 }), slots * 8);
    const ds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.04, 1.24), new THREE.MeshStandardMaterial({ color: 0xe6c84a, roughness: 0.6 }), slots * 4);
    for (const im of [dg, dl, ds]) { im.name = 'bus-door'; im.frustumCulled = false; im.count = 0; this.group.add(im); }
    this.doorGlow = dg; this.doorLeaf = dl; this.doorStep = ds;
    this.tris = tris;
    // the seats of the model (extras.seats of each body node): where the passengers sit; drawn only behind see-through glass (none on Low: LOD1 has opaque glass)
    const seats: BusSeats = {};
    for (const p of PARTS) { if (p === 'bus18_bellows') continue; let m: THREE.Object3D | null = null; src.traverse((o) => { if (!m && o.name === `${p}_LOD0`) m = o; }); const ex = ((m as THREE.Object3D | null)?.userData.seats ?? (m as THREE.Object3D | null)?.parent?.userData.seats) as string | BusSeats[string] | undefined; if (ex) seats[p] = typeof ex === 'string' ? JSON.parse(ex) : ex; }
    setBusSeats(seats);
    if (Object.keys(this.glass).length && Object.keys(seats).length) { this.riders = new Riders(slots * 16, 'bus-passenger'); this.group.add(this.riders.group); }
  }

  /** Start of a frame: every slot hidden until `put` places it. */
  begin(): void { for (const p of PARTS) for (let i = 0; i < this.slots; i++) { this.body[p].setMatrixAt(i, hide); this.glass[p]?.setMatrixAt(i, hide); } this.used = [0, 0]; this.usedDoors = [0, 0]; this.riders?.begin(); }

  /** One bus in slot `i`. `front`: matrix of bus12 (origin on the rear axle) or of the bus18 front section (origin on the pivot);
   *  `rear`: bus18 rear section (origin on the pivot), null for the solo bus. `roll`: wheel turn in radians, `steer`: front wheel angle; `doorOpen`: 0..1 while stopped at a bus stop;
   *  `key`: the bus's passengers (js/passengers.ts), none drawn without it. */
  put(i: number, front: THREE.Matrix4, rear: THREE.Matrix4 | null, bellows: THREE.Matrix4 | null, roll: number, steer: number, doorOpen = 0, key = ''): void {
    if (this.riders && key) { if (rear) { this.riders.put(key, 'bus18', 'bus18_front', front); this.riders.put(key, 'bus18', 'bus18_rear', rear); } else this.riders.put(key, 'bus12', 'bus12', front); }
    const sec: [Part, THREE.Matrix4][] = rear && bellows ? [['bus18_front', front], ['bus18_rear', rear], ['bus18_bellows', bellows]] : [['bus12', front]];
    for (const [p, M] of sec) {
      this.body[p].setMatrixAt(i, M); this.glass[p]?.setMatrixAt(i, M);
      for (const [x, y, z, kind] of this.wheels[p]) {
        const steered = kind === 1 ? steer : 0;
        for (const wx of [x, -x]) {
          // the right wheels (x < 0) have their outer face toward -x: the wheel model (outer face +x) turns half round
          w4.makeTranslation(wx, y, z); s4.makeRotationY(steered); r4.makeRotationX(wx < 0 ? -roll : roll);
          m4.copy(M).multiply(w4).multiply(s4); if (wx < 0) m4.multiply(flip); m4.multiply(r4);
          const k = kind === 1 ? 0 : 1; this.wheel[k].setMatrixAt(this.used[k]++, m4);
        }
      }
      if (doorOpen > 0.02 && p !== 'bus18_bellows') {
        for (const dz of BUS_DOORS[p]) {
          if (this.usedDoors[0] >= this.doorGlow.instanceMatrix.count) break;
          w4.makeTranslation(-1.285, 1.32, dz); m4.copy(M).multiply(w4); this.doorGlow.setMatrixAt(this.usedDoors[0], m4);
          w4.makeTranslation(-1.34, 0.30, dz); s4.makeScale(1, 1, doorOpen); m4.copy(M).multiply(w4).multiply(s4); this.doorStep.setMatrixAt(this.usedDoors[0], m4);
          this.usedDoors[0]++;
          const slide = 0.31 + doorOpen * 0.54;
          w4.makeTranslation(-1.30, 1.32, dz + slide); m4.copy(M).multiply(w4); this.doorLeaf.setMatrixAt(this.usedDoors[1]++, m4);
          w4.makeTranslation(-1.30, 1.32, dz - slide); m4.copy(M).multiply(w4); this.doorLeaf.setMatrixAt(this.usedDoors[1]++, m4);
        }
      }
    }
  }

  /** End of a frame: hide the wheels no bus took, upload the matrices. */
  end(): void {
    this.riders?.end();
    this.wheel.forEach((im, k) => { for (let j = this.used[k]; j < im.count; j++) im.setMatrixAt(j, hide); im.instanceMatrix.needsUpdate = true; });
    for (const p of PARTS) { this.body[p].instanceMatrix.needsUpdate = true; const g = this.glass[p]; if (g) g.instanceMatrix.needsUpdate = true; }
    this.doorGlow.count = this.doorStep.count = this.usedDoors[0]; this.doorLeaf.count = this.usedDoors[1];
    this.doorGlow.instanceMatrix.needsUpdate = this.doorLeaf.instanceMatrix.needsUpdate = this.doorStep.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.riders?.dispose(); this.group.removeFromParent(); for (const im of [...Object.values(this.body), ...Object.values(this.glass), ...this.wheel, this.doorGlow, this.doorLeaf, this.doorStep]) im.dispose(); }
}
