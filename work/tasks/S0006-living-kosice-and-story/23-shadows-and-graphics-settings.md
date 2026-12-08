# 23: Longer shadows and detailed graphics settings

**What to build:** Developer: shadows are drawn only very near, which looks bad in flights; add detailed graphics settings incl. antialiasing. Keep Low/Medium/High and add "Custom": shadow distance, shadow quality (map size, cascades if used), antialiasing (off, FXAA, SMAA, MSAA x4 where WebGL2 allows), render scale, draw distance. High gets longer shadows; during flights the shadow camera covers the flight view. Low still runs 60 fps phone size. Settings saved per device; text in js/strings.ts.

**Blocked by:** None

**Type:** improve
**Status:** ready-for-agent

- [ ] Screenshots high/low of shadows at floor 0 and in a flight, before/after.
- [ ] Perf: Low 60 fps phone size; numbers for each AA mode on High.

## Comments
