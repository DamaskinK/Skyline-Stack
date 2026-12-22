// S0028 02: how much of the air lies over a point at a view depth, one rule for the materials (js/haze.ts) and for the ambient occlusion (js/core/gtao-shader.ts),
// which is multiplied over the finished picture and so has to fade by the same amount. Pure; the GLSL below and the function beside it are the same rule.

/** The haze never closes in clear weather; between these `fog.far` values (m) the cap comes in (in fog, rain and storm the fog closes). */
export const HAZE_CLOSE = { from: 350, to: 560 } as const;

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** 1 while the fog closes over the far land (rain, storm, fog), 0 in clear weather. The sky takes the haze colour at its horizon by this much. */
export const hazeMurk = (fogFar: number): number => 1 - smooth(HAZE_CLOSE.from, HAZE_CLOSE.to, fogFar);

/** Share of the haze colour at view depth `d`; `look` blends to the finale's aerial perspective `air` [scale m, exponent, thickest]. */
export function hazeAmount(dist: number, near: number, far: number, look = 0, air: readonly [number, number, number] = [1, 1, 0], reach = 1): number {
  const d = dist / reach;
  const cap = 0.30 + 0.36 * clamp01((d - 1500) / 3000) + 0.14 * clamp01((d - 6000) / 12000);
  let f = Math.min(smooth(near, far, d), 1 + (cap - 1) * smooth(HAZE_CLOSE.from, HAZE_CLOSE.to, far));
  if (look > 0.001) f += (air[2] * (1 - Math.exp(-Math.pow(d / air[0], air[1]))) - f) * look;
  return f;
}

const F = HAZE_CLOSE.from.toFixed(1), T = HAZE_CLOSE.to.toFixed(1);
/** `hzAmount(depth, fogNear, fogFar)`; the includer declares `uniform float uHzLook; uniform float uHzReach; uniform vec3 uHzAir;` first. */
export const HAZE_AMOUNT_GLSL = `float hzAmount(float dist, float near, float far) {
  float d = dist / uHzReach;   // S0028 03: flights and the finale see farther
  float cap = 0.30 + 0.36 * clamp((d - 1500.0) / 3000.0, 0.0, 1.0) + 0.14 * clamp((d - 6000.0) / 12000.0, 0.0, 1.0);
  float f = min(smoothstep(near, far, d), mix(1.0, cap, smoothstep(${F}, ${T}, far)));
  if (uHzLook > 0.001) f = mix(f, uHzAir.z * (1.0 - exp(-pow(d / uHzAir.x, uHzAir.y))), uHzLook);
  return f;
}`;
