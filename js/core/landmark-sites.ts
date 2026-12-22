// Footprints of the hand-built Kosice landmark models (js/landmarks/kosice.ts) as plain data, in the frame of the city (x east, z south, origin = the build site of plot 4),
// so the placement plan (js/core/placement.ts) keeps every tree, bench, stall, musician, car and street away from them. They are the convex hulls of the first LOD of each model
// (read back with `__debug.landmarkHulls()` on plot 4); if a model or its spot in kosice.ts changes, read them again. Flat [x, z, x, z ...] rings.
import type { SquareBench, SquareSpec } from './square.js';
export const KOSICE_LANDMARKS: Record<string, number[]> = {
  'st-elisabeth': [15.5, 59.5, 28.3, 59.5, 50.6, 59.7, 61.5, 59.8, 75, 74.9, 77.4, 78.1, 77.8, 79.4, 77.8, 83.4, 77.4, 84.7, 75, 87.9, 67.4, 98.3, 61.5, 103, 50.6, 103.1, 28.3, 103.2, 15.5, 103.2],
  'st-urban': [32.2, 33.2, 47.9, 27, 53.8, 42.2, 38.1, 48.4],
  'st-michael-chapel': [50.8, 114.3, 54.2, 113.6, 69.4, 113.1, 72.8, 115.7, 74.1, 119.8, 72.6, 123.9, 65, 127.3, 57.4, 129, 54.1, 129.7, 51, 116.3],
  'state-theatre': [-37.1, -91.4, -34.1, -104.6, -14.1, -111, -4, -102.1, 8.2, -64.9, 0.7, -58.9, -15.3, -53.7, -24.9, -54.1],
  'fountain': [-5.4, -29.2, -4.5, -29.5, 6.5, -33.2, 7.3, -33.5, 15.2, -10, 3.3, -6, 2.5, -5.7],
  'immaculata': [-58.7, -200.5, -56.6, -202.6, -53.6, -202.6, -51.5, -200.5, -51.5, -197.5, -53.6, -195.4, -56.6, -195.4, -58.7, -197.5],
  // S0006 18 / 09: the civic centre on Trieda SNP (js/landmarks/galeria.ts; models scripts/blender/civic.py and galeria.py), footprints of the OpenStreetMap outlines (ODbL):
  // (the four building outlines are inset 0.6 m, like js/landmarks/sturova.ts, so a footway or a neighbour that touches the wall stays)
  // the Magistrat (way 52280645) with its terrace, stairs and paved square (keep trees, cars and procedural ground off), Trade Center (51949703), the police building (51949704),
  // OC Galeria (51949720) with its plaza and lawn on the west side and its surface car park (the model draws the bays and the parked cars; the aisles are cut)
  'magistrat': [-1821.3, 741.9, -1818.3, 741.1, -1819.8, 735.4, -1802.6, 731.3, -1803.5, 727.1, -1794.9, 725.1, -1793.8, 729.6, -1768.8, 723.9, -1775.5, 694.6, -1767.2, 692.3, -1767.8, 689.7, -1756.5, 687.1, -1753.8, 698.5, -1742.2, 695.9, -1733.6, 731.3, -1745.3, 734, -1743.9, 739.7, -1761.6, 743.7, -1762.9, 737.9, -1774.7, 740.7, -1765.5, 780.5, -1745, 776, -1740.7, 770.9, -1724.7, 767.5, -1724.7, 767.5, -1727.5, 768.2, -1726.6, 770.4, -1708.5, 781.1, -1710.3, 782.6, -1708, 791.7, -1713.6, 800.6, -1711.8, 801.9, -1718.3, 812.7, -1736.5, 816.2, -1735.8, 814.2, -1751.5, 804.4, -1758.1, 806, -1754.4, 823.6, -1760.2, 824.9, -1759.5, 827.9, -1768, 829.9, -1773.8, 803.7, -1781.1, 805.1, -1780.5, 807.9, -1789.1, 809.9, -1794.5, 787.2, -1799.2, 788.2, -1800.1, 784.9, -1816.2, 788.4, -1826.3, 747, -1820.5, 745.7],
  'magistrat-square': [-1750.3, 710.2, -1724.8, 704.2, -1707.3, 777.6, -1711.2, 778.5, -1725.4, 770.1, -1736.0, 769.5],
  'trade-center': [-1581.3, 666.9, -1552.8, 660.2, -1545.8, 689.8, -1574.3, 696.6],
  'police': [-1591.8, 706.5, -1575.7, 702.7, -1575.4, 704, -1568, 702.2, -1562.6, 724.7, -1586.2, 730.3],
  'galeria': [-1510.2, 624.5, -1478.2, 617, -1480.5, 607.4, -1399.8, 588.7, -1398.7, 593, -1364.1, 584.9, -1349.1, 653.7, -1376.3, 660.3, -1370.7, 683.8, -1347.4, 678.3, -1336.4, 743.4, -1408.6, 760.4, -1423, 698.4, -1476.3, 710.8, -1479, 698.9, -1492.4, 702],
  'galeria-plaza': [-1476.7, 711.4, -1423.6, 699.0, -1409.0, 761.1, -1462.2, 773.6, -1473.1, 727.2, -1479.3, 711.0],      // (S0008 07: the walk over Toryska to the car park is gone: the street and the car park entrance are the plan's; the last corner keeps the mall's low SW block, an OSM way without height, hidden)
  'galeria-lot': [-1589.3, 748.9, -1505.5, 729.3, -1494.8, 775.0, -1578.5, 794.7],
  'galeria-pylon': [-1583.0, 796.0, -1575.0, 796.0, -1575.0, 804.0, -1583.0, 804.0],   // the sign pylon at the Trieda SNP / Toryska corner (OSM node 8097821638), 25.5 m
  // S0006 10: Kulturpark (js/landmarks/kulturpark.ts; model scripts/blender/kulturpark.py), hulls of the four buildings and the basketball court (OpenStreetMap, ODbL)
  'kulturpark-charlie': [-153.0, 774.9, -147.1, 806.1, -163.8, 809.5, -169.8, 778.1],
  'kulturpark-delta': [-124.0, 760.8, -122.5, 769.0, -138.4, 772.0, -140.0, 763.8],
  'kulturpark-november': [-107.9, 717.2, -106.4, 725.4, -122.4, 728.4, -123.9, 720.2],
  'kulturpark-uniform': [-49.9, 722.2, -48.7, 729.0, -46.9, 738.3, -38.7, 736.6, -39.5, 732.4, -41.8, 720.6],
  'kulturpark-court': [-132.9, 734.3, -128.5, 756.9, -113.2, 753.9, -117.6, 731.4],   // the court: no tree, bench or prop on it
  // S0006 44 (models scripts/blender/kulturpark-halls.py): the Kulturpark hall with its terrace (the north part of the OSM main building way 172, whose two north corners are trimmed, KULTURPARK_TRIMS; its south side is 0.7 m inside the
  // way, so the rest of the block stays), and LitPark on its own OSM footprint (the 13.9 m, 4-level way: the plan drops the way under the model). The STREETBALL pavilion is the OSM Delta (`kulturpark-delta`).
  'kulturpark-hall': [-107.0, 762.9, -53.0, 752.5, -49.7, 769.8, -103.7, 780.2],
  'kulturpark-litpark': [-125.9, 917.3, -126.0, 916.9, -126.4, 914.5, -125.1, 914.3, -126.3, 907.9, -127.6, 908.2, -129.2, 899.8, -127.8, 899.5, -129.0, 893.1, -130.4, 893.4, -130.9, 890.8, -136.0, 891.7, -136.9, 886.9, -135.4, 886.6, -135.7, 885.3, -135.9, 884.1, -137.3, 884.4, -138.2, 879.8, -131.6, 878.5, -134.2, 864.8, -140.8, 866.0, -141.4, 862.6, -139.9, 862.3, -140.2, 860.5, -140.5, 858.8, -142.1, 859.1, -142.9, 854.4, -137.8, 853.5, -138.4, 850.6, -137.2, 850.4, -138.3, 844.6, -139.4, 844.8, -141.1, 835.8, -140.0, 835.6, -141.0, 829.9, -142.2, 830.1, -142.7, 827.1, -159.8, 830.4, -158.3, 838.0, -159.5, 838.3, -158.2, 844.9, -157.1, 844.7, -154.8, 856.9, -154.2, 856.8, -147.3, 893.9, -147.9, 894.0, -145.6, 906.2, -146.8, 906.4, -145.6, 912.7, -144.4, 912.6, -143.0, 920.5],
  // S0006 27 (models scripts/blender/aupark.py and osloboditelov.py): Aupark shopping mall (way 123269482), Aupark Tower (144890919), cantilevered entrance canopy keep-clear (over way 578219571 Cube Café), and Námestie osloboditeľov Red Army monument (48286996).
  'aupark': [487.8, 280.1, 519.5, 339.8, 491.2, 354.9, 490.5, 353.5, 299.8, 455.7, 286.8, 419.2, 290.7, 417.1, 288.8, 412.1, 294.7, 407.9, 298.5, 412.8, 304.1, 409.9, 301.5, 403.0, 308.2, 397.6, 313.5, 404.9, 316.5, 403.3, 308.7, 388.4, 465.7, 290.6, 463.6, 286.6, 502.6, 249.4, 512.0, 267.2],
  'aupark-tower': [512.6, 268.3, 521.1, 284.2, 522.6, 288.9, 529.9, 300.8, 540.4, 320.4, 541.1, 322.7, 541.1, 325.0, 540.6, 326.9, 539.3, 328.8, 537.5, 330.2, 520.6, 339.2, 489.5, 280.6],
  'aupark-canopy': [283.7, 454.7, 298.1, 447.1, 279.7, 412.2, 265.3, 419.7],
  // S0008 03 (model scripts/blender/casino-hotel.py): the casino building (way 27037739, inset 0.6 m), the hotel tower part (578219579, for the height; it stands inside the first ring) and the entrance canopy keep-clear (722982064).
  'casino-hotel': [166.9, 353.1, 218.3, 327.5, 251.9, 395.0, 200.5, 420.6],
  'casino-hotel-tower': [198.6, 356.6, 219.2, 399.6, 234.9, 392.0, 214.3, 349.1],
  'casino-canopy': [195.7, 331.0, 198.5, 336.7, 204.9, 333.5, 202.1, 327.9],
  // S0008 04 (model scripts/blender/dargov.py): the Dargov department store (way 48286789, inset 0.6 m) and its arcade keep-clear (open ground under the front box).
  'dargov': [45.2, 448.4, 44.0, 445.4, 42.4, 441.2, 39.2, 433.2, 48.9, 429.4, 49.9, 431.8, 62.6, 427.0, 64.3, 423.4, 71.6, 420.6, 82.1, 416.6, 91.7, 412.7, 100.6, 408.9, 103.9, 407.6, 107.0, 406.4, 110.3, 405.2, 112.6, 404.3, 114.9, 403.4, 117.3, 402.5, 120.8, 401.2, 135.2, 395.7, 135.8, 397.3, 135.5, 399.3, 134.5, 399.7, 139.6, 413.5, 140.9, 413.1, 142.1, 413.9, 142.9, 415.8, 144.2, 419.6, 142.7, 422.6, 142.4, 422.9, 139.9, 421.2, 138.1, 431.2, 138.4, 431.8, 139.1, 433.0, 140.1, 432.9, 141.9, 438.3, 143.9, 444.2, 142.7, 446.2, 117.2, 455.3, 114.2, 456.4, 114.5, 457.9, 111.5, 458.8, 107.8, 456.6, 104.0, 458.1, 101.2, 459.1, 103.1, 464.5, 102.4, 466.3, 101.5, 468.7, 86.4, 473.7, 76.1, 477.1, 74.1, 476.8, 72.5, 476.5],
  'dargov-arcade': [70.4, 472.2, 75.8, 473.1, 100.5, 464.9, 101.9, 469.2, 76.1, 477.7, 72.0, 477.0],
  // S0008 09 (model scripts/blender/urban-mall.py): the Urban shopping centre (way 25720725, inset 0.6 m); outside every plot, so only the far city and the corridor show it.
  'urban-mall': [-123.1, -502.2, -119.2, -503.7, -117.2, -504.4, -110.5, -507.0, -101.0, -510.7, -91.8, -514.2, -89.0, -515.3, -84.7, -517.0, -83.7, -517.3, -81.1, -518.4, -79.6, -518.9, -78.1, -519.5, -66.1, -524.1, -63.8, -517.8, -57.5, -499.9, -57.1, -499.0, -71.2, -493.3, -84.1, -488.0, -108.1, -478.2, -124.2, -471.6, -126.7, -477.8, -128.4, -481.9, -129.8, -485.4, -132.4, -491.7, -134.8, -497.6],
  'osloboditelov': [214.8, 449.7, 222.4, 445.1, 231.9, 458.7, 235.1, 464.0, 243.0, 478.7, 235.4, 483.3],
  // S0020 (model scripts/blender/duett-csob.py): DUETT I (way 796273681), DUETT II (698024849) and the white CSOB Leasing building (50000824), each inset 0.6 m;
  // the garage way 580124594 under the towers overlaps both, so the plan drops it with them.
  'duett-1': [542.0, 408.2, 514.3, 422.0, 506.2, 405.6, 533.9, 391.9],
  'duett-2': [581.4, 400.7, 567.9, 407.5, 555.0, 381.5, 568.5, 374.8],
  'csob-leasing': [448.7, 472.3, 404.0, 495.0, 384.4, 456.5, 429.1, 433.8],
  'csob-view': [386.4, 426.5, 397.0, 424.2, 397.3, 425.8, 386.8, 428.0],   // S0023: keep-clear strip on the green across the street, where two OSM trees hid its portal (open ground, no model; too narrow to touch a road)
};
/** S0006 44: the tie canopy of Kulturpark (scripts/blender/kulturpark-square.py): centre in the city frame, rotation about y in radians (the park grid, 10.7 degrees), 34 x 28 m between the pillars, 8.6 m tall. */
export const KULTURPARK_CANOPY = { x: -80.6, z: 733.7, rot: 10.7 * Math.PI / 180 };
/** S0006 44: corners of OSM buildings that a model replaces in part (city frame): the vertices within 0.35 m of these points are dropped from the buildings of the extract, so the main barracks block loses the strip of the Kulturpark hall. */
export const KULTURPARK_TRIMS: number[] = [-52.4, 755.7, -106.3, 766.1];
/** S0006 44: the paved squares of Kulturpark (the satellite, ref/kulturpark-satellite; city frame): the square with the tie canopy between Mlynarska, the hall terrace and the court, and the promenade west of the court down to Rastislavova.
 *  Drawn as paving under the roads and sidewalks (js/near-ring.ts), no lawn grows on them. */
export const KULTURPARK_PAVED: number[][] = [
  [-123, 712, -112, 708, -101.5, 703.5, -91, 702, -79, 705.5, -57, 712.5, -52, 713.5, -50, 722, -48.5, 738, -46, 747, -46, 752.5, -52.5, 752.5, -105.5, 762.5, -113, 763, -113.2, 754, -117.6, 731.4, -120, 720],
  [-212, 745, -160, 739, -136, 732.5, -136.4, 738.9, -152.2, 742.0, -150.8, 749.8, -135.0, 746.8, -133, 757, -141, 762, -141, 772.5, -170, 777.5, -213, 780],
];
/** The park outline of Kulturpark (OSM way 52314204): the model brings its own benches, young trees, fences and decks, so the plan places no tree, hedge, bed, bench or other prop inside it. */
export const KULTURPARK_OUTLINE: number[] = [-143,920.5,-126,917.3,-126,916.9,-124.6,916.7,-122.6,916.3,-127.6,890.3,-127.9,888.9,-121.3,887.6,-120.9,887.5,-114.8,886.3,-112.1,885.6,-108.4,884.9,-107.6,884.8,-102.4,883.8,-62.4,876.4,-12.9,867.2,-11.9,872.6,-11.2,876.6,-11,877.7,-10.6,879.9,-8.1,879.4,-5.8,892.1,-8.4,892.6,-8,894.5,-2.9,893.6,0.1,893,3.2,892.4,3.8,892.3,22,888.9,22.9,888.7,25.8,888.2,29.6,887.5,29.2,885.3,28.9,884.1,28.6,882.3,26.7,872.5,26.3,870.3,24.5,860.6,23.4,854.9,22.2,848.9,19.2,833.1,18.4,828.9,16.4,818.5,16,816.6,15.1,811.9,14.9,810.7,14.7,809.6,13.9,805.3,13.7,803.4,13.6,803.1,13.1,800.8,44.7,794.3,46.6,794,49.7,793.2,32.7,729.3,-12.7,718,-56.8,706.7,-79.4,700,-90.6,696.3,-99.7,697.3,-101.5,698.3,-105.4,703.1,-109.7,704.6,-112,705.4,-114.3,706.3,-116.7,707.1,-119,707.9,-121.3,708.7,-123.7,709.6,-126,710.4,-128.3,711.2,-130.7,712,-133,712.9,-135.3,713.7,-136.3,714,-137.7,714.5,-140,715.4,-142.3,716.2,-144.7,717,-147,717.8,-149.3,718.7,-151.6,719.5,-154,720.3,-156.3,721.1,-158.6,722,-161,722.8,-163.3,723.6,-165.6,724.5,-168,725.3,-170.3,726.1,-172.6,726.9,-175,727.8,-177.3,728.6,-179.6,729.4,-182,730.2,-184.3,731.1,-186.6,731.9,-189,732.7,-191.3,733.6,-193.6,734.4,-196,735.2,-202.2,737.5,-205.6,738.7,-216.8,742.8,-220.1,744,-221.2,744.4,-223.9,746.5,-225.1,748,-225.8,748.8,-226.9,751.5,-227.2,754.5,-226.9,755.6,-225.5,759.5,-218.3,778.8,-216.6,778.5,-215.5,778.3,-214.6,778.1,-196,827.9,-195.6,828.9,-195.2,829.9,-164.7,911.6,-163.3,915.2,-162.7,916.7,-161.2,918.8,-159.3,920.6,-157.8,921.4,-156.5,922,-153.8,922.3,-150.6,922,-146.8,921.3];
/** S0008 05: the square between Aupark and the Red Army monument, in the frame of plot 1 (Juzna trieda), whose site is (JUZNA_AT) from the city origin; the data stand in that frame so they read
 *  against assets/levels/kosice/plots/juzna.json. The ring runs along the footways and park edges of OpenStreetMap (ODbL): the east edge of the monument lawn on the west, the footway along
 *  the Aupark wall on the east, the footway along the street on the south and the footway to the pedestrian way on the north. The four grass circles (the trees) are OSM polygons.
 *  The positions of the drums, the lamps and the walking lines are set by eye from the developer's Street View photo (May 2025), not measured. */
export const JUZNA_AT = { x: 295.23, z: 535.45 };
const SQUARE_RING = [-62, -100, -9, -108, 1.5, -77, -38, -61.5, -42, -62, -46, -68, -45, -72, -46, -78, -48, -84, -54, -88, -60, -90.5, -65, -97];
const SQUARE_BENCHES: SquareBench[] = [
  // the OSM grass circles: three young trees in a round bench, the biggest circle with only a stone kerb
  { cls: 'ring', x: -44.6, z: -90.2, s: 2.0, tree: 0.52 }, { cls: 'ring', x: -44.6, z: -95.2, s: 2.0, tree: 0.46 }, { cls: 'ring', x: -53, z: -96.1, s: 2.0, tree: 0.5 },
  { cls: 'kerb', x: -50.8, z: -92.8, s: 1.3, tree: 0.62 },
  // plain drums of different sizes, loosely along the way from the monument to the entrance (by eye)
  { cls: 'drum', x: -33, z: -85, s: 2.3 }, { cls: 'drum', x: -40, z: -75.5, s: 1.7 }, { cls: 'drum', x: -37, z: -68.5, s: 1.2 },
  { cls: 'drum', x: -12.5, z: -72, s: 2.0 }, { cls: 'drum', x: -23, z: -77, s: 1.1 },
];
const SQUARE_LAMPS: [number, number][] = [[-41, -99], [-25, -103], [-7, -88], [-34, -64.5], [-14, -69]];
const SQUARE_ROUTES = [[-16, -97, -37, -63], [-30, -106, -8, -72], [-62, -99.5, -10, -108]];
/** The square of the plot whose site lies (off.x, off.z) from the city origin, in the frame of that plot; null for a plot that does not reach it. */
export const squareSpec = (id: string, off: { x: number; z: number }): SquareSpec | null => {
  if (id !== 'kosice' || Math.hypot(off.x - JUZNA_AT.x, off.z - JUZNA_AT.z) > 200) return null;
  const dx = JUZNA_AT.x - off.x, dz = JUZNA_AT.z - off.z, mv = (r: number[]): number[] => r.map((v, i) => v + (i % 2 ? dz : dx));
  return { ring: mv(SQUARE_RING), benches: SQUARE_BENCHES.map((b) => ({ ...b, x: b.x + dx, z: b.z + dz })), lamps: SQUARE_LAMPS.map(([x, z]) => [x + dx, z + dz] as [number, number]), routes: SQUARE_ROUTES.map(mv) };
};
/** S0008 06: the part of the park outline the model furnishes. East of the Uniform pavilion (city x > -38, north of z 800.8: the lawn between the service road, Mlynarska and Vojvodska round the
 *  Kulturpark plot's site) the model has nothing, so the plan plants and furnishes it like any park (it stood bare). */
export const KULTURPARK_MODEL_PARK: number[] = (() => {
  const s = KULTURPARK_OUTLINE.map((v) => Math.round(v * 10) / 10), at = (x: number, z: number): number => { for (let i = 0; i < s.length; i += 2) if (s[i] === x && s[i + 1] === z) return i; throw new Error(`no ${x},${z}`); };
  const a = at(13.1, 800.8), b = at(-56.8, 706.7);
  return [...KULTURPARK_OUTLINE.slice(0, a + 2), -38, 800.8, -38, 711.5, ...KULTURPARK_OUTLINE.slice(b)];
})();
const MODEL_PARKS: Record<string, number[][]> = { kosice: [KULTURPARK_MODEL_PARK] };
const shifted = (r: number[], off: { x: number; z: number }): number[] => r.map((v, i) => v - (i % 2 ? off.z : off.x));
/** Kulturpark: the wooded middle and south of the park, the denser NW band around SteelPark, and the Rastislavova/Vojvodska verge strips for street trees (S0006 44, 50). */
export const KULTURPARK_WOODS: number[][] = [
  [-160, 772, -103.4, 771.7, -101.3, 815, -60, 808, 22, 810, 26, 875, -129, 872, -162, 835],
  [-218, 778, -168, 775, -168, 822, -200, 825],
  [-226, 745, -208, 745, -155, 920, -168, 920],
  [20, 728, 35, 728, 51, 794, 37, 797, 20, 735],
];
export const woodRings = (id: string, off: { x: number; z: number }): number[][] => (id === 'kosice' ? KULTURPARK_WOODS : []).map((r) => shifted(r, off));
/** The paved squares of a city in the frame of a plot whose site lies (off.x, off.z) from the city origin; the square of Aupark comes last (it is drawn with grey setts). */
export const pavedRings = (id: string, off: { x: number; z: number }): number[][] => [...(id === 'kosice' ? KULTURPARK_PAVED : []).map((r) => shifted(r, off)), ...[squareSpec(id, off)?.ring].filter((r): r is number[] => !!r)];
/** The corners to trim from the OSM buildings (see KULTURPARK_TRIMS), in the frame of the plot. */
export const buildingTrims = (id: string, off: { x: number; z: number }): number[] => (id === 'kosice' ? shifted(KULTURPARK_TRIMS, off) : []);

/** Per-building roof overrides (city frame, S0006 49): Kulturpark buildings whose satellite roofs differ from their generic OSM class. */
export interface RoofOverride {
  at: [number, number];
  style?: 'old' | 'panel' | 'mid' | 'barracks' | 'resi' | 'office';
  flatColor?: [number, number, number];
  metalColor?: number;
  wings?: { anchor: [number, number]; axis: [number, number]; boxes: [number, number, number, number][]; rhMax?: number };
  mech?: 'lift' | 'vents';
}
const KP_AXIS: [number, number] = [Math.cos(-10.7 * Math.PI / 180), Math.sin(-10.7 * Math.PI / 180)];
export const KULTURPARK_ROOFS: RoofOverride[] = [
  // ARCUS (long school south of Skladna, 2204 m2): standing-seam teal/emerald green metal roof over the north main wings and three stepped SE wings
  {
    at: [-56.5, 935.0],
    style: 'mid',
    flatColor: [0.18, 0.56, 0.45],
    metalColor: 0x33997d,
    wings: {
      anchor: [-56.54, 938.69],
      axis: KP_AXIS,
      boxes: [
        [-63.5, -6.2, -18.1, -1.8],
        [-6.2, 33.0, -15.9, 4.5],
        [-15.1, -6.2, -1.8, 4.5],
        [-11.0, 8.3, 4.5, 11.5],
        [-2.6, 26.1, 11.5, 17.5],
        [5.8, 23.5, 17.5, 23.4],
      ],
      rhMax: 3.6,
    },
  },
  // THE GREAT block (north of Skladna, 1648 m2): flat tan/beige roof with roof mechanical boxes
  { at: [-55.6, 891.8], flatColor: [2.15, 1.78, 1.40], mech: 'lift' },
  // Main barracks block (Alfa, middle of Kulturpark): warm tan/beige flat roof with small central vents
  { at: [-73.8, 805.0], flatColor: [2.18, 1.66, 1.32], mech: 'vents' },
  // East hall along Vojvodska (1001 m2, barracks): dark blue-grey standing-seam pitched roof matching Kulturpark hall, SteelPark and LitPark
  {
    at: [10.0, 771.6],
    flatColor: [0.55, 0.62, 0.76],
    metalColor: 0x4d5b76,
    wings: {
      anchor: [10.04, 771.59],
      axis: KP_AXIS,
      boxes: [[-8.3, 9.0, -27.2, 25.6]],
      rhMax: 3.2,
    },
  },
];
/** Per-building roof overrides in the frame of a plot whose site lies (off.x, off.z) from the city origin. */
export const buildingRoofs = (id: string, off: { x: number; z: number }): RoofOverride[] => (id === 'kosice' ? KULTURPARK_ROOFS : []).map((r) => ({
  ...r,
  at: [r.at[0] - off.x, r.at[1] - off.z] as [number, number],
  wings: r.wings ? { ...r.wings, anchor: [r.wings.anchor[0] - off.x, r.wings.anchor[1] - off.z] as [number, number] } : undefined,
}));
/** The parks whose props come from a model, in the frame of a plot whose site lies (off.x, off.z) from the city origin. */
export const modelParkRings = (id: string, off: { x: number; z: number }): number[][] => (MODEL_PARKS[id] ?? []).map((r) => r.map((v, i) => v - (i % 2 ? off.z : off.x)));
/** S0008 07: the planting islands of the Galeria surface car park, city frame: the numbers of scripts/blender/galeria.py `build_lot` (module grid turned 13.2 degrees
 *  round ORIGIN (-1430, 690); aisles every 16 m from u -165.5, islands across both stall rows of stall 4 and 10 from w 27: u ua + 3.4 .. ua + 12.6, w wc -/+ 0.9).
 *  Each carries a tree and a lamp in the model; the plan keeps bays, cars and walkers off them. */
export const GALERIA_ISLANDS: number[][] = (() => {
  const th = 13.2 * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), at = (u: number, w: number): [number, number] => [-1430 + u * c + w * s, 690 - u * s + w * c];
  const out: number[][] = [];
  for (let m = 0; m < 5; m++) for (const k of [4, 10]) {
    const ua = -165.5 + 16 * m, wc = 27 + 1.25 + 2.5 * k;
    out.push([...at(ua + 3.4, wc - 0.9), ...at(ua + 12.6, wc - 0.9), ...at(ua + 12.6, wc + 0.9), ...at(ua + 3.4, wc + 0.9)].map((v) => Math.round(v * 100) / 100));
  }
  return out;
})();
/** S0008 07: car parks whose asphalt, bays, aisles and cars the plan draws although a landmark model stands there (the model keeps only what stands on them):
 *  the hull of the model is left out of the near ring and the car park ring is given to the plan as a surface car park (OSM has it only as a multipolygon). */
const PLAN_LOTS: Record<string, { hull: string; islands: number[][] }[]> = { kosice: [{ hull: 'galeria-lot', islands: GALERIA_ISLANDS }] };
/** S0040: the paved ground that belongs to a landmark, city frame, convex rings (a bent one in two): the plaza of Galeria (u -48.6 .. 5.9, w 9.9 .. 73.5 of scripts/blender/galeria.py) and the
 *  square between the Magistrat and Trieda SNP (scripts/blender/civic.py, grid turned 13.4 degrees round (-1765, 760)). The street surface draws them (js/core/courts.ts), the models stand on them. */
const turned = (deg: number, x: number, z: number, p: number[]): number[] => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), o: number[] = []; for (let i = 0; i < p.length; i += 2) o.push(Math.round((x + p[i] * c + p[i + 1] * s) * 100) / 100, Math.round((z - p[i] * s + p[i + 1] * c) * 100) / 100); return o; };
export const KOSICE_COURTS: { hull: string; r: number[] }[] = [
  { hull: 'galeria-plaza', r: turned(13.2, -1430, 690, [-48.6, 9.9, 5.9, 9.9, 5.9, 73.5, -48.6, 73.5]) },
  { hull: 'magistrat-square', r: turned(13.4, -1765, 760, [37.8, -45, 52, -45, 52, 30.5, 48, 30.5, 37.8, 20.55]) },
  { hull: 'magistrat-square', r: turned(13.4, -1765, 760, [37.8, 20.55, 36.2, 19, 37.8, 17.97]) },
];
/** Asphalt that belongs to a landmark, off the plan's own car parks: the loading bay of Galeria (u 61.6 .. 89.2, w -16.4 .. 6.3). */
export const KOSICE_YARDS: number[][] = [turned(13.2, -1430, 690, [61.6, -16.4, 89.2, -16.4, 89.2, 6.3, 61.6, 6.3])];
export interface SiteGround { courts: number[][]; yards: number[][]; islands: number[][]; open: number[][] }       // open: the hulls that are nothing but such ground (no wall stands on their edge)
/** The landmark hulls and the plan's own car parks of a plot's near ring (frame of a plot whose site lies (off.x, off.z) from the city origin). */
export const nearRingSites = (id: string, off: { x: number; z: number }): { landmarks: number[][]; lots: number[][]; ground: SiteGround } => {
  const set: Record<string, number[]> = id === 'kosice' ? KOSICE_LANDMARKS : {}, lots = PLAN_LOTS[id] ?? [], mv = (r: number[]): number[] => r.map((v, i) => v - (i % 2 ? off.z : off.x));
  const hulls = new Set(lots.map((l) => l.hull));
  return {
    landmarks: [...Object.entries(set).filter(([k]) => !hulls.has(k)).map(([, r]) => mv(r)), ...lots.flatMap((l) => l.islands.map(mv))],
    lots: lots.map((l) => mv(set[l.hull])).filter((r) => r.length),
    ground: id === 'kosice' ? { courts: KOSICE_COURTS.map((c) => mv(c.r)), yards: KOSICE_YARDS.map(mv), islands: lots.flatMap((l) => l.islands.map(mv)), open: [...new Set(KOSICE_COURTS.map((c) => c.hull))].map((h) => mv(set[h])).concat(lots.flatMap((l) => l.islands.map(mv))) } : { courts: [], yards: [], islands: [], open: [] },
  };
};
/** The rings of a city's landmarks in the frame of a plot whose site lies (off.x, off.z) from the city origin. */
export const landmarkRings = (id: string, off: { x: number; z: number }): number[][] => {
  const set = id === 'kosice' ? KOSICE_LANDMARKS : {};
  return Object.values(set).map((r) => r.map((v, i) => v - (i % 2 ? off.z : off.x)));
};
