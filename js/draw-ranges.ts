// S0040: the draw distances of js/core/draw-range.ts at work: the levels of the models, the things that go at a range and the uniforms of the shaders that fade by distance all follow the
// graphics settings while the scene stands (a preset or the "Draw distance" row of Custom), nothing is built again.
import * as THREE from 'three';
import { GROWTH_STRETCH, LOD_STRETCH, rangeLevel, rangeOf } from './core/draw-range.js';
import type { RangeKind, RangeLevel } from './core/draw-range.js';
import { gfx, onSettings, settings } from './settings.js';

export const drawLevel = (): RangeLevel => rangeLevel(settings.quality, settings.custom, gfx().draw);
export const drawRange = (kind: RangeKind): number => rangeOf(kind, drawLevel());
const live = new Set<WeakRef<{ apply(l: RangeLevel): void }>>(), owner = new WeakMap<object, { apply(l: RangeLevel): void }>();
function follow(host: object, apply: (l: RangeLevel) => void): void { const f = { apply }; owner.set(host, f); live.add(new WeakRef(f)); apply(drawLevel()); }
/** The levels of a model change at the distances they were added with, times the stretch in force. */
export function stretchLevels(lod: THREE.LOD): THREE.LOD { const dist = lod.levels.map((v) => v.distance); follow(lod, (l) => lod.levels.forEach((v, i) => { v.distance = dist[i] * (finale ? 1 : LOD_STRETCH[l]); })); return lod; }
let finale = false;
/** The finale shows the whole district at once with shadows to the horizon, and the first two levels of a model cast them (js/landmarks/kosice.ts): there the levels keep their own distances. */
export function setFinaleRanges(on: boolean): void { if (on !== finale) { finale = on; applyAll(); } }
/** A thing that is drawn up to a range and not beyond it. */
export function goesAt(mesh: THREE.Object3D, kind: RangeKind): THREE.LOD {
  const lod = new THREE.LOD(); lod.addLevel(mesh, 0); lod.addLevel(new THREE.Object3D(), 1e4);
  follow(lod, (l) => { lod.levels[1].distance = rangeOf(kind, l); }); return lod;
}
/** A uniform that holds a range, or `base` metres times the stretch of the lawns' growth. */
export function rangeUniform(kind: RangeKind | number): { value: number } { const u = { value: 0 }; follow(u, (l) => { u.value = typeof kind === 'number' ? kind * GROWTH_STRETCH[l] : rangeOf(kind, l); }); return u; }
function applyAll(): void { for (const r of live) { const f = r.deref(); if (f) f.apply(drawLevel()); else live.delete(r); } }
onSettings((k) => { if (k === 'quality' || k === 'custom' || k === 'gfx') applyAll(); });
