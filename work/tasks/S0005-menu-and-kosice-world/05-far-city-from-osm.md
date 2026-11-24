# 05: The middle and far ring become the real city of Kosice

**What to build:** developer: "far districts on the mountains: at the horizon on the hill there must be panel high-rises,
they can light up at night too, and behind them the mountains for depth of the background. In the centre the old town
looks huge but it is not: panel blocks start soon, the business centre, Aupark shopping centre and others are near."
Extend `scripts/build-osm-level.mjs` (or a new script) to extract all buildings of the city in a radius of about 6 km:
footprint simplified (5-8 points), height from levels/height or class default, class (old-town house, panel block,
modern office/flats, shopping centre, industrial, church, family house). Write one compact file per city (budget
2-3 MB). `far-ring.ts` builds the middle and far ring from it on the terrain of ticket 04: merged geometry per
class with the baked facades (panel blocks get the panel far facade with windows that light up at dusk like the near
ring; family houses as small pitched roofs; industry grey). The old town appears only where it really is. Drop the
generic houses ring. Landmarks keep their models; the near ring cut-out stays.

**Blocked by:** 04.

**Type:** change
**Status:** ready-for-agent

- [ ] From Terasa: KVP and the city basin below, estates on the far hills, mountains behind (screenshot + map compare).
- [ ] From the cathedral: the compact old town, then panel blocks, the business centre and Aupark at their real bearings.
- [ ] Draw calls within the budget (`check.mjs all` High and Low pass, 60 fps High); windows lit at dusk.

## Comments
