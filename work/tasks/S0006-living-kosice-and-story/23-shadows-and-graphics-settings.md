# 23: Longer shadows and detailed graphics settings

**What to build:** Developer: shadows are drawn only very near, which looks bad in flights; add detailed graphics settings incl. antialiasing. Keep Low/Medium/High and add "Custom": shadow distance, shadow quality (map size, cascades if used), antialiasing (off, FXAA, SMAA, MSAA x4 where WebGL2 allows), render scale, draw distance. High gets longer shadows; during flights the shadow camera covers the flight view. Low still runs 60 fps phone size. Settings saved per device; text in js/strings.ts.

**Blocked by:** None

**Type:** improve
**Status:** done

- [x] Screenshots high/low of shadows at floor 0 and in a flight, before/after.
- [x] Perf: Low 60 fps phone size; numbers for each AA mode on High.

## Comments
Built: `js/core/gfx.ts` (presets, option lists, sanitiser, flight box rule; `tests/core/gfx.test.ts`), settings `custom` + `gfx` fields (per device, sanitised on load), preset row with Custom and five detail rows in the settings screen (`js/strings.ts`), a shadow box fitted to the focus and snapped to whole texels (no swimming), a wider box in flights (`setFlightShadow`), anti-aliasing modes in `js/post.ts`, render scale, draw distance (camera far, sky dome kept inside it). Picking a preset fills the detail rows; touching one switches to Custom. `settings.quality` stays the preset the content follows (crowds, models, effects).
Presets (shadow half width at map size, texel): Low none (no shadow pass), Medium 36 m at 2048 (3.5 cm), High 72 m at 4096 (3.5 cm); before: High 24 m at 2048, Medium 24 m at 1024, Low none. Flight box: 2.5 x the distance, capped at 180 m (Medium 90 m, High 180 m). Custom: distance 24-96 m, detail Off/1024/2048/4096.
AA (Terasa floor 0, High, 1280x720, uncapped, p50): off 3.8 ms, FXAA 3.9, SMAA 4.0, MSAA x4 4.7; at 1920x1080 on a 2x screen (render scale 150): 6.1, 6.4, 6.7, 10.9. Presets: Low FXAA, Medium SMAA, High MSAA x4. High total p50 9.0 -> 10.7 ms there; Medium 5.0 -> 3.8 ms (no MSAA under SMAA). Low at 390x844 dpr 3: 60 fps (check perf PASS), p50 1.4 ms uncapped.
Checks: npm test 318 green; check.mjs all (low, medium, high) PASS incl. flicker (shadow max 0.07%); s6-22 ALL PASSED; `tests/browser/s6-23-settings.mjs` PASS (preset fills rows, Custom, reload, renderer follows); `tests/browser/s6-23.mjs` takes the screenshots and frame times.
Open: Low still draws no shadows (a phone budget I could not measure on a real phone); Custom can turn them on. Only near-ring buildings, trees and props cast shadows; the middle and far ring do not, so the longer box shows tree and prop shadows out to the near ring edge in flights, not far city shadows. MSAA x4 and AA are chosen per preset, GTAO/bloom still follow the preset (not part of Custom).
