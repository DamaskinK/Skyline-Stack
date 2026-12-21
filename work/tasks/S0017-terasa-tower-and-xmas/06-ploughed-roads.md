# 06: A snowy city with ploughed roads

**Type:** fix
**Status:** done
**Source:** S0017 round 2 review: "snow hides the city in the Christmas finale": the ground was one white sheet, and the roads, markings and tram tracks could not be seen.

## What to build
- [x] Materials made with `layerMat` for road, car park, paint, bike lane and old tram track (`userData.snowRoad`) get a ploughed-road variant of the snow patch. They stay dark and wet (darker, shinier), with only a few slush patches. This covers the near ring, the corridor and the S0016 city tiles, because all of them build their roads with `layerMat`.
- [x] Roofs, lawns, pavements and squares keep their snow.
- [x] In Christmas mode a low white snow bank (1.1 m wide, 34 cm high) lies over every kerb piece of the near ring (`snow-banks`, one mesh).
- [x] The thin dark tower in the centre of the 75 s finale shot was identified: it is the real Juzna district tower, 14 floors of 4.9 m panel blocks seen at night, not a stand-in. Nothing to change.

## Comments
- The same ploughed-road look applies whenever snow lies, also in the normal campaign's snowy weather.
- Shots: `shots/xmas/r2c-high-plot0-day.png`, `r2c-high-plot1-day.png`, `r2c-high-plot1-night.png`, `r2c-high-plot0-close-0.png` / `-1.png` (zebras and lane lines on wet asphalt, banks on the kerbs), and the finale `shots/r2d-high-xmas-finale-40s.png`.
- Files shared with the performance builder: none of theirs. `js/near-ring.ts` (`layerMat`), `js/weather-look.ts` and `js/street-detail.ts` changed; `js/city-tiles.ts` was not touched.
