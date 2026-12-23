// The storage keys of the plot stills (js/plot-stills.ts), pure (S0027): one set per season, so a loading screen never shows the other mode's picture.
import { WINTER_TREES } from '../config.js';

const PREFIX = 'skyline_still_', NOW = `${PREFIX}v2_`;
export const stillKey = (plotId: string, xmas: boolean): string => `${NOW}${xmas ? 'xmas' : 'normal'}_${plotId}`;
/** The picture shipped with the game, for a plot the player has not seen in that season yet (S0042). */
export const shippedStill = (plotId: string, xmas: boolean): string => `assets/ui/stills/${xmas ? 'xmas' : 'normal'}-${plotId}.jpg`;
/** Keys of earlier builds: the season they were taken in is unknown, so they are removed. */
export const staleStillKeys = (keys: readonly string[]): string[] => keys.filter((k) => k.startsWith(PREFIX) && !k.startsWith(NOW));
/** Outside Christmas a frame under a snow cover (a snow weather, or one still melting) is not kept: the loader would look like winter. */
export const stillAllowed = (xmas: boolean, snow: number): boolean => xmas || snow <= WINTER_TREES.on;
