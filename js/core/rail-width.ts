// S0028 01: how much a tram rail is widened so it never gets thinner than a readable line on screen (plain numbers; the vertex shader of js/rail-width.ts uses the same rule).
export const RAIL = {
  w: 0.11,          // m: the real rail head
  minPx: 1.4,       // the least width on screen, in pixels of the render target
  maxScale: 5,      // never wider than 5 x (0.55 m), so the two rails of a track (1.435 m apart) stay two
  lift: 0.6,        // a rail that had to be widened twice or more is drawn this much brighter, to stand out from the bed far away
  minFore: 0.2,     // the least foreshortening that is made up for (a rail seen across the view, at a flat angle)
} as const;

/** How many times wider than built the rail is drawn: 1 while it is at least `minPx` wide on screen.
 *  `fore` is how much of the lateral direction the view sees (1: square on, 0: end on), `dist` the distance in metres,
 *  `pxPerM` the pixels one metre covers at 1 m distance (projection[1][1] * target height / 2). */
export function railScale(dist: number, fore: number, pxPerM: number): number {
  const px = RAIL.w * Math.max(fore, RAIL.minFore) * pxPerM / Math.max(dist, 0.5);
  return Math.min(RAIL.maxScale, Math.max(1, RAIL.minPx / px));
}
