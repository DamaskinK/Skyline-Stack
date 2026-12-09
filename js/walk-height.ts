// Reads the tops of the near ring (kerbs, park kerbs, steps) and of the landmark models (the first LOD of each) into a `WalkHeight` (S0006 33): the up-facing triangles are rasterised on a 10 cm grid, but only where a walking route passes (a few metres round it), so the cost is a pass over the triangles, once per plot.
import * as THREE from 'three';
import { WalkHeight, TOP_CELL, COARSE } from './core/walk-height.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Vector3();

export function bakeWalkHeights(routes: { p: number[] }[], roots: (THREE.Object3D | null | undefined)[]): WalkHeight {
  const wh = new WalkHeight();
  for (const r of routes) {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const x0 = r.p[i], z0 = r.p[i + 1], x1 = r.p[i + 2], z1 = r.p[i + 3], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.5));
      for (let k = 0; k <= n; k++) wh.allow(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n, 3);       // 3 m: the walker, its lane offset and a dog off to the side
    }
  }
  const meshes: THREE.Mesh[] = [];
  const take = (o: THREE.Object3D): void => { if (o instanceof THREE.LOD) { if (o.levels[0]) take(o.levels[0].object); return; } const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) meshes.push(m); for (const c of o.children) take(c); };
  for (const r of roots) if (r) { r.updateWorldMatrix(true, true); take(r); }
  const C = TOP_CELL;
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position'), idx = m.geometry.index; if (!pos) continue;
    const wm = m.matrixWorld, nt = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < nt; t++) {
      const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      _a.fromBufferAttribute(pos, i0).applyMatrix4(wm); _b.fromBufferAttribute(pos, i1).applyMatrix4(wm); _c.fromBufferAttribute(pos, i2).applyMatrix4(wm);
      if (Math.max(_a.y, _b.y, _c.y) < 0.08) continue;
      _n.crossVectors(_e.subVectors(_b, _a), _c.clone().sub(_a)); if (_n.y <= 0 || _n.y < 0.3 * _n.length()) continue;      // up-facing only
      const x0 = Math.min(_a.x, _b.x, _c.x), x1 = Math.max(_a.x, _b.x, _c.x), z0 = Math.min(_a.z, _b.z, _c.z), z1 = Math.max(_a.z, _b.z, _c.z);
      for (const v of [_a, _b, _c]) wh.addTop(v.x, v.z, v.y);
      const d = (_b.z - _c.z) * (_a.x - _c.x) + (_c.x - _b.x) * (_a.z - _c.z); if (Math.abs(d) < 1e-9) continue;
      const cx0 = Math.floor(x0 / COARSE), cx1 = Math.floor(x1 / COARSE), cz0 = Math.floor(z0 / COARSE), cz1 = Math.floor(z1 / COARSE);
      if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) > 6400) continue;                                    // a hall floor or a field: nobody walks on it
      for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
        if (!wh.isAllowed((cx + 0.5) * COARSE, (cz + 0.5) * COARSE)) continue;                   // only the cells a route passes
        const ix0 = Math.max(Math.floor(x0 / C), Math.round(cx * COARSE / C)), ix1 = Math.min(Math.floor(x1 / C), Math.round((cx + 1) * COARSE / C) - 1);
        const iz0 = Math.max(Math.floor(z0 / C), Math.round(cz * COARSE / C)), iz1 = Math.min(Math.floor(z1 / C), Math.round((cz + 1) * COARSE / C) - 1);
        for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
          const x = (ix + 0.5) * C, z = (iz + 0.5) * C;
          const l1 = ((_b.z - _c.z) * (x - _c.x) + (_c.x - _b.x) * (z - _c.z)) / d, l2 = ((_c.z - _a.z) * (x - _c.x) + (_a.x - _c.x) * (z - _c.z)) / d, l3 = 1 - l1 - l2;
          if (l1 < 0 || l2 < 0 || l3 < 0) continue;
          wh.addTop(x, z, l1 * _a.y + l2 * _b.y + l3 * _c.y);
        }
      }
    }
  }
  return wh;
}
