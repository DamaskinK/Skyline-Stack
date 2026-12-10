# 42: Default camera shows the landmarks

**What to build:** Developer: the default game camera of each plot must show the plot's landmarks (centre: cathedral and Hlavna; Kulturpark: the tie canopy square and the barracks halls; Terasa: Galeria / Trade Center; Juzna and Business: their named buildings). Set camera 0 (yaw, pitch, distance) per plot so the tower AND the main landmark are in frame at the start and while the tower grows; keep the other cameras.

**Blocked by:** 40, 44 (for centre and Kulturpark framing)

**Type:** feature
**Status:** done

- [x] Start shot per plot with the landmark named in Comments (`shots/42`, local).
- [x] Tower still fully visible up to the top floor in camera 0.

## Comments

Built with `tests/browser/s6-42-shots.mjs` (plays each plot through the real game with a bot; `--yaw id=deg` and `--scale id=k` try values before they go into `js/levels.ts`). Shots: `shots/42/<plot>-start.png` and `<plot>-f20.png` (cathedral also `-f14`), local, not committed. All viewed.
Camera 0 sits on bearing 131 degrees + `camYaw` (clockwise from north); landmark bearings come from the city frame (flight-data POIs, landmark hulls).
- Terasa (kept, camYaw -95): OC Galeria with its pylon, Trade Center / SIEMENS and the police block, in frame at the start and at floor 20.
- Juzna trieda (new camYaw 185, bearing 316): the Steel Arena (115 m north-west) fills the background behind the tower, the Zizkova blocks beside it. The other named building, the Zizkova block (bearing 62), cannot share a frame with the arena; the arena is the recognisable one.
- Kulturpark (kept, camYaw 140, camScale 1.6): barracks hall and the tie canopy (lower right at floor 20); not touched, so no new traffic soak needed for it.
- Business centre / hlavna-south (new camYaw 195, bearing 326): Business Centre Kosice and BCK III (172 m north-north-west), the Krajsky sud tower block beside them; Aupark is not in the city data, so the nearest named landmark is the BCK.
- Cathedral square (kept, no camYaw): St Elisabeth cathedral at the right of the tower, Hlavna with its red bike lane at the left. A yaw of +12 centred the cathedral but pushed Hlavna out, so the standard cameras stay; the unit test asserts it stays unset.
Tall tower: the tower is fully visible to the top floor at floor 20 on every plot (camera follows the top). Rain from floor 8 to 12 dims Juzna, hlavna-south and Kulturpark at floor 20 but the landmarks stay readable.
Traffic soak (`s6-34-traffic-soak.mjs --plots 1,3`, High and Low): uturns, red runs, overlaps, jams all 0. `npm test` 405 tests green; `check.mjs all --app http://localhost:8005` PASS (console errors none, 60 fps, 729 draw calls).
Open: at floor 20 the crane mast crosses the cathedral on the cathedral plot (the cathedral stays recognisable beside the mast).
