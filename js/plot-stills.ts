// Stills of the plots for the plot loader (S0006 22): a small picture of each plot, taken from the live scene (the menu shows every plot in turn, and a flight ends on the plot's start view),
// kept in memory and in localStorage, so the loader between plots can show where the player is going. A plot that was never on screen in that season has the shipped picture (S0042, assets/ui/stills, made by scripts/plot-stills.mjs).
// S0027: a still belongs to the season it was rendered in (Christmas or normal) and is only shown in that season.
import { xmasOn } from './christmas.js';
import { shippedStill, stillKey, staleStillKeys, stillAllowed } from './core/still-keys.js';

const W = 480, H = 270;
const cache = new Map<string, string>();
let pending: string | null = null;
const shipped = new Map<string, Promise<string | null>>();   // the shipped pictures asked for so far; a failed one may be asked for again
try { for (const k of staleStillKeys(Object.keys(localStorage))) localStorage.removeItem(k); } catch { /* no storage */ }

export const Stills = {
  /** The next rendered frame is stored as the still of plot `id`. */
  request(id: string): void { pending = id; },
  /** Call right after a frame was drawn (before the browser shows it, so the canvas can still be read); `snow` = the snow cover of that frame. */
  grab(src: HTMLCanvasElement, snow: number): void {
    if (!pending) return;
    const id = pending, xmas = xmasOn(); pending = null;
    if (!stillAllowed(xmas, snow)) return;
    try {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); if (!g || !src.width || !src.height) return;
      const k = Math.max(W / src.width, H / src.height), w = src.width * k, h = src.height * k;
      g.drawImage(src, (W - w) / 2, (H - h) / 2, w, h);
      const url = c.toDataURL('image/jpeg', 0.62);
      if (url.length < 3000) return;                                  // an empty canvas: do not keep it
      const key = stillKey(id, xmas); cache.set(key, url);
      try { localStorage.setItem(key, url); } catch { /* storage full or blocked: memory only */ }
    } catch { /* the canvas could not be read */ }
  },
  /** The still of plot `id` in that season, or null when it was never taken. */
  get(id: string, xmas: boolean): string | null {
    const key = stillKey(id, xmas), m = cache.get(key); if (m) return m;
    try { const s = localStorage.getItem(key); if (s) { cache.set(key, s); return s; } } catch { /* no storage */ }
    return null;
  },
  /** The shipped picture, once it is loaded and decoded; null when it is missing. */
  shipped(id: string, xmas: boolean): Promise<string | null> {
    const url = shippedStill(id, xmas); let p = shipped.get(url);
    if (!p) { const im = new Image(); im.src = url; p = im.decode().then(() => url, () => { shipped.delete(url); return null; }); shipped.set(url, p); }
    return p;
  },
  /** S0044: the map asks for the pictures of its plots early, so the loader has them at once over a real network too. */
  warm(ids: readonly string[], xmas: boolean): void { for (const id of ids) if (!this.get(id, xmas)) void this.shipped(id, xmas); },
  /** The picture the loader opens with: the own still, else the shipped one; null when that takes longer than `ms` (the loader then takes `shipped` when it comes) or the file is missing. */
  async picture(id: string, xmas: boolean, ms = 250): Promise<string | null> {
    return this.get(id, xmas) ?? Promise.race([this.shipped(id, xmas), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
  },
};
