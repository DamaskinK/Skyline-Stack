// The story with the foreman (S0006 08) as pure rules: which line belongs to which moment, what has been seen, when the finale runs.
// No DOM, no clock, no storage access. The UI (js/story-ui.ts) asks here, draws the line and stores the seen list (skyline_story_v1).
import { STORY } from '../config.js';

export const PLOT_ORDER = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'] as const;
export type StoryPlot = (typeof PLOT_ORDER)[number];
export type EndVariant = 'lost' | 'one' | 'two' | 'three';
export const isStoryPlot = (cityId: string | null, plotId: string | null): plotId is StoryPlot =>
  cityId === STORY.cityId && !!plotId && (PLOT_ORDER as readonly string[]).includes(plotId);

// ---- stored state: the keys of every line that was shown ----
export interface StoryStored { v: 1; seen: string[] }
export const STORY_KEY = 'skyline_story_v1';
export const sanitize = (raw: unknown): StoryStored => {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return { v: 1, seen: o.v === 1 && Array.isArray(o.seen) ? o.seen.filter((k): k is string => typeof k === 'string') : [] };
};
export const isSeen = (st: StoryStored, key: string): boolean => st.seen.includes(key);
export const markSeen = (st: StoryStored, key: string): StoryStored => (isSeen(st, key) ? st : { v: 1, seen: [...st.seen, key] });
/** Replay (settings): every line is new again. */
export const replayed = (): StoryStored => ({ v: 1, seen: [] });

// ---- which line ----
export const startKey = (plotId: string): string => `start:${plotId}`;
export const endKey = (plotId: string, v: EndVariant): string => `end:${v === 'lost' ? 'lost' : 'won'}:${plotId}`;
export const flightKey = (plotId: string): string => `fly:${plotId}`;
export const FINALE_KEY = 'finale';

/** The result of a run as the story sees it: lost (the plot does not count) or won with 1, 2 or 3 stars. */
export function variantOf(r: { counts: boolean; stars: number }): EndVariant {
  if (!r.counts) return 'lost';
  return r.stars >= 3 ? 'three' : r.stars === 2 ? 'two' : 'one';
}
export const perfectNoteDue = (perfects: number): boolean => perfects >= STORY.perfectNote;

/** The start line of a plot, or null when it was seen or the tutorial speaks on this run instead (Terasa, first run). */
export function startLine(st: StoryStored, cityId: string | null, plotId: string | null, tutorialRuns: boolean): { key: string; plot: StoryPlot } | null {
  if (!isStoryPlot(cityId, plotId) || tutorialRuns) return null;
  const key = startKey(plotId);
  return isSeen(st, key) ? null : { key, plot: plotId };
}
/** The end line of a run: which variant, whether the perfect note follows, and the key to store. Null when this line was seen. */
export function endLine(st: StoryStored, cityId: string | null, plotId: string | null, r: { counts: boolean; stars: number; perfects: number }): { key: string; plot: StoryPlot; variant: EndVariant; note: boolean } | null {
  if (!isStoryPlot(cityId, plotId)) return null;
  const variant = variantOf(r), key = endKey(plotId, variant);
  return isSeen(st, key) ? null : { key, plot: plotId, variant, note: variant !== 'lost' && perfectNoteDue(r.perfects) };
}
/** The subtitle lines of the flight into `plotId`, or null when seen. */
export function flightLine(st: StoryStored, cityId: string | null, plotId: string | null): { key: string; plot: StoryPlot } | null {
  if (!isStoryPlot(cityId, plotId)) return null;
  const key = flightKey(plotId);
  return isSeen(st, key) ? null : { key, plot: plotId };
}
/** Which of the (two) subtitle lines belongs to a shot of the flight: the first until the first reveal, then the second. */
export function flightLineIndex(shots: readonly { kind: string }[], shotIndex: number): 0 | 1 {
  const firstReveal = shots.findIndex((s) => s.kind === 'reveal');
  return firstReveal >= 0 && shotIndex >= firstReveal ? 1 : 0;
}
/** The finale runs after a won run of the last plot, once (until replayed). */
export const finaleDue = (st: StoryStored, cityId: string | null, plotId: string | null, counts: boolean): boolean =>
  counts && cityId === STORY.cityId && plotId === PLOT_ORDER[PLOT_ORDER.length - 1] && !isSeen(st, FINALE_KEY);
