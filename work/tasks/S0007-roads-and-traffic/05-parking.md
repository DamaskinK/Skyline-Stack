# 05: Parking bays and car-park life

**What to build:** Parked cars come only from the road plan's bays: lot bays inside car parks (along aisles where OSM has them) and
kerb bays beside streets that allow parking; none ever overlaps a running lane. The Galeria and Aupark car parks are filled and a few
cars per car park drive in and out through the lot exits on the new sim.

**Blocked by:** 02, 03

**Type:** improve
**Status:** done

- [x] Road-plan test: no parking bay overlaps a running lane on any plot
- [ ] Galeria and Aupark car parks filled; cars drive in and out without overlaps or stalls in the soak
- [ ] Shots of both car parks and a kerb-parking street, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low, no console errors

## Comments

- **Built.** `js/core/parking.ts` (new) plans the bays of a plot's road plan: lot bays (stalls on both sides of every carriageway
  through an OSM car park, and of the OSM parking aisles; rows along the long axis where no way runs through) and kerb bays (in the
  OSM street-side car parks beside a street: stalls across where the strip is deep enough, else parallel bays in the travel direction).
  No bay comes within the carriageway's half width + 0.2 m of any carriageway (aisles too), within 1.8 m of a track, inside a zebra
  (+0.3 m), a junction, a house or another bay; the placement's veto (construction site, plazas, landmark models) applies too. The
  parked cars of the near ring now come only from these bays (`js/core/placement.ts`; the old street-gap and lot cars only where a plot
  has no road plan), the white bay lines follow the same bays (`js/near-ring.ts`), a bay that no drawn car park holds gets its own
  asphalt, and parked cars no longer light their tail lamps (`js/cars.ts`, `TAIL_OFF`). The tram-bed car at (41,-41) on Terasa is gone.
- **Car parks with life.** A car park with an access (a way that ends in it, the other end at a street junction) gets in and out hubs;
  up to 4 life bays along the aisles that leave the access, with a path in (along the aisle, a quarter turn nose first into the stall)
  and a path out (straight back, a quarter turn backwards, forward along the aisle to the out hub). The stalls beside a life bay stay
  empty. `js/core/road-traffic.ts` drives them, kept in separate blocks (`addCarParks`, `lotExclusive`, the `lots*` methods, about
  ten touched lines elsewhere): the access ways are driven, the moves of one car park go one car at a time, a car takes a free bay
  when it turns into the access (weight `LOT_W`), stands 20-70 s (`parked`, brake and tail lamps off), backs out (the body keeps its
  heading through the cusp) and leaves; some bays hold a car at the start.
- **Numbers (core plans).** Bays terasa 715 (627 lot, 88 kerb), hlavna-south 367 (211/156), kulturpark 487 (190/297), juzna 350
  (147/203), cathedral 125 (82/43). New tests `tests/core/parking.test.ts`: no bay overlaps a carriageway band, a track bed, a zebra or
  another bay on any plot (independent 0.25 m sampling, all zero); every parked car stands in a bay; car-park soak on Terasa (OSM
  Galeria aisles, 60 cars, 10 game minutes): 6 in, 6 out, 0 overlaps (moving or with parked cars), longest stall 12 s.
  `tests/core/road-traffic.test.ts`: `parked` counts as an excused stop, cars parked at the start are not counted as born in the plot.
- **Checks.** `npm test`: 57 files, 681 tests green. `check.mjs all` PASS High and Low, no console errors (flicker depth low 0.95 %
  High, 0.98 % Low). Traffic soak `--seed 1`: same result as the commit before this ticket (High plot 1: 24 jams, plot 3: 32 jams,
  plot 4: 61 overlaps; Low plots 1/3: 3 jams, plot 4: 3 overlaps), none near a car park; ticket 06 material.
  Shots `shots/05/` (not committed), looked at: `galeria-high-*` (the landmark model), `juzna-high-*` (P5 lot full, the lot at
  (-145,-160) empty at game start), `kerb-high-0` (kerb and lot bays on Terasa, cars in the lines).
- **Open (decisions, so the second box stays unticked; the shots box too, since it names both car parks).**
  - Galeria: in the game the surface lot is the Blender landmark (`galerialot.glb`) with its cars painted into the atlas, and the
    placement veto keeps plan bays off it. The life works on the OSM Galeria aisles in core (3 life bays, soak above), but in the game
    no car drives in or out there. Needs a choice: bake the model without cars and fill it from the plan, keep a car-free corner by
    the entrance (c77) for the life bays, or leave Galeria life to S0008 (which rebuilds the lot).
  - Aupark: OSM has no surface car park of its own (P7/P8 are underground below the avenue, nearest surface lot P5 with the
    Palarikova loop). Which car park counts as Aupark is open. The only Juzna car park the planner gives life (lot at (-150,-170),
    in c64, out c63) cannot run: its exit turns right into a direction with no way out of the plot (not live) or left too tight
    (2.6 m radius), so the sim drops it. At game start the parked-car share (`lifeCount('parked')`) also leaves far lots empty.
  - The life runs on every plot with a road plan; today only Terasa (core) and Juzna produce car parks with life, and neither runs in
    the game. Cars sit at `LAYER.lot + 0.03` everywhere; old-plan plots no longer exist (all five use the road plan).
