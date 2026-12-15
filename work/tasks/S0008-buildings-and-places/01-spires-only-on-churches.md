# 01: Spires only on real churches

**What to build:** The green hip roof with a cone disappears from every building that is not a church. The far city puts every place of
worship and every monastery into its church class, and every building of that class over 220 m2 gets a spire. Real churches keep theirs.
The other buildings get the roof and walls of a normal old-town house or the class their OSM tags say. This holds in the near view, the
corridor and the far city.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] A list of every building that had a spire, with its OSM name and tags, and whether it keeps it (in the comments)
- [x] A test fixes which buildings may carry a spire
- [x] If the far city data is rebuilt, nothing but the class of these buildings changes (diff reported); if OSM does not answer, correct the class without a rebuild
- [x] Shots of the Cathedral square plot and the fly-over, before and after, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low (Low: only the known `flicker shadow ground` flake fails, see Comments)

## Comments

**Built.** Class 7 (church) now means building=church or cathedral only (`scripts/build-far-city.mjs`). Chapels, monasteries, synagogues and shrines
fall through to the class their own tags give (old-town house in the core, house or other mid-size outside it). `js/core/spire.ts` holds the rule
(`hasSpire`: class 7 and over 220 m2); `js/far-city.ts` and `js/corridor.ts` use it, so the far city and the corridor agree. `assets/levels/kosice/far.bin`
was patched class-only (22 class bytes, nothing else, same length): OSM answered (lz4.overpass-api.de, one query by id, second mirror after one 502),
but a full rebuild would move other buildings, so the old file kept its geometry. `tests/core/spires.test.ts` fixes the 33 ids that may carry a spire.
Shot script: `tests/browser/s8-01-spires.mjs`.

**The wrong block of the developer's screenshot** (`12-14T2109-5.png`, a five-storey block with a square tower and a green cone) is the
**Nova ortodoxna synagoga, way 48941743** (building=synagogue, religion=jewish, 929 m2, no height tag, city frame about x 324, z 79 = 324 m east and
79 m south of the city site; in the Cathedral plot world about 318, 75). It was class 7 with the default church height (about 14 m) and a flat grey
roof (not a box footprint). Now class 1: an old-town house with a hip roof, no tower. Ticket 09 (Urban mall) should know this position.

**Lost the spire (7 buildings over 220 m2, 15 smaller ones lost the steep roof only)**
- way 48941743 Nova ortodoxna synagoga (synagogue, 929 m2) -> class 1
- way 48941781 Zidovska synagoga (synagogue, 430 m2) -> class 1
- way 508401870 Klastor bosych Karmelitanov (monastery, 747 m2) -> class 9
- way 168579844 Spolocnost dcer krestanskej lasky (monastery, 422 m2, 3 levels) -> class 9
- way 25720528 Kaplnka sv. Michala (chapel, 229 m2; its own model chapel.glb stands in the plot) -> class 1
- way 52167984 Kaplnka bl. Pavla Petra Gojdica a Metoda Dominika Trcku (chapel, 275 m2, 4 m) -> class 9
- way 167497316 chapel, greek_catholic (320 m2, 4 m, no name) -> class 9
- 15 small ones under 220 m2 (chapels and wayside shrines, 26 to 134 m2, ways 47702223, 50298083, 50694309, 167976126, 170145381, 796974101, 796975245, 796975918, 796975919, 796975920, 796976782, 796976785, 804701503, 1243152628, 1245255418) -> class 0 house

**Kept the spire (33 over 220 m2, all building=church or cathedral with amenity=place_of_worship):** 22895889 Dom sv. Alzbety (hidden behind its own
model), 72624657, 47010340, 50218208, 48358523, 52280359, 27036582, 48379555, 175580658, 48856941, 168713035, 48941790, 51964379, 47844269, 48358487,
49981033, 167234645, 168872325, 170172582, 508401868, 52280396, 531030144, 48379587, 23950017, 51573791, 52111527, 51248606, 47693267, 49361378,
48870765, 51071345, 50218213, 50000802 (names in the test file). Churches under 220 m2 keep their steep roof and have no tower, as before.

**Open.** Not decided by tags alone, kept as churches: 72624657 "Krestanske centrum Apostolskej cirkvi" (1776 m2, building=church, a modern hall of a
free church) and 49000908 "Devleskero Kher - Bozi Dom" (119 m2). Church heights stay the class default (about 14 m) where OSM has no height; that is
not part of this ticket. Many far-city churches (for example Evanjelicky kostol 48941790, 258/-7) still look like blocks with a spire; the rule
"real church" is met, their shape is the job of the far city roof code.

**Numbers.** `npm test` 726 tests green (56 files, 3 new). `check.mjs all` High PASS (1089 draw calls, 10.28 M triangles, 60 fps; audit 0 findings on all
5 plots). Low: everything PASS (252 draw calls) except `flicker shadow ground` 0.21 to 0.28 % over 3 runs (limit 0.2 %); the same check on the unchanged
HEAD gives 0.26 to 0.36 % in 3 runs, so it is the known flake, not this change. Shots (not committed): `shots/01/before-*.png` and `after-*.png`
(trinity, evangelical, synagogue, greek-cath, cathedral-sq-high, cathedral-sq-wide, flyover-low, monastery).
