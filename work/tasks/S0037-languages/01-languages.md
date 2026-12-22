# 01: The game in English, Slovak and Russian

**Type:** ui
**Status:** claimed
**Source:** S0037: the developer asked for two new languages, Slovak and Russian, in the settings and in the whole game.

## What to build
- [ ] First row of Settings: English / Slovenčina / Русский, saved with the other settings, default English (not guessed from the browser). It works at once on every screen, without a reload and without losing a run, also from the pause. `<html lang>` follows it.
- [ ] Every text the player reads in the three languages, one file per language with the shape of the English one, so a missing key is a type error. Lettering on models of the city, credits' names, titles, licences and addresses stay.
- [ ] No text is compared or stored: ids only; old saves stay readable.
- [ ] Plural forms of Slovak (1, 2-4, rest) and Russian (last digits, 11-14 apart).
- [ ] Fonts with all the letters, free, in `CREDITS.md` and in the credits of the game, loaded only when needed. No fallback to Courier, no empty boxes.
- [ ] Every screen fits at 1280x720, 1440x900, 360x740 and phone landscape in both languages, the HUD power buttons of S0035 included.
- [ ] Unit tests (keys, empty texts, numbers, plurals, characters) and a browser check (switch in the menu and in a paused run, overflow, leftover English, fonts).
- [ ] The English game passes its checks as before; the comment above `S.xmas` notes the developer's approval of 2026-12-22.
