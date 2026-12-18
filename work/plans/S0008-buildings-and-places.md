# S0008: Kosice buildings and places

**Type:** improve (size L)
**Status:** decisions accepted by the developer (playtest rounds 2026-12-13 and 2026-12-14); this text was written while the developer was away and is not read yet
**Triage:** ready-for-agent
**Source:** `docs/BRIEF.md`, both playtest rounds. Branch `s/S0008-buildings-and-places` from `s/S0007-08-arrows-trams` (S0007 is not merged yet).

## Problem Statement

The developer played Kosice and found places that do not look like the real city:
- The Galeria car park is a fake: the cars are part of the model, nothing drives in or out, and the mall itself looks dead.
- The Aupark building has holes in its walls.
- The casino building, the hotel tower on it and the Dargov department store next to Aupark are generic houses.
- The square between Aupark and the monument is an empty slab.
- Around the Kulturpark site the ground is bare and the road next to it is crooked.
- A tall block with a green cone on its roof stands near the Cathedral square where the Urban shopping centre should be, and cone roofs on
  ordinary buildings look bad everywhere.

## Solution

Real buildings get their own models on their real footprints, the two weak places (square, Kulturpark ground) are laid out like the real
ones, the Galeria car park becomes a working one on the S0007 road plan, and the wrong cones go.

## User Stories

1. As a player, I want the Galeria car park to have marked bays, lanes, entrances and separate cars, so that it looks like a real one.
2. As a player, I want a few cars to drive in, park and leave at Galeria, so that the mall looks open.
3. As a player, I want lit shop windows, entrances with people and signs at Galeria, so that it looks alive by day and night.
4. As a player, I want Aupark to be a closed building from every side and from above, so that I never see through it.
5. As a player, I want to recognise the casino building, the hotel tower and Dargov next to Aupark, so that the plot is Kosice.
6. As a player, I want the square by the monument to have its paving, round stone benches and trees, with people sitting, so that it is a place.
7. As a player, I want grass, paths, trees and yard surfaces round the Kulturpark site and a straight road beside it, so that nothing looks unfinished.
8. As a player, I want the white Urban shopping centre in the centre, lit at night, so that the block with the cone is gone.
9. As a player, I want spires only on real churches, so that houses look like houses.
10. As a player, I want these buildings in the far view and the fly-over too, so that nothing changes shape as I come closer.
11. As a player on a phone, I want all this without losing frame rate.
12. As the developer, I want no foreign brand marks, so that the project stays clean to publish.

## Implementation Decisions

- **Names.** Kept: Aupark, Galeria, Dargov, urban. Neutral: "CASINO" and "HOTEL". No Banco, DoubleTree, Hilton, bank, shop or poster
  brands; boards are blank or abstract. Lettering is plain type of our own, no copied logos.
- **Data.** Footprints, positions and heights come from OpenStreetMap (ODbL). Photos, Street View and the developer's screenshots are looked
  at only, never used as data or textures.
- **Models** follow ADR 0003: one headless Blender script per building, LODs, night emission, origin on the footprint, registered as a
  landmark so that the plan drops the generic houses and keeps trees, cars and walkers off. The casino building and hotel tower are one model.
  The asset id `urban` already belongs to St. Urban's tower; the shopping centre is `urban-mall`.
- **Far view.** A building that gets a model leaves the far city data view, like the existing landmarks.
- **Spires.** The far city marks every place of worship and monastery as a church, and every church over 220 m2 gets a spire and a green
  hip roof. Only real church buildings keep them; monasteries, prayer rooms and offices get the roof of a normal old-town house.
- **Galeria car park** becomes a car park of the S0007 road plan (bays, aisles, entrances, a few living cars). The cars baked in the model go.
  Aupark's car park P5 keeps parked cars only (decision of 2026-12-14).
- **Square and Kulturpark ground** are data for the existing ground layers and instanced props, no new ground system.
- **Traffic stays as S0007 left it:** no lane, signal or car count changes except the Galeria car park.

## Testing Decisions

- Tests check what the player sees or what the data promises, not private helpers.
- Seams that exist already and are reused: the placement plan built from each real plot file (nothing stands in a landmark, on a lane or a
  path), the landmark footprints, the far city data, the traffic soak of all plots, `check.mjs all` (audit, flicker, frame time).
- New: a closed-shell check of the Aupark model (no open edges or inward faces in LOD0) and a list of the buildings that carry a spire.
- Every visual ticket: before/after shots from the same cameras, by day and night, looked at by the builder and the main session.

## Budget

High at most 60 draw calls over the count at the start of the task (1083), Low at most 15 (250). A new building: up to 20k triangles at
LOD0 and 2 MB. Frame time stays within `check.mjs` limits.

## Out of Scope

- Plot order, camera start and story (S0009), weather, far draw distance and anti-aliasing (S0010), snow on roofs (S0012).
- New vehicle models, interiors of shops.
- More real buildings than the ones named here.
