// How the clouds move (S0013 04). The sky layer and the 3D clouds drift with the wind, but never jump when the wind changes:
// the wind they follow is an eased copy of the real one (it closes in on it over a few seconds, with a limit on how fast it may turn or grow),
// the sky offset is a sum over time (offset += rate * dt), and the 3D clouds fade out before they wrap round to the other side.
// Speeds are those of real clouds seen from the ground: slow, a little faster in a storm. Pure functions; no random numbers.
export const CLOUD = {
  ease: 6,                  // s, time constant of the eased wind
  slew: 0.5,                // game wind units per second, the most the eased wind may change by
  windCap: 6,               // game wind units, the strongest wind the clouds follow (a storm is about 7)
  sky: { base: [0.012, 0.004] as const, perWind: 0.0012, max: 0.022 },   // sky layer: uv per second in calm air, per wind unit, and the cap of the whole rate
  puff: { base: 0.55, perWind: 0.1, max: 1.8 },                          // 3D clouds: metres per second: the cloud's own drift (times its factor 0.6..1.4), per wind unit, cap of the wind part
  wrap: 230,                // m, the 3D clouds wrap at +-wrap
  fade: 50,                 // m, they shrink to nothing over the last `fade` metres before the wrap
} as const;

export interface Drift { ex: number; ez: number; ox: number; oz: number }   // eased wind and sky offset
export const newDrift = (): Drift => ({ ex: 0, ez: 0, ox: 0, oz: 0 });

/** Moves the eased wind toward `wind` (exponential, with the slew limit) and adds the sky rate to the offset. Returns the offset rate (uv/s). */
export function stepDrift(d: Drift, wind: { x: number; z: number }, dt: number): { x: number; z: number } {
  dt = Math.min(Math.max(dt, 0), 0.25);
  let tx = wind.x, tz = wind.z; const sp = Math.hypot(tx, tz);
  if (sp > CLOUD.windCap) { tx *= CLOUD.windCap / sp; tz *= CLOUD.windCap / sp; }
  const a = 1 - Math.exp(-dt / CLOUD.ease);
  let dx = (tx - d.ex) * a, dz = (tz - d.ez) * a; const dl = Math.hypot(dx, dz), lim = CLOUD.slew * dt;
  if (dl > lim) { dx *= lim / dl; dz *= lim / dl; }
  d.ex += dx; d.ez += dz;
  let rx = CLOUD.sky.base[0] + d.ex * CLOUD.sky.perWind, rz = CLOUD.sky.base[1] + d.ez * CLOUD.sky.perWind;
  const r = Math.hypot(rx, rz); if (r > CLOUD.sky.max) { rx *= CLOUD.sky.max / r; rz *= CLOUD.sky.max / r; }
  d.ox += rx * dt; d.oz += rz * dt;
  return { x: rx, z: rz };
}

/** The velocity (m/s) of a 3D cloud with own factor `own` (0.6..1.4) in the eased wind of `d`. */
export function puffVelocity(d: Drift, own: number): { x: number; z: number } {
  let wx = d.ex * CLOUD.puff.perWind, wz = d.ez * CLOUD.puff.perWind; const w = Math.hypot(wx, wz);
  if (w > CLOUD.puff.max) { wx *= CLOUD.puff.max / w; wz *= CLOUD.puff.max / w; }
  return { x: CLOUD.puff.base * own + wx, z: wz };
}

/** How much of its size a 3D cloud at (x, z) keeps: 1 inside, falling to 0 at the wrap line, so it is gone before it jumps to the other side. */
export function edgeFade(x: number, z: number): number {
  const e = CLOUD.wrap - Math.max(Math.abs(x), Math.abs(z)) - 5, k = Math.min(1, Math.max(0, e / (CLOUD.fade - 5)));
  return k * k * (3 - 2 * k);
}

/** Wraps a coordinate of a 3D cloud round the ring of +-wrap (the cloud is invisible there, see `edgeFade`). */
export const wrapCoord = (v: number): number => (v > CLOUD.wrap ? v - 2 * CLOUD.wrap : v < -CLOUD.wrap ? v + 2 * CLOUD.wrap : v);
