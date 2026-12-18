# 04: Prague and Tokyo out, author in the credits

**What to build:** Prague and Tokyo leave the level data, the menu and any leftover text (ADR 0005). The credits name the author,
Kostiantyn Damaskin, at the top.

**Blocked by:** None (can start immediately)

**Type:** chore
**Status:** done

- [x] No Prague or Tokyo anywhere in the game UI; saved data that mentions them still loads
- [x] Credits show "Kostiantyn Damaskin" as author (shot)
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments
- Prague and Tokyo left `js/levels.ts` in the commit of ticket 01 (same file). Here: the dead per-city tables went too (`prague` and `tokyo` in `js/core/music-tracks.ts`, `js/people/styles.ts` outfits and skin), the Tokyo mention in a comment of `js/building-types.ts`,
  and the city names in two `CREDITS.md` rows (the two reserved music files are still credited, the end credits still name them as before). The world map and menu had no Prague or Tokyo cards left (only Kosice and Newtown).
  A grep over `index.html`, `css/` and `js/` finds neither name outside ADR-style comments.
- Old saves: a test pins that a district save and an old level save with `prague` or `tokyo` entries still load (kept as plain data, nothing reads it).
- Credits: a first section "Author: Kostiantyn Damaskin" at the top of the scrolling credits (`js/strings.ts`, `S.story.credits`). Shot: `work/tasks/S0009-plots-camera-story/shots/04/credits-top.png`
  (made with `node tests/browser/s9-04-credits.mjs`, which starts the finale on the cathedral; the menu panel behind it comes from that script's shortcut, not from the game).
- `npm test` 55 files, 731 tests green; `check.mjs all` High PASS; Low only the known `flicker shadow ground` (0.23 %).
