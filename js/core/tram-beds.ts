// The track beds of the tram lines as they are drawn (S0006, S0028; moved here from js/trams.ts in S0029 so that the city tiles are baked with the same beds as the near
// ring): paved beside a road or on a crossing, grass elsewhere, and the aprons between tracks that run side by side or part. Pure and deterministic, no Three.js.
import { BED_W, padBox, platformRing } from './placement.js';
import type { Plan } from './placement.js';
import { boxHit, pointInRing, pointLine, ringBox, roadLine } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import type { OsmExtract } from '../types.js';

export interface TramBeds { runs: { p: Line; paved: boolean }[]; pavedAprons: Ring[]; grassAprons: Ring[] }
/** Resamples tram lines at ~1 m resolution and splits each track into clean paved vs grass runs:
 *  - classifies against drawn road ribbons & junction fills (instead of coarse raw OSM segment midpoints),
 *  - bridges short grass slivers (< 14 m) inside junctions and short grass stubs (< 10 m) between a crossing footpath and a road (hiding the seam cleanly under the footpath),
 *  - synchronizes parallel tracks across open grass-to-paved transitions so double-track corridors end flush,
 *  - generates apron bridge quads for BOTH paved and grass converging/parallel track pairs so no cobblestone cracks or wedges bleed through. */
export function buildTramBeds(osm: OsmExtract, plan: Plan): TramBeds {
  const lines = plan.tramLines;
  interface Seg { x0: number; z0: number; x1: number; z1: number; mx: number; mz: number; tx: number; tz: number; len: number }
  const tracks: Seg[][] = lines.map((r) => {
    const segs: Seg[] = [];
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      const n = Math.max(1, Math.ceil(l / 1.0)), tx = dx / l, tz = dz / l;
      for (let k = 0; k < n; k++) {
        const x0 = ax + dx * k / n, z0 = az + dz * k / n, x1 = ax + dx * (k + 1) / n, z1 = az + dz * (k + 1) / n;
        segs.push({ x0, z0, x1, z1, mx: (x0 + x1) / 2, mz: (z0 + z1) / 2, tx, tz, len: l / n });
      }
    }
    return segs;
  });

  const carRoads = osm.roads.filter((r) => (r.k === 'main' || r.k === 'street' || r.k === 'lane') && r.p.length >= 4)
    .map((r) => { const l = roadLine(r.p, r.w); return { l, h: r.w / 2, box: ringBox(l) }; });
  const fills = plan.fills.map((r) => ({ r, box: ringBox(r) }));
  const footPaths = plan.paths.filter((q) => q.p.length >= 4).map((q) => ({ p: q.p, h: q.w / 2, box: ringBox(q.p) }));

  const onRoad = (x: number, z: number): boolean => {
    for (const c of carRoads) if (x >= c.box[0] - c.h - 2.4 && x <= c.box[2] + c.h + 2.4 && z >= c.box[1] - c.h - 2.4 && z <= c.box[3] + c.h + 2.4 && pointLine(x, z, c.l) < c.h + 2.2) return true;
    for (const f of fills) if (x >= f.box[0] && x <= f.box[2] && z >= f.box[1] && z <= f.box[3] && pointInRing(f.r, x, z)) return true;
    return false;
  };
  const onFoot = (x: number, z: number): boolean => {
    for (const fp of footPaths) if (x >= fp.box[0] - fp.h && x <= fp.box[2] + fp.h && z >= fp.box[1] - fp.h && z <= fp.box[3] + fp.h && pointLine(x, z, fp.p) < fp.h) return true;
    return false;
  };

  const rawRoad = tracks.map((segs) => segs.map((s) => onRoad(s.mx, s.mz)));
  const rawFoot = tracks.map((segs) => segs.map((s) => onFoot(s.mx, s.mz)));
  const pavedFlag = rawRoad.map((a) => a.slice());

  const bridgeShortGrass = (minRun: number): void => {
    tracks.forEach((segs, li) => {
      const p = pavedFlag[li], m = segs.length;
      for (let i = 0; i < m;) {
        if (p[i]) { i++; continue; }
        let j = i, len = 0;
        while (j < m && !p[j]) { len += segs[j].len; j++; }
        if (i > 0 && j < m && len < minRun) for (let k = i; k < j; k++) p[k] = true;
        i = j;
      }
    });
  };
  bridgeShortGrass(14);

  // Eliminate stranded short grass slivers (< 10 m) between a crossing footpath and a paved road crossing:
  // terminate grass cleanly at the centerline of the footpath (masked from above by the cobblestone path at LAYER.path).
  tracks.forEach((segs, li) => {
    const p = pavedFlag[li], f = rawFoot[li], m = segs.length;
    for (let i = 0; i < m;) {
      if (p[i]) { i++; continue; }
      let j = i; while (j < m && !p[j]) j++;
      if (i > 0) {
        let len = 0, fa = -1, fb = -1;
        for (let k = i; k < j && len < 10; k++) {
          if (f[k]) { if (fa < 0) fa = k; fb = k; } else if (fa >= 0) break;
          len += segs[k].len;
        }
        if (fa >= 0) { const mid = Math.floor((fa + fb) / 2); for (let k = i; k <= mid; k++) p[k] = true; }
      }
      if (j < m) {
        let len = 0, fa = -1, fb = -1;
        for (let k = j - 1; k >= i && len < 10; k--) {
          if (f[k]) { if (fb < 0) fb = k; fa = k; } else if (fb >= 0) break;
          len += segs[k].len;
        }
        if (fb >= 0) { const mid = Math.ceil((fa + fb) / 2); for (let k = mid; k < j; k++) p[k] = true; }
      }
      i = j;
    }
  });
  bridgeShortGrass(14);

  // Near a footpath crossing along a track, let the footpath itself mask the diagonal grass/paved seam rather than shifting it early.
  const nearFootAlong = tracks.map((segs, li) => {
    const nf = new Array<boolean>(segs.length).fill(false), f = rawFoot[li];
    for (let k = 0; k < segs.length; k++) {
      if (!f[k]) continue;
      nf[k] = true;
      let d = 0; for (let u = k - 1; u >= 0 && d < 5.5; u--) { nf[u] = true; d += segs[u].len; }
      d = 0; for (let u = k + 1; u < segs.length && d < 5.5; u++) { nf[u] = true; d += segs[u].len; }
    }
    return nf;
  });

  // Synchronize parallel double-track corridors at open (non-footpath) transitions so grass ends flush across both tracks.
  const snap = pavedFlag.map((a) => a.slice());
  const trackBoxes: Box4[] = lines.map((r) => ringBox(r.p));
  for (let i = 0; i < tracks.length; i++) {
    const A = tracks[i];
    for (let k = 0; k < A.length; k++) {
      if (snap[i][k] || nearFootAlong[i][k]) continue;
      const s = A[k];
      for (let j = 0; j < tracks.length && !pavedFlag[i][k]; j++) {
        if (j === i || !boxHit(trackBoxes[i], trackBoxes[j], 6)) continue;
        const B = tracks[j];
        for (let u = 0; u < B.length; u++) {
          if (!snap[j][u]) continue;
          const o = B[u], dx = o.mx - s.mx, dz = o.mz - s.mz;
          if (Math.abs(dx) > 5.8 || Math.abs(dz) > 5.8) continue;
          if (Math.abs(s.tx * o.tx + s.tz * o.tz) < 0.85) continue;
          const along = Math.abs(dx * s.tx + dz * s.tz), across = Math.abs(-dx * s.tz + dz * s.tx);
          if (along < 1.2 && across < 5.5) { pavedFlag[i][k] = true; break; }
        }
      }
    }
  }
  bridgeShortGrass(14);

  // Convert per-segment flags into contiguous runs, extending each grass end 15 cm under adjacent paved runs to avoid sub-pixel cracks.
  const runs: { p: Line; paved: boolean }[] = [];
  tracks.forEach((segs, li) => {
    const p = pavedFlag[li], m = segs.length;
    for (let i = 0; i < m;) {
      const kind = p[i]; let j = i;
      while (j < m && p[j] === kind) j++;
      const poly: number[] = [];
      if (!kind && i > 0) poly.push(segs[i].x0 - segs[i].tx * 0.15, segs[i].z0 - segs[i].tz * 0.15);
      poly.push(segs[i].x0, segs[i].z0);
      for (let k = i; k < j; k++) poly.push(segs[k].x1, segs[k].z1);
      if (!kind && j < m) poly.push(segs[j - 1].x1 + segs[j - 1].tx * 0.15, segs[j - 1].z1 + segs[j - 1].tz * 0.15);
      if (poly.length >= 4) runs.push({ p: poly, paved: kind });
      i = j;
    }
  });

  // Bridge gaps/turnout wedges between parallel or converging runs of the same surface kind (both paved AND grass).
  const P = padBox(plan.site.pad), platRings = plan.platforms.map((q) => ({ r: platformRing(lines[q.line], q.s, q.side, q.off ?? 2.75, q.w ?? 2.2, q.r || 7) })).map((o) => ({ ...o, box: ringBox(o.r) }));
  const blocked = (x: number, z: number): boolean => Math.abs(x) > osm.half - 2 || Math.abs(z) > osm.half - 2
    || (x > P[0] - 2 && x < P[2] + 2 && z > P[1] - 2 && z < P[3] + 2)
    || plan.site.buildings.some((b) => x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && pointInRing(b.r, x, z))
    || (plan.site.landmarks ?? []).some((b) => x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && pointInRing(b.r, x, z))
    || platRings.some((b) => x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && pointInRing(b.r, x, z));
  const pavedRunMeta = runs.filter((r) => r.paved).map((r) => ({ p: r.p, box: ringBox(r.p) }));
  const onPavedRun = (x: number, z: number): boolean => pavedRunMeta.some((r) => x >= r.box[0] - BED_W && x <= r.box[2] + BED_W && z >= r.box[1] - BED_W && z <= r.box[3] + BED_W && pointLine(x, z, r.p) < BED_W / 2 - 0.1);
  const sampleRun = (p: Line): [number, number][] => {
    const pts: [number, number][] = [];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, l = Math.hypot(dx, dz), k = Math.max(1, Math.ceil(l / 2));
      for (let s = 0; s < k; s++) pts.push([x0 + dx * s / k, z0 + dz * s / k]);
    }
    if (p.length >= 2) pts.push([p[p.length - 2], p[p.length - 1]]);
    return pts;
  };
  const bridgeKind = (isPaved: boolean, maxDist: number, minPairMax: number): Ring[] => {
    const list = runs.filter((r) => r.paved === isPaved && r.p.length >= 4).map((r) => ({ pts: sampleRun(r.p), box: ringBox(r.p) }));
    const out: Ring[] = [];
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const A = list[a], B = list[b]; if (!boxHit(A.box, B.box, maxDist + 0.5)) continue;
      let minPair = 1e9;
      for (const qa of A.pts) for (const qb of B.pts) { const d = Math.hypot(qa[0] - qb[0], qa[1] - qb[1]); if (d < minPair) minPair = d; }
      if (minPair > minPairMax) continue;
      const nearB = (px: number, pz: number): { d: number; x: number; z: number } => {
        let best = 1e9, bx = 0, bz = 0;
        for (const q of B.pts) { const d = Math.hypot(q[0] - px, q[1] - pz); if (d < best) { best = d; bx = q[0]; bz = q[1]; } }
        return { d: best, x: bx, z: bz };
      };
      for (let i = 0; i + 1 < A.pts.length; i++) {
        const [ax0, az0] = A.pts[i], [ax1, az1] = A.pts[i + 1], n0 = nearB(ax0, az0), n1 = nearB(ax1, az1);
        if (n0.d > maxDist || n1.d > maxDist || Math.max(n0.d, n1.d) < 0.8) continue;
        const bSpan = Math.hypot(n1.x - n0.x, n1.z - n0.z); if (bSpan > 6.5) continue;
        const mx = (ax0 + ax1 + n0.x + n1.x) / 4, mz = (az0 + az1 + n0.z + n1.z) / 4;
        if (blocked(mx, mz)) continue;
        if (!isPaved && (onRoad(mx, mz) || onPavedRun(mx, mz))) continue;
        if (bSpan < 0.08) { out.push([ax0, az0, ax1, az1, n0.x, n0.z]); continue; }
        const sameDir = (ax1 - ax0) * (n1.x - n0.x) + (az1 - az0) * (n1.z - n0.z) >= 0;
        out.push(sameDir ? [ax0, az0, ax1, az1, n1.x, n1.z, n0.x, n0.z] : [ax0, az0, ax1, az1, n0.x, n0.z, n1.x, n1.z]);
      }
    }
    return out;
  };
  const pavedAprons = bridgeKind(true, 6.4, 4.0);
  const grassAprons = bridgeKind(false, 5.4, 4.2);
  // Keep valid street-to-bed kerb gap fills from plan.bedFills where they actually border our paved runs (never drawing grey slabs over grass runs)
  const grassRunMeta = runs.filter((r) => !r.paved).map((r) => ({ p: r.p, box: ringBox(r.p) }));
  const onGrassRun = (x: number, z: number): boolean => grassRunMeta.some((r) => x >= r.box[0] - BED_W && x <= r.box[2] + BED_W && z >= r.box[1] - BED_W && z <= r.box[3] + BED_W && pointLine(x, z, r.p) < BED_W / 2 - 0.15);
  for (const f of plan.bedFills || []) {
    if (f.length < 6) continue;
    let cx = 0, cz = 0; const n = f.length / 2;
    for (let i = 0; i < f.length; i += 2) { cx += f[i] / n; cz += f[i + 1] / n; }
    if (onGrassRun(cx, cz) && !onPavedRun(cx, cz)) continue;
    if (pavedRunMeta.some((r) => cx >= r.box[0] - 4 && cx <= r.box[2] + 4 && cz >= r.box[1] - 4 && cz <= r.box[3] + 4 && pointLine(cx, cz, r.p) < BED_W / 2 + 2.2)) pavedAprons.push(f);
  }
  return { runs, pavedAprons, grassAprons };
}
