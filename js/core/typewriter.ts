// Typing text for the dialogue (S0006 52) as pure timing: no DOM, no clock, no audio. The UI (js/dialogue-ui.ts) feeds it the time since the line began
// and shows that many characters; a voice blip plays for every character that `blips` says is voiced. Also reused by the story (S0006 08).
import { DIALOGUE } from '../config.js';

export interface TypeTiming { cps: number; pauseComma: number; pauseEnd: number; pauseSoft: number }
export const defaultTiming = (): TypeTiming => ({ cps: DIALOGUE.cps, pauseComma: DIALOGUE.pauseComma, pauseEnd: DIALOGUE.pauseEnd, pauseSoft: DIALOGUE.pauseSoft });

/** Extra wait (ms) after a character: a short one after a comma, a longer one after a full stop, none inside "3.5" or "..." runs except at the end. */
export function pauseAfter(ch: string, nextCh: string | undefined, t: TypeTiming): number {
  if (nextCh !== undefined && nextCh !== ' ' && nextCh !== '\n') return 0;
  if (ch === '.' || ch === '!' || ch === '?') return t.pauseEnd;
  if (ch === ',' || ch === ';') return t.pauseComma;
  if (ch === ':' || ch === '-') return t.pauseSoft;
  return 0;
}

/** The moment (ms from the start of the line) each character appears: starts[i] is when character i is shown. The line ends at `total`. */
export function schedule(text: string, t: TypeTiming = defaultTiming()): { starts: number[]; total: number } {
  const per = 1000 / Math.max(1, t.cps), starts: number[] = [];
  let at = 0;
  for (let i = 0; i < text.length; i++) { starts.push(at); at += per + pauseAfter(text[i], text[i + 1], t); }
  return { starts, total: at };
}

/** How many characters are shown `elapsed` ms after the line began (all of them once the schedule is over). */
export function shownCount(sch: { starts: number[]; total: number }, elapsed: number): number {
  if (elapsed >= sch.total) return sch.starts.length;
  let lo = 0, hi = sch.starts.length;   // first index whose start is later than elapsed
  while (lo < hi) { const m = (lo + hi) >> 1; if (sch.starts[m] <= elapsed) lo = m + 1; else hi = m; }
  return lo;
}

/** Does character `i` get a voice blip? Letters and digits only, every `every`-th of them, so the speech has a rhythm and not a buzz. */
export function blips(text: string, i: number, every: number = DIALOGUE.blipEvery): boolean {
  if (!/[\p{L}\p{N}]/u.test(text[i] ?? '')) return false;
  let k = 0;
  for (let j = 0; j < i; j++) if (/[\p{L}\p{N}]/u.test(text[j])) k++;
  return k % Math.max(1, every) === 0;
}

/** The pitch factor of a blip: the same letter always sounds the same, neighbours differ a little (deterministic, no random). */
export function blipPitch(ch: string, spread: number = DIALOGUE.voice.spread): number {
  const c = ch.toLowerCase().charCodeAt(0) || 0;
  return 1 + (((c * 7) % 9) - 4) / 4 * spread;
}
