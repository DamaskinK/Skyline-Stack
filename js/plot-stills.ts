// Stills of the plots for the plot loader (S0006 22): a small picture of each plot, taken from the live scene (the menu shows every plot in turn, and a flight ends on the plot's start view),
// kept in memory and in localStorage, so the loader between plots can show where the player is going. Nothing is shipped: a plot that was never on screen has no still yet.
const KEY = 'skyline_still_v1_', W = 480, H = 270;
const cache = new Map<string, string>();
let pending: string | null = null;

export const Stills = {
  /** The next rendered frame is stored as the still of plot `id`. */
  request(id: string): void { pending = id; },
  /** Call right after a frame was drawn (before the browser shows it, so the canvas can still be read). */
  grab(src: HTMLCanvasElement): void {
    if (!pending) return;
    const id = pending; pending = null;
    try {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); if (!g || !src.width || !src.height) return;
      const k = Math.max(W / src.width, H / src.height), w = src.width * k, h = src.height * k;
      g.drawImage(src, (W - w) / 2, (H - h) / 2, w, h);
      const url = c.toDataURL('image/jpeg', 0.62);
      if (url.length < 3000) return;                                  // an empty canvas: do not keep it
      cache.set(id, url);
      try { localStorage.setItem(KEY + id, url); } catch { /* storage full or blocked: memory only */ }
    } catch { /* the canvas could not be read */ }
  },
  /** The still of plot `id`, or null when it was never taken. */
  get(id: string): string | null {
    const m = cache.get(id); if (m) return m;
    try { const s = localStorage.getItem(KEY + id); if (s) { cache.set(id, s); return s; } } catch { /* no storage */ }
    return null;
  },
};
