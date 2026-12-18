# 01: Christmas Kosice campaign

**What to build:** After the story's epilogue a new menu entry "Christmas Kosice" opens (before that it shows locked with a hint). It plays the
five plots in the plot order with the Christmas theme forced on, higher floor targets than the normal campaign and stricter stars, with its
own saved progress. The normal campaign and the Christmas setting behave as before.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** ready-for-agent

- [ ] Targets and star rules of the Christmas plots are in one place in the level data, each higher than the same plot's normal target (proposal in the comments, e.g. 18/20/24/28/32)
- [ ] Unlocks when the epilogue has been seen; old saves that already saw it are unlocked; nothing in the normal campaign locks or resets
- [ ] The theme is on in this campaign whatever the setting; leaving it restores the setting's theme (by the same reload path as the setting)
- [ ] Unit tests for unlock, progress and targets; browser check: unlock, play the first plot, back to the menu
- [ ] `npm test` green, `check.mjs all` PASS High and Low
