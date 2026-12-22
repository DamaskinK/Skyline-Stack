# 01: Course documentation and code guide after S0026 to S0030

**Type:** docs
**Status:** done

The Slovak course documentation (`docs/dokumentacia/`) was last brought up to date in S0025. S0026 to S0030 changed the picture (flicker, haze, far sight, crane
cables), the loading screens and the street surface. The documents, `docs/CODEBASE.md` and `README.md` have to say what the code does now.

- [x] Every number, file, function, constant, key and menu label in the three documents checked against the code, wrong ones corrected
- [x] Listings refreshed; every listing shows the function its text talks about
- [x] Diagrams updated where modules or calls changed
- [x] `docs/CODEBASE.md` and `README.md` describe the present state
- [x] PDFs built and every page looked at

## Comments

Wrong before, corrected from the code:

- User manual: plot goal in floors, not residents; the loader and the flight belong to story plots only (a custom run starts at once); the menu always shows Kosice with
  its five plots in turn, not the last city; the fallback picture is not used at Christmas; New Game has two steps on narrow screens; result screen of a custom run with a
  floor goal; storage keys of the stills and of the Christmas switch; how long an error message stays; file count 161 -> 174, assets 77 -> 80 MB. New limitation: full
  detail only around and between the plots, no street details outside the plot on Low.
- System manual: shadow table called half edges full edges; the crane cables are drawn in the last pass (before: "TAA removes their flicker"); TAA weights and formula (14);
  bloom threshold at night; near plane by height; haze rule and its reach; flight and finale distances; rail width; the street surface and its patches; bake commands;
  `CityTiles.update` with the sight argument; new modules in Tab. 4; one new limitation (streets still uneven where the map is).
- Source texts: counts, 17 listings refreshed, new listing of `hazeAmount` (`js/core/haze-amount.ts`).
- Diagrams (`scripts/docs-diagrams.mjs`): modules, render chain, corridor streaming, dialog tree (a custom run has no flight).
- `docs/CODEBASE.md`: finished work no longer called planned; the task list covers S0001 to S0031; file table covers all 174 files (37 were missing, wrong exports and users
  corrected by a scan of the imports); signal cycle 34/14/2, High shadows 84 m, Christmas switch, city tiles in place of `js/corridor.ts`.
- `README.md`: City mode out, real modes, keys S and F, difficulty numbers, weather rule, layout in TypeScript, fonts.

Pages before and after: user manual 35 and 35, system manual 30 and 30, source texts 31 and 30. Every page was looked at.
Checked: `npx tsc --noEmit` clean, 1010 unit tests in 88 files pass. No browser check was run (not allowed in this ticket).

Not verified:

- Screenshots. Obr. 12 and Obr. 34 of the user manual still show "Goal: 12 residents"; pictures of flights, finale and streets are older than S0028 and S0029.
- What the game looks like on screen: statements about the picture come from the code.
- The teacher's name is still the placeholder.

Seen and not changed:

- The High preset has shadow distance 84 m, but the settings row offers 24, 36, 48, 72 and 96 m, so no button is lit on High.
- The Normal difficulty text says weather bites after floor 30; it starts after floor 10.
- `js/textures.ts` draws a made-up brand "BLOXX COLA" on billboards of the generic houses: the old working title.
- `js/corridor.ts` is not imported by anything. `js/strings.ts` still marks the Christmas story lines as a draft.
- In the diagram of the game loop two small labels touch ("acc -= DT" and "nie").
