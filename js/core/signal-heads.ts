// The signal heads of a plot (S0006 35): which lamp of which head shows what, decided from the same signals the vehicles and walkers obey
// (lightState / walkOpen of js/core/signals.ts), so a head can never disagree with the traffic. js/street-detail.ts only draws what is planned here.
//   car   a head on the pole at the stop line, facing the approaching traffic: red, amber, green
//   mast  a second head on an arm reaching over the lane from the same pole (High and Medium): same three lamps
//   ped   a pedestrian signal at one end of a zebra: red (stand) and green (walk), the phase of the arm whose zebra it is
//   tram  a tram priority signal beside the track: white bar across (stop) or along (go)
import { lightState } from './street-detail.js';
import type { Light, LightArm } from './street-detail.js';
import { walkFlash, walkGreen } from './signals.js';

export type HeadKind = 'car' | 'mast' | 'ped' | 'tram';
/** x, y, z: the middle of the housing; rot: the way the front looks (about Y: (sin rot, cos rot)); px, pz: the pole it hangs on; light, arm: indices into the plot's lights and the light's arms. */
export interface Head { kind: HeadKind; light: number; arm: number; x: number; y: number; z: number; rot: number; px: number; pz: number }
export const HEAD_Y: Record<HeadKind, number> = { car: 3.3, mast: 5.0, ped: 2.3, tram: 2.5 };
export const LAMPS: Record<HeadKind, number> = { car: 3, mast: 3, ped: 2, tram: 2 };

export function planHeads(lights: Light[], opt: { mast: boolean } = { mast: true }): Head[] {
  const out: Head[] = [];
  lights.forEach((l, li) => l.arms.forEach((a, ai) => {
    if (a.tram) { if (a.post) out.push({ kind: 'tram', light: li, arm: ai, x: a.post.x, y: HEAD_Y.tram, z: a.post.z, rot: a.rot, px: a.post.x, pz: a.post.z }); return; }
    if (!a.bare) {
      out.push({ kind: 'car', light: li, arm: ai, x: a.x, y: HEAD_Y.car, z: a.z, rot: a.rot, px: a.x, pz: a.z });
      if (opt.mast && a.mx !== undefined) out.push({ kind: 'mast', light: li, arm: ai, x: a.x + a.tz * a.mx, y: HEAD_Y.mast, z: a.z - a.tx * a.mx, rot: a.rot, px: a.x, pz: a.z });
    }
    for (const p of a.peds ?? []) out.push({ kind: 'ped', light: li, arm: ai, x: p.x, y: HEAD_Y.ped, z: p.z, rot: p.rot, px: p.x, pz: p.z });
  }));
  return out;
}

/** A green turn arrow of the traffic (RoadTraffic.arrows): the light and arm it belongs to, lit for `len` s from `at` s into the cycle. */
export interface ArrowSignal { light: Light; arm: number; at: number; len: number }
/** The heads that carry an arrow lamp: every car and mast head of the arm (S0007 08). */
export const arrowHeads = (lights: Light[], heads: Head[], arrows: ArrowSignal[]): { head: Head; arrow: ArrowSignal }[] =>
  arrows.flatMap((arrow) => heads.filter((h) => (h.kind === 'car' || h.kind === 'mast') && lights[h.light] === arrow.light && h.arm === arrow.arm).map((head) => ({ head, arrow })));

/** The lit lamp of a head at time t. car and mast: 0 red, 1 amber, 2 green; ped: 0 stand (red), 1 walk (green), -1 none (the dark beat of the flashing green); tram: 0 stop (bar across), 1 go (bar along). */
export function litLamp(kind: HeadKind, l: Light, a: LightArm, t: number): number {
  if (kind === 'ped') return walkGreen(l, a, t) ? 1 : walkFlash(l, a, t) ? (Math.floor(t * 2) % 2 === 0 ? 1 : -1) : 0;       // (S0013 07: the green blinks after the walk green, the red stays dark: -1 lights no lamp)
  const st = lightState(l, a.group, t);       // 0 green, 1 amber, 2 red
  if (kind === 'tram') return st === 0 ? 1 : 0;
  return st === 2 ? 0 : st === 1 ? 1 : 2;
}
