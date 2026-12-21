# 01: DUETT I, DUETT II and the leasing office building by Aupark

**Type:** model
**Status:** done
**Source:** S0020: the developer asked for three real buildings across the street from Aupark, seen in the flights past Juzna trieda.

## What to build
- [x] DUETT I and II: ten storeys as a lobby cell and four double-storey cells, 8 and 4 bays to the street, slate frame, sky glass, wide copper panels, open corner halls, overhanging roof frame.
- [x] The leasing building: thin square portal, slanted louvres, bowed atrium, glass stair, low wing, loggia wing. No logos.
- [x] Placed on the OpenStreetMap footprints; the generic buildings under them removed from the Juzna plot, the far ring and the corridor tiles.
- [x] Lit windows at night, snow in Christmas mode, `CREDITS.md`.

## Comments
- References: five street-level screenshots (Google Street View) supplied by the developer, kept out of the repo (`ref/`, 27 to 31). No web photos were used.
- Footprints and levels: https://www.openstreetmap.org/way/796273681 (DUETT I), https://www.openstreetmap.org/way/698024849 (DUETT II), https://www.openstreetmap.org/way/580124594 (garage), https://www.openstreetmap.org/way/50000824 (leasing building).
- Estimated, no source: the storey height (3.4 m, 34 m to the roof), the 9 bays of DUETT II's long side, the back faces.
- Model `duettcsob.glb`: 10597 / 6347 / 6347 triangles (LOD0, LOD1, LOD2), 4 materials, 2.3 MB.
- Checks: tsc and vitest (907) pass; audit on all five plots 0 findings; check.mjs High passes; s16-corridor passes on High and Low; s17-finale passes with and without Christmas.
- Draw calls, base to branch: Juzna plot High 621 to 623, Low 251 to 255; flight into Juzna High 712 to 734, Low 243 to 247; finale High 1001 to 954 (corridor run, varies by frame), Low 377 to 381.
- Not clean, the same on base 9541af6: the depth flicker check is just over its 1% limit on plots 0, 1, 2 (High) and on Juzna Low, pose `low` (branch 1.01%, base 1.03% and one pass); 2560x1440 at DPR 2 High has a p90 of 33 ms on both, measured in turn while other browser runs were using the GPU.
