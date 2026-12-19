# 02: Christmas stories and one Fero

**What to build:** Fero's lines for the Christmas campaign: prologue, a 2-5 line briefing per plot with a true Christmas or New Year fact of
that place or of Kosice, and an epilogue on New Year's Eve with fireworks. With the theme on in the normal game, his holiday greeting and the
tutorial become one dialogue (he no longer leaves and comes back).

**Blocked by:** 01

**Type:** new
**Status:** done

- [x] Draft lines in `js/strings.ts`, each fact with a source in the comments; marked as waiting for the developer's approval
- [x] One Fero at a time in every path: first start with the theme on, the tutorial, the Christmas prologue, a briefing after a reload
- [x] Browser check of each path with shots, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

- Verified 2026-12-19: `npm test` 60/60 files (768/768 tests) PASS; `check.mjs all` High PASS (`1090` draw calls, `p90 16.7 ms`, 0 findings, 0 console errors); `check.mjs all` Low PASS (`254` draw calls, `p90 16.7 ms`, 0 findings, 0 console errors).

### Draft lines awaiting developer approval

All Christmas campaign lines (`S.xmas.prologue`, `S.xmas.campaignStart`, `S.xmas.epilogue`, plus `S.xmas.normalPrologue`) are **DRAFT English lines awaiting the developer's approval before shipping**, marked explicitly in `js/strings.ts`.

### Verified Kosice Christmas & New Year facts and sources

- **Terasa (`terasa`, 18 floors):** Every Advent, Košice-Západ hosts *Čarovné Vianoce na Terase* on the square in front of OC Galéria Shopping from late November to 22 December, opening with the lighting of the estate's Christmas tree, music, and warm treats.
  - Source: https://www.kosicezapad.sk/carovne-vianoce-na-terase-2026-oznam/mid/497816/.html
- **Hlavná – South (`hlavna-south`, 20 floors):** In December 1926, Košice held a charity Christmas market in the City Park skating pavilion with handmade crafts, refreshments, and an afternoon orchestra, while festive windows glowed down Hlavná Street.
  - Source: https://www.kosiceonline.sk/kosice-mali-vianocne-trhy-aj-pred-100-rokmi
- **Kulturpark (`kulturpark`, 24 floors):** Originally army barracks, Kasárne/Kulturpark reopened as an arts hub when Košice was European Capital of Culture in 2013; every December the city pairs Advent concerts and exhibitions with "Fairytale in the City Park".
  - Sources: https://sk.wikipedia.org/wiki/Kas%C3%A1rne_Kulturpark , https://visitkosice.org/en/namapke/discover-the-magic-of-the-city-during-kosices-fairytale-christmas
- **Južná trieda (`juzna`, 28 floors):** From late November to 30 December, outdoor Christmas markets fill the plaza in front of Aupark (by Námestie osloboditeľov) with punch, food stalls, light shows, and St Nicholas (*Mikuláš*) on 6 December.
  - Source: https://www.auparkkosice.sk/podujatia/vianocna-atmosfera-sa-blizi-aj-do-auparku
- **Cathedral Square (`cathedral`, 32 floors):** Košice Fairytale Christmas opens on 1 December at 5:00 pm along Hlavná Street beside St. Elisabeth Cathedral and the Immaculata; stalls serve *lokše*, *kapustnica*, and roasted chestnuts from 1 to 23 December, pause for Christmas, and reopen from 26 to 31 December for New Year's Eve celebrations.
  - Source: https://visitkosice.org/en/namapke/discover-the-magic-of-the-city-during-kosices-fairytale-christmas

### One Fero everywhere

- `js/ui.ts`, `js/story-ui.ts`, `js/tutorial-ui.ts`:
  - Normal game, Christmas ON, first start (tutorial unseen): `story.maybeStart` yields to `tutorial.maybeStart`, so Fero enters ONCE with `S.xmas.tutorialWelcome` (holiday greeting + tutorial merged into one dialogue) and marks `PROLOGUE_KEY` + `start:terasa` seen on exit/skip.
  - Normal game, Christmas ON, tutorial already seen: `story.maybeStart` shows `S.xmas.normalPrologue` + `S.xmas.start[plot]` (one Fero).
  - Christmas Kosice campaign: `tutorial.willRun()` / `maybeStart()` stay off; Fero's holiday greeting is part of `S.xmas.prologue`, flowing straight into `S.xmas.campaignStart.terasa` (one Fero). After winning `cathedral`, `S.xmas.epilogue` leads into the New Year's Eve fireworks finale.
  - Normal game, Christmas OFF: unchanged (`S.story.*`).
- Verified in Chrome (`work/tasks/S0012-christmas-kosice/shots/02/`):
  - `first-start-xmas-on.png` (`#tut` only, merged greeting + tutorial, skip -> no repeat, reload -> no repeat, `twoFeroCount: 0`)
  - `xmas-prologue.png` & `xmas-terasa-briefing.png` (`#story` only even with tutorial storage cleared, `twoFeroCount: 0`)
  - `xmas-briefing-after-reload.png` (`hlavna-south` December 1926 briefing after reload, `twoFeroCount: 0`)
