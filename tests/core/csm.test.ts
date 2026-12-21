import { describe, it, expect, vi } from 'vitest';

vi.mock('three', () => {
  class Vector2 { constructor(public x = 0, public y = 0) {} set(x: number, y: number) { this.x = x; this.y = y; return this; } }
  class Vector3 {
    constructor(public x = 0, public y = 0, public z = 0) {}
    copy(v: Vector3) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
    crossVectors(a: Vector3, b: Vector3) {
      const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
      this.x = x; this.y = y; this.z = z; return this;
    }
    normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
    dot(v: Vector3) { return this.x * v.x + this.y * v.y + this.z * v.z; }
    addScaledVector(v: Vector3, s: number) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  }
  class Matrix4 { copy() { return this; } }
  class DataTexture { magFilter = 0; minFilter = 0; needsUpdate = false; }
  class DirectionalLight {
    name = '';
    castShadow = false;
    position = new Vector3();
    target = { position: new Vector3(), updateMatrixWorld() {} };
    shadow = { mapSize: new Vector2(), radius: 1, bias: 0, normalBias: 0, map: null, matrix: new Matrix4(), camera: { updateProjectionMatrix() {} } };
    updateMatrixWorld() {}
  }
  class Scene { matrixWorldAutoUpdate = true; onAfterRender: unknown = null; }
  return {
    Vector2, Vector3, Matrix4, DataTexture, DirectionalLight, Scene,
    NearestFilter: 1003,
    ShaderChunk: {
      lights_fragment_begin: 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;',
    },
  };
});

import * as THREE from 'three';
import { PRESETS } from '../../js/core/gfx.js';
import { CSM_MAP_SIZE, isCsmActive, csmCascades, snapShadowCamera, patchCsm, cascadeDue } from '../../js/csm.js';

describe('3-cascade CSM configuration and texel snapping', () => {
  it('activates only on High with shadowSize >= 2048 and bypasses Medium, Low, and shadow-off Custom', () => {
    expect(isCsmActive('high', 4096)).toBe(true);
    expect(isCsmActive('high', 2048)).toBe(true);
    expect(isCsmActive('high', 1024)).toBe(false);
    expect(isCsmActive('high', 0)).toBe(false);
    expect(isCsmActive('medium', 2048)).toBe(false);
    expect(isCsmActive('medium', 4096)).toBe(false);
    expect(isCsmActive('low', 0)).toBe(false);
  });

  it('produces monotonic cascade extents with ~2.5 cm/texel near, ~8.8 cm/texel mid, and 250 m far reach', () => {
    const play = csmCascades(PRESETS.high, false);
    expect(play.half0).toBe(26);
    expect(play.half1).toBe(90);
    expect(play.half2).toBe(250);
    expect((2 * play.half0) / CSM_MAP_SIZE).toBeCloseTo(0.02539, 4);
    expect((2 * play.half1) / CSM_MAP_SIZE).toBeCloseTo(0.08789, 4);
    expect((2 * play.half2) / CSM_MAP_SIZE).toBeCloseTo(0.24414, 4);
    expect(play.normalBias0).toBeLessThan(play.normalBias1);
    expect(play.normalBias1).toBeLessThan(play.normalBias2);

    const flight = csmCascades(PRESETS.high, true);
    expect(flight.half0).toBeGreaterThan(play.half0);
    expect(flight.half1).toBeGreaterThan(play.half1);
    expect(flight.half2).toBeGreaterThanOrEqual(play.half2);
  });

  it('snaps light target onto an exact integer-texel grid along shadow camera axes', () => {
    const sunDir = new THREE.Vector3(0.4, 0.75, -0.5).normalize();
    const half = 26;
    const texel = (2 * half) / CSM_MAP_SIZE;
    const up = new THREE.Vector3(0, 1, 0);
    const sx = new THREE.Vector3().crossVectors(up, sunDir).normalize();
    const sy = new THREE.Vector3().crossVectors(sunDir, sx);

    const lA = new THREE.DirectionalLight();
    const lB = new THREE.DirectionalLight();
    snapShadowCamera(lA, new THREE.Vector3(1.23, 4.56, -7.89), sunDir, half, 150, CSM_MAP_SIZE);
    snapShadowCamera(lB, new THREE.Vector3(1.27, 4.59, -7.91), sunDir, half, 150, CSM_MAP_SIZE);

    const dx = (lB.target.position.dot(sx) - lA.target.position.dot(sx)) / texel;
    const dy = (lB.target.position.dot(sy) - lA.target.position.dot(sy)) / texel;
    expect(Math.abs(dx - Math.round(dx))).toBeLessThan(1e-6);
    expect(Math.abs(dy - Math.round(dy))).toBeLessThan(1e-6);
  });

  it('patches lit fragment shaders both with and without existing uInvView (e.g. noSnow materials)', () => {
    const inv = { value: new THREE.Matrix4() };
    const noSnowShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      fragmentShader: '#include <shadowmap_pars_fragment>\nvoid main() {\n#include <lights_fragment_begin>\n}',
    };
    patchCsm(noSnowShader, inv);
    expect(noSnowShader.fragmentShader).toContain('uniform mat4 uInvView;');
    expect(noSnowShader.fragmentShader).toContain('float csmGetShadow(');
    expect(noSnowShader.fragmentShader).toContain('csmGetShadow(');
    expect(noSnowShader.uniforms.uInvView).toBe(inv);
    expect(noSnowShader.uniforms.uCsmOn).toBeDefined();

    const weatherShader = {
      uniforms: { uInvView: inv } as Record<string, { value: unknown }>,
      fragmentShader: '#include <shadowmap_pars_fragment>\nuniform float uSnow; uniform mat4 uInvView;\nvoid main() {\n#include <lights_fragment_begin>\n}',
    };
    patchCsm(weatherShader, inv);
    expect(weatherShader.fragmentShader.match(/uniform mat4 uInvView/g)).toHaveLength(1);
    expect(weatherShader.fragmentShader).toContain('csmGetShadow(');
  });

  it('staggers the mid cascade every 2nd frame and the far cascade every 4th, never on the same frame', () => {
    const mid: number[] = [], far: number[] = [];
    for (let f = 0; f < 16; f++) {
      const m = cascadeDue(1, f, false, 0, 0), r = cascadeDue(2, f, false, 0, 0);
      if (m) mid.push(f); if (r) far.push(f);
      expect(m && r).toBe(false);
    }
    expect(mid).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(far).toEqual([1, 5, 9, 13]);
  });

  it('renders a cascade at once when forced, when the focus moved past its step or when the sun turned', () => {
    expect(cascadeDue(1, 1, true, 0, 0)).toBe(true);
    expect(cascadeDue(2, 2, true, 0, 0)).toBe(true);
    expect(cascadeDue(1, 3, false, 1.4, 0)).toBe(false);
    expect(cascadeDue(1, 3, false, 1.6, 0)).toBe(true);
    expect(cascadeDue(2, 3, false, 2.9, 0)).toBe(false);
    expect(cascadeDue(2, 3, false, 3.1, 0)).toBe(true);
    expect(cascadeDue(1, 3, false, 0, 0.003)).toBe(false);
    expect(cascadeDue(2, 3, false, 0, 0.005)).toBe(true);
  });

  it('S0021: in the finale the boxes grow with the distance to the city, in steps, and never shrink below those of a flight', () => {
    const g = PRESETS.high, fl = csmCascades(g, true);
    expect(csmCascades(g, true, 0)).toEqual(fl);
    const near = csmCascades(g, true, 10), far = csmCascades(g, true, 1800);
    expect(near.half0).toBe(fl.half0); expect(near.half1).toBe(fl.half1); expect(near.half2).toBeGreaterThanOrEqual(fl.half2);
    expect(far.half2).toBeGreaterThanOrEqual(1800); expect(far.half2).toBeLessThan(2400);
    expect(far.half0).toBeLessThan(far.half1); expect(far.half1).toBeLessThan(far.half2);
    expect(csmCascades(g, true, 1801)).toEqual(csmCascades(g, true, 1800));      // no new texel grid for every metre of the climb
  });
});
