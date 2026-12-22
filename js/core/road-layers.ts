// The ground layers of the near ring (from its plan) and of a baked city tile, as `measureEven` of js/core/road-even.ts reads them (S0029): the same surfaces in the same
// drawing order as js/near-ring.ts, js/trams.ts, js/street-life.ts and js/city-tiles.ts lay them (js/core/layers.ts). Pure, no Three.js.
import { boxRing, unpackRing } from './geometry2d.js';
import type { Ring } from './geometry2d.js';
import { ribbonQuads } from './street-outline.js';
import type { StreetLayers } from './road-even.js';
import { padBox, platformRing, slabBox } from './placement.js';
import { EXTRACT_CUT, SITE_CUT } from './walk-ends.js';
import type { Plan } from './placement.js';
import { fitSiteOutline } from './site-outline.js';

const quads = (list: { p: number[]; w: number }[]): Ring[] => list.flatMap((q) => ribbonQuads(q.p, q.w));
const BED = 3.2;
const grown = (list: Ring[]): Ring[] => list.flatMap((r) => [r, ...ribbonQuads([...r, r[0], r[1]], 0.1)]);       // the fills of the street corners are drawn 5 cm larger (FILL_GROW of js/near-ring.ts)

export function layersOfPlan(plan: Plan): StreetLayers {
  const s = plan.surface; if (!s) throw new Error('the plan has no street surface');
  const osm = plan.osm, H = osm.half, o = fitSiteOutline(plan), slab = slabBox(plan.site.pad), pad = padBox(plan.site.pad), rect = (a: number, b: number, c: number, d: number): Ring => [a, b, c, b, c, d, a, d];
  const paved = [...quads(s.beds.runs.filter((b) => b.paved).map((b) => ({ p: b.p, w: BED }))), ...s.beds.pavedAprons], grass = [...quads(s.beds.runs.filter((b) => !b.paved).map((b) => ({ p: b.p, w: BED }))), ...s.beds.grassAprons];
  const bikes = plan.bikeLanes.filter((b) => b.p.length >= 4).map((b) => ({ p: b.p, w: b.w }));
  const platforms = plan.platforms.map((q) => platformRing(plan.tramLines[q.line], q.s, q.side, q.off ?? 2.75, q.w ?? 2.2, q.r || 7));
  return {
    box: [-H, -H, H, H], cars: s.cars, fills: s.fills, corners: [...s.corners, ...s.lotCorners], lots: s.lots, bays: s.bays, beds: [...paved, ...grass], bikes, walks: s.paths, over: EXTRACT_CUT, cut: [pad[0] - SITE_CUT, pad[1] - SITE_CUT, pad[2] + SITE_CUT, pad[3] + SITE_CUT], kerbs: s.kerbs, parkKerbs: s.parkKerbs,
    zebras: plan.detail.zebras.map((z) => boxRing(z.x, z.z, z.w / 2 + 0.75, 1.75, z.rot)),
    solids: [...osm.buildings.map((b) => b.p), ...plan.site.landmarks.map((b) => b.r), rect(slab[0], slab[1], slab[2], slab[3]), rect(o.x0, o.z0, o.x1, o.z1), ...plan.site.towers.map((t) => boxRing(t.x, t.z, t.r, t.r, 0)), ...platforms],
    draw: [
      { s: 'square', rings: (plan.site.courts ?? []).map((g) => g.r) }, { s: 'lawn', rings: osm.parks.map((g) => g.p) }, { s: 'water', rings: osm.water.map((g) => g.p) }, { s: 'square', rings: (plan.site.paved ?? []).map((g) => g.r) },
      { s: 'lot', rings: [...s.lots, ...s.lotCorners] }, { s: 'road', rings: s.patches.filter((q) => q.k === 'road').map((q) => q.p) }, { s: 'path', rings: [...s.patches.filter((q) => q.k === 'path').map((q) => q.p), ...s.cut, ...quads(s.paths)] }, { s: 'road', rings: [...quads(s.cars), ...grown(s.fills), ...s.corners, ...s.bays, ...s.patches.filter((q) => q.k === 'top').map((q) => q.p)] }, { s: 'grass', rings: grass }, { s: 'bed', rings: [...paved, ...s.patches.filter((q) => q.k === 'bed').map((q) => q.p)] },
      { s: 'path', rings: quads(s.over) }, { s: 'bike', rings: quads(bikes) },
    ],
  };
}

/** A baked tile (assets/levels/kosice/corridor/<i>_<j>.json) in the frame whose origin is `off` (city frame). */
export interface BakedTile { v: number; q: number; i: number; j: number; box: number[]; car: number[][]; paths: number[][]; over?: number[][]; beds: number[][]; bikes: number[][]; fills: number[][]; corners?: number[][]; lots: number[][]; bays?: number[][]; lotCorners?: number[][]; bedFills: number[][]; grassFills?: number[][]; patches?: number[][]; water: number[][]; paved: number[][]; courts?: number[][]; cut?: number[][]; parks: number[][]; kerbs: number[][]; curbs: number[][]; zebras?: number[][]; plats?: number[][]; bld: { p: number[] }[] }
export function layersOfTile(t: BakedTile, off = { x: 0, z: 0 }): StreetLayers {
  const X = t.box[0] - off.x, Z = t.box[1] - off.z, P = (a: number[], from = 0): number[] => { const o: number[] = []; for (let k = from; k < a.length; k++) o.push((k - from) % 2 ? Z + a[k] / t.q : X + a[k] / t.q); return o; };
  const segs = (list: number[][]): number[][] => list.flatMap((r) => { const p = P(r), o: number[][] = []; for (let k = 0; k + 3 < p.length; k += 2) o.push([p[k], p[k + 1], p[k + 2], p[k + 3]]); return o; });
  const band = (list: number[][]): { p: number[]; w: number }[] => list.map((r) => ({ p: P(r, 1), w: r[0] / t.q }));
  const cars = t.car.map((r) => ({ p: P(r, 2), w: r[0] / t.q, street: r[1] !== 0 })), lots = t.lots.map((r) => P(r)), bays = (t.bays ?? []).map((r) => P(r)), fills = t.fills.map((r) => P(r)), corners = (t.corners ?? []).map((r) => P(r)), lotCorners = (t.lotCorners ?? []).map((r) => P(r));
  const paved = [...quads(t.beds.filter((r) => r[0]).map((r) => ({ p: P(r, 1), w: BED }))), ...t.bedFills.map((r) => P(r))], grass = [...quads(t.beds.filter((r) => !r[0]).map((r) => ({ p: P(r, 1), w: BED }))), ...(t.grassFills ?? []).map((r) => P(r))];
  const bikes = t.bikes.map((r) => ({ p: P(r, 2), w: r[0] / t.q })), patch = (k: number): Ring[] => (t.patches ?? []).filter((r) => r[0] === k).map((r) => unpackRing(r.slice(1), t.q, X, Z));
  return {
    box: [X, Z, X + t.box[2] - t.box[0], Z + t.box[3] - t.box[1]], cars, fills, corners: [...corners, ...lotCorners], lots, bays, beds: [...paved, ...grass], bikes, walks: band(t.paths), kerbs: segs(t.kerbs), parkKerbs: segs(t.curbs), zebras: (t.zebras ?? []).map((r) => P(r)), solids: [...t.bld.map((b) => P(b.p)), ...(t.plats ?? []).map((r) => P(r))],
    draw: [
      { s: 'square', rings: (t.courts ?? []).map((r) => P(r)) }, { s: 'lawn', rings: t.parks.map((r) => P(r, 1)) }, { s: 'water', rings: t.water.map((r) => P(r)) }, { s: 'square', rings: t.paved.map((r) => P(r, 1)) }, { s: 'lot', rings: [...lots, ...lotCorners] }, { s: 'road', rings: patch(1) }, { s: 'path', rings: [...patch(0), ...(t.cut ?? []).map((r) => P(r)), ...quads(band(t.paths))] }, { s: 'road', rings: [...quads(cars), ...grown(fills), ...corners, ...bays, ...patch(3)] }, { s: 'grass', rings: grass }, { s: 'bed', rings: [...paved, ...patch(2)] }, { s: 'path', rings: quads(band(t.over ?? [])) }, { s: 'bike', rings: quads(bikes) },
    ],
  };
}

/** The patches of the baked tiles round a plot at `off`, in the frame of the plot (js/core/surface-patches.ts patchesAtBorder). */
export function patchesOfTiles(tiles: BakedTile[], off: { x: number; z: number }): { k: 'path' | 'road' | 'bed' | 'top'; p: Ring }[] {
  const kinds = ['path', 'road', 'bed', 'top'] as const;
  return tiles.flatMap((t) => (t.patches ?? []).map((r) => ({ k: kinds[r[0]], p: unpackRing(r.slice(1), t.q, t.box[0] - off.x, t.box[1] - off.z) })));
}
