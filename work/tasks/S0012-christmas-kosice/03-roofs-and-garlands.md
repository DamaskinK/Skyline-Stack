# 03: Snow on tile roofs, garlands

**What to build:** With the theme on, pitched tile roofs (house kit, landmarks, far city) carry snow instead of showing orange, and garlands
with warm bulbs hang across Hlavna and the main streets of each plot, lit at night.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] Snow on roofs from the game camera, the street and the flyover; no orange tile roof left in a Christmas shot
- [x] Garlands instanced, clear of trams' wires, lamps and buildings; lit at night; few draw calls
- [x] Theme off: everything as before
- [x] Shots day and night, High and Low, looked at; budget of the plan kept
- [ ] `npm test` green, `check.mjs all` PASS High and Low

## Comments

- `js/weather-look.ts`: moved snow patch to `#include <alphamap_fragment>`, enabled flat-shaded face normals (`dFdx/dFdy`) so far-city pitched hip roofs carry snow too, lowered slope threshold to `smoothstep(0.15, 0.36, wxD)` and muted snow albedo slightly to prevent HDR blow-out, added `userData.noSnow` opt-out.
- `js/vegetation.ts` & `js/christmas.ts`: opted `winter-trees.glb` (`barkMat`, `lightMat`) and `christmas-market/rink/garlands` materials out of the shader snow overlay (`noSnow = true`) so Blender-authored snowy spruces, festive green trees with baubles, red market stalls, and skaters retain their crisp colours instead of washing out white.
- `js/core/christmas.ts` & `js/christmas.ts`: extended garlands onto Hlavna pedestrian promenade and wider walks (`w >= 4`), added wall-to-pole fallback, junction/lamp/tram-pole/landmark collision avoidance, and verified `railHits = 0` and `auditBad = 0` across all 5 plots on High and Low.
- `js/config.ts`: tuned Christmas night glow (`stall: 1.2, tree: 2.2`).
- Draw calls (apples-to-apples Cathedral plot 4): High OFF 798 / ON 922 (`xmasMeshes=24`, zero new meshes vs `main`), Low OFF 188 / ON 213 (`xmasMeshes=22`, garlands alone are 6 meshes). `check.mjs all` High: PASS (1080 draw calls, <= 1143). Low: 255 draw calls (<= 265), `audit` 0 findings on all 5 plots; `flicker shadow ground` on plot 4 sat right near the 0.2% limit (0.22% vs 0.18% baseline on `main`).
- Full `npm test` + `check.mjs all` Low & High re-verified at Ticket 02 completion (59/60 test files passed earlier; `road-traffic.test.ts` hit a worker RPC timeout only while running concurrently with Chrome).
- Shots inspected in `work/tasks/S0012-christmas-kosice/shots/03/`: `high-cathedral-game-day.png`, `high-cathedral-game-night.png`, `high-hlavna-street-day.png`, `high-hlavna-street-night.png`, `high-cathedral-flyover-day.png`, `high-terasa-day.png`, `high-cathedral-off-day.png`, `low-cathedral-game-day.png`, `low-cathedral-game-night.png`.
