/*
 * File:    js/strings.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-22
 * Purpose: The texts of the chosen language, and the switch between the languages.
 */
// Every text the player reads is in js/lang/, one file per language with the same shape (js/lang/en.ts gives it). `UI` and `S` are live bindings: they always hold the
// texts of the chosen language, so read them where they are shown and do not keep a copy. Compare and store ids, never a text.
// Static texts in index.html carry data-t="key" (inner HTML) or data-t-aria="key" (aria-label); applyStrings() fills them.
// Voice: short, plain, sentence case; buttons say what they do.
import { en, type Texts } from './lang/en.js';
import { sk } from './lang/sk.js';
import { ru } from './lang/ru.js';
import type { LangId } from './types.js';

// The texts by exact key, and by any string (an id from the game's data; a missing one is undefined and the caller has a fallback).
type Open<T> = T extends (...a: never[]) => unknown ? T : T extends string ? string : T extends readonly unknown[] ? T
  : { [K in keyof T]: Open<T[K]> } & (T[keyof T] extends string ? Record<string, string> : T[keyof T] extends string[] ? Record<string, string[]> : unknown);

export const LANGS: Record<LangId, Texts> = { en, sk, ru };
export const isLang = (v: unknown): v is LangId => typeof v === 'string' && Object.hasOwn(LANGS, v);

export let UI: Record<string, string> = en.UI;
export let S: Open<Texts['S']> = en.S;
let current: LangId = 'en';
export const language = (): LangId => current;

const listeners: (() => void)[] = [];
/** `fn` runs after every switch of the language: a module that wrote a text on the page once writes it again. */
export function onLanguage(fn: () => void): void { listeners.push(fn); }
export function useLanguage(id: LangId): void {
  current = id; UI = LANGS[id].UI; S = LANGS[id].S;
  if (typeof document !== 'undefined') document.documentElement.lang = id;
  for (const fn of listeners) fn();
}
/** The default player name in any language: a stored one shows in the language of now. */
export const isDefaultName = (name: string): boolean => Object.values(LANGS).some((l) => l.S.defaultName === name);

/** The invented shop and cafe names of the old town (S0006 45), by kind (the kinds of js/core/shopfronts.ts). No real brand, no real shop. Each kind has at least three names; the
 *  sign of a shop front takes `names[sign % names.length]`. `label` is the short word on the hanging blade signs. */
export const SHOP_NAMES: Record<string, { label: string; names: string[] }> = {
  cafe: { label: 'Cafe', names: ['Cafe Linden', 'The Copper Kettle', 'Blue Cup Cafe', 'Little Bean', 'Maple & Moon'] },
  restaurant: { label: 'Bistro', names: ['Bistro Mill Street', 'The Salt Cellar', 'Three Pears Kitchen'] },
  bakery: { label: 'Bakery', names: ['Golden Crust Bakery', 'Oak Oven Bread', 'Sugar & Rye'] },
  gelato: { label: 'Gelato', names: ['Gelato Meadow', 'Cold Spoon', 'Lemon Cart Ice Cream'] },
  books: { label: 'Books', names: ['Paper Lantern Books', 'The Quiet Shelf', 'Ink & Page'] },
  flowers: { label: 'Flowers', names: ['Poppy Lane Flowers', 'Green Thumb Florist', 'Petal House'] },
  boutique: { label: 'Fashion', names: ['Atelier Heron', 'Thread & Thimble', 'Velvet Door'] },
  gifts: { label: 'Gifts', names: ['The Gift Garden', 'Little Treasures', 'Wren & Willow'] },
  jeweller: { label: 'Jewels', names: ['Amber Hour Jewellers', 'Silver Moth', 'Clockwork Rings'] },
  pharmacy: { label: 'Pharmacy', names: ['Pharmacy at the Linden', 'Old Town Pharmacy', 'Fennel Pharmacy'] },
  wine: { label: 'Wine', names: ['Three Grapes Wine Bar', 'The Cork & Barrel', 'Vine Cellar'] },
};

/** Fills every [data-t] (inner HTML) and [data-t-aria] (aria-label) element of the page. */
export function applyStrings(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) { const v = UI[el.dataset.t as string]; if (v != null) el.innerHTML = v; }
  for (const el of root.querySelectorAll<HTMLElement>('[data-t-aria]')) { const v = UI[el.dataset.tAria as string]; if (v != null) el.setAttribute('aria-label', v); }
}
