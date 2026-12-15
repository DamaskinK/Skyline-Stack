# 05: Phone HUD: requirement lines clear of the floor counter

**What to build:** On phone widths (max 680 px) the target and requirement lines sit right-aligned under the hearts, short (`Lost 0/2`, `Perfect 0/20 %`), one rule per line, so they no longer overlap the Floor counter after the longer star rules of ticket 01. Desktop text unchanged.

**Blocked by:** 01

**Type:** fix
**Status:** done

- [x] Phone 375x812 and 390x844: shots of all five plots, no overlap with the floor counter
- [x] Desktop unchanged (same text, same place)
- [x] `npm test` green, `check.mjs all` PASS on Low

## Comments
Not done: the story box covering the Slow-mo button on phones (not cheap: the box grows upward with long lines; left as is).
