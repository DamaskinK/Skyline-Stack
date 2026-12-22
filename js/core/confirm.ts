/*
 * File:    js/core/confirm.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-22
 * Purpose: When an action would lose something of the player, so the menus ask first.
 */
// The rules behind the questions of S0024 and S0032. Pure data, no DOM.
import { PRESETS, type Gfx } from './gfx.js';

/** A run that is being played and has a floor: restarting, quitting or closing the tab would lose it. */
export const runAtStake = (state: string, landings: number | undefined): boolean => state === 'play' && !!landings;

/** A result with a high-score form (Endless) whose score was not saved yet. */
export const scoreAtStake = (endless: boolean, saved: boolean, score: number): boolean => endless && !saved && score > 0;

/** Custom graphics values that a preset would overwrite for good (values equal to a preset come back with its button). */
export const customAtStake = (custom: boolean, gfx: Gfx): boolean =>
  custom && !Object.values(PRESETS).some((p) => (Object.keys(p) as (keyof Gfx)[]).every((k) => p[k] === gfx[k]));
