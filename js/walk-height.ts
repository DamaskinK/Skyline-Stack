// Reads the tops of the near ring (kerbs, park kerbs, steps) and of the landmark models (the first LOD of each) into a `WalkHeight` (S0006 33): the up-facing triangles are rasterised on a 10 cm grid, but only where a walking route passes (a few metres round it), so the cost is a pass over the triangles, once per plot.
import * as THREE from 'three';
import { WalkHeight, TOP_CELL, COARSE } from './core/walk-height.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _box = new THREE.Box3();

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
  const C = TOP_CELL, invC = 1 / C, invCoarse = 1 / COARSE;
  for (const m of meshes) {
    const geo = m.geometry, pos = geo.getAttribute('position'), idx = geo.index; if (!pos) continue;
    const wm = m.matrixWorld;
    if (geo.boundingBox) {
      _box.copy(geo.boundingBox).applyMatrix4(wm);
      if (_box.max.y < 0.08 || _box.min.y > 1.3) continue;
    }
    const te = wm.elements;
    const m0 = te[0], m1 = te[1], m2 = te[2], m4 = te[4], m5 = te[5], m6 = te[6], m8 = te[8], m9 = te[9], m10 = te[10], m12 = te[12], m13 = te[13], m14 = te[14];
    const direct = !(pos as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && pos.itemSize === 3 && pos.array instanceof Float32Array;
    const arr = direct ? (pos.array as Float32Array) : null;
    const idxArr = idx ? idx.array : null;
    const nt = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < nt; t++) {
      let ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number;
      if (arr) {
        const b3 = 3 * t;
        const o0 = (idxArr ? idxArr[b3] : b3) * 3;
        const o1 = (idxArr ? idxArr[b3 + 1] : b3 + 1) * 3;
        const o2 = (idxArr ? idxArr[b3 + 2] : b3 + 2) * 3;
        const x0r = arr[o0], y0r = arr[o0 + 1], z0r = arr[o0 + 2];
        const x1r = arr[o1], y1r = arr[o1 + 1], z1r = arr[o1 + 2];
        const x2r = arr[o2], y2r = arr[o2 + 1], z2r = arr[o2 + 2];
        ay = m1 * x0r + m5 * y0r + m9 * z0r + m13;
        by = m1 * x1r + m5 * y1r + m9 * z1r + m13;
        cy = m1 * x2r + m5 * y2r + m9 * z2r + m13;
        if (ay < 0.08 && by < 0.08 && cy < 0.08) continue;
        if (ay > 1.3 && by > 1.3 && cy > 1.3) continue;
        ax = m0 * x0r + m4 * y0r + m8 * z0r + m12;
        az = m2 * x0r + m6 * y0r + m10 * z0r + m14;
        bx = m0 * x1r + m4 * y1r + m8 * z1r + m12;
        bz = m2 * x1r + m6 * y1r + m10 * z1r + m14;
        cx = m0 * x2r + m4 * y2r + m8 * z2r + m12;
        cz = m2 * x2r + m6 * y2r + m10 * z2r + m14;
      } else {
        const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
        _a.fromBufferAttribute(pos, i0).applyMatrix4(wm); _b.fromBufferAttribute(pos, i1).applyMatrix4(wm); _c.fromBufferAttribute(pos, i2).applyMatrix4(wm);
        ax = _a.x; ay = _a.y; az = _a.z; bx = _b.x; by = _b.y; bz = _b.z; cx = _c.x; cy = _c.y; cz = _c.z;
        if (ay < 0.08 && by < 0.08 && cy < 0.08) continue;
        if (ay > 1.3 && by > 1.3 && cy > 1.3) continue;
      }
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      if (ny <= 0 || ny * ny < 0.09 * (nx * nx + ny * ny + nz * nz)) continue;      // up-facing only (ny >= 0.3 * |n|)
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      if (ay >= 0.08 && ay <= 1.3) wh.addTop(ax, az, ay);
      if (by >= 0.08 && by <= 1.3) wh.addTop(bx, bz, by);
      if (cy >= 0.08 && cy <= 1.3) wh.addTop(cx, cz, cy);
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const cx0 = Math.floor(x0 * invCoarse), cx1 = Math.floor(x1 * invCoarse), cz0 = Math.floor(z0 * invCoarse), cz1 = Math.floor(z1 * invCoarse);
      if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) > 6400) continue;                                    // a hall floor or a field: nobody walks on it
      const invD = 1 / d, k1x = (bz - cz) * invD, k1z = (cx - bx) * invD, k2x = (cz - az) * invD, k2z = (ax - cx) * invD;
      for (let gx = cx0; gx <= cx1; gx++) for (let gz = cz0; gz <= cz1; gz++) {
        if (!wh.isAllowed((gx + 0.5) * COARSE, (gz + 0.5) * COARSE)) continue;                   // only the cells a route passes
        const ix0 = Math.max(Math.floor(x0 * invC), Math.round(gx * COARSE * invC)), ix1 = Math.min(Math.floor(x1 * invC), Math.round((gx + 1) * COARSE * invC) - 1);
        const iz0 = Math.max(Math.floor(z0 * invC), Math.round(gz * COARSE * invC)), iz1 = Math.min(Math.floor(z1 * invC), Math.round((gz + 1) * COARSE * invC) - 1);
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = (ix + 0.5) * C, dx = x - cx;
          for (let iz = iz0; iz <= iz1; iz++) {
            const z = (iz + 0.5) * C, dz = z - cz;
            const l1 = k1x * dx + k1z * dz, l2 = k2x * dx + k2z * dz, l3 = 1 - l1 - l2;
            if (l1 < 0 || l2 < 0 || l3 < 0) continue;
            wh.addTop(x, z, l1 * ay + l2 * by + l3 * cy);
          }
        }
      }
    }
  }
  return wh;
}
