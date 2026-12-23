# S0034 02: Documentation after S0035, S0036 and S0037

**Type:** docs
**Status:** done

Step 1, the texts:

- [x] User manual: language row and how to switch, a table of the weather kinds (seen, heard), limitations, fonts, stored settings, default player name
- [x] System manual: weather picture, lightning, weather sound with formulas and measured loudness (3.1.9, 3.1.10), languages and how to add one (3.1.11), module tables, credits, what is not verified
- [x] Source texts: listings refreshed, new listing 7.4 (loudness of the weather sound layers); diagrams drawn again and looked at
- [x] `tests/browser/s18-doc-shots.mjs`: scene `languages`, new weather set (`node --check` only, not run)

Step 2, after the last merge:

- [x] Run the shots; new files: `u06b-lang-sk`, `u06c-lang-ru`, `u22-weather-partly`, `u22-weather-overcast`, `u22-weather-drizzle`, `u22b-weather-rain-night`, `u23b-over-ask`
- [x] Run `tests/browser/s36-sound.mjs` again and compare with table 3 of the system manual (it was table 2)
- [x] Counts of files, lines, tests and pages; `npm run docs:pdf`, every page looked at

## Comments

- The loudness in table 2 of the system manual is the measurement in the S0036 ticket. Checked here only against the levels computed from `SOUND` in `js/config.ts` (within 1.7 dB; the blizzard's howl is not in that table), not measured again.
- Formulas of the system manual: 17 (thunder delay) and 23 to 25 (sound) are new; the haze is now 18 to 20, the blizzard 21 and 22, the score 26. Tables: system manual 2 and user manual 3 are new, later ones moved by one.
- The loop diagram had an edge and a label hidden behind a box; moved.
- HTML is well formed, every figure reference has its figure, no formula or table is wider than the page column. `npm test`: 92 files, 1063 tests pass.
- Step 2 was done in ticket 04.
