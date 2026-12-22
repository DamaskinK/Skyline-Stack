// S0028 01: the tram rails keep a minimum width on screen (the rule of js/core/rail-width.ts). A rail vertex carries its own sideways offset from the middle
// of the rail in uv (metres, x and z; everything else in the same mesh has uv 0), and the vertex shader pushes it further out when the rail gets thin.
import * as THREE from 'three';
import { RAIL } from './core/rail-width.js';

const res = { value: 720 };   // height of the target being drawn into, pixels (one value for every rail material)
const size = new THREE.Vector2();
const note = (r: THREE.WebGLRenderer): void => { const rt = r.getRenderTarget(); res.value = rt ? rt.height : r.getDrawingBufferSize(size).y; };

const VS = `#include <begin_vertex>
  if (dot(uv, uv) > 0.0) {
    vec3 rwSide = vec3(uv.x, 0.0, uv.y);
    vec3 rwView = cameraPosition - (modelMatrix * vec4(transformed - rwSide, 1.0)).xyz;
    float rwDist = max(length(rwView), 0.5), rwCos = dot(normalize(rwSide), rwView / rwDist);
    float rwPx = ${RAIL.w.toFixed(3)} * max(sqrt(max(1.0 - rwCos * rwCos, 0.0)), ${RAIL.minFore.toFixed(2)}) * projectionMatrix[1][1] * 0.5 * uRailH / rwDist;
    float rwK = clamp(${RAIL.minPx.toFixed(2)} / rwPx, 1.0, ${RAIL.maxScale.toFixed(1)});
    transformed += rwSide * (rwK - 1.0);
    #ifdef USE_COLOR
      vColor.rgb *= 1.0 + ${RAIL.lift.toFixed(2)} * min(rwK - 1.0, 1.0);
    #endif
  }`;

export function keepRailWidth<M extends THREE.Material>(m: M): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uRailH = res;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uRailH;').replace('#include <begin_vertex>', VS);
  };
  return m;
}
/** A mesh with rails tells the shader how high the target is that it is drawn into. */
export function trackRailHeight(mesh: THREE.Mesh): void { mesh.onBeforeRender = note; }
