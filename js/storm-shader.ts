// The blizzard inside other shaders (S0022): the uniforms and the GLSL that the surfaces (js/weather-look.ts), the sky (js/world.ts) and the flakes
// (js/blizzard.ts) share, so the haze that crosses a house front also crosses the sky behind it. No draw call and no texture.
import * as THREE from 'three';

/** uBz: storm 0..1, gust 0..1, drifts 0..1, warm city light in the haze 0..1. uBzWind: wind direction x, z, metres travelled by the haze, clock. uBzTop: the tower's top (x, y, z) and whether there is one. */
export const stormU = { uBz: { value: new THREE.Vector4() }, uBzWind: { value: new THREE.Vector4(1, 0, 0, 0) }, uBzTop: { value: new THREE.Vector4() } };

export const STORM_GLSL = /* glsl */`
uniform vec4 uBz; uniform vec4 uBzWind; uniform vec4 uBzTop;
float bzH(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bzN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bzH(i), bzH(i + vec2(1.0, 0.0)), f.x), mix(bzH(i + vec2(0.0, 1.0)), bzH(i + vec2(1.0, 1.0)), f.x), f.y); }
// one sheet of driven snow, seen where the ray passes a distance: stretched along the wind, slanting down with it
float bzSheet(vec3 p, float f, float sp){
  float u = dot(p.xz, uBzWind.xy), v = dot(p.xz, vec2(-uBzWind.y, uBzWind.x));
  float n = bzN(vec2((u - uBzWind.z * sp + p.y * 0.7) * f * 0.5, (p.y * 0.9 + v * 0.6) * f * 1.7));
  return smoothstep(0.38, 0.92, n);
}
// how much of what lies \`dist\` metres along \`dir\` the driven snow hides (0..1): three sheets, near to far; nothing nearer than ~40 m, so the tower stays clear
float bzCurtain(vec3 cam, vec3 dir, float dist){
  float k = uBz.x * (0.3 + 0.7 * uBz.y) * (1.0 - 0.65 * smoothstep(80.0, 320.0, cam.y));       // from high over the city (flights, the finale) the storm lies below
  float a = bzSheet(cam + dir * 62.0, 0.052, 1.0) * smoothstep(42.0, 78.0, dist) * 0.5;
  float b = bzSheet(cam + dir * 135.0, 0.024, 0.9) * smoothstep(95.0, 170.0, dist) * 0.68;
  float c = bzSheet(cam + dir * 300.0, 0.0105, 0.8) * smoothstep(200.0, 360.0, dist) * 0.75;
  return 1.0 - (1.0 - a * k) * (1.0 - b * k) * (1.0 - c * k);
}
`;

const FOG = /* glsl */`
#ifdef USE_FOG
if (uBz.x > 0.001 && vFogDepth > 42.0) {
  vec3 bzP = (uInvView * vec4(-vViewPosition, 1.0)).xyz - cameraPosition; float bzL = length(bzP);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 1.13, bzCurtain(cameraPosition, bzP / bzL, bzL));
}
#endif
#include <premultiplied_alpha_fragment>`;

/** Every lit material: the driven snow in front of it, after its own fog. */
export function patchStorm(shader: { fragmentShader: string; uniforms: Record<string, { value: unknown }> }, uInvView: { value: THREE.Matrix4 }): void {
  const f = shader.fragmentShader;
  if (f.includes('bzCurtain(cameraPosition') || !f.includes('varying vec3 vViewPosition') || !f.includes('#include <premultiplied_alpha_fragment>') || !f.includes('void main() {')) return;
  Object.assign(shader.uniforms, stormU);
  let head = f.includes('uniform vec4 uBz;') ? '' : STORM_GLSL;
  if (!f.includes('uniform mat4 uInvView')) { head += 'uniform mat4 uInvView;\n'; shader.uniforms.uInvView = uInvView; }
  shader.fragmentShader = f.replace('void main() {', `${head}void main() {`).replace('#include <premultiplied_alpha_fragment>', FOG);
}
