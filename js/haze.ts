// The haze of the air, one rule for every material (S0021). Until then the far terrain and the far city used a fog that never closes (S0005 05) while the near ring,
// the city corridor, trees and cars used Three's plain fog, which reaches 100 % at `fog.far`. Nobody saw it in play (the corridor ends 900 m from the camera), but the
// finale shows the whole corridor from 1 to 3 km: its ground and houses turned into one flat plate of fog colour with a hard edge where the far terrain began.
// `patchHaze` is called for every material by js/weather-look.ts, so ground, houses, trees and landmarks at the same distance always lose the same colour.
//
// Two states, blended by `uHzLook`:
//   0  the game: `scene.fog`, capped in clear weather so distant blocks and hills stay a faint silhouette (in fog and rain, fog.far < 350 m, it closes as before).
//      Between 350 and 560 m the cap comes in gradually: weather changes and the gusts of a blizzard seen from high up sweep fog.far through this range;
//   1  the finale (js/finale-look.ts): aerial perspective. The haze thickens exponentially with distance and takes its colour from the direction looked in: warm towards
//      the sun, cool away from it. The sky dome (js/world.ts) uses the same colour at its horizon, so the land melts into the sky.
import * as THREE from 'three';

export const hazeU = {
  uHzLook: { value: 0 },
  uHzWarm: { value: new THREE.Color(0xffffff) }, uHzCool: { value: new THREE.Color(0xffffff) },
  uHzSun: { value: new THREE.Vector3(0, 0, -1) },          // horizontal direction of the sun, in view space
  uHzUp: { value: new THREE.Vector3(0, 1, 0) },            // world up, in view space
  uHzRay: { value: new THREE.Vector4(1, 1, 0, 0) },        // view ray of a pixel: xy scale (tan of the half angles times 2 / buffer size), zw offset
  uHzAir: { value: new THREE.Vector3(3500, 1.3, 0.9) },    // distance scale (m), exponent, thickest haze
};

/** Share of the haze colour that lies towards the sun, for the cosine between the (horizontal) view and sun directions. Shared by the sky dome. */
export const HAZE_WARM_GLSL = 'float hzWarm(float c) { return pow(0.5 + 0.5 * c, 3.0); }';

const DECL = `#ifdef USE_FOG
uniform float uHzLook; uniform vec3 uHzWarm; uniform vec3 uHzCool; uniform vec3 uHzSun; uniform vec3 uHzUp; uniform vec4 uHzRay; uniform vec3 uHzAir;
${HAZE_WARM_GLSL}
#endif
void main() {`;

/** Takes the place of Three's `fog_fragment`. */
export const HAZE_FOG_GLSL = `
  #ifdef USE_FOG
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    float hazeCap = 0.30 + 0.36 * clamp((vFogDepth - 1500.0) / 3000.0, 0.0, 1.0) + 0.14 * clamp((vFogDepth - 6000.0) / 12000.0, 0.0, 1.0);
    fogFactor = min(fogFactor, mix(1.0, hazeCap, smoothstep(350.0, 560.0, fogFar)));
    vec3 hazeCol = fogColor;
    if (uHzLook > 0.001) {
      vec3 hzD = normalize(vec3(gl_FragCoord.xy * uHzRay.xy + uHzRay.zw, -1.0));
      hzD = normalize(hzD - uHzUp * dot(hzD, uHzUp) + vec3(1e-5));
      hazeCol = mix(fogColor, mix(uHzCool, uHzWarm, hzWarm(dot(hzD, uHzSun))), uHzLook);
      fogFactor = mix(fogFactor, uHzAir.z * (1.0 - exp(-pow(vFogDepth / uHzAir.x, uHzAir.y))), uHzLook);
    }
    gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeCol, fogFactor);
  #endif`;

/** Puts the shared haze into a shader that has fog (idempotent). */
export function patchHaze(sh: { fragmentShader: string; uniforms: Record<string, { value: unknown }> }): void {
  if (sh.fragmentShader.includes('uniform float uHzLook') || !sh.fragmentShader.includes('void main() {')) return;
  const f = sh.fragmentShader.replace('#include <fog_fragment>', HAZE_FOG_GLSL);
  if (!f.includes('uHzLook')) return;
  Object.assign(sh.uniforms, hazeU);
  sh.fragmentShader = f.replace('void main() {', DECL);
}

/** Per frame: the view rays and the sun direction for the camera and the buffer the frame is drawn into. */
export function aimHaze(cam: THREE.PerspectiveCamera, bufW: number, bufH: number, sunDir: THREE.Vector3): void {
  const ty = Math.tan(cam.fov * Math.PI / 360) / cam.zoom, tx = ty * cam.aspect;
  hazeU.uHzRay.value.set(2 * tx / Math.max(1, bufW), 2 * ty / Math.max(1, bufH), -tx, -ty);
  hazeU.uHzSun.value.set(sunDir.x, 0, sunDir.z).normalize().transformDirection(cam.matrixWorldInverse);
  hazeU.uHzUp.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
}
