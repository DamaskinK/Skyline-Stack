# 51: Business centre traffic: more cars, trams on the Zizkova line

**What to build:** Finding of 32 (developer: Business centre fine except traffic). Measured after ticket 47 (`tests/browser/s6-47-shots.mjs --plots 3 --secs 40`): 5 vehicles within 150 m of the tower (mean 5.2, max 7), one or two cars in the camera 0 frame (`shots/32/traffic/plot3.png`, `shots/32/cam0/hlavna-south-start.png`, local), on a wide junction with a bike lane and tram track. The streets carry overhead wires and tram beds (Krajsky sud stop 55 m north) but no tram ever appears, because the tram lines of this plot end within 240 m of the tower (34 notes). Make the street feel like a main road:
- more cars on the nearest streets (density per street rank, the plot cap `TRAFFIC_CAP` has room), without raising the jam counters;
- one tram every 60-90 s passing the Zizkova junction in view, entering and leaving at the city edge (open line, as in ticket 34), with doors open at the stop if ticket 37 is in;
- keep the cathedral plot (no trams either) in mind: same fix if it is cheap.
Do not start before ticket 36 (pedestrians cross) is merged: both edit `js/core/traffic.ts`.

**Blocked by:** 36

**Type:** feature
**Status:** ready-for-agent

- [ ] 12 or more vehicles within 150 m on average after 40 s, at least 3 in the camera 0 frame at floor 0 (`s6-47-shots.mjs`, screenshot looked at).
- [ ] A tram crosses the view at least once in 120 s (frame strip looked at); `s6-34-traffic-soak.mjs --plots 3` High and Low 0 on every counter for three seeds; `npm test`, `check.mjs all` pass.

## Comments
