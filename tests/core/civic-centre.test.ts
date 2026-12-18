// Terasa by the Magistrat (S0006 18): the plot's site, the civic-centre footprints in its near ring, and the camera yaw of the plot.
import { describe, it, expect } from 'vitest';
import { cityById } from '../../js/levels.js';
import { CAM_OFFSETS, camOffset } from '../../js/config.js';
import { KOSICE_LANDMARKS, landmarkRings } from '../../js/core/landmark-sites.js';
import { ringRing, boxRing } from '../../js/core/geometry2d.js';

const city = cityById('kosice')!, plots = city.district!.plots, terasa = plots.find((p) => p.id === 'terasa')!;
const a = city.site as { lat: number; lon: number }, b = terasa.site as { lat: number; lon: number };
const off = { x: (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), z: -(b.lat - a.lat) * 111320 };
const rings = (name: string): number[] => landmarkRings('kosice', off)[Object.keys(KOSICE_LANDMARKS).indexOf(name)];

describe('Terasa by the Magistrat', () => {
  it('stays the first plot with its id and name', () => {
    expect(plots[0].id).toBe('terasa'); expect(terasa.name).toBe('Terasa');
    expect(terasa.landmarksInView).toEqual(['magistrat', 'trade-center', 'police', 'galeria']);
  });
  it('stands within 150 m of the Magistrat footprint and clear of every civic footprint', () => {
    const tower = boxRing(0, 0, 16, 16, 0);                  // the pad
    expect(ringRing(tower, rings('magistrat'))).toBeLessThan(150);
    for (const n of ['magistrat', 'trade-center', 'police', 'galeria', 'galeria-lot']) expect(ringRing(tower, rings(n)), n).toBeGreaterThan(15);
    expect(ringRing(tower, rings('magistrat-square'))).toBeGreaterThan(5);          // the paved square in front of the Magistrat starts 9 m from the pad
  });
  it('has the Magistrat, Trade Center, police and the mall in its near ring (the 250 m square round the site)', () => {
    for (const n of ['magistrat', 'trade-center', 'police', 'galeria', 'galeria-lot']) {
      const r = rings(n); let inside = false;
      for (let i = 0; i < r.length; i += 2) if (Math.abs(r[i]) < 250 && Math.abs(r[i + 1]) < 250) inside = true;
      expect(inside, n).toBe(true);
    }
  });
});

describe('plot camera yaw', () => {
  it('leaves the cameras alone without a yaw and turns them about the tower with one', () => {
    for (let m = 0; m < 3; m++) {
      expect(camOffset(m).map((v, i) => v - CAM_OFFSETS[m][i]).every((d) => Math.abs(d) < 1e-9)).toBe(true);
      const [x, y, z] = camOffset(m, -70);
      expect(Math.hypot(x, z)).toBeCloseTo(Math.hypot(CAM_OFFSETS[m][0], CAM_OFFSETS[m][2]), 9); expect(y).toBe(CAM_OFFSETS[m][1]);
    }
    const [x, , z] = camOffset(2, 90);                         // camera 2 sits 10 m south of the tower (+z); 90 degrees clockwise from above puts it 10 m west
    expect(x).toBeCloseTo(-10, 9); expect(z).toBeCloseTo(0, 9);
  });
  it('gives every plot the framing of the Terasa tutorial: scale 1, only the yaw differs (S0009 02)', () => {
    for (const p of plots) expect(p.camScale ?? 1, p.id).toBe(1);
    const d = (id: string) => { const q = plots.find((x) => x.id === id)!, o = camOffset(0, q.camYaw ?? 0, q.camScale ?? 1); return [Math.hypot(o[0], o[2]), o[1]]; };
    for (const p of plots) { const [h, y] = d(p.id), [rh, ry] = d('terasa'); expect(h).toBeCloseTo(rh, 9); expect(y).toBeCloseTo(ry, 9); }
  });
  it('is set per plot on the landmark in view; the cathedral plot keeps the standard cameras', () => {
    const yaw = (id: string) => plots.find((p) => p.id === id)?.camYaw;
    expect(terasa.camYaw).toBe(-95); expect(yaw('juzna')).toBe(-125); expect(yaw('kulturpark')).toBe(120); expect(yaw('hlavna-south')).toBe(195); expect(yaw('cathedral')).toBeUndefined();
    expect(plots.filter((p) => p.camYaw !== undefined).map((p) => p.id)).toEqual(['terasa', 'hlavna-south', 'kulturpark', 'juzna']);
  });
});
