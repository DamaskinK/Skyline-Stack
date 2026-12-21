# 01: The finale shows the towers the player built

**Type:** fix
**Status:** done
**Source:** developer's playtest of 2026-12-20: "in the flight to Terasa it shows some strange tower instead of the building that we built".

## Cause
The finale flyover passes every finished tower about 150 m away. `showDistrictTowers` built real towers only within `REAL_M` (800 m) of the
plot on screen (the cathedral); Terasa, the Business centre and Kulturpark are farther, so they were the far stand-in of S0002 04: a pale box,
a glowing block of two floors and a mast with a beacon. The intro flights hide every built tower on purpose (S0006 22), so they never showed it.
The real towers were also plain: every floor a normal block of the plot's kit, whatever the player had stacked.

## What to build
- [x] The plot's best run saves the standing tower (`TowerShape`: block kind and landing offset per floor, crown when the target was reached) with the district progress; a broken record is dropped, an old save without one keeps the plain tower.
- [x] District towers are built from that shape (special blocks in their own look, crooked landings, crown only on a finished tower).
- [x] The finale builds every finished tower from the real models whatever its distance and goes back to the usual set when it closes; plots not finished show nothing.
- [x] Core test (`tests/core/tower-shape.test.ts`) and browser check (`tests/browser/s17-finale.mjs`): no far stand-in in the finale, a real tower on every other finished plot, Terasa's is the built one.

## Comments
- Before / after at the Terasa pass (t = 53 s): `shots/before-high-xmas-finale-pass-terasa.png` (lit box and mast) and `after1-...` (the 14 built floors with heavy, golden, bouncy and light blocks).
- Draw calls in the finale +6 (High 1003 -> 1009 max).
- Flights still hide every built tower (developer's decision in S0006 22).
