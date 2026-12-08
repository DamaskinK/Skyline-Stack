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
**Status:** ready-for-agent

- [ ] `cars.glb` with six bodies, LOD0 and LOD1, paint region and light parts; preview PNG looked at.
- [ ] No box car or kit car left in the scene (moving or parked); one style everywhere.
- [ ] Mix seeded and deterministic; `check.mjs all` perf on High within budget, Low still phone-safe.
- [ ] Screenshots: a street with traffic and a car park on two plots, near and far.

## Comments
