// The air of the weather inside other shaders (S0036): sheets of rain, fog banks and driven sand that cross the houses, the terrain and the sky alike, cloud shadows that
// pass over the city, rings and spray on wet ground. Beside js/storm-shader.ts, which does the same for the blizzard and lends its noise (bzN). No draw call and no texture.
import * as THREE from 'three';

/** uAir: rain sheets, fog banks, driven sand, cloud shadows (shares 0..1). uAirWind: wind direction x, z, metres travelled by the sheets, clock (s).
 *  uAirGust: gust 0..1, rings of the drops 0..1, spray over the ground 0..1, how far trees bend 0..1. uAirShade: offset of the cloud shadows x, z (m), size of the clouds (1/m). uAirBolt: direction x, z of the lightning, its light 0..1, its shape. */
export const airU = {
  uAir: { value: new THREE.Vector4() }, uAirWind: { value: new THREE.Vector4(1, 0, 0, 0) }, uAirGust: { value: new THREE.Vector4() }, uAirShade: { value: new THREE.Vector3(0, 0, 0.021) },
  uAirBolt: { value: new THREE.Vector4(0, -1, 0, 0) },
};
const DECL = 'uniform vec4 uAir; uniform vec4 uAirWind; uniform vec4 uAirGust; uniform vec3 uAirShade;\n';

/** Needs bzN (STORM_GLSL) before it. */
export const AIR_GLSL = /* glsl */`
${DECL}
// one sheet where the ray passes a distance. Rain hangs in tall curtains that lean with the wind and walk along with it, with fine falling lines in them; mist lies in soft lumps, thickest
// at the ground; sand drives low and flat
float airRain(vec3 p, float f){
  float u = dot(p.xz, uAirWind.xy), v = dot(p.xz, vec2(-uAirWind.y, uAirWind.x)), s = u + v * 0.9 + p.y * (0.25 + 0.5 * uAirGust.x);
  float n = bzN(vec2((s - uAirWind.z) * f, p.y * f * 0.22 + 7.0)), fine = bzN(vec2(s * f * 17.0, p.y * f * 1.1 + uAirWind.w * 1.9));
  return smoothstep(0.34, 0.86, n) * (0.72 + 0.42 * fine);
}
float airBank(vec3 p, float f){
  vec2 q = vec2(dot(p.xz, uAirWind.xy) - uAirWind.z * 0.55, dot(p.xz, vec2(-uAirWind.y, uAirWind.x)));
  float n = bzN(q * f + p.y * f * 0.8) * 0.65 + bzN(q * f * 2.7 + vec2(uAirWind.w * 0.03, p.y * f * 3.0)) * 0.35;
  return smoothstep(0.36, 0.74, n) * exp(-max(p.y - 4.0, 0.0) * 0.022);
}
float airSand(vec3 p, float f){
  float u = dot(p.xz, uAirWind.xy), v = dot(p.xz, vec2(-uAirWind.y, uAirWind.x));
  float n = bzN(vec2((u - uAirWind.z * 1.5 + p.y * 0.5) * f * 0.5, (p.y * 1.1 + v * 0.5) * f * 1.6)) * 0.7 + bzN(vec2((u - uAirWind.z * 1.9) * f * 2.1, (p.y * 1.3 + v * 0.7) * f * 5.0)) * 0.3;
  return smoothstep(0.34, 0.8, n) * exp(-max(p.y - 20.0, 0.0) * 0.008);
}
// how much of what lies \`dist\` metres along \`dir\` the moving air hides (0..1); nothing nearer than ~38 m, so the tower stays clear
float airVeil(vec3 cam, vec3 dir, float dist){
  float n0 = smoothstep(38.0, 70.0, dist), n1 = smoothstep(95.0, 170.0, dist), high = 1.0 - 0.65 * smoothstep(80.0, 320.0, cam.y), keep = 1.0;
  vec3 a = cam + dir * 58.0, b = cam + dir * 140.0;
  float ga = smoothstep(-16.0, 1.0, a.y), gb = smoothstep(-30.0, 1.0, b.y); n0 *= ga; n1 *= gb;                      // nothing hangs under the ground: looked at steeply from above the sheets fan out
  if (uAir.x > 0.003) { float k = uAir.x * (0.4 + 0.6 * uAirGust.x); keep *= (1.0 - airRain(a, 0.034) * n0 * 0.42 * k) * (1.0 - airRain(b, 0.015) * n1 * 0.6 * k); }
  if (uAir.y > 0.003) keep *= (1.0 - airBank(a, 0.021) * n0 * 0.62 * uAir.y) * (1.0 - airBank(b, 0.0105) * n1 * 0.7 * uAir.y);
  if (uAir.z > 0.003) { float k = uAir.z * (0.45 + 0.55 * uAirGust.x); keep *= (1.0 - airSand(a, 0.05) * n0 * 0.5 * k) * (1.0 - airSand(b, 0.021) * n1 * 0.6 * k); }
  return (1.0 - keep) * high;
}
// the colour the sheet lays over the picture, from the colour of the haze
vec3 airTint(vec3 haze){ return haze * (1.0 + 0.1 * uAir.x + 0.05 * uAir.y) * mix(vec3(1.0), vec3(1.08, 0.94, 0.74), uAir.z); }
// share of the sunlight a cloud takes away at a place on the ground: soft edged, drifting with the wind
float airShadow(vec2 p){
  vec2 q = (p - uAirShade.xy) * uAirShade.z;
  return smoothstep(0.42, 0.62, bzN(q) * 0.72 + bzN(q * 2.6 + 3.7) * 0.28) * uAir.w;
}
`;

/** In the surface patch of js/weather-look.ts, after wxW, wxUp, wxPud and wxn are known: rings of the drops in puddles and on wet ground, and spray that the gusts drive over it. */
export const AIR_SURFACE = /* glsl */`
  if (uAirGust.y + uAirGust.z > 0.002 && wxUp > 0.01) {
    float airD = length(vViewPosition);
    if (uAirGust.y > 0.002 && airD < 70.0) {
      vec2 airP = wxW.xz * 1.35, airC = floor(airP); float airR = 0.0;
      for (int i = 0; i < 2; i++) {
        float t = uAirWind.w * 1.7 + bzH(airC + float(i) * 17.3) * 9.0, life = fract(t), n = floor(t);
        vec2 c = airC + 0.5 + (vec2(bzH(airC + n * 0.37), bzH(airC.yx + n * 0.61 + 5.0)) - 0.5) * 0.44;
        float d = abs(length(airP - c) - life * 0.42); airR += (1.0 - smoothstep(0.02, 0.075, d)) * (1.0 - life) * step(bzH(airC + n + 9.0), uAirGust.y);
        airP += 0.5; airC = floor(airP);
      }
      diffuseColor.rgb += airR * (0.025 + 0.16 * wxPud) * uWet * wxUp * (1.0 - smoothstep(35.0, 70.0, airD));
    }
    if (uAirGust.z > 0.002) {
      vec2 airQ = vec2(dot(wxW.xz, uAirWind.xy), dot(wxW.xz, vec2(-uAirWind.y, uAirWind.x))); float airT = uAirWind.z * 1.5;
      float airW = bzN(vec2(airQ.x * 0.06 - airT * 0.05, airQ.y * 0.11)), airS = bzN(vec2(airQ.x * 0.16 - airT * 0.14, airQ.y * 0.6 + airW * 3.0)) * 0.7 + bzN(vec2(airQ.x * 0.55 - airT * 0.5, airQ.y * 1.9 + airW * 6.0)) * 0.3;
      float airB = smoothstep(0.4, 0.8, airS) * smoothstep(0.3, 0.65, bzN(vec2(airQ.x * 0.028 - airT * 0.026, airQ.y * 0.04))) * uAirGust.z * (1.0 - smoothstep(90.0, 230.0, airD));
      diffuseColor.rgb = mix(diffuseColor.rgb, uAir.z > 0.01 ? vec3(0.62, 0.45, 0.27) : vec3(0.42, 0.47, 0.53), airB * 0.55);
    }
  }`;

const SHADE = /* glsl */`
if (uAir.w > 0.003) {
  vec3 airSp = (uInvView * vec4(-vViewPosition, 1.0)).xyz; float airSh = airShadow(airSp.xz + airSp.y * 0.5);
  outgoingLight = max(vec3(0.0), outgoingLight - reflectedLight.directDiffuse * airSh);
}
#include <opaque_fragment>`;
const VEIL = /* glsl */`
#ifdef USE_FOG
if (uAir.x + uAir.y + uAir.z > 0.003 && vFogDepth > 36.0) {
  vec3 airP = (uInvView * vec4(-vViewPosition, 1.0)).xyz - cameraPosition; float airL = length(airP);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, airTint(fogColor), airVeil(cameraPosition, airP / airL, airL));
}
#endif
#include <premultiplied_alpha_fragment>`;

/** Every lit material: the moving air in front of it, after its own fog, and the cloud shadows on it. Runs after `patchStorm`, whose noise and inverse view matrix it uses. */
export function patchAir(shader: { fragmentShader: string; uniforms: Record<string, { value: unknown }> }): void {
  const f = shader.fragmentShader;
  if (f.includes('uniform vec4 uAir;') || !f.includes('float bzN(') || !f.includes('uniform mat4 uInvView') || !f.includes('#include <premultiplied_alpha_fragment>')) return;
  Object.assign(shader.uniforms, airU);
  // a patched surface (js/weather-look.ts) has its code in front of main(); the declarations go in front of the first use
  shader.fragmentShader = f.replace('void main() {', `${AIR_GLSL}void main() {`).replace('#include <opaque_fragment>', SHADE).replace('#include <premultiplied_alpha_fragment>', VEIL);
}

/** Vertex code of swaying plants (js/vegetation.ts): bend with the wind of rain, storm and sand, as a blizzard does on its own uniforms. */
export const AIR_BEND_DECL = 'uniform vec4 uAirWind; uniform vec4 uAirGust;\n';
export const AIR_BEND = /* glsl */`
        if (uAirGust.w > 0.001) {
          vec3 airD = vec3(uAirWind.x, 0.0, uAirWind.y); float airQ = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
          float airK = uAirGust.w * (0.02 + 0.07 * uAirGust.x + (0.008 + 0.017 * uAirGust.x) * (sin(ph * 3.3) + 0.6 * sin(ph * 6.1 + 1.0))) * sw;
          transformed.xz += vec2(dot(instanceMatrix[0].xyz, airD), dot(instanceMatrix[2].xyz, airD)) / sqrt(airQ) * airK; transformed.y -= airK * airK * 0.2;
        }`;
