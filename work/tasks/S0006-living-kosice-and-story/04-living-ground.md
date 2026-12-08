# 04: Grass and earth that are not empty and flat

**What to build:** developer: "grass and ground are very empty and flat." Lawns get a tiled CC0 grass texture (ambientCG / Poly Haven, credited) with noise
colour variation, mowed strips, instanced tall-grass clumps and wildflowers, shrubs along fences, flower beds near entrances, worn dirt paths where
footpaths meet lawns, leaves under trees, gentle micro relief (vertex noise) on lawns away from paths. Instanced, LOD'd by distance; Low keeps textures
and drops most clumps.

**Blocked by:** None (can start immediately).

**Type:** improve
**Status:** done

- [x] Screenshots before/after from the start pose of each plot.
- [x] Perf: Low 60 fps on the phone-size check; draw calls +<= 10 on High.
- [x] CREDITS.md updated.

## Comments
- 2026-12-08 (builder): built.
  - `js/core/ground-plan.ts` (pure, seeded, tests in `tests/core/ground-plan.test.ts`): a raster "lawn field" of the parks that measures free lawn around every point (park edge, overlap of two parks, pitches, carriageways, bike lanes, tram beds, sidewalks, footways, houses, water, landmark footprints, car parks, finished towers, plaza, construction site outline, every object of the placement plan). It plans the relief, clumps, wildflowers, shrubs, entrance beds, worn earth and leaf litter. Nothing is planted unless the field leaves room, so nothing grows in a landmark hull (`plan.site.landmarks`): when ticket 10 passes the Kulturpark hull to `buildNearRing` the grass keeps out of it by itself.
  - `js/ground-life.ts` draws it: lawn mesh (ambientCG Grass004, CC0, 512 px colour + normal, world-space noise tint, a wide second look at the texture against tiling, mown strips on kept parks), relief (mounds up to 0.45 m High / 0.38 Medium / 0.30 Low that fade to zero within 1.5 m of anything, so objects, kerbs and paths stay on the flat layer; edges are cut consistently so the mesh has no cracks), instanced tufts, wildflowers, shrubs (wall foundations and dog park fences), entrance beds (two beds flanking the entrance edge of a house on a lawn, where the house kit puts its door), dirt patches where footpaths end on a lawn or run along it, leaf litter under trees, and `earthMaterial` (patches of dry / damp earth on the bare `urban` ground, so a yard like the barracks is not one flat colour). Numbers per preset: `GROUND` in `js/config.ts`.
  - LOD: the vertex shader shrinks each instance to nothing at its own limit (45-100 % of `clumpFar`, ... per instance, so it thins out), no CPU per frame. Low keeps the texture, relief and about a sixth of the tufts.
  - Audit: instanced meshes of the ground carry `userData.gl` and names `gl-*` and are skipped by the floating / sunk height check (their foot is the relief height, tested in `ground-plan.test.ts`); the lawn mesh has relief so the audit takes it as the flat layer it rides on (`userData.groundLayer`), the park layer stays in the z-fight check.
- Numbers (1280x720, start pose of each plot, `tests/browser/s6-04-draws.mjs`, one render with and without the ground meshes): draw calls +7 on every plot (+5 on plot 4, no beds), High 403/361/382/360/325 total; triangles +0.05..0.42 M on High (4.1 M total at most), +9..48 k on Low. `check.mjs perf` (60 fps, p90 16.7 ms) High and Low on all plots, Low also at 390x844 dpr 2 (162-166 draw calls). Counts per plot (High): about 1000-9700 tufts, 80-800 flowers, 6-74 shrubs, 10-14 beds, 220 leaf patches, 40-90 dirt patches.
- Results: `npm test` 248/248; `check.mjs all --app http://localhost:8005` high and low RESULT PASS (audit 0 findings on all plots, flicker PASS, 60 fps).
- Screenshots (not in git): `/private/tmp/claude-501/s/792968016112/scratchpad/s6-04/` `before/`, `after/` (start pose, camera 0 floor 0, plots 0-4), `sheet-before-after.png`, `after/close-p1.png` (close lawn), `low/`.
- Open: the start pose sees mostly street and little lawn on plots 0, 1 and 3 (plot 3, the barracks, has no park polygon in view; only the earth tint helps there). Kulturpark ticket 10 must pass its hull and keep its own benches and trees; `group.userData.ground.lawn.height(x, z)` gives the lawn height for anything else that wants to stand on a mound.

