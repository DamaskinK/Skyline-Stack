import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { PLOT_KIT_IDS, kitIdForPlot, floorNodeName, kitMaterialKind } from '../../js/core/tower-kits.js';
import { LEVELS, NEWTOWN } from '../../js/levels.js';

describe('tower-kits mapping (S0006 29)', () => {
  it('maps every Kosice district plot to its themed kit in manifest.json', () => {
    const kosice = LEVELS.find((l) => l.id === 'kosice');
    expect(kosice?.district?.plots).toHaveLength(5);
    const manifest = JSON.parse(fs.readFileSync('assets/levels/kosice/manifest.json', 'utf8')) as {
      assets: { id: string; type: string; url: string; bytes?: number }[];
    };
    const byId = new Map(manifest.assets.map((a) => [a.id, a]));

    for (const plot of kosice!.district!.plots) {
      const kitId = kitIdForPlot(plot.id);
      expect(kitId, `plot ${plot.id} should map to a kit`).toBeTruthy();
      const entry = byId.get(kitId!);
      expect(entry, `manifest should contain ${kitId}`).toBeDefined();
      expect(entry!.type).toBe('gltf');
      expect(fs.existsSync(entry!.url), `GLB ${entry!.url} should exist`).toBe(true);
      expect(entry!.bytes).toBe(fs.statSync(entry!.url).size);
    }
    expect(Object.keys(PLOT_KIT_IDS).sort()).toEqual(['cathedral', 'hlavna-south', 'juzna', 'kulturpark', 'terasa']);
  });

  it('returns null for Endless (null/undefined) and non-Kosice plots', () => {
    expect(kitIdForPlot(null)).toBeNull();
    expect(kitIdForPlot(undefined)).toBeNull();
    expect(kitIdForPlot('')).toBeNull();
    for (const plot of NEWTOWN.district!.plots) {
      expect(kitIdForPlot(plot.id)).toBeNull();
    }
  });

  it('resolves floor node names for normal, gold, and lod1 variants', () => {
    expect(floorNodeName(0, false, 0)).toBe('tw_floor_0');
    expect(floorNodeName(1, false, 0)).toBe('tw_floor_1');
    expect(floorNodeName(5, false, 0)).toBe('tw_floor_2');
    expect(floorNodeName(-1, false, 0)).toBe('tw_floor_2');
    expect(floorNodeName(2, false, 1)).toBe('tw_floor_2_lod1');
    expect(floorNodeName(0, true, 0)).toBe('tw_floor_gold');
    expect(floorNodeName(2, true, 0)).toBe('tw_floor_gold');
    expect(floorNodeName(1, true, 1)).toBe('tw_floor_gold_lod1');
  });

  it('classifies GLB material names with warmglass checked before glass', () => {
    expect(kitMaterialKind('kit_warmglass')).toBe('warmglass');
    expect(kitMaterialKind('kit_warmglass.001')).toBe('warmglass');
    expect(kitMaterialKind('kit_glass')).toBe('glass');
    expect(kitMaterialKind('kit_glass.002')).toBe('glass');
    expect(kitMaterialKind('kit_brick')).toBe('brick');
    expect(kitMaterialKind('kit_gold')).toBe('gold');
    expect(kitMaterialKind('kit_detail')).toBe('detail');
    expect(kitMaterialKind('other')).toBe('detail');
  });
});

// S0019 02: heavy, light and bouncy floors are the plot's own floor, set apart the way the golden one is: the gold floor's trim (its own
// primitive) in the kind's trim material, the panes and the body as the kind wants them.
import { SPECIAL_KINDS, specialFloorNode, specialPartLook, SPECIAL_TRIM } from '../../js/core/tower-kits.js';
describe('special floors in the plot kit', () => {
  it('use the gold floor of the kit, whose trim is a part of its own', () => {
    expect([...SPECIAL_KINDS]).toEqual(['heavy', 'light', 'bouncy']);
    for (const k of SPECIAL_KINDS) { expect(specialFloorNode(k, 0)).toBe('tw_floor_gold'); expect(specialFloorNode(k, 1)).toBe('tw_floor_gold_lod1'); }
  });
  it('turn the gold trim into the kind trim and the warm panes into room glass (light: pale glass)', () => {
    for (const k of SPECIAL_KINDS) expect(specialPartLook(k, 'gold')).toBe(`trim-${k}`);
    expect(specialPartLook('heavy', 'warmglass')).toBe('glass');
    expect(specialPartLook('bouncy', 'warmglass')).toBe('glass');
    expect(specialPartLook('light', 'warmglass')).toBe('pale-glass');
    expect(specialPartLook('light', 'glass')).toBe('pale-glass');
    expect(specialPartLook('heavy', 'glass')).toBe('glass');
  });
  it('darken the body of a heavy floor, lighten a light one, keep a bouncy one; brick stays brick', () => {
    expect(specialPartLook('heavy', 'detail')).toBe('body-heavy');
    expect(specialPartLook('light', 'detail')).toBe('body-light');
    expect(specialPartLook('bouncy', 'detail')).toBe('body');
    for (const k of SPECIAL_KINDS) expect(specialPartLook(k, 'brick')).toBe('brick');
  });
  it('has one trim look per kind: dark steel, pale frame, pink', () => {
    const lum = (c: number): number => (0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;
    expect(lum(SPECIAL_TRIM.heavy.color)).toBeLessThan(0.35);
    expect(SPECIAL_TRIM.heavy.metalness).toBeGreaterThan(0.4);
    expect(lum(SPECIAL_TRIM.light.color)).toBeGreaterThan(0.9);
    const b = SPECIAL_TRIM.bouncy.color, r = (b >> 16) & 255, g = (b >> 8) & 255, bl = b & 255;
    expect(r).toBeGreaterThan(200); expect(g).toBeLessThan(120); expect(bl).toBeGreaterThan(120);
  });
});

import { SPECIAL_BODY_RECOLOUR, recolourVertex } from '../../js/core/tower-kits.js';
describe('special floors keep the wall of the normal floor', () => {
  const lin = (c: number): number[] => [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  it('only Juzna, whose gold floor has a paler wall, needs it', () => {
    expect(Object.keys(SPECIAL_BODY_RECOLOUR)).toEqual(['juzna']);
  });
  it('turns the gold wall (also shaded) back into the plot wall and leaves other colours alone', () => {
    const [[from, to]] = SPECIAL_BODY_RECOLOUR.juzna, f = lin(from), t = lin(to);
    const out = recolourVertex(f[0], f[1], f[2], SPECIAL_BODY_RECOLOUR.juzna);
    expect(out).not.toBeNull(); for (let i = 0; i < 3; i++) expect((out as number[])[i]).toBeCloseTo(t[i], 4);
    const shaded = recolourVertex(f[0] * 0.8, f[1] * 0.8, f[2] * 0.8, SPECIAL_BODY_RECOLOUR.juzna) as number[];
    for (let i = 0; i < 3; i++) expect(shaded[i]).toBeCloseTo(t[i] * 0.8, 4);
    const reveal = lin(0xe9ddcb);                                         // the window reveals are close in hue but stay
    expect(recolourVertex(reveal[0], reveal[1], reveal[2], SPECIAL_BODY_RECOLOUR.juzna)).toBeNull();
  });
});
