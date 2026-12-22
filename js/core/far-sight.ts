// S0028 03: how much farther the flights between plots and the finale draw than play does (plain numbers).
export const FAR_SIGHT = {
  haze: 1.4,      // the haze of a flight and of the finale lies this many times farther out
  ramp: 3,        // s at the start and at the end of a flight over which the far sight comes in and goes, so nothing switches while the camera stands as in play
} as const;

/** 0 (as in play) .. 1 (full far sight) at `t` seconds of a flight that lasts `dur`. */
export function farEase(t: number, dur: number): number {
  const k = Math.min(1, Math.max(0, Math.min(t, dur - t) / FAR_SIGHT.ramp));
  return k * k * (3 - 2 * k);
}
/** A distance of play pushed out towards the flight's by `k`. */
export const farReach = (play: number, flight: number, k: number): number => play + (flight - play) * k;
