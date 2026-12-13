# 05: Parking bays and car-park life

**What to build:** Parked cars come only from the road plan's bays: lot bays inside car parks (along aisles where OSM has them) and
kerb bays beside streets that allow parking; none ever overlaps a running lane. The Galeria and Aupark car parks are filled and a few
cars per car park drive in and out through the lot exits on the new sim.

**Blocked by:** 02, 03

**Type:** improve
**Status:** ready-for-agent

- [ ] Road-plan test: no parking bay overlaps a running lane on any plot
- [ ] Galeria and Aupark car parks filled; cars drive in and out without overlaps or stalls in the soak
- [ ] Shots of both car parks and a kerb-parking street, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low, no console errors
