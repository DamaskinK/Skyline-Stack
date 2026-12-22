/*
 * File:    js/lang/plural.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-22
 * Purpose: Which form of a noun follows a whole number in Slovak and in Russian.
 */
// Slovak: 1 poschodie, 2-4 poschodia, everything else (0, 5, 11, 21, 22 ...) poschodí.
export const skForm = (n: number, one: string, few: string, many: string): string => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
// Russian goes by the last digits: 1, 21, 101 этаж; 2-4, 22-24 этажа; 0, 5-20, 25-30, 111 этажей (11-14 always take the last form).
export function ruForm(n: number, one: string, few: string, many: string): string {
  const d = Math.abs(n) % 10, h = Math.abs(n) % 100;
  if (h >= 11 && h <= 14) return many;
  return d === 1 ? one : d >= 2 && d <= 4 ? few : many;
}
/** A decimal number with the comma both languages use. */
export const comma = (v: number, digits = 1): string => v.toFixed(digits).replace('.', ',');
/** A whole number in groups of three: 12 500 (a no-break space, both languages). */
export const group = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
/** The sentence with a capital first letter. */
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
