# 01: Christmas Kosice campaign

**What to build:** After the story's epilogue a new menu entry "Christmas Kosice" opens (before that it shows locked with a hint). It plays the
five plots in the plot order with the Christmas theme forced on, higher floor targets than the normal campaign and stricter stars, with its
own saved progress. The normal campaign and the Christmas setting behave as before.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** done

- [x] Targets and star rules of the Christmas plots are in one place in the level data, each higher than the same plot's normal target (proposal in the comments, e.g. 18/20/24/28/32)
- [x] Unlocks when the epilogue has been seen; old saves that already saw it are unlocked; nothing in the normal campaign locks or resets
- [x] The theme is on in this campaign whatever the setting; leaving it restores the setting's theme (by the same reload path as the setting)
- [x] Unit tests for unlock, progress and targets; browser check: unlock, play the first plot, back to the menu
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

Built: the campaign is a page-wide mode like the Christmas theme (`js/campaign.ts`): a card on the district list switches it (sessionStorage + reload) and the page opens on the plot map; a second card leads back (reload). In the campaign `levels.ts` swaps the Kosice district for `xmasDistrict` (`js/core/xmas-campaign.ts`): targets 18/20/24/28/32 (normal 12/14/16/20/22), stars stricter via the new optional `Plot.stars` (2nd star: no life lost, 3rd: 60 % perfect; normal 1 life, 50 %), goal 1300 residents. Own progress `skyline_district_xmas_v1` and own story keys `skyline_story_xmas_v1`; the normal keys are never read or written in the campaign (the old tb3d migration only fills the normal key).
Unlock: epilogue key in the normal story, or the stored flag `skyline_xmas_unlock_v1` (written the first time it is seen true, so a story replay does not lock it again). Old saves that saw the epilogue open at once.
Theme: `xmasWouldBe` is true in the campaign, whatever the setting; leaving reloads and the setting decides again.
Checks: `npx vitest run` 767 passed (10 new in tests/core/xmas-campaign.test.ts); `node tests/browser/s12-01-campaign.mjs` ALL PASS (locked/open card, enter, theme on with setting Off, targets, Terasa run at target 18, back, leave, normal progress byte-identical); `check.mjs all` PASS High (1068 draw calls) and Low (257).
Open: the campaign story lines are still the normal/festive ones until ticket 02; plot 2-5 of the campaign are locked until the earlier one counts (like the normal campaign).
