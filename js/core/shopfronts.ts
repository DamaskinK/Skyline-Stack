// Shop fronts of the old town (S0006 45), plain data (no Three.js). The ground floors of the old houses that face a street or a pedestrian way are cut into shop
// units: each unit has a width, a kind (cafe, bakery ...), the index of its sign, an awning colour, a door side and a blade sign. The renderer (js/shopfronts.ts) draws
// them against the wall; the names come from js/strings.ts. Deterministic: only position hashes, no random numbers.
// Frame: metres, x east, z south.
import { boxRing, pointInRing, ringArea } from './geometry2d.js';
import type { Line } from './geometry2d.js';
import type { Placed, Site } from './placement.js';
import type { OsmExtract } from '../types.js';

/** What a unit sells. `w`: weight in the mix; `names`: how many invented names the strings hold per kind (js/strings.ts SHOP_NAMES, the renderer wraps the index). */
const hash = (x: number, z: number): number => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };     // as js/core/placement.ts (not imported: placement imports this file)

export const SHOP_KINDS = [
  { id: 'cafe', w: 30 }, { id: 'restaurant', w: 8 }, { id: 'bakery', w: 9 }, { id: 'gelato', w: 6 }, { id: 'books', w: 7 }, { id: 'flowers', w: 6 },
  { id: 'boutique', w: 11 }, { id: 'gifts', w: 7 }, { id: 'jeweller', w: 4 }, { id: 'pharmacy', w: 4 }, { id: 'wine', w: 6 },
] as const;
export type ShopKind = (typeof SHOP_KINDS)[number]['id'];

/** The plots of the city centre (OpenStreetMap extract ids): they get the full row of shop fronts, the cafe terraces and about twice the walkers (S0006 45). The other plots keep a few. */
export const CENTRE_PLOTS: ReadonlySet<string> = new Set(['kosice/cathedral', 'kosice/hlavna-south']);
export const isCentre = (osm: { id?: string }): boolean => CENTRE_PLOTS.has(osm.id ?? '');
export const FEW_SHOPS = 16;       // shop fronts of a plot outside the centre

export const SHOPFRONT = {
  unit: 5.2,           // m: the width a unit tries to have
  minUnit: 3.4,        // m: narrowest unit
  maxUnit: 7.4,        // m: widest unit
  margin: 0.35,        // m kept free at both ends of a wall (the corner pilaster)
  minEdge: 4.2,        // m: shortest wall that gets a shop front
  reach: 16,           // m: a street or footway within this distance of the wall (and in sight of it)
  maxD: 150,           // m from the tower
  limit: 110,          // units per plot
  depth: 0.18,         // m: how far the front stands off the wall
  maxArea: 2200,       // m2: larger buildings are not old houses
};

export interface Shopfront {
  x: number; z: number;          // centre of the unit on the wall line
  nx: number; nz: number;        // unit vector out of the wall
  tx: number; tz: number;        // unit vector along the wall, to the right of a person who faces the wall (nz, -nx)
  w: number; rot: number;        // width; rot = atan2(nx, nz): the local +z of the unit faces the street
  kind: ShopKind; sign: number; awning: number; stripe: boolean; door: -1 | 0 | 1; blade: boolean;
  bld: number; d: number;        // index into site.buildings; distance from the tower
}

const pickKind = (h: number): ShopKind => {
  let sum = 0; for (const k of SHOP_KINDS) sum += k.w;
  let r = h * sum; for (const k of SHOP_KINDS) { r -= k.w; if (r < 0) return k.id; }
  return 'cafe';
};

/** Is a building an old house that carries shops on its ground floor? (The same test as the renderer: not modern, not a panel block, not tall, not a church or theatre.) */
export function isShopHouse(b: OsmExtract['buildings'][number], area: number): boolean {
  const bh = b.h ?? 0;
  return !b.m && b.k !== 'church' && b.k !== 'theatre' && area >= 45 && area <= SHOPFRONT.maxArea && !(bh > 20) && !((b.lv ?? 0) >= 5 || (b.a && bh >= 12));
}

/** The shop units of a plot. `ways` are the lines people walk along (footways, pedestrian lanes, streets): a wall gets shops only where one of them lies within `reach` in sight
 *  of the wall and the strip in front of the wall is free (no carriageway, bike lane, track, water, other house). Returns the units nearest to the tower first. */
export function planShopfronts(osm: OsmExtract, site: Site, ways: Line[], hits: (o: Placed) => string[], cap = SHOPFRONT.limit, hide?: Set<string> | null): Shopfront[] {
  const out: Shopfront[] = [];
  const inHouse = (x: number, z: number, but: number): boolean => site.buildings.some((o, k) => k !== but && o.box[0] < x && x < o.box[2] && o.box[1] < z && z < o.box[3] && pointInRing(o.r, x, z));
  const nearestWay = (x: number, z: number): { d: number; qx: number; qz: number } => {
    let best = { d: Infinity, qx: 0, qz: 0 };
    for (const p of ways) for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2));
      const qx = p[i] + dx * t, qz = p[i + 1] + dz * t, d = Math.hypot(x - qx, z - qz);
      if (d < best.d) best = { d, qx, qz };
    }
    return best;
  };
  site.buildings.forEach((b, bi) => {
    const src = osm.buildings[b.i], p = b.r, n = p.length / 2, area = Math.abs(ringArea(p));
    if (!src || !isShopHouse(src, area) || n < 3 || (hide && src.n && hide.has(src.n))) return;      // a house a hand-built model replaces is not drawn: no shop on it
    const sign = ringArea(p) >= 0 ? 1 : -1;
    for (let e = 0; e < n; e++) {
      const j = (e + 1) % n, x0 = p[2 * e], z0 = p[2 * e + 1], dx = p[2 * j] - x0, dz = p[2 * j + 1] - z0, L = Math.hypot(dx, dz);
      if (L < SHOPFRONT.minEdge) continue;
      const ux = dx / L, uz = dz / L, nx = uz * sign, nz = -ux * sign;        // outward normal (the renderer's rule for a ring of this winding)
      const mx = x0 + ux * L / 2, mz = z0 + uz * L / 2;
      if (Math.hypot(mx, mz) > SHOPFRONT.maxD) continue;
      // the street in sight: a free strip in front of the wall and a way within reach
      const near = nearestWay(mx + nx * 1.6, mz + nz * 1.6);
      if (near.d > SHOPFRONT.reach) continue;
      let blocked = false;
      const sx = near.qx - mx, sz = near.qz - mz, sl = Math.hypot(sx, sz) || 1;
      if (sl > 1.5 && (sx * nx + sz * nz) / sl < 0.2) blocked = true;                   // the way lies beside or behind this wall, not in front of it
      for (let s = 0.6; !blocked && s < sl - 0.3; s += 1.2) if (inHouse(mx + sx / sl * s, mz + sz / sl * s, bi)) blocked = true;
      if (blocked) continue;
      const usable = L - 2 * SHOPFRONT.margin, k = Math.max(1, Math.min(6, Math.round(usable / SHOPFRONT.unit)));
      const w = usable / k; if (w < SHOPFRONT.minUnit || w > SHOPFRONT.maxUnit) continue;
      for (let u = 0; u < k; u++) {
        const s = SHOPFRONT.margin + w * (u + 0.5), cx = x0 + ux * s, cz = z0 + uz * s, h = hash(cx * 1.7, cz * 2.3), h2 = hash(cz * 0.9, cx * 1.3);
        const f = SHOPFRONT.depth + 0.12;
        const rot = Math.atan2(nx, nz), ring = boxRing(cx + nx * f, cz + nz * f, w / 2, 0.12, rot);
        const o: Placed = { kind: 'shop', x: cx + nx * f, z: cz + nz * f, rot, ring };
        if (hits(o).length) continue;
        // 1.4 m in front of the unit must be walkable too: not inside another house and not on a carriageway or lane
        const px = cx + nx * 1.4, pz = cz + nz * 1.4;
        if (inHouse(px, pz, bi) || hits({ kind: 'person', x: px, z: pz, ring: boxRing(px, pz, 0.3, 0.3, 0) }).length) continue;
        out.push({
          x: cx, z: cz, nx, nz, tx: nz, tz: -nx, w, rot, kind: pickKind(h), sign: Math.floor(h2 * 1000), awning: Math.floor(hash(cx + 5.1, cz - 3.3) * 8),
          stripe: hash(cz * 3.1, cx * 1.1) < 0.45, door: (Math.floor(hash(cx * 0.3, cz * 0.7) * 3) - 1) as -1 | 0 | 1, blade: hash(cx * 2.9, cz * 0.4) < 0.5, bld: bi, d: Math.hypot(cx, cz),
        });
      }
    }
  });
  out.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
  out.length = Math.min(out.length, cap);
  return out;
}

/** The walking and street lines a plot offers shops (footways, the pedestrian lanes of Hlavna, streets). */
export function frontageWays(osm: OsmExtract, hlavnaWalks: Line[], sidewalks: Line[] = []): Line[] {
  const out: Line[] = [];
  for (const r of osm.roads) if (!r.bike && (r.k === 'walk' || r.k === 'path' || r.k === 'street' || r.k === 'main') && r.p.length >= 4) out.push(r.p);
  return [...out, ...hlavnaWalks, ...sidewalks];
}
