// Sounds of the weather that are computed once into loops (S0036): the patter of drops, grains of sand, drips, birds, cicadas, a far horn, plain noise. Pure and seeded: the
// same numbers every time. Every grain that runs over the end of a loop goes on at its start and every steady tone has a whole number of waves in it, so no loop has a seam.
const TAU = Math.PI * 2;
function rng(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const between = (r: number, a: number, b: number): number => a * Math.pow(b / a, r);        // even on a logarithmic scale, as the ear hears it

/** Adds a tone that rises at once and dies away with `tau` (s), gliding from `f0` to `f1` Hz over `len` seconds; `rise`: seconds of attack. Wraps round the end of the loop. */
function ping(d: Float32Array, sr: number, at: number, f0: number, f1: number, tau: number, amp: number, len = tau * 6, rise = 0.0004): void {
  const n = d.length, i0 = Math.floor(at * sr), m = Math.min(n, Math.ceil(len * sr)); let ph = 0;
  for (let i = 0; i < m; i++) { const t = i / sr, u = t / len; ph += TAU * (f0 + (f1 - f0) * u) / sr; d[(i0 + i) % n] += amp * Math.min(1, t / rise) * Math.exp(-t / tau) * Math.min(1, (1 - u) * 12) * Math.sin(ph); }
}
/** One whistled note: `f0` to `f1` with a bow in the middle, soft at both ends. */
function note(d: Float32Array, sr: number, at: number, f0: number, f1: number, bow: number, len: number, amp: number, trill = 0): void {
  const n = d.length, i0 = Math.floor(at * sr), m = Math.ceil(len * sr); let ph = 0;
  for (let i = 0; i < m; i++) { const u = i / m, f = f0 + (f1 - f0) * u + bow * Math.sin(Math.PI * u) + trill * Math.sin(TAU * 31 * i / sr); ph += TAU * f / sr; const e = Math.pow(Math.sin(Math.PI * u), 0.7); d[(i0 + i) % n] += amp * e * (Math.sin(ph) + 0.12 * Math.sin(2 * ph)); }
}
/** Scales the loop to the loudness `rms`, but never past `peak`. */
function level(d: Float32Array<ArrayBuffer>, rms = 0.1, peak = 0.95): Float32Array<ArrayBuffer> { let s = 0, p = 0; for (const v of d) { s += v * v; p = Math.max(p, Math.abs(v)); } const k = Math.min(rms / Math.sqrt(s / d.length || 1), peak / (p || 1)); for (let i = 0; i < d.length; i++) d[i] *= k; return d; }

export type BakeId = 'noise' | 'pink' | 'fine' | 'drops' | 'grains' | 'drip' | 'birds' | 'cicada' | 'horn';
/** Sample rate and length (s) of each loop. The lengths share no common beat, so the mix does not repeat. */
export const BAKE: Record<BakeId, { sr: number; dur: number }> = {
  noise: { sr: 32000, dur: 9.7 }, pink: { sr: 32000, dur: 12.1 }, fine: { sr: 24000, dur: 7.3 }, drops: { sr: 24000, dur: 8.9 }, grains: { sr: 24000, dur: 6.1 }, drip: { sr: 16000, dur: 13.7 }, birds: { sr: 24000, dur: 23.3 }, cicada: { sr: 24000, dur: 11 }, horn: { sr: 8000, dur: 47 },
};
const MAKE: Record<BakeId, (d: Float32Array, sr: number, dur: number, r: () => number) => void> = {
  noise: (d, _sr, _dur, r) => { for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1; },
  // air that moves: less and less towards the high tones (3 dB an octave), as wind has it. The filter runs over the noise twice, so its end leads into its start.
  pink: (d, _sr, _dur, r) => {
    const w = Float32Array.from(d, () => r() * 2 - 1); let a = 0, b = 0, c = 0;
    for (let k = 0; k < 2; k++) for (let i = 0; i < d.length; i++) { const v = w[i]; a = 0.99765 * a + 0.099046 * v; b = 0.963 * b + 0.2965164 * v; c = 0.57 * c + 1.0526913 * v; d[i] = a + b + c + 0.1848 * v; }
  },
  // drizzle: hundreds of tiny high ticks
  fine: (d, sr, dur, r) => { for (let i = 0, n = 520 * dur; i < n; i++) ping(d, sr, r() * dur, between(r(), 3200, 9500), 3000, between(r(), 0.0005, 0.0016), Math.pow(r(), 3)); },
  // rain on the site: fat drops on wood and concrete, plops in puddles, now and then the ring of steel (two tones that do not fit together)
  drops: (d, sr, dur, r) => {
    for (let i = 0, n = 240 * dur; i < n; i++) ping(d, sr, r() * dur, between(r(), 900, 4200), between(r(), 700, 2600), between(r(), 0.0012, 0.005), 0.8 * Math.pow(r(), 2.4));
    for (let i = 0, n = 9 * dur; i < n; i++) { const f = between(r(), 380, 900); ping(d, sr, r() * dur, f, f * 1.7, 0.016, 0.34 * r(), 0.05, 0.002); }
    for (let i = 0, n = 6 * dur; i < n; i++) { const at = r() * dur, f = between(r(), 1500, 3400), a = 0.3 * Math.pow(r(), 1.5); ping(d, sr, at, f, f, 0.045, a); ping(d, sr, at, f * 1.53, f * 1.53, 0.028, a * 0.6); }
  },
  // sand: very short, very many, in clouds that come and go (whole waves over the loop)
  grains: (d, sr, dur, r) => { for (let i = 0, n = 2600 * dur; i < n; i++) { const at = r() * dur, w = 0.5 + 0.3 * Math.sin(TAU * 3 * at / dur) + 0.2 * Math.sin(TAU * 7 * at / dur + 1); if (r() < w) ping(d, sr, at, between(r(), 4200, 10500), 5000, between(r(), 0.0002, 0.0006), Math.pow(r(), 2)); } },
  // fog: water falls from gutters and crane, each drop with a faint echo from the walls
  drip: (d, sr, dur, r) => { for (let i = 0; i < 13; i++) { const at = (i + 0.8 * r()) * dur / 13, f = between(r(), 800, 1700), a = 0.35 + 0.65 * r(); ping(d, sr, at, f, f * 1.45, 0.022, a, 0.09, 0.0015); ping(d, sr, at + 0.13, f, f * 1.4, 0.02, a * 0.3, 0.08, 0.003); ping(d, sr, at + 0.27, f, f * 1.35, 0.02, a * 0.12, 0.08, 0.004); } },
  // birds of a town: sparrows that chatter, a great tit with its two notes, a blackbird that flutes; each phrase nearer or farther away, with rests between
  birds: (d, sr, dur, r) => {
    const N = 15; for (let i = 0; i < N; i++) {
      let t = (i + 0.7 * r()) * dur / N; const a = 0.2 + 0.8 * r() * r(), who = r();
      if (who < 0.5) { const n = 2 + Math.floor(r() * 5), f = 3300 + r() * 1300; for (let k = 0; k < n; k++) { note(d, sr, t, f * (1 + 0.12 * r()), f * 0.82, 900 * r(), 0.05 + 0.04 * r(), a * 0.8); t += 0.11 + 0.1 * r(); } }
      else if (who < 0.78) { const n = 2 + Math.floor(r() * 3), f = 4100 + r() * 700; for (let k = 0; k < n; k++) { note(d, sr, t, f, f * 0.99, 60, 0.1, a * 0.7); note(d, sr, t + 0.14, f * 0.78, f * 0.77, 40, 0.13, a * 0.8); t += 0.34; } }
      else { const n = 3 + Math.floor(r() * 3); for (let k = 0; k < n; k++) { const f = 1700 + r() * 1100; note(d, sr, t, f, f * (0.85 + 0.3 * r()), 260 * (r() - 0.4), 0.13 + 0.12 * r(), a * 0.6, k === n - 1 ? 220 : 0); t += 0.2 + 0.08 * r(); } }
    }
  },
  // heat: cicadas that rasp in waves, and over them a thin beating shimmer; every frequency is a whole number of waves long
  cicada: (d, sr, dur) => {
    const w = (f: number): number => TAU * Math.round(f * dur) / dur, f = [4120, 4390, 4730, 5080, 5510].map(w), am = w(94), sl = [w(2 / dur), w(5 / dur)], sh = [w(7210), w(7213), w(6380)];
    for (let i = 0; i < d.length; i++) { const t = i / sr, saw = Math.pow(0.5 + 0.5 * Math.sin(am * t), 3), swell = 0.42 + 0.34 * Math.sin(sl[0] * t) + 0.24 * Math.sin(sl[1] * t + 1); let v = 0; for (let k = 0; k < 5; k++) v += Math.sin(f[k] * t + k * 1.7); d[i] = v * 0.2 * saw * Math.max(0, swell) + 0.05 * (Math.sin(sh[0] * t) + Math.sin(sh[1] * t)) + 0.025 * Math.sin(sh[2] * t); }
  },
  // a locomotive at the far station: two calls of a chord, softened by the way, with a long tail from the hills
  horn: (d, sr) => {
    const n = d.length; for (const [at, len, a] of [[5, 1.7, 1], [7.5, 0.9, 0.8]]) for (const [f, k] of [[311, 1], [370, 0.8], [622, 0.15]]) for (const [dl, g] of [[0, 1], [0.31, 0.4], [0.72, 0.26], [1.3, 0.15], [2.1, 0.07]]) {
      const i0 = Math.floor((at + dl) * sr), m = Math.floor((len + 0.9) * sr); for (let i = 0; i < m; i++) { const t = i / sr, e = Math.min(1, t / 0.22) * (t < len ? 1 : Math.exp(-(t - len) / 0.2)) * Math.min(1, (m - i) / (0.05 * sr)); d[(i0 + i) % n] += a * k * g * e * Math.sin(TAU * f * t) * (1 + 0.02 * Math.sin(TAU * 5 * t)); }
    }
  },
};
/** The samples of one loop, as loud as `rms` 0.1 (sparse ones: as far as their peaks allow). */
export function bake(id: BakeId): Float32Array<ArrayBuffer> { const { sr, dur } = BAKE[id], d = new Float32Array(Math.round(sr * dur)); MAKE[id](d, sr, dur, rng(id.length * 7919 + id.charCodeAt(0))); return level(d); }

/** Makes a recording loop without a seam, in place: its first `fade` samples after the silence at the start are laid over its end. Returns the samples between which to loop. */
export function crossSeam(channels: Float32Array[], fade: number): [number, number] {
  const n = channels[0].length, quiet = (i: number): boolean => channels.every((c) => Math.abs(c[i]) < 1e-4); let a = 0, z = n;
  while (a < n / 4 && quiet(a)) a++; while (z > n * 0.75 && quiet(z - 1)) z--;
  const f = Math.min(fade, Math.floor((z - a) / 4));
  for (const c of channels) for (let i = 0; i < f; i++) { const u = (i + 1) / (f + 1); c[z - f + i] = c[z - f + i] * Math.cos(u * Math.PI / 2) + c[a + i] * Math.sin(u * Math.PI / 2); }
  return [a + f, z];
}
