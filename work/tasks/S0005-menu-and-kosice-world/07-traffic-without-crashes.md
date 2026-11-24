# 07: Traffic without crashes and without cars out of thin air

**What to build:** developer: "cars often drive into each other and appear out of the air; this cannot be, everything
must happen off-screen." A pure, tested traffic core: every car keeps a safe gap to the car ahead in its lane (speed
follows the leader), yields at junctions and crossings (one car in a junction box per conflicting direction), buses
stop at stops. Cars appear and disappear only where the camera cannot see (outside the frustum or hidden behind
buildings; check at spawn and despawn time) or at the ends of the extract roads that are out of view. Parked cars
never overlap moving ones.

**Blocked by:** None (can start immediately).

**Type:** fix
**Status:** ready-for-agent

- [ ] Core tests: no two cars overlap in 10 minutes of simulated traffic on every plot's road graph; no spawn inside
      the view frustum.
- [ ] Browser check: 2 minutes on each plot, overlap count 0, spawn-in-view count 0.

## Comments
