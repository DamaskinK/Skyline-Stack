import { describe, expect, it, vi } from 'vitest';

vi.mock('three', () => {
  class Bag { constructor(public x = 0, public y = 0, public z = 0, public w = 0) {} }
  return { Color: Bag, Vector3: Bag, Vector4: Bag };
});
import { HAZE_FOG_GLSL, hazeU, patchHaze } from '../../js/haze.js';

const shader = (fragmentShader: string) => ({ fragmentShader, uniforms: {} as Record<string, { value: unknown }> });

describe('the shared haze (S0021)', () => {
  it('replaces the plain fog of a material, so no layer reaches 100 % fog before its neighbour', () => {
    for (const lit of ['vec3 lit;', 'vec4 basic;']) {        // the frame every built-in fragment shader of Three r160 shares
      const sh = shader(`#include <fog_pars_fragment>\nvoid main() {\n${lit}\n#include <fog_fragment>\n}`);
      patchHaze(sh);
      expect(sh.fragmentShader).not.toContain('#include <fog_fragment>');
      expect(sh.fragmentShader).toContain('hzAmount(vFogDepth');
      expect(sh.uniforms.uHzLook).toBe(hazeU.uHzLook);
    }
  });
  it('gives the uniforms to a material that already carries the haze text (far terrain, facades, landmarks), once', () => {
    const sh = shader(`void main() {\n${HAZE_FOG_GLSL}\n}`);
    patchHaze(sh); const once = sh.fragmentShader; patchHaze(sh);
    expect(sh.fragmentShader).toBe(once);
    expect(once.split('uniform float uHzLook').length).toBe(2);
  });
  it('brings the cap in gradually, so a blizzard gust or a change of weather never makes the city jump', () => {
    expect(HAZE_FOG_GLSL).not.toMatch(/step\(\s*500/);
    expect(HAZE_FOG_GLSL).toContain('hzAmount(vFogDepth, fogNear, fogFar)');   // the cap and its ramp: tests/core/haze-amount.test.ts
  });
  it('leaves a shader without fog alone', () => {
    const sh = shader('void main() { gl_FragColor = vec4(1.0); }');
    patchHaze(sh);
    expect(sh.fragmentShader).toBe('void main() { gl_FragColor = vec4(1.0); }');
    expect(sh.uniforms).toEqual({});
  });
});
