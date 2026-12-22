// S0019 01: the GTAO fragment shader of three.js, corrected for depth-only use at half resolution. Pure, no Three.js.
//
// Since S0015 04 the pass reads the full-resolution hardware depth into a half-resolution AO buffer. The centre of a half-res pixel is a corner between
// four depth texels: the shader takes the depth of one of them but rebuilds the position at the corner, and which texel wins flips in bands with float
// rounding. The samples round the same way. On a surface seen at a flat angle half a texel is a real step in depth, so flat roofs, paving, far facades and
// hillsides shaded themselves: bands on roofs from about 150 m, curtains and see-through boxes over the far city. Now the centre and every sample sit on
// the centre of the texel their depth comes from, and a sample in the pixel's own texel (no direction to it) is skipped.
//
// Second, the AO fades out between AO_FADE.near and AO_FADE.far: a 1.15 m radius is under two half-res pixels at 700 m, and past a few kilometres the
// 24-bit depth itself steps by metres. Fragments past the far end skip the pass (the AO target is cleared to white).
//
// S0028 02: the pass is multiplied over the finished picture, after the fog. So the AO also fades by the haze that the materials got at that depth
// (js/core/haze-amount.ts); without this creases stayed dark where the haze had already hidden the wall. A blizzard fades it earlier still (S0022).
import { HAZE_AMOUNT_GLSL } from './haze-amount.js';

/** View distance (m along the view axis) where the AO starts to fade and where it is gone. */
export const AO_FADE = { near: 250, far: 700 } as const;

/** Share of the AO kept at view distance `d` (1 near, 0 far), the same smoothstep as the shader. */
export function aoKeep(d: number): number {
  const t = Math.min(1, Math.max(0, (d - AO_FADE.near) / (AO_FADE.far - AO_FADE.near)));
  return 1 - t * t * (3 - 2 * t);
}

const MARK = '// skyline-gtao';
const n = AO_FADE.near.toFixed(1), f = AO_FADE.far.toFixed(1);
// [text in the vendor shader, how often it occurs, its replacement]
const EDITS: readonly (readonly [string, number, string])[] = [
  ['void main() {', 1, `${MARK}
		uniform vec3 uAoFog; uniform float uHzLook; uniform float uHzReach; uniform vec3 uHzAir;   // fog near, far, blizzard 0..1; the finale haze (js/haze.ts)
		${HAZE_AMOUNT_GLSL}
		vec2 texelCentre(vec2 uv, float bias) { vec2 s = vec2(textureSize(tDepth, 0)); return (floor(uv * s + bias) + 0.5) / s; }
		bool otherTexel(vec2 a, vec2 b) { vec2 d = abs(a - b) * vec2(textureSize(tDepth, 0)); return max(d.x, d.y) > 0.5; }
		void main() {
			vec2 cUv = texelCentre(vUv, 0.25);   // the bias keeps a corner off the rounding edge: always the same one of the four texels`],
  ['float depth = getDepth(vUv.xy);', 1, 'float depth = getDepth(cUv);'],
  ['vec3 viewPos = getViewPosition(vUv, depth);', 1, `vec3 viewPos = getViewPosition(cUv, depth);\n\t\t\tif (-viewPos.z > ${f}) { discard; return; }`],
  ['vec3 viewNormal = getViewNormal(vUv);', 1, 'vec3 viewNormal = getViewNormal(cUv);'],
  ['vec2 sampleUv = sampleClipPos.xy / sampleClipPos.w * 0.5 + 0.5;', 1, 'vec2 sampleUv = texelCentre(sampleClipPos.xy / sampleClipPos.w * 0.5 + 0.5, 0.0);'],
  ['if (abs(viewDelta.z) < thickness) {', 2, 'if (abs(viewDelta.z) < thickness && otherTexel(sampleSceneUvDepth.xy, cUv)) {'],
  ['ao = pow(ao, scale);', 1, `ao = mix(ao, 1., smoothstep(${n}, ${f}, -viewPos.z));\n\t\t\tao = pow(ao, scale);`],
  ['gl_FragColor = FRAGMENT_OUTPUT;', 1, 'ao = mix(ao, 1.0, max(hzAmount(-viewPos.z, uAoFog.x, uAoFog.y), uAoFog.z * smoothstep(uAoFog.x * 0.5, uAoFog.y * 0.75, -viewPos.z)));\n\t\t\tgl_FragColor = FRAGMENT_OUTPUT;'],
];
/** The corrected GTAO fragment shader; throws when the shader does not have the expected lines, so a three.js update cannot drop the fix silently. */
export function patchGtaoShader(frag: string): string {
  if (frag.includes(MARK)) return frag;
  let out = frag;
  for (const [from, count, to] of EDITS) {
    if (frag.split(from).length - 1 !== count) throw new Error(`GTAO shader: expected ${count} x "${from}"`);
    out = out.split(from).join(to);
  }
  // the two helpers read textureSize in getSceneUvAndDepth, which stands before main: declare them there too
  return out.replace('float getDepth(const vec2 uv)', 'vec2 texelCentre(vec2 uv, float bias);\n\t\tbool otherTexel(vec2 a, vec2 b);\n\t\tfloat getDepth(const vec2 uv)');
}
