# 01: Course documentation up to date with the game

**Type:** docs
**Status:** claimed (text, diagrams, listings and layout done; screenshot retake still open)

- [x] User manual: wrong passages corrected, chapter 4.2.3 about leaving a run, four actions without a question in 4.2.5
- [x] System manual: 3.1.9 with haze and snow formulas, modules, constants, counts and limitations
- [x] Source texts: listings refreshed, new chapter 7 (haze, blizzard step)
- [x] Diagrams: module graph and dialog tree
- [x] Layout: contents of every document on one page, no nearly empty page from a spill
- [x] Picture of the pause question (`u20b-pause-ask.jpg`)
- [ ] Full screenshot retake, in a separate pass at the very end

## Comments

Pages before / after: user manual 34 / 35, system manual 29 / 30, source texts 30 / 31.
The placeholder `[doplniť meno vyučujúceho]` is kept.

Besides the pause question, only `u22-weather-snow.jpg` is new, because the text now describes the blizzard.

To retake with `node tests/browser/s18-doc-shots.mjs <scene>`, one scene at a time:

| Scene | Pictures |
|---|---|
| menus | u01, u02, u03, u04, u06, u07, u08, u09, u26 |
| xmas | u05, u05b, u05c, u05d |
| story | u10, u11, u12, u13, u13b, u14 |
| play | u15, u16, u17, u18, u18b, u19, u20, u20b, u21b, u27 |
| result | u21 |
| weather | u22 (rain, snow, storm, fog) |
| custom | u23 |
| finale | u24, u24b, u25 |
| quality | s-quality-low, s-quality-high |
| errors | u28 |

Then `npm run docs:pdf`, and look through the pages again.

Found in the game, not changed:

- The plot loader says "Goal: 12 residents", but 12 is the target number of floors (`plotLoadGoal` in `js/strings.ts`).
- The message "Some files did not load" can be replaced by the next rotating tip before it has been read (`js/ui.ts`).
