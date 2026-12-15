# 01: Spires only on real churches

**What to build:** The green hip roof with a cone disappears from every building that is not a church. The far city puts every place of
worship and every monastery into its church class, and every building of that class over 220 m2 gets a spire. Real churches keep theirs.
The other buildings get the roof and walls of a normal old-town house or the class their OSM tags say. This holds in the near view, the
corridor and the far city.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** ready-for-agent

- [ ] A list of every building that had a spire, with its OSM name and tags, and whether it keeps it (in the comments)
- [ ] A test fixes which buildings may carry a spire
- [ ] If the far city data is rebuilt, nothing but the class of these buildings changes (diff reported); if OSM does not answer, correct the class without a rebuild
- [ ] Shots of the Cathedral square plot and the fly-over, before and after, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low
