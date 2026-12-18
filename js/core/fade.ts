// The fade rule (S0010 03): a value moves toward its goal at a fixed pace, so that the whole 0..1 range takes `dur` seconds.
// Weather, sky, far lights and end-of-run effects use it, so nothing switches from one frame to the next.
/** One step of `dt` seconds from `v` toward `goal`; `dur` = seconds the full range `span` takes (a goal nearer than one step is reached exactly). */
export function fadeStep(v: number, goal: number, dur: number, dt: number, span = 1): number {
  if (dur <= 0) return goal;
  const step = (span / dur) * Math.max(0, dt);
  return goal > v ? Math.min(goal, v + step) : Math.max(goal, v - step);
}
/** The biggest change per second a fade of `dur` seconds over `span` may show (for tests and frame series). */
export const fadeRate = (dur: number, span = 1): number => span / dur;
