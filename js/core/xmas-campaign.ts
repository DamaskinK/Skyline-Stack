// The Christmas Kosice campaign (S0012 01) as pure rules: the five plots of Kosice again, higher and with stricter stars, its own progress and story keys,
// and the unlock after the story's epilogue. No DOM, no storage access: js/campaign.ts reads and writes the page's state, js/levels.ts applies `xmasDistrict`.
import type { District, Plot, StarRules } from '../types.js';
import type { StoryStored } from './story.js';
import { EPILOGUE_KEY } from './story.js';

export type CampaignId = 'normal' | 'xmas';
export const CAMPAIGN_KEY = 'skyline_campaign';              // sessionStorage: 'xmas' while the page runs the Christmas campaign (a reload keeps it, a new tab does not)
export const CAMPAIGN_GO_KEY = 'skyline_campaign_go';        // sessionStorage: one-shot, the page opens the plot map after the reload that switched the campaign
export const UNLOCK_KEY = 'skyline_xmas_unlock_v1';          // localStorage: the campaign was unlocked once (it stays open after a story replay)
export const XMAS_DISTRICT_KEY = 'skyline_district_xmas_v1'; // own progress of the campaign
export const XMAS_STORY_KEY = 'skyline_story_xmas_v1';       // own story lines of the campaign

/** Floors to build per plot, in the plot order: each higher than the normal campaign's 12 / 14 / 16 / 20 / 22. */
export const XMAS_TARGETS: Record<string, number> = { terasa: 18, 'hlavna-south': 20, kulturpark: 24, juzna: 28, cathedral: 32 };
/** Stricter stars: the 2nd star needs a flawless run (no life lost, normally one), the 3rd needs 60 % perfect landings (normally 50 %). */
export const XMAS_STARS: StarRules = { twoMaxLivesLost: 0, threeMinPerfect: 0.6 };
/** The residents goal of the campaign's district (the normal one is 740, for floors of 12..22). */
export const XMAS_GOAL = 1300;

export const campaignOf = (raw: string | null | undefined): CampaignId => (raw === 'xmas' ? 'xmas' : 'normal');

/** The district of the Christmas campaign: the plots of `base` with the Christmas targets and star rules (a plot without a Christmas target keeps its own). */
export function xmasDistrict(base: District): District {
  return {
    ...base, goal: XMAS_GOAL,
    plots: base.plots.map((p): Plot => ({ ...p, target: XMAS_TARGETS[p.id] ?? p.target, stars: XMAS_STARS })),
  };
}

/** Is the campaign open: the epilogue of the story has been seen (in the normal campaign's story), or it was unlocked before. */
export const xmasUnlocked = (normalStory: StoryStored, flag: boolean): boolean => flag || normalStory.seen.includes(EPILOGUE_KEY);
