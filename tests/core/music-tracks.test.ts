// S0006 15: every Kosice plot has its own track file within the size budget, with tempo and key for the tension layer.
import { describe, it, expect } from 'vitest';
import { statSync } from 'node:fs';
import { TRACKS, OWN_TRACKS, XMAS_TRACKS, xmasTrackFor } from '../../js/core/music-tracks.js';
import { cityById } from '../../js/levels.js';

describe('soundtrack per plot (S0006 15)', () => {
  it('every Kosice plot and the finale have a file of at most 3 MB and a tempo and key', () => {
    for (const id of OWN_TRACKS) {
      const size = statSync(`assets/audio/music/${id}.mp3`).size;
      expect(size, id).toBeGreaterThan(500_000); expect(size, id).toBeLessThanOrEqual(3_000_000);
      expect(TRACKS[id].bpm, id).toBeGreaterThanOrEqual(50); expect(TRACKS[id].bpm, id).toBeLessThanOrEqual(180);
      expect(TRACKS[id].root, id).toBeGreaterThanOrEqual(0); expect(TRACKS[id].root, id).toBeLessThan(12);
    }
  });
  it('each plot of the Kosice district names its own track', () => {
    const ids = (cityById('kosice')!.district!.plots).map((p) => p.id);
    for (const id of ids) expect(OWN_TRACKS, id).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('holiday tracks (S0012 05) stay under 6 MB together and cover every Kosice plot', () => {
    const total = XMAS_TRACKS.reduce((sum, id) => sum + statSync(`assets/audio/music/${id}.mp3`).size, 0);
    expect(total).toBeLessThanOrEqual(6_000_000);
    const ids = (cityById('kosice')!.district!.plots).map((p) => p.id);
    for (const id of ids) expect(XMAS_TRACKS).toContain(xmasTrackFor(id));
  });
});
