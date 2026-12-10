// Kids on the basketball court of Kulturpark (S0006 44): a fixed script, a pure function of the time, so the same clock always shows the same game (a look only: nothing in the
// simulation reads it). Frame of the court: x across (the court is 15.6 m wide), z along it (23 m), origin = the middle of the court; the rims hang at z = +-9.97, 3.05 m up (scripts/blender/kulturpark.py).
// Two games: at the +z hoop four kids (A dribbles, passes to B, B dribbles and shoots, A fetches the rebound; C and D defend), at the -z hoop two kids (E shoots from under the hoop, F rebounds and passes back).

export const RIM = { x: 0, y: 3.05, z: 9.97 };
export const CYCLE = 14;                         // seconds; game 2 repeats every 7 s
export interface Kid { x: number; z: number; y: number; heading: number; run: number; arms: 'swing' | 'dribble' | 'up' | 'rest'; dribble: number }
export interface Ball { x: number; y: number; z: number }
type Way = [number, number, number];            // time, x, z
const BALL_R = 0.12, FLOOR = 0.03;

function path(w: Way[], t: number): { x: number; z: number; vx: number; vz: number } {
  for (let i = 0; i + 1 < w.length; i++) {
    const a = w[i], b = w[i + 1];
    if (t <= b[0] || i + 2 === w.length) { const d = b[0] - a[0] || 1, u = Math.max(0, Math.min(1, (t - a[0]) / d)); return { x: a[1] + (b[1] - a[1]) * u, z: a[2] + (b[2] - a[2]) * u, vx: (b[1] - a[1]) / d, vz: (b[2] - a[2]) / d }; }
  }
  return { x: w[0][1], z: w[0][2], vx: 0, vz: 0 };
}
const lerp = (a: number, b: number, u: number): number => a + (b - a) * Math.max(0, Math.min(1, u));
const bounce = (t: number, hz: number, top: number): number => BALL_R + FLOOR + Math.abs(Math.sin(Math.PI * t * hz)) * top;

// ── game 1: four kids at the +z hoop ──
const A: Way[] = [[0, -3, -2], [4, 1.6, 5], [5, 1.6, 5], [10.6, 0.6, 8.6], [12, -3.2, 4.6], [13.2, -5.2, -0.5], [14, -3, -2]];
const B: Way[] = [[0, -6, 1], [2, -4.5, 4.5], [4.7, -4, 6.2], [8, -1.2, 8], [9.5, -1.2, 8], [14, -6, 1]];
const C: Way[] = [[0, -4, 0], [4, -2.5, 4], [6, -2, 6.5], [8, -0.2, 7], [9.5, 0.5, 7.6], [14, -4, 0]];
const D: Way[] = [[0, -1, -1], [4, 0.2, 4.2], [5, 0.4, 4.3], [10, 1.5, 8], [14, -1, -1]];
// ── game 2: two kids at the -z hoop (7 s period) ──
const E: Way[] = [[0, 0, -5.6], [2.6, -0.4, -5.4], [7, 0, -5.6]];
const F: Way[] = [[0, 2.8, -7.2], [4.0, 2.8, -7.2], [4.9, 1.2, -8.6], [5.5, 2.8, -7.2], [7, 2.8, -7.2]];

/** Who handles the ball and what the arms do at time t (seconds, any value). */
function state(w: Way[], t: number, focus: (x: number, z: number) => number, o: { arms: Kid['arms']; y?: number; dribble?: number }): Kid {
  const per = w[w.length - 1][0], at = (tt: number) => path(w, ((tt % per) + per) % per), p = at(t), sp = Math.hypot(p.vx, p.vz);
  const a = at(t - 0.3), b = at(t + 0.3), dx = b.x - a.x, dz = b.z - a.z;         // the kid faces where it is going, smoothed over 0.6 s so a turn is never a jump
  return { x: p.x, z: p.z, y: FLOOR + (o.y ?? 0), heading: Math.hypot(dx, dz) > 0.25 ? Math.atan2(dx, dz) : focus(p.x, p.z), run: Math.min(1, sp / 3.2), arms: o.arms, dribble: o.dribble ?? 0 };
}
const toward = (tx: number, tz: number) => (x: number, z: number): number => Math.atan2(tx - x, tz - z);
const hop = (t: number, t0: number): number => (t >= t0 && t < t0 + 0.5 ? 0.38 * Math.sin(Math.PI * (t - t0) / 0.5) : 0);

export function kidsAt(time: number): Kid[] {
  const t = ((time % CYCLE) + CYCLE) % CYCLE, t2 = t % 7, hoop1 = toward(RIM.x, RIM.z), hoop2 = toward(RIM.x, -RIM.z);
  const aBall = t < 4 || t >= 10.6, bBall = t >= 4.7 && t < 8;
  const aArms: Kid['arms'] = aBall ? 'dribble' : t >= 4 && t < 4.7 ? 'up' : 'swing';
  const shoot1 = t >= 7.8 && t < 8.8;
  const eShoot = t2 >= 2.4 && t2 < 3.4, eBall = t2 < 2.6 || t2 >= 6.1, fPass = t2 >= 5.3 && t2 < 5.7;
  return [
    state(A, t, toward(0, 6), { arms: aArms, dribble: aBall ? 1 : 0 }),
    state(B, t, hoop1, { arms: shoot1 ? 'up' : bBall ? 'dribble' : t >= 4 && t < 4.7 ? 'up' : 'swing', dribble: bBall ? 1 : 0, y: hop(t, 8) }),
    state(C, t, hoop1, { arms: 'swing' }),
    state(D, t, (x, z) => Math.atan2(B[0][1] - x, 1 - z), { arms: 'swing' }),
    state(E, t2, hoop2, { arms: eShoot ? 'up' : eBall ? 'dribble' : 'swing', dribble: eBall && !eShoot ? 1 : 0, y: hop(t2, 2.6) }),
    state(F, t2, (x, z) => Math.atan2(-x, -5.6 - z), { arms: fPass ? 'up' : 'swing' }),
  ];
}

const mix = (a: Ball, b: Ball, u: number): Ball => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) });
const held = (k: Kid, rise = 0): Ball => ({ x: k.x + Math.sin(k.heading) * 0.2, y: k.y + 1.1 + rise, z: k.z + Math.cos(k.heading) * 0.2 });
const chest = (k: Kid): Ball => ({ x: k.x + Math.sin(k.heading) * 0.25, y: k.y + 1.05, z: k.z + Math.cos(k.heading) * 0.25 });
/** A dribbled ball at `tt` seconds into the dribble (it starts on the floor): beside the kid's right hand. */
const hand = (k: Kid, tt: number): Ball => ({ x: k.x + Math.sin(k.heading) * 0.45 + Math.cos(k.heading) * 0.2, y: bounce(tt, 2.4, 0.62), z: k.z + Math.cos(k.heading) * 0.45 - Math.sin(k.heading) * 0.2 });
/** The ball flies from a to b in `dur` seconds with an arc of `arc` metres. */
const fly = (a: Ball, b: Ball, u: number, arc: number): Ball => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) + arc * Math.sin(Math.PI * Math.max(0, Math.min(1, u))), z: lerp(a.z, b.z, u) });
const FALL = 10.4;                                                                   // m/s2 for the ball dropping from the rim: 0.75 s to the floor
const drop = (d: number, z: number, dir: number): Ball => ({ x: RIM.x, y: Math.max(FLOOR + BALL_R, RIM.y - 0.5 * FALL * d * d), z: z + dir * d * 0.15 });

/** Ball 1 (game 1) and ball 2 (game 2) at time t. */
export function ballsAt(time: number): Ball[] {
  const t = ((time % CYCLE) + CYCLE) % CYCLE, t2 = t % 7, kids = kidsAt(t), ks = (tt: number): Kid[] => kidsAt(tt);
  const b1 = ((): Ball => {
    const A0 = kids[0], B0 = kids[1];
    if (t < 4 || t >= 10.6) {                                                         // A dribbles up the court, and back after the rebound
      const base = hand(A0, t >= 10.6 ? t - 10.6 : t + 3.4);
      return t > 3.75 && t < 4 ? mix(base, chest(ks(4)[0]), (t - 3.75) / 0.25) : base;
    }
    if (t < 4.7) return fly(chest(ks(4)[0]), chest(ks(4.7)[1]), (t - 4) / 0.7, 0.35);        // the pass
    if (t < 8) { const base = hand(B0, t - 4.7); return t < 4.95 ? mix(chest(ks(4.7)[1]), base, (t - 4.7) / 0.25) : t > 7.75 ? mix(base, held(ks(8)[1]), (t - 7.75) / 0.25) : base; }
    if (t < 8.45) return held(B0, (t - 8) / 0.45 * 1.3);                              // B rises for the shot
    if (t < 9.35) { const k = ks(8.45)[1]; return fly(held(k, 1.3), { x: RIM.x, y: RIM.y, z: RIM.z }, (t - 8.45) / 0.9, 1.25); }
    if (t < 10.1) return drop(t - 9.35, RIM.z - 0.1, -1);
    const u = (t - 10.1) / 0.5, h = hand(ks(10.6)[0], 0), d = drop(0.75, RIM.z - 0.1, -1);       // rolls and hops to the kid that fetches it
    return { x: lerp(d.x, h.x, u), y: d.y + 0.28 * Math.abs(Math.sin(Math.PI * u * 2)) * (1 - u), z: lerp(d.z, h.z, u) };
  })();
  const b2 = ((): Ball => {
    const E0 = kids[4], F0 = kids[5];
    if (t2 < 2.6 || t2 >= 6.1) {                                                      // E dribbles on the spot
      const base = hand(E0, t2 >= 6.1 ? t2 - 6.1 : t2 + 0.9);
      return t2 > 2.35 && t2 < 2.6 ? mix(base, held(ks(2.6)[4]), (t2 - 2.35) / 0.25) : t2 >= 6.1 && t2 < 6.35 ? mix(chest(ks(6.1)[4]), base, (t2 - 6.1) / 0.25) : base;
    }
    if (t2 < 3.1) return held(E0, (t2 - 2.6) / 0.5 * 1.3);
    if (t2 < 3.95) { const k = ks(3.1)[4]; return fly(held(k, 1.3), { x: RIM.x, y: RIM.y, z: -RIM.z }, (t2 - 3.1) / 0.85, 1.1); }
    if (t2 < 4.7) return drop(t2 - 3.95, -RIM.z + 0.1, 1);
    const f5 = ks(5.5)[5], pass = { x: f5.x, y: 1.1, z: f5.z + 0.3 };
    if (t2 < 5.5) { const u = (t2 - 4.7) / 0.8, d = drop(0.75, -RIM.z + 0.1, 1); return { x: lerp(d.x, pass.x, u), y: lerp(d.y, pass.y, u) + 0.25 * Math.abs(Math.sin(Math.PI * u * 2)) * (1 - u), z: lerp(d.z, pass.z, u) }; }
    return fly(pass, chest(ks(6.1)[4]), (t2 - 5.5) / 0.6, 0.25);                       // the pass back
  })();
  return [b1, b2];
}
