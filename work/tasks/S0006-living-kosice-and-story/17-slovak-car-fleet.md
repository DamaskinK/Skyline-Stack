# 17: One car fleet in one style, after the cars people drive in Slovakia

**What to build:** developer (2026-12-08): "there are two kinds of car models in the project, old and new; remove the old ones so everything is in one
style, and make new ones after the cars popular in Slovakia: Skoda, Volkswagen, Audi and so on. They need not be one-to-one, they are seen from
afar, but they should look alike."

Today moving traffic is a box car built in code (`js/world.ts` `carGeo` / `carLightGeo`, tinted per instance from `carCols`), and parked cars
are CC0 kit props (`kit.car_sedan`, `kit.car_hatchback` in `js/near-ring.ts`). Both go; one Blender-made fleet replaces them.

Slovak registrations 2025 (bestsellingcarsblog.com, startitup.sk): Skoda Octavia #1 three years running, then Kia Ceed, Skoda Fabia,
Kia Sportage, Hyundai i30, Tucson, i20, Toyota Corolla; Skoda Karoq / Kamiq and VW models are common. The fleet covers those silhouettes:

| Body | Looks like | Share |
|---|---|---|
| liftback / estate (two variants) | Octavia | high |
| small hatchback | Fabia, i20 | high |
| compact hatchback | Ceed, i30, Golf | high |
| compact SUV | Sportage, Tucson, Karoq, T-Roc | high |
| saloon | Corolla, Audi A4 / A6 | medium |
| small van | Transporter / Caddy class | low |

Original models with the proportions, glasshouse and light shapes of the class; **no badges, brand names or logos**. Colours as on Slovak
streets (silver, grey, black, white dominate; some blue, red, dark green), painted per instance.

**Model part (skyline-modeler):** `scripts/blender/cars.py` -> `assets/levels/kosice/cars.glb` (Draco, same pipeline as `scripts/blender/bus.py`), one node per body with LOD0 (near, about
1.5-3k triangles: wheels with rims, windows, lights, mirrors, number plates without text) and LOD1 (far, <= 300 triangles), a paint
region that instance colour tints (glass, tyres, lights, trim keep their own colours), and separate emissive light parts (head / tail) like
today's `carLightGeo`. Real sizes in metres, front +Z, wheels on y = 0. EEVEE preview PNG of the whole fleet; credit in `CREDITS.md` (own work).

**Code part (skyline-builder, after ticket 02):** moving traffic and parked cars both draw the new fleet (instanced per body and LOD,
LOD by distance; Low uses LOD1 or fewer bodies), body mix by the share above, seeded and deterministic; box car and kit cars removed
(and their credits if no longer used); traffic sizes (`Spec` lengths) follow the bodies.

**Blocked by:** model part none; code part 02 (one builder at a time) and the model part.

**Type:** feature
**Status:** done

- [x] `cars.glb` with six bodies, LOD0 and LOD1, paint region and light parts; preview PNG looked at.
- [x] No box car or kit car left in the scene (moving or parked); one style everywhere.
- [x] Mix seeded and deterministic; `check.mjs all` perf on High within budget, Low still phone-safe.
- [x] Screenshots: a street with traffic and a car park on two plots, near and far.

## Comments

- 2026-12-08 skyline-modeler (model part): `scripts/blender/cars.py` -> `assets/levels/kosice/cars.glb` (431 KB, Draco + WEBP, 1024 atlas, materials `car_atlas` and `car_lights`). Seven bodies: liftback, estate, small, hatch, suv, saloon, van.
  - Node contract (B = body, L = 0/1): `car_B_LOD{L}` keeps its own colours (glass, trim, grille, tyres, rims, blank plates) plus static wheels; `car_B_paint_LOD{L}` is white x AO, the only node to tint with `setColorAt`; `car_B_lights_LOD{L}` has COLOR_0 (head grey, DRL white, tail red), draw with `MeshBasicMaterial({vertexColors})`. LOD0 lenses close holes cut in the body, so always draw the lights node with LOD0. Origin at mid length/width on the ground, front +Z, real sizes. Extras on every node: body, lod, part, length, width, height, wheelbase, axles [front z, rear z], wheelR, track.
  - Triangles LOD0 / LOD1: liftback 2944/254, estate 3054/278, small 2798/254, hatch 2856/254, suv 3743/278 (black cladding, over the 3k aim), saloon 2888/254, van 2776/290.
  - References (Wikimedia Commons): https://commons.wikimedia.org/wiki/File:Skoda_Octavia_IV_liftback.jpg, https://commons.wikimedia.org/wiki/File:Skoda_Octavia_IV_liftback_2.jpg, https://commons.wikimedia.org/wiki/File:2024_Škoda_Octavia_Estate_1.5_TSI_SE_in_Listers_Škoda_Coventry_01.jpg, https://commons.wikimedia.org/wiki/File:2024_Skoda_Octavia_110TSI_Select_rear.jpg, https://commons.wikimedia.org/wiki/File:2024_Skoda_Octavia_110TSI_Select_front.jpg, https://commons.wikimedia.org/wiki/File:Skoda_Fabia_IV_1X7A0388.jpg, https://commons.wikimedia.org/wiki/File:Kia_Ceed_Side_Genf_2018.jpg, https://commons.wikimedia.org/wiki/File:Kia_Sportage_nova.jpg, https://commons.wikimedia.org/wiki/File:Lateral_Toyota_Corolla_Hybrid_CRI_10_2021_1613.jpg, https://commons.wikimedia.org/wiki/File:2019_Volkswagen_Transporter_(T6)_2.0.jpg
- 2026-12-08 skyline-builder (code part): `js/cars.ts` (`CarFleet`: per body and LOD three instanced meshes rest / paint / lights; `ParkedCars`), `js/core/car-mix.ts` (bodies, sizes, shares, street palette, seeded `carLook`, tested in `tests/core/car-mix.test.ts`).
  - Moving traffic (js/world.ts) and parked cars (js/near-ring.ts, js/fx.ts) draw the fleet; box car, KayKit car_sedan / car_hatchback (files, manifest, types, credit row text) removed. `cars` is in the Kosice and Newtown manifests. Traffic `Spec` got `len` / `wid` of the body (dims: half width = width / 2 + 0.07).
  - LOD by distance to the camera: LOD0 under 80 m (High) / 55 m (Medium), Low always LOD1. Parked cars re-bin when the camera moved 3 m. Lights use the node of the same LOD as the body.
  - Numbers: High 700 draw calls, 60 fps, p90 16.7 ms; Low 181 draw calls, 60 fps (fleet adds 12 to 24 draws, plus the shadow pass for rest and paint). Check shots: `tests/browser/s6-17-cars.mjs` (plots 0 and 2, near and far).
  - Open: brake lights stay always lit, as the box car's were (no brake state in the model).
