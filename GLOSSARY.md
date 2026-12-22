# Glossary

The project's own words. Use them as defined here in code, docs, plans and tickets. Vocabulary only.

**Floor**: one block the crane drops and the player stacks. Size `W x H x D`. _Avoid_: storey, piece.

**Tower**: the stack of floors the player builds in one run, on a **foundation** (lobby).

**Level**: one city with one tower to build to a **target height**, its own scene, weather, time-of-day arc, building
type and track. There are six, ordered by city size. _Avoid_: stage, map.

**Target height**: the number of floors that completes a level.

**Star**: a level rating. 1 = target reached, 2 = at most one life lost, 3 = at least 50 % perfect landings.

**Landing**: how a floor lands: **perfect**, **good**, **risky**, or it **slips** off (a life is lost).

**Building type**: the kind of tower a level builds (panel block, hotel, office, glass skyscraper, art deco, neon tower):
a facade plus one gameplay trait. _Avoid_: building class.

**Special block**: a floor with its own physics (heavy, light, bouncy, golden), independent of the building type.

**Ring**: one depth band of a level's scene. **Near ring**: the real street grid around the build site from
OpenStreetMap. **Middle ring**: the city's typical buildings. **Far ring**: horizon relief and landmarks.

**Landmark**: a real, recognisable structure of the city, drawn in the far ring at its real bearing.

**Court**: the ground that belongs to a landmark (the plaza of Galeria, the square of the Magistrat), drawn by the game as a layer
of the street surface and not by the landmark's model.

**Weather**: the sky and air conditions of a part of a level (clear, rain, snow, fog, storm, heat haze, sandstorm,
typhoon). It changes friction, wind and visibility.

**Event**: a timed hit on the tower: lightning, earthquake, sandstorm gust. Each city has only its real ones.

**Time-of-day arc**: how the light of a level moves from start to target height (for example noon to sunset).

**Tension layer**: the extra music layer that fades in when the tower is close to falling.

**Endless**: the mode without a target height, on any opened city.

**Shop front**: the ground floor of an old house in the centre cut into shop units (fascia sign with an invented name, window, door,
awning, often a hanging blade sign). Planned in `js/core/shopfronts.ts`, drawn by `js/shopfronts.ts`. Names are invented, never real brands.

**Terrace**: cafe tables, chairs, a parasol and planters on the pedestrian ground in front of a cafe-like shop front, with seated guests.
Never on a bike lane, an old track or a road, and clear of the walking routes.

**Alley**: a street or footway stretch with a house wall within a few metres on both sides (`js/core/passages.ts`). Its ground is darker, a long
narrow one has a stone arch over its mouth, and the footway is a walking route. A **passage** is an alley cut through a house where OpenStreetMap draws a footway through it.

**Plot**: one build site of a city, played as its own stage with its own target height and building type. Kosice has five, played in
this order: Terasa, Business centre, Kulturpark, Juzna trieda, Cathedral square. The building type and goal belong to the plot.

**Start view**: the camera framing at the start of every plot: the same distance, height and pitch as on Terasa, turned so the plot's
main landmark is in view.

**Story**: what Foreman Fero says between plots: a **prologue** before the first plot, a short **briefing** (3-5 lines) at the start of
each plot, and an **epilogue** after the last plot, before the credits.

**Steady**: a power the player earns with 5 perfect landings in a row and holds at most one of. Used with its own key, it calms the
crane's swing for a few seconds. _Avoid_: calm, freeze.

**Christmas Kosice**: the bonus that opens after the story's epilogue: the five plots again in winter dress (snow on roofs, market,
garlands, a sleigh in the sky, holiday music) and Fero's holiday greeting at the end. _Avoid_: event, season mode.
