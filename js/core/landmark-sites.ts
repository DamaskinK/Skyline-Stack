// Footprints of the hand-built Kosice landmark models (js/landmarks/kosice.ts) as plain data, in the frame of the city (x east, z south, origin = the build site of plot 4),
// so the placement plan (js/core/placement.ts) keeps every tree, bench, stall, musician, car and street away from them. They are the convex hulls of the first LOD of each model
// (read back with `__debug.landmarkHulls()` on plot 4); if a model or its spot in kosice.ts changes, read them again. Flat [x, z, x, z ...] rings.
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
  'galeria-plaza': [-1513.6, 722.3, -1476.7, 711.4, -1423.6, 699.0, -1409.0, 761.1, -1462.2, 773.6, -1473.1, 727.2, -1510.9, 734.0],
  'galeria-lot': [-1589.3, 748.9, -1505.5, 729.3, -1494.8, 775.0, -1578.5, 794.7],
  'galeria-pylon': [-1583.0, 796.0, -1575.0, 796.0, -1575.0, 804.0, -1583.0, 804.0],   // the sign pylon at the Trieda SNP / Toryska corner (OSM node 8097821638), 25.5 m
};
/** The rings of a city's landmarks in the frame of a plot whose site lies (off.x, off.z) from the city origin. */
export const landmarkRings = (id: string, off: { x: number; z: number }): number[][] => {
  const set = id === 'kosice' ? KOSICE_LANDMARKS : {};
  return Object.values(set).map((r) => r.map((v, i) => v - (i % 2 ? off.z : off.x)));
};
