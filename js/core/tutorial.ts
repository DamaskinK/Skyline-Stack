// The tutorial with the foreman (S0006 07) as a pure step machine: no DOM, no clock, no storage access.
// A step either waits for a tap ('tap': the game holds still, the foreman talks) or for something the player does ('land', 'perfect', 'combo':
// the game runs). A step that needs luck (a perfect drop, a combo) shows "Continue" after a few drops, so nobody is blocked for ever.
// The right-hand panel (Stability, Slow-mo, Anchor, Next block) has a step each (S0006 52).
// The UI (js/tutorial-ui.ts) feeds it run events and draws the current step; the stored flag lives in localStorage under skyline_tutorial_v1.
import { TUTORIAL } from '../config.js';
import type { Mood } from './foreman-pose.js';

export type { Mood };
export type StepId = 'welcome' | 'drop' | 'timing' | 'perfect' | 'combo' | 'wind' | 'stability' | 'slowmo' | 'anchor' | 'steady' | 'nextblock' | 'population' | 'lives' | 'done';
export type Wait = 'tap' | 'land' | 'perfect' | 'combo';
/** What a step highlights: a world object (the hanging block, the landing marker) or an element of the HUD. */
export type Target = 'none' | 'foreman' | 'block' | 'marker' | 'combo' | 'wind' | 'stability' | 'slowmo' | 'anchor' | 'steady' | 'next' | 'residents' | 'lives';
export type Clip = 'idle' | 'talk' | 'point' | 'wave' | 'cheer' | 'facepalm' | 'walk' | 'think' | 'thumbsup' | 'worried' | 'surprised';
export interface StepDef { id: StepId; wait: Wait; target: Target; clip: Clip; mood: Mood; patience: number }

export const STEPS: readonly StepDef[] = [
  { id: 'welcome', wait: 'tap', target: 'none', clip: 'wave', mood: 'happy', patience: 0 },
  { id: 'drop', wait: 'land', target: 'block', clip: 'point', mood: 'focused', patience: 0 },
  { id: 'timing', wait: 'land', target: 'marker', clip: 'think', mood: 'thinking', patience: 0 },
  { id: 'perfect', wait: 'perfect', target: 'marker', clip: 'point', mood: 'happy', patience: TUTORIAL.patience.perfect },
  { id: 'combo', wait: 'combo', target: 'combo', clip: 'thumbsup', mood: 'proud', patience: TUTORIAL.patience.combo },
  { id: 'wind', wait: 'tap', target: 'wind', clip: 'worried', mood: 'worried', patience: 0 },
  { id: 'stability', wait: 'tap', target: 'stability', clip: 'point', mood: 'stern', patience: 0 },
  { id: 'slowmo', wait: 'tap', target: 'slowmo', clip: 'talk', mood: 'calm', patience: 0 },
  { id: 'anchor', wait: 'tap', target: 'anchor', clip: 'point', mood: 'proud', patience: 0 },
  { id: 'steady', wait: 'tap', target: 'steady', clip: 'point', mood: 'proud', patience: 0 },
  { id: 'nextblock', wait: 'tap', target: 'next', clip: 'think', mood: 'thinking', patience: 0 },
  { id: 'population', wait: 'tap', target: 'residents', clip: 'talk', mood: 'proud', patience: 0 },
  { id: 'lives', wait: 'tap', target: 'lives', clip: 'facepalm', mood: 'worried', patience: 0 },
  { id: 'done', wait: 'tap', target: 'none', clip: 'cheer', mood: 'happy', patience: 0 },
];

/** What the game tells the machine: a block was dropped, a block landed (and how), a life went. */
export type TutEvent = { type: 'drop' } | { type: 'land'; kind: 'perfect' | 'good' | 'risky'; combo: number } | { type: 'lifeLost' };
export interface TutState { phase: 'active' | 'done' | 'skipped'; step: number; drops: number; lost: number }

export const begin = (): TutState => ({ phase: 'active', step: 0, drops: 0, lost: 0 });
export const stepOf = (s: TutState): StepDef | null => (s.phase === 'active' ? STEPS[s.step] ?? null : null);
/** True while the game must stand still: a step that waits for a tap. */
export const holds = (s: TutState): boolean => stepOf(s)?.wait === 'tap';
/** The player may move on: a tap step, or a step that waits for luck and has had its drops. */
export const canContinue = (s: TutState): boolean => { const d = stepOf(s); return !!d && (d.wait === 'tap' || (d.patience > 0 && s.drops >= d.patience)); };
export const isRunning = (s: TutState): boolean => s.phase === 'active';

/** Go to the next step; after the last one the tutorial is done. Only moves when the step allows it (`canContinue`), so a stray tap in a step that waits for the player's action does nothing. */
export function next(s: TutState): TutState {
  if (!canContinue(s)) return s;
  return jump(s);
}
function jump(s: TutState): TutState {
  const n = s.step + 1;
  return n >= STEPS.length ? { ...s, phase: 'done', step: STEPS.length, drops: 0 } : { ...s, step: n, drops: 0 };
}
export const skip = (s: TutState): TutState => (s.phase === 'active' ? { ...s, phase: 'skipped', drops: 0 } : s);

/** A run event: counts drops in the step, moves on when the step's wish came true. */
export function onEvent(s: TutState, e: TutEvent): TutState {
  const d = stepOf(s); if (!d) return s;
  if (e.type === 'lifeLost') return { ...s, lost: s.lost + 1 };
  if (d.wait === 'tap') return s;
  if (e.type === 'drop') return { ...s, drops: s.drops + 1 };
  const ok = d.wait === 'land' || (d.wait === 'perfect' && e.kind === 'perfect') || (d.wait === 'combo' && e.kind === 'perfect' && e.combo >= TUTORIAL.comboNeeded);
  return ok ? jump(s) : s;
}

// ---- stored state ----
export interface TutStored { v: 1; done: boolean }
export const TUTORIAL_KEY = 'skyline_tutorial_v1';
/** Whatever was read from storage, made safe: anything that is not `{v:1, done:true}` means the tutorial has not been seen. */
export function sanitize(raw: unknown): TutStored {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return { v: 1, done: o.v === 1 && o.done === true };
}
/** The stored flag after a state: finished and skipped both count as seen, a tutorial left half way does not. */
export const stored = (s: TutState): TutStored => ({ v: 1, done: s.phase !== 'active' });
/** Replay (settings): the tutorial has not been seen again. */
export const replayed = (): TutStored => ({ v: 1, done: false });
/** The tutorial runs on a Terasa plot run when it has not been seen. */
export const shouldRun = (st: TutStored, ctx: { mode: string; cityId: string | null; plotId: string | null }): boolean =>
  !st.done && ctx.mode === 'plot' && ctx.cityId === TUTORIAL.cityId && ctx.plotId === TUTORIAL.plotId;
