// S0019 01: the depth-only half-res GTAO works on depth texel centres (no bands on flat roofs, no curtains over the far city) and fades out with distance.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { AO_FADE, aoKeep, patchGtaoShader } from '../../js/core/gtao-shader.js';

const src = readFileSync(new URL('../../vendor/addons/shaders/GTAOShader.js', import.meta.url), 'utf8');
const frag = /fragmentShader:\s*\/\*\s*glsl\s*\*\/`([\s\S]*?)`/.exec(src)?.[1] ?? '';

describe('GTAO shader correction', () => {
  it('keeps full AO near the camera and none past the far end', () => {
    expect(aoKeep(0)).toBe(1);
    expect(aoKeep(AO_FADE.near)).toBe(1);
    expect(aoKeep(AO_FADE.far)).toBe(0);
    expect(aoKeep(5000)).toBe(0);
    const mid = aoKeep((AO_FADE.near + AO_FADE.far) / 2);
    expect(mid).toBeGreaterThan(0.3); expect(mid).toBeLessThan(0.7);
  });
  it('ends before one depth step of the 24-bit buffer (near 0.5 m) grows past a tenth of the AO thickness', () => {
    const step = (z: number): number => (z * z) / (0.5 * 2 ** 24);
    expect(step(AO_FADE.far)).toBeLessThan(0.15);
  });
  it('patches the vendor GTAO fragment shader: far fragments are skipped, the rest fade', () => {
    expect(frag).toContain('vec3 viewPos = getViewPosition(vUv, depth);');
    const out = patchGtaoShader(frag);
    expect(out).toContain(`-viewPos.z > ${AO_FADE.far.toFixed(1)}`);
    expect(out).toMatch(/ao = mix\(ao, 1\., smoothstep\([\d.]+, [\d.]+, -viewPos\.z\)\);\s*ao = pow\(ao, scale\);/);
    expect(patchGtaoShader(out)).toBe(out);                                // patching twice changes nothing
  });
  it('takes the position of the pixel and of every sample at the texel centre its depth comes from, and skips the own texel', () => {
    const out = patchGtaoShader(frag), main = out.slice(out.lastIndexOf('void main() {'));
    expect(main).toContain('getDepth(cUv)'); expect(main).toContain('getViewPosition(cUv, depth)'); expect(main).toContain('getViewNormal(cUv)');
    expect(main).not.toMatch(/get\w+\(vUv/);
    expect(out.split('otherTexel(sampleSceneUvDepth.xy, cUv)')).toHaveLength(3);
    expect(out).toContain('vec2 sampleUv = texelCentre(');
  });
  it('refuses a shader it does not know, so a three.js update cannot drop the fade silently', () => {
    expect(() => patchGtaoShader('void main() {}')).toThrow();
  });
});
