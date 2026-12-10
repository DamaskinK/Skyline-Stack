// A cyclist's arms (S0006 43): two bones from each shoulder to the grip of the handlebar, the elbow bending out and down.
// The rider sits on a pivot at the hip that leans the torso forward; all positions here are in the bike's own frame
// (x right, y up, z forward, metres, before the bike group's scale).
export type V3 = [number, number, number];
export const HIP: V3 = [0, 0.78, -0.16];       // the rider's pivot on the saddle
export const LEAN = 0.7;                       // torso lean forward, radians
export const BODY_DROP = 0.58;                 // the figure's origin hangs this far below the hip pivot
export const SHOULDER_Y = 1.0, SHOULDER_X = 0.2;   // in the figure's own frame (js/people/figure.ts)
export const UPPER = 0.22, FORE = 0.22;        // upper arm, forearm: shoulder to hand centre is 0.44 m
export const BAR: V3 = [0, 0.76, 0.34];        // centre of the handlebar
export const GRIP_X = 0.2;                     // each hand holds the bar this far off the centre line

/** The shoulder of a rider (side -1 left, +1 right) in the bike frame, for a figure scaled by `scale`. */
export function shoulderOf(side: number, scale = 1): V3 {
  const y = SHOULDER_Y * scale - BODY_DROP, c = Math.cos(LEAN), s = Math.sin(LEAN);
  return [side * SHOULDER_X * scale, HIP[1] + y * c, HIP[2] + y * s];
}
export const gripOf = (side: number): V3 => [side * GRIP_X, BAR[1], BAR[2]];

/** Two-bone solve: the elbow between a shoulder and a target hand, bent towards `pole`. The hand is clamped to the reach. */
export function armPose(shoulder: V3, target: V3, pole: V3 = [0, -1, -0.2]): { elbow: V3; hand: V3 } {
  let dx = target[0] - shoulder[0], dy = target[1] - shoulder[1], dz = target[2] - shoulder[2];
  const d0 = Math.hypot(dx, dy, dz) || 1e-6, d = Math.min(UPPER + FORE - 0.005, d0);
  dx /= d0; dy /= d0; dz /= d0;
  const along = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d), h = Math.sqrt(Math.max(0, UPPER * UPPER - along * along));
  const pd = pole[0] * dx + pole[1] * dy + pole[2] * dz;
  let px = pole[0] - pd * dx, py = pole[1] - pd * dy, pz = pole[2] - pd * dz; const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
  return {
    elbow: [shoulder[0] + dx * along + px * h, shoulder[1] + dy * along + py * h, shoulder[2] + dz * along + pz * h],
    hand: [shoulder[0] + dx * d, shoulder[1] + dy * d, shoulder[2] + dz * d],
  };
}
