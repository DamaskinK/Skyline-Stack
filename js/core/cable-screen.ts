// S0030: a crane cable in the pixels of the picture, for drawing it over the temporal anti-aliasing (js/taa.ts). Pure.
/** Clip space point of the camera: x, y, z, w (w = distance in front of the camera, m). */
export type ClipPoint = readonly [number, number, number, number];
export interface ScreenSegment { x0: number; y0: number; x1: number; y1: number; invW0: number; invW1: number }

/** The segment in pixels (origin bottom left, as gl_FragCoord), cut at `near`; null when nothing of it can be seen or it has no length. */
export function screenSegment(a: ClipPoint, b: ClipPoint, width: number, height: number, near = 0.5): ScreenSegment | null {
  if (a[3] < near && b[3] < near) return null;
  const cut = (p: ClipPoint, q: ClipPoint): ClipPoint => {
    if (p[3] >= near) return p;
    const t = (near - p[3]) / (q[3] - p[3]);
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, near];
  };
  const p = cut(a, b), q = cut(b, a);
  const x0 = (p[0] / p[3] + 1) * 0.5 * width, y0 = (p[1] / p[3] + 1) * 0.5 * height, x1 = (q[0] / q[3] + 1) * 0.5 * width, y1 = (q[1] / q[3] + 1) * 0.5 * height;
  if (x0 === x1 && y0 === y1) return null;
  return { x0, y0, x1, y1, invW0: 1 / p[3], invW1: 1 / q[3] };
}
