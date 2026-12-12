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
