# 01: The game in English, Slovak and Russian

**Type:** ui
**Status:** done
**Source:** S0037: the developer asked for two new languages, Slovak and Russian, in the settings and in the whole game.

## What to build
- [x] First row of Settings: English / Slovenčina / Русский, saved with the other settings, default English (not guessed from the browser). It works at once on every screen, without a reload and without losing a run, also from the pause. `<html lang>` follows it.
- [x] Every text the player reads in the three languages, one file per language with the shape of the English one, so a missing key is a type error. Lettering on models of the city, credits' names, titles, licences and addresses stay.
- [x] No text is compared or stored: ids only; old saves stay readable.
- [x] Plural forms of Slovak (1, 2-4, rest) and Russian (last digits, 11-14 apart).
- [x] Fonts with all the letters, free, in `CREDITS.md` and in the credits of the game, loaded only when needed. No fallback to Courier, no empty boxes.
- [x] Every screen fits at 1280x720, 1440x900, 360x740 and phone landscape in both languages, the HUD power buttons of S0035 included.
- [x] Unit tests (keys, empty texts, numbers, plurals, characters) and a browser check (switch in the menu and in a paused run, overflow, leftover English, fonts).
- [x] The English game passes its checks as before; the comment above `S.xmas` notes the developer's approval of 2026-12-22.

## Comments
- **Structure.** `js/lang/en.ts` holds the English texts and their type `Texts`; `sk.ts` and `ru.ts` are typed with it, so a missing key does not compile. `js/strings.ts` still exports `S` and `UI`
  (importers did not change) and swaps them in `useLanguage()`; what is written once is written again by `onLanguage` listeners. Names of cities, plots, weather, blocks and buildings are looked up by id in `S.names`.
  Default player names of all languages count as "no name" and show in the chosen language. The first line of the loader is translated by a small script in `index.html`, before the modules load.
- **Fonts.** Press Start 2P has every letter of both languages. VT323 has the Slovak ones and no Cyrillic, so Russian reads in Handjet (Rosetta, David Brezina, OFL 1.1). The browser loads it only for Russian letters.
- **Layout.** Only styles for `html:not([lang="en"])`, except two for all languages: the foreman's bubble on a phone on its side is wider with smaller letters (long English lines grew out of the window there too),
  and the wind speed does not break before "m/s".
- **English texts** are unchanged. Four landmark names that were made from their ids are now written out with the same wording.
- **Stays English:** lettering on the models of the city, `manifest.webmanifest` (one static file, cannot follow a setting), names, titles and licences in the credits.
- **Power buttons (S0035).** `s35-hud-panel.mjs --lang en,sk,ru`: the same edges as the bars at five sizes; with a running counter the text still lies inside the button.
- **Results** on the merge with `main` f452186: `tsc` clean, 1035 unit tests, `check.mjs all` High and Low PASS, `s37-languages.mjs` ALL PASS at the four sizes, `s24`, `s32-confirm`, `s6-07`, `s12-01` PASS.
  Three older checks fail in the same way without this ticket: `s6-23-settings` (does not know the question before a preset), `ui-shots` (looks for the removed Endless button), `s6-08-story` (waits for the prologue).
- **Open:** a native speaker should read the lines listed in the report; Press Start 2P draws capital letters with a caron (Š, Ť, Ž, Ď) as low as small ones.
