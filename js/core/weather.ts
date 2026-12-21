/*
 * File:    js/core/weather.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Seeded draw of the weather by floor.
 */
// Weather by floor. A level lists segments [{ fromFloor, kind }]; Endless on a level loops them with growing strength.
// With no level (plain Endless) the old global cycle of five phases is used. Pure functions, no Three.js.
import type { Level, WeatherPhase, WeatherSegment, NextWeather, WeatherProfile, WeatherKind, DrawKind } from '../types.js';
import { WEATHER, phaseAt, PHASE_LEN, SEGMENT_LEN, SEVERITY, WEATHER_DRAW } from '../config.js';

type WeatherLevel = Pick<Level, 'weather'> | null | undefined;
const segsOf = (level: WeatherLevel): WeatherSegment[] | null => (level && level.weather && level.weather.length ? level.weather : null);
const periodOf = (segs: WeatherSegment[]): number => segs[segs.length - 1].fromFloor + SEGMENT_LEN;

// The weather at floor n: a weather table row plus idx, mult (strength) and seg (unique number per segment run).
export function weatherAt(level: WeatherLevel, n: number, loop = false): WeatherPhase {
  const segs = segsOf(level);
  if (!segs) { const ph = phaseAt(n); return { ...ph, seg: Math.floor(n / PHASE_LEN) }; }
  const doLoop = loop && segs.length > 1;
  const period = periodOf(segs), cyc = doLoop ? Math.floor(n / period) : 0, m = doLoop ? n % period : n;
  let idx = 0;
  for (let i = 0; i < segs.length; i++) if (segs[i].fromFloor <= m) idx = i;
  return { ...WEATHER[segs[idx].kind], idx, mult: 1 + 0.2 * cyc, seg: cyc * segs.length + idx };
}

// The next change after floor n: { at, left, wx } or null when the weather stays as it is.
export function nextWeather(level: WeatherLevel, n: number, loop = false): NextWeather | null {
  const segs = segsOf(level);
  if (!segs) { const left = PHASE_LEN - (n % PHASE_LEN); return { at: n + left, left, wx: phaseAt(n + left) }; }
  if (segs.length <= 1) return null;
  const period = periodOf(segs), cyc = loop ? Math.floor(n / period) : 0, m = loop ? n % period : n;
  const j = segs.findIndex((s) => s.fromFloor > m);
  let at;
  if (j >= 0) at = cyc * period + segs[j].fromFloor;
  else if (loop) at = (cyc + 1) * period + segs[0].fromFloor;
  else return null;
  return { at, left: at - n, wx: weatherAt(level, at, loop) };
}

// ---- The random weather of a run (S0006 13) ----
// Pure and seeded: the same seed and profile give the same segments. Floors 0..clearFloors-1 are clear. From there a new
// weather is drawn every minLen..maxLen floors by weights; the draw may only stay or get worse (same or higher severity),
// with a small chance to clear up (back to clear or partly cloudy). Harder profiles put more weight on the bad end.
const KINDS = Object.keys(SEVERITY) as DrawKind[];
function rng(seed: number): () => number {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The weight (percent) a profile gives `kind` at `floor`: the growth only raises kinds of severity 3 and up, from the first draw on. */
export function weightAt(profile: WeatherProfile, kind: DrawKind, floor: number): number {
  const w = profile.weights[kind];
  return SEVERITY[kind] >= 3 ? w * (1 + profile.growth * Math.max(0, floor - WEATHER_DRAW.clearFloors)) : w;
}
function pick(r: number, kinds: DrawKind[], profile: WeatherProfile, floor: number): DrawKind {
  let total = 0; for (const k of kinds) total += weightAt(profile, k, floor);
  let x = r * total;
  for (const k of kinds) { x -= weightAt(profile, k, floor); if (x < 0) return k; }
  return kinds[kinds.length - 1];
}
/** One draw: the weather after `cur` at `floor`, from the random numbers r1 (clear up?) and r2 (which kind). */
export function drawNext(profile: WeatherProfile, cur: DrawKind, floor: number, r1: number, r2: number): DrawKind {
  const sev = SEVERITY[cur];
  if (sev > 0 && r1 < WEATHER_DRAW.clearUp) return pick(r2, ['clear', 'partly'], profile, floor);
  return pick(r2, KINDS.filter((k) => SEVERITY[k] >= sev), profile, floor);
}
/** The weather segments of a run for `seed`, `horizon` floors ahead (default WEATHER_DRAW.horizon). Never repeats a kind twice in a row. */
export function drawWeather(profile: WeatherProfile, seed: number, horizon: number = WEATHER_DRAW.horizon): WeatherSegment[] {
  const r = rng(seed), segs: WeatherSegment[] = [{ fromFloor: 0, kind: 'clear' }];
  let cur: DrawKind = 'clear', f = WEATHER_DRAW.clearFloors;
  while (f < horizon) {
    const next = drawNext(profile, cur, f, r(), r()), len = WEATHER_DRAW.minLen + Math.floor(r() * (WEATHER_DRAW.maxLen - WEATHER_DRAW.minLen + 1));
    if (next !== segs[segs.length - 1].kind) segs.push({ fromFloor: f, kind: next });
    cur = next; f += len;
  }
  return segs;
}
/** The worst weather kind (by severity) a tower met up to floor n, for the result screen. */
export function worstWeather(level: WeatherLevel, n: number): WeatherKind {
  const segs = segsOf(level); let worst: WeatherKind = 'clear', ws = -1;
  const sev = (k: WeatherKind): number => (k in SEVERITY ? SEVERITY[k as DrawKind] : k === 'typhoon' ? 6 : k === 'sandstorm' ? 4 : k === 'heatHaze' ? 1 : 0);
  if (!segs) { for (let f = 0; f <= n; f += PHASE_LEN) { const k = phaseAt(f).kind; if (sev(k) > ws) { ws = sev(k); worst = k; } } return worst; }
  for (const sg of segs) if (sg.fromFloor <= n && sev(sg.kind) > ws) { ws = sev(sg.kind); worst = sg.kind; }
  return worst;
}
