# 04: Every flight shows the towers the player built

**Type:** fix
**Status:** done
**Source:** S0017 round 2 review: "Flights must show built towers" (the developer's request overrides the S0006 22 rule that hid them).

## What to build
- [x] Intro flights keep the district towers on screen; only the entered plot stays an empty site with its crane (the last run's floors, debris and hanging block are still hidden).
- [x] Every finished tower is built from the real models whatever its distance (`allReal` is the default): no far stand-in (pale box, lit block, mast) in any flight, the menu or the finale.
- [x] The menu shows the real tower on every finished plot, its own plot included.
- [x] Browser check `tests/browser/s17-flights.mjs`: the menu over all five plots, menu to Terasa with Terasa finished, and a hop between plots (Terasa to Kulturpark, past Juzna and the Business centre).

## Comments
- Checks: s17-flights RESULT PASS on High and Low. Over the whole flight: 0 frames with a stand-in, 0 frames with the district hidden, 0 frames with a tower or floors on the entered plot.
- Shots: `shots/r2a-*-flight-menu-cathedral.png`, `...-menu-to-terasa-1..4.png`, `...-terasa-to-kulturpark-pass-juzna.png` / `-pass-hlavna-south.png`.
- The dark slim tower by the Terasa site in the menu-to-Terasa flight is the Galeria advertising pylon (landmark `galeria-lot`), a real Kosice object, not a stand-in.
- Flights between plots are trimmed to `F.maxRoute`, so they rarely pass close to more than two towers (closest in the frame: Juzna 477 m, Business centre 495 m).
