// The round stone benches of the square between Aupark and the monument (S0008 05), instanced: one InstancedMesh per shape (drum, ring, kerb), a unit outer radius
// scaled in the plane by the bench size. Plain data and footprints: js/core/square.ts (the placement plan keeps everything else off them, the people sit on the rim).
// The young trees in the middle of a ring or kerb are ordinary trees of the plan (js/vegetation.ts); the grass round them is part of the mesh, drawn in vertex colours.
import * as THREE from 'three';
import { FOOT, INNER } from './core/square.js';
import type { BenchClass, SquareSpec } from './core/square.js';

const SEG = 20, STONE = [0.60, 0.58, 0.55], TOP = [0.70, 0.68, 0.64], FOOTING = [0.56, 0.55, 0.52], GRASS = [0.36, 0.56, 0.24];
const SEAT = 0.52, SLAB = 0.06, Y = 0.03;           // seat height above the footing plane (RIM_TOP 0.55 in the world with the 5 cm footway plane), footing slab height, lift over the paving

/** Flat-shaded lathe parts with explicit normals, so a hard edge stays hard. */
class Parts {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  private tri(a: number[], b: number[], c: number[], n: number[], k: number[]): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const g = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) [b, c] = [c, b];
    for (const p of [a, b, c]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(k[0], k[1], k[2]); }
  }
  /** A cylinder wall of radius r between two heights; `out` false faces the axis. */
  wall(r: number, y0: number, y1: number, k: number[], out = true): void {
    for (let i = 0; i < SEG; i++) {
      const a0 = 2 * Math.PI * i / SEG, a1 = 2 * Math.PI * (i + 1) / SEG, am = (a0 + a1) / 2, s = out ? 1 : -1, n = [Math.cos(am) * s, 0, Math.sin(am) * s];
      const p = (a: number, y: number): number[] => [Math.cos(a) * r, y, Math.sin(a) * r];
      this.tri(p(a0, y0), p(a1, y0), p(a1, y1), n, k); this.tri(p(a0, y0), p(a1, y1), p(a0, y1), n, k);
    }
  }
  /** A flat ring (or disc, r0 = 0) at height y, facing up or down. */
  flat(r0: number, r1: number, y: number, k: number[], up = true): void {
    for (let i = 0; i < SEG; i++) {
      const a0 = 2 * Math.PI * i / SEG, a1 = 2 * Math.PI * (i + 1) / SEG, n = [0, up ? 1 : -1, 0];
      const p = (a: number, r: number): number[] => [Math.cos(a) * r, y, Math.sin(a) * r];
      if (r0 === 0) this.tri(p(a0, r1), p(a1, r1), [0, y, 0], n, k);
      else { this.tri(p(a0, r0), p(a1, r0), p(a1, r1), n, k); this.tri(p(a0, r0), p(a1, r1), p(a0, r1), n, k); }
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** The unit shape of a class: outer radius 1, footing radius FOOT, seat 0.52 m above the paving, 0.55 in the world. */
export function benchGeometry(cls: BenchClass): THREE.BufferGeometry {
  const P = new Parts(), ri = INNER[cls];
  P.wall(FOOT, 0, SLAB, FOOTING); P.flat(cls === 'drum' ? 0 : ri, FOOT, SLAB, FOOTING);
  if (cls === 'drum') {
    P.wall(0.94, SLAB, SEAT - 0.05, STONE); P.flat(0.94, 1.03, SEAT - 0.05, STONE, false); P.wall(1.03, SEAT - 0.05, SEAT, TOP); P.flat(0, 1.03, SEAT, TOP);
  } else if (cls === 'ring') {
    P.wall(1, SLAB, SEAT, STONE); P.flat(ri, 1, SEAT, TOP);
    P.wall(ri, 0.14, SEAT, STONE, false); P.flat(0, ri, 0.14, GRASS);
  } else {      // kerb: a low stone ring round the grass of a tree
    P.wall(1, SLAB, 0.2, STONE); P.flat(ri, 1, 0.2, TOP);
    P.wall(ri, 0.12, 0.2, STONE, false); P.flat(0, ri, 0.12, GRASS);
  }
  return P.geometry();
}

/** The benches of a square as a group of instanced meshes (null when there are none). */
export function buildSquareBenches(spec: SquareSpec): THREE.Group | null {
  if (!spec.benches.length) return null;
  const group = new THREE.Group(); group.name = 'square-benches';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const cls of ['drum', 'ring', 'kerb'] as BenchClass[]) {
    const list = spec.benches.filter((b) => b.cls === cls); if (!list.length) continue;
    const im = new THREE.InstancedMesh(benchGeometry(cls), mat, list.length); im.name = `square-bench-${cls}`;
    list.forEach((b, i) => { pos.set(b.x, Y, b.z); sc.set(b.s, 1, b.s); m.compose(pos, q, sc); im.setMatrixAt(i, m); });
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; group.add(im);
  }
  return group;
}
