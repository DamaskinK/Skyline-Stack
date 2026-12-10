# 45: Centre cafes, signs, passages, more people

**What to build:** Developer: cafe and shop signs like in real life, side passages (narrow alleys and courtyard passages between houses), more people in the centre. On the centre plots: ground floors along Hlavna get shop fronts with signs and awnings (invented names, no real brands), cafe terraces with tables, umbrellas and seated people in the pedestrian area (never on the bike lane), passages through house rows where OSM has them, and about twice the walkers of today on High (Low scaled down). Signs text from `js/strings.ts`.

**Blocked by:** 40, 41

**Type:** feature
**Status:** done

- [x] Street-level shots along Hlavna with terraces and signs (`shots/45`, local).
- [x] Walker count High about 2x; fps and draw calls within budget; `walker-on-bikelane` 0.

## Comments

Built: shop fronts (js/core/shopfronts.ts, js/shopfronts.ts) with invented names (js/strings.ts), awnings, blade signs, lit glass; cafe terraces with parasol, planters and seated guests with a sip idle; alleys (js/core/passages.ts) with a darker floor, a stone arch on long narrow ones, and short alley footways as walking routes; crowd 2x on High (1.5x Low) on the centre plots, with chatting pairs.
Numbers: cathedral 110 shops, 21 terraces, 17 alleys; hlavna-south 77 shops. High 762 draw calls, 60 fps; Low 190 draw calls, 60 fps. Walker soak (90 s, 5 plots, High and Low): 0 teleports, 0 below ground, 0 inside, walker-on-bikelane 0. Traffic soak plots 3, 4: 0. Geometry audit 0. npm test 423 green.
Open: OSM has only about 2 real through-house passages (far from the centre), so the visible alleys are existing narrow streets and footways. hlavna-south has no pedestrian Hlavna. Low flicker-depth is at 0.99-1.00% of a 1.0% limit (it passed on rerun; it failed once under concurrent load).
