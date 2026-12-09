# 30: Free camera to look at the city

**What to build:** Developer: a button for a free-flight camera to look around the city. HUD button next to pause and key F: the game pauses, mouse/WASD (touch drag/pinch on phones) fly the camera, limited by height, ground, buildings and the loaded city edge; F/Esc returns to the game camera. Text in js/strings.ts.

**Blocked by:** 23

**Type:** feature
**Status:** done

- [x] Screenshots; works on desktop and phone size; game resumes exactly where it stopped.

## Comments

Built: HUD eye button next to pause and key F enter the free camera; F, Esc or the "Back to the game" button fly back (0.7 s blend, then the run resumes).
- Pause path: sets the ordinary `game.paused` (no pause screen), so the sim is frozen: the browser test compares block, hook, wind, crane height, time, score, lives and floors when the flight begins, 1.5 s later and when it ends (identical), and after the return the run time advances only by real time. Crane swing, weather and timers are all sim state and stay as they were. Pedestrians, trams and stop life keep moving while flying (decor, not game state).
- Controls: desktop drag (mouse) to look, W A S D / arrows move along the view, Q/E (also C/Space) down/up, Shift x3.2, wheel flies forward/back. Phone: one-finger drag looks, two-finger drag moves, pinch flies forward/back. All text in `js/strings.ts` (`hud.free`, `free.*`, help line).
- Limits (`FREECAM` in `js/config.ts`, pure maths in `js/core/freecam.ts`, 9 tests in `tests/core/freecam.test.ts`): 2.5 m to 420 m above the ground, 2600 m from the plot centre, push-out from the walls of every near-ring building (own height from OSM `h` / level count, else 14 m) and landmark hull (assumed 90 m) with a 1.2 m margin. Far-ring boxes beyond the near ring have no collision (open: a camera can fly through a far grey box).
- Not available during the plot flight, behind the plot loader, behind any menu screen (pause screen included), or when not playing; F during the flight was checked to do nothing. A run leaving `play` drops the free camera at once.
- Shadows: reuses `setFlightShadow` (wide box) and the sun/weather follow the ground point in view; at 150 m the shadows stay (`desktop-3-high.png`). Fog distances are the weather's own, so far districts fade as in the game.
- 4 HUD buttons did not fit beside the Residents chip on 375 px: below the phone breakpoint the icons are 28 px and the top-left chips are tighter (`phone-0-game.png`).
- Magistrat (ticket 25): it works. From 45 m over the Terasa site, looking north-west (yaw -0.7), the large civic building with the rounded hall north of the junction is in view (`shots/30/desktop-2-magistrat.png`, `phone-2-magistrat.png`).
- Numbers: `npm test` 336 passed; `tests/browser/s6-30-freecam.mjs` PASS on desktop (1280x720, high) and phone (375x812 touch, low), 23 and 17 checks; `check.mjs all --app http://localhost:8005` PASS high (60 fps, 655 draws) and low.
- Screenshots: `shots/30/{desktop,phone}-{0-game,1-enter,2-magistrat,3-high,4-street,5-returning,6-resumed}.png`.
